import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { bucketFor, checkBucket, encryptDump, privateDirectory, storeObject } from './custody.mjs';
import { decryptVerified } from './restore.mjs';
import { main } from './cli.mjs';
import configuration from '../../config/release/environments.json' with { type: 'json' };

const target = configuration.environments.staging;
const env = { RELEASE_R2_ACCOUNT_ID: '1'.repeat(32), RELEASE_R2_POLICY_READ_TOKEN: 'inspection-fixture',
  RELEASE_R2_ACCESS_KEY_ID: 'object-fixture', RELEASE_R2_SECRET_ACCESS_KEY: 'credential-fixture' };
const policy = { 'domains/managed': { enabled: false }, 'domains/custom': { domains: [] },
  lock: { rules: [{ enabled: true, prefix: '', condition: { type: 'Age', maxAgeSeconds: 2592000 } }] } };
function provider(responses) {
  return async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer inspection-fixture');
    const result = responses[url.split(target.backupBucket + '/')[1]];
    return { ok: true, json: async () => ({ success: true, result }) };
  };
}

test('stock data or the opposite environment cannot be selected for custody', () => {
  for (const backupBucket of ['stock-history', configuration.environments.production.backupBucket])
    assert.throws(() => bucketFor('staging', { ...target, backupBucket }), { code: 'CUSTODY_BUCKET' });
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
        execute, request: provider(policy) });
      if (corrupt) await assert.rejects(stored, { code: 'CUSTODY_READBACK' });
      else {
        const value = await stored;
        assert.equal(value.sha256, value.readbackSha256);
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
});

test('staging object access cannot stand in for independent policy inspection', async () => {
  await privateDirectory(async dir => {
    const file = path.join(dir, 'fixture');
    await writeFile(file, 'fixture');
    for (const purpose of ['database', 'maintenance']) {
      const options = { environment: 'staging', target, file, purpose,
        execute: async () => assert.fail('no object operation before verified policy') };
      await assert.rejects(storeObject({ ...options, env: { ...env, RELEASE_R2_POLICY_READ_TOKEN: undefined },
        request: async () => assert.fail('no fallback credential') }), { code: 'CUSTODY_POLICY' });
      for (const suffix of Object.keys(policy)) {
        const request = async (url, init) => url.endsWith('/' + suffix)
          ? { ok: false, status: 403 } : provider(policy)(url, init);
        await assert.rejects(storeObject({ ...options, env, request }), { code: 'CUSTODY_POLICY' });
      }
    }
  });
});

test('both staging prefixes require fresh policy after readback even when all stored bytes match', async () => {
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
          return provider(phase ? { ...policy, ...change } : policy)(url, init);
        };
        const execute = async (command, args) => {
          assert.deepEqual(calls[0].sort(), Object.keys(policy).sort());
          assert.equal(command, 'aws');
          assert(args[args.indexOf('--key') + 1].startsWith(purpose + '/' + target.supabase.projectRef + '/'));
          verbs.push(args[1]);
          if (args[1] === 'get-object') await copyFile(file, args.at(-1));
          return JSON.stringify({ ETag: 'fixture', ContentLength: 3 });
        };
        const result = storeObject({ environment: 'staging', target, env, file, purpose, execute, request });
        if (code) await assert.rejects(result, { code });
        else assert((await result).objectVersion);
        for (const phase of calls) assert.deepEqual(phase.sort(), Object.keys(policy).sort());
      }
    }
  });
});
