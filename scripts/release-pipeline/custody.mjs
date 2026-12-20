import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import { demand, digest, HASH, hash, run, ReleaseError } from './common.mjs';
import { captureCompatibility, recoveryBootstrapSql, schemaArchiveSha256 } from './recovery-compatibility.mjs';

const retentionSeconds = 30 * 86400;
const tools = () => ({ PATH: process.env.PATH, LC_ALL: 'C' });

// Never include subprocess diagnostics, provider response bodies or local paths
// in a workflow error. A failed PUT may already have created a locked object.
async function phase(code, operation) {
  try { return await operation(); }
  catch { throw new ReleaseError(code, 'Backup operation failed during ' + code + '.'); }
}

export async function privateDirectory(fn) {
  const dir = await mkdtemp(path.join(tmpdir(), 'release-custody-'));
  try { return await fn(dir); }
  finally { await rm(dir, { recursive: true, force: true }); }
}

export async function fileHash(file) {
  const sha = createHash('sha256');
  for await (const chunk of createReadStream(file)) sha.update(chunk);
  return sha.digest('hex');
}

export function bucketFor(environment, target) {
  const expected = { production: 'econovaria-prod-db-backups', staging: 'econovaria-staging-db-backups' }[environment];
  demand(['production', 'staging'].includes(environment) && target?.backupBucket === expected &&
    target.githubEnvironment === environment &&
    target.supabase?.projectRef === configuration.environments[environment].supabase.projectRef,
    'CUSTODY_BUCKET', 'Dedicated environment backup bucket required.');
  return expected;
}

/**
 * Database custody must use the environment's dedicated least-privilege
 * reader. A session-level read-only flag is a useful second fence, but it
 * does not remove inherited grants from a broad owner or service role.
 */
export function validateBackupReaderBinding({ environment, target, pgEnv }) {
  const { projectRef, backupReaderRole: expected } = configuration.environments.staging.supabase;
  const direct = pgEnv?.PGHOST === 'db.' + projectRef + '.supabase.co';
  demand(environment === 'staging' && target?.githubEnvironment === environment &&
    target.supabase?.projectRef === projectRef && target.supabase.backupReaderRole === expected &&
    expected === 'econovaria_staging_backup' && (direct ? pgEnv.PGUSER === expected :
      pgEnv?.PGHOST?.endsWith('.pooler.supabase.com') && pgEnv.PGUSER === expected + '.' + projectRef),
  'CUSTODY_READER', 'Dedicated environment backup-reader role required.');
  return expected;
}

