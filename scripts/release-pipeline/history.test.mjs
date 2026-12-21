import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import { digest } from './common.mjs';
import { main, receiptStoppedBeforeMutation, resolveReleaseHistory } from './cli.mjs';
import { executeRelease } from './orchestrator.mjs';
import { priorDeployment, requirePreparationDispatch, requirePreparationPlan, verifyPreparationPublication } from './preparation.mjs';
import { openStagingController } from './staging-controller.mjs';
import { createIngress } from './ingress.mjs';
import { randomBytes } from 'node:crypto';
import { createGitHub, selectTrustedArtifact } from './github.mjs';
import { continuationAttemptIdentity, validateContinuationEvidence } from './continuation.mjs';
import { discoverMigrations, planMigrations } from './migrations.mjs';
import { newReceipt, PHASES, sealReceipt, validateReceipt } from './receipts.mjs';

const repository = { id: configuration.repository.id, full_name: configuration.repository.fullName };
const baseTime = Date.now() - 3_600_000;
const iso = seconds => new Date(baseTime + seconds * 1000).toISOString();
const root = fileURLToPath(new URL('../../', import.meta.url));
const realMigrations = discoverMigrations(root);
const projectRef = configuration.environments.staging.supabase.projectRef;
const provenance = JSON.parse(readFileSync(new URL('../../config/release/ledger-baseline.json', import.meta.url), 'utf8'));
const stored = (row, sha = row.sha256, count = 1) => ({ version: row.version, name: row.name, statementCount: count, statementSha256: sha });
const rows = new Map(realMigrations.map(row => [row.version, stored(row)]));
for (const row of provenance.postCutoff.aliases) rows.set(row.canonicalVersion,
  stored({ ...row, version: row.canonicalVersion }, row.stagingStatementSha256, row.stagingStatementCount));
