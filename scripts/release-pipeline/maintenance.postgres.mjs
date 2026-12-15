import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { splitSqlStatements } from './migration-risk.mjs';
import { createMaintenanceController, cronSnapshotSql, cronTransitionSql, maintenanceGuardSql } from './maintenance.mjs';
import { continuationCandidate, continuationEvidence, continuationEnvelope } from './maintenance.test-support.mjs';

/** Actual PostgreSQL semantics with a synthetic cron API, never a hosted or running scheduler. */
export async function runNativeMaintenanceChecks({ binaryDirectory = process.env.RELEASE_PG_BIN,
  shareDirectory = process.env.RELEASE_PG_SHARE } = {}) {
  if (!binaryDirectory) {
    const found = spawnSync('pg_config', ['--bindir'], { encoding: 'utf8', timeout: 5000 });
    if (found.status === 0) binaryDirectory = found.stdout.trim();
  }
  assert(binaryDirectory && existsSync(path.join(binaryDirectory, 'postgres')) && existsSync(path.join(binaryDirectory, 'initdb')),
    'PostgreSQL 17 server tools are required; set RELEASE_PG_BIN and, when needed, RELEASE_PG_SHARE.');
  const directory = mkdtempSync(path.join(os.tmpdir(), 'release-maintenance-native-'));
  const data = path.join(directory, 'database');
  const exportFile = path.join(directory, 'query.json');
  const env = { PATH: process.env.PATH, LANG: 'C', LC_ALL: 'C',
    ...(process.env.LD_LIBRARY_PATH ? { LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH } : {}) };
  try {
    const initArgs = ['-D', data, '-A', 'trust', '-U', 'release_fixture', '--no-locale', '-E', 'UTF8'];
    if (shareDirectory) initArgs.push('-L', shareDirectory);
    const initialized = spawnSync(path.join(binaryDirectory, 'initdb'), initArgs, { env, encoding: 'utf8', timeout: 60000 });
    assert.equal(initialized.status, 0, 'Disposable PostgreSQL initialization failed.');
    const single = (sql, expectedFailure = false) => {
      const result = spawnSync(path.join(binaryDirectory, 'postgres'), ['--single', '-D', data, '-j', 'postgres'],
        { env, encoding: 'utf8', input: `${sql}\n\n`, timeout: 60000, maxBuffer: 16 * 1024 * 1024 });
      assert.equal(result.status, 0, 'Disposable PostgreSQL backend did not complete.');
      // Single-user mode can exit zero after an SQL error. State checks below
      // are independent of both that exit code and this diagnostic assertion.
      assert.equal(/\b(?:ERROR|FATAL|PANIC):/u.test(result.stderr), expectedFailure,
        expectedFailure ? 'Expected native SQL rejection was absent.' : 'Native SQL unexpectedly failed.');
    };
    const query = (sql) => {
      assert(!exportFile.includes("'"), 'Unexpected temporary export path.');
      rmSync(exportFile, { force: true });
      single(`BEGIN READ ONLY; SET LOCAL row_security = off; COPY (${sql.replace(/;\s*$/u, '')}) TO '${exportFile}' WITH (FORMAT csv); ROLLBACK;`);
      const line = readFileSync(exportFile, 'utf8').replace(/\n$/u, '');
      return JSON.parse(line.startsWith('"') ? line.slice(1, -1).replaceAll('""', '"') : line);
    };
    const executeRead = async (sql) => {
      const statements = splitSqlStatements(sql);
      assert.equal(statements.length, 4, 'Maintenance capture must retain its read-only transaction envelope and full-visibility assertion.');
      assert.match(statements[0].sql, /^BEGIN TRANSACTION READ ONLY/iu);
      assert.match(statements[1].sql.trim(), /^SET LOCAL row_security = off/iu);
      return query(statements[2].sql);
    };
    const executeWrite = async (sql) => { single(sql); return ''; };
    const engine = query("SELECT to_jsonb(current_setting('server_version'))");
    assert.match(engine, /^17\./u, 'Native maintenance qualification requires PostgreSQL 17.');
    single(`CREATE SCHEMA cron; CREATE SCHEMA net; CREATE SCHEMA private;
CREATE TABLE cron.job(jobid bigint PRIMARY KEY, jobname text UNIQUE, active boolean, schedule text,
  command text, database text, username text, nodename text, nodeport integer);
CREATE TABLE cron.job_run_details(jobid bigint, end_time timestamptz, status text);
CREATE FUNCTION cron.alter_job(job_id bigint, active boolean) RETURNS void LANGUAGE sql
  AS 'UPDATE cron.job SET active=$2 WHERE jobid=$1';
CREATE TABLE net.http_request_queue(url text);
CREATE TABLE public.business_manufacturing_jobs(status text, completion_lease_expires_at timestamptz);
CREATE TABLE public.business_operating_period_claims(status text, lease_expires_at timestamptz);
CREATE TABLE private.fx_order_runtime_state(status text, lease_expires_at timestamptz);
CREATE TABLE private.game_data_purge_requests(status text, db_delete_cursor integer);
INSERT INTO cron.job VALUES
  (1, 'econovaria-autonomous-timed-services-v1', true, '* * * * *', 'select 1', 'postgres', 'release_fixture', 'localhost', 5432),
  (2, 'econovaria-game-data-purge-scheduler-v1', false, '*/5 * * * *', 'select 2', 'postgres', 'release_fixture', 'localhost', 5432);`);
    const policy = { cronJobs: ['econovaria-autonomous-timed-services-v1', 'econovaria-game-data-purge-scheduler-v1'],
      leaseChecks: ['manufacturing', 'business', 'standardFx', 'purger'], drainTimeoutMs: 1000, pollIntervalMs: 10 };
    const controller = createMaintenanceController({ environment: 'staging', projectRef: 'hyagywlfurjjscsfxhkr', policy,
      executeRead, executeWrite, evidenceDirectory: path.join(directory, 'receipts') });
    const sourceCommit = 'a'.repeat(40);
    const states = () => query('SELECT jsonb_agg(active ORDER BY jobid) FROM cron.job WHERE jobid IN (1, 2)');
    const checks = [];
    const known = await executeRead(cronSnapshotSql(policy));
    single("INSERT INTO cron.job VALUES (9, 'unmanaged-scheduler', true, '* * * * *', 'select 9', 'postgres', 'release_fixture', 'localhost', 5432);");
    assert.equal((await executeRead(cronSnapshotSql(policy))).length, 3);
    await assert.rejects(controller.hold({ releaseId: 'unmanaged-rejection', sourceCommit }), { code: 'CRON_UNMANAGED_ACTIVE' });
    single(cronTransitionSql(known, 'hold'), true);
    assert.deepEqual(states(), [true, false]);
    assert.equal(query('SELECT to_jsonb(active) FROM cron.job WHERE jobid = 9'), true);
    checks.push('unknown active cron inventory blocks both initial hold and raced transition without disabling any job');

    single('UPDATE cron.job SET active = false WHERE jobid = 9;');
    const hold = await controller.hold({ releaseId: 'native-maintenance-check', sourceCommit });
    assert.equal(hold.status, 'held');
    assert.deepEqual(hold.jobs.map((job) => job.active), [true, false]);
    assert.equal(hold.cronInventory.length, 3);
    assert.deepEqual(states(), [false, false]);
    const guard = maintenanceGuardSql({ hold, policy });
    single(`BEGIN; ${guard} COMMIT;`);
    checks.push('native cron capture, atomic pause and quiescence', 'migration guard accepts an intact hold');
    single(`BEGIN TRANSACTION READ ONLY; ${guard} ROLLBACK;`);
    checks.push('the same intact hold guard supports read-only runtime revalidation');

    single("INSERT INTO private.game_data_purge_requests VALUES ('failed', 7);");
    single(`BEGIN; CREATE TABLE public.must_not_commit(id bigint); ${guard} COMMIT;`, true);
    assert.equal(query("SELECT to_jsonb(to_regclass('public.must_not_commit') IS NULL)"), true);
    assert.deepEqual(states(), [false, false]);
    single('TRUNCATE private.game_data_purge_requests;');
    checks.push('failed purge with nonzero cursor rejects the guard and rolls back preceding DDL');

    single("UPDATE cron.job SET command = 'select 999' WHERE jobid = 2;");
    single(cronTransitionSql(hold.jobs, 'resume'), true);
    assert.deepEqual(states(), [false, false]);
    single("UPDATE cron.job SET command = 'select 2' WHERE jobid = 2;");
    checks.push('changed second worker identity rolls back the entire resume transaction');

    single("INSERT INTO net.http_request_queue VALUES ('https://hyagywlfurjjscsfxhkr.supabase.co/functions/v1/business-operations-worker');");
    single(`BEGIN TRANSACTION READ ONLY; ${guard} ROLLBACK;`, true);
    single('TRUNCATE net.http_request_queue;');
    checks.push('pending pg_net work rejects the maintenance guard');

    single('UPDATE cron.job SET active = true WHERE jobid = 9;');
    single(`BEGIN; CREATE TABLE public.unknown_cron_must_not_commit(id bigint); ${guard} COMMIT;`, true);
    assert.equal(query("SELECT to_jsonb(to_regclass('public.unknown_cron_must_not_commit') IS NULL)"), true);
    assert.deepEqual(states(), [false, false]);
    single('UPDATE cron.job SET active = false WHERE jobid = 9;');
    single('INSERT INTO cron.job_run_details VALUES (9, NULL, NULL);');
    single(`BEGIN TRANSACTION READ ONLY; ${guard} ROLLBACK;`, true);
    single('TRUNCATE cron.job_run_details;');
    checks.push('ongoing guards reject unknown active schedulers and in-flight runs of unowned inactive jobs');

    const resumed = await controller.resume({ hold, verification: { status: 'verified', environment: 'staging',
      projectRef: 'hyagywlfurjjscsfxhkr', releaseId: hold.releaseId, sourceCommit, schemaCompatible: true } });
    assert.equal(resumed.status, 'resumed');
    assert.deepEqual(states(), [true, false]);
    assert.equal(query('SELECT to_jsonb(active) FROM cron.job WHERE jobid = 9'), false);
    checks.push('resume restores originally active and inactive workers exactly');

    let committedResume = false;
    const uncertain = createMaintenanceController({ environment: 'staging', projectRef: 'hyagywlfurjjscsfxhkr', policy,
      executeRead: async (sql) => {
        if (committedResume) throw new Error('simulated lost post-COMMIT observation');
        return executeRead(sql);
      },
      executeWrite: async (sql) => {
        await executeWrite(sql);
        if (sql.includes("desired := (item->>'active')::boolean")) committedResume = true;
      }, evidenceDirectory: path.join(directory, 'uncertain') });
    const uncertainHold = await uncertain.hold({ releaseId: 'uncertain-native-resume', sourceCommit });
    await assert.rejects(uncertain.resume({ hold: uncertainHold, verification: { status: 'verified', environment: 'staging',
      projectRef: 'hyagywlfurjjscsfxhkr', releaseId: uncertainHold.releaseId, sourceCommit, schemaCompatible: true } }), /post-COMMIT/u);
    assert.deepEqual(states(), [true, false]);
    const recovery = createMaintenanceController({ environment: 'staging', projectRef: 'hyagywlfurjjscsfxhkr', policy,
      executeRead, executeWrite, evidenceDirectory: path.join(directory, 'recovery') });
    single('UPDATE cron.job SET active = true WHERE jobid = 2;');
    await assert.rejects(recovery.restore(uncertainHold), { code: 'WORKER_HOLD_NOT_CURRENT' });
    assert.deepEqual(states(), [true, true]);
    single('UPDATE cron.job SET active = false WHERE jobid = 2;');
    const reconciled = await recovery.restore(uncertainHold);
    assert.equal(reconciled.reconciliation.mode, 'reheld_after_uncertain_resume');
    assert.deepEqual(states(), [false, false]);
    assert.deepEqual(JSON.parse(readFileSync(reconciled.reconciliation.originalReceiptPath, 'utf8')), uncertainHold);
    assert.equal(JSON.parse(readFileSync(uncertainHold.receiptPath, 'utf8')).status, 'held');
    checks.push('a committed resume with lost verification is reheld from authenticated prior states; mixed states remain untouched');
    await recovery.resume({ hold: reconciled, verification: { status: 'verified', environment: 'staging',
      projectRef: 'hyagywlfurjjscsfxhkr', releaseId: reconciled.releaseId, sourceCommit, schemaCompatible: true } });

    const oldManifest = continuationCandidate('a');
    const candidate = continuationCandidate('b');
    const originalController = createMaintenanceController({ environment: 'staging', projectRef: 'hyagywlfurjjscsfxhkr', policy,
      executeRead, executeWrite, evidenceDirectory: path.join(directory, 'continuation-original') });
    const originalHold = await originalController.hold({ releaseId: oldManifest.id, sourceCommit: oldManifest.source.commit });
    const originalBytes = JSON.stringify(originalHold);
    const rootEvidence = continuationEvidence({ manifest: oldManifest, hold: originalHold });
    const continuation = continuationEnvelope({ manifest: candidate, selected: rootEvidence });
    const adopter = createMaintenanceController({ environment: 'staging', projectRef: 'hyagywlfurjjscsfxhkr', policy,
      executeRead, executeWrite, evidenceDirectory: path.join(directory, 'continuation-adopted') });
    const adopted = await adopter.continueHold({ manifest: candidate, originalHold, continuation });
    assert.equal(adopted.kind, 'release-worker-maintenance-adopted');
    assert.equal(JSON.stringify(adopted.originalHold), originalBytes);
    single(`BEGIN; CREATE TABLE public.continuation_guard_committed(id bigint); ${maintenanceGuardSql({ hold: adopted, policy })} COMMIT;`);
    assert.equal(query("SELECT to_jsonb(to_regclass('public.continuation_guard_committed') IS NOT NULL)"), true);
    await adopter.resume({ hold: adopted, verification: { status: 'verified', environment: 'staging',
      projectRef: 'hyagywlfurjjscsfxhkr', releaseId: candidate.id, sourceCommit: candidate.source.commit, schemaCompatible: true } });
    assert.deepEqual(states(), [true, false]);
    checks.push('an explicitly adopted forward hold passes the real SQL guard and resumes exact original flags');

    const nextCandidate = continuationCandidate('c');
    const failedAdoption = continuationEvidence({ manifest: candidate, hold: adopted, runId: 102,
      continuation: continuation.lineage, continuationProof: continuation.proof });
    const nextContinuation = continuationEnvelope({ manifest: nextCandidate, selected: failedAdoption, root: rootEvidence });
    const nextAdopter = createMaintenanceController({ environment: 'staging', projectRef: 'hyagywlfurjjscsfxhkr', policy,
      executeRead, executeWrite, evidenceDirectory: path.join(directory, 'continuation-reheld') });
    const reheld = await nextAdopter.continueHold({ manifest: nextCandidate, originalHold: adopted, continuation: nextContinuation });
    assert.equal(reheld.reconciliation.mode, 'reheld_after_uncertain_resume');
    assert.equal(JSON.stringify(reheld.originalHold), originalBytes);
    assert.deepEqual(states(), [false, false]);
    single(`BEGIN READ ONLY; ${maintenanceGuardSql({ hold: reheld, policy })} ROLLBACK;`);
    await nextAdopter.resume({ hold: reheld, verification: { status: 'verified', environment: 'staging',
      projectRef: 'hyagywlfurjjscsfxhkr', releaseId: nextCandidate.id, sourceCommit: nextCandidate.source.commit, schemaCompatible: true } });
    assert.deepEqual(states(), [true, false]);
    checks.push('an adopted checkpoint after committed resume is reheld under its full lineage without replacing the original snapshot');
    return { schemaVersion: 1, kind: 'native-maintenance-engine-test', status: 'passed', engine,
      mode: 'disposable-single-user', cronApi: 'synthetic-schema-and-function', checks,
      schedulerExecutionTested: false, externalCallerControlTested: false,
      concurrentClientLockingTested: false, rowSecurityIsolationTested: false, hostedTargetsModified: false };
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { console.log(JSON.stringify(await runNativeMaintenanceChecks(), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
