import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import { digest } from './common.mjs';
import { resolveReleaseHistory } from './cli.mjs';
import { createGitHub } from './github.mjs';
import { newReceipt, PHASES, sealReceipt } from './receipts.mjs';

const repository = { id: configuration.repository.id, full_name: configuration.repository.fullName };
const baseTime = Date.now() - 3_600_000;
const iso = seconds => new Date(baseTime + seconds * 1000).toISOString();
const names = {
  staging: { workflow: 'deploy-staging.yml', job: 'Apply, deploy, and verify staging',
    source: 'Build immutable merged source candidate',
    step: 'Require same-source CI, apply forward migrations, deploy runtime, and accept staging' },
  production: { workflow: 'promote-production.yml', job: 'Approve and promote the staging-qualified source',
    source: 'Verify staging run provenance before accepting artifacts',
    step: 'Apply the accepted manifest and publish only after production verification' },
};
function manifest(source = 'a'.repeat(40)) {
  const content = { schemaVersion: 1, kind: 'econovaria-release-candidate', repository: configuration.repository,
    source: { commit: source, tree: 'b'.repeat(40) }, configuration: { sha256: digest(configuration) },
    migrations: [{ version: '20261214000000', sha256: 'c'.repeat(64) }],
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
async function fixture(t, entries, { environment = 'staging', currentRunId = 999, currentRunAttempt = 1 } = {}) {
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
      if (suffix.startsWith('/compare/')) result = { status: 'ahead', merge_base_commit: { sha: suffix.slice('/compare/'.length).split('...')[0] } };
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
  return { requests, downloads, resolve: () => resolveReleaseHistory({ github, configuration, environment, directory, currentRunId, currentRunAttempt }) };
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
