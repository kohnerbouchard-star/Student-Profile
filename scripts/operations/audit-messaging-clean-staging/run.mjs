import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync,readFileSync,writeFileSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { approvedLedger,digest,renderAtomicApply } from './migrations.mjs';
import { attestPurgerBody,purgerGraph,purgerSlug } from './purger.mjs';

const scope = 'scripts/operations/audit-messaging-clean-staging';
const workflow = 'Audit Messaging Protected Clean Staging';
const root = fileURLToPath(new URL('../../../',import.meta.url));
const checkout = resolve(root,'../messaging-source');
const planBytes = readFileSync(new URL('./approval.json',import.meta.url));
const plan = JSON.parse(planBytes);
const sha = /^[a-f0-9]{40}$/u;
const stage = 'hyagywlfurjjscsfxhkr';
const repository = 'kohnerbouchard-star/Student-Profile';
const repositoryId = 1264495890;
const actor = 287640607;
const environmentId = 18428073637;
const ref = 'refs/heads/chore/staging-suffix-permission-preflight-20261126';
const expectedChanges = [
  '.github/workflows/audit-messaging-protected-clean-staging.yml',
  ...['approval.json','migrations.mjs','purger.mjs','qualification.test.mjs','run.mjs'].map(file=>scope+'/'+file),
].sort();
let phase = 'source';
let ledgerReceipt;
let admittedHead;

function git(cwd,...args) {
  return execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:10000}).trim();
}

export function sourceInputs(directory) {
  assert.equal(plan.scope,'protected-clean-staging-messaging-pair-and-purger');
  assert.equal(plan.projectRef,stage);
  assert.equal(plan.source,'2e44eb1098f2b1549c13743fd0926c4b4398a089');
  assert.equal(plan.purger.slug,purgerSlug);
  assert.equal(plan.purger.jwtVerification,false);
  assert.deepEqual(plan.migrations.map(({file})=>file.slice(0,14)),['20261208220400','20261208220500']);
  assert.equal(git(directory,'rev-parse','HEAD'),plan.source);
  assert.equal(git(directory,'rev-parse','HEAD^{tree}'),plan.sourceTree);
  assert.equal(git(directory,'status','--porcelain','--untracked-files=all'),'');
  const ledger = approvedLedger(directory,plan.migrations);
  const purge = purgerGraph(directory);
  assert.equal(purge.digest,plan.purger.sourceGraphSha256);
  return {ledger,purge};
}

function checkEvent() {
  const env = process.env;
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH,'utf8'));
  const head = git(root,'rev-parse','HEAD');
  assert.equal(env.GITHUB_ACTIONS,'true');
  assert.equal(env.GITHUB_REPOSITORY,repository);
  assert.equal(env.GITHUB_REPOSITORY_ID,String(repositoryId));
  assert.equal(env.GITHUB_ACTOR_ID,String(actor));
  assert.equal(env.GITHUB_WORKFLOW,workflow);
  assert.equal(env.GITHUB_EVENT_NAME,'push');
  assert.equal(env.GITHUB_RUN_ATTEMPT,'1');
  assert.equal(env.GITHUB_REF,ref);
  assert.equal(env.GITHUB_SHA,head);
  assert.match(env.GITHUB_RUN_ID,/^[1-9][0-9]*$/u);
  assert.equal(event.repository?.id,repositoryId);
  assert.equal(event.repository?.owner?.id,actor);
  assert.equal(event.sender?.id,actor);
  assert.equal(event.sender?.type,'User');
  assert.equal(event.ref,ref);
  for (const flag of ['created','deleted','forced']) assert.equal(event[flag],false);
  assert.equal(event.after,head);
  assert.match(plan.operationsBase,sha);
  assert.equal(event.before,plan.operationsBase);
  assert.equal(git(root,'show','-s','--format=%P',head),plan.operationsBase);
  assert.deepEqual(git(root,'diff','--name-only',plan.operationsBase,head).split('\n').sort(),expectedChanges);
  assert.equal(git(root,'status','--porcelain','--untracked-files=all'),'');
  assert.ok(Number.isSafeInteger(plan.purger.previousVersion) && plan.purger.previousVersion>0);
  return head;
}

