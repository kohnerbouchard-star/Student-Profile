// Owner-reviewed one-shot Campaign-only staging authority.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { stageRef } from './packet.mjs';

export const workflow = '.github/workflows/staging-campaign-hold-write.yml';
export const operationPath = 'scripts/operations/staging-campaign-hold-admission/operation.json';
export const detachHead = 'cc070eaad8691f453a1c133a49d47e8bbcf9eb9e';
export const parent = '531cf3cc0851f6e871083454c73de5bb68ed98b1';
export const hostedInstallHead = '4438436e374a20f90ec2a773d3152b9038ac4842';
export const hostedInstallRun = '46251841513';
const hostedInstallJob = 141311680252;
export const repo = 'kohnerbouchard-star/Student-Profile';
export const repoId = 1264495890;
export const owner = 287640607;
export const stagingId = 18428073637;
export const branch = 'chore/staging-suffix-permission-preflight-20261126';
export const ref = 'refs/heads/' + branch;
export const baseline = 'abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312';
export const inverseBlob = '7f46cdd2b27b101c01b383df208ed6ac2086070c';
const priorWorkerDigest = 'b8f4f71163fbf5d313ef1d103c3cc529ab780c6576597e27644d9b5c77646fea';
export const functionId = 'c43e768c-3f46-415d-a99d-816fe876d1dc';
export const runtimeExpectation = Object.freeze({
  slug:'campaign-orchestrator',version:10,deploymentId:stageRef + '_' + functionId + '_10',
  sourceSha256:priorWorkerDigest,verifyJwt:false,importMap:false,verification:'supabase-management-get-v1',
  configSha256:'fcd6598422a7cb6e649ce25df68589b3df74cbd960a4ba30d8a6935a5c6f73a5',
  preservedPackageSha256:'891f341eac79cec5aab2ff4300911cbf8d1f600f53898955bb044f2201304c41',
});
const exactInverseRun = '45768104640';
const inverseJob = 139733840434;
const inverseHead = '2e91c85a5e8b44f0643387724ab7122d43b9213c';
const folder = 'scripts/operations/staging-campaign-hold-admission/';
export const bootstrapPaths = ['authority.mjs','post-detach-lineage.test.mjs'].map(name => folder + name).sort();
export const drainBootstrapPaths = ['authority.mjs','packet.mjs','post-detach-lineage.test.mjs'].map(name => folder + name).sort();
export const sha = value => createHash('sha256').update(value).digest('hex');
const headPattern = /^[a-f0-9]{40}$/;
const runPattern = /^[1-9][0-9]*$/;
function digest(value) {
  assert.equal(typeof value, 'string');
  assert.match(value, /^(?!([a-f0-9])\1{63}$)[a-f0-9]{64}$/);
}
function keys(value, expected) {
  assert(value && typeof value === 'object' && !Array.isArray(value));
  assert.deepEqual(Object.keys(value).sort(), expected.split(' ').sort());
}
function time(value) {
  assert.equal(typeof value, 'string');
  const parsed = Date.parse(value);
  assert.equal(new Date(parsed).toISOString(), value);
  return parsed;
}

