import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

export function createEdgeGenerationFence({slug,jwtVerification,functionId,readFunction,checkSourceConfig = false,wait = delay}) {
  assert.ok(['admin-api','web-session-api'].includes(slug));
  async function read() {
    const record = await readFunction();
    assert.equal(record?.slug, slug, 'Unexpected staged Edge function.');
    assert.equal(record.id, functionId, 'Unexpected staged Edge function ID.');
    assert.equal(record.status, 'ACTIVE', 'Reviewed staged Edge function is inactive.');
    assert.equal(record.verify_jwt, jwtVerification, 'Staged Edge JWT verification changed.');
    assert.match(record.ezbr_sha256, /^[a-f0-9]{64}$/u, 'Invalid staged Edge bundle digest.');
    if (checkSourceConfig) {
      assert.equal(record.import_map,true,'Staged Edge import map is missing.');
      const matchesPath = (value,file) => typeof value === 'string' && ['','backend/'].some(prefix =>
        value.endsWith(`/source/${prefix}supabase/functions/${slug}/${file}`));
      assert.ok(matchesPath(record.entrypoint_path,'index.ts') && matchesPath(record.import_map_path,'deno.json'),
        'Staged Edge provider source paths changed.');
    }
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

export function createAdminGenerationFence(options) {
  return createEdgeGenerationFence({...options,slug:'admin-api',jwtVerification:true});
}
