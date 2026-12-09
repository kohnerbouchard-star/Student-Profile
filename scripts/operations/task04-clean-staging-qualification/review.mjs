import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { retainedArchive } from './archive.mjs';
import { approvedBusinessSource,sourceGraphDigest } from './candidate.mjs';
import { fxFenceLedgerDigest, stagingTarget } from './fixture.mjs';
import { diagnosticScope,workerIdentities } from './run.mjs';

const root = fileURLToPath(new URL('../../../',import.meta.url));
const scope = 'scripts/operations/task04-clean-staging-qualification';
const allowedPaths = [
  '.github/workflows/task04-protected-clean-staging.yml',
  ...['approval.json','archive.mjs','candidate.mjs','fixture.mjs','qualification.test.mjs','review.mjs','run.mjs']
    .map(file => `${scope}/${file}`),
].sort();
const previousWorkerOperation = '406420a29902860c5f7cb88f74c138fe45d4365d';
const reviewedOperationsBase = '52225d81bbd00ddef58574f551a8beac35f8be85';
const readbackRetryOperation = '0c69662d4a5308aa59cc1d08284c029bbe5c0abe';
const diagnosticOperationsBase = '0f3689c84df532caeaa8b39d4c30b8c0708ab2f4';
const readbackRetryPaths = ['.github/workflows/task04-protected-clean-staging.yml',
  ...['approval.json','qualification.test.mjs','review.mjs','run.mjs'].map(file => `${scope}/${file}`)].sort();
const diagnosticOperationPaths = readbackRetryPaths;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function git(cwd,...args) {
  return execFileSync('git',args,{ cwd,encoding:'utf8',timeout:10_000,stdio:['ignore','pipe','pipe'] }).trim();
}

export function checkInputs(approved, environment) {
  assert.equal(approved.schemaVersion,2);
  assert.equal(approved.scope,diagnosticScope);
  assert.equal(approved.repository,'kohnerbouchard-star/Student-Profile');
  assert.equal(approved.repositoryId,1264495890);
  assert.equal(approved.ownerId,287640607);
  assert.deepEqual(approved.environment,{ name:'staging',id:18428073637 });
  assert.equal(approved.operationsRef,'refs/heads/chore/staging-suffix-permission-preflight-20261126');
  assert.equal(approved.projectRef,stagingTarget);
  assert.equal(approved.workerSource,'2cbddb76ae12556859a70401ebf5c9277d66f293');
  assert.equal(approved.pullRequest,1109);
  assert.equal(approved.temporaryBusinessSecret,true);
  assert.deepEqual(approved.retainedArchive,retainedArchive);
  assert.deepEqual(approved.workers.map(({slug,id})=>({slug,id})),workerIdentities);
  assert.ok(approved.workers.every(worker => Number.isSafeInteger(worker.version) && worker.version >= 11
    && typeof worker.ezbrDigest==='string' && /^[0-9a-f]{64}$/u.test(worker.ezbrDigest)),
  'Pin fresh Business and FX baseline versions and bundle digests after prior staging operations');
  assert.equal(approved.businessCandidate.version,approved.workers[0].version + 1);
  assert.equal(approved.businessCandidate.sourceGraphSha256,'902c7bc6284e99941ada3563c20570e6b98a3efdfde8789768dd02c71e6fcfe0');
  if (approved.businessCandidate.ezbrDigest !== undefined) {
    assert.match(approved.businessCandidate.ezbrDigest,/^[0-9a-f]{64}$/u);
    assert.notEqual(approved.businessCandidate.ezbrDigest,approved.workers[0].ezbrDigest);
  }
  assert.equal(approved.operationsBase,diagnosticOperationsBase);
  assert.equal(approved.reviewedOperationsBase,reviewedOperationsBase);
  assert.deepEqual(Object.keys(approved.qualificationFiles).sort(),['archive.mjs','candidate.mjs','fixture.mjs','qualification.test.mjs','run.mjs']);
  for (const [file, expected] of Object.entries(approved.qualificationFiles)) {
    assert.equal(sha256(readFileSync(resolve(root,scope,file))),expected,`Qualification bytes changed for ${file}`);
  }

  const workerCheckout = resolve(environment.TASK04_WORKER_CHECKOUT ?? '');
  assert.equal(workerCheckout,resolve(root,'../task04-reviewed-source'));
  assert.equal(git(workerCheckout,'rev-parse','HEAD'),approved.workerSource);
  assert.equal(git(workerCheckout,'status','--porcelain','--untracked-files=all'),'');
  assert.equal(sourceGraphDigest(approvedBusinessSource(workerCheckout,approved.workerSource)),approved.businessCandidate.sourceGraphSha256);
  assert.equal(approved.fxFence.path,'backend/supabase/migrations/20261208005833_fence_standard_fx_worker_game_lifecycle_v1.sql');
  assert.equal(approved.fxFence.ledgerSha256,fxFenceLedgerDigest);
  const source = readFileSync(resolve(workerCheckout,approved.fxFence.path));
  assert.equal(sha256(source),approved.fxFence.rawSha256);
  assert.equal(sha256(source.toString('utf8').replaceAll('\r\n','\n').trim()),approved.fxFence.ledgerSha256);
}

