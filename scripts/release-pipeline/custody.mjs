import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import { demand, digest, hash, run, ReleaseError } from './common.mjs';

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

// Run as the dump login. Include PUBLIC grants and SET ROLE paths.
export const readerSql = `WITH objects AS (
  SELECT c.oid, c.relkind, has_schema_privilege(c.relnamespace,'USAGE') AS accessible
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
    AND c.relkind IN ('r','p','S','v','m','f')
)
SELECT current_user = 'econovaria_staging_backup' AND session_user = current_user
  AND current_setting('transaction_read_only') = 'on'
  AND rolcanlogin AND rolbypassrls AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication)
  AND NOT has_database_privilege(current_database(),'CREATE')
  AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid)
  AND NOT EXISTS (SELECT FROM pg_namespace WHERE nspname !~ '^pg_' AND has_schema_privilege(oid,'CREATE'))
  AND NOT EXISTS (SELECT FROM pg_proc p WHERE p.prosecdef AND has_schema_privilege(p.pronamespace,'USAGE')
    AND has_function_privilege(p.oid,'EXECUTE'))
  AND NOT EXISTS (SELECT FROM pg_largeobject_metadata)
  AND EXISTS (SELECT FROM objects WHERE relkind='r')
  AND NOT EXISTS (SELECT FROM objects WHERE CASE WHEN relkind='S' THEN
    NOT accessible OR NOT has_sequence_privilege(oid,'SELECT') OR has_sequence_privilege(oid,'USAGE,UPDATE')
    ELSE (relkind IN ('r','p') AND (NOT accessible OR NOT has_table_privilege(oid,'SELECT')))
      OR (accessible AND (has_table_privilege(oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN')
        OR has_any_column_privilege(oid,'INSERT,UPDATE,REFERENCES'))) END) AS reader_ok
FROM pg_roles r WHERE rolname=current_user`;

export async function inspectReader(pgEnv, execute = run) {
  const result = await phase('CUSTODY_READER_QUERY', () => execute('psql', ['-XAtw', '-v', 'ON_ERROR_STOP=1'], {
    env: { ...pgEnv, PGOPTIONS: pgEnv.PGOPTIONS + ' -c search_path=pg_catalog' }, input: readerSql + ';\n' }));
  demand(result.trim() === 't', 'CUSTODY_PRIVILEGES', 'Staging backup reader failed the effective privilege check.');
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
  const dumpSha256 = await phase('CUSTODY_ARCHIVE', () => fileHash(dump));
  await phase('CUSTODY_ENCRYPT', () => execute('age', ['--encrypt', '--recipient', recipient, '--output', file, dump],
    { env: tools(), timeoutMs: 600000 }));
  await rm(dump);
  return { file, dumpSha256, versions, tableDataSections: tables.length, encryptionKeyReference: 'age-sha256:' + hash(recipient) };
}

export async function captureDatabase({ environment, target, manifest, env, pgEnv, execute = run }) {
  bucketFor(environment, target);
  const startedAt = new Date().toISOString();
  const reader = environment === 'staging'
    ? { backupReaderRole: validateBackupReaderBinding({ environment, target, pgEnv }) } : {};
  demand(pgEnv.PGPORT === '5432' && pgEnv.PGOPTIONS.includes('default_transaction_read_only=on') &&
    /^pg_dump \(PostgreSQL\) 17\./u.test(await phase('CUSTODY_SOURCE', () => execute('pg_dump', ['--version'], { env: tools() }))),
  'CUSTODY_SOURCE', 'Read-only session and PostgreSQL 17 tools required.');
  return privateDirectory(async directory => {
    if (environment === 'staging') await inspectReader(pgEnv, execute);
    const { file, dumpSha256, encryptionKeyReference, versions, tableDataSections } = await encryptDump({
      directory, pgEnv, recipient: env.RELEASE_BACKUP_AGE_RECIPIENT, execute });
    if (environment === 'staging') await inspectReader(pgEnv, execute);
    const stored = await storeObject({ env, target, environment, file, purpose: 'database', execute });
    return { schemaVersion: 1, kind: 'release-database-custody', status: 'verified', environment,
      backupId: stored.sha256, startedAt, versions, exportScope: 'postgresql-custom-full-database', tableDataSections,
      companions: ['offline age identity', 'PostgreSQL 17 image with extensions and /opt/recovery/bootstrap.sql',
        'Storage object bytes', 'Edge source and deployment configuration', 'provider settings and secure credential recovery'],
      sourceProjectRef: target.supabase.projectRef, sourceCommit: manifest.source.commit, releaseId: manifest.id,
      completedAt: new Date().toISOString(), containsSecretValues: false, ...reader, dumpSha256,
      archive: { format: 'encrypted-archive', storageClass: 'approved-immutable-off-platform', encryptionKeyReference, ...stored } };
  });
}
