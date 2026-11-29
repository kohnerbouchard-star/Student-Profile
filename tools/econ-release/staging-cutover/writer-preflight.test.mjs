import assert from 'node:assert/strict';
import {test} from 'node:test';
import {admit,assess,expectedRequest,requestPath,sql} from './writer-preflight.mjs';
const before='a'.repeat(40),after='b'.repeat(40);
const env={GITHUB_REPOSITORY:'kohnerbouchard-star/Student-Profile',GITHUB_REPOSITORY_ID:'1264495890',
 GITHUB_REF:'refs/heads/release/candidate',GITHUB_REF_PROTECTED:'true',GITHUB_RUN_ATTEMPT:'1',
 GITHUB_EVENT_NAME:'push',GITHUB_SHA:after};
const event={before,after,created:false,deleted:false,forced:false};
const git=c=>({'rev-parse':after,show:before,diff:'A\t'+requestPath})[c];
const quiet={primary:true,baseline:true,campaignControl:true,admissionControl:true,applyHoldControl:true,
 canInspectTransactions:true,cleanupArms:0,resetDbHolds:1,otherTransactions:0,preparedTransactions:0,livePlayerSessions:0};
test('only the protected staging request alone can run the diagnostics',()=>{
 admit(env,event,git,expectedRequest);
 for(const e of [{GITHUB_REF:'refs/heads/main'},{GITHUB_RUN_ATTEMPT:'2'},{GITHUB_REF_PROTECTED:'false'}])
   assert.throws(()=>admit({...env,...e},event,git,expectedRequest));
 assert.throws(()=>admit(env,{...event,forced:true},git,expectedRequest));
 assert.throws(()=>admit(env,event,c=>c==='diff'?'M\t'+requestPath:git(c),expectedRequest));
 for(const delta of [{project:'cgiukdjwicykrmtkhudh'},{operation:'apply'}])
   assert.throws(()=>admit(env,event,git,{...expectedRequest,...delta}));
});
test('quiet database and installed controls still grant no write authority',()=>{
 const report=assess(quiet);
 assert.equal(report.databaseQuietAtSample,true);
 assert.equal(report.priorProviderWrites,'UNVERIFIED');
 assert.equal(report.applyAuthorized,false);
});
test('unseen, busy or prepared transactions cannot look quiet',()=>{
 for(const fragment of [{otherTransactions:1},{preparedTransactions:1},{canInspectTransactions:false}])
   assert.equal(assess({...quiet,...fragment}).databaseQuietAtSample,false);
 assert.throws(()=>assess({...quiet,otherTransactions:'0'}));
 assert.throws(()=>assess({...quiet,primary:false}),/PRIMARY_NOT_VERIFIED/);
});
test('the query is a read-only transaction and never invokes a writer routine',()=>{
 assert.match(sql,/^begin read only;/);
 assert.match(sql,/rollback;$/);
 assert.doesNotMatch(sql,/\b(?:create|alter|drop|update|delete|insert|truncate)\b/i);
 assert.doesNotMatch(sql,/\bselect staging_/i);
});
