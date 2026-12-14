import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { backupMetadata, databaseEnvironment, migrationEvidence, readBackupInventory } from "./production-preflight.mjs";
import { TARGETS } from "./contract.mjs";

const production = TARGETS.production;
const connection = `postgresql://postgres.${production}:fake%21@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres`;
const providerFixture = {
  region: "fake-region",
  pitr_enabled: true,
  walg_enabled: true,
  backups: [{
    id: 321,
    inserted_at: "2026-12-10T00:05:00.000+00:00",
    is_physical_backup: true,
    status: "COMPLETED",
    signed_url: "signed-url-sentinel",
  }],
  physical_backup_data: {
    earliest_physical_backup_date_unix: 1796817600,
    latest_physical_backup_date_unix: 1796828400,
    unexpected: "window-content-sentinel",
  },
};

test("binds the child database process to the production project and verify-full TLS", () => {
  const environment = databaseEnvironment(connection + "?sslmode=verify-full", "/usr/bin");
  assert.equal(environment.PGHOST, "aws-0-ap-northeast-2.pooler.supabase.com");
  assert.equal(environment.PGUSER, `postgres.${production}`);
  assert.equal(environment.PGPASSWORD, "fake!");
  assert.equal(environment.PGSSLMODE, "verify-full");
  assert.match(environment.PGSSLROOTCERT, /supabase-ca-bundle\.crt$/u);
  assert.match(environment.PGOPTIONS, /default_transaction_read_only=on/u);
  assert.match(environment.PGOPTIONS, /statement_timeout=30000 -c lock_timeout=5000/u);
  assert.equal(environment.PGDATABASE, "postgres");
  assert.equal(databaseEnvironment(`postgres://postgres:fake@db.${production}.supabase.co/postgres`).PGPORT, "5432");
});

test("refuses wrong project, caller-controlled libpq connection settings and alternate databases", () => {
  for (const invalid of [
    connection.replace(production, TARGETS.staging),
    connection.replace("pooler.supabase.com", "pooler.supabase.com.example.com"),
    connection.replace(/\/postgres$/u, "/another_database"),
    connection.replace(":5432", ":1234"),
    connection + "?sslmode=require",
    connection + "?sslmode=verify-full&sslmode=disable",
    connection + "?sslrootcert=/tmp/ca",
    connection + "?options=-c%20default_transaction_read_only%3Doff",
    connection + "?hostaddr=127.0.0.1",
  ]) {
    assert.throws(() => databaseEnvironment(invalid));
  }
});

test("publishes only ordered migration identities and statement digests", () => {
  const supported = [
    { name: "", version: "20260920081400", statementCount: null, statementSha256: null },
    { name: "older_runtime_v1", version: "20261102144503", statementCount: 1, statementSha256: "1".repeat(64) },
  ];
  assert.deepEqual(migrationEvidence(JSON.stringify(supported)), { projectRef: production, migrations: supported });
  for (const invalid of [
    "[]",
    JSON.stringify([{ ...supported[1], statements: ["raw-statement-sentinel"] }]),
    JSON.stringify([{ ...supported[1], name: "https://unexpected.example.com" }]),
    JSON.stringify([supported[1], supported[1]]),
    JSON.stringify([{ ...supported[1], statementCount: 2, statementSha256: null }]),
    JSON.stringify([{ ...supported[0], statementSha256: "1".repeat(64) }]),
  ]) {
    assert.throws(() => migrationEvidence(invalid));
  }
});

test("requests only the fixed production backup metadata endpoint and publishes allowlisted values", async () => {
  const result = await readBackupInventory("management-input-sentinel", async (url, init) => {
    assert.equal(url, `https://api.supabase.com/v1/projects/${production}/database/backups`);
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.Authorization, "Bearer management-input-sentinel");
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(init.body, undefined);
    return Response.json(providerFixture);
  });
  assert.equal(result.status, "observed");
  assert.equal(result.pitrEnabled, true);
  assert.deepEqual(result.backups, [{ id: 321, insertedAt: "2026-12-10T00:05:00.000Z", physical: true, status: "COMPLETED" }]);
  assert.match(result.physicalRecoveryWindow.earliest, /^2026-/u);
  assert.doesNotMatch(JSON.stringify(result), /sentinel|region|signed_url/u);
  assert.equal(backupMetadata({ ...providerFixture, backups: [], physical_backup_data: null }).physicalRecoveryWindow.earliest, null);
});

test("reports missing credentials, provider rejects, network errors and malformed metadata without response content", async () => {
  assert.deepEqual(await readBackupInventory("", () => assert.fail("Unexpected provider request")), {
    status: "unavailable", reason: "management_credential_missing",
  });
  assert.deepEqual(await readBackupInventory("available", async () => new Response("provider-error-sentinel", { status: 403 })), {
    status: "unavailable", reason: "provider_response_failed", httpStatus: 403,
  });
  assert.deepEqual(await readBackupInventory("available", async () => { throw new Error("network-error-sentinel"); }), {
    status: "unavailable", reason: "provider_request_failed",
  });
  assert.deepEqual(await readBackupInventory("available", async () => Response.json({
    ...providerFixture, backups: [{ ...providerFixture.backups[0], inserted_at: "url-sentinel" }],
  })), { status: "unavailable", reason: "provider_metadata_invalid" });
});

