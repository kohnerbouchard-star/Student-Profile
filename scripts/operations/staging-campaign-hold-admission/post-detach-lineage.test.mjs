import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {bootstrapPaths, campaignWriteComment, detachHead, drainBootstrapPaths, hostedInstallHead, hostedInstallRun, operationPath, parent, validateAppend, validateDetachRun, validateOperation} from './authority.mjs';
import {renderOperationSql} from './packet.mjs';

const old = JSON.parse(readFileSync(new URL('./operation.json', import.meta.url),'utf8'));
const {installHead: _i, installRunId: _r, heldEpochSha256: _e, ...fields} = old;
const install = {...fields,type:'install'};
const bootstrap='a'.repeat(40), installed='b'.repeat(40), inverse='c'.repeat(40);
const abort={...old,type:'abort',installHead:installed,installRunId:'123',heldEpochSha256:'ab'.repeat(32)};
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
  const run={id:46227273231,head_sha:detachHead,head_branch:'chore/staging-suffix-permission-preflight-20261126',
    repository:{id:1264495890},actor:{id:287640607},event:'push',run_attempt:1,
    path:'.github/workflows/staging-business-attachment.yml',status:'completed',conclusion:'success'};
  const job={id:141235122562,run_id:run.id,head_sha:detachHead,name:'operate',status:'completed',conclusion:'success',
    steps:['Verify native staging owner approval and exact evidence','Apply one open Business attachment phase']
      .map(name=>({name,conclusion:'success'}))};
  validateDetachRun(run,job);
  assert.throws(()=>validateDetachRun({...run,run_attempt:2},job));
  assert.throws(()=>validateDetachRun({...run,head_sha:installed},job));
  assert.throws(()=>validateDetachRun(run,{...job,steps:job.steps.slice(0,1)}));
  assert.throws(()=>validateDetachRun(run,{...job,conclusion:'failure'}));
});

test('review binds every one of the three exact staging branches and retains the native owner policy',()=>{
 const branch={name:'chore/staging-suffix-permission-preflight-20261126',commit:{sha:installed},protected:true};
 const environment={id:18428073637,name:'staging',deployment_branch_policy:{protected_branches:false,custom_branch_policies:true},
  protection_rules:[{type:'required_reviewers',prevent_self_review:false,reviewers:[{type:'User',reviewer:{id:287640607}}]}]};
 const branchPolicies={total_count:3,branch_policies:[branch.name,'main','release/candidate'].map((name,i)=>({name,id:i+1,type:'branch'}))};
 const args={op:install,operationSha256:'f'.repeat(64),head:installed,workflowSha256:'e'.repeat(64),runId:'123',
  environment,branch,rules:[],branchPolicies};
 const comment=campaignWriteComment(args);
 assert.match(comment,/^econovaria-staging-campaign-write-owner-reviewed-v2 123 /);
 const drift=structuredClone(branchPolicies); drift.branch_policies[2].name='release/*';
 assert.throws(()=>campaignWriteComment({...args,branchPolicies:drift}));
 assert.throws(()=>campaignWriteComment({...args,environment:{...environment,protection_rules:[]}}));
 assert.throws(()=>campaignWriteComment({...args,branch:{...branch,protected:false}}));
 const changedIds=structuredClone(branchPolicies);changedIds.branch_policies[2].id=99;
 assert.notEqual(campaignWriteComment({...args,branchPolicies:changedIds}),comment);
});

test('drain binds the verified install and only records the witness; inverse remains admissible',()=>{
 const startsAt='2026-11-29T11:35:00.000Z',endsAt='2026-11-29T12:05:00.000Z';
 const held={...abort,installHead:hostedInstallHead,installRunId:hostedInstallRun};
 const drain={...held,type:'drain',maintenance:{...held.maintenance,startsAt,endsAt}};
 validateOperation(drain,Date.parse(startsAt));
 assert.throws(()=>validateOperation({...drain,installRunId:'123'},Date.parse(startsAt)));
 const ext='d'.repeat(40),attested='e'.repeat(40);
 const paths={[parent+bootstrap]:bootstrapPaths,[bootstrap+hostedInstallHead]:[operationPath],
   [hostedInstallHead+ext]:drainBootstrapPaths,[ext+attested]:[operationPath],[attested+inverse]:[operationPath]};
 const parents={[bootstrap]:parent,[hostedInstallHead]:bootstrap,[ext]:hostedInstallHead,[attested]:ext,[inverse]:attested};
 const git=(action,...args)=>action==='diff'?(paths[args[1]+args[2]]??[]).join('\n'):
   args.length===1?JSON.stringify(args[0].startsWith(attested)?drain:install):parents[args[2]];
 validateAppend(drain,{before:ext},git,attested);
 validateAppend(held,{before:attested},git,inverse);
 assert.throws(()=>validateAppend({...held,heldEpochSha256:'cd'.repeat(32)},{before:attested},git,inverse));
 const {sql,success}=renderOperationSql(drain);
 assert.equal(success,'CAMPAIGN_DRAIN_RECORDED');
 assert.match(sql,/for update/);
 assert.match(sql,/attest_drain\(\(select epoch/);
 assert.match(sql,/drained_at is not null/);
 assert.equal(sql.match(/^commit;$/gm).length,1);
 assert.doesNotMatch(sql,/\b(?:drop|notify|seal_v2|reopen|insert into)\b/i);
});