for (const row of provenance.postCutoff.forwardMigrations) rows.set(row.version, stored(row, row.stagingStatementSha256));
const savedPlan = planMigrations({ root, environment: 'staging', projectRef, ledger: { projectRef, migrations: [...rows.values()] } });
const names = {
  staging: { workflow: 'deploy-staging.yml', job: 'Apply, deploy, and verify staging',
    source: 'Build immutable merged source candidate',
    step: 'Require same-source CI, apply forward migrations, deploy runtime, and accept staging' },
  production: { workflow: 'promote-production.yml', job: 'Approve and promote the staging-qualified source',
    source: 'Verify staging run provenance before accepting artifacts',
    step: 'Apply the accepted manifest and publish only after production verification' },
};
function manifest(source = 'a'.repeat(40), migrations = [{ version: '20261214000000', sha256: 'c'.repeat(64) }]) {
  const content = { schemaVersion: 1, kind: 'econovaria-release-candidate', repository: configuration.repository,
    source: { commit: source, tree: 'b'.repeat(40) }, configuration: { sha256: digest(configuration) },
    migrations,
    artifacts: { web: { sha256: 'd'.repeat(64), files: [] }, edge: { sha256: 'e'.repeat(64), functions: [] } } };
  const candidateSha256 = digest(content);
  return { ...content, candidateSha256, id: `release-${source.slice(0, 12)}-${candidateSha256.slice(0, 16)}`, createdAt: iso(0) };
}
function attempt({ id = 100, runAttempt = 1, environment = 'staging', recovery = false, start = 100,
  conclusion = 'failure', phase = 'preflight', changes = {}, source, workflowSource, evidence = true, jobState = 'started' } = {}) {
  const candidate = manifest(source);
  const active = conclusion === null;
  const run = { id, run_attempt: runAttempt, repository, head_repository: repository,
    head_branch: 'main', head_sha: workflowSource ?? candidate.source.commit,
    path: `.github/workflows/${recovery ? 'release-recovery.yml' : names[environment].workflow}`,
    event: recovery || environment === 'production' ? 'workflow_dispatch' : 'push',
    status: active ? 'in_progress' : 'completed', conclusion, run_started_at: iso(start - 30), updated_at: iso(start + 70) };
  const value = newReceipt({ environment, operation: recovery ? 'recover' : environment, manifest: candidate,
    configuration, runId: id, runAttempt, now: new Date(iso(start + 1)) });
  Object.assign(value, { status: conclusion === 'success' ? 'completed' : 'failed', phase, failedAt: iso(start + 59) }, changes);
  if (conclusion === 'success') {
    Object.assign(value, { status: 'completed', phase: 'resume', completedAt: iso(start + 59), published: true });
    value.steps = Object.fromEntries(PHASES.map(name => [name, { status: 'verified' }]));
    value.steps.acceptance = { status: 'verified', player: 'passed', staff: 'passed' };
  }
  const artifact = { id: id * 100 + runAttempt, name: `econovaria-${environment}-release-${runAttempt}`,
    digest: `sha256:${'f'.repeat(64)}`, expired: false, size_in_bytes: 100,
    created_at: iso(start + 65), expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    workflow_run: { id, head_sha: run.head_sha, repository_id: repository.id, head_repository_id: repository.id } };
  const job = { id: id * 1000 + runAttempt, run_id: id, run_attempt: runAttempt, head_sha: run.head_sha,
    name: recovery ? `Approve compatible ${environment} runtime recovery` : names[environment].job,
    status: active ? 'in_progress' : 'completed', conclusion, started_at: iso(start - 10),
    steps: [{ name: recovery ? 'Require compatible predecessor and preserve the live schema' : names[environment].step,
      status: active ? 'in_progress' : 'completed', conclusion, started_at: iso(start), completed_at: active ? null : iso(start + 60) }] };
  if (jobState === 'skipped') Object.assign(job.steps[0], { conclusion: 'skipped', started_at: null, completed_at: null });
  if (jobState === 'queued') {
    Object.assign(job, { status: 'queued', conclusion: null, started_at: null });
    Object.assign(job.steps[0], { status: 'queued', conclusion: null, started_at: null, completed_at: null });
  }
  return { run, jobs: [job], artifacts: evidence ? [artifact] : [], bundle: { 'manifest.json': candidate, 'receipt.json': sealReceipt(value) } };
}
function continuable(entry, { hold = true, checkpointOnly = false, risk } = {}) {
  const candidate = manifest(entry.run.head_sha, realMigrations);
  entry.bundle['manifest.json'] = candidate;
  const receipt = { ...entry.bundle['receipt.json'], releaseId: candidate.id, candidateSha256: candidate.candidateSha256,
    risk: risk ?? { class: hold ? 'C' : 'A', requiresMaintenance: hold, requiredWorkers: [], affectedCallers: [] } };
  receipt.steps.preflight = { status: 'verified', planSha256: savedPlan.planSha256,
    beforeLedgerSha256: savedPlan.beforeLedgerSha256, afterLedgerSha256: savedPlan.afterLedgerSha256 };
  entry.bundle['migration-plan.json'] = structuredClone(savedPlan);
  if (hold) {
    const jobs = [true, false].map((active, index) => ({ jobId: index + 1, jobName: `fixture-${index}`,
      active, schedule: '* * * * *', commandSha256: digest({ command: index }), identitySha256: digest({ job: index }) }));
    const snapshot = { schemaVersion: 1, kind: 'release-worker-maintenance', status: 'held', environment: 'staging', projectRef,
      sourceCommit: candidate.source.commit, releaseId: candidate.id, jobs, priorStateSha256: digest(jobs),
      capturedAt: receipt.startedAt, heldAt: receipt.startedAt, containsSecretValues: false };
    entry.bundle[`maintenance-staging-${candidate.id}.json`] = snapshot;
    if (!checkpointOnly) receipt.maintenanceHold = snapshot;
  }
  entry.bundle['receipt.json'] = sealReceipt(receipt);
  return entry;
}
function evidenceOf(entry) {
  const candidate = entry.bundle['manifest.json'];
  return { manifest: candidate, receipt: entry.bundle['receipt.json'], plan: entry.bundle['migration-plan.json'],
    hold: entry.bundle[`maintenance-staging-${candidate.id}.json`] ?? entry.bundle['receipt.json'].maintenanceHold ?? null,
    inheritedHold: entry.bundle['receipt.json'].inheritedMaintenanceHold ?? null,
    origin: { run: entry.run, artifact: selectTrustedArtifact(entry.artifacts, { runInfo: entry.run, kind: 'staging' }) } };
}
const referenceOf = entry => continuationAttemptIdentity(evidenceOf(entry));
function lineageFor(chain, baseline = null) {
  const first = evidenceOf(chain[0]);
  const anchor = chain.find(entry => evidenceOf(entry).hold?.kind === 'release-worker-maintenance');
  const holdAnchor = anchor ? { ...referenceOf(anchor), originalHoldSha256: digest(evidenceOf(anchor).hold) } : null;
  return { schemaVersion: 1, kind: 'econovaria-release-continuation',
    root: { ...referenceOf(chain[0]), originalHoldSha256: first.hold ? digest(first.hold) : null }, holdAnchor,
    selected: referenceOf(chain.at(-1)), resolvedAttempts: chain.map(referenceOf), baseline: baseline ? referenceOf(baseline) : null };
}
function adopt(entry, chain, baseline = null, { beforeAdoption = false } = {}) {
  const original = evidenceOf(chain.find(item => evidenceOf(item).hold?.kind === 'release-worker-maintenance'));
  const lineage = lineageFor(chain, baseline);
  const current = evidenceOf(entry);
  const proof = validateContinuationEvidence({ manifest: current.manifest, failedEvidence: evidenceOf(chain.at(-1)),
    rootEvidence: evidenceOf(chain[0]), holdEvidence: original, lineage, configuration, environment: 'staging' });
  const receipt = { ...entry.bundle['receipt.json'], continuation: lineage, continuationProof: proof };
  const snapshot = { ...original.hold, kind: 'release-worker-maintenance-adopted', releaseId: current.manifest.id,
    sourceCommit: current.manifest.source.commit, originalHold: original.hold,
    originalHoldSha256: digest(original.hold), continuation: proof };
  if (beforeAdoption) {
    delete receipt.maintenanceHold;
    delete entry.bundle[`maintenance-staging-${current.manifest.id}.json`];
    receipt.inheritedMaintenanceHold = evidenceOf(chain.at(-1)).hold;
  } else {
    receipt.maintenanceHold = snapshot;
    entry.bundle[`maintenance-staging-${current.manifest.id}.json`] = snapshot;
  }
  entry.bundle['receipt.json'] = sealReceipt(receipt);
  return entry;
}
async function fixture(t, entries, { environment = 'staging', currentRunId = 999, currentRunAttempt = 1, rejectAncestry } = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'econovaria-history-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const current = attempt({ id: currentRunId, runAttempt: currentRunAttempt, environment, start: 1200, conclusion: null });
  const all = [...entries, current];
  const latest = new Map();
  for (const entry of all) {
    if (!latest.has(entry.run.id) || latest.get(entry.run.id).run.run_attempt < entry.run.run_attempt) latest.set(entry.run.id, entry);
  }
  const requests = []; const downloads = [];
  const github = createGitHub({ configuration, token: 'fixture-only',
    fetchImpl: async address => {
      const url = new URL(address); requests.push(url.pathname);
      const suffix = url.pathname.replace(`/repos/${configuration.repository.fullName}`, '');
      let result;
      let match;
      if (suffix.startsWith('/compare/')) result = { status: rejectAncestry && suffix.endsWith(`...${rejectAncestry}`) ? 'diverged' : 'ahead',
        merge_base_commit: { sha: suffix.slice('/compare/'.length).split('...')[0] } };
      else if ((match = suffix.match(/^\/actions\/workflows\/([^/]+)\/runs$/u)))
        result = { workflow_runs: [...latest.values()].filter(entry => entry.run.path === `.github/workflows/${match[1]}`).map(entry => entry.run) };
      else if ((match = suffix.match(/^\/actions\/runs\/(\d+)\/attempts\/(\d+)\/jobs$/u)))
        result = { jobs: all.find(entry => entry.run.id === Number(match[1]) && entry.run.run_attempt === Number(match[2]))?.jobs ?? [] };
      else if ((match = suffix.match(/^\/actions\/runs\/(\d+)\/attempts\/(\d+)$/u)))
        result = all.find(entry => entry.run.id === Number(match[1]) && entry.run.run_attempt === Number(match[2]))?.run;
      else if ((match = suffix.match(/^\/actions\/runs\/(\d+)\/artifacts$/u)))
        result = { artifacts: all.filter(entry => entry.run.id === Number(match[1])).flatMap(entry => entry.artifacts) };
      else if ((match = suffix.match(/^\/actions\/runs\/(\d+)$/u))) result = latest.get(Number(match[1]))?.run;
      else assert.fail(`Unexpected GitHub history resource: ${suffix}`);
      assert(result, `Missing history fixture for ${suffix}`);
      return new Response(JSON.stringify(result));
    },
    execute: async (command, args) => {
      assert.equal(command, 'gh'); assert.equal(args[0], 'run'); assert.equal(args[1], 'download');
      const name = args[args.indexOf('--name') + 1];
      const target = args[args.indexOf('--dir') + 1];
      downloads.push({ runId: Number(args[2]), name });
      const entry = all.find(item => item.run.id === Number(args[2]) && item.artifacts.some(artifact => artifact.name === name));
      assert(entry); await mkdir(target, { recursive: true });
      for (const [file, value] of Object.entries(entry.bundle)) await writeFile(path.join(target, file), `${JSON.stringify(value)}\n`);
    } });
  return { requests, downloads, resolve: options => resolveReleaseHistory({ github, configuration, environment, directory, currentRunId, currentRunAttempt, ...options }) };
}
const blocked = error => error.code === 'RELEASE_HISTORY_UNRESOLVED';

