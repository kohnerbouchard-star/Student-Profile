import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { splitSqlStatements } from './migration-risk.mjs';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import { hash } from './common.mjs';
import { createMaintenanceController, cronSnapshotSql, cronTransitionSql, maintenanceGuardSql, validateCronInventory } from './maintenance.mjs';
import { continuationCandidate, continuationEvidence, continuationEnvelope } from './maintenance.test-support.mjs';
import { registrationSql } from './staging-scheduler.mjs';
import { readerDiagnosticSql, readerSql } from './custody.mjs';

// Real PostgreSQL privilege semantics in a disposable single-user cluster. The
// pg_net/pg_cron catalog fixtures represent managed extension provenance; they
// contain no worker or network functions and never connect to hosted databases.
function checkBackupReaderPolicy(single, query) {
  const checks = [];
  single(`CREATE ROLE econovaria_staging_backup LOGIN BYPASSRLS;
CREATE TABLE public.reader_fixture(id int);
GRANT SELECT ON public.reader_fixture TO econovaria_staging_backup;`);
  const inspect = () => single(`BEGIN READ ONLY; SET SESSION AUTHORIZATION econovaria_staging_backup;
SET search_path=pg_catalog; ${readerSql}; ROLLBACK;`);
  const diagnose = () => {
    const output = single(`BEGIN READ ONLY; SET SESSION AUTHORIZATION econovaria_staging_backup;
SET search_path=pg_catalog; ${readerDiagnosticSql}; ROLLBACK;`);
    const value = /diagnostics = "(\{[^\n]+\})"/u.exec(output)?.[1];
    assert(value, 'Expected bounded reader diagnostics.');
    assert(!value.includes('reader_fixture'), 'Diagnostics must not disclose fixture object names.');
    return JSON.parse(value);
  };
  const expect = good => {
    assert.match(inspect(), new RegExp('reader_ok = "' + (good ? 't' : 'f') + '"', 'u'));
    const diagnostics = diagnose();
    assert.equal(Object.values(diagnostics.checks).every(value => value === true), good,
      'Diagnostic categories must compose to the same reader policy result.');
    return diagnostics;
  };
  const fingerprint = () => /privilege_sha256 = "([a-f0-9]{64})"/u.exec(inspect())?.[1];
  expect(true);
  single('GRANT pg_read_all_data TO econovaria_staging_backup;');
  expect(true);
  const before = fingerprint();
  assert.match(before, /^[a-f0-9]{64}$/u);
  single('INSERT INTO public.reader_fixture VALUES (1);');
  assert.equal(fingerprint(), before, 'Row churn is not privilege drift.');
  single('REVOKE SELECT ON public.reader_fixture FROM econovaria_staging_backup;');
  expect(true);
  assert.notEqual(fingerprint(), before, 'An otherwise-safe changed grant must change the fingerprint.');
  single('GRANT pg_read_all_data TO econovaria_staging_backup WITH ADMIN OPTION;');
  expect(false);
  single('REVOKE ADMIN OPTION FOR pg_read_all_data FROM econovaria_staging_backup;');
  single('GRANT pg_write_all_data TO econovaria_staging_backup WITH INHERIT FALSE;');
  expect(false);
  single('REVOKE pg_write_all_data FROM econovaria_staging_backup;');
  single('CREATE ROLE reader_fixture_wrapper NOLOGIN; GRANT pg_read_all_data TO reader_fixture_wrapper; GRANT reader_fixture_wrapper TO econovaria_staging_backup;');
  expect(false);
  single('REVOKE reader_fixture_wrapper FROM econovaria_staging_backup; DROP ROLE reader_fixture_wrapper;');
  checks.push('reader accepts pg_read_all_data, rejects delegation and indirect/SET ROLE membership, and fingerprints privilege drift independently of row changes');

  single("CREATE FUNCTION public.reader_fixture_invoker() RETURNS integer LANGUAGE sql AS 'SELECT 1';");
  expect(true);
  const invokerBefore = fingerprint();
  single('REVOKE EXECUTE ON FUNCTION public.reader_fixture_invoker() FROM PUBLIC;');
  expect(true);
  assert.notEqual(fingerprint(), invokerBefore,
    'Invoker routine ACL changes must invalidate the fingerprint even when reader acceptance is unchanged.');
  single('DROP FUNCTION public.reader_fixture_invoker();');
  checks.push('all routine ACL and owner/language/security identities are fingerprinted, including accepted invoker API grants');

  single('GRANT UPDATE(id) ON public.reader_fixture TO PUBLIC;');
  assert.equal(expect(false).checks.dataPrivileges, false);
  single('REVOKE UPDATE(id) ON public.reader_fixture FROM PUBLIC;');
  single('GRANT SELECT ON public.reader_fixture TO econovaria_staging_backup WITH GRANT OPTION;');
  assert.equal(expect(false).checks.grantOptionsAbsent, false);
  single('REVOKE GRANT OPTION FOR SELECT ON public.reader_fixture FROM econovaria_staging_backup;');
  single('ALTER ROLE econovaria_staging_backup NOBYPASSRLS;');
  assert.equal(expect(false).checks.roleAttributes, false);
  single('ALTER ROLE econovaria_staging_backup BYPASSRLS; REVOKE pg_read_all_data FROM econovaria_staging_backup; REVOKE SELECT ON public.reader_fixture FROM econovaria_staging_backup;');
  expect(false);
  single('GRANT pg_read_all_data TO econovaria_staging_backup;');
  expect(true);
  checks.push('reader rejects application column writes, grant options, missing reads and missing BYPASSRLS');

  single('GRANT CREATE ON SCHEMA public TO econovaria_staging_backup;');
  assert.equal(expect(false).checks.schemaCreateAbsent, false);
  single('REVOKE CREATE ON SCHEMA public FROM econovaria_staging_backup;');
  single(`CREATE SCHEMA extensions;
CREATE FUNCTION extensions.reader_fixture_event() RETURNS event_trigger LANGUAGE plpgsql SECURITY DEFINER
AS $fixture$ BEGIN RETURN; END $fixture$;`);
  const eventDiagnostic = expect(false);
  assert.equal(eventDiagnostic.checks.executableDefinersAbsent, false);
  assert.deepEqual(eventDiagnostic.definersBySchema,
    [{ schema_category: 'extensions', event_triggers: 1, dml_triggers: 0, ordinary_routines: 0 }]);
  single('DROP FUNCTION extensions.reader_fixture_event(); DROP SCHEMA extensions;');
  expect(true);
  checks.push('bounded reader diagnostics distinguish schema creation and event-trigger execution grants without changing acceptance');

  single('SELECT lo_create(900002);');
  expect(false);
  single('GRANT SELECT ON LARGE OBJECT 900002 TO econovaria_staging_backup;');
  expect(true);
  single('GRANT UPDATE ON LARGE OBJECT 900002 TO econovaria_staging_backup;');
  expect(false);
  single('SELECT lo_unlink(900002);');
  checks.push('large objects require explicit complete read access and reject write access');

  single(`CREATE ROLE supabase_admin NOLOGIN;
CREATE SCHEMA net AUTHORIZATION supabase_admin;
CREATE TABLE net.http_request_queue(id int);
CREATE TABLE net._http_response(id int);
CREATE SEQUENCE net.http_request_queue_id_seq;
ALTER TABLE net.http_request_queue OWNER TO supabase_admin;
ALTER TABLE net._http_response OWNER TO supabase_admin;
ALTER SEQUENCE net.http_request_queue_id_seq OWNER TO supabase_admin;
INSERT INTO pg_extension(oid,extname,extowner,extnamespace,extrelocatable,extversion)
VALUES (900001,'pg_net','supabase_admin'::regrole,'net'::regnamespace,false,'native-fixture');
ALTER EXTENSION pg_net ADD TABLE net.http_request_queue;
ALTER EXTENSION pg_net ADD TABLE net._http_response;
ALTER EXTENSION pg_net ADD SEQUENCE net.http_request_queue_id_seq;
SET ROLE supabase_admin;
GRANT USAGE ON SCHEMA net TO PUBLIC;
GRANT ALL ON ALL TABLES IN SCHEMA net TO PUBLIC;
GRANT ALL ON ALL SEQUENCES IN SCHEMA net TO PUBLIC;
RESET ROLE;`);
  const managedDiagnostic = expect(true);
  assert.deepEqual(managedDiagnostic.netProvenance, {
    present: 3, schemaOwnerMatches: 3, objectOwnerMatches: 3, extensionMembershipMatches: 3,
    extensionOwnerMatches: 3, publicWriteGrantMatches: 3, unexpectedWriterGrants: 0, columnAclObjects: 0, accepted: 3,
  });
  assert.match(inspect(), /managed_net_objects = "3"/u);
  single('ALTER EXTENSION pg_net DROP TABLE net.http_request_queue;');
  assert.equal(expect(false).netProvenance.extensionMembershipMatches, 2);
  single('ALTER EXTENSION pg_net ADD TABLE net.http_request_queue;');
  single('ALTER TABLE net.http_request_queue OWNER TO release_fixture;');
  expect(false);
  single('ALTER TABLE net.http_request_queue OWNER TO supabase_admin;');
  single('CREATE TABLE net.unreviewed(id int); ALTER TABLE net.unreviewed OWNER TO supabase_admin; ALTER EXTENSION pg_net ADD TABLE net.unreviewed; SET ROLE supabase_admin; GRANT ALL ON net.unreviewed TO PUBLIC; RESET ROLE;');
  expect(false);
  single('ALTER EXTENSION pg_net DROP TABLE net.unreviewed; DROP TABLE net.unreviewed;');
  single('SET ROLE supabase_admin; GRANT UPDATE ON net.http_request_queue TO econovaria_staging_backup WITH GRANT OPTION; RESET ROLE;');
  expect(false);
  single('SET ROLE supabase_admin; REVOKE UPDATE ON net.http_request_queue FROM econovaria_staging_backup; RESET ROLE;');
  expect(true);
  checks.push('only the three reviewed pg_net objects with real extension/owner/PUBLIC provenance are exempt; lookalikes, extra objects and direct delegable grants fail');

  single(`CREATE SCHEMA cron AUTHORIZATION supabase_admin;
CREATE TABLE cron.job_run_details(id int, username name);
CREATE TABLE cron.job(id int);
ALTER TABLE cron.job_run_details OWNER TO supabase_admin;
ALTER TABLE cron.job OWNER TO supabase_admin;
ALTER TABLE cron.job_run_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY cron_job_run_details_policy ON cron.job_run_details USING (username OPERATOR(pg_catalog.=) current_user);
INSERT INTO pg_extension(oid,extname,extowner,extnamespace,extrelocatable,extversion)
VALUES (900003,'pg_cron','supabase_admin'::regrole,'pg_catalog'::regnamespace,false,'native-fixture');
ALTER EXTENSION pg_cron ADD TABLE cron.job_run_details;
ALTER EXTENSION pg_cron ADD TABLE cron.job;
SET ROLE supabase_admin;
GRANT USAGE ON SCHEMA cron TO PUBLIC;
GRANT SELECT, DELETE ON cron.job_run_details TO PUBLIC;
GRANT SELECT ON cron.job TO PUBLIC;
RESET ROLE;
INSERT INTO cron.job_run_details VALUES (1,'another_user'),(2,'econovaria_staging_backup');`);
  assert.deepEqual(expect(true).cronHistory, { present: 1, rlsEnabled: 1, managedCronHistoryDeleteObjects: 1 });
  assert.match(inspect(), /managed_cron_history_objects = "1"/u);
  const cronBefore = fingerprint();
  single(`SET SESSION AUTHORIZATION econovaria_staging_backup;
SET default_transaction_read_only=on; SET default_transaction_read_only=off;
DELETE FROM cron.job_run_details WHERE id=1;`);
  assert.equal(query('SELECT to_jsonb(count(*)) FROM cron.job_run_details'), 1,
    'BYPASSRLS plus the reviewed PUBLIC DELETE grant can delete another user\'s history.');
  assert.equal(fingerprint(), cronBefore, 'History row churn is not privilege drift.');
  for (const command of ['INSERT INTO cron.job VALUES (1)', 'INSERT INTO cron.job_run_details VALUES (3,current_user)',
    'UPDATE cron.job_run_details SET id=3', 'TRUNCATE cron.job_run_details'])
    single(`SET SESSION AUTHORIZATION econovaria_staging_backup; ${command};`, /permission denied for table/u);
  checks.push('reviewed pg_cron history DELETE is a real BYPASSRLS capability; direct job-table writes and other history writes remain unavailable');

  single('ALTER TABLE cron.job_run_details DISABLE ROW LEVEL SECURITY;');
  assert.equal(expect(false).cronHistory.rlsEnabled, 0);
  single('ALTER TABLE cron.job_run_details ENABLE ROW LEVEL SECURITY;');
  single('ALTER EXTENSION pg_cron DROP TABLE cron.job_run_details;');
  expect(false);
  single('ALTER EXTENSION pg_cron ADD TABLE cron.job_run_details;');
  single('ALTER TABLE cron.job_run_details OWNER TO release_fixture;');
  expect(false);
  single('ALTER TABLE cron.job_run_details OWNER TO supabase_admin;');
  single('ALTER SCHEMA cron OWNER TO release_fixture;');
  expect(false);
  single('ALTER SCHEMA cron OWNER TO supabase_admin;');
  single("UPDATE pg_extension SET extowner='release_fixture'::regrole WHERE extname='pg_cron';");
  expect(false);
  single("UPDATE pg_extension SET extowner='supabase_admin'::regrole WHERE extname='pg_cron';");
  for (const privilege of ['INSERT','UPDATE','TRUNCATE','TRIGGER','REFERENCES','MAINTAIN']) {
    single(`SET ROLE supabase_admin; GRANT ${privilege} ON cron.job_run_details TO PUBLIC; RESET ROLE;`);
    expect(false);
    single(`SET ROLE supabase_admin; REVOKE ${privilege} ON cron.job_run_details FROM PUBLIC; RESET ROLE;`);
  }
  single('SET ROLE supabase_admin; GRANT UPDATE(id) ON cron.job_run_details TO PUBLIC; RESET ROLE;');
  expect(false);
  single('SET ROLE supabase_admin; REVOKE UPDATE(id) ON cron.job_run_details FROM PUBLIC; RESET ROLE;');
  for (const grantee of ['econovaria_staging_backup','pg_read_all_data']) {
    single(`SET ROLE supabase_admin; GRANT DELETE ON cron.job_run_details TO ${grantee}; RESET ROLE;`);
    expect(false);
    single(`SET ROLE supabase_admin; REVOKE DELETE ON cron.job_run_details FROM ${grantee}; RESET ROLE;`);
  }
  single('SET ROLE supabase_admin; GRANT DELETE ON cron.job_run_details TO econovaria_staging_backup WITH GRANT OPTION; RESET ROLE;');
  assert.equal(expect(false).checks.grantOptionsAbsent, false);
  single('SET ROLE supabase_admin; REVOKE DELETE ON cron.job_run_details FROM econovaria_staging_backup; GRANT DELETE ON cron.job TO PUBLIC; RESET ROLE;');
  expect(false);
  single('SET ROLE supabase_admin; REVOKE DELETE ON cron.job FROM PUBLIC; RESET ROLE;');
  single(`CREATE TABLE cron.unreviewed(id int); ALTER TABLE cron.unreviewed OWNER TO supabase_admin;
ALTER TABLE cron.unreviewed ENABLE ROW LEVEL SECURITY; ALTER EXTENSION pg_cron ADD TABLE cron.unreviewed;
SET ROLE supabase_admin; GRANT DELETE ON cron.unreviewed TO PUBLIC; RESET ROLE;`);
  expect(false);
  single('ALTER EXTENSION pg_cron DROP TABLE cron.unreviewed; DROP TABLE cron.unreviewed;');
  expect(true);
  checks.push('pg_cron exception rejects missing RLS or provenance, extra objects, other table/column writes, direct membership grants and delegation');

  const names = ['guard_business_equipment_installation_v2', 'guard_business_equipment_reservation_v2',
    'guard_business_manufacturing_completion_receipt_v2', 'guard_business_manufacturing_job_v2',
    'guard_business_manufacturing_material_v2', 'guard_business_manufacturing_transition_v2',
    'guard_business_store_listing_account_v2', 'guard_manufacturing_reservation_binding_v2',
    'guard_store_offer_purchase_quote_v2', 'guard_store_offer_withdrawal_request_v2', 'guard_store_seller_offer_v2',
    'sync_active_physical_pack_game_items_v2', 'sync_seeded_store_seller_offer_v2', 'sync_store_stock_projection_v2',
    'validate_business_manufacturing_resources_v2'];
  single(`CREATE ROLE service_role NOLOGIN; CREATE ROLE reader_fixture_writer NOLOGIN;
CREATE SCHEMA economy_private;
CREATE TABLE public.reader_fixture_application_events(game_session_id uuid, status text);
GRANT INSERT ON public.reader_fixture_application_events TO reader_fixture_writer;
CREATE FUNCTION public.sync_game_item_catalog_v2(uuid,uuid) RETURNS void LANGUAGE sql
  AS 'INSERT INTO public.reader_fixture VALUES (999)';`);
  for (const name of names.filter(name => name !== 'sync_active_physical_pack_game_items_v2'))
    single(`CREATE FUNCTION economy_private.${name}() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog AS $fixture$ BEGIN RETURN NEW; END $fixture$;`);
  // Reuse the actual trigger body that accepts caller-controlled NEW fields; the
  // tiny callee above records its observable write without building the whole app.
  const source = readFileSync(new URL('../../backend/supabase/migrations/20260806120100_add_canonical_inventory_posting_v2.sql', import.meta.url), 'utf8');
  const trigger = /create or replace function economy_private\.sync_active_physical_pack_game_items_v2\(\)[\s\S]*?\$function\$;/u.exec(source)?.[0];
  assert(trigger, 'Expected reviewed trigger source.');
  single(trigger);
  single(`CREATE TRIGGER reader_fixture_existing AFTER INSERT ON public.reader_fixture_application_events
FOR EACH ROW EXECUTE FUNCTION economy_private.sync_active_physical_pack_game_items_v2();`);
  const triggerDiagnostic = expect(false);
  assert.equal(triggerDiagnostic.checks.executableDefinersAbsent, false);
  assert.deepEqual(triggerDiagnostic.definersBySchema,
    [{ schema_category: 'economy_private', event_triggers: 0, dml_triggers: 15, ordinary_routines: 0 }]);
  single(`SET SESSION AUTHORIZATION econovaria_staging_backup;
SET default_transaction_read_only=on; SET default_transaction_read_only=off;
CREATE TEMP TABLE forged_pack(game_session_id uuid,status text);
CREATE TRIGGER forged AFTER INSERT ON forged_pack FOR EACH ROW
EXECUTE FUNCTION economy_private.sync_active_physical_pack_game_items_v2();
INSERT INTO forged_pack VALUES ('11111111-1111-4111-8111-111111111111','active');`);
  assert.equal(query('SELECT to_jsonb(count(*)) FROM public.reader_fixture WHERE id=999'), 1,
    'PUBLIC trigger EXECUTE plus TEMP must reproduce the unintended write before correction.');
  const migration = readFileSync(new URL('../../backend/supabase/migrations/20261217232954_backup_reader_internal_trigger_privileges_v1.sql', import.meta.url), 'utf8');
  single(migration);
  expect(true);
  for (const name of names) {
    assert.equal(query(`SELECT to_jsonb(has_function_privilege('econovaria_staging_backup','economy_private.${name}()','EXECUTE'))`), false);
    assert.equal(query(`SELECT to_jsonb(has_function_privilege('service_role','economy_private.${name}()','EXECUTE'))`), true);
  }
  single(`SET SESSION AUTHORIZATION econovaria_staging_backup;
CREATE TEMP TABLE forged_pack(game_session_id uuid,status text);
CREATE TRIGGER forged AFTER INSERT ON forged_pack FOR EACH ROW
EXECUTE FUNCTION economy_private.sync_active_physical_pack_game_items_v2();`, /permission denied for function/u);
  single(`SET SESSION AUTHORIZATION reader_fixture_writer;
INSERT INTO public.reader_fixture_application_events VALUES ('11111111-1111-4111-8111-111111111111','active');`);
  assert.equal(query('SELECT to_jsonb(count(*)) FROM public.reader_fixture WHERE id=999'), 2,
    'The pre-existing application trigger must still fire after PUBLIC EXECUTE is revoked.');
  checks.push('real trigger body reproduces PUBLIC/TEMP write escalation; forward migration blocks rebinding of all 15 functions while preserving service grants and existing trigger execution');

  single(`DROP SCHEMA economy_private CASCADE;
DROP TABLE public.reader_fixture_application_events;
DROP FUNCTION public.sync_game_item_catalog_v2(uuid,uuid);
DROP TABLE public.reader_fixture;
DROP EXTENSION pg_cron CASCADE;
DROP SCHEMA IF EXISTS cron;
DROP EXTENSION pg_net CASCADE;
DROP SCHEMA IF EXISTS net;
DROP OWNED BY econovaria_staging_backup,service_role,reader_fixture_writer,supabase_admin;
DROP ROLE econovaria_staging_backup,service_role,reader_fixture_writer,supabase_admin;`);
  return checks;
}