// Run as the dump login. Include PUBLIC grants and every membership path,
// including NOINHERIT memberships that could otherwise be reached with SET ROLE.
// Supabase's pg_net grants and pg_cron's history DELETE grant are documented
// PUBLIC capabilities. BYPASSRLS makes history deletion real, not merely a
// per-user permission. Exempt only reviewed objects with real extension/owner/
// grant provenance, never a schema wildcard. Use only in trusted automation.
const readerCatalogSql = `WITH RECURSIVE memberships AS (
  SELECT roleid, admin_option, inherit_option, set_option FROM pg_auth_members
  WHERE member = (SELECT oid FROM pg_roles WHERE rolname = current_user)
  UNION
  SELECT m.roleid, m.admin_option, m.inherit_option, m.set_option
  FROM pg_auth_members m JOIN memberships parent ON m.member = parent.roleid
), objects AS (
  SELECT c.oid, c.relname, c.relnamespace, c.relkind, c.relowner, c.relacl, c.relrowsecurity,
    has_schema_privilege(c.relnamespace,'USAGE') AS accessible,
    n.nspname = 'net' AND n.nspowner = to_regrole('supabase_admin')
      AND c.relowner = to_regrole('supabase_admin')
      AND ((c.relkind = 'r' AND c.relname IN ('http_request_queue','_http_response'))
        OR (c.relkind = 'S' AND c.relname = 'http_request_queue_id_seq'))
      AND EXISTS (SELECT FROM pg_depend d JOIN pg_extension e ON e.oid = d.refobjid
        WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.objsubid = 0
          AND d.refclassid = 'pg_extension'::regclass AND d.deptype = 'e'
          AND e.extname = 'pg_net' AND e.extowner = to_regrole('supabase_admin'))
      AND EXISTS (SELECT FROM aclexplode(c.relacl) a
        WHERE a.grantee = 0 AND a.grantor = to_regrole('supabase_admin')
          AND a.privilege_type = CASE WHEN c.relkind = 'S' THEN 'USAGE' ELSE 'INSERT' END
          AND NOT a.is_grantable)
      AND NOT EXISTS (SELECT FROM aclexplode(c.relacl) a
        WHERE a.privilege_type <> 'SELECT'
          AND (a.grantee = 0 OR a.grantee IN (SELECT oid FROM pg_roles WHERE rolname = current_user)
            OR a.grantee IN (SELECT roleid FROM memberships))
          AND (a.grantee <> 0 OR a.grantor <> to_regrole('supabase_admin') OR a.is_grantable))
      AND NOT EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attacl IS NOT NULL)
      AS managed_net,
    n.nspname = 'cron' AND c.relname = 'job_run_details' AND c.relkind = 'r' AND c.relrowsecurity
      AND n.nspowner = to_regrole('supabase_admin') AND c.relowner = to_regrole('supabase_admin')
      AND EXISTS (SELECT FROM pg_depend d JOIN pg_extension e ON e.oid = d.refobjid
        WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.objsubid = 0
          AND d.refclassid = 'pg_extension'::regclass AND d.deptype = 'e'
          AND e.extname = 'pg_cron' AND e.extowner = to_regrole('supabase_admin'))
      AND EXISTS (SELECT FROM aclexplode(c.relacl) a
        WHERE a.grantee = 0 AND a.grantor = to_regrole('supabase_admin')
          AND a.privilege_type = 'DELETE' AND NOT a.is_grantable)
      AND NOT EXISTS (SELECT FROM aclexplode(c.relacl) a
        WHERE (a.grantee = 0 OR a.grantee IN (SELECT oid FROM pg_roles WHERE rolname = current_user)
            OR a.grantee IN (SELECT roleid FROM memberships))
          AND (a.privilege_type NOT IN ('SELECT','DELETE') OR (a.privilege_type = 'DELETE'
            AND (a.grantee <> 0 OR a.grantor <> to_regrole('supabase_admin') OR a.is_grantable))))
      AND NOT EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attacl IS NOT NULL)
      AS managed_cron_history
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
    AND c.relkind IN ('r','p','S','v','m','f')
), object_acls AS (
  SELECT relacl AS acl FROM objects
  UNION ALL SELECT a.attacl FROM pg_attribute a JOIN objects o ON o.oid = a.attrelid
  UNION ALL SELECT nspacl FROM pg_namespace WHERE nspname !~ '^pg_'
  UNION ALL SELECT proacl FROM pg_proc
  UNION ALL SELECT lomacl FROM pg_largeobject_metadata
  UNION ALL SELECT datacl FROM pg_database WHERE datname = current_database()
), privilege_state AS (
  SELECT jsonb_build_object(
    'role', jsonb_build_array(r.oid,r.rolcanlogin,r.rolbypassrls,r.rolinherit,
      r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolreplication),
    'memberships', (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.roleid,m.admin_option,m.inherit_option,m.set_option) FROM memberships m),
    'database', (SELECT jsonb_build_array(oid,datdba,datacl) FROM pg_database WHERE datname = current_database()),
    'schemas', (SELECT jsonb_agg(jsonb_build_array(oid,nspowner,nspacl) ORDER BY oid)
      FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema'),
    'relations', (SELECT jsonb_agg(jsonb_build_array(oid,relowner,relacl,relrowsecurity,managed_net,managed_cron_history) ORDER BY oid) FROM objects),
    'columns', (SELECT jsonb_agg(jsonb_build_array(a.attrelid,a.attnum,a.attacl) ORDER BY a.attrelid,a.attnum)
      FROM pg_attribute a JOIN objects o ON o.oid = a.attrelid WHERE a.attacl IS NOT NULL),
    'routines', (SELECT jsonb_agg(jsonb_build_array(p.oid,p.pronamespace,p.proname,p.proargtypes,
      p.prorettype,p.prokind,p.proowner,p.proacl,p.prosecdef,p.prolang) ORDER BY p.oid) FROM pg_proc p),
    'largeObjects', (SELECT jsonb_agg(jsonb_build_array(oid,lomowner,lomacl) ORDER BY oid) FROM pg_largeobject_metadata)
  ) AS state FROM pg_roles r WHERE r.rolname = current_user
)`;