test('normal release selects authenticated qualification and allows genuine preflight failures', async t => {
  const previous = attempt({ id: 100, conclusion: 'success' });
  const failure = attempt({ id: 200, start: 300 });
  const harness = await fixture(t, [previous, failure]);
  const result = await harness.resolve();
  assert.equal(result.previous.origin.run.id, 100);
  assert.equal(result.history.status, 'verified');
  assert(harness.requests.some(value => value.endsWith('/actions/runs/200/attempts/1')));
  assert.deepEqual(harness.downloads.map(item => item.runId).sort(), [100, 200]);
});

test('held workers, attempted/applied/uncertain SQL, and publication uncertainty block later releases', async t => {
  const cases = [
    { maintenanceHold: { kind: 'release-worker-maintenance' } },
    { databaseWriteAttempted: true }, { databaseApplied: true }, { databaseCommitUncertain: true },
    { published: true }, { runtimeMutationAttempted: true }, { recoveryRequired: true },
    { originAdmission: { status: 'verified' } },
  ];
  for (const changes of cases) await t.test(Object.keys(changes)[0], async child => {
    const harness = await fixture(child, [attempt({ id: 100, conclusion: 'success' }), attempt({ id: 200, start: 300, changes })]);
    await assert.rejects(harness.resolve(), error => blocked(error) && error.history.unresolved[0].runId === 200);
  });
});

test('interruption checkpoints in every possible mutation phase block even before catch flags were saved', async t => {
  for (const phase of ['maintenance', 'database', 'schema', 'edge', 'web', 'origins', 'runtime', 'acceptance', 'publication', 'resume'])
    await t.test(phase, async child => {
      const harness = await fixture(child, [attempt({ id: 200, start: 300, conclusion: 'cancelled', phase, changes: { status: 'running' } })]);
      await assert.rejects(harness.resolve(), blocked);
    });
});

test('a rerun cannot hide an earlier failed attempt of the same workflow run', async t => {
  const failed = attempt({ id: 999, runAttempt: 1, start: 300, phase: 'maintenance', changes: { maintenanceHold: { originalState: 'active' } } });
  const harness = await fixture(t, [attempt({ id: 100, conclusion: 'success' }), failed], { currentRunAttempt: 2 });
  await assert.rejects(harness.resolve(), error => blocked(error) && error.history.unresolved.some(item => item.runId === 999 && item.runAttempt === 1));
  assert(harness.downloads.some(item => item.name === 'econovaria-staging-release-1' && item.runId === 999));
  assert(harness.requests.filter(value => value.endsWith('/actions/runs/999/attempts/1')).length >= 2,
    'Download must reauthenticate the exact historical attempt, not the current rerun.');
});

test('a qualified earlier attempt of the current run remains the predecessor during a rerun', async t => {
  const harness = await fixture(t, [attempt({ id: 999, runAttempt: 1, conclusion: 'success', start: 300 })], { currentRunAttempt: 2 });
  const result = await harness.resolve();
  assert.equal(result.previous.origin.run.id, 999);
  assert.equal(result.previous.origin.run.run_attempt, 1);
});

test('rerunning a lower run ID after a qualified higher ID is still a newer unresolved attempt', async t => {
  const harness = await fixture(t, [attempt({ id: 200, conclusion: 'success', start: 100 }),
    attempt({ id: 100, runAttempt: 1, start: 10 }), attempt({ id: 100, runAttempt: 2, start: 500, phase: 'database' })]);
  await assert.rejects(harness.resolve(), error => blocked(error) && error.history.unresolved.some(item => item.runId === 100 && item.runAttempt === 2));
});