async function checkStagingRegistration({ single, executeRead, checks }) {
  const target = structuredClone(configuration.environments.staging);
  const policy = target.maintenance;
  const purge = 'econovaria-game-data-purge-scheduler-v1';
  const six = policy.cronJobs.filter(job => job.jobName !== purge);
  assert.equal(six.length, 6);
  // Retain the reviewed dispatcher hash. Only the six pre-existing jobs are fixtures.
  const rows = six.map((job, index) => {
    const command = `select ${index + 1}`;
    job.commandSha256 = hash(command);
    return { id: index + 1, name: job.jobName, schedule: job.schedule, command };
  });
  const encoded = Buffer.from(JSON.stringify(rows)).toString('hex');
  single(`TRUNCATE cron.job;
CREATE ROLE postgres NOLOGIN;
GRANT USAGE ON SCHEMA cron, net, private TO postgres;
GRANT SELECT ON ALL TABLES IN SCHEMA cron, net, public, private TO postgres;
INSERT INTO cron.job
SELECT id, name, false, schedule, command, 'postgres', 'postgres', 'localhost', 5432
FROM jsonb_to_recordset(convert_from(decode('${encoded}', 'hex'), 'UTF8')::jsonb)
  AS t(id bigint, name text, schedule text, command text);
CREATE FUNCTION cron.schedule_in_database(text, text, text, text, text, boolean)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $fixture$
BEGIN
  IF $6 IS DISTINCT FROM false THEN RAISE EXCEPTION 'Fixture cannot activate a job'; END IF;
  INSERT INTO cron.job VALUES (7, $1, $6, $2, $3, $4, coalesce($5, current_setting('role')), 'localhost', 5432);
  IF current_setting('fixture.wrong_id', true) = 'on' THEN RETURN 8; END IF;
  RETURN 7;
END $fixture$;
REVOKE ALL ON FUNCTION cron.schedule_in_database(text, text, text, text, text, boolean) FROM public;
GRANT EXECUTE ON FUNCTION cron.schedule_in_database(text, text, text, text, text, boolean) TO postgres;`);
  const snapshot = () => executeRead(cronSnapshotSql(policy));
  const initial = await snapshot();
  const { jobs } = validateCronInventory(initial, { ...policy, cronJobs: six });
  const sql = registrationSql({ target, jobs, expiresAt: Date.now() + 60_000 });
  assert.match(sql, /^BEGIN ISOLATION LEVEL SERIALIZABLE;/u);
  const register = sql.replace(/^BEGIN ISOLATION LEVEL SERIALIZABLE;/u, '$& SET LOCAL ROLE postgres;');
  single(sql, /Unexpected staging scheduler baseline/u);
  single('UPDATE cron.job SET nodeport = 5433 WHERE jobid = 4;');
  single(register, /Staging scheduler identity changed/u);
  single('UPDATE cron.job SET nodeport = 5432 WHERE jobid = 4;');
  assert.deepEqual(await snapshot(), initial);
  checks.push('registration refuses the wrong role and a changed staging job identity');

  single("INSERT INTO private.game_data_purge_requests VALUES ('failed', 7);");
  single(register, /Staging is not drained/u);
  assert.deepEqual(await snapshot(), initial);
  single('TRUNCATE private.game_data_purge_requests;');
  checks.push('a nonzero purge cursor blocks registration inside the transaction');

  single(register.replace('SET LOCAL ROLE postgres;', "SET LOCAL ROLE postgres; SET LOCAL fixture.wrong_id = 'on';"),
    /Disabled staging scheduler registration did not converge/u);
  assert.deepEqual(await snapshot(), initial);
  checks.push('registration rolls back the inserted row on mismatched scheduler readback');

  single(register);
  const complete = await snapshot();
  assert.deepEqual(complete.slice(0, 6), initial);
  assert.equal(complete[6].jobName, purge);
  assert.equal(validateCronInventory(complete, policy).jobs.length, 7);
  single(register, /Unexpected staging scheduler baseline/u);
  assert.deepEqual(await snapshot(), complete);
  checks.push('registration preserves the six disabled jobs, adds only the disabled dispatcher and rejects replay');
}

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
      assert.equal(/\b(?:ERROR|FATAL|PANIC):/u.test(result.stderr), Boolean(expectedFailure),
        expectedFailure ? 'Expected native SQL rejection was absent.' : 'Native SQL unexpectedly failed.');
      if (expectedFailure instanceof RegExp) {
        const diagnostic = result.stderr.split('\n').find(line => /\bERROR:/u.test(line));
        assert.ok(diagnostic && expectedFailure.test(diagnostic), `Expected native SQL rejection ${expectedFailure}.`);
      }
      return result.stdout;
    };
    const query = (sql) => {
      assert(!exportFile.includes("'"), 'Unexpected temporary export path.');
      rmSync(exportFile, { force: true });
      single(`BEGIN READ ONLY; SET LOCAL row_security = off; COPY (${sql.replace(/;\s*$/u, '')}) TO '${exportFile}' WITH (FORMAT csv); ROLLBACK;`);
      const line = readFileSync(exportFile, 'utf8').replace(/\n$/u, '');
      return JSON.parse(line.startsWith('"') ? line.slice(1, -1).replaceAll('""', '"') : line);
    };
    const readerChecks = checkBackupReaderPolicy(single, query);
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
    const checks = [...readerChecks];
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
    await checkStagingRegistration({ single, executeRead, checks });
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
