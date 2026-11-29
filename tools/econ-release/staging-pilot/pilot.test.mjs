import {test} from 'node:test';
import assert from 'node:assert/strict';
import { bind, probeSql, verificationSql, project, verifyRequest } from './pilot.mjs';
test('only exact staging pooler/direct TLS identities accepted',()=>{
 const good='postgresql://postgres.'+project+':not-a-secret@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres';
 assert.equal(bind(good).PGSSLMODE,'verify-full');
 assert.equal(bind('postgresql://postgres:x@db.'+project+'.supabase.co/postgres').PGHOST,'db.'+project+'.supabase.co');
 for (const bad of [good.replace(project,'cgiukdjwicykrmtkhudh'),good.replace('5432','6543'),good+'?options=unsafe',good.replace('ap-northeast-2','us-east-1')]) assert.throws(()=>bind(bad));
});
test('probe writes only temp and always rolls back',()=>{
 assert.match(probeSql,/create temp table/i);
 assert.match(probeSql,/insert into pg_temp\./i);
 assert.match(probeSql,/rollback;/i);
 assert.doesNotMatch(probeSql,/commit\s*;/i);
 assert.match(verificationSql,/begin read only/i);
});
test('an exact single added request required; rerun or wrong ref denied',()=>{
 const before='a'.repeat(40),after='b'.repeat(40);
 const env={GITHUB_REPOSITORY:'kohnerbouchard-star/Student-Profile',GITHUB_REF:'refs/heads/release/candidate',GITHUB_REF_PROTECTED:'true',GITHUB_EVENT_NAME:'push',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:after};
 const event={before,after};
 const req={schemaVersion:1,project,operation:'temporary-write-and-rollback-only',predecessor:'abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312'};
 const git=(x)=>({show:before,'rev-parse':after,diff:'A\t.github/release-requests/staging-rollback-pilot.json'})[x];
 verifyRequest(env,event,git,req);
 assert.throws(()=>verifyRequest({...env,GITHUB_RUN_ATTEMPT:'2'},event,git,req));
 assert.throws(()=>verifyRequest(env,{...event,forced:true},git,req));
 assert.throws(()=>verifyRequest(env,event,(x)=>x==='diff'?'M\tvercel.json':git(x),req));
 assert.throws(()=>verifyRequest(env,event,git,{...req,operation:'apply'}));
});
