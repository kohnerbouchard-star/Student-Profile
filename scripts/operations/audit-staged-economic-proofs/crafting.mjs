import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";

export const cleanStagingProject = "hyagywlfurjjscsfxhkr";
export const craftingFixturePath = "scripts/crafting-progression-fixture.sql";
const fixtureDigest = "bd77242f54c0f5f0f9015e113ca95937720a10d2611df87b046a7a010291deb2";
const migration = { version: "20261208003418", name: "record_crafting_claim_progression_v1",
  digest: "f2c48ea1e2db0dea340566d1557b3051d21b4bb05ac58a52e4c43564a031ee9b" };
const blockedProjects = new Set([cleanStagingProject, "cgiukdjwicykrmtkhudh", "eecvbssdvarfcykcfrny"]);
const skill = "skl_workshop_basics_v1";
const hash = value => createHash("sha256").update(value).digest("hex");
const uuidPattern = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/iu;

function fixtureFor({ fixtureSource, runId, candidate }) {
  assert.match(runId, /^[1-9][0-9]{0,18}-[1-9][0-9]{0,3}$/u, "Use the protected workflow run ID and attempt.");
  assert.match(candidate, /^[0-9a-f]{40}$/u, "Pin the approved Crafting runtime candidate first.");
  assert.equal(hash(fixtureSource), fixtureDigest, "Unexpected native Crafting fixture bytes.");
  const label = `Task 02 Crafting ${runId}`;
  const uuid = name => {
    const h = hash(`task02:${candidate}:${runId}:${name}`);
    return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;
  };
  const suffixes = { staff: "001", staffAuth: "002", game: "010", otherGame: "011", player: "020", otherPlayer: "021", pack: "030", recipe: "031" };
  const ids = Object.fromEntries(Object.keys(suffixes).map(name => [name, uuid(name)]));
  const recipe = `recipe.audit-workshop-progression.${runId}`;
  let sql = String(fixtureSource);
  for (const name of Object.keys(suffixes)) {
    const source = `7b010000-0000-4000-8000-000000000${suffixes[name]}`;
    assert.equal(sql.split(source).length, 2);
    sql = sql.replace(source, ids[name]);
  }
  sql = sql.replace("crafting-progression@example.test", `crafting-${runId}@example.invalid`)
    .replace("Crafting progression target", label).replace("Crafting progression scope control", `${label} other game`)
    .replace("audit.crafting-progression.v1", `audit.crafting-progression.${runId}`)
    .replace("recipe.audit-workshop-progression.v1", recipe);
  const tokens = [randomBytes(32).toString("base64url"), randomBytes(32).toString("base64url")];
  const openSessions = `set local request.jwt.claim.role='service_role';
    set local role service_role;
    perform public.create_player_session_v2('${ids.game}','${ids.player}','${hash(tokens[0])}',clock_timestamp()+interval '15 minutes');
    perform public.create_player_session_v2('${ids.game}','${ids.otherPlayer}','${hash(tokens[1])}',clock_timestamp()+interval '15 minutes');
    set local role postgres;`;
  return { ids, recipe, sql, tokens, openSessions };
}

