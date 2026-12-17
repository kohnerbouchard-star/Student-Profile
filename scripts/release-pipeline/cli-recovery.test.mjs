import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { main, receiptStoppedBeforeMutation } from './cli.mjs';
import { buildManifest } from './manifest.mjs';
import { newReceipt, PHASES, sealReceipt } from './receipts.mjs';
import configuration from '../../config/release/environments.json' with { type: 'json' };

const repository = fileURLToPath(new URL('../../', import.meta.url));
const json = (file, value) => writeFileSync(file, `${JSON.stringify(value)}\n`);

function completeStagingReceipt(manifest, runId) {
  const value = newReceipt({ environment: 'staging', operation: 'recover', manifest, configuration, runId, runAttempt: 1 });
  Object.assign(value, { status: 'completed', phase: 'resume', published: true,
    completedAt: new Date().toISOString(), risk: { class: 'A', requiresMaintenance: false } });
  value.steps = Object.fromEntries(PHASES.map(phase => [phase, { status: 'verified' }]));
  value.steps.maintenance = { status: 'not_required' };
  value.steps.resume = { status: 'not_required' };
  value.steps.acceptance = { status: 'verified', player: 'passed', staff: 'passed' };
  value.steps.publication.deploymentId = 'dpl_qualifiedFixture';
  return sealReceipt(value);
}

