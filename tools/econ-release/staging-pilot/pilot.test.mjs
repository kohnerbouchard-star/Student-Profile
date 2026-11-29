import {test} from 'node:test';
import assert from 'node:assert/strict';
import { bind, probeSql, verificationSql, project, verifyRequest, connectionStatus, runProbe, caPath, caStatus } from './pilot.mjs';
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
 const git=(x)=>({show:before,'rev-parse':after,diff:'A\t.github/release-requests/staging-rollback-pilot-v3.json'})[x];
 verifyRequest(env,event,git,req);
 assert.throws(()=>verifyRequest({...env,GITHUB_RUN_ATTEMPT:'2'},event,git,req));
 assert.throws(()=>verifyRequest(env,{...event,forced:true},git,req));
 assert.throws(()=>verifyRequest(env,event,(x)=>x==='diff'?'M\tvercel.json':git(x),req));
 assert.throws(()=>verifyRequest(env,event,git,{...req,operation:'apply'}));
});
test('missing and rejected connection configuration use fixed messages',()=>{
 assert.equal(connectionStatus('  '),'STAGING_PILOT_SECRET_MISSING');
 assert.equal(connectionStatus('not-a-DSN'),'STAGING_PILOT_DSN_REJECTED');
 assert.equal(connectionStatus('postgresql://postgres:x@db.'+project+'.supabase.co/postgres'),null);
});
test('probe errors expose only fixed codes and never continue after a failure',()=>{
 const good='PILOT_CONNECTED\nPILOT_BASELINE_OK\nPILOT_TEMP_WRITE_OK\nt';
 const cases=[
  [{code:'ENOENT'},'PSQL_MISSING'],
  [{stderr:'password authentication failed: synthetic-secret'},'AUTH_REJECTED'],
  [{stderr:'SSL error synthetic-secret'},'TLS_FAILED'],
  [{stderr:'connection timed out synthetic-secret'},'CONNECTION_NOT_PROVEN'],
  [{stdout:'PILOT_CONNECTED\n',stderr:'synthetic-secret STAGING_PILOT_BASELINE_MISMATCH'},'BASELINE_MISMATCH'],
  [{stdout:'PILOT_CONNECTED\n',stderr:'synthetic-secret'},'BASELINE_CHECK_FAILED'],
  [{stdout:'PILOT_CONNECTED\nPILOT_BASELINE_OK\n'},'TEMP_WRITE_NOT_PROVEN'],
  [{stdout:'PILOT_CONNECTED\nPILOT_BASELINE_OK\nPILOT_TEMP_WRITE_OK\n'},'ROLLBACK_UNCONFIRMED'],
 ];
 for (const [error,code] of cases) {
  let calls=0;
  assert.equal(runProbe(()=>{calls++;throw error;}),'STAGING_PILOT_'+code);
  assert.equal(calls,1);
 }
 assert.equal(runProbe(()=> 't'),'STAGING_PILOT_ROLLBACK_UNCONFIRMED');
 assert.equal(runProbe(sql=>sql===probeSql?good:'f'),'STAGING_PILOT_POSTCHECK_MISMATCH');
 assert.equal(runProbe(sql=>{if(sql===probeSql)return good;throw Error('synthetic-secret');}),'STAGING_PILOT_POSTCHECK_UNCONFIRMED');
 assert.equal(runProbe(sql=>sql===probeSql?good:'t'),null);
});
test('psql phase markers follow actual checks, before the rollback proof',()=>{
 assert.match(probeSql,/\\echo PILOT_CONNECTED\nbegin read write/);
 assert.match(probeSql,/end \$guard\$;\n\\echo PILOT_BASELINE_OK\ncreate temp table/);
 assert.match(probeSql,/end \$probe\$;\n\\echo PILOT_TEMP_WRITE_OK\nrollback;\nselect to_regclass/);
});

test('uses the repository-pinned Supabase root and fails closed on missing or changed bytes',()=>{
 assert.equal(caStatus(),null);
 assert.equal(caStatus(()=>Buffer.from('different certificate')),'STAGING_PILOT_CA_MISMATCH');
 assert.equal(caStatus(()=>{throw Error('synthetic file error');}),'STAGING_PILOT_CA_UNAVAILABLE');
 const env=bind('postgresql://postgres:x@db.'+project+'.supabase.co/postgres?sslmode=require');
 assert.equal(env.PGSSLROOTCERT,caPath);
 assert.equal(env.PGSSLMODE,'verify-full');
});
