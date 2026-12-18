import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { bucketFor, captureDatabase, checkBucket, encryptDump, inspectReader, privateDirectory, readerSql, storeObject, validateBackupReaderBinding } from './custody.mjs';
import { decryptVerified, restoreChecksSql, restoreOffline } from './restore.mjs';
import { hash } from './common.mjs';
import { main } from './cli.mjs';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import { recoveryBootstrapSql, schemaArchiveSha256 } from './recovery-compatibility.mjs';

const target = configuration.environments.staging;
const env = { RELEASE_ENVIRONMENT: 'staging', RELEASE_R2_ACCOUNT_ID: '1'.repeat(32), RELEASE_R2_POLICY_READ_TOKEN: 'inspection-fixture',
  RELEASE_R2_ACCESS_KEY_ID: 'object-fixture', RELEASE_R2_SECRET_ACCESS_KEY: 'credential-fixture' };
const policy = { 'domains/managed': { enabled: false }, 'domains/custom': { domains: [] },
  lock: { rules: [{ enabled: true, prefix: '', condition: { type: 'Age', maxAgeSeconds: 2592000 } }] } };
function provider(responses, expected = target) {
  return async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer inspection-fixture');
    const result = responses[url.split(expected.backupBucket + '/')[1]];
    return { ok: true, json: async () => ({ success: true, result }) };
  };
}

test('stock data or the opposite environment cannot be selected for custody', () => {
  for (const backupBucket of ['stock-history', configuration.environments.production.backupBucket])
    assert.throws(() => bucketFor('staging', { ...target, backupBucket }), { code: 'CUSTODY_BUCKET' });
});

test('staging custody binds direct and session pooler identities to the dedicated reader', () => {
  const role = target.supabase.backupReaderRole;
  const PGHOST = 'db.' + target.supabase.projectRef + '.supabase.co';
  assert.equal(validateBackupReaderBinding({ environment: 'staging', target, pgEnv: { PGHOST, PGUSER: role } }), role);
  assert.equal(validateBackupReaderBinding({ environment: 'staging', target, pgEnv: {
    PGHOST: 'example.pooler.supabase.com', PGUSER: role + '.' + target.supabase.projectRef } }), role);
  for (const PGUSER of ['postgres', 'supabase_read_only_user', 'service_role', ''])
    assert.throws(() => validateBackupReaderBinding({ environment: 'staging', target, pgEnv: { PGHOST, PGUSER } }),
      { code: 'CUSTODY_READER' });
  assert.throws(() => validateBackupReaderBinding({ environment: 'production', target, pgEnv: { PGUSER: target.supabase.backupReaderRole } }),
    { code: 'CUSTODY_READER' });
});

test('reader inspection accepts only a successful bounded catalog result and hides query diagnostics', async () => {
  const pgEnv = { PGOPTIONS: '-c default_transaction_read_only=on', PGPASSWORD: 'private-fixture' };
  for (const value of ['t|' + 'a'.repeat(64) + '|0|0', 't|' + 'b'.repeat(64) + '|3|0', 't|' + 'c'.repeat(64) + '|3|1']) {
    const observed = await inspectReader(pgEnv, async (command, args, options) => {
      assert.equal(command, 'psql');
      assert.deepEqual(args, ['-XAtw', '-v', 'ON_ERROR_STOP=1']);
      assert.equal(options.input, readerSql + ';\n');
      assert(options.env.PGOPTIONS.endsWith(' -c search_path=pg_catalog'));
      return value + '\n';
    });
    assert.equal(observed.policy, 'supabase-managed-reader-v1');
    assert.equal(observed.privilegeSha256, value.split('|')[1]);
    assert.equal(observed.managedPublicWriteObjects, Number(value.split('|')[2]) + Number(value.split('|')[3]));
    assert.equal(observed.managedCronHistoryDeleteObjects, Number(value.split('|')[3]));
    assert(!JSON.stringify(observed).includes('private-fixture'));
  }
  for (const value of ['', 't', 'f|' + 'a'.repeat(64) + '|3|1', 't|unsafe|3|1',
    't|' + 'a'.repeat(64) + '|4|0', 't|' + 'a'.repeat(64) + '|3|2',
    't|' + 'a'.repeat(64) + '|3', 't|' + 'a'.repeat(64) + '|3|1\nadditional result'])
    await assert.rejects(inspectReader(pgEnv, async () => value), { code: 'CUSTODY_PRIVILEGES' });
  await assert.rejects(inspectReader(pgEnv, async () => { throw new Error('private-fixture'); }),
    error => error.code === 'CUSTODY_READER_QUERY' && !error.message.includes('private-fixture'));
});

