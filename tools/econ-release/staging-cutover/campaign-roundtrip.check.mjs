import assert from 'node:assert/strict';
import {test} from 'node:test';
import {admit,rehearsal,request,requestPath} from './campaign-roundtrip.mjs';
import {renderCampaignInstall} from '../../../_campaign_source/scripts/operations/staging-campaign-hold-admission/packet.mjs';

test('actual pinned Campaign installer renders as exactly one rollback-only transaction',()=>{
 const source=renderCampaignInstall(request.project,request.predecessor);
 const sql=rehearsal(source);
 assert.equal(sql.match(/^begin;$/gm).length,1);
 assert.equal(sql.match(/^commit;$/gm),null);
 assert.equal(sql.match(/^rollback;$/gm).length,1);
 assert.match(sql,/STAGING_CAMPAIGN_INSTALL_BASELINE_CHANGED/);
 assert.match(sql,/STAGING_CAMPAIGN_INSTALL_POSTCONDITION_FAILED/);
 assert.match(sql,/statement_timeout='8s'/);
 assert.doesNotMatch(sql,/^notify /im);
 assert.match(sql,/rollback;\nselect to_regnamespace\('staging_campaign'\) is null;\n$/);
});
test('changing the sole outer transaction ending or adding a commit is rejected',()=>{
 const source=renderCampaignInstall(request.project,request.predecessor);
 assert.throws(()=>rehearsal(source.replace('\nbegin;','\nbegin;\ncommit;')));
 assert.throws(()=>rehearsal(source.replace(/commit;\n$/,'rollback;\n')));
});
test('only exact staging request on first attempt is admitted',()=>{
 const before='a'.repeat(40),after='b'.repeat(40);
 const env={GITHUB_REPOSITORY:'kohnerbouchard-star/Student-Profile',GITHUB_REPOSITORY_ID:'1264495890',
  GITHUB_REF:'refs/heads/release/candidate',GITHUB_REF_PROTECTED:'true',GITHUB_RUN_ATTEMPT:'1',GITHUB_EVENT_NAME:'push',GITHUB_SHA:after};
 const event={before,after,created:false,deleted:false,forced:false};
 const git=c=>({'rev-parse':after,show:before,diff:'A\t'+requestPath})[c];
 admit(env,event,git,request);
 assert.throws(()=>admit({...env,GITHUB_RUN_ATTEMPT:'2'},event,git,request));
 assert.throws(()=>admit(env,event,git,{...request,operation:'apply'}));
 assert.throws(()=>admit(env,event,c=>c==='diff'?'M\t'+requestPath:git(c),request));
});
