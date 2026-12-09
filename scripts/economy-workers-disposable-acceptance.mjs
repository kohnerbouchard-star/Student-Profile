import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { runEconomyWorkerTick } from "./run-economy-worker-tick.mjs";
import { FIXTURE, seedFixtureSql, sqlLiteral } from "./business-phase10-atomic-settlement-database-support.mjs";
import { authorizeInternalRunnerRequest } from "../backend/src/security/internalRunnerAuth.ts";
import {
  BUSINESS_OPERATIONS_WORKER_INTERNAL_HEADER,
  handleBusinessOperationsWorkerRequest,
} from "../backend/src/domains/business/api/businessOperationsWorkerHttpHandler.ts";
import { SupabaseBusinessOperationsRepository } from "../backend/src/domains/business/infrastructure/supabaseBusinessOperationsRepository.ts";
import { handleBankingFxOrchestratorRequest } from "../backend/src/domains/banking-fx/api/bankingFxOrchestratorHttpHandler.ts";
import { SupabaseStandardFxOrderSettlementRepository } from "../backend/src/domains/banking-fx/infrastructure/supabaseStandardFxOrderSettlementRepository.ts";

const [container, origin] = process.argv.slice(2);
const project = /^supabase_db_(econovaria-worker-schedulers-[a-z0-9]{6})$/u.exec(container ?? "")?.[1];
assert(project && /^http:\/\/127\.0\.0\.1:[1-9][0-9]{1,4}$/u.test(origin ?? ""),
  "Pass a fresh scheduler test container and its loopback PostgREST origin.");
const serviceKey = process.env.TASK4_SUPABASE_SERVICE_KEY?.trim();
assert(serviceKey, "Supply the disposable service key in TASK4_SUPABASE_SERVICE_KEY.");

function docker(args, input) {
  const run = spawnSync("docker", args, { input, encoding: "utf8", maxBuffer: 1024 * 1024, timeout: 45_000 });
  assert.equal(run.status, 0, run.error?.message ?? run.stderr?.trim());
  return run.stdout.trim();
}
const [id, name, label, running] = docker(["inspect", "--type", "container", "--format",
  '{{.Id}} {{.Name}} {{index .Config.Labels "com.supabase.cli.project"}} {{.State.Running}}', container]).split(" ");
