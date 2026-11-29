import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {bind,caStatus,project} from '../staging-pilot/pilot.mjs';

const baseline='abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312';
const campaignSource='531cf3cc0851f6e871083454c73de5bb68ed98b1';
export const requestPath='.github/release-requests/staging-campaign-rollback-check.json';
export const request={schemaVersion:1,project,operation:'campaign-ddl-rollback-only',campaignSource,predecessor:baseline};

export function admit(env,event,git,received){
 assert.equal(env.GITHUB_REPOSITORY,'kohnerbouchard-star/Student-Profile');
 assert.equal(env.GITHUB_REPOSITORY_ID,'1264495890');
 assert.equal(env.GITHUB_REF,'refs/heads/release/candidate');
 assert.equal(env.GITHUB_REF_PROTECTED,'true');
 assert.equal(env.GITHUB_RUN_ATTEMPT,'1');
 assert.equal(env.GITHUB_EVENT_NAME,'push');
 assert.match(event.before,/^[0-9a-f]{40}$/);
 assert.match(event.after,/^[0-9a-f]{40}$/);
 for(const flag of ['created','deleted','forced']) assert.equal(event[flag],false);
 assert.equal(git('rev-parse','HEAD'),event.after);
 assert.equal(env.GITHUB_SHA,event.after);
 assert.equal(git('show','-s','--format=%P',event.after),event.before);
 assert.equal(git('diff','--name-status',event.before,event.after),'A\t'+requestPath);
 assert.deepEqual(received,request);
}
export function rehearsal(rendered){
 assert(rendered.startsWith('\\set ON_ERROR_STOP on\n'));
 assert(rendered.endsWith('\ncommit;\n'));
 assert.equal([...rendered.matchAll(/^commit;$/gim)].length,1);
 assert.equal([...rendered.matchAll(/^begin;$/gim)].length,1);
 assert.equal(rendered.split("set local statement_timeout='120s';").length,2);
 const script=rendered.slice(0,-'commit;\n'.length)
   .replace("set local statement_timeout='120s';","set local statement_timeout='8s';")
   .replace("notify pgrst, 'reload schema';\n","");
 return script+"\\echo CAMPAIGN_ROLLBACK_INSTALL_CHECKS_PASSED\nrollback;\n"+
   "select to_regnamespace('staging_campaign') is null;\n";
}
function sqlClient(input,env){
 return execFileSync('/usr/bin/psql',['-X','-w','-qAt','-v','ON_ERROR_STOP=1'],{
  input,encoding:'utf8',timeout:35000,maxBuffer:64*1024,stdio:['pipe','pipe','pipe'],env,
 }).trim();
}
let phase='REQUEST';
async function main(){
 const mode=process.argv[2];
 assert(['admit','probe'].includes(mode));
 const git=(...args)=>execFileSync('/usr/bin/git',args,{encoding:'utf8',timeout:5000,stdio:['ignore','pipe','pipe']}).trim();
 admit(process.env,JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')),git,JSON.parse(readFileSync(requestPath,'utf8')));
 if(mode==='admit'){console.log('CAMPAIGN_ROLLBACK_REQUEST_VERIFIED');return;}
 phase='SOURCE';
 const src=resolve('_campaign_source');
 assert.equal(git('-C',src,'rev-parse','HEAD'),campaignSource);
 const {renderCampaignInstall,readinessSql,ledgerFingerprintSql,outputs}=await import(
  pathToFileURL(resolve(src,'scripts/operations/staging-campaign-hold-admission/packet.mjs')));
 phase='TLS_CONFIGURATION';
 assert.equal(caStatus(),null);
 const env={...bind(process.env.STAGING_DB_URL),PGAPPNAME:'econovaria-campaign-rollback-check',PGGSSENCMODE:'disable'};
 const check=()=>{
  const state=JSON.parse(sqlClient(readinessSql(),env));
  for(const name of outputs) assert.equal(state[name],true);
  assert.equal(sqlClient(ledgerFingerprintSql(),env),baseline);
 };
 phase='PREFLIGHT';
 check();
 phase='DDL_OR_ROLLBACK';
 assert.equal(sqlClient(rehearsal(renderCampaignInstall(project,baseline)),env),
  'CAMPAIGN_ROLLBACK_INSTALL_CHECKS_PASSED\nt');
 phase='POSTCHECK';
 check();
 console.log('CAMPAIGN INSTALL CHECKED AND ROLLED BACK; CATALOG AND LEDGER UNCHANGED');
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{await main()}catch{console.error('CAMPAIGN_ROLLBACK_CHECK_NOT_PROVEN_'+phase); process.exitCode=1;}
}
