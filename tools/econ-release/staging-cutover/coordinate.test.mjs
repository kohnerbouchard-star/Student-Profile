import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { coordinateStaging } from './coordinate.mjs';
const manifest=JSON.parse(readFileSync(new URL('./held-batch.json',import.meta.url)));
const binding={project:'eecvbssdvarfcykcfrny',source:manifest.source,batch:manifest.digest,
  baseline:'abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312',operationId:'a'.repeat(64)};
const holdId='b'.repeat(64);
const state={...binding,holdId,predecessorDigest:binding.baseline,cleanupDisarmed:true};
const versions=manifest.files.map(x=>x.version);
function fixture(outcome='committed'){
 const calls=[];
 const success={
  preflight:{...state,nativeApprovalVerified:true, abortRestoreReady:true, committedReopenReady:true,
    ledgerCount:468,activePlayerSessions:0,windowOpen:true},
  claimOnce:true,
  pause:{...state,holdVerified:true},
  inspectDrain:{...state,staffIngressClosed:true,staffRequestsSettled:true,cleanupIngressClosed:true,cleanupRequestsSettled:true,
    campaignAndDatabaseDrained:true,windowOpen:true},
  inspectPreApplyAbort:{...state,noApplyIssued:true,ownedPauseConfirmed:true,safeAbortRestore:true,ledgerCount:468},
  applyOnce:true,
  inspectTransaction:{...state,terminal:true,inspectedIndependently:true,result:outcome,
    ledgerCount:outcome==='committed'?483:468,appliedVersions:outcome==='committed'?[...versions]:[],
    allPostconditions:true,recoverySealed:true},
  reopenOnce:{...state,reopened:true},
 };
 const errors=new Set();
 const io=Object.fromEntries(Object.keys(success).map(k=>[k,async (...args)=>{
  calls.push(k);if(errors.has(k))throw Error(k);
  if(k==='reopenOnce')return {...success[k],outcome:args[2]};
  return success[k];
 }]));
 return {calls,success,errors,run:(b=binding)=>coordinateStaging(b,io)};
}
test('rejects wrong target or batch without invoking adapters',async()=>{
 for(const b of [{...binding,project:'cgiukdjwicykrmtkhudh'},{...binding,batch:'c'.repeat(64)}]){
  const f=fixture();assert.equal((await f.run(b)).reason,'scope');assert.deepEqual(f.calls,[]);
 }
});
test('refuses before pause without approval, time, or a restore path',async()=>{
 for(const key of ['nativeApprovalVerified','windowOpen','abortRestoreReady','committedReopenReady']){
  const f=fixture();f.success.preflight[key]=false;assert.equal((await f.run()).reason,'preflight');
  assert.deepEqual(f.calls,['preflight']);
 }
});
test('durable duplicate attempt refuses before pausing',async()=>{
 const f=fixture();f.success.claimOnce=false;assert.equal((await f.run()).reason,'already-attempted');
 assert.deepEqual(f.calls,['preflight','claimOnce']);
});
test('unknown pause never applies or attempts rollback on guessed ownership',async()=>{
 const f=fixture();f.errors.add('pause');assert.equal((await f.run()).reason,'pause-outcome-unknown');
 assert.deepEqual(f.calls,['preflight','claimOnce','pause']);
});
test('unsettled old work cannot start SQL; verified pre-apply inverse restores original state',async()=>{
 for(const k of ['staffRequestsSettled','cleanupRequestsSettled']){
  const f=fixture();f.success.inspectDrain[k]=false;
  assert.equal((await f.run()).result,'aborted-and-reopened');
  assert.deepEqual(f.calls.slice(-3),['inspectDrain','inspectPreApplyAbort','reopenOnce']);
  assert.ok(!f.calls.includes('applyOnce'));
 }
});
test('unknown pre-apply inverse never updates either surface',async()=>{
 const f=fixture();f.success.inspectDrain.staffRequestsSettled=false;f.success.inspectPreApplyAbort.ownedPauseConfirmed=false;
 assert.equal((await f.run()).result,'held');assert.ok(!f.calls.includes('applyOnce')&&!f.calls.includes('reopenOnce'));
});
test('exact observed commit reopens once',async()=>{
 const f=fixture();assert.equal((await f.run()).result,'committed-and-reopened');
 assert.deepEqual(f.calls.slice(-3),['applyOnce','inspectTransaction','reopenOnce']);
});
test('lost apply response resolves through the independent ledger observer, never a retry',async()=>{
 const f=fixture();f.errors.add('applyOnce');assert.equal((await f.run()).result,'committed-and-reopened');
 assert.equal(f.calls.filter(x=>x==='applyOnce').length,1);
});
test('terminal abort reopens; old ledger alone never does',async()=>{
 const yes=fixture('aborted');assert.equal((await yes.run()).result,'aborted-and-reopened');
 const no=fixture('aborted');no.success.inspectTransaction.terminal=false;
 assert.equal((await no.run()).reason,'transaction-outcome-unverified');assert.ok(!no.calls.includes('reopenOnce'));
});
test('missing migration, stuck inspector, or not sealed never reopens writes',async()=>{
 for(const setup of [f=>f.success.inspectTransaction.appliedVersions.pop(),
   f=>f.errors.add('inspectTransaction'),f=>f.success.inspectTransaction.recoverySealed=false]){
  const f=fixture();setup(f);assert.equal((await f.run()).result,'held');assert.ok(!f.calls.includes('reopenOnce'));
 }
});
test('refuses to declare success when reopening did not verify disarmed cleanup',async()=>{
 const f=fixture();f.success.reopenOnce.cleanupDisarmed=false;
 assert.equal((await f.run()).reason,'reopen-unverified');
 assert.equal(f.calls.filter(x=>x==='reopenOnce').length,1);
});
