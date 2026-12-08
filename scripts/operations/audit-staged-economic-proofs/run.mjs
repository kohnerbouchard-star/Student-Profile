import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCraftingStagingRollbackSql, craftingFixturePath } from './crafting.mjs';

const approvalBytes = readFileSync(new URL('approval.json',import.meta.url));
const approval = JSON.parse(approvalBytes);
const scope = 'scripts/operations/audit-staged-economic-proofs';
const expectedPaths = ['.github/workflows/audit-protected-staged-economic-proofs.yml',
  ...['approval.json','run.mjs','crafting.mjs','campaign.sql','marketplace.sql'].map((file)=>`${scope}/${file}`)].sort();
const root = fileURLToPath(new URL('../../../',import.meta.url));
const craftingSource = resolve(root,'../reviewed-crafting-source');
const repository = 'kohnerbouchard-star/Student-Profile';
const projectRef = 'hyagywlfurjjscsfxhkr';
const branch = 'refs/heads/chore/staging-suffix-permission-preflight-20261126';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
let phase = 'admission';

function git(cwd, ...args) {
  return execFileSync('git',['-C',cwd,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:10000}).trim();
}

function proofInputs() {
  const env = process.env;
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH,'utf8'));
  const operationsHead = git(root,'rev-parse','HEAD');
  assert.equal(env.GITHUB_ACTIONS,'true');
  assert.equal(env.GITHUB_WORKFLOW,'Audit Protected Staged Economic Proofs');
  assert.equal(env.GITHUB_EVENT_NAME,'push');
  assert.equal(env.GITHUB_REPOSITORY,repository);
  assert.equal(env.GITHUB_REPOSITORY_ID,'1264495890');
  assert.equal(env.GITHUB_ACTOR_ID,'287640607');
  assert.equal(env.GITHUB_REF,branch);
  assert.equal(env.GITHUB_SHA,operationsHead);
  assert.equal(env.GITHUB_RUN_ATTEMPT,'1');
  assert.match(env.GITHUB_RUN_ID,/^[1-9][0-9]*$/u);
  assert.equal(event.repository?.id,1264495890);
  assert.equal(event.repository?.owner?.id,287640607);
  assert.equal(event.sender?.id,287640607);
  assert.equal(event.sender?.type,'User');
  assert.equal(event.ref,branch);
  assert.equal(event.created,false);
  assert.equal(event.deleted,false);
  assert.equal(event.forced,false);
  assert.equal(event.before,git(root,'show','-s','--format=%P',operationsHead));
  assert.equal(event.after,operationsHead);
  assert.equal(git(root,'merge-base',approval.operationsBase,operationsHead),approval.operationsBase);
  assert.deepEqual(git(root,'diff','--name-only',approval.operationsBase,operationsHead).split('\n').sort(),expectedPaths);
  for (const checkout of [root,craftingSource]) assert.equal(git(checkout,'status','--porcelain','--untracked-files=all'),'');
  assert.equal(approval.scope,'protected-clean-staging-database-proofs-only');
  assert.equal(approval.projectRef,projectRef);
  assert.equal(approval.craftingSource,'60a8e1769b00fd481c34dc97158c840010e710fd');
  assert.equal(git(craftingSource,'rev-parse','HEAD'),approval.craftingSource);
  const fixtureSource = readFileSync(join(craftingSource,craftingFixturePath));
  assert.deepEqual(Object.keys(approval.proofs).sort(),['campaign.sql','crafting.mjs','marketplace.sql']);
  const checked = Object.fromEntries(Object.entries(approval.proofs).map(([file,digest])=>{
    const payload = readFileSync(new URL(file,import.meta.url));
    assert.equal(sha(payload),digest);
    return [file,payload.toString('utf8')];
  }));
  return { operationsHead, checked, fixtureSource };
}

async function verifyReview(head) {
  assert.ok(process.env.GH_TOKEN);
  assert.ok(!process.env.STAGING_MANAGEMENT_TOKEN);
  const run = process.env.GITHUB_RUN_ID;
  const response = await fetch(`https://api.github.com/repos/${repository}/actions/runs/${run}/approvals`,{
    headers:{Authorization:`Bearer ${process.env.GH_TOKEN}`,Accept:'application/vnd.github+json'},
    redirect:'error',signal:AbortSignal.timeout(10000),
  });
  assert.equal(response.status,200);
  const reviews = (await response.json()).filter((review)=>review.environments?.some(({id,name})=>id===18428073637 && name==='staging'));
  assert.equal(reviews.length,1);
  const [review] = reviews;
  assert.equal(review.state,'approved');
  assert.equal(review.user?.id,287640607);
  assert.equal(review.user?.type,'User');
  assert.equal(review.comment,`audit-staged-economic-proofs-v1 ${run} ${head} ${sha(approvalBytes)}`);
  appendFileSync(process.env.GITHUB_OUTPUT,`reviewed_head=${head}\n`);
}

