import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { digest, TARGETS } from "./contract.mjs";
import { databaseEnvironment, migrationEvidence } from "./production-preflight.mjs";
import { verifyLedgerProvenance } from "./ledger-provenance.mjs";

const policy = JSON.parse(readFileSync(new URL("./ledger-provenance.json", import.meta.url), "utf8"));
const migrations = fileURLToPath(new URL("../../backend/supabase/migrations/", import.meta.url));
const holdCheck = readFileSync(new URL("../operations/loan-purge-cutover/guard-held.sql", import.meta.url), "utf8");
const repo = "kohnerbouchard-star/Student-Profile";
const sha = /^[0-9a-f]{40}$/u;
const sha256 = /^[0-9a-f]{64}$/u;
const receiptUrl = /^https:\/\/github\.com\/kohnerbouchard-star\/Student-Profile\/(?:actions\/runs\/[1-9][0-9]*|blob\/[0-9a-f]{40}\/docs\/operations\/evidence\/[a-zA-Z0-9_./-]+)$/u;

export function checkedReceipt(env, clock = Date.now()) {
  assert(env.GITHUB_ACTIONS === "true" && env.GITHUB_EVENT_NAME === "workflow_dispatch" &&
    env.GITHUB_REF === "refs/heads/main" && env.GITHUB_REPOSITORY === repo &&
    env.GITHUB_RUN_ATTEMPT === "1", "Requires a first protected main dispatch");
  assert(env.DECEMBER_APPLY_CONFIRM === "APPLY DECEMBER 8 PRODUCTION" &&
    sha.test(env.GITHUB_SHA ?? "") && env.DECEMBER_APPLY_SOURCE === env.GITHUB_SHA, "Exact write confirmation missing");
  const r = JSON.parse(env.DECEMBER_APPLY_RECEIPT || "null");
  assert(r && r.sourceCommit === env.GITHUB_SHA && r.projectRef === TARGETS.production &&
    r.migrationSourceSha256 === policy.canonicalSource.sourceSha256, "Protected cutover receipt missing or mismatched");
  assert([r.stagingEvidence, r.restoreEvidence, r.rollbackEvidence, r.callerAndWorkerEvidence].every(x => receiptUrl.test(x ?? "")) &&
    sha256.test(r.backupSha256 ?? "") && sha256.test(r.stagingLedgerSha256 ?? "") &&
    /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/u.test(r.operator ?? "") &&
    /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/u.test(r.rollbackOwner ?? ""),
    "Protected cutover receipt is incomplete");
  const start = Date.parse(r.windowStart), end = Date.parse(r.windowEnd), quiet = Date.parse(r.callersQuiescentSince);
  assert(start <= quiet && quiet <= clock - 435_000 && clock + 1_200_000 < end &&
    end - start <= 7_200_000, "Maintenance window or caller drain is unqualified");
  assert(/^[0-9a-f-]{36}$/u.test(r.purger?.id ?? "") && Number.isSafeInteger(r.purger?.version) &&
    r.purger.version > 0 && Number.isSafeInteger(r.purger.updatedAt) && r.purger.updatedAt > 0 && sha256.test(r.purger.bundleSha256 ?? ""),
    "Matching production purger identity is missing");
  return r;
}

export function stripWrapper(raw) {
  const markers = raw.match(/^(?:begin|commit|rollback|abort|start transaction)[ \t]*;[ \t]*$/gimu) ?? [];
  assert(markers.length === 2 && /^begin;/iu.test(markers[0]) && /^commit;[ \t]*\n?$/iu.test(raw.split("\n").slice(-2).join("\n")) &&
    !/^(?:[ \t]*)\\/mu.test(raw), "Unsupported migration transaction envelope");
  return raw.replace(/^begin;[ \t]*$/imu, "").replace(/^commit;[ \t]*$/imu, "");
}

const ledger = String.raw`select jsonb_agg(jsonb_build_object(
  'version', version, 'name', coalesce(name, ''),
  'statementCount', cardinality(statements),
  'statementSha256', encode(sha256(convert_to(array_to_string(statements, E'\n'), 'UTF8')), 'hex')
) order by version) from supabase_migrations.schema_migrations`;
const literal = (s) => "convert_from(decode('" + Buffer.from(s).toString("hex") + "', 'hex'), 'UTF8')";

