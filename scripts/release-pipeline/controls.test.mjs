import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { operationalEvidence } from './cli.mjs';
import { createAdapters } from './adapters.mjs';
import { backupTitle, createGitHub } from './github.mjs';
import { writeJson } from './common.mjs';
import { attestControls } from './controls.mjs';
import { createIngress } from './ingress.mjs';
import { probeHeaders } from './acceptance.mjs';
import { digest, stable } from './common.mjs';
import { assessRestore, COVERAGE, RESTORE_CHECKS, validateControlArtifact } from './recovery.mjs';
import configuration from '../../config/release/environments.json' with { type: 'json' };

const environment = 'staging';
const target = configuration.environments[environment];
const projectRef = target.supabase.projectRef;
const manifest = { id: 'release-aaaaaaaaaaaa-0123456789abcdef', source: { commit: 'a'.repeat(40) }, candidateSha256: digest('candidate'),
  configuration: { sha256: digest(configuration) }, artifacts: { edge: { sha256: digest('edge') } } };
const now = Date.now();
const date = offset => new Date(now + offset).toISOString();
const run = { id: 8, run_attempt: 1, head_sha: 'b'.repeat(40), path: '.github/workflows/database-backup.yml',
  display_title: backupTitle(environment),
  event: 'workflow_dispatch', head_branch: 'main', status: 'completed', conclusion: 'success' };
const artifact = { id: 12, sourceCommit: run.head_sha, workflow: run.path, runId: 8, runAttempt: 1, name: 'econovaria-database-custody-1', digest: 'sha256:' + digest('artifact') };
const sha = digest('archive');
const custody = { schemaVersion: 1, kind: 'release-database-custody', status: 'verified', environment,
  sourceProjectRef: projectRef, sourceCommit: run.head_sha, releaseId: 'backup-' + run.head_sha,
  backupId: sha, startedAt: date(-120000), completedAt: date(-60000), exportScope: 'postgresql-custom-full-database',
  backupReaderRole: target.supabase.backupReaderRole,
  containsSecretValues: false, dumpSha256: digest('plain'), archive: { format: 'encrypted-archive',
    policyReview: { method: 'manual-staging-environment-review', automaticInspection: false },
    storageClass: 'approved-immutable-off-platform', encryptionKeyReference: 'age-sha256:' + digest('recipient'),
    sizeBytes: 1024, objectVersion: digest('object'), sha256: sha, readbackSha256: sha,
    locationReference: 's3://' + target.backupBucket + '/database/' + projectRef + '/test-' + sha + '.age',
    retentionUntil: date(30 * 86400000) } };
