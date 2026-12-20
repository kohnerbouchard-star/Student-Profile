import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createGitHub, qualificationBinding, qualifyStagingCandidate, releaseAttemptActivity, selectTrustedArtifact, validateTrustedRun } from './github.mjs';
import configuration from '../../config/release/environments.json' with { type: 'json' };

const commit = 'a'.repeat(40);
function workflow() {
  const repository = { id: configuration.repository.id, full_name: configuration.repository.fullName };
  return { id: 77, run_attempt: 2, repository, head_repository: repository,
    path: '.github/workflows/deploy-staging.yml', head_branch: 'main', head_sha: commit,
    event: 'push', status: 'completed', conclusion: 'success' };
}
function artifact() {
  return { id: 99, name: 'econovaria-staging-release-2', digest: `sha256:${'b'.repeat(64)}`, expired: false,
    size_in_bytes: 100, created_at: '2026-12-14T01:00:00Z', expires_at: '2027-01-14T00:00:00Z',
    workflow_run: { id: 77, head_sha: commit, repository_id: configuration.repository.id, head_repository_id: configuration.repository.id } };
}
const options = { configuration, kind: 'staging' };
const runName = file => readFileSync(new URL('../../.github/workflows/' + file, import.meta.url), 'utf8')
  .match(/^run-name: (.+)$/m)[1];