test("workflow admits only explicit exact-main production capture and uploads only sanitized outputs", async () => {
  const workflow = await readFile(new URL("../../.github/workflows/econovaria-production-release-preflight.yml", import.meta.url), "utf8");
  assert.match(workflow, /\non:\n  workflow_dispatch:/u);
  assert.doesNotMatch(workflow, /^  (pull_request|push|schedule|workflow_run):/mu);
  assert.match(workflow, /github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main' && github\.run_attempt == 1 && inputs\.capture_authorized == true/u);
  assert.match(workflow, /test "\$REQUESTED_SHA" = "\$GITHUB_SHA"/u);
  assert.match(workflow, /test "\$\(git rev-parse origin\/main\)" = "\$GITHUB_SHA"/u);
  assert.match(workflow, /environment: production/u);
  assert.match(workflow, /contents: read/u);
  assert.doesNotMatch(workflow, /contents: write|db push|deploy|production-schema\.json/u);
  assert.ok(workflow.indexOf("Inspect provider backup metadata") < workflow.indexOf("Upload allowlisted production evidence"));
  assert.doesNotMatch(workflow, /require-backups/u);
});

test("runtime metadata snapshot stays read-only and projects no commands or primary keys", async () => {
  const sql = await readFile(new URL("./production-runtime-scope.sql", import.meta.url), "utf8");
  assert.match(sql, /^begin transaction isolation level repeatable read read only;/u);
  assert.match(sql, /rollback;\s*$/u);
  assert.match(sql, /econovaria-autonomous-timed-services-v1/u);
  assert.match(sql, /econovaria-game-data-purge-scheduler-v1/u);
  assert.match(sql, /'friendshipCleanupBlocking', count\(\*\) filter \(\s*where status not in \('completed','cancelled','failed'\)\s*and \(status = 'db_deleting' or db_delete_cursor <> 0\)/u);
  assert.doesNotMatch(sql, /\b(insert into|update\s+\S+\s+set|delete from|create|truncate|select \*)\b/iu);
  assert.doesNotMatch(sql, /'command'|'jobname'|'jobid'|'userId'|'email'|'path'/u);
});

test("capture commands expose missing provider inventory alongside database evidence", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "econovaria-preflight-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "psql"), `#!/bin/sh
case "$*" in
  *' -f -')
    /bin/cat >/dev/null
    printf '[{"name":"fixture","version":"20261208000000","statementCount":null,"statementSha256":null}]\\n' ;;
  *export-schema-fingerprint.sql)
    printf '{"schemaVersion":"econovaria.release-integrity.raw-schema-evidence.v1","signature":"schema-body-sentinel"}\\n' ;;
  *production-runtime-scope.sql)
    printf '{"capturedAt":"2026-12-10T00:00:00Z","cron":null}\\n' ;;
  *) printf 'unexpected-invocation-sentinel\\n' >&2; exit 1 ;;
esac
`, { mode: 0o700 });
  const runner = fileURLToPath(new URL("./production-preflight.mjs", import.meta.url));
  const env = {
    PATH: dir,
    GITHUB_SHA: "a".repeat(40),
    GITHUB_RUN_ID: "12345",
    GITHUB_RUN_ATTEMPT: "1",
    RUNNER_TEMP: dir,
  };
  const capture = (command, additionalEnv) => spawnSync(process.execPath, [runner, command], {
    env: { ...env, ...additionalEnv }, encoding: "utf8",
  });
  assert.equal(capture("database", { SUPABASE_DB_URL: connection }).status, 0);
  const inventory = capture("backups");
  assert.equal(inventory.status, 0);
  assert.match(inventory.stderr, /::warning::.*management_credential_missing.*restore rehearsal is required for release/u);
  const directory = join(dir, "econovaria-production-release-preflight");
  const contents = await readdir(directory);
  assert.deepEqual(contents.sort(), [
    "production-backup-inventory.json", "production-database-receipt.json",
    "production-ledger.json", "production-runtime-scope.json",
  ]);
  for (const file of contents) {
    assert.doesNotMatch(await readFile(join(directory, file), "utf8"), /sentinel|fake!/u);
  }
  const receipt = JSON.parse(await readFile(join(directory, "production-database-receipt.json"), "utf8"));
  const ledger = JSON.parse(await readFile(join(directory, "production-ledger.json"), "utf8"));
  const backup = JSON.parse(await readFile(join(directory, "production-backup-inventory.json"), "utf8"));
  assert.equal(backup.projectRef, production);
  assert.equal(backup.status, "unavailable");
  assert.equal(backup.reason, "management_credential_missing");
  assert.equal(ledger.projectRef, production);
  assert.deepEqual(ledger.migrations, [{ name: "fixture", version: "20261208000000", statementCount: null, statementSha256: null }]);
  assert.equal(receipt.sourceCommit, env.GITHUB_SHA);
  assert.equal(receipt.projectRef, production);
  assert.match(receipt.schemaSha256, /^[a-f0-9]{64}$/u);
  assert.equal(receipt.schemaEvidence, "digest_only");
  await writeFile(join(dir, "psql"), '#!/bin/sh\nprintf "private-stderr-sentinel\\n" >&2\nexit 1\n', { mode: 0o700 });
  const failure = capture("database", { SUPABASE_DB_URL: connection });
  assert.equal(failure.status, 1);
  assert.equal(failure.stderr, "Production release evidence capture failed.\n");
});