function checkPush(approved, environment, event) {
  const head = git(root,'rev-parse','HEAD');
  assert.equal(environment.GITHUB_ACTIONS,'true');
  assert.equal(environment.GITHUB_WORKFLOW,'Task 04 Protected Clean Staging');
  assert.equal(environment.GITHUB_EVENT_NAME,'push');
  assert.equal(environment.GITHUB_REPOSITORY,approved.repository);
  assert.equal(environment.GITHUB_REPOSITORY_ID,String(approved.repositoryId));
  assert.equal(environment.GITHUB_ACTOR_ID,String(approved.ownerId));
  assert.equal(environment.GITHUB_REF,approved.operationsRef);
  assert.equal(environment.GITHUB_RUN_ATTEMPT,'1');
  assert.match(environment.GITHUB_RUN_ID ?? '',/^[1-9][0-9]*$/u);
  assert.equal(event.repository?.id,approved.repositoryId);
  assert.equal(event.repository?.full_name,approved.repository);
  assert.equal(event.repository?.owner?.id,approved.ownerId);
  assert.equal(event.sender?.id,approved.ownerId);
  assert.equal(event.sender?.type,'User');
  assert.equal(event.ref,approved.operationsRef);
  assert.equal(event.created,false);
  assert.equal(event.deleted,false);
  assert.equal(event.forced,false);
  assert.equal(environment.GITHUB_SHA,head);
  assert.equal(event.after,head);
  assert.equal(event.before,approved.operationsBase);
  assert.equal(event.before,git(root,'show','-s','--format=%P',head));
  assert.deepEqual(git(root,'diff','--name-only',reviewedOperationsBase,previousWorkerOperation).split('\n').sort(),allowedPaths);
  assert.deepEqual(git(root,'diff','--name-only',previousWorkerOperation,readbackRetryOperation).split('\n').sort(),readbackRetryPaths);
  assert.equal(git(root,'merge-base',readbackRetryOperation,diagnosticOperationsBase),readbackRetryOperation);
  assert.deepEqual(git(root,'diff','--name-only',diagnosticOperationsBase,head).split('\n').sort(),diagnosticOperationPaths);
  assert.equal(git(root,'status','--porcelain','--untracked-files=all'),'');
  return head;
}

export async function checkReview({ approved, approvalDigest, head, environment, fetchImpl = fetch }) {
  assert.ok(environment.GH_TOKEN);
  assert.ok(!environment.STAGING_MANAGEMENT_TOKEN && !environment.STAGING_DATABASE_URL &&
    !environment.TASK04_STAGING_BUSINESS_SECRET && !environment.TASK04_STAGING_PUBLISHABLE_KEY);
  const run = environment.GITHUB_RUN_ID;
  const response = await fetchImpl(`https://api.github.com/repos/${approved.repository}/actions/runs/${run}/approvals`,{
    headers:{ Authorization:`Bearer ${environment.GH_TOKEN}`,Accept:'application/vnd.github+json' },
    redirect:'error',signal:AbortSignal.timeout(10_000),
  });
  assert.equal(response.status,200);
  const reviews = (await response.json()).filter(review => review.environments?.some(row =>
    row.id===approved.environment.id && row.name===approved.environment.name));
  assert.equal(reviews.length,1);
  const [review] = reviews;
  assert.equal(review.state,'approved');
  assert.equal(review.user?.type,'User');
  assert.equal(review.user?.id,approved.ownerId);
  assert.equal(review.comment,`task04-clean-staging-v1 ${run} ${head} ${approved.workerSource} ${approvalDigest}`);
}

async function main(environment) {
  const approvalBytes = readFileSync(new URL('./approval.json',import.meta.url));
  const approved = JSON.parse(approvalBytes);
  const event = JSON.parse(readFileSync(environment.GITHUB_EVENT_PATH,'utf8'));
  checkInputs(approved,environment);
  const head = checkPush(approved,environment,event);
  await checkReview({ approved,approvalDigest:sha256(approvalBytes),head,environment });
  appendFileSync(environment.GITHUB_OUTPUT,[
    `reviewed_head=${head}`,
    `project_ref=${approved.projectRef}`,
    `worker_source=${approved.workerSource}`,
    `temporary_business_secret=${approved.temporaryBusinessSecret}`,
  ].join('\n')+'\n');
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    await main(process.env);
    console.log('Verified native staging approval for the immutable Task 04 operation.');
  } catch (error) {
    console.error('Task 04 staging admission failed:',error.message);
    process.exitCode = 1;
  }
}