export function validateOperation(op, now = Date.now(), historical = false) {
  assert(['install','drain','abort'].includes(op.type));
  keys(op, 'schemaVersion type projectRef scope ledgerSha256 recovery runtime maintenance inverse' +
    (op.type !== 'install' ? ' installHead installRunId heldEpochSha256' : ''));
  assert.equal(op.schemaVersion,1);
  assert.equal(op.projectRef,stageRef);
  assert.equal(op.scope,'campaign-only-pre-suffix');
  assert.equal(op.ledgerSha256,baseline);

  const { maintenance, recovery, runtime, inverse } = op;
  keys(maintenance,'startsAt endsAt approvalEvidenceSha256');
  const start = time(maintenance.startsAt), end = time(maintenance.endsAt);
  assert(start < end);
  if (!historical) assert(start <= now && now < end);
  digest(maintenance.approvalEvidenceSha256);

  keys(recovery,'projectRef archiveSha256 receiptSha256 restoreTargetKind completedAt restoredLedgerSha256 fullArchiveLoad isolated outOfHostedProduction');
  assert.equal(recovery.projectRef,stageRef);
  assert(['isolated-native-supabase-postgres','isolated-supabase-project'].includes(recovery.restoreTargetKind));
  for (const fact of ['fullArchiveLoad','isolated','outOfHostedProduction']) assert.equal(recovery[fact],true);
  assert.equal(recovery.restoredLedgerSha256,baseline);
  assert(time(recovery.completedAt) <= (historical ? end : now));
  assert.equal(recovery.archiveSha256,'88ce1d3d9fbd2b1d0bb7e39de0ea6e624e80f82dc93e188ca3963d3c7cce829e');
  assert.equal(recovery.receiptSha256,'20beca25f483a5f6cc3537169b067df1a4913b9da2475d1fe4897fc1236c06d0');
  assert.equal(recovery.completedAt,'2026-11-27T00:18:10.000Z');
  assert.equal(recovery.restoreTargetKind,'isolated-native-supabase-postgres');

  assert.deepEqual(runtime,runtimeExpectation);

  keys(inverse,'blob testedRunId');
  assert.equal(inverse.blob,inverseBlob);
  assert.equal(inverse.testedRunId,exactInverseRun);
  if (op.type !== 'install') {
    assert.match(op.installHead,headPattern);
    assert.match(op.installRunId,runPattern);
    digest(op.heldEpochSha256);
    if (op.type === 'drain') {
      assert.equal(op.installHead,hostedInstallHead);
      assert.equal(op.installRunId,hostedInstallRun);
      assert(end-start<=30*60_000);
    }
  }
}

export function validateAppend(op, event, git, head) {
  assert.equal(git('show','-s','--format=%P',head),event.before);
  const changes = (base, tip) => git('diff','--name-only',base,tip).split('\n').sort();
  const exactBootstrap = bootstrap => {
    assert.match(bootstrap,headPattern);
    assert.equal(git('show','-s','--format=%P',bootstrap),parent);
    assert.deepEqual(changes(parent,bootstrap),bootstrapPaths);
  };
  if (op.type === 'install') {
    exactBootstrap(event.before);
    assert.deepEqual(changes(event.before,head),[operationPath]);
    return;
  }
  const exactDrainBootstrap = tip => {
    assert.equal(op.installHead,hostedInstallHead);
    assert.equal(op.installRunId,hostedInstallRun);
    assert.match(tip,headPattern);
    assert.equal(git('show','-s','--format=%P',tip),op.installHead);
    assert.deepEqual(changes(op.installHead,tip),drainBootstrapPaths);
  };
  if (op.type === 'drain') exactDrainBootstrap(event.before);
  else if (event.before !== op.installHead) {
    // Preserve the original pre-suffix inverse after this bounded operation,
    // including if its protected job failed before recording the witness.
    const extension = git('show','-s','--format=%P',event.before);
    if (extension === op.installHead) exactDrainBootstrap(event.before);
    else {
      exactDrainBootstrap(extension);
      assert.deepEqual(changes(extension,event.before),[operationPath]);
      const previous=JSON.parse(git('show',event.before + ':' + operationPath));
      validateOperation(previous,Date.now(),true);
      assert.equal(previous.type,'drain');
      for (const field of ['installHead','installRunId','heldEpochSha256']) assert.equal(previous[field],op[field]);
    }
  }
  const bootstrap = git('show','-s','--format=%P',op.installHead);
  exactBootstrap(bootstrap);
  assert.deepEqual(changes(bootstrap,op.installHead),[operationPath]);
  assert.deepEqual(changes(event.before,head),[operationPath]);
  const original = JSON.parse(git('show',op.installHead + ':' + operationPath));
  assert.equal(original.type,'install');
  validateOperation(original,Date.now(),true);
  assert.deepEqual(original.recovery,op.recovery);
  for (const field of ['deploymentId','version','sourceSha256','configSha256','preservedPackageSha256']) {
    assert.equal(original.runtime[field],op.runtime[field]);
  }
}