// One source for the acceptance rule and its bounded diagnostic categories.
// Diagnostics never return object names, function bodies, ACLs or user data.
const readerPredicates = {
  identity: "current_user = 'econovaria_staging_backup' AND session_user = current_user",
  readOnlySession: "current_setting('transaction_read_only') = 'on'",
  roleAttributes: 'rolcanlogin AND rolbypassrls AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication)',
  databaseCreateAbsent: "NOT has_database_privilege(current_database(),'CREATE')",
  memberships: "NOT EXISTS (SELECT FROM memberships m WHERE m.roleid <> to_regrole('pg_read_all_data') OR m.admin_option)",
  ownershipAbsent: `NOT EXISTS (SELECT FROM pg_shdepend WHERE refclassid = 'pg_authid'::regclass AND deptype = 'o'
    AND (refobjid = r.oid OR refobjid IN (SELECT roleid FROM memberships)))`,
  grantOptionsAbsent: `NOT EXISTS (SELECT FROM object_acls o CROSS JOIN LATERAL aclexplode(o.acl) a
    WHERE a.is_grantable AND CASE WHEN a.grantee = 0 THEN true ELSE pg_has_role(a.grantee,'USAGE') END)`,
  schemaCreateAbsent: "NOT EXISTS (SELECT FROM pg_namespace WHERE nspname !~ '^pg_' AND has_schema_privilege(oid,'CREATE'))",
  executableDefinersAbsent: `NOT EXISTS (SELECT FROM pg_proc p WHERE p.prosecdef AND has_schema_privilege(p.pronamespace,'USAGE')
    AND has_function_privilege(p.oid,'EXECUTE'))`,
  largeObjects: `NOT EXISTS (SELECT FROM pg_largeobject_metadata l WHERE
    NOT EXISTS (SELECT FROM aclexplode(l.lomacl) a WHERE a.privilege_type = 'SELECT'
      AND CASE WHEN a.grantee = 0 THEN true ELSE pg_has_role(a.grantee,'USAGE') END)
    OR EXISTS (SELECT FROM aclexplode(l.lomacl) a WHERE a.privilege_type = 'UPDATE'
      AND CASE WHEN a.grantee = 0 THEN true ELSE pg_has_role(a.grantee,'USAGE') END))`,
  tablesPresent: "EXISTS (SELECT FROM objects WHERE relkind = 'r')",
  dataPrivileges: `NOT EXISTS (SELECT FROM objects WHERE CASE WHEN relkind = 'S' THEN
    NOT accessible OR NOT has_sequence_privilege(oid,'SELECT')
      OR (has_sequence_privilege(oid,'USAGE,UPDATE') AND NOT coalesce(managed_net,false))
    ELSE (relkind IN ('r','p') AND (NOT accessible OR NOT has_table_privilege(oid,'SELECT')))
      OR (accessible AND NOT coalesce(managed_net,false)
        AND (has_table_privilege(oid,'INSERT,UPDATE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN')
          OR (has_table_privilege(oid,'DELETE') AND NOT coalesce(managed_cron_history,false))
          OR has_any_column_privilege(oid,'INSERT,UPDATE,REFERENCES'))) END)`,
};