test('public exposure, wrong prefix, short retention and missing locks block writes', async () => {
  for (const change of [{ 'domains/managed': { enabled: true } }, { 'domains/custom': { domains: [{}] } },
    { lock: {} }, { lock: { rules: [{ ...policy.lock.rules[0], prefix: 'elsewhere/' }] } },
    { lock: { rules: [{ ...policy.lock.rules[0], condition: { type: 'Age', maxAgeSeconds: 60 } }] } }])
    await assert.rejects(checkBucket({ bucket: target.backupBucket, key: 'database/test', env,
      request: provider({ ...policy, ...change }) }), /domain|lock/);
});

test('create-only upload requires independent, byte-identical readback even with the same ETag', async () => {
  await privateDirectory(async dir => {
    const file = path.join(dir, 'fixture');
    await writeFile(file, 'xyz');
    for (const corrupt of [false, true]) {
      const events = [];
      const execute = async (command, args, options) => {
        assert.equal(command, 'aws');
        assert.equal(options.env.RELEASE_R2_POLICY_READ_TOKEN, undefined);
        assert(!args.includes(env.RELEASE_R2_SECRET_ACCESS_KEY));
        events.push(args[1]);
        if (args[1] === 'put-object') assert(args.includes('--if-none-match'));
        else if (corrupt) await writeFile(args.at(-1), 'zyx');
        else await copyFile(file, args.at(-1));
        return JSON.stringify({ ETag: 'fixture', ContentLength: 3 });
      };
      const stored = storeObject({ environment: 'staging', target, env, file, purpose: 'database',
        execute, request: async () => assert.fail('staging policy is reviewed at the protected environment approval') });
      if (corrupt) await assert.rejects(stored, { code: 'CUSTODY_READBACK' });
      else {
        const value = await stored;
        assert.equal(value.sha256, value.readbackSha256);
        assert.deepEqual(value.policyReview, { method: 'manual-staging-environment-review', automaticInspection: false,
          retentionBasis: 'projected-from-required-30-day-lock' });
        assert(!JSON.stringify(value).includes('credential-fixture'));
      }
      assert.deepEqual(events, ['put-object', 'get-object']);
    }
  });
});

test('no dump without a public recipient and no decryption of unverified bytes', async () => {
  await assert.rejects(encryptDump({ recipient: 'passphrase' }), { code: 'CUSTODY_RECIPIENT' });
  await assert.rejects(decryptVerified({ archive: {} }), { code: 'RESTORE_CIPHERTEXT' });
});
test('the real CLI cannot capture locally or accept a restore database target', async () => {
  await assert.rejects(main(['custody', '--environment', 'staging', '--output', 'unused'], { GH_TOKEN: 'fixture' }),
    { code: 'CUSTODY_CONTEXT' });
  await assert.rejects(main(['restore-offline', '--environment', 'production', '--output', 'unused']), { code: 'ARGUMENT' });
  await assert.rejects(main(['restore-offline', '--target', 'postgres', '--output', 'unused']), { code: 'ARGUMENT' });
});

const manifest = { source: { commit: 'a'.repeat(40) }, id: 'release-fixture', recoveryProcedureSha256: hash('procedure') };
const schemaSql = '-- PostgreSQL database dump\n-- Dumped by pg_dump version 17.12\nSET statement_timeout = 0;\n' +
  'CREATE TABLE public.fixture(id uuid);\n-- PostgreSQL database dump complete\n';
const capture = { environment: 'staging', target, manifest,
  pgEnv: { PGHOST: 'db.' + target.supabase.projectRef + '.supabase.co', PGPORT: '5432',
    PGUSER: target.supabase.backupReaderRole, PGOPTIONS: '-c default_transaction_read_only=on' },
  env: { ...env, RELEASE_BACKUP_AGE_RECIPIENT: 'age1' + '0'.repeat(58) } };