test('missing, expired, unreadable, or identity-mismatched mutation evidence fails closed', async t => {
  const variants = {
    missing: entry => { entry.artifacts = []; },
    expired: entry => { entry.artifacts[0].expired = true; },
    unreadable: entry => { delete entry.bundle['receipt.json']; },
    attempt: entry => { entry.bundle['receipt.json'] = sealReceipt({ ...entry.bundle['receipt.json'], runAttempt: 7 }); },
    environment: entry => { entry.bundle['receipt.json'] = sealReceipt({ ...entry.bundle['receipt.json'], environment: 'production' }); },
    source: entry => { entry.bundle['receipt.json'] = sealReceipt({ ...entry.bundle['receipt.json'], sourceCommit: 'f'.repeat(40) }); },
    digest: entry => { entry.bundle['receipt.json'].databaseWriteAttempted = true; },
    operation: entry => { entry.bundle['receipt.json'] = sealReceipt({ ...entry.bundle['receipt.json'], operation: 'recover' }); },
  };
  for (const [name, mutate] of Object.entries(variants)) await t.test(name, async child => {
    const failed = attempt({ id: 200, start: 300, phase: 'maintenance' }); mutate(failed);
    const harness = await fixture(child, [attempt({ id: 100, conclusion: 'success' }), failed]);
    await assert.rejects(harness.resolve(), blocked);
  });
});

test('queued/pre-operation failures are harmless, but active or cancelled operations without proof block', async t => {
  for (const state of ['queued', 'skipped']) await t.test(state, async child => {
    const pending = attempt({ id: 200, start: 300, conclusion: state === 'queued' ? null : 'failure', evidence: false, jobState: state });
    const harness = await fixture(child, [pending]);
    assert.equal((await harness.resolve()).history.status, 'verified');
    assert.equal(harness.downloads.length, 0);
  });
  for (const conclusion of [null, 'cancelled']) await t.test(String(conclusion), async child => {
    const harness = await fixture(child, [attempt({ id: 200, start: 300, conclusion, evidence: false })]);
    await assert.rejects(harness.resolve(), blocked);
  });
  await t.test('active attempt with missing job state', async child => {
    const active = attempt({ id: 200, start: 300, conclusion: null, evidence: false });
    active.jobs = [];
    const harness = await fixture(child, [active]);
    await assert.rejects(harness.resolve(), blocked);
  });
  await t.test('source prerequisite failed', async child => {
    const failure = attempt({ id: 200, start: 300, evidence: false });
    failure.jobs[0].name = names.staging.source;
    const harness = await fixture(child, [failure]);
    assert.equal((await harness.resolve()).history.status, 'verified');
  });
});

test('qualified recovery becomes the new state and resolves older completed mutation history', async t => {
  const failure = attempt({ id: 200, start: 300, phase: 'maintenance', evidence: false });
  const recovery = attempt({ id: 300, start: 600, recovery: true, conclusion: 'success',
    source: 'a'.repeat(40), workflowSource: 'b'.repeat(40) });
  const harness = await fixture(t, [failure, recovery]);
  const result = await harness.resolve();
  assert.equal(result.previous.origin.run.id, 300);
  assert.equal(result.previous.manifest.source.commit, 'a'.repeat(40));
  assert.deepEqual(harness.downloads.map(item => item.runId), [300]);
});

test('a still-active older operation and an overlapping completed mutation cannot be hidden by a newer success', async t => {
  for (const active of [true, false]) await t.test(active ? 'active' : 'overlap', async child => {
    const failure = attempt({ id: 200, start: 300, phase: 'maintenance', evidence: false, conclusion: active ? null : 'failure' });
    failure.run.updated_at = iso(1000);
    if (!active) failure.jobs[0].steps[0].completed_at = iso(900);
    const harness = await fixture(child, [failure, attempt({ id: 300, start: 600, conclusion: 'success' })]);
    await assert.rejects(harness.resolve(), blocked);
  });
});

test('a delayed artifact upload from an older finished operation is superseded by a fully qualified newer state', async t => {
  const failure = attempt({ id: 200, start: 300, phase: 'database', evidence: false });
  failure.run.updated_at = iso(900);
  const harness = await fixture(t, [failure, attempt({ id: 300, start: 600, conclusion: 'success' })]);
  assert.equal((await harness.resolve()).previous.origin.run.id, 300);
});

test('other environment recovery does not block this environment', async t => {
  const other = attempt({ id: 200, start: 300, environment: 'production', recovery: true, phase: 'publication' });
  other.jobs.push({ ...other.jobs[0], id: 200002, name: 'Approve compatible staging runtime recovery',
    status: 'completed', conclusion: 'skipped', steps: [] });
  const harness = await fixture(t, [other]);
  assert.equal((await harness.resolve()).history.status, 'verified');
  assert.equal(harness.downloads.length, 0);
});

test('production applies the same fail-closed history gate', async t => {
  const harness = await fixture(t, [attempt({ id: 100, environment: 'production', conclusion: 'success' }),
    attempt({ id: 200, start: 300, environment: 'production', phase: 'origins', changes: { status: 'running' } })], { environment: 'production' });
  await assert.rejects(harness.resolve(), blocked);
});

test('an explicit exact-attempt continuation authenticates its plan and phase checkpoint without discarding original flags', async t => {
  const failed = continuable(attempt({ id: 200, runAttempt: 2, start: 300, phase: 'maintenance', conclusion: 'cancelled', changes: { status: 'running' } }), { checkpointOnly: true });
  const earlier = attempt({ id: 200, runAttempt: 1, start: 200, jobState: 'skipped', evidence: false });
  const harness = await fixture(t, [earlier, failed]);
  const result = await harness.resolve({ manifest: failed.bundle['manifest.json'], continueFromRun: '200', continueFromAttempt: '2' });
  assert.equal(result.history.status, 'verified');
  assert.equal(result.continuation.proof.mode, 'same-candidate');
  assert.equal(result.continuation.selected.origin.run.run_attempt, 2);
  assert.deepEqual(result.continuation.root.hold.jobs.map(job => job.active), [true, false]);
  assert.equal(result.continuation.selected.receipt.maintenanceHold, undefined);
  assert.equal(result.continuation.lineage.holdAnchor.originalHoldSha256, digest(result.continuation.root.hold));
  assert.deepEqual(result.continuation.lineage.resolvedAttempts, [referenceOf(failed)]);
});