export const readerSql = `${readerCatalogSql}
SELECT ${Object.values(readerPredicates).map(sql => '(' + sql + ')').join('\n  AND ')} AS reader_ok,
  (SELECT encode(sha256(convert_to(state::text,'UTF8')),'hex') FROM privilege_state) AS privilege_sha256,
  (SELECT count(*) FROM objects WHERE managed_net) AS managed_net_objects,
  (SELECT count(*) FROM objects WHERE managed_cron_history) AS managed_cron_history_objects
FROM pg_roles r WHERE rolname = current_user`;

export const readerDiagnosticSql = `${readerCatalogSql}
SELECT jsonb_build_object(
  'checks', jsonb_build_object(${Object.entries(readerPredicates).map(([name, sql]) => "'" + name + "',(" + sql + ')').join(',\n    ')}),
  'definersBySchema', coalesce((SELECT jsonb_agg(to_jsonb(summary) ORDER BY summary.schema_category) FROM (
    SELECT CASE WHEN n.nspname IN ('pg_catalog','extensions','net','supabase_functions','auth','storage',
        'realtime','vault','public','private','economy_private') THEN n.nspname ELSE 'other' END AS schema_category,
      count(*) FILTER (WHERE p.prorettype = 'event_trigger'::regtype) AS event_triggers,
      count(*) FILTER (WHERE p.prorettype = 'trigger'::regtype) AS dml_triggers,
      count(*) FILTER (WHERE p.prorettype NOT IN ('event_trigger'::regtype,'trigger'::regtype)) AS ordinary_routines
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE p.prosecdef AND has_schema_privilege(p.pronamespace,'USAGE') AND has_function_privilege(p.oid,'EXECUTE')
    GROUP BY 1) summary),'[]'::jsonb),
  'relations', (SELECT jsonb_build_object(
    'missingTableReads', count(*) FILTER (WHERE relkind IN ('r','p') AND (NOT accessible OR NOT has_table_privilege(oid,'SELECT'))),
    'missingSequenceReads', count(*) FILTER (WHERE relkind = 'S' AND (NOT accessible OR NOT has_sequence_privilege(oid,'SELECT'))),
    'unreviewedTableWrites', count(*) FILTER (WHERE relkind <> 'S' AND accessible AND NOT coalesce(managed_net,false)
      AND (has_table_privilege(oid,'INSERT,UPDATE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN')
        OR (has_table_privilege(oid,'DELETE') AND NOT coalesce(managed_cron_history,false))
        OR has_any_column_privilege(oid,'INSERT,UPDATE,REFERENCES'))),
    'unreviewedSequenceWrites', count(*) FILTER (WHERE relkind = 'S' AND NOT coalesce(managed_net,false)
      AND has_sequence_privilege(oid,'USAGE,UPDATE'))) FROM objects),
  'netProvenance', (SELECT jsonb_build_object(
    'present', count(*),
    'schemaOwnerMatches', count(*) FILTER (WHERE n.nspowner = to_regrole('supabase_admin')),
    'objectOwnerMatches', count(*) FILTER (WHERE o.relowner = to_regrole('supabase_admin')),
    'extensionMembershipMatches', count(*) FILTER (WHERE EXISTS (
      SELECT FROM pg_depend d JOIN pg_extension e ON e.oid = d.refobjid
      WHERE d.classid = 'pg_class'::regclass AND d.objid = o.oid AND d.objsubid = 0
        AND d.refclassid = 'pg_extension'::regclass AND d.deptype = 'e' AND e.extname = 'pg_net')),
    'extensionOwnerMatches', count(*) FILTER (WHERE EXISTS (
      SELECT FROM pg_depend d JOIN pg_extension e ON e.oid = d.refobjid
      WHERE d.classid = 'pg_class'::regclass AND d.objid = o.oid AND d.objsubid = 0
        AND d.refclassid = 'pg_extension'::regclass AND d.deptype = 'e' AND e.extname = 'pg_net'
        AND e.extowner = to_regrole('supabase_admin'))),
    'publicWriteGrantMatches', count(*) FILTER (WHERE EXISTS (SELECT FROM aclexplode(o.relacl) a
      WHERE a.grantee = 0 AND a.grantor = to_regrole('supabase_admin')
        AND a.privilege_type = CASE WHEN o.relkind = 'S' THEN 'USAGE' ELSE 'INSERT' END AND NOT a.is_grantable)),
    'unexpectedWriterGrants', count(*) FILTER (WHERE EXISTS (SELECT FROM aclexplode(o.relacl) a
      WHERE a.privilege_type <> 'SELECT'
        AND (a.grantee = 0 OR a.grantee = r.oid OR a.grantee IN (SELECT roleid FROM memberships))
        AND (a.grantee <> 0 OR a.grantor <> to_regrole('supabase_admin') OR a.is_grantable))),
    'columnAclObjects', count(*) FILTER (WHERE EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = o.oid AND a.attacl IS NOT NULL)),
    'accepted', count(*) FILTER (WHERE managed_net))
    FROM objects o JOIN pg_namespace n ON n.oid = o.relnamespace
    WHERE n.nspname = 'net' AND ((o.relkind = 'r' AND o.relname IN ('http_request_queue','_http_response'))
      OR (o.relkind = 'S' AND o.relname = 'http_request_queue_id_seq'))),
  'cronHistory', (SELECT jsonb_build_object(
    'present', count(*), 'rlsEnabled', count(*) FILTER (WHERE o.relrowsecurity),
    'managedCronHistoryDeleteObjects', count(*) FILTER (WHERE o.managed_cron_history))
    FROM objects o JOIN pg_namespace n ON n.oid = o.relnamespace
    WHERE n.nspname = 'cron' AND o.relname = 'job_run_details' AND o.relkind = 'r')
) AS diagnostics FROM pg_roles r WHERE rolname = current_user`;

