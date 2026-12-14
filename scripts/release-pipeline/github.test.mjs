import assert from 'node:assert/strict';
import test from 'node:test';
import { createGitHub, selectTrustedArtifact, validateTrustedRun } from './github.mjs';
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
test('qualification polls a running exact-source gate and refuses a completed failure', async () => {
  let attempts = 0; const waits = [];
  const github = createGitHub({ configuration: { ...configuration, qualification: { ...configuration.qualification, timeoutMs: 30, pollIntervalMs: 10 } },
    token: 'fixture-only', wait: async ms => { waits.push(ms); }, now: () => 0,
    fetchImpl: async address => {
      const url = new URL(address);
      if (url.pathname.includes('/compare/')) return new Response(JSON.stringify({ status: 'identical', merge_base_commit: { sha: commit } }));
      attempts++;
      return new Response(JSON.stringify({ workflow_runs: [{ ...workflow(), path: '.github/workflows/release-pipeline-ci.yml',
        status: attempts === 1 ? 'in_progress' : 'completed', conclusion: attempts === 1 ? null : 'failure' }] }));
    } });
  await assert.rejects(github.qualification(commit), /failed or was cancelled/);
  assert.deepEqual(waits, [10]);
});
