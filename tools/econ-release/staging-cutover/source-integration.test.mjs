import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { verifyCutoverSources } from './source-integration.mjs';

const repo=process.env.STAGING_CUTOVER_SOURCE_REPO;
const memo=new Map();
function read(commit,path) {
  const key=commit+':'+path;
  if(!memo.has(key)) memo.set(key,execFileSync('git',['-C',repo,'show',key],{stdio:['ignore','pipe','pipe'],timeout:10000}));
  return memo.get(key);
}
function mutate(suffix, fn) { return (commit,path)=> {
  const bytes=read(commit,path);
  return path.endsWith(suffix)?Buffer.from(fn(bytes.toString('utf8'))):bytes;
}; }
test('exact compositions are verified without ever authorizing an apply',{skip:!repo},()=>{
 const plan=verifyCutoverSources(read);
 assert.equal(plan.migrationCount,15);
 assert.equal(plan.sourceIntegration,'PASS');
 assert.equal(plan.liveWriterAuthority,'NOT_ISSUED');
 assert.equal(plan.allowedToApply,false);
});
test('Campaign installer and pre-suffix inverse bytes cannot drift',{skip:!repo},()=>{
 for(const file of ['/install.sql','/abort-before-suffix.sql'])
  assert.throws(()=>verifyCutoverSources(mutate(file,s=>s+'\n')));
});
test('any migration byte drift fails the entire plan',{skip:!repo},()=>{
 assert.throws(()=>verifyCutoverSources(mutate('20261004145731_add_loan_liability_contract_v1.sql',s=>s+'\n')));
});
test('admission, transaction seals, and true-vs-false authority cannot drift',{skip:!repo},()=>{
 for(const marker of ['staging_writer_admission.require_drained','staging_writer_hold.seal_recovery','const operation = requireAuthorizedOperation'])
  assert.throws(()=>verifyCutoverSources(mutate('/manual.mjs',s=>s.replace(marker,'changed'))),/GUARD_SEQUENCE_CHANGED/);
 assert.throws(()=>verifyCutoverSources(mutate('/protected-transport.mjs',s=>s.replace('fenceVerified: false, applyAuthorized: false','fenceVerified: true, applyAuthorized: true'))));
});