test('forward continuation requires merged ancestry and preserves the complete immutable migration prefix', async t => {
  const failed = continuable(attempt({ id: 200, start: 300, phase: 'edge' }));
  const version = String(BigInt(realMigrations.at(-1).version) + 1n);
  const appended = { version, name: 'forward_fix', path: `backend/supabase/migrations/${version}_forward_fix.sql`, sha256: '7'.repeat(64) };
  const candidate = manifest('b'.repeat(40), [...realMigrations, appended]);
  const harness = await fixture(t, [failed]);
  const result = await harness.resolve({ manifest: candidate, continueFromRun: '200', continueFromAttempt: '1' });
  assert.equal(result.continuation.proof.mode, 'forward');
  assert.deepEqual(result.continuation.proof.migrationPrefix.appendedVersions, [appended.version]);
  assert(harness.requests.some(value => value.endsWith(`/compare/${failed.run.head_sha}...${candidate.source.commit}`)));
  const divergent = await fixture(t, [failed], { rejectAncestry: candidate.source.commit });
  await assert.rejects(divergent.resolve({ manifest: candidate, continueFromRun: '200', continueFromAttempt: '1' }),
    error => error.code === 'CONTINUATION_SOURCE_ANCESTRY');
});

test('explicit continuation cannot dismiss an unrelated failed, active, or missing-evidence attempt', async t => {
  for (const issue of ['failed', 'active', 'missing']) await t.test(issue, async child => {
    const failed = continuable(attempt({ id: 200, start: 300, phase: 'edge' }));
    const unrelated = attempt({ id: 250, start: 500, phase: 'database',
      conclusion: issue === 'active' ? null : 'failure', evidence: issue !== 'missing' });
    const harness = await fixture(child, [failed, unrelated]);
    await assert.rejects(harness.resolve({ manifest: failed.bundle['manifest.json'], continueFromRun: '200', continueFromAttempt: '1' }),
      error => blocked(error) && error.history.unresolved.some(item => item.runId === 250));
  });
});

test('planless and altered plan selections cannot turn continuation into a bypass', async t => {
  for (const issue of ['missing', 'changed', 'wrong-receipt']) await t.test(issue, async child => {
    const failed = continuable(attempt({ id: 200, start: 300, phase: 'database' }));
    if (issue === 'missing') delete failed.bundle['migration-plan.json'];
    if (issue === 'changed') failed.bundle['migration-plan.json'].beforeLedgerSha256 = '0'.repeat(64);
    if (issue === 'wrong-receipt') {
      failed.bundle['receipt.json'].steps.preflight.planSha256 = '0'.repeat(64);
      failed.bundle['receipt.json'] = sealReceipt(failed.bundle['receipt.json']);
    }
    const harness = await fixture(child, [failed]);
    await assert.rejects(harness.resolve({ manifest: failed.bundle['manifest.json'], continueFromRun: '200', continueFromAttempt: '1' }));
  });
});

test('continued retries authenticate every exact preceding attempt and preserve the original hold', async t => {
  const first = continuable(attempt({ id: 200, start: 300, phase: 'edge' }));
  const second = adopt(continuable(attempt({ id: 300, start: 500, phase: 'origins', source: 'b'.repeat(40) })), [first]);
  const harness = await fixture(t, [first, second]);
  const result = await harness.resolve({ manifest: manifest('c'.repeat(40), realMigrations), continueFromRun: '300', continueFromAttempt: '1' });
  assert.deepEqual(result.continuation.lineage.resolvedAttempts, [referenceOf(first), referenceOf(second)]);
  assert.equal(result.continuation.lineage.root.originalHoldSha256, digest(evidenceOf(first).hold));
  assert.equal(result.continuation.selected.hold.kind, 'release-worker-maintenance-adopted');
  assert.equal(result.continuation.holdAnchor.origin.run.id, 200);
  assert.deepEqual(result.continuation.selected.hold.originalHold.jobs.map(job => job.active), [true, false]);
});

test('interruption before hold adoption preserves an inherited checkpoint and exact continuation proof', async t => {
  const first = continuable(attempt({ id: 200, start: 300, phase: 'edge' }));
  const second = adopt(continuable(attempt({ id: 300, start: 500, phase: 'maintenance', source: 'b'.repeat(40), changes: { status: 'running' } })), [first], null, { beforeAdoption: true });
  const harness = await fixture(t, [first, second]);
  const result = await harness.resolve({ manifest: second.bundle['manifest.json'], continueFromRun: '300', continueFromAttempt: '1' });
  assert.equal(result.continuation.selected.hold, null);
  assert.equal(result.continuation.proof.failed.maintenanceHoldKind, 'inherited');
  assert.equal(result.continuation.proof.failed.maintenanceHoldSha256, digest(evidenceOf(first).hold));
});

test('an explicitly qualified continuation resolves only its declared failure chain back to its baseline', async t => {
  for (const unrelated of [false, true]) await t.test(unrelated ? 'unrelated failure remains blocked' : 'declared chain is resolved', async child => {
    const baseline = attempt({ id: 100, start: 100, conclusion: 'success', source: '9'.repeat(40) });
    const failed = continuable(attempt({ id: 200, start: 300, phase: 'edge' }));
    const successful = attempt({ id: 300, start: 600, conclusion: 'success', source: 'b'.repeat(40) });
    const candidate = manifest(successful.run.head_sha, realMigrations);
    const lineage = lineageFor([failed], baseline);
    const proof = validateContinuationEvidence({ manifest: candidate, failedEvidence: evidenceOf(failed),
      rootEvidence: evidenceOf(failed), holdEvidence: evidenceOf(failed), lineage, configuration, environment: 'staging' });
    successful.bundle['manifest.json'] = candidate;
    successful.bundle['receipt.json'] = sealReceipt({ ...successful.bundle['receipt.json'], releaseId: candidate.id,
      candidateSha256: candidate.candidateSha256, continuation: lineage, continuationProof: proof });
    const entries = [baseline, failed, successful];
    if (unrelated) entries.push(attempt({ id: 150, start: 250, phase: 'publication' }));
    const harness = await fixture(child, entries);
    if (unrelated) await assert.rejects(harness.resolve(), error => blocked(error) && error.history.unresolved.some(item => item.runId === 150));
    else {
      const result = await harness.resolve();
      assert.equal(result.previous.origin.run.id, 300);
      assert.equal(result.continuation, null);
    }
  });
});