const proofs = (scopes, status) => Object.fromEntries(scopes.map(key => [key, { status, evidenceSha256: digest({ key, status }) }]));
function fixture({ target: selected = target, receipt = custody, source = run } = {}) {
  const environment = selected.githubEnvironment;
  const projectRef = selected.supabase.projectRef;
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const env = { GITHUB_RUN_ID: '9', GITHUB_RUN_ATTEMPT: '2',
    RELEASE_RESTORE_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') };
  const report = { schemaVersion: 1, kind: 'release-restore-report', runId: 8, runAttempt: 1, artifactId: 12,
    artifactDigest: artifact.digest, custodySha256: digest(receipt), candidateSha256: manifest.candidateSha256,
    environment, releaseId: manifest.id, sourceProjectRef: projectRef, sourceCommit: manifest.source.commit,
    backupSha256: sha, dumpSha256: custody.dumpSha256, configurationSha256: manifest.configuration.sha256,
    edgeSha256: manifest.artifacts.edge.sha256, isolatedInstanceSha256: digest('isolated'), imageSha256: digest('image'),
    productionModified: false, containsSecretValues: false, disposable: true, destroyed: true, targetProjectRef: 'isolatedrestoreprojx',
    coverage: proofs(COVERAGE, 'complete'), checks: proofs(RESTORE_CHECKS, 'passed'), failures: [],
    completedAt: date(-1000), rpoMinutes: 3, rtoMinutes: 5 };
  const signature = () => sign(null, Buffer.from(stable(report)), privateKey).toString('base64');
  const attest = (sig = signature()) => attestControls({ origin: { run: source, artifact }, signed: { report, signature: sig },
    custody: receipt, env, target: selected, manifest, now });
  return { report, signature, attest };
}

function controlsOrigin(environment) {
  const repository = { id: configuration.repository.id, full_name: configuration.repository.fullName };
  const workflow = '.github/workflows/release-recovery.yml';
  return { run: { ...run, id: 9, run_attempt: 2, repository, head_repository: repository, path: workflow,
      display_title: 'controls for ' + environment, head_sha: manifest.source.commit },
    artifact: { ...artifact, id: 13, name: 'econovaria-release-controls-2', runId: 9, runAttempt: 2,
      sourceCommit: manifest.source.commit, workflow } };
}

test('signed controls authenticate an earlier backup while correction remains exact-source', () => {
  const value = fixture().attest();
  const origin = controlsOrigin(environment);
  const options = { manifest, environment, projectRef, now };
  const controls = validateControlArtifact(value, { ...options, origin, configuration });
  assert.equal(assessRestore({ ...options, ...controls }).status, 'verified');
  assert.equal(assessRestore({ ...options, backup: value.backup, restore: value.restore }).status, 'blocked');
  assert.equal(controls.recoveryPoint.backupCommit, run.head_sha);
  assert.equal(controls.resumed, undefined);
  assert.throws(() => validateControlArtifact(value, { ...options, origin, configuration, independent: true }));
  assert.throws(() => validateControlArtifact(value, { ...options, origin, configuration, now: now + 900001 }));
});

test('exact production evidence rechecks its scheduled archive and fails on substitution or absence', async t => {
  const environment = 'production';
  const target = configuration.environments.production;
  const source = { ...run, event: 'schedule', display_title: backupTitle(environment) };
  const receipt = { ...custody, environment, sourceProjectRef: target.supabase.projectRef,
    archive: { ...custody.archive, locationReference: 's3://' + target.backupBucket + '/database/' +
      target.supabase.projectRef + '/test-' + sha + '.age' } };
  delete receipt.backupReaderRole;
  delete receipt.archive.policyReview;
  const value = fixture({ source, receipt, target }).attest();
  const candidate = manifest;
  const directory = await mkdtemp(path.join(os.tmpdir(), 'evidence-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const github = {
    controls: async (commit, name) => { assert.equal(commit, candidate.source.commit); assert.equal(name, environment); return controlsOrigin(name); },
    download: async (_, dest) => writeJson(path.join(dest, environment + '.json'), value),
    verifyRun: async args => {
      assert.deepEqual(args, { kind: 'custody', runId: 8, runAttempt: 1, expectedCommit: run.head_sha });
      return { run: source, artifact };
    },
  };
  const read = () => operationalEvidence(github, candidate, environment, directory, configuration, { exact: true });
  const controls = await read();
  const adapter = offset => createAdapters({ configuration, env: {}, now: () => now + offset,
    fetch: async () => assert.fail('No provider or backup operation during migration') });
  const result = await adapter(3600000).captureRecovery(environment, candidate, controls);
  assert.equal(result.status, 'verified');
  assert.equal(result.recoveryPoint.verificationCommit, manifest.source.commit);
  assert.equal(result.sourceCommit, candidate.source.commit);
  assert.equal((await adapter(86400000).captureRecovery(environment, candidate, controls)).status, 'blocked');
  assert.throws(() => fixture({ source, target, receipt: { ...receipt, startedAt: date(-86400001) } }).attest());
  value.backup.archive.sizeBytes++;
  await assert.rejects(read(), { code: 'CONTROL_CUSTODY' });
  value.backup.archive.sizeBytes--;
  value.custody.artifactId++;
  await assert.rejects(read(), { code: 'CONTROL_CUSTODY' });
  github.controls = async () => null;
  await assert.rejects(read(), { code: 'CONTROLS_UNAVAILABLE' });
});


test('operational evidence uses the real GitHub selection and validation boundaries for each environment', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'controls-selection-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const repository = { id: configuration.repository.id, full_name: configuration.repository.fullName };
  const newer = { ...manifest, id: 'release-cccccccccccc-0123456789abcdef', source: { commit: 'c'.repeat(40) } };

  function integration({ environment = 'staging', exact = false, candidate = manifest,
    changeValue = () => {}, changeRun = () => {}, changeArtifact = () => {}, changeRecheckedRun = () => {} } = {}) {
    const target = configuration.environments[environment];
    const source = { ...run, repository, head_repository: repository, event: 'schedule',
      display_title: backupTitle(environment) };
    const receipt = structuredClone(custody);
    Object.assign(receipt, { environment, sourceProjectRef: target.supabase.projectRef });
    receipt.archive.locationReference = 's3://' + target.backupBucket + '/database/' +
      target.supabase.projectRef + '/test-' + sha + '.age';
    if (environment === 'production') {
      delete receipt.backupReaderRole;
      delete receipt.archive.policyReview;
    }
    const value = fixture({ source, receipt, target }).attest();
    changeValue(value);
    const controlOrigin = controlsOrigin(environment);
    changeRun(controlOrigin.run);
    const rawArtifact = (origin, runInfo) => ({
      id: origin.id, name: origin.name, digest: origin.digest, expired: false, size_in_bytes: 2048,
      created_at: date(-1000), expires_at: date(86400000),
      workflow_run: { id: runInfo.id, head_sha: runInfo.head_sha,
        repository_id: repository.id, head_repository_id: repository.id },
    });
    const requests = [];
    let downloads = 0;
    const github = createGitHub({ configuration, token: 'fixture-only', now: () => now,
      fetchImpl: async address => {
        const url = new URL(address);
        requests.push(url);
        assert.equal(url.origin, 'https://api.github.com');
        const suffix = url.pathname.replace('/repos/' + configuration.repository.fullName, '');
        let result;
        if (suffix === '/actions/workflows/release-recovery.yml/runs') result = { workflow_runs: [controlOrigin.run] };
        else if (suffix === '/actions/runs/9/attempts/2') {
          result = structuredClone(controlOrigin.run);
          changeRecheckedRun(result);
        } else if (suffix === '/actions/runs/8/attempts/1') result = source;
        else if (suffix === '/actions/runs/9/artifacts') {
          const item = rawArtifact(controlOrigin.artifact, controlOrigin.run);
          changeArtifact(item);
          result = { artifacts: [item] };
        } else if (suffix === '/actions/runs/8/artifacts') result = { artifacts: [rawArtifact(artifact, source)] };
        else if (suffix.startsWith('/compare/')) result = {
          status: 'ahead', merge_base_commit: { sha: suffix.slice('/compare/'.length).split('...')[0] },
        };
        else assert.fail('Unexpected recovery evidence request: ' + suffix);
        return Response.json(result);
      },
      execute: async (tool, args) => {
        assert.equal(tool, 'gh');
        assert.deepEqual(args.slice(0, 3), ['run', 'download', '9']);
        assert.equal(args[args.indexOf('--name') + 1], controlOrigin.artifact.name);
        downloads++;
        await writeJson(path.join(args.at(-1), environment + '.json'), value);
      },
    });
    return { requests, downloads: () => downloads,
      read: () => operationalEvidence(github, candidate, environment, directory, configuration, { exact }) };
  }

  for (const environment of ['staging', 'production']) for (const exact of [false, true]) {
    await t.test(environment + (exact ? ' exact corrective source' : ' ordinary recovery point'), async () => {
      const independent = environment === 'production' && !exact;
      const candidate = independent ? newer : manifest;
      const f = integration({ environment, exact, candidate });
      if (independent) {
        await assert.rejects(f.read(), { code: 'CONTROLS_UNAVAILABLE' });
        assert.equal(f.requests[0].searchParams.get('head_sha'), null);
        assert.equal(f.downloads(), 0, 'A legacy exact report must not be silently reused as periodic qualification.');
        return;
      }
      const controls = await f.read();
      assert.equal(controls.origin.sourceCommit, manifest.source.commit);
      assert.equal(controls.recoveryPoint.backupCommit, run.head_sha);
      assert.equal(f.requests[0].searchParams.get('head_sha'), independent ? null : candidate.source.commit);
      assert.equal(f.requests[0].searchParams.has('created'), independent);
      assert.equal(f.downloads(), 1);
      assert(f.requests.some(url => url.pathname.endsWith('/actions/runs/9/attempts/2')));
      assert(f.requests.some(url => url.pathname.endsWith('/actions/runs/8/attempts/1')));
    });
  }

  for (const [name, options, code] of [
    ['staging rejects another candidate', { candidate: newer }, 'CONTROLS_UNAVAILABLE'],
    ['exact production rejects another candidate', { environment: 'production', exact: true, candidate: newer }, 'CONTROLS_UNAVAILABLE'],
    ['payload cannot substitute its source', { changeValue: value => { value.sourceCommit = newer.source.commit; } }, 'CONTROLS_UNAVAILABLE'],
    ['payload cannot substitute its target', { changeValue: value => { value.projectRef = configuration.environments.production.supabase.projectRef; } }, 'CONTROLS_UNAVAILABLE'],
    ['stale ordinary observations fail', { changeValue: value => { value.capturedAt = date(-86400001); } }, 'CONTROLS_UNAVAILABLE'],
    ['corrective observations retain the shorter freshness window', { exact: true, changeValue: value => { value.capturedAt = date(-900001); } }, 'CONTROLS_UNAVAILABLE'],
    ['fork controls are inadmissible', { changeRun: value => { value.head_repository = { ...repository, id: repository.id + 1 }; } }, 'RUN_REPOSITORY'],
    ['another artifact source is inadmissible', { changeArtifact: value => { value.workflow_run.head_sha = newer.source.commit; } }, 'ARTIFACT_ORIGIN'],
    ['a different attempt cannot replace the selected run', { changeRecheckedRun: value => { value.run_attempt++; } }, 'RUN_IDENTITY'],
  ]) {
    await t.test(name, async () => {
      const f = integration(options);
      await assert.rejects(f.read(), { code });
      if (['RUN_REPOSITORY', 'ARTIFACT_ORIGIN', 'RUN_IDENTITY'].includes(code)) assert.equal(f.downloads(), 0);
    });
  }
});

test('forgery, wrong attempt, partial restore, unverifiable scope and live restore fail closed', () => {
  const f = fixture(); const sig = f.signature(); f.report.rtoMinutes++;
  assert.throws(() => f.attest(sig), { code: 'CONTROL_SIGNATURE' });
  for (const change of [r => r.runAttempt++, r => r.artifactId++, r => { r.backupSha256 = digest('other'); },
    r => { delete r.coverage.configurationNames; }, r => { delete r.checks.playerSmoke.evidenceSha256; },
    r => { r.checks.adminSmoke.status = 'failed'; }, r => { r.targetProjectRef = projectRef; },
    r => { r.targetProjectRef = configuration.environments.production.supabase.projectRef; },
    r => { r.completedAt = date(-120000); }, r => { r.destroyed = false; }]) {
    const item = fixture(); change(item.report); assert.throws(() => item.attest());
  }
});

function controller(change = () => {}, predecessor) {
  const env = { RELEASE_INGRESS_ORIGIN: 'https://controller.example.org', RELEASE_INGRESS_HMAC: randomBytes(32).toString('hex'),
    RELEASE_ENVIRONMENT: environment, GITHUB_RUN_ID: '11', GITHUB_RUN_ATTEMPT: '1' };
  const mac = (type, data) => createHmac('sha256', Buffer.from(env.RELEASE_INGRESS_HMAC, 'hex'))
    .update(type + '\n' + stable(data)).digest('hex');
  const calls = [];
  const request = async (url, options) => {
    assert.equal(url, 'https://controller.example.org/v1/release/callers');
    assert.equal(options.redirect, 'error');
    const { payload, signature } = JSON.parse(options.body);
    assert.equal(signature, mac('request', payload));
    const { action, anchor, callerIds } = payload;
    calls.push(action);
    const paused = ['inspect', 'pause', 'bind-deployment'].includes(action);
    const observation = { ...payload, protocol: 'bind-deployment-v1',
      predecessorSha256: predecessor ? digest(predecessor) : null, status: 'verified', requestSha256: digest(payload), inventoryComplete: true,
      observedAt: date(0), expiresAt: date(900000), held: paused, fixtureOnly: paused, durableFence: paused,
      anchorSha256: anchor ? digest(anchor) : null, callers: callerIds.map((id, index) => ({
        id, enabled: !paused && index !== 0, state: paused ? 'paused' : 'resumed', inFlight: 0 })) };
    change(action, observation);
    return new Response(JSON.stringify({ observation, signature: mac('observation', observation) }));
  };
  const save = async ({ checkpoint }) => {
    calls.push('save');
    const saved = { sha256: digest(checkpoint), readbackSha256: digest(checkpoint), retentionUntil: date(3000000) };
    change('save', saved); return saved;
  };
  const client = createIngress({ env, target, manifest, predecessor, now: () => now, save, request });
  const pause = () => client.pause({ onCheckpoint: async () => { calls.push('receipt'); } });
  return { client, pause, calls, env };
}

test('durable external snapshot precedes pause and fresh inspection precedes exact prior-state resume', async () => {
  const { client, pause, calls } = controller();
  await assert.rejects(client.resume(date(0)));
  assert.equal((await pause()).callers.length, 26);
  await client.check();
  await assert.rejects(client.resume(date(1)));
  assert.equal((await client.resume(date(0))).resumed.callers.length, 26);
  assert.deepEqual(calls, ['snapshot', 'save', 'receipt', 'pause', 'inspect', 'inspect', 'resume']);
  await assert.rejects(client.resume(date(0)));
});

test('failed checkpoint, partial inventory, replay, traffic or wrong prior flags block progress', async () => {
  for (const [phase, edit] of [['save', r => { r.readbackSha256 = digest('other'); }],
    ['snapshot', r => r.callers.pop()], ['snapshot', r => { r.held = true; }],
    ['pause', r => { r.runAttempt = '2'; }], ['pause', r => { r.requestSha256 = digest('old'); }],
    ['pause', r => { r.callers[0].inFlight = 1; }], ['pause', r => { r.fixtureOnly = false; }],
    ['pause', r => { r.durableFence = false; }], ['pause', r => { r.observedAt = date(-1); }],
    ['resume', r => { r.callers[0].enabled = true; }]]) {
    const f = controller((action, value) => { if (action === phase) edit(value); });
    await assert.rejects(async () => { await f.pause(); await f.client.resume(date(0)); });
    if (['snapshot', 'save'].includes(phase)) assert(!f.calls.includes('pause'));
    if (phase !== 'resume') assert(!f.calls.includes('resume'));
  }
});

test('probe proof is unique, origin bound and omits request contents', () => {
  const { env } = controller();
  const opts = { env, origin: 'https://fixture.example.org', persona: 'staff', manifest, now: () => now,
    request: { url: () => 'https://fixture.example.org/api/login?demo=1', method: () => 'POST',
      postDataBuffer: () => Buffer.from('private fixture') } };
  const a = probeHeaders(opts);
  assert.notDeepEqual(a, probeHeaders(opts));
  assert(!Buffer.from(a['x-econovaria-release-probe'], 'base64url').toString().includes('private fixture'));
  assert.throws(() => probeHeaders({ ...opts, origin: 'https://another.example.org' }));
});

test('every restore observation requires its own signed evidence digest', () => {
  for (const [name, keys] of [['coverage', COVERAGE], ['checks', RESTORE_CHECKS]]) {
    for (const key of keys) {
      const item = fixture();
      delete item.report[name][key];
      assert.throws(() => item.attest(), { code: 'CONTROL_SCOPE' });
    }
    for (const replacement of [report => report[name][keys[1]].evidenceSha256,
      report => [report[name][keys[0]].evidenceSha256], report => report.coverage.schema.evidenceSha256]) {
      const item = fixture();
      const value = replacement(item.report);
      if (item.report[name][keys[0]].evidenceSha256 === value) continue;
      item.report[name][keys[0]].evidenceSha256 = value;
      assert.throws(() => item.attest(), { code: 'CONTROL_SCOPE' });
    }
  }
});

test('the client checks served identity and requires signed deployment continuity through resume', async () => {
  const origin = 'https://candidate-local.vercel.app';
  const deploymentId = 'dpl_local';
  const identityHealth = { origin, environment, projectRef, status: 'verified', sourceCommit: manifest.source.commit };
  const runtime = { ...identityHealth, identityHealth, projectId: target.vercel.projectId, target: target.vercel.target,
    deploymentId, deploymentUrl: origin, releaseId: manifest.id, published: false };
  const bind = client => client.bindDeployment({ deploymentId, origin, runtime });
  const missing = controller();
  await missing.pause();
  await assert.rejects(bind(missing.client), { code: 'INGRESS_DEPLOYMENT' });
  const f = controller((action, observation) => {
    if (action === 'bind-deployment') observation.deploymentSha256 = digest(observation.deployment);
    if (action === 'inspect') observation.deploymentSha256 = digest('wrong');
  });
  await f.pause();
  for (const change of [{ projectId: 'other' }, { published: true }, { releaseId: 'other' },
    { identityHealth: { ...identityHealth, projectRef: 'wrong' } }, { sourceCommit: 'wrong' }])
    await assert.rejects(f.client.bindDeployment({ deploymentId, origin, runtime: { ...runtime, ...change } }),
      { code: 'INGRESS_DEPLOYMENT' });
  await bind(f.client);
  await assert.rejects(f.client.resume(date(0)), { code: 'INGRESS_DEPLOYMENT' });
  assert(!f.calls.includes('resume'));
});

test('staging rejects incompatible controller snapshots before checkpoint or pause and checks predecessor health', async () => {
  for (const changes of [{ protocol: 'v0' }, { predecessorSha256: digest('other') }]) {
    const f = controller((action, row) => Object.assign(row, changes));
    await assert.rejects(f.pause(), { code: 'INGRESS_PROTOCOL' });
    assert.deepEqual(f.calls, ['snapshot']);
  }
  const predecessor = { sourceCommit: 'b'.repeat(40), releaseId: 'release-bbbbbbbbbbbb-0123456789abcdef',
    deploymentId: 'dpl_prior' };
  const f = controller((action, row) => {
    if (action === 'bind-deployment') row.deploymentSha256 = digest(row.deployment);
  }, predecessor);
  await f.pause();
  const origin = 'https://previous-local.vercel.app';
  const identityHealth = { status: 'verified', origin, environment, projectRef, sourceCommit: predecessor.sourceCommit };
  const bind = changes => f.client.bindDeployment({ deploymentId: predecessor.deploymentId, origin, runtime: {
    ...identityHealth, ...predecessor, identityHealth, scope: 'immutable-web-artifact-identity',
    target: target.vercel.target, projectId: target.vercel.projectId, deploymentUrl: origin, ...changes } });
  for (const changes of [{ releaseId: manifest.id }, { deploymentId: 'dpl_other' }, { scope: 'wrong' },
    { identityHealth: { ...identityHealth, sourceCommit: manifest.source.commit } }])
    await assert.rejects(bind(changes), { code: 'INGRESS_DEPLOYMENT' });
  await bind();
});
