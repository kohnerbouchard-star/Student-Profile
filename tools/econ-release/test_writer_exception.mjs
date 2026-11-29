import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {execFileSync,spawnSync} from 'node:child_process';
import { batchDigest, loadBatch, sha256 } from '../../scripts/operations/staging-suffix-qualification/compiler.mjs';
import { renderGuardedBatch, requireAuthorizedOperation, stagedPredicates } from './writer_exception.mjs';
const root = fileURLToPath(new URL('../../',import.meta.url));
const rows = await loadBatch(root);
const pins = JSON.parse(await readFile(new URL('./writer_held_batch.json',import.meta.url),'utf8'));
const historicalDigest = 'abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312';
// Synthetic epoch identifiers only drive the pure SQL renderer. No connection,
// approval, source of credentials, real writer epoch or receipt exists here.
const epoch = '11111111-1111-1111-1111-111111111111';
const template = {baselineSha256:historicalDigest,campaignEpoch:epoch,writerEpoch:epoch,admissionEpoch:epoch};

test('f04 source compiler retains the exact ordered fifteen and staged predicate hashes',()=>{
  assert.equal(rows.length,15);
  assert.deepEqual(rows.map(({version,name,rawSha256,sourceSha256})=>({version,name,rawSha256,sourceSha256})),pins);
  assert.match(batchDigest,/^[a-f0-9]{64}$/);
  const post=stagedPredicates(rows);
  assert.deepEqual(Object.keys(post),rows.map(r=>r.version));
  for (const r of rows) {
    assert.equal(sha256(post[r.version].sql),post[r.version].sha256);
    assert.equal(sha256(r.source),r.sourceSha256);
  }
});

test('whole batch, drain, hold, guarded ledger and original recovery sealing in one transaction',()=>{
  const query=renderGuardedBatch(rows,template);
  const first=query.indexOf(rows[0].body);
  const last=query.lastIndexOf(rows.at(-1).body);
  assert(first>0 && last>first);
  for (const before of ['lock table supabase_migrations.schema_migrations','<> 468',
    'staging_writer_admission.require_drained','staging_writer_hold.require_apply_hold','staging_campaign.attest_drain']) {
    assert(query.indexOf(before)>=0 && query.indexOf(before)<first,before);
  }
  for (const after of ['<> 483','staging_writer_hold.seal_recovery','staging_campaign.seal_v2(']) {
    assert(query.lastIndexOf(after)>last,after);
  }
  assert(query.endsWith('commit;\n'));
  assert.throws(()=>renderGuardedBatch(rows.slice(1),template));
});

test('absent, partial and recovery-only decisions cannot authorize the batch',()=>{
  for (const decision of [{},{applyAuthorized:false,fenceVerified:false},
    {status:'EVIDENCE_VERIFIED_APPLY_HELD',applyAuthorized:false,fenceVerified:false},
    {applyAuthorized:true,fenceVerified:false}]) {
    assert.throws(()=>requireAuthorizedOperation(decision,'f'.repeat(40)),/AUTHORITY_NOT_ISSUED/);
  }
});

test('the actual exception entry refuses its unqualified source before any provider transport',()=>{
  const source=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  const run=spawnSync(process.execPath,['tools/econ-release/writer_exception.mjs','check',source],
    {cwd:root,env:{PATH:process.env.PATH,LANG:'C'},encoding:'utf8'});
  assert.equal(run.status,1);
  assert.equal(run.stdout,'');
  assert.equal(run.stderr.trim(),'STAGING_SUFFIX_QUALIFICATION_NOT_RUN');
});