test('a later first hold has its own authenticated anchor while the original failure root remains unchanged', async t => {
  const first = continuable(attempt({ id: 200, start: 300, phase: 'web' }), { hold: false });
  const second = continuable(attempt({ id: 300, start: 500, phase: 'edge', source: 'b'.repeat(40) }));
  const firstLineage = lineageFor([first]);
  const firstProof = validateContinuationEvidence({ manifest: second.bundle['manifest.json'], failedEvidence: evidenceOf(first),
    rootEvidence: evidenceOf(first), lineage: firstLineage, configuration, environment: 'staging' });
  second.bundle['receipt.json'] = sealReceipt({ ...second.bundle['receipt.json'], continuation: firstLineage, continuationProof: firstProof });
  const third = adopt(continuable(attempt({ id: 400, start: 700, phase: 'origins', source: 'c'.repeat(40) })), [first, second]);
  const harness = await fixture(t, [first, second, third]);
  const result = await harness.resolve({ manifest: manifest('d'.repeat(40), realMigrations), continueFromRun: '400', continueFromAttempt: '1' });
  assert.equal(result.continuation.root.origin.run.id, 200);
  assert.equal(result.continuation.lineage.root.originalHoldSha256, null);
  assert.equal(result.continuation.holdAnchor.origin.run.id, 300);
  assert.equal(result.continuation.lineage.holdAnchor.originalHoldSha256, digest(evidenceOf(second).hold));
  assert.equal(result.continuation.proof.originalHold.sha256, digest(evidenceOf(second).hold));
  assert.deepEqual(result.continuation.lineage.resolvedAttempts.map(item => item.runId), [200, 300, 400]);
});

test('altered artifact references, truncated prefixes, and changed original hold anchors cannot be continued', async t => {
  for (const issue of ['artifact', 'duplicate', 'hold-anchor', 'original-flags', 'proof']) await t.test(issue, async child => {
    const first = continuable(attempt({ id: 200, start: 300, phase: 'edge' }));
    const second = adopt(continuable(attempt({ id: 300, start: 500, phase: 'web', source: 'b'.repeat(40) })), [first]);
    const receipt = second.bundle['receipt.json'];
    if (issue === 'artifact') {
      receipt.continuation.root.artifactDigest = `sha256:${'0'.repeat(64)}`;
      receipt.continuation.selected.artifactDigest = receipt.continuation.root.artifactDigest;
      receipt.continuation.resolvedAttempts[0].artifactDigest = receipt.continuation.root.artifactDigest;
    }
    if (issue === 'duplicate') receipt.continuation.resolvedAttempts.push(receipt.continuation.resolvedAttempts[0]);
    if (issue === 'hold-anchor') receipt.continuation.holdAnchor.originalHoldSha256 = '0'.repeat(64);
    if (issue === 'proof') receipt.continuationProof = { ...receipt.continuationProof, riskFloor: { ...receipt.continuationProof.riskFloor, class: 'A' } };
    if (issue === 'original-flags') {
      const hold = evidenceOf(second).hold;
      hold.originalHold.jobs[0].active = false;
      hold.originalHold.priorStateSha256 = digest(hold.originalHold.jobs);
    }
    second.bundle['receipt.json'] = sealReceipt(receipt);
    const harness = await fixture(child, [first, second]);
    await assert.rejects(harness.resolve({ manifest: second.bundle['manifest.json'], continueFromRun: '300', continueFromAttempt: '1' }));
  });
});

test('a requested but unactivated continuation failure stays harmless and cannot replace the last mutation attempt', async t => {
  const first = continuable(attempt({ id: 200, start: 300, phase: 'edge' }));
  const harmless = attempt({ id: 300, start: 500, phase: 'preflight',
    changes: { requestedContinuation: { runId: 200, runAttempt: 1 } } });
  const harness = await fixture(t, [first, harmless]);
  const result = await harness.resolve({ manifest: first.bundle['manifest.json'], continueFromRun: '200', continueFromAttempt: '1' });
  assert.deepEqual(result.continuation.lineage.resolvedAttempts.map(item => item.runId), [200]);
  const badSelection = await fixture(t, [first, harmless]);
  await assert.rejects(badSelection.resolve({ manifest: first.bundle['manifest.json'], continueFromRun: '300', continueFromAttempt: '1' }),
    error => error.code === 'CONTINUATION_PLAN_REQUIRED');
});

test('continuation rejects a replaced qualified baseline instead of silently choosing another predecessor', async t => {
  const oldBaseline = attempt({ id: 100, start: 100, conclusion: 'success', source: '8'.repeat(40) });
  const actualBaseline = attempt({ id: 150, start: 200, conclusion: 'success', source: '9'.repeat(40) });
  const first = continuable(attempt({ id: 200, start: 400, phase: 'edge' }));
  const second = adopt(continuable(attempt({ id: 300, start: 600, phase: 'web', source: 'b'.repeat(40) })), [first], oldBaseline);
  const harness = await fixture(t, [oldBaseline, actualBaseline, first, second]);
  await assert.rejects(harness.resolve({ manifest: second.bundle['manifest.json'], continueFromRun: '300', continueFromAttempt: '1' }),
    error => error.code === 'CONTINUATION_BASELINE_CHANGED');
});