export async function inspectReader(pgEnv, execute = run) {
  const result = await phase('CUSTODY_READER_QUERY', () => execute('psql', ['-XAtw', '-v', 'ON_ERROR_STOP=1'], {
    env: { ...pgEnv, PGOPTIONS: pgEnv.PGOPTIONS + ' -c search_path=pg_catalog' }, input: readerSql + ';\n' }));
  const match = /^t\|([a-f0-9]{64})\|([0-3])\|([01])$/u.exec(result.trim());
  demand(match, 'CUSTODY_PRIVILEGES', 'Staging backup reader failed the effective privilege check.');
  // These fields describe this probe only. Historical receipts are not amended
  // or treated as proof that the cron exception was previously inspected.
  return { policy: 'supabase-managed-reader-v1', privilegeSha256: match[1],
    managedPublicWriteObjects: Number(match[2]) + Number(match[3]), managedCronHistoryDeleteObjects: Number(match[3]) };
}

// Production bucket administration is separate from the object credential. Check the
// effective rule both before writing and after independently fetching the bytes.
export async function checkBucket({ env, bucket, key, request = fetch }) {
  const account = env.RELEASE_R2_ACCOUNT_ID;
  demand(/^[a-f0-9]{32}$/u.test(account ?? '') && env.RELEASE_R2_POLICY_READ_TOKEN,
    'CUSTODY_POLICY', 'Bucket policy inspection is required.');
  async function get(suffix) {
    const response = await request('https://api.cloudflare.com/client/v4/accounts/' + account +
      '/r2/buckets/' + bucket + '/' + suffix, { redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + env.RELEASE_R2_POLICY_READ_TOKEN } });
    const value = response.ok && await response.json();
    demand(value?.success === true && value.result, 'CUSTODY_POLICY', 'R2 policy unavailable.');
    return value.result;
  }
  const [managed, custom, locks] = await phase('CUSTODY_POLICY', () =>
    Promise.all([get('domains/managed'), get('domains/custom'), get('lock')]));
  demand(managed.enabled === false && Array.isArray(custom.domains) && custom.domains.length === 0,
    'CUSTODY_PUBLIC', 'Public bucket domains must be absent.');
  demand(Array.isArray(locks.rules) && locks.rules.some(rule => rule.enabled === true &&
    typeof rule.prefix === 'string' && key.startsWith(rule.prefix) && rule.condition?.type === 'Age' &&
    Number.isSafeInteger(rule.condition.maxAgeSeconds) && rule.condition.maxAgeSeconds >= retentionSeconds),
  'CUSTODY_RETENTION', 'A matching bucket lock of at least 30 days is required.');
}