// Exercise the real CLI, Git source verification, artifact authentication, and
// receipt validation. Only GitHub transport/download are fixtures. Execution
// deliberately stops at missing acceptance fixtures, before provider access.
test('production authenticates recovered staging source separately from the recovery workflow source', async t => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'econovaria-cli-recovery-'));
  const root = path.join(directory, 'source');
  const bin = path.join(directory, 'bin');
  mkdirSync(path.join(root, 'config/release'), { recursive: true });
  mkdirSync(path.join(root, 'backend/supabase/functions/fixture'), { recursive: true });
  mkdirSync(path.join(root, 'backend/supabase/functions/source-only'), { recursive: true });
  mkdirSync(bin);
  cpSync(path.join(repository, 'backend/supabase/migrations'), path.join(root, 'backend/supabase/migrations'), { recursive: true });
  json(path.join(root, 'config/release/environments.json'), configuration);
  writeFileSync(path.join(root, 'index.html'), '<!doctype html><title>Release fixture</title>\n');
  writeFileSync(path.join(root, 'backend/supabase/functions/fixture/index.ts'), 'export const fixture = true;\n');
  writeFileSync(path.join(root, 'backend/supabase/functions/source-only/index.ts'), 'export const fixture = false;\n');
  const catalog = JSON.parse(readFileSync(path.join(repository, 'backend/supabase/edge-function-manifest.json'), 'utf8'));
  Object.assign(catalog, {
    canonicalFunctions: [{ slug: 'fixture', entrypoint: 'backend/supabase/functions/fixture/index.ts', verifyJwt: true }],
    compatibilityFunctions: [], temporaryStagingFunctions: [], retiredFunctions: [],
    sourceOnlyFunctions: [{ slug: 'source-only', entrypoint: 'backend/supabase/functions/source-only/index.ts' }],
  });
  json(path.join(root, 'backend/supabase/edge-function-manifest.json'), catalog);
  json(path.join(root, 'vercel.json'), { git: { deploymentEnabled: false } });
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Release integration fixture');
  git('config', 'user.email', 'release-fixture@example.invalid');
  git('add', '.');
  git('-c', 'commit.gpgsign=false', 'commit', '-qm', 'Qualified predecessor fixture');
  const predecessorCommit = git('rev-parse', 'HEAD');
  const predecessor = await buildManifest({ root, source: predecessorCommit });
  assert.deepEqual(predecessor.artifacts.edge.functions.map(row => ({ name: row.name, verifyJwt: row.verifyJwt })),
    [{ name: 'fixture', verifyJwt: true }], 'Release targets must come from the canonical Edge catalog, excluding source-only files.');
  writeFileSync(path.join(root, 'untracked-runtime-input.ts'), 'export const changed = true;\n');
  await assert.rejects(buildManifest({ root, source: predecessorCommit }), error => error.code === 'SOURCE_DIRTY');
  rmSync(path.join(root, 'untracked-runtime-input.ts'));
  writeFileSync(path.join(root, 'review-metadata.txt'), 'Recovery workflow runs from newer main source.\n');
  git('add', '.');
  git('-c', 'commit.gpgsign=false', 'commit', '-qm', 'Newer workflow source fixture');
  const workflowCommit = git('rev-parse', 'HEAD');
  const newer = await buildManifest({ root, source: workflowCommit });
  git('checkout', '-q', '--detach', predecessorCommit);

  const fixtureBundles = path.join(directory, 'download-bundles.json');
  const candidateFile = path.join(directory, 'candidate.json');
  const stagingFile = path.join(directory, 'staging-receipt.json');
  const predecessorReceipt = completeStagingReceipt(predecessor, 880);
  const newerReceipt = completeStagingReceipt(newer, 880);
  json(candidateFile, predecessor);
  json(stagingFile, predecessorReceipt);
  const downloader = path.join(bin, 'gh');
  writeFileSync(downloader, `#!/usr/bin/env node
const { readFileSync, mkdirSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
if (args[0] !== 'run' || args[1] !== 'download') process.exit(2);
const target = args[args.indexOf('--dir') + 1];
const bundle = JSON.parse(readFileSync(process.env.RELEASE_FIXTURE_BUNDLES_PATH, 'utf8'))[args[2]];
if (!bundle || !target) process.exit(3);
mkdirSync(target, { recursive: true });
for (const [name, value] of Object.entries(bundle)) writeFileSync(path.join(target, name), JSON.stringify(value));
`);
  chmodSync(downloader, 0o700);

  const identity = { id: configuration.repository.id, full_name: configuration.repository.fullName };
  const workflow = (id, source, file) => ({ id, run_attempt: 1, repository: identity, head_repository: identity,
    path: `.github/workflows/${file}`, head_branch: 'main', head_sha: source,
    event: 'workflow_dispatch', status: 'completed', conclusion: 'success', updated_at: new Date().toISOString() });
  const ci = workflow(770, predecessorCommit, 'release-pipeline-ci.yml');
  let staging = workflow(880, workflowCommit, 'release-recovery.yml');
  const current = { ...workflow(990, workflowCommit, 'promote-production.yml'), status: 'in_progress', conclusion: null };
  const failed = { ...workflow(980, workflowCommit, 'promote-production.yml'), conclusion: 'failure' };
  let productionHistory = [];
  const failedReceipt = sealReceipt({ ...newReceipt({ environment: 'production', operation: 'production', manifest: predecessor,
    configuration, runId: 980, runAttempt: 1 }), status: 'running', phase: 'database', databaseWriteAttempted: true });
  const artifact = (runInfo, name) => ({ id: runInfo.id + 1000, name: `${name}-1`,
    digest: `sha256:${'a'.repeat(64)}`, expired: false, size_in_bytes: 100,
    created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    workflow_run: { id: runInfo.id, head_sha: runInfo.head_sha,
      repository_id: identity.id, head_repository_id: identity.id } });
  const requests = [];
  const saved = { cwd: process.cwd(), fetch: globalThis.fetch, path: process.env.PATH,
    bundles: process.env.RELEASE_FIXTURE_BUNDLES_PATH };
  t.after(() => {
    process.chdir(saved.cwd);
    globalThis.fetch = saved.fetch;
    process.env.PATH = saved.path;
    if (saved.bundles === undefined) delete process.env.RELEASE_FIXTURE_BUNDLES_PATH;
    else process.env.RELEASE_FIXTURE_BUNDLES_PATH = saved.bundles;
    rmSync(directory, { recursive: true, force: true });
  });
  process.chdir(root);
  process.env.PATH = `${bin}${path.delimiter}${saved.path}`;
  process.env.RELEASE_FIXTURE_BUNDLES_PATH = fixtureBundles;
  globalThis.fetch = async address => {
    const url = new URL(address);
    requests.push(url);
    assert.equal(url.origin, 'https://api.github.com', 'No provider may be contacted by this provenance test.');
    const suffix = url.pathname.replace(`/repos/${configuration.repository.fullName}`, '');
    let result;
    if (suffix.startsWith('/compare/')) result = { status: 'ahead', merge_base_commit: { sha: suffix.slice('/compare/'.length).split('...')[0] } };
    else if (['/actions/runs/770', '/actions/runs/770/attempts/1'].includes(suffix)) result = ci;
    else if (['/actions/runs/880', '/actions/runs/880/attempts/1'].includes(suffix)) result = staging;
    else if (suffix === '/actions/runs/990') result = current;
    else if (['/actions/runs/980', '/actions/runs/980/attempts/1'].includes(suffix)) result = failed;
    else if (suffix === '/actions/runs/770/artifacts') result = { artifacts: [artifact(ci, 'econovaria-release-database-reference')] };
    else if (suffix === '/actions/runs/880/artifacts') result = { artifacts: [artifact(staging, 'econovaria-staging-release')] };
    else if (suffix === '/actions/runs/980/artifacts') result = { artifacts: [artifact(failed, 'econovaria-production-release')] };
    else if (suffix === '/actions/runs/880/attempts/1/jobs') result = { jobs: [{ run_id: 880, run_attempt: 1, head_sha: staging.head_sha,
      name: 'Approve compatible production runtime recovery', status: 'completed', conclusion: 'skipped', steps: [] }] };
    else if (suffix === '/actions/runs/980/attempts/1/jobs') result = { jobs: [{ run_id: 980, run_attempt: 1, head_sha: failed.head_sha,
      name: 'Approve and promote the staging-qualified source', status: 'completed', conclusion: 'failure',
      steps: [{ name: 'Apply the accepted manifest and publish only after production verification', status: 'completed', conclusion: 'failure',
        started_at: failedReceipt.startedAt, completed_at: new Date().toISOString() }] }] };
    else if (suffix === '/actions/workflows/release-pipeline-ci.yml/runs') result = { workflow_runs: [ci] };
    else if (suffix === '/actions/workflows/release-recovery.yml/runs') result = { workflow_runs: url.searchParams.has('head_sha') ? [] : [staging] };
    else if (suffix === '/actions/workflows/promote-production.yml/runs') result = { workflow_runs: productionHistory };
    else assert.fail(`Unexpected GitHub fixture request: ${suffix}`);
    return new Response(JSON.stringify(result));
  };
  const bundle = manifest => json(fixtureBundles, {
    770: { 'schema.json': {}, 'catalog.json': {}, 'source.json': { runAttempt: 1 } },
    880: { 'manifest.json': manifest, 'receipt.json': manifest.id === predecessor.id ? predecessorReceipt : newerReceipt },
    980: { 'manifest.json': predecessor, 'receipt.json': failedReceipt },
  });
  const invoke = output => main(['production', '--candidate', candidateFile, '--candidate-run', '880',
    '--staging-receipt', stagingFile, '--output', output], {
    GH_TOKEN: 'fixture-token-not-a-credential', RUNNER_TEMP: directory,
    GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: configuration.repository.fullName, GITHUB_REF: 'refs/heads/main',
    RELEASE_ENVIRONMENT: 'production', RELEASE_OPERATION: 'production', GITHUB_RUN_ID: '990', GITHUB_RUN_ATTEMPT: '1',
  });

  await t.test('a recovered predecessor passes provenance and stops before provider preflight', async () => {
    bundle(predecessor);
    const output = path.join(directory, 'accepted-recovery-output');
    await assert.rejects(invoke(output), error => error.code === 'ACCEPTANCE_FIXTURE_REQUIRED');
    const receipt = JSON.parse(readFileSync(path.join(output, 'receipt.json'), 'utf8'));
    assert.equal(receipt.steps.qualification.status, 'verified');
    assert.equal(receipt.failure.code, 'ACCEPTANCE_FIXTURE_REQUIRED');
    assert.equal(receipt.databaseWriteAttempted, false);
  });
  await t.test('a newer unresolved production attempt blocks before providers and leaves an honest no-mutation receipt', async () => {
    bundle(predecessor); productionHistory = [failed];
    const output = path.join(directory, 'blocked-history-output');
    await assert.rejects(invoke(output), error => error.code === 'RELEASE_HISTORY_UNRESOLVED');
    const receipt = JSON.parse(readFileSync(path.join(output, 'receipt.json'), 'utf8'));
    assert.equal(receipt.status, 'failed');
    assert.equal(receipt.phase, 'qualification');
    assert.equal(receipt.failure.code, 'RELEASE_HISTORY_UNRESOLVED');
    assert.equal(receipt.databaseWriteAttempted, false);
    assert.equal(receipt.published, false);
    assert.equal(receipt.runId, '990');
    productionHistory = [];
  });
  await t.test('recovery qualification failures also keep a no-mutation receipt for safe history inspection', async () => {
    bundle(predecessor);
    const output = path.join(directory, 'recovery-preflight-output');
    await assert.rejects(main(['recover', '--environment', 'staging', '--candidate', candidateFile, '--candidate-run', '880',
      '--current-receipt', stagingFile, '--output', output], {
      GH_TOKEN: 'fixture-token-not-a-credential', RUNNER_TEMP: directory,
      GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: configuration.repository.fullName, GITHUB_REF: 'refs/heads/main',
      RELEASE_ENVIRONMENT: 'staging', RELEASE_OPERATION: 'recover', GITHUB_RUN_ID: '991', GITHUB_RUN_ATTEMPT: '1',
    }), error => error.code === 'RECOVERY_CURRENT_RUN');
    const receipt = JSON.parse(readFileSync(path.join(output, 'receipt.json'), 'utf8'));
    assert.equal(receipt.operation, 'recover');
    assert.equal(receipt.status, 'failed');
    assert.equal(receiptStoppedBeforeMutation(receipt), true);
  });
  await t.test('a different recovered artifact cannot substitute for the requested candidate', async () => {
    bundle(newer);
    await assert.rejects(invoke(path.join(directory, 'wrong-candidate-output')), error => error.code === 'STAGING_ARTIFACT_CHANGED');
  });
  await t.test('ordinary staging still requires workflow and artifact source equality', async () => {
    bundle(predecessor);
    staging = workflow(880, workflowCommit, 'deploy-staging.yml');
    await assert.rejects(invoke(path.join(directory, 'wrong-staging-source-output')), error => error.code === 'STAGING_SOURCE');
  });
  assert(requests.length > 0);
});
