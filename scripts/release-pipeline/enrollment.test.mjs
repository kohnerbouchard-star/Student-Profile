import test from 'node:test';
import assert from 'node:assert/strict';
import { enrollmentBinding, runEnrollment, rollbackBundle } from './enrollment.mjs';
import { enrollmentOrigin } from '../../backend/supabase/functions/bootstrap-api/enrollment.ts';
import config from '../../config/release/environments.json' with { type: 'json' };

const { projectId, teamId } = config.environments.staging.vercel;
const repoId = config.repository.id;
const commit = 'a'.repeat(40);
const url = 'econovaria-staging-clean-abc123def-econovaria.vercel.app';
const origin = 'https://' + url;
const fixture = { now: 100, manifest: { source: { commit } },
  project: { id: projectId, accountId: teamId, link: { repoId }, ssoProtection: { deploymentType: 'all' } },
  deployment: { id: 'dpl_Test', projectId, readyState: 'READY', readySubstate: 'STAGED', alias: [],
    autoAssignCustomDomains: false, target: 'production', gitSource: { sha: commit, repoId }, url },
  web: { status: 'verified', environment: 'staging', published: false, sourceCommit: commit, origin, deploymentId: 'dpl_Test' } };
test('first enrollment rejects aliases, missing protection, wrong source and published targets', () => {
  for (const change of [x => delete x.project.ssoProtection, x => x.deployment.alias.push(url),
    x => delete x.web.origin, x => x.web.environment = 'production', x => x.web.published = true,
    x => x.deployment.readySubstate = 'PROMOTED', x => x.deployment.gitSource.sha = 'b'.repeat(40),
    x => x.project.id = 'other', x => x.web.deploymentId = 'dpl_Other']) {
    const value = structuredClone(fixture);
    change(value);
    assert.throws(() => enrollmentBinding(value), { code: 'ENROLLMENT_DEPLOYMENT' });
  }
});
test('manual first enrollment rejects incompatible sources and wrong contexts before writes', async () => {
  const schema = { status: 'verified', environment: 'staging', sourceCommit: commit,
    projectRef: config.environments.staging.supabase.projectRef, actualCatalogSha256: 'a'.repeat(64) };
  const env = { RELEASE_FIRST_ENROLLMENT: 'true', GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_RUN_ATTEMPT: '1', GITHUB_SHA: commit,
    GITHUB_WORKFLOW_REF: config.repository.fullName + '/.github/workflows/deploy-staging.yml@refs/heads/main' };
  const writes = [];
  const adapters = { preflight: async () => ({ previousDeploymentId: null }), enrollmentBaseline: async () => rollbackBundle,
    deployWeb: async () => { writes.push('build'); return fixture.web; },
    enrollmentObservation: async () => fixture, installEnrollment: async () => writes.push('bootstrap') };
  const options = { command: 'staging', env, manifest: fixture.manifest, adapters,
    checkpoint: async () => writes.push('checkpoint'), compatibility: async () => schema };
  for (const patch of [{ command: 'production' }, { previous: {} }, { continuation: {} },
    { env: { ...env, GITHUB_EVENT_NAME: 'push' } }, { env: { ...env, GITHUB_SHA: 'b'.repeat(40) } },
    { compatibility: async () => ({ ...schema, status: 'failed' }) },
    { adapters: { ...adapters, enrollmentBaseline: async () => null } }]) {
    await assert.rejects(runEnrollment({ ...options, ...patch }), { code: /^ENROLLMENT_/ });
    assert.deepEqual(writes, []);
  }
  await runEnrollment(options);
  assert.deepEqual(writes, ['checkpoint', 'build', 'bootstrap']);
});

test('only exact clean staging signup and resend accept a fresh dedicated binding', () => {
  const binding = enrollmentBinding(fixture);
  const check = (path, method = 'POST', supplied = origin, now = 100, value = JSON.stringify(binding),
    db = config.environments.staging.supabase.url) => enrollmentOrigin(
    new Request('https://example.test/functions/v1/' + path, { method, headers: { origin: supplied } }),
    key => key === 'SUPABASE_URL' ? db : value, now);
  const route = 'bootstrap-api/staff/signup';
  for (const path of [route, route + '/resend']) {
    for (const method of ['OPTIONS', 'POST']) assert.equal(check(path, method), origin);
    assert.equal(check(path, 'GET'), null);
    assert.equal(check(path, 'POST', 'https://example.test'), null);
    assert.equal(check(path, 'POST', origin, binding.expires), null);
    for (const value of ['', '{}', 'invalid']) assert.equal(check(path, 'POST', origin, 100, value), null);
    assert.equal(check(path, 'POST', origin, 100, JSON.stringify(binding), config.environments.production.supabase.url), null);
  }
  for (const path of [route + '/cancel', 'bootstrap-api/staff/login', 'admin-api/staff/signup',
    'bootstrap-api/licensing/activate']) assert.equal(check(path), null);
});