export async function storeObject({ env, environment, target, file, purpose, execute = run, request }) {
  const bucket = bucketFor(environment, target);
  demand(['database', 'maintenance'].includes(purpose) && env.RELEASE_R2_ACCESS_KEY_ID && env.RELEASE_R2_SECRET_ACCESS_KEY,
    'CUSTODY_CREDENTIAL', 'Scoped backup credentials required.');
  demand(env.RELEASE_ENVIRONMENT === environment && typeof env.RELEASE_R2_ACCOUNT_ID === 'string' &&
    /^[a-f0-9]{32}$/u.test(env.RELEASE_R2_ACCOUNT_ID), 'CUSTODY_TARGET', 'Require the matching protected environment and account.');
  const sha256 = await fileHash(file);
  const sizeBytes = (await stat(file)).size;
  demand(sizeBytes > 0 && sizeBytes < 5 * 1024 ** 3, 'CUSTODY_SIZE', 'Expected a bounded single PUT.');
  const key = purpose + '/' + target.supabase.projectRef + '/' + randomUUID() + '-' + sha256 + (purpose === 'database' ? '.age' : '.json');
  const inspect = () => checkBucket({ env, bucket, key, request });
  // Only the exact staging target uses human policy review at environment approval.
  // Do not infer approval from a token, an object response or a workflow input.
  const manualReview = environment === 'staging';
  if (!manualReview) await inspect();
  const aws = (verb, ...args) => execute('aws', ['s3api', verb, '--bucket', bucket, '--key', key,
    '--region', 'auto', '--endpoint-url', 'https://' + env.RELEASE_R2_ACCOUNT_ID + '.r2.cloudflarestorage.com',
    '--no-cli-pager', '--output', 'json', ...args], { timeoutMs: 900000, env: { ...tools(),
      AWS_ACCESS_KEY_ID: env.RELEASE_R2_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY: env.RELEASE_R2_SECRET_ACCESS_KEY,
      AWS_EC2_METADATA_DISABLED: 'true', AWS_CONFIG_FILE: '/dev/null', AWS_SHARED_CREDENTIALS_FILE: '/dev/null',
      AWS_REQUEST_CHECKSUM_CALCULATION: 'when_required', AWS_RESPONSE_CHECKSUM_VALIDATION: 'when_required' } });
  const started = Date.now();
  const put = await phase('CUSTODY_UPLOAD', async () => JSON.parse(await aws('put-object', '--if-none-match', '*', '--body', file)));
  demand(put?.ETag, 'CUSTODY_UPLOAD', 'Missing object creation evidence.');
  return privateDirectory(async dir => {
    const copy = path.join(dir, 'readback');
    const get = await phase('CUSTODY_READBACK', async () => JSON.parse(await aws('get-object', copy)));
    const readbackSha256 = await phase('CUSTODY_READBACK', () => fileHash(copy));
    demand(get?.ETag === put.ETag && get.ContentLength === sizeBytes && readbackSha256 === sha256,
      'CUSTODY_READBACK', 'Stored bytes differ from the original.');
    if (!manualReview) await inspect();
    // R2 has no S3 VersionId. Bind this unique create-only key and ETag.
    return { sha256, readbackSha256, sizeBytes, objectVersion: digest([key, put.ETag]),
      locationReference: 's3://' + bucket + '/' + key,
      // For staging this deadline is a projection from the policy required at review.
      ...(manualReview ? { policyReview: { method: 'manual-staging-environment-review',
        automaticInspection: false, retentionBasis: 'projected-from-required-30-day-lock' } } : {}),
      retentionUntil: new Date(started + retentionSeconds * 1000).toISOString() };
  });
}

