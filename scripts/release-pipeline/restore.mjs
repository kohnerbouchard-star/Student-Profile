// Offline custodian only. There is intentionally no target URL, host, port,
// restore SQL override or key material in the CLI interface.
import { copyFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { demand, HASH, hash, run } from './common.mjs';
import { bucketFor, encryptDump, fileHash, privateDirectory } from './custody.mjs';

export async function decryptVerified({ file, archive, dumpSha256, directory, identity }) {
  demand(HASH.test(dumpSha256 ?? '') && HASH.test(archive?.sha256 ?? '') &&
    archive.readbackSha256 === archive.sha256 && (await lstat(file)).size === archive.sizeBytes &&
    await fileHash(file) === archive.sha256, 'RESTORE_CIPHERTEXT', 'Custody bytes failed verification.');
  const key = await lstat(identity);
  demand(key.isFile() && (key.mode & 0o077) === 0, 'RESTORE_KEY', 'Require a private custodian identity file.');
  const dump = path.join(directory, 'restore.dump');
  await run('age', ['--decrypt', '--identity', path.resolve(identity), '--output', dump, path.resolve(file)],
    { env: { PATH: process.env.PATH }, timeoutMs: 600000 });
  demand(await fileHash(dump) === dumpSha256, 'RESTORE_PLAINTEXT', 'Authenticated dump bytes differ.');
  return dump;
}

export async function restoreOffline({ receipt, file, target, env, manifest }) {
  const started = Date.now();
  const { archive, environment, sourceProjectRef, dumpSha256 } = receipt;
  const bucket = bucketFor(environment, target);
  demand(!env.CI && !env.GITHUB_ACTIONS && receipt.kind === 'release-database-custody' &&
    receipt.status === 'verified' && receipt.sourceCommit === manifest.source.commit &&
    receipt.releaseId === manifest.id && sourceProjectRef === target.supabase.projectRef &&
    archive.locationReference.startsWith('s3://' + bucket + '/database/' + sourceProjectRef + '/') &&
    archive.locationReference.endsWith('-' + archive.sha256 + '.age') &&
    Date.parse(receipt.completedAt) <= started && Date.parse(receipt.completedAt) >= started - 86400000 &&
    Date.parse(archive.retentionUntil) > started, 'RESTORE_BINDING', 'Require current candidate custody on an offline host.');
  const image = env.RELEASE_RESTORE_IMAGE;
  demand(/^[a-z0-9./_-]+@sha256:[a-f0-9]{64}$/u.test(image ?? ''), 'RESTORE_IMAGE', 'Qualified local image digest required.');
  return privateDirectory(async directory => {
    const dump = await decryptVerified({ file, archive, dumpSha256, directory, identity: env.RELEASE_AGE_IDENTITY_FILE });
    const name = 'restore-' + randomUUID();
    const docker = args => run('docker', ['--host', 'unix:///var/run/docker.sock', ...args], { env: { PATH: env.PATH, HOME: env.HOME },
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
      await inside('pg_ctl', '-D', '/tmp/data', '-l', '/tmp/server.log', '-o', "-k /tmp -c listen_addresses=''", '-w', 'start');
      const db = ['-h', '/tmp', '-U', 'postgres', '-d', 'postgres'];
      await inside('psql', ...db, '-X', '-v', 'ON_ERROR_STOP=1', '-f', '/opt/recovery/bootstrap.sql');
      await inside('pg_restore', ...db, '--exit-on-error', '--single-transaction', '/tmp/database.dump');
      const counts = await inside('psql', ...db, '-XAt', '-v', 'ON_ERROR_STOP=1', '-c',
        'SELECT count(*) > 0 AND to_regclass(\'auth.users\') IS NOT NULL AND to_regclass(\'storage.objects\') IS NOT NULL FROM supabase_migrations.schema_migrations');
      demand(counts.trim() === 't', 'RESTORE_SCOPE', 'Restored ledger or required schemas absent.');
      return { status: 'verified', kind: 'isolated-database-restore', sourceProjectRef,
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
      await sql('postgres', `CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA supabase_migrations;
        CREATE TABLE auth.users(id int primary key); INSERT INTO auth.users VALUES (1);
        CREATE TABLE public.balances(id int references auth.users, balance int); INSERT INTO public.balances VALUES(1, 1299);
        CREATE TABLE storage.objects(id int); INSERT INTO storage.objects VALUES (7);
        CREATE TABLE supabase_migrations.schema_migrations(version text); INSERT INTO supabase_migrations.schema_migrations VALUES ('fixture');`);
      const { file, dumpSha256 } = await encryptDump({ directory: dir, pgEnv: local, recipient });
      const sha256 = await fileHash(file);
      const copy = path.join(dir, 'readback.age');
      await copyFile(file, copy);
      const archive = { sha256, readbackSha256: await fileHash(copy), sizeBytes: (await lstat(file)).size };
      const dump = await decryptVerified({ file: copy, archive, dumpSha256, directory: dir, identity });
      await sql('postgres', 'CREATE DATABASE disposable TEMPLATE template0');
      await invoke('pg_restore', '-d', 'disposable', '--single-transaction', '--exit-on-error', dump);
      const check = await sql('disposable', `SELECT b.balance, o.id, m.version FROM public.balances b JOIN auth.users u USING(id)
        CROSS JOIN storage.objects o CROSS JOIN supabase_migrations.schema_migrations m`);
      demand(check.trim() === '1299|7|fixture', 'RESTORE_DATA', 'Synthetic rows did not round trip.');
      return { status: 'verified', kind: 'synthetic-database-round-trip', archive, dumpSha256,
        hostedReleaseVerified: false, liveBackupVerified: false };
    } finally { await invoke('pg_ctl', '-D', data, '-w', '-m', 'immediate', 'stop'); }
  });
}