async function approval(head) {
  assert.ok(process.env.GH_TOKEN && !process.env.STAGING_MANAGEMENT_TOKEN);
  const run = process.env.GITHUB_RUN_ID;
  const result = await fetch(`https://api.github.com/repos/${repository}/actions/runs/${run}/approvals`,{
    headers:{Authorization:'Bearer '+process.env.GH_TOKEN,Accept:'application/vnd.github+json'},
    signal:AbortSignal.timeout(10000),redirect:'error',
  });
  assert.equal(result.status,200);
  const rows = (await result.json()).filter(row=>row.environments?.some(value=>value.id===environmentId && value.name==='staging'));
  assert.equal(rows.length,1);
  assert.equal(rows[0].state,'approved');
  assert.equal(rows[0].user?.id,actor);
  assert.equal(rows[0].user?.type,'User');
  assert.equal(rows[0].comment,`audit-messaging-clean-staging-v1 ${run} ${head} ${digest(planBytes)}`);
  appendFileSync(process.env.GITHUB_OUTPUT,`reviewed_head=${head}\n`);
}

function management(token) {
  return async (endpoint,query) => {
    if (endpoint === 'database/query') assert.equal(typeof query,'string');
    else assert.ok(['functions/game-data-purger','functions/game-data-purger/body'].includes(endpoint) && query===undefined);
    const response = await fetch(`https://api.supabase.com/v1/projects/${stage}/${endpoint}`,{
      method: query ? 'POST' : 'GET',
      headers:{Authorization:'Bearer '+token,
        Accept:endpoint.endsWith('/body')?'multipart/form-data':'application/json',
        ...(query ? {'Content-Type':'application/json'} : {}),
      },
      body:query?JSON.stringify({query,read_only:false}):undefined,
      signal:AbortSignal.timeout(query?135000:30000),redirect:'error',
    });
    assert.ok(response.ok,`Clean staging provider HTTP ${response.status}`);
    return endpoint.endsWith('/body')?response:response.json();
  };
}