export async function checkpointWorkers({ env, environment, target, receipt }) {
  demand(receipt.environment === environment && receipt.projectRef === target.supabase.projectRef &&
    receipt.priorStateSha256 === digest(receipt.jobs) && /^\d+$/u.test(env.GITHUB_RUN_ID ?? '') &&
    /^\d+$/u.test(env.GITHUB_RUN_ATTEMPT ?? ''), 'CUSTODY_CHECKPOINT', 'Checkpoint target or attempt mismatch.');
  return privateDirectory(async dir => {
    const file = path.join(dir, 'checkpoint');
    const { releaseId, sourceCommit, priorStateSha256, jobs, status, capturedAt } = receipt;
    // Deliberately omit arbitrary provider URLs, raw commands and runner paths.
    await writeFile(file, JSON.stringify({ schemaVersion: 1, environment, projectRef: receipt.projectRef,
      runId: env.GITHUB_RUN_ID, attempt: env.GITHUB_RUN_ATTEMPT, releaseId, sourceCommit, priorStateSha256,
      jobs, status, capturedAt }), { mode: 0o600, flag: 'wx' });
    return storeObject({ env, environment, target, file, purpose: 'maintenance' });
  });
}

export async function encryptDump({ directory, pgEnv, recipient, execute = run }) {
  demand(/^age1[023456789acdefghjklmnpqrstuvwxyz]{58}$/u.test(recipient ?? ''),
    'CUSTODY_RECIPIENT', 'Require a public age X25519 recipient.');
  const file = path.join(directory, 'database.age');
  const dump = path.join(directory, 'database.dump');
  await phase('CUSTODY_EXPORT', () => execute('pg_dump', ['--no-password', '--format=custom', '--file', dump],
    { env: pgEnv, timeoutMs: 1200000 }));
  // Read versions and data-section coverage from this dump, never from the
  // moving database. Do not include the TOC, object names or row data in logs.
  const toc = await phase('CUSTODY_ARCHIVE', () => execute('pg_restore', ['--list', dump], { env: tools() }));
  const tables = toc.split('\n').filter(line => /^\d+; \d+ \d+ TABLE DATA /u.test(line));
  for (const entry of ['supabase_migrations schema_migrations ', 'auth users ', 'storage objects ', 'public '])
    demand(tables.some(line => line.includes(' TABLE DATA ' + entry)), 'CUSTODY_SCOPE', 'Database archive is missing a required data section.');
  const age = await phase('CUSTODY_AGE_VERSION', () => execute('age', ['--version'], { env: tools() }));
  const versions = {
    postgres: /^;\s+Dumped from database version: (\d+\.\d+)\b/mu.exec(toc)?.[1],
    pgDump: /^;\s+Dumped by pg_dump version: (\d+\.\d+)\b/mu.exec(toc)?.[1],
    age: /^v?(\d+\.\d+(?:\.\d+)?)\b/u.exec(age.trim())?.[1],
  };
  demand(versions.postgres && versions.pgDump && versions.age, 'CUSTODY_VERSIONS', 'Require verified database and export tool versions.');
  const schema = path.join(directory, 'database-schema.sql');
  const schemaSha256 = await phase('CUSTODY_SCHEMA', async () => {
    await execute('pg_restore', ['--schema-only', '--file', schema, dump], { env: tools(), timeoutMs: 600000 });
    const info = await stat(schema);
    demand(info.isFile() && info.size > 0 && info.size <= 64 * 1024 * 1024, 'RECOVERY_SCHEMA', 'Schema input is unavailable or too large.');
    const value = schemaArchiveSha256(await readFile(schema, 'utf8'));
    await rm(schema);
    return value;
  });
  const dumpSha256 = await phase('CUSTODY_ARCHIVE', () => fileHash(dump));
  await phase('CUSTODY_ENCRYPT', () => execute('age', ['--encrypt', '--recipient', recipient, '--output', file, dump],
    { env: tools(), timeoutMs: 600000 }));
  await rm(dump);
  return { file, dumpSha256, schemaSha256, versions, tableDataSections: tables.length, encryptionKeyReference: 'age-sha256:' + hash(recipient) };
}

