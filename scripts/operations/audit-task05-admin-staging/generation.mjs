import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync,readFileSync,renameSync,rmSync,writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const restoreNames = ['origin','trustedIpHeader','prerequisites'];
const functionKeys = ['admin','mfa','web'];
const sha256 = /^[a-f0-9]{64}$/u;

export function writePrivateJson(path,value) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary,`${JSON.stringify(value)}\n`,{mode:0o600,flag:'wx'});
    renameSync(temporary,path);
  } finally { rmSync(temporary,{force:true}); }
}

function validStates(states) {
  return states && Object.keys(states).sort().join(',') === functionKeys.join(',') &&
    functionKeys.every(name => {
      const state = states[name];
      return state && Number.isSafeInteger(state.version) && state.version > 0 && sha256.test(state.bundleSha256);
    });
}

export function createRestorationJournal({head,runId,path}) {
  assert.match(head,/^[a-f0-9]{40}$/u);
  assert.match(runId,/^[1-9][0-9]*$/u);
  function read() {
    if (!existsSync(path)) return {head,runId,settings:{}};
    const value = JSON.parse(readFileSync(path,'utf8'));
    assert.equal(value.head,head);
    assert.equal(value.runId,runId);
    for (const [name,record] of Object.entries(value.settings)) {
      assert.ok(restoreNames.includes(name));
      assert.ok(record.status === 'UNVERIFIED' && record.before === null ||
        record.status === 'PENDING' && validStates(record.before) ||
        record.status === 'ATTESTED' && validStates(record.before) && validStates(record.after));
    }
    return value;
  }
  return {
    get(name) { return read().settings[name]; },
    set(name,record) {
      assert.ok(restoreNames.includes(name));
      const value = read();
      value.settings[name] = record;
      writePrivateJson(path,value);
    },
  };
}

export function createEdgeGenerationFence({slug,jwtVerification,functionId,readFunction,checkSourceConfig = false,wait = delay}) {
  assert.ok(['admin-api','web-session-api','staff-mfa-api'].includes(slug));
  async function read() {
    const record = await readFunction();
    assert.equal(record?.slug, slug, 'Unexpected staged Edge function.');
    assert.equal(record.id, functionId, 'Unexpected staged Edge function ID.');
    assert.equal(record.status, 'ACTIVE', 'Reviewed staged Edge function is inactive.');
    assert.equal(record.verify_jwt, jwtVerification, 'Staged Edge JWT verification changed.');
    assert.ok(Number.isSafeInteger(record.version) && record.version > 0,'Invalid staged Edge generation.');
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
    snapshot: read,
    async exact(expected) {
      const observed = await read();
      assert.deepEqual(observed, expected, 'Staged Edge generation or digest differs from the reviewed state.');
      return observed;
    },
    async transition(previous, nextVersion, sameBundle) {
      assert.equal(nextVersion, previous.version + 1, 'Staged Edge transition must advance by exactly one generation.');
      for (let attempt = 0; attempt < 7; attempt += 1) {
        const observed = await read();
        if (observed.version === nextVersion) {
          assert.equal(observed.bundleSha256 === previous.bundleSha256, sameBundle,
            sameBundle ? 'A staging settings rollout unexpectedly changed the bundle.' : 'Deploying the candidate did not change the bundle.');
          return observed;
        }
        assert.deepEqual(observed, previous, 'Unexpected staged Edge state during propagation.');
        if (attempt < 6) await wait(2_000);
      }
      throw new Error('Reviewed staged Edge generation did not propagate.');
    },
  };
}

export function createAdminGenerationFence(options) {
  return createEdgeGenerationFence({...options,slug:'admin-api',jwtVerification:true});
}