const firstLedger = { projectRef, migrations: savedPlan.beforeLedger.migrations.filter(row => row.version <= '20261208220500') };
const batchPlan = planMigrations({ root, environment: 'staging', projectRef, ledger: firstLedger });
const dispatch = { RELEASE_PREPARE_DATABASE: 'true', RELEASE_FIRST_ENROLLMENT: 'false',
  GITHUB_WORKFLOW_REF: configuration.repository.fullName + '/.github/workflows/deploy-staging.yml@refs/heads/main',
  GITHUB_RUN_ATTEMPT: '1', GITHUB_RUN_ID: '100', RELEASE_OPERATION: 'staging', RELEASE_ENVIRONMENT: 'staging',
  GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_SHA: 'a'.repeat(40) };

test('preparation binds exact reviewed SQL, main and a distinct staging-only dispatch', async () => {
  const candidate = manifest(dispatch.GITHUB_SHA, realMigrations);
  const input = { command: 'staging', env: dispatch, manifest: candidate };
  requirePreparationDispatch(input);
  for (const overrides of [{command:'production'}, { previous: {} }, { continuation: {} },
    ...[{ RELEASE_FIRST_ENROLLMENT: 'true' }, { GITHUB_EVENT_NAME: 'push' }, { GITHUB_RUN_ATTEMPT: '2' },
      { GITHUB_WORKFLOW_REF: 'other' }, { GITHUB_SHA: '0'.repeat(40) }, { RELEASE_CONTINUE_FROM_RUN: '78' }]
      .map(change => ({ env: { ...dispatch, ...change } }))]) {
    assert.throws(() => requirePreparationDispatch({ ...input, ...overrides }), { code: 'PREPARATION_CONTEXT' });
  }
  for (const command of ['production', 'recover', 'verify']) {
    await assert.rejects(main([command, '--output', '.'], dispatch), { code: 'PREPARATION_CONTEXT' });
  }
  await assert.rejects(main(['staging', '--output', '.'], { ...dispatch, RELEASE_FIRST_ENROLLMENT: 'true' }),
    { code: 'PREPARATION_CONTEXT' });
  requirePreparationPlan(batchPlan, candidate);
  const rows = batchPlan.pending;
  for (const pending of [[], rows.slice(1), [...rows, rows[0]], [...rows].reverse(),
    [{ ...rows[0], sha256: digest('changed') }, ...rows.slice(1)]]) {
    assert.throws(() => requirePreparationPlan({ ...batchPlan, pending }, candidate), { code: 'PREPARATION_BATCH' });
  }
});

function priorPublication() {
  const { projectId, teamId } = configuration.environments.staging.vercel;
  return { project: { id: projectId, accountId: teamId, link: { repoId: configuration.repository.id },
    ssoProtection: { deploymentType: 'all' }, targets: { production: { id: priorDeployment } } },
  deployment: { id: priorDeployment, projectId, target: 'production', readyState: 'READY', readySubstate: 'PROMOTED',
    url: 'econovaria-staging-clean-cgo6awkvo-econovaria.vercel.app',
    alias: ['econovaria-staging-clean.vercel.app','econovaria-staging-clean-econovaria.vercel.app'] } };
}

test('preparation pins only the separately approved immutable staging publication', () => {
  const prior = priorPublication();
  verifyPreparationPublication(prior);
  for (const project of [{targets: {}}, {targets: null}, {targets: {production: {id: 'dpl_other'}}},
    {ssoProtection: {deploymentType: 'preview'}}, {ssoProtection: {deploymentType: 'all', enabled: false}},
    {id: configuration.environments.production.vercel.projectId}, {accountId: 'team_other'}, {link: null}]) {
    assert.throws(() => verifyPreparationPublication({ ...prior, project: { ...prior.project, ...project } }),
      { code: 'PREPARATION_PUBLICATION' });
  }
  for (const deployment of [{id:'dpl_other'}, {projectId:'prj_other'}, {target:null}, {aliasError:{}},
    {readyState:'ERROR'}, {readySubstate:'STAGED'}, {url:'other.vercel.app'}, {alias:[]}, {alias:[...prior.deployment.alias,'other']}]) {
    assert.throws(() => verifyPreparationPublication({ ...prior, deployment: { ...prior.deployment, ...deployment } }),
      { code: 'PREPARATION_PUBLICATION' });
  }
});