assert.match(id, /^[a-f0-9]{64}$/u);
assert.equal(name, `/${container}`);
assert.equal(label, project);
assert.equal(running, "true");
function sql(statement) {
  return docker(["exec", "-i", id, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"],
    `set statement_timeout='30s'; set lock_timeout='5s';\n${statement}`);
}
assert.equal(sql("select count(*) from public.game_sessions;"), "0", "Rebuild the disposable database first.");

async function rest(path, body) {
  const response = await fetch(`${origin}/rest/v1/${path}`, {
    method: body === undefined ? "GET" : "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, "content-type": "application/json" },
    signal: AbortSignal.timeout(15_000),
    redirect: "error",
  });
  const value = await response.json();
  return response.ok ? { data: value, error: null } : { data: null, error: value };
}
let fxSettlementDeadlocks = 0;
const client = {
  async rpc(name, args) {
    const result = await rest(`rpc/${name}`, args);
    if (name === "settle_standard_fx_order_v1" && result.error?.code === "40P01") {
      fxSettlementDeadlocks += 1;
    }
    return result;
  },
};
const environment = {
  SUPABASE_URL: origin,
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_disposable_fixture",
  STOCK_MARKET_RUNNER_SECRET: randomBytes(32).toString("hex"),
  ECONOVARIA_FX_SCHEDULER_TOKEN: randomBytes(32).toString("hex"),
};
const fxHash = createHash("sha256").update(environment.ECONOVARIA_FX_SCHEDULER_TOKEN).digest("hex");
// The canonical owner check validates RFC UUID version and variant bits.
function fixtureUuid(value) {
  return value.replace(/([0-9a-f]{8}-[0-9a-f]{4})-0000-0000-([0-9a-f]{12})/gu, "$1-4000-8000-$2");
}
const fixture = JSON.parse(fixtureUuid(JSON.stringify(FIXTURE)));
const active = fixture.games.one;
const paused = fixture.games.two;
const witness = `Scheduler disposable ${randomUUID()}`;
const games = [active, paused].map(({ id }) => `${sqlLiteral(id)}::uuid`).join(", ");
sql(`begin;
${fixtureUuid(seedFixtureSql)}
update public.game_sessions set name = ${sqlLiteral(witness)} where id = ${sqlLiteral(active.id)};
insert into private.runtime_scheduler_tokens (scheduler_name, token_sha256)
values ('econovaria-fx-runtime-scheduler-v1', ${sqlLiteral(fxHash)});
insert into public.business_ownership_positions (
  game_session_id, business_id, player_id, ownership_kind, units, voting_units, status, effective_at
)
select b.game_session_id,b.id,b.owner_player_id,public.business_ownership_kind_v2(b.entity_type),
  10000,10000,'active',b.created_at from public.business_entities b
where b.game_session_id in (${games}) and not exists (
  select 1 from public.business_ownership_positions position
  where position.game_session_id=b.game_session_id and position.business_id=b.id
    and position.player_id=b.owner_player_id and position.status='active'
);
update public.country_profiles set status='disabled' where id=${sqlLiteral(fixture.countryId)};
insert into public.game_settings(game_session_id,stock_market_window)
select id,'{"timezone":"UTC"}' from public.game_sessions where id in (${games})
on conflict (game_session_id) do update set stock_market_window=excluded.stock_market_window;
insert into public.country_economic_snapshots (
  game_session_id,country_profile_id,snapshot_sequence,effective_at,snapshot_label,
  difficulty_policy_profile_id,difficulty_preset,created_at
)
select g.id,c.id,0,statement_timestamp()-interval '2 minutes','Scheduler disposable',d.id,d.preset_key,
  statement_timestamp()-interval '3 minutes'
from public.game_sessions g cross join public.country_profiles c cross join public.difficulty_policy_profiles d
where g.id in (${games}) and c.status='active' and d.preset_key='standard';
select public.initialize_fx_authority_for_game_v1(id,clock_timestamp()-interval '1 minute',true)
from public.game_sessions where id in (${games});
update public.country_profiles set status='active' where id=${sqlLiteral(fixture.countryId)};
update public.game_sessions set lifecycle_state='active',status='active' where id in (${games});
insert into public.country_economic_snapshots (
  game_session_id,country_profile_id,snapshot_sequence,effective_at,snapshot_label,
  difficulty_policy_profile_id,difficulty_preset,created_at
)
select g.id,${sqlLiteral(fixture.countryId)},0,statement_timestamp()-interval '1 minute',
  'Scheduler disposable fixture country',d.id,d.preset_key,statement_timestamp()-interval '2 minutes'
from public.game_sessions g cross join public.difficulty_policy_profiles d
where g.id in (${games}) and d.preset_key='standard';
select public.ensure_business_payroll_clock_v2(game_session_id,id) from public.business_entities
where game_session_id in (${games});
update public.business_payroll_clocks set
  period_started_at=statement_timestamp()-make_interval(secs=>period_duration_seconds *
    case when game_session_id=${sqlLiteral(paused.id)} then 2 else 1 end),
  next_due_at=statement_timestamp()-make_interval(secs=>period_duration_seconds *
    case when game_session_id=${sqlLiteral(paused.id)} then 1 else 0 end),
  version=version+1
where game_session_id in (${games});
commit;`);

const checked = await rest(`game_sessions?select=name&id=eq.${active.id}`);
assert.equal(checked.data?.[0]?.name, witness, "PostgREST does not use the disposable Docker database.");
async function rpc(name, args) {
  const result = await client.rpc(name, args);
  assert.equal(result.error, null, `${name}: ${result.error?.message ?? "command failed"}`);
  return result.data;
}

for (const game of [active, paused]) {
  sql(`select public.record_business_ledger_entry_v2(
    ${sqlLiteral(game.id)}::uuid,${sqlLiteral(game.businessId)}::uuid,200,'ECO','credit','business',
    'capital_contribution_in',${sqlLiteral(game.businessId)}::uuid,'system',null,
    '{"bankTransactionIdempotencyKey":"audit-scheduler-capital"}'::jsonb);`);
  await rpc("ensure_business_banking_account_v1", {
    p_game_session_id: game.id, p_player_id: game.ownerId, p_currency_code: "NRC",
    p_idempotency_key: "audit-scheduler-open-nrc",
  });
  const accounts = JSON.parse(sql(`select jsonb_object_agg(a.currency_code,a.public_key)::text
    from public.bank_accounts a join public.economic_parties p
      on p.game_session_id=a.game_session_id and p.id=a.party_id
    where a.game_session_id=${sqlLiteral(game.id)} and p.business_id=${sqlLiteral(game.businessId)}
      and a.account_kind='checking' and a.status='active' and a.legacy_account_type is null;`));
  assert.match(accounts.ECO, /^bac_[0-9a-f]{32}$/u);
  assert.match(accounts.NRC, /^bac_[0-9a-f]{32}$/u);
  const quote = JSON.parse(sql(`select public.create_business_fx_quote_v1(
    ${sqlLiteral(game.id)}::uuid,${sqlLiteral(game.ownerId)}::uuid,${sqlLiteral(accounts.ECO)},
    'NRC',1,'standard','audit-scheduler-quote',${sqlLiteral(accounts.NRC)})::text;`));
  const order = JSON.parse(sql(`select public.submit_business_standard_fx_order_v1(
    ${sqlLiteral(game.id)}::uuid,${sqlLiteral(game.ownerId)}::uuid,
    ${sqlLiteral(quote.quote.quote_key)},'audit-scheduler-order')::text;`));
  assert.equal(order.order.status, "pending");
}

const due = new Date(sql("select max(settles_at)::text from public.fx_orders where product='standard';"));
assert.ok(Number.isFinite(due.getTime()));
let fxClock = new Date(due.getTime() + 1_000);

function setPaused(game, value) {
  sql(`update public.game_sessions
    set lifecycle_state='${value ? "paused" : "active"}',status='${value ? "disabled" : "active"}'
    where id=${sqlLiteral(game.id)};`);
}
setPaused(paused, true);

function readFacts(game) {
  return JSON.parse(sql(`select jsonb_build_object(
    'businessCloses',(select count(*) from public.business_operating_period_close_receipts where game_session_id=${sqlLiteral(game.id)}),
    'businessClaims',(select count(*) from public.business_operating_period_claims where game_session_id=${sqlLiteral(game.id)}),
    'payrollRuns',(select count(*) from public.business_payroll_runs where game_session_id=${sqlLiteral(game.id)}),
    'taxAssessments',(select count(*) from public.business_gross_receipts_tax_assessments where game_session_id=${sqlLiteral(game.id)}),
    'taxPayments',(select count(*) from public.business_gross_receipts_tax_payments where game_session_id=${sqlLiteral(game.id)}),
    'bankTransfers',(select count(*) from public.bank_transactions where game_session_id=${sqlLiteral(game.id)}),
    'fxStatus',(select status from private.fx_order_runtime_state where game_session_id=${sqlLiteral(game.id)}),
    'fxCloses',(select count(*) from public.fx_settlement_receipts where game_session_id=${sqlLiteral(game.id)}),
    'fxClaims',(select count(*) from public.fx_order_events where game_session_id=${sqlLiteral(game.id)} and event_type='claimed'),
    'fxJournalLines',(select count(*) from public.ledger_entries l join public.fx_settlement_receipts r
      on r.game_session_id=l.game_session_id and r.bank_transaction_id=l.bank_transaction_id
      where r.game_session_id=${sqlLiteral(game.id)})
  )::text;`));
}

async function workerTransport(url, options) {
  const request = new Request(url, options);
  if (new URL(url).pathname.endsWith("/banking-fx-orchestrator")) {
    return handleBankingFxOrchestratorRequest(request, {
      now: () => fxClock,
      createRepository: () => new SupabaseStandardFxOrderSettlementRepository(client),
    });
  }
  assert.equal(new URL(url).pathname, "/functions/v1/business-operations-worker");
  assert.equal(request.headers.get("apikey"), environment.SUPABASE_PUBLISHABLE_KEY);
  const authorization = await authorizeInternalRunnerRequest(request, {
    runnerName: "business-operations-worker",
    internalSecretHeader: BUSINESS_OPERATIONS_WORKER_INTERNAL_HEADER,
    dependencies: {
      readSecret: () => environment.STOCK_MARKET_RUNNER_SECRET,
      claimNonce: (claim) => rpc("claim_internal_runner_nonce_v2", {
        p_runner_name: claim.runnerName, p_nonce_hash: claim.nonceHash,
        p_timestamp_seconds: claim.timestampSeconds, p_expires_at: claim.expiresAt,
      }),
    },
  });
  return authorization.ok ? handleBusinessOperationsWorkerRequest(authorization.request, {
    readRunnerSecret: () => environment.STOCK_MARKET_RUNNER_SECRET,
    createRepository: () => new SupabaseBusinessOperationsRepository(client),
  }) : authorization.response;
}

const tick = (job) => runEconomyWorkerTick({ job, target: "disposable", environment, fetchImpl: workerTransport });
const tickBoth = () => Promise.all([tick("business-operating-periods"), tick("standard-fx-settlement")]);

async function verifyConcurrentTicks(run) {
  const deadlocksBefore = fxSettlementDeadlocks;
  const receipts = await run();
  const failures = receipts.filter(({ ok }) => !ok);
  assert.equal(failures.length, fxSettlementDeadlocks - deadlocksBefore, JSON.stringify(receipts));
  if (failures.length > 0) {
    assert.equal(failures.length, 1, JSON.stringify(receipts));
    const [failed] = failures;
    assert.equal(failed.job, "standard-fx-settlement");
    assert.equal(failed.counts.retryableFailedCount, 1);
    assert.equal(failed.counts.terminalFailedCount, 0);
    // An interrupted FX settlement retains its reservation and lease until the next eligible tick.
    fxClock = new Date(fxClock.getTime() + 301_000);
    const recovered = await tick("standard-fx-settlement");
    assert.equal(recovered.ok, true, JSON.stringify(recovered));
    assert.equal(recovered.counts.appliedCount, 1);
    receipts.push(recovered);
  }
  return receipts;
}

const activeBefore = readFacts(active);
const pausedBefore = readFacts(paused);
assert.equal(pausedBefore.fxStatus, "pending");
const initial = await verifyConcurrentTicks(async () => (await Promise.all([tickBoth(), tickBoth()])).flat());
assert.equal(initial.reduce((sum, result) => sum + (result.counts.closedCount ?? 0), 0), 1);
assert.equal(initial.reduce((sum, result) => sum + (result.counts.appliedCount ?? 0), 0), 1);
const activeAfter = readFacts(active);
assert.equal(activeAfter.businessCloses, 1);
assert.equal(activeAfter.payrollRuns, activeBefore.payrollRuns + 1);
assert.equal(activeAfter.fxCloses, 1);
assert.ok(activeAfter.fxJournalLines >= 2);
assert.deepEqual(readFacts(paused), pausedBefore);

setPaused(paused, false);
const [leased] = await rpc("claim_due_standard_fx_orders_v1", {
  p_worker_name: "audit-worker-interrupted", p_limit: 1, p_lease_seconds: 300, p_now: fxClock.toISOString(),
});
assert.equal(leased.game_session_id, paused.id);
setPaused(paused, true);
const denied = await client.rpc("settle_standard_fx_order_v1", {
  p_game_session_id: paused.id, p_order_key: leased.order_key,
  p_lease_token: leased.lease_token, p_now: fxClock.toISOString(),
});
assert.equal(denied.error?.message, "FX_ORDER_GAME_INACTIVE");
const deniedFailure = await client.rpc("fail_standard_fx_order_v1", {
  p_game_session_id: paused.id, p_order_key: leased.order_key, p_lease_token: leased.lease_token,
  p_error_code: "FX_ORDER_RESERVATION_CONFLICT", p_now: fxClock.toISOString(),
});
assert.equal(deniedFailure.error?.message, "FX_ORDER_GAME_INACTIVE");
fxClock = new Date(fxClock.getTime() + 301_000);
const held = await tickBoth();
assert.ok(held.every(({ ok }) => ok));
assert.equal(readFacts(paused).fxClaims, 1);
assert.equal(readFacts(paused).fxCloses, 0);

setPaused(paused, false);
const fxDeadlocksBeforeResume = fxSettlementDeadlocks;
const resumed = await verifyConcurrentTicks(tickBoth);
assert.equal(resumed[0].counts.closedCount, 1);
assert.equal(resumed.reduce((sum, result) => sum + (result.counts.appliedCount ?? 0), 0), 1);
const resumedAfter = readFacts(paused);
assert.equal(resumedAfter.businessCloses, 1);
assert.equal(resumedAfter.payrollRuns, pausedBefore.payrollRuns + 1);
assert.equal(resumedAfter.fxCloses, 1);
assert.equal(resumedAfter.fxClaims, 2 + fxSettlementDeadlocks - fxDeadlocksBeforeResume);
assert.ok(resumedAfter.fxJournalLines >= 2);

const backlog = await tickBoth();
assert.ok(backlog.every(({ ok }) => ok), JSON.stringify(backlog));
assert.equal(backlog[0].counts.closedCount, 1);
assert.equal(backlog[1].counts.appliedCount, 0);
const afterBacklog = readFacts(paused);
assert.equal(afterBacklog.businessCloses, 2);
assert.equal(afterBacklog.payrollRuns, pausedBefore.payrollRuns + 2);
assert.equal(afterBacklog.fxCloses, 1);
assert.equal(afterBacklog.fxClaims, resumedAfter.fxClaims);
assert.equal(afterBacklog.fxJournalLines, resumedAfter.fxJournalLines);

const idle = await tickBoth();
assert.ok(idle.every(({ ok }) => ok), JSON.stringify(idle));
assert.equal(idle[0].counts.closedCount, 0);
assert.equal(idle[1].counts.appliedCount, 0);
assert.deepEqual(readFacts(active), activeAfter);
assert.deepEqual(readFacts(paused), afterBacklog);
console.log(JSON.stringify({ ok: true, transport: "actual caller and authenticated handlers with native PostgREST", initial, held, resumed, backlog, idle }));