export function validateDetachRun(run, job) {
  assert.equal(run.id,46227273231);
  assert.equal(run.head_sha,detachHead);
  assert.equal(run.head_branch,branch);
  assert.equal(run.repository?.id,repoId);
  assert.equal(run.actor?.id,owner);
  assert.equal(run.event,'push');
  assert.equal(run.run_attempt,1);
  assert.equal(run.path,'.github/workflows/staging-business-attachment.yml');
  assert.equal(run.status,'completed');
  assert.equal(run.conclusion,'success');
  assert.equal(job.id,141235122562);
  assert.equal(job.run_id,run.id);
  assert.equal(job.head_sha,detachHead);
  assert.equal(job.name,'operate');
  assert.equal(job.status,'completed');
  assert.equal(job.conclusion,'success');
  for (const name of ['Verify native staging owner approval and exact evidence','Apply one open Business attachment phase']) {
    assert(job.steps?.some(step=>step.name===name&&step.conclusion==='success'));
  }
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.keys(value).sort().map(key => [key, sortKeys(value[key])]));
  return value;
}

function approvalComment({ head, workflowSha256, runId, environment, branch, rules, branchPolicies }) {
  assert.match(head, /^[a-f0-9]{40}$/);
  assert.match(workflowSha256, /^[a-f0-9]{64}$/);
  assert.match(runId, /^[1-9][0-9]*$/);
  assert.equal(environment.id, stagingId);
  assert.equal(environment.name, 'staging');
  const policy = environment.deployment_branch_policy;
  assert.equal(policy?.protected_branches, false);
  assert.equal(policy.custom_branch_policies, true);
  const branchName = ref.slice('refs/heads/'.length);
  assert.equal(branch.name, branchName);
  assert.equal(branchPolicies?.total_count, 3);
  const entries = branchPolicies.branch_policies;
  assert(Array.isArray(entries) && entries.length === 3);
  assert(entries.every(entry => entry?.type === 'branch' && Number.isSafeInteger(entry.id) && entry.id > 0));
  assert.equal(new Set(entries.map(entry => entry.id)).size, 3);
  const allowedBranches = [branchName, 'main', 'release/candidate'];
  assert.deepEqual(entries.map(entry => entry.name).sort(), allowedBranches);
  const selectedBranches = allowedBranches.map(name => {
    const { id, type } = entries.find(entry => entry.name === name);
    return { id, name, type };
  });
  assert.equal(branch.commit?.sha, head);
  assert.equal(branch.protected, true);
  assert(Array.isArray(rules));
  const reviewers = environment.protection_rules.filter(rule => rule.type === 'required_reviewers');
  assert.equal(reviewers.length, 1);
  assert.equal(reviewers[0].prevent_self_review, false);
  assert(reviewers[0].reviewers.some(row => row.type === 'User' && row.reviewer?.id === owner));
  const policySha256 = sha(JSON.stringify(sortKeys({
    environmentId: environment.id, branchName: branch.name, protected: branch.protected,
    branchProtection: branch.protection, activeRules: rules, policy, selectedBranches,
    adminBypass: environment.can_admins_bypass,
    environmentRules: environment.protection_rules.map(rule => ({
      id: rule.id, type: rule.type, wait: rule.wait_timer, preventSelfReview: rule.prevent_self_review,
      reviewers: rule.reviewers?.map(row => [row.type, row.reviewer?.id]),
    })),
  })));
  // The owner records this exact line only after the independent operator reviews these facts.
  return [ 'econovaria-staging-preflight-root-reviewed-v1', runId, head, workflowSha256, policySha256 ].join(' ');
}

export function campaignWriteComment({ op, operationSha256, ...facts }) {
  const base = approvalComment(facts).replace('econovaria-staging-preflight-root-reviewed-v1',
    'econovaria-staging-campaign-write-owner-reviewed-v2');
  return [base,stageRef,op.type,operationSha256,op.recovery.receiptSha256,op.maintenance.approvalEvidenceSha256,
    op.runtime.verification].join(' ');
}