async function readPurger(request) {
  const fn = await request('functions/game-data-purger');
  assert.equal(fn.slug,purgerSlug);
  assert.equal(fn.id,plan.purger.id);
  assert.equal(fn.verify_jwt,false);
  assert.equal(fn.status,'ACTIVE');
  assert.equal(fn.import_map,true);
  const path = value=>String(value ?? '').replace(/^file:\/\//u,'');
  assert.match(path(fn.entrypoint_path),/\/source\/(?:backend\/supabase\/|supabase\/)?functions\/game-data-purger\/index[.]ts$/u);
  assert.match(path(fn.import_map_path),/\/source\/(?:backend\/supabase\/|supabase\/)?functions\/game-data-purger\/deno[.]json$/u);
  assert.ok(Number.isSafeInteger(fn.version));
  assert.match(fn.ezbr_sha256,/^[a-f0-9]{64}$/u);
  return {id:fn.id,version:fn.version,ezbrSha256:fn.ezbr_sha256};
}

function deploy(token) {
  const options = {cwd:checkout,env:{PATH:process.env.PATH,SUPABASE_ACCESS_TOKEN:token,SUPABASE_TELEMETRY_DISABLED:'1'},
    stdio:['ignore','pipe','pipe'],timeout:150000,maxBuffer:1024*1024,encoding:'utf8'};
  assert.equal(execFileSync('supabase',['--version'],options).trim(),'2.109.1');
  execFileSync('supabase',['functions','deploy',purgerSlug,'--project-ref',stage,'--workdir','backend','--use-api','--yes','--no-verify-jwt'],options);
}

function emit(receipt) {
  writeFileSync(join(process.env.RUNNER_TEMP,'audit-messaging-clean-staging-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
  console.log(JSON.stringify(receipt));
}

async function qualify(head,inputs) {
  assert.equal(process.env.AUDIT_REVIEWED_HEAD,head);
  assert.ok(!process.env.GH_TOKEN);
  const token = process.env.STAGING_MANAGEMENT_TOKEN;
  assert.match(token,/^[!-~]{21,512}$/u);
  const request = management(token);
  phase = 'purger-baseline';
  const prior = await readPurger(request);
  const alreadyServed = prior.version===plan.purger.previousVersion+1;
  if (alreadyServed) {
    assert.notEqual(prior.ezbrSha256,plan.purger.previousBundleSha256);
    await attestPurgerBody(await request('functions/game-data-purger/body'),inputs.purge);
  } else {
    assert.equal(prior.version,plan.purger.previousVersion);
    assert.equal(prior.ezbrSha256,plan.purger.previousBundleSha256);
  }
  phase = 'atomic-migration-pair';
  const rows = await request('database/query',renderAtomicApply(inputs.ledger));
  assert.equal(rows.length,1);
  const result = typeof rows[0].receipt==='string'?JSON.parse(rows[0].receipt):rows[0].receipt;
  if (result?.status==='FAIL') console.error(JSON.stringify({phase,sqlstate:result.sqlstate,guard:result.guard}));
  assert.equal(result?.status,'PASS');
  assert.equal(result.ledgerCount,476);
  assert.equal(result.registryCount,208);
  assert.equal(result.fkCount,462);
  assert.equal(result.deleteOrderCount,207);
  ledgerReceipt = {...result,applied:plan.migrations.map(({file,sha256,ledgerSha256})=>({file,sha256,ledgerSha256}))};
  phase = 'purger-deployment';
  assert.deepEqual(await readPurger(request),prior);
  if (!alreadyServed) deploy(token);
  let serving = await readPurger(request);
  for (let i=0; i<7 && serving.version===plan.purger.previousVersion; ++i) {
    await delay(2000);
    serving = await readPurger(request);
  }
  assert.equal(serving.version,plan.purger.previousVersion+1);
  assert.notEqual(serving.ezbrSha256,plan.purger.previousBundleSha256);
  phase = 'purger-source-readback';
  const proof = await attestPurgerBody(await request('functions/game-data-purger/body'),inputs.purge);
  assert.deepEqual(await readPurger(request),serving);
  emit({status:'PASS',operationsHead:head,runId:process.env.GITHUB_RUN_ID,target:stage,source:plan.source,
    ledger:ledgerReceipt,purger:{...serving,...proof,slug:purgerSlug,verifyJwt:false,resumed:alreadyServed}});
}

async function main() {
  const [mode,destination] = process.argv.slice(2);
  if (mode==='render-disposable') {
    assert.ok(destination && !process.env.STAGING_MANAGEMENT_TOKEN && !process.env.GH_TOKEN);
    const {ledger} = sourceInputs(resolve(destination));
    process.stdout.write(renderAtomicApply(ledger));
    return;
  }
  assert.ok(['review','qualify'].includes(mode));
  const head = checkEvent();
  const input = sourceInputs(checkout);
  if (mode==='review') {
    phase = 'review';
    await approval(head);
  } else {
    admittedHead = head;
    await qualify(head,input);
  }
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main().catch(error=>{
    const receipt = {status:'FAIL',phase,...(ledgerReceipt?{ledger:ledgerReceipt}:{}),...(admittedHead?{operationsHead:admittedHead}:{})};
    if (/^Clean staging provider HTTP [1-5]\d\d$/u.test(error?.message ?? '')) receipt.provider = error.message;
    if (admittedHead) emit(receipt);
    else console.error(JSON.stringify(receipt));
    process.exitCode = 1;
  });
}