// Embed after the reviewed ledger apply in the protected SQL session or run
// on its own after apply. The function rolls back every synthetic write,
// including append-only Inventory and Progression audit rows.
export function buildCraftingStagingRollbackSql(options) {
  assert.equal(options.projectRef, cleanStagingProject, "Bind the protected SQL transport to clean staging first.");
  const { ids: f, recipe, sql, openSessions, tokens } = fixtureFor(options);
  return `${sql}
create function pg_temp.verify_task02_crafting() returns jsonb
language plpgsql security invoker as $task02$
declare
  job_keys text[] := '{}'; job text; response jsonb; profile jsonb; crafting jsonb;
  unlock_result text; proof jsonb; claim_index int;
begin
  if current_database()<>'postgres' or pg_is_in_recovery()
    or not pg_has_role(session_user,'postgres','SET') or not pg_has_role(session_user,'service_role','SET')
    then raise exception 'TASK02_DATABASE_OR_ROLE_MISMATCH'; end if;
  set local role postgres;
  set local lock_timeout='3s';
  set local statement_timeout='40s';
  set local time zone 'UTC';
  if not exists(select 1 from supabase_migrations.schema_migrations where version='${migration.version}' and name='${migration.name}'
    and cardinality(statements)=1 and encode(sha256(convert_to(statements[1],'UTF8')),'hex')='${migration.digest}')
    then raise exception 'TASK02_REVIEWED_MIGRATION_REQUIRED'; end if;
  if has_function_privilege('anon','public.has_player_workshop_basics_v1(uuid,uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.has_player_workshop_basics_v1(uuid,uuid)','EXECUTE')
    or not has_function_privilege('service_role','public.has_player_workshop_basics_v1(uuid,uuid)','EXECUTE')
    then raise exception 'TASK02_WORKSHOP_AUTHORITY_INVALID'; end if;
  perform pg_advisory_xact_lock(hashtextextended('econovaria:clean-staging:reviewed-sql-apply',0));
  lock table public.game_sessions,public.player_sessions in share row exclusive mode;
  if exists(select 1 from public.game_sessions) or exists(select 1 from cron.job where active)
    then raise exception 'TASK02_REQUIRES_EMPTY_CLEAN_STAGING'; end if;
  begin
    perform pg_temp.seed_crafting_progression_fixture();
    ${openSessions}
    if (select count(*) from public.player_sessions where game_session_id='${f.game}' and status='active'
        and revoked_at is null and expires_at>clock_timestamp() and (player_id,session_token_hash) in (
          ('${f.player}'::uuid,'${hash(tokens[0])}'),('${f.otherPlayer}'::uuid,'${hash(tokens[1])}')) )<>2
      then raise exception 'TASK02_PLAYER_SESSION_SCOPE_INVALID'; end if;
    set local role service_role;
    if public.has_player_workshop_basics_v1('${f.game}','${f.player}') is distinct from false
      or public.read_player_progression_v1('${f.game}','${f.player}')->>'xp' is distinct from '0'
      then raise exception 'TASK02_INITIAL_PROGRESS_INVALID'; end if;
    for claim_index in 1..2 loop
      response:=public.start_player_crafting_job_v1('${f.game}','${f.player}','${recipe}',1,'{}','task02-start-'||claim_index);
      if response->>'outcome' is distinct from 'created' then raise exception 'TASK02_CRAFTING_START_INVALID'; end if;
      job_keys:=array_append(job_keys,response->>'jobKey');
    end loop;
    begin
      perform public.claim_player_crafting_job_v1('${f.game}','${f.player}',job_keys[1],'task02-too-early');
      raise exception 'TASK02_EARLY_CLAIM_ACCEPTED';
    exception when raise_exception then if sqlerrm<>'CRAFTING_JOB_NOT_READY' then raise; end if;
    end;
    -- One Management SQL statement has a fixed statement_timestamp(). Only
    -- this uncommitted fixture advances its deadline. HTTP waits naturally.
    set local role postgres;
    update public.crafting_jobs set completes_at=statement_timestamp()-interval '1 second'
    where game_session_id='${f.game}' and player_id='${f.player}' and public_id=any(job_keys) and status='in_progress';
    if (select count(*) from public.crafting_jobs where game_session_id='${f.game}' and public_id=any(job_keys)
      and completes_at<statement_timestamp())<>2 then raise exception 'TASK02_SYNTHETIC_MATURITY_INVALID'; end if;
    set local role service_role;
    begin
      perform public.claim_player_crafting_job_v1('${f.game}','${f.otherPlayer}',job_keys[1],'task02-wrong-player');
      raise exception 'TASK02_CROSS_PLAYER_CLAIM_ACCEPTED';
    exception when raise_exception then if sqlerrm<>'CRAFTING_JOB_NOT_FOUND' then raise; end if;
    end;
    foreach job in array job_keys loop
      response:=public.claim_player_crafting_job_v1('${f.game}','${f.player}',job,'task02-claim-'||job);
      if response->>'outcome' is distinct from 'claimed' then raise exception 'TASK02_REAL_CLAIM_INVALID'; end if;
      response:=public.claim_player_crafting_job_v1('${f.game}','${f.player}',job,'task02-replay-'||job);
      if response->>'outcome' is distinct from 'replayed' then raise exception 'TASK02_CLAIM_REPLAY_INVALID'; end if;
    end loop;
    profile:=public.read_player_progression_v1('${f.game}','${f.player}');
    if profile->>'xp' is distinct from '160' or profile->>'level' is distinct from '2'
      or profile->>'currentLevelXp' is distinct from '150' or profile->>'skillPoints' is distinct from '1'
      or public.has_player_workshop_basics_v1('${f.game}','${f.player}') is distinct from false
      then raise exception 'TASK02_CLAIMS_DID_NOT_EARN_WORKSHOP_POINT'; end if;
    select unlock_outcome into strict unlock_result from public.unlock_player_progression_skill_atomic_v1(
      '${f.game}','${f.player}','${skill}','task02-unlock-workshop');
    if unlock_result is distinct from 'applied' then raise exception 'TASK02_WORKSHOP_UNLOCK_INVALID'; end if;
    select unlock_outcome into strict unlock_result from public.unlock_player_progression_skill_atomic_v1(
      '${f.game}','${f.player}','${skill}','task02-unlock-workshop');
    crafting:=public.read_player_crafting_v1('${f.game}','${f.player}');
    if unlock_result is distinct from 'replayed'
      or public.has_player_workshop_basics_v1('${f.game}','${f.player}') is distinct from true
      or public.has_player_workshop_basics_v1('${f.game}','${f.otherPlayer}') is distinct from false
      or public.has_player_workshop_basics_v1('${f.otherGame}','${f.player}') is distinct from false
      or public.read_player_progression_v1('${f.game}','${f.player}')->>'skillPoints' is distinct from '0'
      or not exists(select 1 from jsonb_array_elements(crafting->'recipes') as r
        where r->>'id'='${recipe}' and r->>'enabled'='true' and r->>'unlockStatus'='Unlocked')
      then raise exception 'TASK02_CRAFTING_AUTHORITY_READ_INVALID'; end if;
    set local role postgres;
    if (select count(*) from public.progression_events e join public.crafting_jobs j
        on j.game_session_id=e.game_session_id and j.player_id=e.player_id and j.public_id=e.source_public_id
      where j.game_session_id='${f.game}' and j.public_id=any(job_keys) and j.status='claimed'
        and e.source_domain='crafting' and e.source_event_type='crafting.recipe.completed'
        and e.occurred_at=j.claimed_at and e.experience_delta=80 and e.award_outcome='applied')<>2
      or (select count(*) from public.progression_events where game_session_id='${f.game}')<>2
      or (select sum(h.quantity_owned) from public.inventory_holdings h join public.game_items i
        on i.game_session_id=h.game_session_id and i.id=h.game_item_id
        where h.game_session_id='${f.game}' and h.player_id='${f.player}' and i.canonical_key='audit-crafting-result') is distinct from 6
      then raise exception 'TASK02_AWARD_OR_INVENTORY_REPLAY_INVALID'; end if;
    proof:=jsonb_build_object('mode','staged-rollback-rpc','sourceCommit','${options.candidate}',
      'successfulClaims',2,'claimReplays',2,'awardCount',2,'xp',160,'level',2,'workshopAuthority',true,
      'isolatedPlayerAndGame',true,'activePlayerSessions',2,'finishedItems',6,'syntheticDeadline',true,'fixtureRolledBack',true);
    raise sqlstate 'ZA102';
  exception when sqlstate 'ZA102' then null;
  end;
  if proof is null or exists(select 1 from public.game_sessions where id in ('${f.game}','${f.otherGame}'))
    or exists(select 1 from public.staff_users where id='${f.staff}')
    or exists(select 1 from public.inventory_transactions where game_session_id='${f.game}')
    or exists(select 1 from public.progression_command_audit where game_session_id='${f.game}')
    then raise exception 'TASK02_SYNTHETIC_ROLLBACK_FAILED'; end if;
  return proof;
end $task02$;
select pg_temp.verify_task02_crafting() as proof;`;
}

