import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {loadBatch} from '../../../scripts/operations/staging-suffix-qualification/compiler.mjs';
import {renderStagingJournalPlan} from '../writer_exception.mjs';
import {stagingCutoverApprovalComment,verifyNativeStagingReview,observeNativeStagingReview} from './native-approval.mjs';
const now=Date.now();
const intent={project:'eecvbssdvarfcykcfrny',batch:'2cc38d29b36772f41416c9be02dea1b010846b89ad1305d47ffdb0696c6fb602',
 head:'a'.repeat(40),workflowDigest:'b'.repeat(64),requestDigest:'c'.repeat(64),runId:123,jobId:456,
 startsAt:new Date(now-60000).toISOString(),endsAt:new Date(now+60000).toISOString()};
const repository={id:1264495890,full_name:'kohnerbouchard-star/Student-Profile'};
const facts={
 run:{id:123,repository,head_repository:repository,head_sha:intent.head,head_branch:'release/candidate',
 path:'.github/workflows/econovaria-staging-cutover.yml',run_attempt:1,event:'push',status:'in_progress'},
 job:{id:456,run_id:123,head_sha:intent.head,name:'staging-cutover',status:'in_progress'},
 tip:{name:'release/candidate',protected:true,commit:{sha:intent.head}},
 environment:{id:18428073637,name:'staging',protection_rules:[
  {type:'required_reviewers',reviewers:[{type:'User',reviewer:{id:287640607}}]}]},
 reviews:[{state:'approved',user:{id:287640607,type:'User'},environments:[{id:18428073637,name:'staging'}],
  comment:stagingCutoverApprovalComment(intent,now)}],
};
test('exact native owner review yields a receipt, never database authority',()=>{
 const receipt=verifyNativeStagingReview(intent,facts,now);
 assert.equal(receipt.nativeApprovalVerified,true);
 assert.equal(receipt.applyAuthorized,false);
});
test('rejects wrong reviewer, wrong job, past window, stale branch, rerun or altered approval',()=>{
 for(const change of [f=>f.reviews[0].user.id++,f=>f.job.id++,f=>f.tip.commit.sha='0'.repeat(40),
                       f=>f.run.run_attempt++,f=>f.reviews[0].comment+=' altered',f=>f.reviews[0].state='rejected',
                       f=>f.environment.protection_rules=[],f=>f.reviews[0].environments.push({name:'production'}),
                       f=>f.reviews.push(f.reviews[0])]) {
  const f=structuredClone(facts); change(f); assert.throws(()=>verifyNativeStagingReview(intent,f,now));
 }
 assert.throws(()=>verifyNativeStagingReview(intent,facts,now+61000));
 assert.throws(()=>verifyNativeStagingReview({...intent,project:'cgiukdjwicykrmtkhudh'},facts,now));
});
test('observer calls only exact read-only GitHub routes without forwarding the token',async()=>{
 const paths=new Map([['actions/runs/123',facts.run],['actions/jobs/456',facts.job],
  ['branches/release%2Fcandidate',facts.tip],['environments/staging',facts.environment],
  ['actions/runs/123/approvals',facts.reviews]]);
 const prefix='https://api.github.com/repos/kohnerbouchard-star/Student-Profile/';
 const receipt=await observeNativeStagingReview(intent,'fixture-token',async(url,opts)=>{
   assert(url.startsWith(prefix)); assert.equal(opts.method,'GET'); assert.equal(opts.redirect,'error');
   const path=url.slice(prefix.length); assert(paths.has(path));
   const fixture=paths.get(path);paths.delete(path);
   return Response.json(fixture);
 },now);
 assert.equal(paths.size,0);
 assert.equal(receipt.applyAuthorized,false);
 assert.doesNotMatch(JSON.stringify(receipt),/fixture-token/);
});

test('one reviewed staging attempt binds reservation, exact SQL, and recovery seals before one commit',async()=>{
 const rows=await loadBatch(fileURLToPath(new URL('../../../',import.meta.url)));
 const receipt=verifyNativeStagingReview(intent,facts,now);
 const epoch='10000000-0000-4000-8000-000000000001';
 const operation={projectRef:intent.project,sourceCommit:intent.head,requestDigest:intent.requestDigest,
   baselineSha256:'abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312',
   campaignEpoch:epoch,writerEpoch:epoch,admissionEpoch:epoch};
 const {reservationSql,transactionSql}=renderStagingJournalPlan(rows,operation,receipt,now);
 assert.equal(reservationSql,
  `select staging_cutover_journal.reserve('${intent.requestDigest}','f04d410fe6566e66920316ae0600f808fe4569f2',123,456,'${intent.endsAt}'::timestamptz);`);
 const stages=[
  'begin isolation level serializable;', 'lock table supabase_migrations.schema_migrations',
  'staging_writer_admission.require_drained(', 'staging_writer_hold.require_apply_hold(',
  'PLAYER_SESSIONS_PRESENT',
  `staging_cutover_journal.begin_apply('${intent.requestDigest}',123,456,'${epoch}'::uuid,'${epoch}'::uuid)`,
  ...rows.map(r=>r.body),
  'SUFFIX_POST_LEDGER_MISMATCH', 'staging_writer_hold.seal_recovery(', 'staging_campaign.seal_v2(',
  `staging_cutover_journal.seal_commit('${intent.requestDigest}')`, '\ncommit;\n',
 ];
 let prior=-1;
 for(const stage of stages) {
  const next=transactionSql.indexOf(stage,prior+1);
  assert(next>prior,stage.slice(0,120)); prior=next;
 }
 assert.equal(transactionSql.match(/^commit;$/gm).length,1);
 assert.doesNotMatch(transactionSql,/staging_cutover_journal\.reserve/);
 assert.throws(()=>renderStagingJournalPlan(rows,operation,undefined,now),/RECEIPT_REQUIRED/);
 assert.throws(()=>renderStagingJournalPlan(rows,operation,{...receipt},now),/RECEIPT_REQUIRED/);
 assert.throws(()=>renderStagingJournalPlan(rows,operation,receipt,now+60000),/RECEIPT_EXPIRED/);
 for(const key of ['projectRef','sourceCommit','requestDigest','baselineSha256']) {
  assert.throws(()=>renderStagingJournalPlan(rows,{...operation,[key]:'0'.repeat(64)},receipt,now));
 }
 assert.throws(()=>renderStagingJournalPlan(rows.map((r,i)=>i===0?{...r,body:r.body+'SELECT 1;'}:r),operation,receipt,now));
});
