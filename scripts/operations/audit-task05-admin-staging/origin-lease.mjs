import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync,readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { writePrivateJson } from './generation.mjs';

export const webOriginSetting = 'ECONOVARIA_WEB_ALLOWED_ORIGINS';
const digest = value => createHash('sha256').update(value).digest('hex');

export function createOriginLease({previousOrigin, previewOrigin, head, runId, receiptPath, listSecrets, setOriginValue,
  checkOptions, wait = delay}) {
  for (const origin of [previousOrigin, previewOrigin]) {
    assert.equal(new URL(origin).origin, origin);
    assert.match(origin, /^https:\/\/econovaria-staging-clean-[a-z0-9]+-econovaria\.vercel\.app$/u);
  }
  assert.notEqual(previousOrigin, previewOrigin);
  assert.match(head, /^[a-f0-9]{40}$/u);
  assert.match(runId, /^[1-9][0-9]*$/u);
  // The provider normally returns a SHA-256 digest. Only the literal baseline
  // and the documented single terminal LF/CRLF variants are reconstructible.
  const baselines = [previousOrigin, `${previousOrigin}\n`, `${previousOrigin}\r\n`];
  const temporaryValue = original => `${original},${previewOrigin}`;
  const receiptFor = (original, status) => ({head, runId, setting: webOriginSetting, original,
    temporary: temporaryValue(original), status});

  async function currentDigest() {
    const listing = await listSecrets();
    assert.ok(Array.isArray(listing), 'Origin list unavailable.');
    const matches = listing.filter(entry => entry?.name === webOriginSetting);
    assert.equal(matches.length, 1, 'Expected exactly one clean staging web origin setting.');
    assert.equal(typeof matches[0].value, 'string', 'Origin setting evidence is unavailable.');
    const value = matches[0].value;
    return /^[a-f0-9]{64}$/u.test(value) ? value : digest(value);
  }

  function record(receipt) {
    writePrivateJson(receiptPath,receipt);
  }

  async function confirm(value, wantsPreview) {
    for (let attempt = 0; attempt < 9; attempt += 1) {
      if (await currentDigest() === digest(value)) {
        const [previousAllowed, previewAllowed] = await Promise.all([checkOptions(previousOrigin), checkOptions(previewOrigin)]);
        if (previousAllowed && previewAllowed === wantsPreview) return;
      }
      if (attempt < 8) await wait(4_000);
    }
    throw new Error('Clean staging origin digest or Edge CORS did not converge.');
  }

  return {
    async enable() {
      assert.ok(!existsSync(receiptPath), 'A clean staging origin recovery receipt already exists.');
      const current = await currentDigest();
      const original = baselines.find(value => digest(value) === current);
      assert.ok(original, 'Clean staging web origin digest differs from the approved baseline.');
      const [previousAllowed, previewAllowed] = await Promise.all([checkOptions(previousOrigin), checkOptions(previewOrigin)]);
      assert.equal(previousAllowed, true, 'Existing staging Preview was not accepted by Edge.');
      assert.equal(previewAllowed, false, 'Candidate staging Preview baseline did not reject Edge CORS.');
      assert.equal(await currentDigest(), current, 'Clean staging web origin changed during admission.');
      const receipt = receiptFor(original, 'armed');
      record(receipt);
      await setOriginValue(receipt.temporary);
      await confirm(receipt.temporary, true);
    },
    async restore({beforeWrite = async () => {},recordWrite = () => {}} = {}) {
      if (!existsSync(receiptPath)) return 'NOT_REQUIRED';
      const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
      assert.ok(baselines.includes(receipt.original), 'Invalid origin recovery baseline.');
      assert.ok(['armed','restored'].includes(receipt.status), 'Invalid origin recovery status.');
      assert.deepEqual(receipt,receiptFor(receipt.original,receipt.status),'Invalid origin recovery scope.');
      let current = await currentDigest();
      if (current !== digest(receipt.original)) {
        assert.equal(receipt.status,'armed','Origin changed after verified restoration.');
        assert.equal(current,digest(receipt.temporary),'Clean staging origin changed outside this run.');
        await beforeWrite();
        current = await currentDigest();
        if (current !== digest(receipt.original)) {
          assert.equal(current,digest(receipt.temporary),'Clean staging origin changed outside this run.');
          recordWrite();
          await setOriginValue(receipt.original);
        }
      }
      await confirm(receipt.original, false);
      record(receiptFor(receipt.original,'restored'));
      return 'RESTORED';
    },
  };
}
