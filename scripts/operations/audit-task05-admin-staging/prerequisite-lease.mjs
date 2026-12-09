import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync,readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { writePrivateJson } from './generation.mjs';
import { webOriginSetting } from './origin-lease.mjs';

const encryptionKey = 'ECONOVARIA_WEB_SESSION_ENCRYPTION_KEY';
const rateLimitKey = 'ECONOVARIA_RATE_LIMIT_HMAC_SECRET';
const trustedIpHeader = 'ECONOVARIA_TRUSTED_CLIENT_IP_HEADER';
export const mfaHandleKey = 'ECONOVARIA_MFA_HANDLE_KEY';
export const prerequisiteNames = Object.freeze([encryptionKey,rateLimitKey,trustedIpHeader,mfaHandleKey]);
const digest = value => createHash('sha256').update(value).digest('hex');
const digestPattern = /^[a-f0-9]{64}$/u;
const header = 'x-real-ip';
// The Admin and Staff MFA gateway adapters accept either provider-bound header.
const trustedHeaders = [header,'cf-connecting-ip'];
const headerDigests = trustedHeaders.flatMap(value => [value,`${value}\n`,`${value}\r\n`]).map(digest);

function validHmac(value) {
  return /^[A-Za-z0-9_-]{43,128}$/u.test(value) && new Set(value).size >= 20;
}

function validEncodedKey(value) {
  return /^[A-Za-z0-9_-]{43}$/u.test(value) && Buffer.from(value,'base64url').length === 32;
}

function newValue(name) {
  if (name === trustedIpHeader) return header;
  return randomBytes(name === rateLimitKey ? 64 : 32).toString('base64url');
}

function observedDigest(secrets,name,allowAbsent,checkShape = true) {
  const entries = secrets.filter(entry => entry?.name === name);
  if (entries.length === 0 && allowAbsent) return null;
  assert.ok(entries.length === 1 && typeof entries[0].value === 'string' && entries[0].value.length > 0,
    `Required clean staging secret metadata is missing: ${name}`);
  const { value } = entries[0];
  const hashed = digestPattern.test(value);
  if (!checkShape) return hashed ? value : digest(value);
  if (name === trustedIpHeader) {
    assert.ok(trustedHeaders.includes(value.trim().toLowerCase()) || headerDigests.includes(value),
      'The clean staging trusted-IP header is incompatible with the authenticated Admin BFF.');
  }
  if (name === encryptionKey && !hashed) {
    assert.ok(validEncodedKey(value.trim()),'The clean staging web session key has an invalid shape.');
  }
  if (name === rateLimitKey && !hashed) {
    assert.ok(validHmac(value),'The clean staging rate-limit key has an invalid shape.');
  }
  if (name === mfaHandleKey && !hashed) {
    assert.ok(value.length >= 32 && value.length <= 1024,'The clean staging MFA handle key has an invalid shape.');
  }
  return hashed ? value : digest(value);
}

export function assertSessionPrerequisites(secrets) {
  assert.ok(Array.isArray(secrets),'Clean staging secret metadata is unavailable.');
  for (const name of [webOriginSetting,...prerequisiteNames]) observedDigest(secrets,name,false);
}

function assertNames(names) {
  assert.ok(Array.isArray(names) && names.length > 0 && names.length === new Set(names).size &&
    names.every(name => prerequisiteNames.includes(name)), 'Unreviewed or duplicate clean staging prerequisite name.');
}

export function assertPrerequisiteMutation(method,body) {
  if (method === 'DELETE') {
    assertNames(body);
    return;
  }
  assert.equal(method,'POST');
  assert.ok(Array.isArray(body));
  assertNames(body.map(entry => entry?.name));
  for (const entry of body) {
    const { name,value } = entry;
    assert.ok(Object.keys(entry).length === 2 && Object.hasOwn(entry,'value') && typeof value === 'string');
    const valid = name === trustedIpHeader ? value === header
      : name === rateLimitKey ? value.length === 86 && validHmac(value) : validEncodedKey(value);
    assert.ok(valid,'Invalid clean staging prerequisite payload.');
  }
}

