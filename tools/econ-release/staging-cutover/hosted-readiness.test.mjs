import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyReadiness, observeHostedReadiness } from './hosted-readiness.mjs';
test('observes only pinned read-only resources and refuses unavailable writer',async()=>{
 const calls=[];
 const res=await observeHostedReadiness(async (p,q)=>{
  assert.equal(p,'eecvbssdvarfcykcfrny');
  assert.match(q,/^BEGIN READ ONLY;/);
  return {read_only:true,ledger_rows:468,suffix_rows:0,players:0,cleanup_arms:0,
    predecessor:'abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312'};
 },async (url,opt)=>{
  assert.match(url,/^https:\/\/api.github.com\/repos\/kohnerbouchard-star\/Student-Profile\//);
  assert.equal(opt.method,'GET');calls.push(url);
  if(url.endsWith('branches/main'))return Response.json({name:'main',commit:{sha:'1'.repeat(40)}});
  if(url.endsWith('environments/staging'))return Response.json({name:'staging',protection_rules:[{type:'required_reviewers',reviewers:[{type:'User',reviewer:{id:287640607}}]}]});
  return new Response(null,{status:404});
 });
 assert.equal(calls.length,4);assert.equal(res.precondition,true);assert.equal(res.ownerReview,true);
 assert.equal(res.dispatchable,false);assert.equal(res.applyAuthorized,false);
});
test('workflow presence and controls never substitute for approval or settlement',()=>{
 const workflow='.github/workflows/econovaria-staging-suffix-apply.yml';
 const res=classifyReadiness({ref:{name:'main',commit:{sha:'1'.repeat(40)}},registered:{path:workflow,state:'active'},
  defaultBranchFile:{path:workflow},db:{campaign_hold:true,writer_admission:true,writer_hold:true,reset_hold:1}});
 assert.equal(res.dispatchable,true);assert.equal(res.holdsInstalled,true);assert.equal(res.applyAuthorized,false);
});