test('capture stops on each failed phase and emits a sanitized receipt only after successful readback', async () => {
  for (const [failure, code] of [
    ['export', 'CUSTODY_EXPORT'], ['archive', 'CUSTODY_ARCHIVE'], ['missing-auth', 'CUSTODY_SCOPE'],
    ['bootstrap', 'CUSTODY_BOOTSTRAP'], ['bootstrap-drift', 'CUSTODY_BOOTSTRAP_DRIFT'],
    ['schema', 'CUSTODY_SCHEMA'], ['encrypt', 'CUSTODY_ENCRYPT'], ['reader-drift', 'CUSTODY_PRIVILEGES'],
    ['privilege-drift', 'CUSTODY_PRIVILEGE_DRIFT'],
    ['put-object', 'CUSTODY_UPLOAD'], ['get-object', 'CUSTODY_READBACK'], [null, null],
  ]) {
    const events = [];
    function step(name) {
      events.push(name);
      if (failure === name) throw new Error('unsafe provider diagnostics');
    }
    const execute = async (command, args, options) => {
      if (command === 'psql') {
        if (options.input === recoveryBootstrapSql + ';\n') {
          step('bootstrap');
          return hash(events.filter(event => event === 'bootstrap').length > 1 && failure === 'bootstrap-drift' ? 'changed bootstrap' : 'bootstrap');
        }
        step('reader');
        const second = events.filter(event => event === 'reader').length > 1;
        if (second && failure === 'reader-drift') return 'f|' + 'a'.repeat(64) + '|3|1';
        return 't|' + (second && failure === 'privilege-drift' ? 'b' : 'a').repeat(64) + '|3|1';
      }
      if (command === 'pg_dump') {
        if (args.includes('--version')) return 'pg_dump (PostgreSQL) 17.12';
        step('export');
        assert.deepEqual(args.slice(0, -1), ['--no-password', '--format=custom', '--file']);
        return writeFile(args.at(-1), 'fixture');
      }
      if (command === 'pg_restore') {
        if (args[0] === '--schema-only') {
          step('schema');
          assert.equal(args.at(-1), path.join(path.dirname(args[2]), 'database.dump'));
          return writeFile(args[2], schemaSql);
        }
        step('archive');
        return [';     Dumped from database version: 17.6 (fixture)', ';     Dumped by pg_dump version: 17.12',
          '1; 0 1 TABLE DATA public players fixture', '2; 0 2 TABLE DATA storage objects fixture',
          '3; 0 3 TABLE DATA supabase_migrations schema_migrations fixture',
          '4; 0 4 TABLE DATA auth ' + (failure === 'missing-auth' ? 'users_archive' : 'users') + ' fixture'].join('\n');
      }
      if (command === 'age') {
        if (args.includes('--version')) return 'v1.2.1';
        step('encrypt');
        return writeFile(args[args.indexOf('--output') + 1], 'ciphertext');
      }
      assert.equal(command, 'aws');
      step(args[1]);
      if (args[1] === 'get-object') await writeFile(args.at(-1), 'ciphertext');
      return JSON.stringify({ ETag: 'fixture', ContentLength: 10 });
    };
    const operation = captureDatabase({ ...capture, execute });
    if (code) {
      await assert.rejects(operation, error => error.code === code && !error.message.includes('unsafe provider'));
      assert.equal(events.at(-1), ({ 'reader-drift': 'reader', 'privilege-drift': 'reader', 'missing-auth': 'archive',
        'bootstrap-drift': 'bootstrap' })[failure] ?? failure);
    } else {
      const receipt = await operation;
      assert.deepEqual(events, ['reader', 'bootstrap', 'export', 'archive', 'schema', 'encrypt', 'reader', 'bootstrap', 'put-object', 'get-object']);
      assert.equal(receipt.status, 'verified');
      assert.equal(receipt.backupId, hash('ciphertext'));
      assert.deepEqual(receipt.versions, { postgres: '17.6', pgDump: '17.12', age: '1.2.1' });
      assert.equal(receipt.tableDataSections, 4);
      assert.deepEqual(receipt.recoveryCompatibility, { schemaVersion: 1, exportScope: 'postgresql-custom-full-database',
        postgresMajor: 17, pgDumpMajor: 17, schemaSha256: schemaArchiveSha256(schemaSql), bootstrapSha256: hash('bootstrap'),
        procedureSha256: manifest.recoveryProcedureSha256, encryptionKeyReference: receipt.archive.encryptionKeyReference });
      assert.deepEqual(receipt.readerPolicy, { policy: 'supabase-managed-reader-v1',
        privilegeSha256: 'a'.repeat(64), managedPublicWriteObjects: 4, managedCronHistoryDeleteObjects: 1 });
      assert(Date.parse(receipt.startedAt) <= Date.parse(receipt.completedAt));
      assert(!JSON.stringify(receipt).includes(capture.env.RELEASE_BACKUP_AGE_RECIPIENT));
    }
  }
});