test('control lookup accepts only exact environment titles including the staging policy reminder', async () => {
  const template = runName('release-recovery.yml');
  const title = (environment, purpose = 'exact') => template.replace('${{ inputs.operation }}', 'controls')
    .replace("${{ inputs.operation == 'controls' && inputs.restore_purpose == 'periodic' && 'restore qualification' || inputs.operation }}",
      purpose === 'periodic' ? 'restore qualification' : 'controls')
    .replace('${{ inputs.environment }}', environment)
    .replace(/\$\{\{ inputs\.environment == 'staging' && '([^']+)' \|\| '' \}\}/, environment === 'staging' ? '$1' : '');
  const staging = title('staging');
  const production = title('production');
  const periodic = title('production', 'periodic');
  assert.equal(production, 'controls for production');
  assert.equal(periodic, 'restore qualification for production');
  assert.notEqual(staging, 'controls for staging');
  const proof = { ...artifact(), name: 'econovaria-release-controls-2' };
  async function find(display_title, environment = 'staging', purpose = 'exact') {
    const run = { ...workflow(), path: '.github/workflows/release-recovery.yml', event: 'workflow_dispatch', display_title };
    const github = createGitHub({ configuration, token: 'fixture-only', now: () => Date.parse('2026-12-14T02:00:00Z'),
      fetchImpl: async url => Response.json(url.includes('/artifacts') ? { artifacts: [proof] } : { workflow_runs: [run] }) });
    return github.controls(purpose === 'periodic' ? undefined : commit, environment,
      { purpose, maxAgeMs: configuration.recovery.restoreQualificationMaxAgeMs });
  }
  for (const name of ['controls for staging', staging]) assert.equal((await find(name)).artifact.id, proof.id);
  for (const name of [production, staging + ' extra', staging.replace('controls', 'custody'), staging.slice(0, -1)])
    assert.equal(await find(name), null);
  assert.equal((await find(production, 'production')).artifact.id, proof.id);
  assert.equal(await find(staging, 'production'), null);
  assert.equal(await find(staging.replace('staging', 'production'), 'production'), null);
  assert.equal((await find(periodic, 'production', 'periodic')).artifact.id, proof.id);
  assert.equal(await find(production, 'production', 'periodic'), null);
  assert.equal(await find(periodic, 'production'), null);
  await assert.rejects(find(periodic, 'staging', 'periodic'), { code: 'RUN_SOURCE' });
});

test('trusted artifact binds repository, immutable commit, exact workflow, and current attempt', () => {
  const runInfo = validateTrustedRun(workflow(), options);
  assert.equal(selectTrustedArtifact([artifact()], { runInfo, kind: 'staging', now: Date.parse('2026-12-14T02:00:00Z') }).id, 99);
  assert.throws(() => selectTrustedArtifact([{ ...artifact(), name: 'econovaria-staging-release-1' }], { runInfo, kind: 'staging' }), /Exactly one/);
});
test('wrong repository, fork, PR event, branch, workflow, source, and incomplete results are rejected', () => {
  const cases = [
    { repository: { id: 1, full_name: 'attacker/repo' } }, { head_repository: { id: 1, full_name: 'attacker/fork' } },
    { event: 'pull_request' }, { head_branch: 'feature' }, { path: '.github/workflows/legacy-release.yml' },
    { head_sha: 'main' }, { status: 'in_progress' }, { conclusion: 'failure' },
  ];
  for (const changed of cases) assert.throws(() => validateTrustedRun({ ...workflow(), ...changed }, options));
  assert.throws(() => validateTrustedRun(workflow(), { ...options, expectedCommit: 'c'.repeat(40) }), /source/);
});
test('failed current run is accepted only through explicit recovery inspection, never as a qualified predecessor', () => {
  assert.throws(() => validateTrustedRun({ ...workflow(), conclusion: 'failure' }, options));
  assert.doesNotThrow(() => validateTrustedRun({ ...workflow(), conclusion: 'failure' }, { ...options, allowFailure: true }));
  assert.throws(() => validateTrustedRun({ ...workflow(), conclusion: 'skipped' }, { ...options, allowFailure: true }));
});
test('expired, duplicate, missing-digest, and wrong-origin artifacts are rejected', () => {
  const opts = { runInfo: workflow(), kind: 'staging', now: Date.parse('2026-12-14T02:00:00Z') };
  for (const changed of [{ expired: true }, { digest: null }, { size_in_bytes: 0 }, { workflow_run: { ...artifact().workflow_run, id: 88 } }])
    assert.throws(() => selectTrustedArtifact([{ ...artifact(), ...changed }], opts));
  assert.throws(() => selectTrustedArtifact([artifact(), artifact()], opts), /Exactly one/);
});
function qualificationFixture({ state = 'success', changed = {}, newer = [], main = commit, artifactChange = {}, origin = {} } = {}) {
  const run = { ...workflow(), path: '.github/workflows/release-pipeline-ci.yml', ...changed };
  const selected = { ...run, ...(state === 'in_progress' ? { status: state, conclusion: null } : { conclusion: state }) };
  let lookups = 0;
  const github = createGitHub({ configuration, token: 'fixture-only', now: () => Date.parse('2026-12-14T02:00:00Z'),
    fetchImpl: async address => {
      const url = new URL(address);
      if (url.pathname.includes('/compare/')) return Response.json({ status: 'identical', merge_base_commit: { sha: commit } });
      if (url.pathname.endsWith('/actions/workflows/release-pipeline-ci.yml/runs')) {
        assert.equal(url.searchParams.get('branch'), 'main');
        assert.equal(url.searchParams.get('head_sha'), commit);
        assert.equal(++lookups, 1, 'Only one qualification lookup may run');
        return Response.json({ workflow_runs: [...(state === 'missing' ? [] : [selected]), ...newer] });
      }
      if (url.pathname.endsWith('/actions/runs/77')) return Response.json({ ...selected, ...origin });
      if (url.pathname.endsWith('/actions/runs/77/artifacts')) return Response.json({
        artifacts: [{ ...artifact(), name: 'econovaria-release-database-reference-2', ...artifactChange }] });
      if (url.pathname.endsWith('/commits/main')) return Response.json({ sha: main });
      assert.fail('Unexpected GitHub request: ' + url.pathname);
    } });
  return github;
}
const trigger = { GITHUB_REPOSITORY: configuration.repository.fullName, GITHUB_REF: 'refs/heads/main',
  GITHUB_WORKFLOW_REF: configuration.repository.fullName + '/.github/workflows/deploy-staging.yml@refs/heads/main',
  GITHUB_EVENT_NAME: 'workflow_run', GITHUB_SHA: commit, RELEASE_TRIGGER_CI_ID: '77', RELEASE_TRIGGER_CI_ATTEMPT: '2' };

test('CI qualification refuses pending, cancelled, missing or superseded runs without polling', async () => {
  for (const [state, code] of [['in_progress', 'QUALIFICATION_PENDING'], ['missing', 'QUALIFICATION_PENDING'],
    ['failure', 'QUALIFICATION_FAILED'], ['cancelled', 'QUALIFICATION_FAILED'], ['skipped', 'QUALIFICATION_FAILED']]) {
    await assert.rejects(qualificationFixture({ state }).qualification(commit), { code });
  }
  const newer = [{ ...workflow(), id: 78, status: 'queued', conclusion: null }];
  await assert.rejects(qualificationFixture({ newer }).qualification(commit), { code: 'QUALIFICATION_PENDING' });
  await assert.rejects(qualificationFixture({ changed: { run_attempt: 1 }, origin: { run_attempt: 2 } }).qualification(commit),
    { code: 'QUALIFICATION_CHANGED' });
});

test('automatic staging authenticates its push, attempt, current main SHA and immutable native reference', async () => {
  const proof = await qualifyStagingCandidate(qualificationFixture(), configuration, trigger);
  assert.equal(proof.artifact.id, 99);
  assert.match(qualificationBinding(proof), /^[a-f0-9]{64}$/u);
  for (const change of [{ runId: 78 }, { runAttempt: 3 }, { sourceCommit: 'f'.repeat(40) },
    { id: 101 }, { digest: 'sha256:' + 'c'.repeat(64) }])
    assert.notEqual(qualificationBinding(proof), qualificationBinding({ artifact: { ...proof.artifact, ...change } }));
  for (const change of [{ RELEASE_TRIGGER_CI_ID: '' }, { RELEASE_TRIGGER_CI_ATTEMPT: '1' },
    { GITHUB_EVENT_NAME: 'pull_request' }, { GITHUB_REF: 'refs/heads/fork' }, { GITHUB_REPOSITORY: 'wrong/repo' },
    { GITHUB_WORKFLOW_REF: 'unreviewed' }])
    await assert.rejects(qualifyStagingCandidate(qualificationFixture(), configuration, { ...trigger, ...change }));
  for (const change of [{ changed: { event: 'workflow_dispatch' } }, { changed: { event: 'pull_request' } },
    { changed: { head_repository: { id: 4, full_name: 'fork/repo' } } }, { changed: { head_sha: 'f'.repeat(40) } },
    { changed: { path: '.github/workflows/untrusted.yml' } }, { main: 'b'.repeat(40) },
    { artifactChange: { expired: true } }, { artifactChange: { workflow_run: { ...artifact().workflow_run, head_sha: 'f'.repeat(40) } } }])
    await assert.rejects(qualifyStagingCandidate(qualificationFixture(change), configuration, trigger));
});

test('manual staging accepts a successful manual CI run but still requires completed native evidence', async () => {
  const manual = { ...trigger, GITHUB_EVENT_NAME: 'workflow_dispatch', RELEASE_TRIGGER_CI_ID: '', RELEASE_TRIGGER_CI_ATTEMPT: '' };
  const proof = await qualifyStagingCandidate(qualificationFixture({ changed: { event: 'workflow_dispatch' } }), configuration, manual);
  assert.equal(proof.run.run_attempt, 2);
  for (const change of [{ state: 'in_progress' }, { state: 'failure' }, { artifactChange: { digest: null } }])
    await assert.rejects(qualifyStagingCandidate(qualificationFixture(change), configuration, manual));
});

test('workflow_run is a staging origin only, and preserves superseded attempt inspection', () => {
  const run = { ...workflow(), event: 'workflow_run' };
  assert.equal(validateTrustedRun(run, options), run);
  for (const [kind, file] of [['production', 'promote-production.yml'], ['staging', 'release-recovery.yml'],
    ['ci', 'release-pipeline-ci.yml'], ['custody', 'database-backup.yml']])
    assert.throws(() => validateTrustedRun({ ...run, path: '.github/workflows/' + file }, { configuration, kind }));
  const pending = gatedStaging('cancelled');
  assert.equal(releaseAttemptActivity({ ...pending.run, event: 'workflow_run' }, pending.jobs, 'staging').state, 'not_started');
});

function gatedStaging(state, attempt = 1) {
  const done = ['cancelled', 'failure'].includes(state);
  const run = { ...workflow(), run_attempt: attempt, updated_at: '2026-12-14T00:15:00Z',
    status: done ? 'completed' : state, conclusion: done ? state : null };
  const identity = { run_id: run.id, head_sha: run.head_sha, run_attempt: attempt };
  const source = { ...identity, id: 441, name: 'Build immutable merged source candidate', status: 'completed', conclusion: 'success' };
  const job = { ...identity, id: 442, name: 'Apply, deploy, and verify staging',
    status: run.status, conclusion: run.conclusion, started_at: '2026-12-14T00:01:00Z',
    completed_at: done ? run.updated_at : null, steps: [], runner_id: null, runner_name: null,
    runner_group_id: null, runner_group_name: null };
  return { run, job, source, jobs: [source, job] };
}

test('a queued timestamp does not establish execution of a never-assigned staging job', () => {
  for (const state of ['waiting', 'pending', 'cancelled']) {
    const { run, job, jobs } = gatedStaging(state);
    assert.equal(releaseAttemptActivity(run, jobs, 'staging').state, 'not_started');
    for (const field of ['steps', 'runner_id', 'runner_name', 'runner_group_id', 'runner_group_name', 'run_attempt', 'id']) {
      const incomplete = { ...job };
      delete incomplete[field];
      assert.equal(releaseAttemptActivity(run, [jobs[0], incomplete], 'staging').state, 'unknown', field);
    }
  }
});

test('an unidentified, assigned, ambiguous or started cancellation cannot authorize a fresh staging attempt', () => {
  const { run, job, jobs, source } = gatedStaging('cancelled');
  for (const change of [{ runner_id: 1 }, { runner_name: 'hosted' }, { runner_group_id: 1 }, { runner_group_name: 'hosted' },
    { steps: [{ name: 'Set up job' }] }, { completed_at: null }, { conclusion: 'failure' }, { id: source.id }]) {
    assert.equal(releaseAttemptActivity(run, [source, { ...job, ...change }], 'staging').state, 'unknown');
  }
  for (const altered of [[job], [...jobs, { ...source, id: 443 }], [{ ...source, conclusion: 'failure' }, job]]) {
    assert.equal(releaseAttemptActivity(run, altered, 'staging').state, 'unknown');
  }
  assert.throws(() => releaseAttemptActivity(run, [source, { ...job, run_attempt: 2 }], 'staging'),
    { code: 'HISTORY_JOB_IDENTITY' });
  const started = { ...job, steps: [{ name: 'Require same-source CI, apply forward migrations, deploy runtime, and accept staging',
    status: 'completed', conclusion: 'cancelled', started_at: job.started_at, completed_at: job.completed_at }] };
  assert.equal(releaseAttemptActivity(run, [source, started], 'staging').state, 'started');
  const production = { ...run, path: '.github/workflows/promote-production.yml' };
  assert.equal(releaseAttemptActivity(production, [{ ...source, name: 'Verify staging run provenance before accepting artifacts' },
    { ...job, name: 'Approve and promote the staging-qualified source' }], 'production').state, 'unknown');
});

test('custody and controls use the skipped recovery job, not the successful evidence job, to assess release activity', () => {
  for (const operation of ['custody', 'controls']) {
    const { run, source, job } = gatedStaging('failure');
    Object.assign(run, { event: 'workflow_dispatch', path: '.github/workflows/release-recovery.yml',
      display_title: operation + ' for staging', conclusion: 'success' });
    const proof = { ...source, name: operation === 'custody' ? 'Capture encrypted database backup and verify readback' :
      'Authenticate independent restore against protected custody' };
    const resolve = { ...job, id: 445, name: 'Verify predecessor and current release provenance', conclusion: 'skipped' };
    const recovery = { ...job, name: 'Approve compatible staging runtime recovery', conclusion: 'skipped' };
    assert.equal(releaseAttemptActivity(run, [proof, resolve, recovery], 'staging').state, 'not_started');
    assert.equal(releaseAttemptActivity(run, [proof, resolve], 'staging').state, 'not_started');
    assert.equal(releaseAttemptActivity(run, [proof], 'staging').state, 'unknown');
    assert.equal(releaseAttemptActivity(run, [proof, resolve, { ...recovery, conclusion: 'failure' }], 'staging').state, 'unknown');
  }
});

async function inspectFailure({ reviews, attempt = 1, latest, change = () => {} }) {
  const { run, job, jobs } = gatedStaging('failure', attempt);
  change(job);
  const current = { ...run, id: 88, run_attempt: 1, status: 'in_progress', conclusion: null };
  const responses = new Map([
    ['/actions/runs/88', current],
    ['/actions/workflows/deploy-staging.yml/runs', { workflow_runs: [current, run] }],
    ['/actions/workflows/release-recovery.yml/runs', { workflow_runs: [] }],
    [`/actions/runs/77/attempts/${attempt}`, run],
    [`/actions/runs/77/attempts/${attempt}/jobs`, { jobs, total_count: jobs.length }],
    ['/actions/runs/77/approvals', reviews], ['/actions/runs/77', { ...run, ...latest }],
    ['/actions/runs/77/artifacts', { artifacts: [] }],
  ]);
  const requests = [];
  const github = createGitHub({ configuration, token: 'fixture-only', now: () => Date.parse('2026-12-14T01:00:00Z'),
    fetchImpl: async address => {
      const suffix = new URL(address).pathname.replace('/repos/' + configuration.repository.fullName, '');
      requests.push(suffix);
      assert(responses.has(suffix));
      return Response.json(responses.get(suffix));
    } });
  const history = github.releaseAttempts('staging', { currentRunId: 88, currentRunAttempt: 1 });
  const { value } = await history.next();
  const result = await value.inspect();
  return { result, requests };
}

test('a failed staging job requires a unique authenticated rejection on its only attempt', async () => {
  const rejection = { state: 'rejected', user: { id: 99 }, environments: [{ id: 4, name: 'staging' }] };
  const reviews = [rejection];
  const { result, requests } = await inspectFailure({ reviews });
  assert.equal(result.activity.state, 'not_started');
  assert.deepEqual(requests.slice(-2), ['/actions/runs/77/approvals', '/actions/runs/77']);
  for (const opts of [{ reviews: [] }, { reviews: [rejection, rejection] }, { reviews: [{ ...rejection, state: 'approved' }] },
    { reviews: [{ ...rejection, environments: [{ id: 5, name: 'production' }] }] },
    { reviews: [{ ...rejection, job_id: 441 }] }, { reviews: [{ ...rejection, run_attempt: 2 }] },
    { reviews: [{ ...rejection, run_id: 88 }] }, { reviews: [{ ...rejection, user: null }] },
    { reviews, attempt: 2 }, { reviews, latest: { run_attempt: 2 } },
    { reviews, change: job => { job.runner_id = 99; } }, { reviews, change: job => { delete job.steps; } }]) {
    const checked = await inspectFailure(opts);
    assert.equal(checked.result.activity.state, 'unknown');
    assert.equal(checked.result.artifactError, 'ARTIFACT_AMBIGUOUS');
  }
});

function terminalRunner(job) {
  Object.assign(job, { runner_id: 0, runner_group_id: 0, runner_name: '', runner_group_name: '',
    workflow_name: 'Staging candidate ' + job.head_sha, head_branch: 'main', created_at: job.started_at,
    labels: ['ubuntu-24.04'] });
}

test('the current staging title still requires the exact SHA, empty runner and authenticated rejection on failure', async () => {
  const title = runName('deploy-staging.yml').replace('${{ github.sha }}', commit);
  assert.notEqual(title, 'Staging candidate ' + commit);
  const change = job => { terminalRunner(job); job.workflow_name = title; };
  const { run, source, job, jobs } = gatedStaging('cancelled');
  change(job);
  assert.equal(releaseAttemptActivity(run, jobs, 'staging').state, 'not_started');
  for (const changed of [{ workflow_name: title.replace(commit, 'b'.repeat(40)) }, { workflow_name: title + ' extra' },
    { runner_id: 1 }, { steps: [{ name: 'Set up job' }] }])
    assert.equal(releaseAttemptActivity(run, [source, { ...job, ...changed }], 'staging').state, 'unknown');
  const reviews = [{ state: 'rejected', user: { id: 99 }, environments: [{ id: 4, name: 'staging' }] }];
  assert.equal((await inspectFailure({ reviews: [], change })).result.activity.state, 'unknown');
  assert.equal((await inspectFailure({ reviews, change })).result.activity.state, 'not_started');
});

test('an automatically superseded staging candidate can finish with zero runner IDs and empty names', () => {
  const { run, job, jobs, source } = gatedStaging('cancelled');
  terminalRunner(job);
  assert.equal(releaseAttemptActivity(run, jobs, 'staging').state, 'not_started');
  for (const change of [{ runner_id: null }, { runner_id: '0' }, { runner_id: 18 }, { runner_group_id: undefined },
    { runner_name: null }, { runner_group_name: 'hosted' }, { steps: null }, { steps: [{ name: 'Set up job' }] },
    { labels: ['self-hosted'] }, { labels: [] }, { head_branch: 'feature' }, { workflow_name: 'another candidate' },
    { created_at: undefined }, { created_at: '2026-12-14T01:00:00Z' }, { completed_at: null }]) {
    assert.equal(releaseAttemptActivity(run, [source, { ...job, ...change }], 'staging').state, 'unknown');
  }
  const pending = gatedStaging('pending');
  terminalRunner(pending.job);
  assert.equal(releaseAttemptActivity(pending.run, pending.jobs, 'staging').state, 'unknown');
});

test('terminal zero runner metadata on a failed job still requires the authentic staging rejection', async () => {
  const without = await inspectFailure({ reviews: [], change: terminalRunner });
  assert.equal(without.result.activity.state, 'unknown');
  const rejection = { state: 'rejected', user: { id: 99 }, environments: [{ id: 4, name: 'staging' }] };
  const withProof = await inspectFailure({ reviews: [rejection], change: terminalRunner });
  assert.equal(withProof.result.activity.state, 'not_started');
});
