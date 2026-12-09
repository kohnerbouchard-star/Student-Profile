import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync,readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { writePrivateJson } from './generation.mjs';

export const trustedIpHeaderSetting = 'ECONOVARIA_TRUSTED_CLIENT_IP_HEADER';
const digest = value => createHash('sha256').update(value).digest('hex');
const digestPattern = /^[a-f0-9]{64}$/u;
const temporary = 'x-real-ip';
const variants = value => [value,`${value}\n`,`${value}\r\n`];
const alreadySigned = variants(temporary);
const restoreValues = variants('cf-connecting-ip');

export function assertTrustedIpHeaderMutation(method, body) {
  assert.equal(method,'POST');
  const [entry] = Array.isArray(body) ? body : [];
  assert.ok(body?.length === 1 && entry?.name === trustedIpHeaderSetting &&
    Object.keys(entry).length === 2 && Object.hasOwn(entry,'name') && Object.hasOwn(entry,'value') &&
    (entry.value === temporary || restoreValues.includes(entry.value)),
  'Unreviewed clean staging trusted-IP header write.');
}

export function createTrustedIpHeaderLease({
  head,runId,receiptPath,listSecrets,setHeaderValue,wait = delay,
}) {
  assert.match(head,/^[a-f0-9]{40}$/u);
  assert.match(runId,/^[1-9][0-9]*$/u);
  const temporaryDigest = digest(temporary);

  async function currentDigest() {
    const rows = await listSecrets();
    assert.ok(Array.isArray(rows),'Clean staging trusted-IP settings metadata is unavailable.');
    const matches = rows.filter(row => row?.name === trustedIpHeaderSetting);
    assert.ok(matches.length === 1 && typeof matches[0].value === 'string' &&
      matches[0].value.length > 0,'Expected exactly one clean staging trusted-IP header.');
    const value = matches[0].value;
    return digestPattern.test(value) ? value : digest(value);
  }

  const receiptFor = (original,status) => ({
    head,runId,setting:trustedIpHeaderSetting,original,originalDigest:digest(original),
    temporaryDigest,status,
  });

  function record(receipt) {
    writePrivateJson(receiptPath,receipt);
  }

  function readReceipt() {
    const receipt = JSON.parse(readFileSync(receiptPath,'utf8'));
    assert.ok(restoreValues.includes(receipt?.original) &&
      ['armed','leased','restored'].includes(receipt.status),'Invalid trusted-IP header recovery receipt.');
    assert.deepEqual(receipt,receiptFor(receipt.original,receipt.status),'Invalid trusted-IP header recovery scope.');
    return receipt;
  }

  async function scopedDigest(receipt) {
    const observed = await currentDigest();
    assert.ok(observed === receipt.originalDigest || observed === receipt.temporaryDigest,
      'Clean staging trusted-IP header changed outside this run.');
    return observed;
  }

  async function confirm(receipt, expected) {
    for (let attempt = 0; attempt < 7; attempt += 1) {
      if (await scopedDigest(receipt) === expected) return;
      if (attempt < 6) await wait(2_000);
    }
    throw new Error('Clean staging trusted-IP header metadata did not converge.');
  }

  function requireGenerationHooks(beforeWrite,recordWrite) {
    assert.ok(typeof beforeWrite === 'function' && typeof recordWrite === 'function',
      'Trusted-IP header writes require separate generation accounting.');
  }

  return {
    async enable({beforeWrite,recordWrite} = {}) {
      assert.ok(!existsSync(receiptPath),'A clean staging trusted-IP recovery receipt already exists.');
      const initial = await currentDigest();
      if (alreadySigned.some(value => digest(value) === initial)) return 'NOT_REQUIRED';
      const original = restoreValues.find(value => digest(value) === initial);
      assert.ok(original,'Clean staging trusted-IP header has an unreviewed baseline.');
      requireGenerationHooks(beforeWrite,recordWrite);
      await beforeWrite();
      assert.ok(await currentDigest() === initial,
        'Clean staging trusted-IP header changed during admission.');
      const receipt = receiptFor(original,'armed');
      record(receipt);
      await recordWrite();
      await setHeaderValue(temporary);
      await confirm(receipt,temporaryDigest);
      record(receiptFor(original,'leased'));
      return 'LEASED';
    },
    async restore({beforeWrite,recordWrite} = {}) {
      if (!existsSync(receiptPath)) return 'NOT_REQUIRED';
      const receipt = readReceipt();
      let current = await scopedDigest(receipt);
      if (receipt.status === 'restored') {
        assert.ok(current === receipt.originalDigest,
          'Clean staging trusted-IP header changed after verified restoration.');
        return 'RESTORED';
      }
      // A lost write response can precede the provider's metadata update.
      if (receipt.status === 'armed') {
        for (let attempt = 0; attempt < 5 && current === receipt.originalDigest; attempt += 1) {
          await wait(2_000);
          current = await scopedDigest(receipt);
        }
      }
      if (current === temporaryDigest) {
        requireGenerationHooks(beforeWrite,recordWrite);
        await beforeWrite();
        if (await scopedDigest(receipt) === temporaryDigest) {
          await recordWrite();
          await setHeaderValue(receipt.original);
        }
      }
      await confirm(receipt,receipt.originalDigest);
      record(receiptFor(receipt.original,'restored'));
      return 'RESTORED';
    },
  };
}