test('historical custody permits local verification only, with workers fenced before restore and disposal on failure', async () => {
  await privateDirectory(async dir => {
    const file = path.join(dir, 'archive');
    const identity = path.join(dir, 'identity');
    await writeFile(file, 'ciphertext');
    await writeFile(identity, 'fixture', { mode: 0o600 });
    const sha256 = hash('ciphertext');
    const sourceProjectRef = target.supabase.projectRef;
    const receipt = { schemaVersion: 1, kind: 'release-database-custody', environment: 'staging', status: 'verified',
      containsSecretValues: false,
      sourceProjectRef, sourceCommit: manifest.source.commit, releaseId: manifest.id, dumpSha256: hash('fixture'),
      completedAt: '2025-02-01T00:00:00Z', archive: { sha256, readbackSha256: sha256, sizeBytes: 10,
        format: 'encrypted-archive', storageClass: 'approved-immutable-off-platform',
        locationReference: 's3://' + target.backupBucket + '/database/' + sourceProjectRef + '/fixture-' + sha256 + '.age',
        retentionUntil: '2025-03-03T00:00:00Z' } };
    const env = { RELEASE_RESTORE_IMAGE: 'fixture@sha256:' + 'b'.repeat(64), RELEASE_AGE_IDENTITY_FILE: identity };
    const options = { receipt, target, file, env, manifest };
    for (const change of [{ env: { ...env, CI: 'true' } }, { env: { ...env, GITHUB_ACTIONS: 'true' } },
      { target: configuration.environments.production }, { receipt: { ...receipt, sourceProjectRef: 'other' } },
      { env: { ...env, RELEASE_RESTORE_IMAGE: 'fixture:latest' } }, { receipt: { ...receipt, backupId: hash('other') } }]) {
      let calls = 0;
      await assert.rejects(restoreOffline({ ...options, ...change }, async () => { calls++; }), { code: /^RESTORE_|^CUSTODY_BUCKET/u });
      assert.equal(calls, 0);
    }
    for (const failure of ['RESTORE_DECRYPT', 'RESTORE_ISOLATION', 'RESTORE_LOAD', 'RESTORE_SCOPE', null]) {
      let removed = false;
      let launched = false;
      let fenced = false;
      let restored = false;
      const execute = async (command, args) => {
        if (command === 'age') {
          if (failure === 'RESTORE_DECRYPT') throw new Error('decryption failed');
          return writeFile(args[args.indexOf('--output') + 1], 'fixture');
        }
        assert.equal(command, 'docker');
        assert.deepEqual(args.slice(0, 2), ['--host', 'unix:///var/run/docker.sock']);
        if (args[2] === 'run') {
          assert(args.includes('--pull=never') && args.includes('--network=none') && args.includes('--read-only'));
          launched = true;
        }
        if (args[2] === 'rm') removed = true;
        if (args.includes('pg_ctl')) {
          const startup = args[args.indexOf('-o') + 1];
          assert(startup.includes('max_worker_processes=0') && startup.includes('cron.launch_active_jobs=off'));
        }
        if (args.includes('pg_restore')) {
          assert(fenced && args.includes('--exit-on-error') && args.includes('--single-transaction'));
          assert.equal(args[args.indexOf('-h') + 1], '/tmp');
          if (failure === 'RESTORE_LOAD') throw new Error('restore failed');
          restored = true;
        }
        if (args.includes('psql') && args.includes('-c')) {
          if (!restored) {
            fenced = failure !== 'RESTORE_ISOLATION';
            return fenced ? 't' : 'f';
          }
          if (args.at(-1).includes(restoreChecksSql)) return failure === 'RESTORE_SCOPE' ? 'f' : 't';
          return '20260826090000';
        }
      };
      const operation = restoreOffline(options, execute);
      if (failure) await assert.rejects(operation, { code: failure });
      else {
        const output = await operation;
        assert.equal(output.migrationHead, '20260826090000');
        assert.equal(output.hostedReleaseVerified, false);
        assert.equal(output.personaAcceptanceVerified, false);
      }
      assert.equal(launched, failure !== 'RESTORE_DECRYPT');
      assert.equal(removed, launched);
      assert.equal(restored, !failure || failure === 'RESTORE_SCOPE');
    }
  });
});

