import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const containerName = process.argv[2];
const project = /^supabase_db_(econovaria-progression-[a-z0-9]{6})$/u.exec(containerName ?? "")?.[1];
assert(project && process.argv.length === 3, "Pass the exact name of a fresh disposable progression database container");

const context = spawnSync("docker", ["context", "inspect", "--format", '{{(index .Endpoints "docker").Host}}'], {
  encoding: "utf8", timeout: 10_000,
});
assert.equal(context.status, 0, "Could not identify the local Docker endpoint");
assert.match(context.stdout.trim(), /^unix:\/\/\//u, "The acceptance runner requires a local Docker socket");
assert(!process.env.DOCKER_HOST || /^unix:\/\/\//u.test(process.env.DOCKER_HOST), "The configured Docker host must be a local socket");

const inspect = spawnSync("docker", [
  "inspect", "--type", "container", "--format",
  '{{.Id}} {{.State.Running}} {{.Name}} {{index .Config.Labels "com.supabase.cli.project"}}',
  containerName,
], { encoding: "utf8", timeout: 10_000 });
assert.equal(inspect.status, 0, "Could not inspect the disposable database container");
const [containerId, running, inspectedName, inspectedProject] = inspect.stdout.trim().split(" ");
assert.match(containerId, /^[a-f0-9]{64}$/u);
assert.equal(running, "true");
assert.equal(inspectedName, `/${containerName}`);
assert.equal(inspectedProject, project);

const psql = ["exec", "-i", containerId, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"];
const gameId = "7b010000-0000-4000-8000-000000000010";
const playerId = "7b010000-0000-4000-8000-000000000020";
const tag = `crafting_progression_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
const sessions = new Set();

function runSql(sql) {
  const result = spawnSync("docker", psql, { input: sql, encoding: "utf8", timeout: 20_000 });
  assert.equal(result.status, 0, result.stderr?.trim() || "Disposable database command did not finish");
  return result.stdout.trim();
}

function openSession(sql) {
  const child = spawn("docker", psql, { stdio: ["pipe", "pipe", "pipe"] });
  const session = { child, output: "", error: "", closed: false };
  sessions.add(session);
  child.stdout.setEncoding("utf8").on("data", (chunk) => { session.output += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk) => { session.error += chunk; });
  child.on("error", (error) => { session.error += error.message; });
  child.stdin.on("error", (error) => { session.error += error.message; });
  session.exit = new Promise((resolve) => child.once("close", (code) => {
    session.closed = true;
    sessions.delete(session);
    resolve(code);
  }));
  child.stdin.write(sql);
  return session;
}

async function until(condition, failure) {
  const deadline = Date.now() + 8_000;
  for (;;) {
    if (condition()) return;
    assert(Date.now() < deadline, failure);
    await delay(100);
  }
}

function beginClaim(jobKey, requestKey, sessionName, hold) {
  return openSession(`
    set application_name = '${sessionName}';
    set statement_timeout = '15s';
    set role service_role;
    ${hold ? "begin;" : ""}
    select public.claim_player_crafting_job_v1('${gameId}', '${playerId}', '${jobKey}', '${requestKey}') ->> 'outcome';
  `);
}

function stateOf(jobKey) {
  return JSON.parse(runSql(`
    select jsonb_build_object(
      'jobStatus', job.status,
      'awards', (select count(*) from public.progression_events as event
        where event.game_session_id = job.game_session_id and event.player_id = job.player_id
          and event.source_domain = 'crafting' and event.source_public_id = job.public_id),
      'matchingAwards', (select count(*) from public.progression_events as event
        where event.game_session_id = job.game_session_id and event.player_id = job.player_id
          and event.source_public_id = job.public_id and event.occurred_at = job.claimed_at
          and event.experience_delta = 80 and event.award_outcome = 'applied'),
      'experience', coalesce((select experience from public.player_progression_profiles as profile
        where profile.game_session_id = job.game_session_id and profile.player_id = job.player_id), 0),
      'claimJournalCount', (select count(*) from public.inventory_transactions as journal
        where journal.game_session_id = job.game_session_id and journal.source_id = job.id
          and journal.source_domain = 'crafting' and journal.source_action in ('job_claimed_input', 'output_granted')),
      'reserved', (select coalesce(sum(quantity), 0) from public.inventory_reservations as reservation
        where reservation.game_session_id = job.game_session_id and reservation.player_id = job.player_id
          and reservation.source_id = job.id and reservation.status = 'active'),
      'output', coalesce((select sum(quantity_owned) from public.inventory_holdings as holding
        join public.game_items as item on item.game_session_id = holding.game_session_id and item.id = holding.game_item_id
        where holding.game_session_id = job.game_session_id and holding.player_id = job.player_id
          and item.canonical_key = 'audit-crafting-result'), 0)
    )
    from public.crafting_jobs as job
    where job.game_session_id = '${gameId}' and job.player_id = '${playerId}' and job.public_id = '${jobKey}';
  `));
}

async function raceClaim(round, interruptFirst) {
  const jobKey = runSql(`
    set role service_role;
    select public.start_player_crafting_job_v1(
      '${gameId}', '${playerId}', 'recipe.audit-workshop-progression.v1', 1, '{}', 'race-start-${round}'
    ) ->> 'jobKey';
  `);
  assert.match(jobKey, /^cft_[0-9a-f]{32}$/u);
  const due = runSql(`
    update public.crafting_jobs set completes_at = statement_timestamp() - interval '1 second'
    where game_session_id = '${gameId}' and player_id = '${playerId}' and public_id = '${jobKey}'
      and status = 'in_progress'
    returning public_id;
  `);
  assert.equal(due, jobKey);

  const holderName = `${tag}_holder`;
  const waiterName = `${tag}_waiter`;
  const holder = beginClaim(jobKey, `race-holder-${round}`, holderName, true);
  await until(() => {
    assert(!holder.closed, holder.error || "Claim holder unexpectedly disconnected");
    return holder.output.trim() === "claimed";
  }, "Initial claimant did not reach the uncommitted transaction boundary");

  const waiter = beginClaim(jobKey, `race-waiter-${round}`, waiterName, false);
  waiter.child.stdin.end();
  await until(() => {
    assert(!waiter.closed, waiter.error || "Competing claim exited without waiting for the job lock");
    return runSql(`
      select exists (
        select from pg_stat_activity as waiting
        join pg_stat_activity as holding on holding.pid = any(pg_blocking_pids(waiting.pid))
        where waiting.application_name = '${waiterName}' and holding.application_name = '${holderName}'
      );
    `) === "t";
  }, "The competing claim did not wait on the first connection's transaction");

  assert.deepEqual(stateOf(jobKey), {
    jobStatus: "in_progress", awards: 0, matchingAwards: 0, experience: 80 * (round - 1),
    claimJournalCount: 0, reserved: 2, output: 3 * (round - 1),
  });

  // EOF closes the client with its transaction open. PostgreSQL rolls the
  // interrupted command back and the already waiting claim takes the lock.
  holder.child.stdin.end(interruptFirst ? undefined : "commit;\n");
  assert.equal(await holder.exit, 0, holder.error);
  assert.equal(await waiter.exit, 0, waiter.error);
  assert.equal(waiter.output.trim(), interruptFirst ? "claimed" : "replayed");

  const retry = runSql(`
    set role service_role;
    select public.claim_player_crafting_job_v1('${gameId}', '${playerId}', '${jobKey}', 'race-lost-response-${round}') ->> 'outcome';
  `);
  assert.equal(retry, "replayed");
  assert.deepEqual(stateOf(jobKey), {
    jobStatus: "claimed", awards: 1, matchingAwards: 1, experience: 80 * round,
    claimJournalCount: 2, reserved: 0, output: 3 * round,
  });
}

try {
  const fixture = await readFile(new URL("./crafting-progression-fixture.sql", import.meta.url), "utf8");
  const verification = await readFile(new URL("./crafting-progression-database.sql", import.meta.url), "utf8");
  assert.equal(runSql(`${fixture}\n${verification}`), "CRAFTING_PROGRESSION_DATABASE_PASSED");
  console.log("CRAFTING_PROGRESSION_DATABASE_PASSED");
  runSql(`${fixture}\nbegin;\nselect pg_temp.seed_crafting_progression_fixture();\ncommit;`);
  await raceClaim(1, true);
  await raceClaim(2, false);
  console.log("CRAFTING_PROGRESSION_CONCURRENCY_PASSED");
} finally {
  for (const { child } of sessions) child.stdin.end();
}
