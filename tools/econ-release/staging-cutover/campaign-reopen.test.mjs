import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';
import {renderCommittedCampaignReopen,verifyReopenLedger} from './campaign-reopen.mjs';
const proof={project:'eecvbssdvarfcykcfrny',source:'f04d410fe6566e66920316ae0600f808fe4569f2',
 batch:'2cc38d29b36772f41416c9be02dea1b010846b89ad1305d47ffdb0696c6fb602',
 predecessorDigest:'abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312',
 result:'committed',ledgerCount:483,inspectedIndependently:true,recoverySealed:true,
 allPostconditions:true,cleanupDisarmed:true,campaignWorkerVerified:true,campaignEpoch:'1a2b3c4d-0000-4000-8000-000000000001'};
test('only observed complete commit and verified worker allow rendering reopen',()=>{
 for(const key of ['inspectedIndependently','recoverySealed','allPostconditions','cleanupDisarmed','campaignWorkerVerified'])
  assert.throws(()=>renderCommittedCampaignReopen({...proof,[key]:false}),/NOT_QUALIFIED/);
 assert.throws(()=>renderCommittedCampaignReopen({...proof,result:'aborted',ledgerCount:468}),/NOT_QUALIFIED/);
 assert.throws(()=>renderCommittedCampaignReopen({...proof,project:'cgiukdjwicykrmtkhudh'}),/SCOPE_MISMATCH/);
 assert.throws(()=>renderCommittedCampaignReopen({...proof,campaignEpoch:"anything'; end"}));
});
test('transaction checks all exact rows and holds before invoking the pinned reopen function',()=>{
 const sql=renderCommittedCampaignReopen(proof);
 assert.match(sql,/where version>'20260921044500'\)<>15/);
 assert.equal([...sql.matchAll(/\('\d{14}','[a-z0-9_]+','[0-9a-f]{64}'\)/g)].length,15);
 const markers=['in share mode','REOPEN_LEDGER_MISMATCH','REOPEN_FUNCTION_DRIFT','REOPEN_SMOKE_OR_DRAIN_NOT_VERIFIED',
 'REOPEN_CLEANUP_NOT_DISARMED','perform staging_campaign.open_after_cutover','REOPEN_POSTCONDITION_FAILED','commit;'];
 for(let i=1;i<markers.length;i++)assert(sql.indexOf(markers[i])>sql.indexOf(markers[i-1]));
 assert.doesNotMatch(sql,/insert into|update private|update staging_campaign|delete from/i);
});
const repo=process.env.STAGING_CUTOVER_SOURCE_REPO;
test('exact source produces all 15 digests the database guard checks',{skip:!repo},()=>{
 assert(verifyReopenLedger((commit,path)=>execFileSync('git',['-C',repo,'show',commit+':'+path],{stdio:['ignore','pipe','pipe'],timeout:10000})));
 assert.throws(()=>verifyReopenLedger(()=>Buffer.from('different')));
});