export function createPrerequisiteLease({head,runId,receiptPath,listSecrets,putMissing,deleteOwned,wait = delay}) {
  assert.match(head,/^[a-f0-9]{40}$/u);
  assert.match(runId,/^[1-9][0-9]*$/u);

  async function snapshot(admission = false) {
    const secrets = await listSecrets();
    assert.ok(Array.isArray(secrets),'Clean staging secret metadata is unavailable.');
    const state = Object.fromEntries(prerequisiteNames.map(name => [name,observedDigest(secrets,name,true,admission)]));
    if (admission) state[webOriginSetting] = observedDigest(secrets,webOriginSetting,false);
    return state;
  }

  function record(receipt) {
    writePrivateJson(receiptPath,receipt);
  }

  function readReceipt() {
    const receipt = JSON.parse(readFileSync(receiptPath,'utf8'));
    assert.equal(receipt.head,head);
    assert.equal(receipt.runId,runId);
    assert.ok(['armed','leased','restored'].includes(receipt.status));
    assert.ok(Object.keys(receipt).length === 5);
    assert.ok(Object.keys(receipt.baseline).length === prerequisiteNames.length);
    const owned = Object.keys(receipt.owned);
    assertNames(owned);
    for (const name of prerequisiteNames) {
      assert.ok(Object.hasOwn(receipt.baseline,name) &&
        (receipt.baseline[name] === null || digestPattern.test(receipt.baseline[name])));
      assert.equal(receipt.baseline[name] === null,owned.includes(name));
      if (owned.includes(name)) assert.match(receipt.owned[name],digestPattern);
    }
    return receipt;
  }

  async function confirm(receipt, installed) {
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const current = await snapshot();
      assert.ok(prerequisiteNames.every(name => current[name] === receipt.baseline[name] ||
        current[name] === receipt.owned[name]),'Clean staging prerequisite changed outside this run.');
      if (prerequisiteNames.every(name =>
        current[name] === (installed && Object.hasOwn(receipt.owned,name) ? receipt.owned[name] : receipt.baseline[name]))) return;
      if (attempt < 6) await wait(2_000);
    }
    throw new Error('Clean staging prerequisite metadata did not converge.');
  }

  return {
    async enable() {
      assert.ok(!existsSync(receiptPath),'A clean staging prerequisite recovery receipt already exists.');
      const initial = await snapshot(true);
      const baseline = Object.fromEntries(prerequisiteNames.map(name => [name, initial[name]]));
      const names = prerequisiteNames.filter(name => baseline[name] === null);
      if (!names.length) return names;
      const entries = names.map(name => ({ name,value:newValue(name) }));
      assertPrerequisiteMutation('POST',entries);
      const owned = Object.fromEntries(entries.map(({name,value}) => [name,digest(value)]));
      const current = await snapshot(true);
      assert.ok(Object.keys(initial).every(name => current[name] === initial[name]),
        'Clean staging prerequisite metadata changed during admission.');
      const receipt = {head,runId,baseline,owned,status:'armed'};
      record(receipt);
      await putMissing(entries);
      await confirm(receipt,true);
      record({...receipt,status:'leased'});
      return names;
    },
    async restore({beforeWrite = async () => {},recordWrite = () => {}} = {}) {
      if (!existsSync(receiptPath)) return 'NOT_REQUIRED';
      const receipt = readReceipt();
      const matches = current => prerequisiteNames.filter(name => Object.hasOwn(receipt.owned,name) &&
        current[name] === receipt.owned[name]);
      let current = await snapshot();
      // An interrupted POST may have committed even if the client did not get a reply.
      if (receipt.status === 'armed' && matches(current).length === 0) {
        for (let attempt = 0; attempt < 5 && matches(current).length === 0; attempt += 1) {
          await wait(2_000);
          current = await snapshot();
        }
      }
      if (matches(current).length > 0) {
        await beforeWrite();
        const ownedNow = matches(await snapshot());
        if (ownedNow.length > 0) {
          assertPrerequisiteMutation('DELETE',ownedNow);
          recordWrite();
          await deleteOwned(ownedNow);
        }
      }
      await confirm(receipt,false);
      record({...receipt,status:'restored'});
      return 'RESTORED';
    },
  };
}