async function preparationRun(t) {
  const entry = attempt({ conclusion: 'success' });
  entry.run.event = 'workflow_dispatch';
  const target = configuration.environments.staging;
  const output = await mkdtemp(path.join(os.tmpdir(), 'prep-test-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  const sourceCommit = dispatch.GITHUB_SHA;
  const base = manifest(sourceCommit, realMigrations);
  const { id, createdAt, candidateSha256, ...content } = base;
  content.artifacts.edge.functions = batchPlan.requiredWorkers.map(name => ({ name }));
  const hash = digest(content);
  const candidate = { ...content, createdAt, candidateSha256: hash,
    id: 'release-' + sourceCommit.slice(0, 12) + '-' + hash.slice(0, 16) };
  const identity = { environment: 'staging', projectRef, sourceCommit, releaseId: candidate.id };
  const status = { status: 'verified', ...identity };
  const key = randomBytes(32).toString('hex');
  const bindings = new Map(target.maintenance.externalCallers.map(name => [name, {
    enabled: false, handle: async () => assert.fail('caller admitted'), probeRoutes: ['GET /api/no'],
    isEnrolled: async () => false }]));
  const controller = openStagingController({ preparation: true, file: path.join(output, 'control.sqlite'),
    verifyPreparationAdmission: () => [...bindings.values()].every(entry => entry.enabled === false),
    initialize: true, key, bindings, identity: { ...identity, runId: '100', runAttempt: '1' } });
  t.after(() => controller.close());
  const ingress = createIngress({ preparation: true, target, manifest: candidate,
    env: { ...dispatch, RELEASE_INGRESS_HMAC: key, RELEASE_INGRESS_ORIGIN: 'https://control.example.com' },
    request: async (url, init) => controller.control(new Request(url, init)),
    save: async ({ checkpoint }) => ({ sha256: digest(checkpoint), readbackSha256: digest(checkpoint),
      retentionUntil: new Date(Date.now()+86400000).toISOString() }) });
  const jobs = target.maintenance.cronJobs.map(({jobName, schedule, commandSha256}, index) =>
    ({ jobName, schedule, commandSha256, jobId: index+1, active: false, identitySha256: digest(jobName) }));
  const writes = [];
  const adapters = {
    preflight: async () => ({ ...status, previousDeploymentId: priorDeployment }),
    enrollmentObservation: async () => priorPublication(),
    preflightOriginAdmission: async () => status,
    readLedger: async () => writes.includes('sql') ? batchPlan.afterLedger : firstLedger,
    inspectScheduler: async () => ({ needsRegistration: true, priorStateSha256: digest('six'), expectedSha256: digest('expected') }),
    registerScheduler: async () => { writes.push('registration'); return { ...status, afterStateSha256: digest(jobs) }; },
    inspectWorkers: async () => jobs,
    holdWorkers: async (_, { callerEvidence }) => ({ ...identity, callerEvidenceExpiresAt: callerEvidence.expiresAt, kind: 'release-worker-maintenance', schemaVersion: 1, containsSecretValues: false,
      status: 'held', jobs, priorStateSha256: digest(jobs), capturedAt: new Date().toISOString(), heldAt: new Date().toISOString() }),
    verifyWorkerHold: async () => status,
    applyMigrations: async (environment, { sql, plan }) => {
      assert.equal(environment, 'staging');
      assert.equal(plan.planSha256, batchPlan.planSha256);
      assert.equal(sql.match(/^-- Apply /gmu).length, 8);
      assert.equal(sql.match(/Release worker hold drifted/gu).length, 2);
      assert.match(sql, /^BEGIN READ WRITE;[\s\S]*COMMIT;\s*$/u);
      writes.push('sql');
      return { ...status, ledger: plan.afterLedger, appliedCount: 8, ledgerSha256: plan.afterLedgerSha256 };
    },
    readSchema: async () => ({ schema: {}, catalog: {} }),
  };
  const args = { root, output, configuration, environment: 'staging', manifest: candidate, preparation: true, runId: '100',
    runAttempt: 1, qualification: { artifact: { sourceCommit, id: 45 }, run: { conclusion: 'success', id: 24, run_attempt: 1 } },
    referenceRunId: '24', adapters, ingress, assertCurrentMain: async () => {},
    services: { verifySchemaReference: () => ({ ...status, referenceRunId: '24', differenceCount: 0,
      actualSchemaSha256: digest('schema'), actualCatalogSha256: digest('catalog') }) } };
  return { args, entry, writes };
}

test('guarded database preparation cannot publish, promote or satisfy the next release', async t => {
  const { args, entry, writes } = await preparationRun(t);
  const receipt = await executeRelease(args);
  assert.deepEqual(writes, ['registration','sql']);
  assert.equal(receipt.status, 'database-only');
  assert.equal(receipt.published, false);
  assert.equal(receipt.workersResumed, false);
  assert.throws(() => validateReceipt(receipt, { ...args, requireComplete: true }), { code: 'RECEIPT_INCOMPLETE' });
  entry.bundle = { 'manifest.json': args.manifest, 'migration-plan.json': batchPlan, 'receipt.json': receipt };
  assert.equal((await (await fixture(t, [entry])).resolve()).previous, null);
  for (const changes of [{ published: true }, { databaseCommitUncertain: true }, { preparationFence: null },
    { databaseApplied: false }, { workersResumed: true }]) {
    entry.bundle['receipt.json'] = sealReceipt({ ...receipt, ...changes });
    await assert.rejects((await fixture(t, [entry])).resolve(), blocked);
  }
});

test('preparation failures before maintenance are read only, later failures stay unresolved', async t => {
  for (const failure of ['ci','main','controller','publication','ledger','transaction','schema']) {
    await t.test(failure, async child => {
      const { args, writes } = await preparationRun(child);
      const fail = async () => { throw new Error(failure); };
      if (failure === 'ci') args.qualification.run.conclusion = 'failure';
      if (failure === 'main') args.assertCurrentMain = fail;
      if (failure === 'controller') args.ingress.preflightPreparation = fail;
      if (failure === 'publication') args.adapters.enrollmentObservation = fail;
      if (failure === 'ledger') args.adapters.readLedger = async () => batchPlan.afterLedger;
      if (failure === 'transaction') args.adapters.applyMigrations = fail;
      if (failure === 'schema') args.adapters.readSchema = fail;
      await assert.rejects(executeRelease(args), error => {
        const attempted = ['transaction','schema'].includes(failure);
        assert.equal(receiptStoppedBeforeMutation(error.receipt), !attempted);
        assert.equal(error.receipt.databaseCommitUncertain, failure === 'transaction');
        assert.equal(error.receipt.databaseApplied, failure === 'schema');
        if (!attempted) assert.deepEqual(writes, []);
        return true;
      });
    });
  }
});

test('publication drift blocks registration or SQL and never releases the closed fence', async t => {
  for (const failOn of [2, 3, 4]) {
    const { args, writes } = await preparationRun(t);
    let observations = 0;
    args.adapters.enrollmentObservation = async () => {
      const observed = priorPublication();
      if (++observations === failOn) observed.deployment.alias = [];
      return observed;
    };
    await assert.rejects(executeRelease(args), error => {
      assert.equal(error.code, 'PREPARATION_PUBLICATION');
      assert.equal(receiptStoppedBeforeMutation(error.receipt), false);
      assert.equal(error.receipt.published, false);
      assert.equal(error.receipt.workersResumed, false);
      assert.equal(error.receipt.databaseApplied, failOn === 4);
      assert.deepEqual(writes, ['registration','sql'].slice(0,failOn-2));
      return true;
    });
  }
});
