import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { stable } from "./common.mjs";
import { splitSqlStatements } from "./migration-risk.mjs";
import { captureMigrationLedgerSql, discoverMigrations, planMigrations, renderMigrationTransaction, verifyAppliedPlan } from "./migrations.mjs";
import { compareSchemaSnapshots } from "./schema-compare.mjs";
import { schemaCaptureSqlPaths } from "./schema.mjs";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const sourceDirectory = "backend/supabase/migrations";
const policyFile = "config/release/migration-policy.json";
const baseline = JSON.parse(readFileSync(new URL("../../config/release/ledger-baseline.json", import.meta.url), "utf8"));
const configuration = JSON.parse(readFileSync(new URL("../../config/release/environments.json", import.meta.url), "utf8"));
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const literal = (text) => `convert_from(decode('${Buffer.from(text).toString("hex")}', 'hex'), 'UTF8')`;

// A standalone native-engine check, not a hosted release or full application
// replay. It never accepts a database URL and uses no sockets or network access.
export function runNativeMigrationChecks({ binaryDirectory = process.env.RELEASE_PG_BIN,
  shareDirectory = process.env.RELEASE_PG_SHARE } = {}) {
  if (!binaryDirectory) {
    const found = spawnSync("pg_config", ["--bindir"], { encoding: "utf8", timeout: 5000 });
    if (found.status === 0) binaryDirectory = found.stdout.trim();
  }
  assert(binaryDirectory && existsSync(path.join(binaryDirectory, "postgres")) && existsSync(path.join(binaryDirectory, "initdb")),
    "Native PostgreSQL server tools are required; set RELEASE_PG_BIN to the directory containing postgres and initdb");
  const directory = mkdtempSync(path.join(tmpdir(), "release-native-postgres-"));
  const root = path.join(directory, "source");
  const data = path.join(directory, "database");
  const exportFile = path.join(directory, "result.json");
  const env = { PATH: process.env.PATH, LANG: "C", LC_ALL: "C" };
  if (process.env.LD_LIBRARY_PATH) env.LD_LIBRARY_PATH = process.env.LD_LIBRARY_PATH;
  const checks = [];
  try {
    // Keep the native transaction cases on the same frozen schema as their synthetic ledger.
    const cutoff = "20261208220500";
    const currentSources = discoverMigrations(repository);
    const historicalSources = currentSources.filter((row) => row.version <= cutoff);
    mkdirSync(path.join(root, sourceDirectory), { recursive: true });
    for (const row of historicalSources) {
      cpSync(path.join(repository, row.path), path.join(root, row.path));
    }
    mkdirSync(path.join(root, "config/release"), { recursive: true });
    cpSync(path.join(repository, policyFile), path.join(root, policyFile));
    const initArgs = ["-D", data, "-A", "trust", "-U", "release_fixture", "--no-locale", "-E", "UTF8"];
    if (shareDirectory) initArgs.push("-L", shareDirectory);
    const initialized = spawnSync(path.join(binaryDirectory, "initdb"), initArgs, { env, encoding: "utf8", timeout: 60000 });
    assert.equal(initialized.status, 0, "Disposable native PostgreSQL initialization failed");
    const single = (sql, expectedFailure = false) => {
      const result = spawnSync(path.join(binaryDirectory, "postgres"), ["--single", "-D", data, "-j", "postgres"], {
        env, encoding: "utf8", input: `${sql}\n\n`, timeout: 60000, maxBuffer: 32 * 1024 * 1024,
      });
      assert.equal(result.status, 0, "Disposable PostgreSQL backend failed to complete");
      const failed = /\b(?:ERROR|FATAL|PANIC):/u.test(result.stderr);
      assert.equal(failed, expectedFailure, expectedFailure ? "Expected SQL failure did not occur" : "Unexpected native SQL failure");
    };
    const query = (sql) => {
      rmSync(exportFile, { force: true });
      // The task-generated path contains only mkdtemp's safe path components.
      assert(!exportFile.includes("'"), "Unexpected temporary export path");
      single(`COPY (${sql.replace(/;\s*$/u, "")}) TO '${exportFile}' WITH (FORMAT csv);`);
      const line = readFileSync(exportFile, "utf8").replace(/\n$/u, "");
      return JSON.parse(line.startsWith('"') ? line.slice(1, -1).replaceAll('""', '"') : line);
    };
    const projectRef = configuration.environments.staging.supabase.projectRef;
    const capture = () => query(captureMigrationLedgerSql(projectRef));
    const makePlan = () => planMigrations({ root, environment: "staging", projectRef, ledger: capture() });
    const aliases = new Map(baseline.postCutoff.aliases.map((row) => [row.canonicalVersion, row]));
    const december = new Map(baseline.postCutoff.forwardMigrations.map((row) => [row.version, row]));
    const seedRows = historicalSources.map((row) => {
      const raw = readFileSync(path.join(root, row.path), "utf8");
      const alias = aliases.get(row.version);
      const forward = december.get(row.version);
      const statements = alias ? splitSqlStatements(raw).map((part) => part.sql.trim().replace(/;$/u, ""))
        : [forward ? raw.replace(/\n$/u, "") : raw];
      if (alias) {
        assert.equal(statements.length, alias.stagingStatementCount, "Real source alias statement count changed");
        assert.equal(sha256(statements.join("\n")), alias.stagingStatementSha256, "Real source alias reconstruction changed");
      }
      if (forward) assert.equal(sha256(statements[0]), forward.stagingStatementSha256, "Real December staged source changed");
      return `(${literal(row.version)}, ${literal(row.name)}, ARRAY[${statements.map(literal).join(",")}])`;
    });
    single(`CREATE SCHEMA supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY, name text, statements text[]);
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ${seedRows.join(",\n")};`);
    // Separately qualify the full repository plan without applying pending app SQL to this fixture.
    const candidatePlan = planMigrations({ root: repository, environment: "staging", projectRef, ledger: capture() });
    assert.deepEqual(candidatePlan.pending.map(({ risk: _risk, ...row }) => row),
      currentSources.filter((row) => row.version > cutoff), "Current migration suffix differs from the pending plan");
    checks.push("current source suffix is planned with its exact bytes and remains unapplied");
    const baselinePlan = makePlan();
    assert.equal(baselinePlan.pending.length, 0);
    single(renderMigrationTransaction({ plan: baselinePlan, root }));
    verifyAppliedPlan(baselinePlan, capture());
    checks.push("real-byte historical ledger and guarded no-op");

    const append = (version, name, sql, riskClass = "B") => {
      writeFileSync(path.join(root, sourceDirectory, `${version}_${name}.sql`), sql);
      const policy = JSON.parse(readFileSync(path.join(root, policyFile), "utf8"));
      policy.migrations[version] = { riskClass, reason: "Disposable native transaction and ledger proof.", transactional: true,
        requiredWorkers: [], affectedCallers: ["disposable-fixture"] };
      writeFileSync(path.join(root, policyFile), JSON.stringify(policy));
      return discoverMigrations(root).find((row) => row.version === version);
    };
    const success = append("20261215090000", "native_apply_fixture", "BEGIN;\r\nCREATE TABLE public.native_fixture(id bigint PRIMARY KEY, note text);\r\nINSERT INTO public.native_fixture VALUES (1, 'raw '' quote; Δ');\r\nCOMMIT;\r\n");
    const successPlan = makePlan();
    single(renderMigrationTransaction({ plan: successPlan, root }));
    verifyAppliedPlan(successPlan, capture());
    assert.equal(query("SELECT to_jsonb(note) FROM public.native_fixture WHERE id = 1"), "raw ' quote; Δ");
    assert.equal(capture().migrations.find((row) => row.version === success.version).statementSha256, success.sha256);
    checks.push("DDL and exact raw UTF-8 ledger commit together");

    append("20261215100000", "native_first_batch_fixture", "BEGIN;\nCREATE TABLE public.native_batch_fixture(id bigint);\nCOMMIT;\n");
    append("20261215110000", "native_second_batch_fixture", "BEGIN;\nSELECT 1 / 0;\nCOMMIT;\n");
    const failurePlan = makePlan();
    single(renderMigrationTransaction({ plan: failurePlan, root }), true);
    assert.equal(stable(capture()), stable(failurePlan.beforeLedger), "Failed batch changed migration history");
    assert.equal(query("SELECT to_jsonb(to_regclass('public.native_batch_fixture') IS NULL)"), true);
    checks.push("mid-batch failure rolls back prior DDL and ledger inserts");

    append("20261215110000", "native_second_batch_fixture", "BEGIN;\nCREATE TABLE public.native_second_fixture(id bigint);\nCOMMIT;\n");
    const repaired = makePlan();
    single(renderMigrationTransaction({ plan: repaired, root }));
    verifyAppliedPlan(repaired, capture());
    checks.push("corrected unapplied batch commits once");

    append("20261215120000", "native_stale_fixture", "BEGIN;\nCREATE TABLE public.native_stale_fixture(id bigint);\nCOMMIT;\n");
    const stale = makePlan();
    single(`UPDATE supabase_migrations.schema_migrations SET statements = ARRAY['changed after planning'] WHERE version = '${success.version}';`);
    const changedBeforeApply = capture();
    single(renderMigrationTransaction({ plan: stale, root }), true);
    assert.equal(stable(capture()), stable(changedBeforeApply), "Stale plan changed migration history");
    assert.equal(query("SELECT to_jsonb(to_regclass('public.native_stale_fixture') IS NULL)"), true);
    single(`UPDATE supabase_migrations.schema_migrations SET statements = ARRAY[${literal(readFileSync(path.join(root, success.path), "utf8"))}] WHERE version = '${success.version}';`);
    checks.push("stale full-ledger snapshot blocks every pending DDL statement");

    single("CREATE TABLE public.native_maintenance(held boolean NOT NULL); INSERT INTO public.native_maintenance VALUES (true);");
    append("20261215130000", "native_guard_fixture", "BEGIN;\nCREATE TABLE public.native_guard_fixture(id bigint);\nUPDATE public.native_maintenance SET held = false;\nCOMMIT;\n", "C");
    const guarded = makePlan();
    const guardSql = "DO $native_hold$ BEGIN IF NOT (SELECT held FROM public.native_maintenance) THEN RAISE EXCEPTION 'Native maintenance hold lost'; END IF; END $native_hold$;";
    single(renderMigrationTransaction({ plan: guarded, root, guardSql }), true);
    assert.equal(stable(capture()), stable(guarded.beforeLedger), "Failed post-apply guard changed history");
    assert.equal(query("SELECT to_jsonb(held) FROM public.native_maintenance"), true);
    assert.equal(query("SELECT to_jsonb(to_regclass('public.native_guard_fixture') IS NULL AND to_regclass('public.native_stale_fixture') IS NULL)"), true);
    checks.push("lost post-apply maintenance guard rolls back the entire batch");

    single(`CREATE SCHEMA private; CREATE SCHEMA economy_private; CREATE SCHEMA cron;
CREATE TABLE cron.job(jobname text, schedule text, active boolean, database text, username text, command text);
CREATE TABLE public.native_guard_bound_fixture(id bigint);
CREATE FUNCTION private.game_purge_guard_100_200_v1() RETURNS trigger LANGUAGE plpgsql AS $guard$ BEGIN RETURN OLD; END; $guard$;
REVOKE ALL ON FUNCTION private.game_purge_guard_100_200_v1() FROM PUBLIC;
CREATE TRIGGER native_bound_guard BEFORE DELETE ON public.native_guard_bound_fixture FOR EACH ROW EXECUTE FUNCTION private.game_purge_guard_100_200_v1();`);
    const snapshot = () => Object.fromEntries(Object.entries(schemaCaptureSqlPaths()).map(([kind, file]) => {
      const statements = splitSqlStatements(readFileSync(file, "utf8"));
      assert.equal(statements.length, 3, "Canonical exporter transaction envelope changed");
      return [kind, query(statements[1].sql)];
    }));
    const namedBefore = snapshot();
    const guardName = namedBefore.schema.structural.routines.find((row) => row.name.startsWith("game_purge_guard_binding_"))?.name;
    assert(guardName, "Generated guard body was omitted from schema capture");
    assert(namedBefore.schema.authorization.routineOwners.some((row) => row.routine === guardName));
    assert(namedBefore.schema.authorization.routineGrants.some((row) => row.routine === guardName));
    assert(namedBefore.catalog.routineSecurity.some((row) => row.name === guardName));
    single("ALTER FUNCTION private.game_purge_guard_100_200_v1() RENAME TO game_purge_guard_300_400_v1;");
    const renamed = snapshot();
    assert.equal(compareSchemaSnapshots(namedBefore.schema, renamed.schema).matched, true, "Generated OID name changed effective schema identity");
    assert.equal(compareSchemaSnapshots(namedBefore.catalog, renamed.catalog).matched, true, "Generated OID name changed runtime catalog identity");
    single("CREATE OR REPLACE FUNCTION private.game_purge_guard_300_400_v1() RETURNS trigger LANGUAGE plpgsql AS $guard$ BEGIN RAISE EXCEPTION 'Native changed guard'; END; $guard$;");
    const changedGuard = snapshot();
    assert.equal(compareSchemaSnapshots(renamed.schema, changedGuard.schema).matched, false, "Changed generated guard body escaped schema comparison");
    assert.equal(compareSchemaSnapshots(renamed.catalog, changedGuard.catalog).matched, false, "Changed generated guard body escaped catalog comparison");
    single("GRANT EXECUTE ON FUNCTION private.game_purge_guard_300_400_v1() TO PUBLIC;");
    const changedGrant = snapshot();
    assert(compareSchemaSnapshots(changedGuard.schema, changedGrant.schema).boundedDiagnostics.categories["authorization.routineGrants"] > 0,
      "Changed generated guard grant escaped schema comparison");
    single("CREATE ROLE native_guard_owner NOLOGIN; ALTER FUNCTION private.game_purge_guard_300_400_v1() OWNER TO native_guard_owner;");
    const changedOwner = snapshot();
    assert(compareSchemaSnapshots(changedGrant.schema, changedOwner.schema).boundedDiagnostics.categories["authorization.routineOwners"] > 0,
      "Changed generated guard owner escaped schema comparison");
    assert(compareSchemaSnapshots(changedGrant.catalog, changedOwner.catalog).boundedDiagnostics.categories["catalog.routineSecurity"] > 0,
      "Changed generated guard owner escaped runtime comparison");
    checks.push("schema/catalog normalize generated names while detecting guard body and authorization drift");
    return {
      schemaVersion: 1, kind: "native-migration-engine-test", status: "passed",
      engine: query("SELECT to_jsonb(current_setting('server_version'))"), mode: "disposable-single-user",
      checks, concurrentClientLockingTested: false, fullApplicationReplayTested: false, hostedTargetsModified: false,
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { console.log(JSON.stringify(runNativeMigrationChecks(), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