const productionEnv = { ...env, RELEASE_ENVIRONMENT: 'production' };

test('production cannot substitute object access or staging review for policy inspection', async () => {
  const target = configuration.environments.production;
  const env = productionEnv;
  await privateDirectory(async dir => {
    const file = path.join(dir, 'fixture');
    await writeFile(file, 'fixture');
    for (const purpose of ['database', 'maintenance']) {
      const options = { environment: 'production', target, file, purpose,
        execute: async () => assert.fail('no object operation before verified policy') };
      await assert.rejects(storeObject({ ...options, env: { ...env, RELEASE_R2_POLICY_READ_TOKEN: undefined },
        request: async () => assert.fail('no fallback credential') }), { code: 'CUSTODY_POLICY' });
      for (const suffix of Object.keys(policy)) {
        const request = async (url, init) => url.endsWith('/' + suffix)
          ? { ok: false, status: 403 } : provider(policy, target)(url, init);
        await assert.rejects(storeObject({ ...options, env, request }), { code: 'CUSTODY_POLICY' });
      }
    }
  });
});

test('both production prefixes require fresh policy after readback even when all stored bytes match', async () => {
  const target = configuration.environments.production;
  const env = productionEnv;
  await privateDirectory(async dir => {
    const file = path.join(dir, 'fixture');
    await writeFile(file, 'abc');
    for (const purpose of ['database', 'maintenance']) {
      for (const [change, code] of [
        [{}, null],
        [{ 'domains/managed': { enabled: true } }, 'CUSTODY_PUBLIC'],
        [{ 'domains/custom': { domains: [{ enabled: false }] } }, 'CUSTODY_PUBLIC'],
        [{ 'domains/custom': {} }, 'CUSTODY_PUBLIC'],
        [{ lock: { rules: [] } }, 'CUSTODY_RETENTION'],
        [{ lock: { rules: [{ ...policy.lock.rules[0], prefix: purpose === 'database' ? 'maintenance/' : 'database/' }] } },
          'CUSTODY_RETENTION'],
      ]) {
        const calls = [[], []];
        const verbs = [];
        const request = (url, init) => {
          const phase = verbs.length === 0 ? 0 : 1;
          if (phase) assert.deepEqual(verbs, ['put-object', 'get-object']);
          const base = 'https://api.cloudflare.com/client/v4/accounts/' + env.RELEASE_R2_ACCOUNT_ID +
            '/r2/buckets/' + target.backupBucket + '/';
          assert(url.startsWith(base));
          calls[phase].push(url.slice(base.length));
          return provider(phase ? { ...policy, ...change } : policy, target)(url, init);
        };
        const execute = async (command, args) => {
          assert.deepEqual(calls[0].sort(), Object.keys(policy).sort());
          assert.equal(command, 'aws');
          assert(args[args.indexOf('--key') + 1].startsWith(purpose + '/' + target.supabase.projectRef + '/'));
          verbs.push(args[1]);
          if (args[1] === 'get-object') await copyFile(file, args.at(-1));
          return JSON.stringify({ ETag: 'fixture', ContentLength: 3 });
        };
        const result = storeObject({ environment: 'production', target, env, file, purpose, execute, request });
        if (code) await assert.rejects(result, { code });
        else assert((await result).objectVersion);
        for (const phase of calls) assert.deepEqual(phase.sort(), Object.keys(policy).sort());
      }
    }
  });
});