export async function verifyReview({ op, bytes, head, env, root }) {
  const runId = env.GITHUB_RUN_ID;
  assert.match(runId,runPattern);
  assert(env.GH_TOKEN && !env.STAGING_DATABASE_URL);
  const branchPath = encodeURIComponent(branch);
  const selected = 'environments/staging/deployment-branch-policies?per_page=100&page=1';
  const get = async path => {
    const headers = { Authorization:'Bearer ' + env.GH_TOKEN, Accept:'application/vnd.github+json' };
    if (path === selected) headers['X-GitHub-Api-Version'] = '2026-03-10';
    const response = await fetch('https://api.github.com/repos/' + repo + '/' + path,
      { headers, redirect:'error', signal:AbortSignal.timeout(8000) });
    assert.equal(response.status,200);
    if (path === selected) assert.equal(response.headers.get('link'),null);
    return response.json();
  };
  const [environment, liveBranch, rules, branchPolicies, reviews, qualification, job, prior, detachRun, detachJob, installOperate] = await Promise.all([
    get('environments/staging'),get('branches/' + branchPath),get('rules/branches/' + branchPath),
    get(selected),get('actions/runs/' + runId + '/approvals'),
    get('actions/runs/' + exactInverseRun),get('actions/jobs/' + inverseJob),
    op.type !== 'install' ? get('actions/runs/' + op.installRunId) : null,
    get('actions/runs/46227273231'), get('actions/jobs/141235122562'), op.type === 'drain' ? get('actions/jobs/' + hostedInstallJob) : null,
  ]);
  validateDetachRun(detachRun,detachJob);
  assert.equal(qualification.id,Number(exactInverseRun));
  assert.equal(qualification.head_sha,inverseHead);
  assert.equal(qualification.repository?.id,repoId);
  assert.equal(qualification.status,'completed');
  assert.equal(qualification.conclusion,'success');
  assert.equal(job.id,inverseJob);
  assert.equal(job.run_id,Number(exactInverseRun));
  assert.equal(job.head_sha,inverseHead);
  assert.equal(job.status,'completed');
  assert.equal(job.conclusion,'success');
  assert(job.steps?.some(step => step.name === 'Test the fenced Campaign worker with isolated disposable PostgREST' &&
    step.conclusion === 'success'));
  if (prior) {
    assert.equal(prior.id,Number(op.installRunId));
    assert.equal(prior.head_sha,op.installHead);
    assert.equal(prior.head_branch,branch);
    assert.equal(prior.repository?.id,repoId);
    assert.equal(prior.path,workflow);
    assert.equal(prior.actor?.id,owner);
    assert.equal(prior.event,'push');
    assert.equal(prior.run_attempt,1);
    assert.equal(prior.status,'completed');
    assert(['success','failure','cancelled','timed_out'].includes(prior.conclusion));
  }
  if (op.type === 'drain') {
    assert.equal(prior.conclusion,'success');
    assert.equal(installOperate.id,hostedInstallJob);
    assert.equal(installOperate.run_id,prior.id);
    assert.equal(installOperate.head_sha,op.installHead);
    assert.equal(installOperate.name,'operate');
    assert.equal(installOperate.conclusion,'success');
    for (const name of ['Verify native owner approval for exact evidence and operation','Run the exact staging Campaign operation'])
      assert(installOperate.steps?.some(step=>step.name===name&&step.conclusion==='success'));
  }
  const comment = campaignWriteComment({ op, operationSha256:sha(bytes), head, runId, environment,
    branch:liveBranch, rules, branchPolicies, workflowSha256:sha(readFileSync(root + workflow)) });
  const staging = reviews.filter(review => review.environments?.some(e => e.id === stagingId && e.name === 'staging'));
  assert.equal(staging.length,1);
  const [review] = staging;
  assert.equal(review.state,'approved');
  assert.equal(review.user?.id,owner);
  assert.equal(review.user?.type,'User');
  assert.equal(review.comment,comment);
}
