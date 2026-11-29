import test from 'node:test';
import assert from 'node:assert/strict';
import {completeOrReadReceipt as finish,cleanupDecision as decide} from './decisions.mjs';
const success={security_version:42};const valid=x=>x?.security_version===42;
test('lost DB reply reads same bound receipt once, never retries the write',async()=>{
  const calls=[];const out=await finish({client:{rpc:async(...p)=>{
    calls.push(p);if(calls.length===1)throw Error('response lost');return {data:success};
  }},attemptId:'attempt',userId:'a',validate:valid});
  assert.equal(out,success);
  assert.deepEqual(calls,[['complete_staff_reset_boundary_v1',{p_id:'attempt',p_user:'a'}],['observe_staff_reset_commit_v1',{p_id:'attempt',p_user:'a'}]]);
});
test('normal completed reset is unchanged and does not read again',async()=>{
  let calls=0;
  assert.equal(await finish({client:{rpc:async()=>{calls++;return {data:success}}},attemptId:'attempt',userId:'a',validate:valid}),success);
  assert.equal(calls,1);
});
test('lost reply with no committed receipt stays unknown',async()=>{
  let calls=0;
  assert.equal(await finish({client:{rpc:async()=>{calls++;return {data:null}}},attemptId:'attempt',userId:'a',validate:valid}),null);
  assert.equal(calls,2);
});
const attempt={id:'id',storageGeneration:'generation-1',immutablePrefix:'stage/gen1/',objectKeys:['stage/gen1/a','stage/gen1/b']};
const evidence={attemptId:'id',storageGeneration:'generation-1',prefix:'stage/gen1/',sealedNoReuse:true,completeProviderReadback:true,terminalEffectCoverage:true,absentKeys:[...attempt.objectKeys]};
test('matching independent terminal and absence evidence permits only record-only review',()=>{
  assert.equal(decide({attempt,evidence}),'record-only-review');
});
test('legacy no-manifest, missing/partial evidence, reused generation and mismatched paths never authorize automatic replay',()=>{
  for(const patch of [{terminalEffectCoverage:false},{sealedNoReuse:false},{completeProviderReadback:false},{absentKeys:['stage/gen1/a']},{storageGeneration:'generation-2'},{attemptId:'other'}])
    assert.equal(decide({attempt,evidence:{...evidence,...patch}}),'manual-review');
  assert.equal(decide({attempt:{...attempt,objectKeys:[]},evidence}),'manual-review');
  assert.equal(decide({attempt:{...attempt,objectKeys:['another/path']},evidence}),'manual-review');
});
