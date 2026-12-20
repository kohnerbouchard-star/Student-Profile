// Offline custodian only. There is intentionally no target URL, host, port,
// restore SQL override or key material in the CLI interface.
import { copyFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { demand, HASH, hash, run, ReleaseError } from './common.mjs';
import { bucketFor, encryptDump, fileHash, inspectReader, privateDirectory } from './custody.mjs';

// Check the restored snapshot alone. Business and system accounts may have
// null legacy player IDs, so resolve the canonical game-scoped bank identity.
export const restoreChecksSql = `SELECT
  (SELECT count(*) > 0 AND count(*) = count(DISTINCT version) AND bool_and(version ~ '^[0-9]{14}$')
    FROM supabase_migrations.schema_migrations)
  AND to_regclass('storage.objects') IS NOT NULL
  AND NOT EXISTS (SELECT FROM public.staff_users s LEFT JOIN auth.users u ON u.id = s.supabase_auth_user_id
    WHERE s.supabase_auth_user_id IS NOT NULL AND u.id IS NULL)
  AND NOT EXISTS (SELECT FROM public.game_sessions g LEFT JOIN public.staff_users s ON s.id = g.owner_staff_user_id
    WHERE s.id IS NULL)
  AND NOT EXISTS (SELECT FROM public.players p LEFT JOIN public.game_sessions g ON g.id = p.game_session_id
    WHERE g.id IS NULL)
  AND NOT EXISTS (SELECT FROM (
    SELECT game_session_id, bank_account_id, currency_code FROM public.account_balances
    UNION ALL SELECT game_session_id, bank_account_id, currency_code FROM public.ledger_entries
  ) money LEFT JOIN public.bank_accounts b ON b.id = money.bank_account_id
    AND b.game_session_id = money.game_session_id AND b.currency_code = money.currency_code
    WHERE b.id IS NULL)
  AND NOT EXISTS (SELECT FROM public.ledger_entries WHERE amount = 0)
  AND NOT EXISTS (SELECT FROM public.inventory_holdings WHERE quantity_reserved < 0 OR quantity_reserved > quantity_owned)`;

// Use startup settings, before bootstrap or archive SQL. No extension worker
// slots (including pg_net and pg_cron), subscriptions or listening TCP socket.
const workerFence = "-k /tmp -c listen_addresses='' -c max_worker_processes=0 -c max_logical_replication_workers=0 " +
  "-c shared_preload_libraries=pg_cron,pg_net -c cron.launch_active_jobs=off";
const isolationSql = `SELECT current_setting('server_version_num')::integer / 10000 = 17
  AND current_setting('listen_addresses') = ''
  AND current_setting('max_worker_processes') = '0'
  AND current_setting('max_logical_replication_workers') = '0'
  AND current_setting('cron.launch_active_jobs') = 'off'`;

export async function decryptVerified({ file, archive, dumpSha256, directory, identity }, execute = run) {
  demand(HASH.test(dumpSha256 ?? '') && HASH.test(archive?.sha256 ?? '') &&
    archive.readbackSha256 === archive.sha256, 'RESTORE_CIPHERTEXT', 'Missing custody digests.');
  const ciphertext = await lstat(file);
  demand(ciphertext.isFile() && ciphertext.size === archive.sizeBytes && await fileHash(file) === archive.sha256,
    'RESTORE_CIPHERTEXT', 'Custody bytes failed verification.');
  const key = await lstat(identity);
  demand(key.isFile() && (key.mode & 0o077) === 0, 'RESTORE_KEY', 'Require a private custodian identity file.');
  const dump = path.join(directory, 'restore.dump');
  try {
    await execute('age', ['--decrypt', '--identity', path.resolve(identity), '--output', dump, path.resolve(file)],
      { env: { PATH: process.env.PATH }, timeoutMs: 600000 });
  } catch { throw new ReleaseError('RESTORE_DECRYPT', 'Archive decryption failed.'); }
  demand(await fileHash(dump) === dumpSha256, 'RESTORE_PLAINTEXT', 'Authenticated dump bytes differ.');
  return dump;
}

export async function restoreOffline({ receipt, file, target, env, manifest }, execute = run) {
  const started = Date.now();
  const { archive, environment, sourceProjectRef, dumpSha256 } = receipt;
  const bucket = bucketFor(environment, target);
  // Historical archives can be tested beyond the release freshness window.
  // Only recovery.mjs can judge whether a recovery point is recent enough.
  const prefix = 's3://' + bucket + '/database/' + sourceProjectRef + '/';
  demand(!env.CI && !env.GITHUB_ACTIONS && receipt.schemaVersion === 1 && receipt.kind === 'release-database-custody' &&
    receipt.status === 'verified' && receipt.sourceCommit === manifest.source.commit &&
    receipt.releaseId === manifest.id && sourceProjectRef === target.supabase.projectRef &&
    receipt.containsSecretValues === false && archive?.format === 'encrypted-archive' &&
    archive.storageClass === 'approved-immutable-off-platform' &&
    (receipt.backupId === undefined || receipt.backupId === archive?.sha256) &&
    archive?.locationReference?.startsWith(prefix) && !archive.locationReference.slice(prefix.length).includes('/') &&
    archive.locationReference.endsWith('-' + archive.sha256 + '.age') &&
    Date.parse(receipt.completedAt) <= started && Date.parse(archive.retentionUntil) > Date.parse(receipt.completedAt),
  'RESTORE_BINDING', 'Require matching database custody on an offline host.');
  const image = env.RELEASE_RESTORE_IMAGE;
  demand(/^[a-z0-9][a-z0-9./_-]*@sha256:[a-f0-9]{64}$/u.test(image ?? ''), 'RESTORE_IMAGE', 'Qualified local image digest required.');
  return privateDirectory(async directory => {
    const dump = await decryptVerified({ file, archive, dumpSha256, directory, identity: env.RELEASE_AGE_IDENTITY_FILE }, execute);
    const name = 'restore-' + randomUUID();
    const docker = args => execute('docker', ['--host', 'unix:///var/run/docker.sock', ...args], { env: { PATH: env.PATH, HOME: env.HOME },
      timeoutMs: 1800000, maxBytes: 65536 });
    // A reviewed image must include the extensions and role bootstrap. No
    // network, remote targets, host volumes, user-supplied SQL or skipped ACLs.
    let created = false;
    try {
      await docker(['run', '--pull=never', '--detach', '--network=none', '--read-only',
        '--cap-drop=ALL', '--security-opt=no-new-privileges', '--user=postgres', '--log-driver=none',
        '--name', name, '--tmpfs', '/tmp:rw,nosuid,nodev,mode=1777', '--entrypoint', 'sleep', image, '3600']);
      created = true;
      await docker(['cp', dump, name + ':/tmp/database.dump']);
      await docker(['exec', '--user=0', name, 'chmod', '0444', '/tmp/database.dump']);
      const inside = (...args) => docker(['exec', '--user=postgres', name, ...args]);
      await inside('initdb', '-D', '/tmp/data', '-U', 'postgres', '--no-locale', '-E', 'UTF8', '-A', 'trust');
      await inside('pg_ctl', '-D', '/tmp/data', '-l', '/tmp/server.log', '-o', workerFence, '-w', 'start');
      const db = ['-h', '/tmp', '-U', 'postgres', '-d', 'postgres'];
      const query = async sql => (await inside('psql', ...db, '-XAtq', '-v', 'ON_ERROR_STOP=1', '-c',
        'BEGIN READ ONLY; SET LOCAL search_path=pg_catalog; SET LOCAL row_security=off; ' + sql + '; ROLLBACK;')).trim();
      demand(await query(isolationSql) === 't', 'RESTORE_ISOLATION', 'PostgreSQL worker isolation unavailable.');
      await inside('psql', ...db, '-X', '-v', 'ON_ERROR_STOP=1', '-f', '/opt/recovery/bootstrap.sql');
      try { await inside('pg_restore', ...db, '--exit-on-error', '--single-transaction', '/tmp/database.dump'); }
      catch { throw new ReleaseError('RESTORE_LOAD', 'Database restore failed.'); }
      demand(await query(restoreChecksSql) === 't', 'RESTORE_SCOPE', 'Restored database integrity checks failed.');
      const migrationHead = await query('SELECT max(version) FROM supabase_migrations.schema_migrations');
      demand(/^[0-9]{14}$/u.test(migrationHead), 'RESTORE_SCOPE', 'Invalid restored migration head.');
      return { status: 'verified', kind: 'isolated-database-restore', sourceProjectRef,
        migrationHead, databaseChecks: ['migrationVersions', 'storageMetadataPresent', 'staffAuthLinks',
          'gameOwnership', 'playerGames', 'bankAccountScope', 'ledgerAmounts', 'inventoryReservations'],
        sourceCommit: receipt.sourceCommit, releaseId: receipt.releaseId, backupSha256: archive.sha256,
        dumpSha256, isolatedInstanceSha256: hash(name), imageSha256: image.split(':').at(-1),
        completedAt: new Date().toISOString(), elapsedMs: Date.now() - started,
        hostedReleaseVerified: false, personaAcceptanceVerified: false };
    } finally { if (created) await docker(['rm', '-fv', name]); }
  });
}

// Actual encryption, independent readback and full restore using synthetic
// data. Only a newly initialized Unix-socket-only database is accessible.
export async function rehearseSynthetic(env) {
  demand(!env.CI && !env.GITHUB_ACTIONS, 'RESTORE_OFFLINE', 'Keys stay outside hosted automation.');
  return privateDirectory(async dir => {
    const local = { PATH: env.PATH, LC_ALL: 'C', PGHOST: dir, PGUSER: 'fixture', PGDATABASE: 'postgres' };
    const invoke = (command, ...args) => run(command, args, { env: local });
    const data = path.join(dir, 'data');
    const identity = path.join(dir, 'identity');
    const version = (await invoke('age', '--version')).trim();
    await invoke('age-keygen', ...(/^v?1\.[0-3]\./u.test(version) ? [] : ['-pq=false']), '-o', identity);
    const recipient = (await invoke('age-keygen', '-y', identity)).trim();
    await invoke('initdb', '-D', data, '-U', 'fixture', '--no-locale', '-E', 'UTF8', '-A', 'trust');
    await invoke('pg_ctl', '-D', data, '-l', path.join(dir, 'server.log'), '-o',
      "-k '" + dir + "' -c listen_addresses=''", '-w', 'start');
    try {
      const sql = (db, query) => invoke('psql', '-d', db, '-XAt', '-v', 'ON_ERROR_STOP=1', '-c', query);
      // Minimal projections of canonical relations. Two games, one visible
      // without BYPASSRLS. The synthetic source has no concurrent writers.
      await sql('postgres', `CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA supabase_migrations;
        CREATE TABLE auth.users(id int primary key); INSERT INTO auth.users VALUES (1),(2);
        CREATE TABLE public.staff_users(id int primary key, supabase_auth_user_id int);
        INSERT INTO public.staff_users VALUES (3,1),(4,2);
        CREATE TABLE public.game_sessions(id int primary key, owner_staff_user_id int);
        INSERT INTO public.game_sessions VALUES (5,3),(6,4);
        CREATE TABLE public.players(id int primary key, game_session_id int);
        INSERT INTO public.players VALUES (7,5),(8,6);
        ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.players FORCE ROW LEVEL SECURITY;
        CREATE POLICY first_game ON public.players FOR SELECT USING (game_session_id=5);
        CREATE TABLE public.bank_accounts(id int primary key, game_session_id int, currency_code text);
        INSERT INTO public.bank_accounts VALUES (9,5,'ECO'),(10,6,'ECO');
        CREATE TABLE public.ledger_entries(bank_account_id int, game_session_id int, currency_code text, amount int);
        INSERT INTO public.ledger_entries VALUES (9,5,'ECO',1299),(10,6,'ECO',300);
        CREATE TABLE public.account_balances AS SELECT bank_account_id, game_session_id, currency_code, amount AS balance FROM public.ledger_entries;
        CREATE TABLE public.inventory_holdings(quantity_reserved int, quantity_owned int);
        INSERT INTO public.inventory_holdings VALUES (2,3);
        CREATE TABLE storage.objects(id int); INSERT INTO storage.objects VALUES (7);
        CREATE TABLE supabase_migrations.schema_migrations(version text primary key);
        INSERT INTO supabase_migrations.schema_migrations VALUES ('20260615161835'),('20260826090000');
        CREATE ROLE econovaria_staging_backup LOGIN BYPASSRLS;
        CREATE ROLE limited_reader LOGIN;
        GRANT USAGE ON SCHEMA auth,storage,supabase_migrations TO econovaria_staging_backup;
        GRANT SELECT ON ALL TABLES IN SCHEMA public,auth,storage,supabase_migrations TO econovaria_staging_backup;
        GRANT SELECT ON public.players TO limited_reader;`);
      const limited = await invoke('psql', '-U', 'limited_reader', '-XAt', '-c', 'SELECT count(*) FROM public.players');
      demand(limited.trim() === '1', 'RESTORE_RLS', 'Expected a filtered control reader.');
      const fingerprint = `SELECT jsonb_build_array(
        (SELECT jsonb_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations),
        (SELECT jsonb_agg(ARRAY[p.id, g.id, s.id, u.id] ORDER BY p.id) FROM public.players p
          JOIN public.game_sessions g ON g.id=p.game_session_id JOIN public.staff_users s ON s.id=g.owner_staff_user_id
          JOIN auth.users u ON u.id=s.supabase_auth_user_id),
        (SELECT jsonb_agg(ARRAY[b.bank_account_id, b.balance, l.amount] ORDER BY b.bank_account_id)
          FROM public.account_balances b JOIN public.ledger_entries l USING(bank_account_id)),
        (SELECT jsonb_agg(ARRAY[quantity_reserved,quantity_owned]) FROM public.inventory_holdings),
        (SELECT jsonb_agg(id) FROM storage.objects))`;
      const expected = await sql('postgres', fingerprint);
      const pgEnv = { ...local, PGUSER: 'econovaria_staging_backup', PGOPTIONS: '-c default_transaction_read_only=on' };
      await inspectReader(pgEnv);
      const { file, dumpSha256 } = await encryptDump({ directory: dir, pgEnv, recipient });
      await inspectReader(pgEnv);
      const sha256 = await fileHash(file);
      const copy = path.join(dir, 'readback.age');
      await copyFile(file, copy);
      const archive = { sha256, readbackSha256: await fileHash(copy), sizeBytes: (await lstat(file)).size };
      const dump = await decryptVerified({ file: copy, archive, dumpSha256, directory: dir, identity });
      await sql('postgres', 'CREATE DATABASE disposable TEMPLATE template0');
      await invoke('pg_restore', '-d', 'disposable', '--single-transaction', '--exit-on-error', dump);
      demand((await sql('disposable', restoreChecksSql)).trim() === 't' && await sql('disposable', fingerprint) === expected,
        'RESTORE_DATA', 'Protected synthetic data did not round trip.');
      await sql('disposable', 'UPDATE public.staff_users SET supabase_auth_user_id=999 WHERE id=3');
      demand((await sql('disposable', restoreChecksSql)).trim() === 'f', 'RESTORE_DATA', 'Broken Auth link was accepted.');
      return { status: 'verified', kind: 'synthetic-database-round-trip', archive, dumpSha256,
        protectedFixtureCompared: true, brokenAuthLinkRejected: true,
        hostedReleaseVerified: false, liveBackupVerified: false };
    } finally { await invoke('pg_ctl', '-D', data, '-w', '-m', 'immediate', 'stop'); }
  });
}