export async function captureDatabase({ environment, target, manifest, env, pgEnv, execute = run }) {
  bucketFor(environment, target);
  demand(HASH.test(manifest.recoveryProcedureSha256 ?? ''), 'RECOVERY_PROCEDURE', 'Trusted recovery procedure fingerprint is required.');
  const startedAt = new Date().toISOString();
  const reader = environment === 'staging'
    ? { backupReaderRole: validateBackupReaderBinding({ environment, target, pgEnv }) } : {};
  demand(pgEnv.PGPORT === '5432' && pgEnv.PGOPTIONS.includes('default_transaction_read_only=on') &&
    /^pg_dump \(PostgreSQL\) 17\./u.test(await phase('CUSTODY_SOURCE', () => execute('pg_dump', ['--version'], { env: tools() }))),
  'CUSTODY_SOURCE', 'Read-only session and PostgreSQL 17 tools required.');
  return privateDirectory(async directory => {
    const bootstrap = () => phase('CUSTODY_BOOTSTRAP', async () => {
      const value = (await execute('psql', ['-XAtw', '-v', 'ON_ERROR_STOP=1'], {
        env: { ...pgEnv, PGOPTIONS: pgEnv.PGOPTIONS + ' -c search_path=pg_catalog' }, input: recoveryBootstrapSql + ';\n',
      })).trim();
      demand(HASH.test(value), 'RECOVERY_BOOTSTRAP', 'Recovery bootstrap metadata is unavailable.');
      return value;
    });
    const readerPolicy = environment === 'staging' ? await inspectReader(pgEnv, execute) : undefined;
    const bootstrapSha256 = await bootstrap();
    const { file, dumpSha256, schemaSha256, encryptionKeyReference, versions, tableDataSections } = await encryptDump({
      directory, pgEnv, recipient: env.RELEASE_BACKUP_AGE_RECIPIENT, execute });
    const recoveryCompatibility = captureCompatibility({ schemaSha256, bootstrapSha256, procedureSha256: manifest.recoveryProcedureSha256,
      versions, encryptionKeyReference });
    if (readerPolicy) {
      const after = await inspectReader(pgEnv, execute);
      demand(after.privilegeSha256 === readerPolicy.privilegeSha256, 'CUSTODY_PRIVILEGE_DRIFT',
        'Backup-reader privileges changed during export.');
    }
    demand(await bootstrap() === bootstrapSha256, 'CUSTODY_BOOTSTRAP_DRIFT',
      'Recovery extension or role requirements changed during export.');
    const stored = await storeObject({ env, target, environment, file, purpose: 'database', execute });
    return { schemaVersion: 1, kind: 'release-database-custody', status: 'verified', environment,
      backupId: stored.sha256, startedAt, versions, exportScope: 'postgresql-custom-full-database', tableDataSections, recoveryCompatibility,
      companions: ['offline age identity', 'PostgreSQL 17 image with extensions and /opt/recovery/bootstrap.sql',
        'Storage object bytes', 'Edge source and deployment configuration', 'provider settings and secure credential recovery'],
      sourceProjectRef: target.supabase.projectRef, sourceCommit: manifest.source.commit, releaseId: manifest.id,
      completedAt: new Date().toISOString(), containsSecretValues: false, ...reader, ...(readerPolicy ? { readerPolicy } : {}), dumpSha256,
      archive: { format: 'encrypted-archive', storageClass: 'approved-immutable-off-platform', encryptionKeyReference, ...stored } };
  });
}
