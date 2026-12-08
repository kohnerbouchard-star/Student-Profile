import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

export function createAdminGenerationFence({functionId, readFunction, wait = delay}) {
  async function read() {
    const record = await readFunction();
    assert.equal(record?.slug, 'admin-api', 'Unexpected staged Edge function.');
    assert.equal(record.id, functionId, 'Unexpected staged Admin function ID.');
    assert.equal(record.status, 'ACTIVE', 'Reviewed staged Admin function is inactive.');
    assert.equal(record.verify_jwt, true, 'Staged Admin JWT verification changed.');
    assert.match(record.ezbr_sha256, /^[a-f0-9]{64}$/u, 'Invalid staged Admin bundle digest.');
    return {version:record.version, bundleSha256:record.ezbr_sha256};
  }
  return {
    async exact(expected) {
      const observed = await read();
      assert.deepEqual(observed, expected, 'Staged Admin generation or digest differs from the reviewed state.');
      return observed;
    },
    async transition(previous, nextVersion, sameBundle) {
      assert.equal(nextVersion, previous.version + 1, 'Staged Admin transition must advance by exactly one generation.');
      for (let attempt = 0; attempt < 7; attempt += 1) {
        const observed = await read();
        if (observed.version === nextVersion) {
          assert.equal(observed.bundleSha256 === previous.bundleSha256, sameBundle,
            sameBundle ? 'An origin change unexpectedly changed the Admin bundle.' : 'Deploying the candidate did not change the Admin bundle.');
          return observed;
        }
        assert.deepEqual(observed, previous, 'Unexpected staged Admin state during propagation.');
        if (attempt < 6) await wait(2_000);
      }
      throw new Error('Reviewed staged Admin generation did not propagate.');
    },
  };
}
