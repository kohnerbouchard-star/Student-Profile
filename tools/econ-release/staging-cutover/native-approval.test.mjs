import assert from 'node:assert/strict';
import {test} from 'node:test';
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