function stageSql(token) {
  return async (query, read_only) => {
    const response = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`,{
      method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
      body:JSON.stringify({query,read_only}),redirect:'error',signal:AbortSignal.timeout(90000),
    });
    if (!response.ok) {
      const payload = await response.json().catch(()=>null);
      const message = payload?.message ?? payload?.error?.message ?? payload?.error;
      const label = typeof message==='string' ? message.match(/\bTASK(?:02|05|06)[_A-Z0-9]{4,96}\b/u)?.[0] : undefined;
      const first = typeof message==='string' ? message.split(/\r?\n/u)[0].slice(0,180).replaceAll(token,'[redacted]')
        .replace(/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/giu,'[uuid]') : undefined;
      console.error(JSON.stringify({phase,status:response.status,label,first}));
      throw new Error('Protected staging SQL failed.');
    }
    const rows = await response.json();
    assert.ok(Array.isArray(rows));
    return rows;
  };
}

async function prove({operationsHead,checked,fixtureSource}) {
  assert.equal(process.env.AUDIT_REVIEWED_HEAD,operationsHead);
  assert.ok(!process.env.GH_TOKEN);
  const token = process.env.STAGING_MANAGEMENT_TOKEN;
  assert.match(token,/^[!-~]{21,512}$/u);
  const execute = stageSql(token);
  const runId = `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`;
  const stageMarker = `set local econovaria.staging_project='${projectRef}';`;
  const receiptPath = join(process.env.RUNNER_TEMP,'audit-staged-economic-proofs-receipt.json');
  const receipt = {status:'IN_PROGRESS',target:projectRef,operationsHead,runId};
  async function record(name, sql, required) {
    phase = name;
    const [row] = await execute(sql,false);
    assert.equal(Object.keys(row).length,1);
    const [value] = Object.values(row);
    const evidence = typeof value==='string' ? JSON.parse(value) : value;
    for (const [field,expected] of Object.entries(required)) assert.deepEqual(evidence[field],expected);
    assert.equal(evidence.fixtureRolledBack,true);
    receipt[name] = evidence;
    writeFileSync(receiptPath,JSON.stringify(receipt,null,2)+'\n');
    console.log(JSON.stringify({phase,evidence}));
  }
  const checkClean = async () => {
    const [row] = await execute(`select (select count(*) from public.game_sessions)::int games,
      (select count(*) from cron.job where active)::int cron_jobs,
      (select count(*) from public.player_sessions where revoked_at is null and expires_at>clock_timestamp())::int sessions`,true);
    assert.deepEqual(row,{games:0,cron_jobs:0,sessions:0});
  };
  await checkClean();
  await record('crafting',buildCraftingStagingRollbackSql({projectRef,runId,candidate:approval.craftingSource,fixtureSource}),{
    awardCount:2,xp:160,level:2,workshopAuthority:true,claimReplays:2,finishedItems:6,
  });
  await record('campaign',`${stageMarker}\n${checked['campaign.sql']}`,{
    sourceCommit:'67a3d5873180e54e278a857f9818b1bbf48e8918',unsupportedKinds:3,mixedOutboxRows:0,unsupportedTerminalRows:2,
    notificationRows:1,notificationDeliveries:1,duplicateDeliveries:0,immutableOnReplay:true,
  });
  await record('marketplace',`${stageMarker}\n${checked['marketplace.sql']}`,approval.marketplaceEvidence);
  phase = 'independent-clean-state';
  await checkClean();
  receipt.status = 'PASS';
  writeFileSync(receiptPath,JSON.stringify(receipt,null,2)+'\n');
  console.log(JSON.stringify({phase,status:receipt.status}));
}

async function main() {
  const command = process.argv[2];
  assert.ok(['review','prove'].includes(command));
  const input = proofInputs();
  if (command==='review') {
    phase = 'native-protected-review';
    await verifyReview(input.operationsHead);
  } else await prove(input);
}
main().catch(()=>{
  console.error(JSON.stringify({phase,status:'FAILED'}));
  process.exitCode = 1;
});
