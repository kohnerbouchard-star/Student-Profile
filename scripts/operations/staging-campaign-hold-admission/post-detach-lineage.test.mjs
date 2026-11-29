import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {bootstrapPaths, operationPath, parent, validateAppend, validateDetachRun, validateOperation} from './authority.mjs';
import {renderOperationSql} from './packet.mjs';

const old = JSON.parse(readFileSync(new URL('./operation.json', import.meta.url),'utf8'));
const {installHead: _i, installRunId: _r, heldEpochSha256: _e, ...fields} = old;
const install = {...fields,type:'install'};
const bootstrap='a'.repeat(40), installed='b'.repeat(40), inverse='c'.repeat(40);
const abort={...old,installHead:installed};
function fixture({override={},change={}}={}) {
  const parents={[bootstrap]:parent,[installed]:bootstrap,[inverse]:installed,...override};
  const paths={[parent+bootstrap]:bootstrapPaths,[bootstrap+installed]:[operationPath],[installed+inverse]:[operationPath],...change};
  return (action,...args) => {
    if(action==='diff') return (paths[args[1]+args[2]]??[]).join('\n');
    if(args.length===1 && args[0]===installed+':'+operationPath) return JSON.stringify(install);
    assert.deepEqual(args.slice(0,2),['-s','--format=%P']);
    return parents[args[2]];
  };
}
test('exact detach then inert bootstrap then single-file install and immediate inverse',()=>{
  validateAppend(install,{before:bootstrap},fixture(),installed);
  validateAppend(abort,{before:installed},fixture(),inverse);
});
test('unexpected parent, extra bootstrap edits, extra install edits and extra inverse edits fail closed',()=>{
  assert.throws(()=>validateAppend(install,{before:bootstrap},fixture({override:{[bootstrap]:'d'.repeat(40)}}),installed));
  assert.throws(()=>validateAppend(install,{before:bootstrap},fixture({change:{[parent+bootstrap]:[...bootstrapPaths,'extra']}}),installed));
  assert.throws(()=>validateAppend(install,{before:bootstrap},fixture({change:{[bootstrap+installed]:[operationPath,'extra']}}),installed));
  assert.throws(()=>validateAppend(abort,{before:installed},fixture({change:{[installed+inverse]:[operationPath,'extra']}}),inverse));
  assert.throws(()=>validateAppend(install,{before:parent},fixture(),installed));
});
test('old operation remains expired; render is fixed staging-only and still uses original restore packet',()=>{
  assert.throws(()=>validateOperation(install, Date.parse('2026-11-29T05:00:00Z')));
  validateOperation(install,Date.now(),true);
  assert.match(renderOperationSql(install).sql,/begin;[\s\S]*commit;/);
  assert.match(renderOperationSql(abort).sql,/begin;[\s\S]*commit;/);
  assert.throws(()=>renderOperationSql({...abort,projectRef:'cgiukdjwicykrmtkhudh'}));
});

test('the detach proof requires exact owner approval and committed job success',()=>{
  const run={id:46227273231,head_sha:parent,head_branch:'chore/staging-suffix-permission-preflight-20261126',
    repository:{id:1264495890},actor:{id:287640607},event:'push',run_attempt:1,
    path:'.github/workflows/staging-business-attachment.yml',status:'completed',conclusion:'success'};
  const job={id:141235122562,run_id:run.id,head_sha:parent,name:'operate',status:'completed',conclusion:'success',
    steps:['Verify native staging owner approval and exact evidence','Apply one open Business attachment phase']
      .map(name=>({name,conclusion:'success'}))};
  validateDetachRun(run,job);
  assert.throws(()=>validateDetachRun({...run,run_attempt:2},job));
  assert.throws(()=>validateDetachRun({...run,head_sha:installed},job));
  assert.throws(()=>validateDetachRun(run,{...job,steps:job.steps.slice(0,1)}));
  assert.throws(()=>validateDetachRun(run,{...job,conclusion:'failure'}));
});