const callersHeld = `DO $december_hold$ BEGIN
  IF (SELECT count(*) FROM cron.job WHERE
    (jobname = 'econovaria-autonomous-timed-services-v1' OR command LIKE '%run_due_autonomous_timed_services_v1%')) <> 1
  OR EXISTS (SELECT FROM cron.job j WHERE
    (j.jobname = 'econovaria-autonomous-timed-services-v1' OR j.command LIKE '%run_due_autonomous_timed_services_v1%'
      OR j.command LIKE '%/functions/v1/business-operations-worker%' OR j.command LIKE '%/functions/v1/banking-fx-orchestrator%')
    AND (j.active OR EXISTS (SELECT FROM cron.job_run_details r WHERE r.jobid=j.jobid AND r.end_time IS NULL)))
  OR EXISTS (SELECT FROM net.http_request_queue WHERE
    url LIKE '%/functions/v1/business-operations-worker%' OR url LIKE '%/functions/v1/banking-fx-orchestrator%')
  THEN RAISE EXCEPTION 'December scheduled callers are not held'; END IF;
  IF EXISTS (SELECT FROM public.business_manufacturing_jobs WHERE status='in_progress' AND completion_lease_expires_at > now())
     OR EXISTS (SELECT FROM public.business_operating_period_claims WHERE status='claimed' AND lease_expires_at > now())
     OR EXISTS (SELECT FROM private.fx_order_runtime_state WHERE status='claimed' AND lease_expires_at > now())
  THEN RAISE EXCEPTION 'Active December worker leases remain'; END IF;
END $december_hold$;`;
function assertLedger(rows, label) {
  const v = literal(JSON.stringify(rows));
  return "DO $december_ledger$ BEGIN IF (" + ledger + ") IS DISTINCT FROM " + v +
    "::jsonb THEN RAISE EXCEPTION 'December " + label + " ledger mismatch'; END IF; END $december_ledger$;";
}

export function renderTransaction({ staging, production, migrationDirectory = migrations }) {
  verifyLedgerProvenance({ state: "before", staging, production, migrationsDirectory: migrationDirectory });
  const rows = [...production.migrations];
  const bodies = policy.postCutoff.forwardMigrations.map(({ name, version, rawSourceSha256 }) => {
    const bytes = readFileSync(join(migrationDirectory, version + "_" + name + ".sql"));
    assert.equal(digest(bytes), rawSourceSha256, "Migration bytes changed: " + version);
    const raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    assert(Buffer.from(raw).equals(bytes), "Migration encoding changed: " + version);
    rows.push({ version, name, statementCount: 1, statementSha256: rawSourceSha256 });
    return stripWrapper(raw) + "\nINSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('" +
      version + "','" + name + "',ARRAY[" + literal(raw) + "]);";
  });
  rows.sort((a, b) => a.version.localeCompare(b.version));
  verifyLedgerProvenance({ state: "after", staging, production: { ...production, migrations: rows }, migrationsDirectory: migrationDirectory });
  return [
    "BEGIN READ WRITE;",
    "SET LOCAL lock_timeout='5s';",
    "SET LOCAL statement_timeout='120s';",
    "LOCK TABLE supabase_migrations.schema_migrations, private.game_data_purge_control, private.game_data_purge_requests IN SHARE ROW EXCLUSIVE MODE;",
    assertLedger(production.migrations, "before"),
    holdCheck, callersHeld, ...bodies, holdCheck, callersHeld,
    assertLedger(rows, "after"), "COMMIT;", "",
  ].join("\n");
}

// Do not print psql diagnostics: they can contain connection or database details.
function psql(connection, sql, timeout) {
  const result = spawnSync("psql", ["-X", "-w", "-qAt", "-v", "ON_ERROR_STOP=1", "-f", "-"], {
    env: connection, input: sql, encoding: "utf8", timeout, maxBuffer: 4 * 1024 * 1024,
  });
  assert.equal(result.status, 0, "Database command did not confirm success; reconcile live state before any retry");
  return result.stdout;
}

export async function verifyPurger(env, expected, fetchProvider = fetch) {
  assert(env.SUPABASE_ACCESS_TOKEN, "Provider read credential missing");
  const url = "https://api.supabase.com/v1/projects/" + TARGETS.production + "/functions/game-data-purger";
  const res = await fetchProvider(url, {
    headers: { Authorization: "Bearer " + env.SUPABASE_ACCESS_TOKEN },
    redirect: "error", signal: AbortSignal.timeout(10_000),
  });
  const row = res.ok ? await res.json() : null;
  assert(row?.id === expected.id && row.slug === "game-data-purger" && row.status === "ACTIVE" &&
    row.version === expected.version && row.updated_at === expected.updatedAt &&
    row.ezbr_sha256 === expected.bundleSha256, "Production purger changed after review");
}

async function main(env, stagingPath) {
  const receipt = checkedReceipt(env);
  const evidence = readFileSync(stagingPath);
  assert.equal(digest(evidence), receipt.stagingLedgerSha256, "Current staging ledger differs from reviewed evidence");
  const staging = JSON.parse(evidence);
  const connection = databaseEnvironment(env.SUPABASE_DB_URL, env.PATH);
  const capture = () => migrationEvidence(psql(connection, ledger + ";\n", 40_000));
  const before = capture();
  const transaction = renderTransaction({ staging, production: before });
  // Production credential defaults to read-only. Only this exact transaction
  // requests READ WRITE. The checkout and current-main gates run in Actions.
  await verifyPurger(env, receipt.purger);
  checkedReceipt(env);
  psql(connection, transaction, 1_170_000);
  await verifyPurger(env, receipt.purger);
  const result = verifyLedgerProvenance({ state: "after", staging, production: capture() });
  console.log(JSON.stringify(result));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.env, process.argv[2]).catch(() => {
    console.error("December apply did not complete verification. Do not retry or resume callers until the live ledger and worker are reconciled.");
    process.exitCode = 1;
  });
}