function isolatedEdgeOrigin(deployment, candidate) {
  assert.equal(deployment?.sourceCommit, candidate);
  assert.equal(deployment.functionSlug, "player-api");
  assert.match(deployment.servedBundleSha256, /^[a-f0-9]{64}$/u);
  if (deployment.kind === "disposable-loopback") {
    assert.match(deployment.origin, /^http:\/\/127\.0\.0\.1:[1-9][0-9]{1,4}$/u);
    assert.match(deployment.containerName, /^supabase_db_econovaria-progression-[a-z0-9]{6}$/u);
    return deployment.origin;
  }
  assert.equal(deployment.kind, "destroyable-isolated-supabase");
  assert.match(deployment.projectRef, /^[a-z0-9]{20}$/u);
  assert(!blockedProjects.has(deployment.projectRef), "Persistent projects cannot receive the HTTP proof's immutable fixture.");
  return `https://${deployment.projectRef}.supabase.co`;
}

// verifyDisposableDatabase confirms that executeSql and Edge use the same
// reviewed, fresh isolated database before the fixture may be committed.
// The disposer must destroy that database, even after a failed/ambiguous seed.
export async function qualifyDisposableCraftingHttp(options) {
  const { deployment, candidate, executeSql, verifyDisposableDatabase, disposeDatabase, publishableKey, fetchImpl = fetch } = options;
  const root = isolatedEdgeOrigin(deployment, candidate);
  assert(typeof executeSql === "function" && typeof verifyDisposableDatabase === "function" && typeof disposeDatabase === "function");
  assert(typeof publishableKey === "string" && publishableKey.startsWith("sb_publishable_"));
  const fixture = fixtureFor(options);
  assert.equal(await verifyDisposableDatabase(deployment), true, "Independent disposable database binding is required.");
  const crafting = "/players/me/crafting", progression = "/players/me/progression";
  async function call(path, token, body, expected = 200) {
    const headers = { apikey: publishableKey };
    if (token) headers["x-player-session-token"] = token;
    if (body) headers["content-type"] = "application/json";
    const res = await fetchImpl(`${root}/functions/v1/player-api${path}`, {
      method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined,
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000),
    });
    assert.equal(res.status, expected, `Crafting progression ${path.split("/").at(-1)} status`);
    const result = await res.json();
    assert(!uuidPattern.test(JSON.stringify(result)), "Player response disclosed an internal UUID.");
    return result;
  }
  try {
    await executeSql(`begin;
      do $$ begin
        if exists(select 1 from public.game_sessions) then raise exception 'TASK02_DISPOSABLE_DATABASE_NOT_FRESH'; end if;
      end $$;
      ${fixture.sql}
      select pg_temp.seed_crafting_progression_fixture();
      do $task02_sessions$ begin ${fixture.openSessions} end $task02_sessions$;
      commit;`, false);
    const [player, other] = fixture.tokens;
    await call(crafting, null, null, 401);
    const readRecipe = async token => {
      const result = (await call(crafting, token)).data.recipes.find(item => item.id === fixture.recipe);
      assert(result?.enabled && result.unlockStatus === "Unlocked");
      return result;
    };
    assert.equal((await readRecipe(player)).materialPlan, undefined);
    const jobs = [];
    for (const round of [1, 2]) {
      const result = (await call(`${crafting}/jobs`, player,
        {recipeKey: fixture.recipe, quantity: 1, substitutions: {}, idempotencyKey: `stage-craft-start-${round}`}, 201)).data;
      assert.equal(result.outcome, "created");
      assert.match(result.jobKey, /^cft_[a-f0-9]{32}$/u);
      jobs.push(result);
    }
    const wait = Math.max(0, Math.max(...jobs.map(job => Date.parse(job.completesAt))) - Date.now() + 500);
    assert(Number.isFinite(wait) && wait < 20_000, "The short fixture recipe did not expose a usable deadline.");
    await new Promise(resolve => setTimeout(resolve, wait));
    const claimPaths = jobs.map(job => `${crafting}/jobs/${job.jobKey}/claim`);
    await call(claimPaths[0], other, {idempotencyKey: "stage-craft-wrong-player"}, 404);
    for (const [index, route] of claimPaths.entries()) {
      assert.equal((await call(route, player, {idempotencyKey: `stage-craft-claim-${index}`})).data.outcome, "claimed");
      assert.equal((await call(route, player, {idempotencyKey: `stage-craft-replay-${index}`})).data.outcome, "replayed");
      assert.equal((await call(progression, player)).progression.xp, 80 * (index + 1));
    }
    const earned = (await call(progression, player)).progression;
    assert.deepEqual([earned.xp, earned.level, earned.currentLevelXp, earned.skillPoints], [160, 2, 150, 1]);
    const locked = await readRecipe(player);
    assert.equal(locked.materialPlan, undefined);
    const unlock = `${progression}/skills/${skill}/unlock`;
    assert.equal((await call(unlock, player, {idempotencyKey: "stage-craft-unlock"})).outcome, "applied");
    assert.equal((await call(unlock, player, {idempotencyKey: "stage-craft-unlock"})).outcome, "replayed");
    const unlocked = await readRecipe(player);
    assert.deepEqual([unlocked.ingredients,unlocked.outputs], [locked.ingredients,locked.outputs]);
    assert.deepEqual(unlocked.materialPlan, {craftsCovered: 13, limitingMaterials: ["Crafting fixture ingredient"]});
    assert.equal((await call(progression, other)).progression.xp, 0);
    assert.equal((await readRecipe(other)).materialPlan, undefined);
    return { mode: "disposable-served-player-http", sourceCommit: candidate,
      servedBundleSha256: deployment.servedBundleSha256, claims: 2, replays: 2, xp: 160,
      level: 2, workshopPlan: { craftsCovered: 13 }, naturalDeadlines: true, scopeChecked: true,
      disposableDatabaseDestroyed: true };
  } finally {
    assert.equal(await disposeDatabase(deployment), true, "The isolated fixture database destruction must be verified.");
  }
}
