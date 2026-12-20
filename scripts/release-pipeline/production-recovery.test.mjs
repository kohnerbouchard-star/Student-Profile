import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import { digest, stable, writeJson } from './common.mjs';
import { backupSource } from './backup-evidence.mjs';
import { operationalEvidence } from './cli.mjs';
import { attestControls } from './controls.mjs';
import { createAdapters } from './adapters.mjs';
import { backupTitle, createGitHub } from './github.mjs';
import { assessProductionRecovery, COVERAGE, RESTORE_CHECKS, validateControlArtifact } from './recovery.mjs';
import { captureCompatibility } from './recovery-compatibility.mjs';

const now = Date.now();
const date = offset => new Date(now + offset).toISOString();
const day = 86400000;
const target = configuration.environments.production;
const projectRef = target.supabase.projectRef;
const repository = { id: configuration.repository.id, full_name: configuration.repository.fullName };
const manifest = { id: 'release-aaaaaaaaaaaa-0123456789abcdef', source: { commit: 'a'.repeat(40) },
  candidateSha256: digest('qualified candidate'), configuration: { sha256: digest(configuration) },
  artifacts: { edge: { sha256: digest('qualified edge') } } };
const candidate = { ...manifest, id: 'release-cccccccccccc-0123456789abcdef', source: { commit: 'c'.repeat(40) } };
const procedureSha256 = digest('maintained recovery procedure');
const compatibility = captureCompatibility({ schemaSha256: digest('database schema'), bootstrapSha256: digest('database bootstrap'), procedureSha256,
  versions: { postgres: '17.12', pgDump: '17.12' }, encryptionKeyReference: 'age-sha256:' + digest('recipient') });
const proofs = (scopes, status) => Object.fromEntries(scopes.map(key => [key, { status, evidenceSha256: digest({ key, status }) }]));
const run = (id, commit, name) => ({ id, run_attempt: 1, repository, head_repository: repository,
  path: '.github/workflows/' + name, event: name === 'database-backup.yml' ? 'schedule' : 'workflow_dispatch',
  head_branch: 'main', head_sha: commit, status: 'completed', conclusion: 'success', updated_at: date(-1000) });
const rawArtifact = (run, label) => ({ id: run.id + 100, name: label + '-1', digest: 'sha256:' + digest(label + run.id),
  size_in_bytes: 2048, expired: false, expires_at: date(40 * day), created_at: date(-7 * day),
  workflow_run: { id: run.id, head_sha: run.head_sha, repository_id: repository.id, head_repository_id: repository.id } });
const origin = (run, artifact) => ({ run, artifact: { id: artifact.id, name: artifact.name, digest: artifact.digest,
  runId: run.id, runAttempt: run.run_attempt, sourceCommit: run.head_sha, workflow: run.path } });

function fixture() {
  const testedRun = { ...run(8, 'b'.repeat(40), 'database-backup.yml'), display_title: backupTitle('production'), updated_at: date(-7 * day) };
  const freshRun = { ...run(18, candidate.source.commit, 'database-backup.yml'), display_title: backupTitle('production') };
  const controlRun = { ...run(9, manifest.source.commit, 'release-recovery.yml'), display_title: 'restore qualification for production' };
  const testedArtifact = rawArtifact(testedRun, 'econovaria-database-custody');
  const freshArtifact = rawArtifact(freshRun, 'econovaria-database-custody');
  const controlArtifact = rawArtifact(controlRun, 'econovaria-release-controls');
  const receipt = (source, age, label) => {
    const sha = digest(label);
    return { schemaVersion: 1, kind: 'release-database-custody', status: 'verified', environment: 'production',
      backupId: sha, sourceCommit: source.head_sha, releaseId: backupSource(source.head_sha).id,
      sourceProjectRef: projectRef, exportScope: 'postgresql-custom-full-database',
      versions: { postgres: '17.12', pgDump: '17.12', age: '1.2.1' }, recoveryCompatibility: structuredClone(compatibility),
      startedAt: date(-age - 120000), completedAt: date(-age - 60000), dumpSha256: digest('dump ' + label),
      containsSecretValues: false, archive: { format: 'encrypted-archive', storageClass: 'approved-immutable-off-platform',
        sha256: sha, readbackSha256: sha, sizeBytes: 2048, objectVersion: digest('object ' + label),
        locationReference: 's3://' + target.backupBucket + '/database/' + projectRef + '/fixture-' + sha + '.age',
        encryptionKeyReference: compatibility.encryptionKeyReference, retentionUntil: date(30 * day - age) } };
  };
  const tested = receipt(testedRun, 7 * day, 'tested archive');
  const fresh = receipt(freshRun, 0, 'fresh archive');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const env = { RELEASE_RESTORE_PURPOSE: 'periodic', GITHUB_RUN_ID: '9', GITHUB_RUN_ATTEMPT: '1',
    RELEASE_RESTORE_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') };
  const report = { schemaVersion: 2, kind: 'database-restore-qualification', purpose: 'periodic',
    runId: testedRun.id, runAttempt: 1, artifactId: testedArtifact.id, artifactDigest: testedArtifact.digest,
    custodySha256: digest(tested), candidateSha256: manifest.candidateSha256, environment: 'production',
    releaseId: manifest.id, sourceCommit: manifest.source.commit, sourceProjectRef: projectRef,
    backupSha256: tested.archive.sha256, dumpSha256: tested.dumpSha256, configurationSha256: manifest.configuration.sha256,
    edgeSha256: manifest.artifacts.edge.sha256, recoveryCompatibility: structuredClone(compatibility),
    isolatedInstanceSha256: digest('isolated instance'), imageSha256: digest('restoration image'),
    productionModified: false, containsSecretValues: false, disposable: true, destroyed: true,
    targetProjectRef: 'isolatedrestoreprojx', coverage: proofs(COVERAGE, 'complete'), checks: proofs(RESTORE_CHECKS, 'passed'),
    failures: [], completedAt: date(-7 * day - 1000), rpoMinutes: 3, rtoMinutes: 5 };
  const attest = (extra = {}) => attestControls({ custody: tested, origin: origin(testedRun, testedArtifact),
    signed: { report, signature: sign(null, Buffer.from(stable(report)), privateKey).toString('base64') },
    manifest, target, env, now: now - 7 * day, maxAgeMs: configuration.recovery.maxAgeMs,
    restoreQualificationMaxAgeMs: configuration.recovery.restoreQualificationMaxAgeMs, procedureSha256, ...extra });
  const controls = attest();
  return { testedRun, freshRun, controlRun, testedArtifact, freshArtifact, controlArtifact,
    tested, fresh, report, env, attest, controls };
}

async function transport(t, change = () => {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'production-recovery-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const f = fixture();
  change(f);
  const requests = [];
  const github = createGitHub({ configuration, token: 'fixture-only', now: () => now,
    fetchImpl: async address => {
      const url = new URL(address); requests.push(url);
      assert.equal(url.origin, 'https://api.github.com');
      const suffix = url.pathname.replace('/repos/' + repository.full_name, '');
      let value;
      if (suffix === '/actions/workflows/release-recovery.yml/runs') value = { workflow_runs: [
        { ...f.controlRun, id: 999, display_title: 'controls for production' }, f.controlRun] };
      else if (suffix === '/actions/workflows/database-backup.yml/runs') value = { workflow_runs: [f.freshRun, f.testedRun] };
      else if (suffix.startsWith('/compare/')) value = { status: 'ahead', merge_base_commit: { sha: suffix.slice(9).split('...')[0] } };
      else {
        const match = /^\/actions\/runs\/(8|9|18)\/(artifacts|attempts\/1)$/u.exec(suffix);
        assert(match, 'Unexpected GitHub fixture request: ' + suffix);
        const label = { 8: 'tested', 9: 'control', 18: 'fresh' }[match[1]];
        value = match[2] === 'artifacts' ? { artifacts: [f[label + 'Artifact']] } : f[label + 'Run'];
      }
      return Response.json(value);
    }, execute: async (command, args) => {
      assert.equal(command, 'gh'); assert.deepEqual(args.slice(0, 2), ['run', 'download']);
      if (args[2] === '9') await writeJson(path.join(args.at(-1), 'production.json'), f.controls);
      else { assert.equal(args[2], '18'); await writeJson(path.join(args.at(-1), 'database-custody.json'), f.fresh); }
    },
  });
  return { ...f, requests,
    read: () => operationalEvidence(github, candidate, 'production', directory, configuration, { exact: false, procedureSha256 }) };
}

test('fresh production capture and a week-old independently signed restore qualify across unrelated commits', async t => {
  const f = await transport(t);
  const evidence = await f.read();
  assert.notEqual(evidence.backup.archive.sha256, evidence.restoreQualification.backup.archive.sha256);
  assert.equal(evidence.backup.coverage, undefined);
  assert.equal(evidence.restore, undefined);
  assert.equal(evidence.restoreQualification.restore.backupSha256, f.tested.archive.sha256);
  assert.equal(Date.parse(evidence.expiresAt), Date.parse(f.fresh.startedAt) + configuration.recovery.maxAgeMs);
  const adapter = at => createAdapters({ configuration, env: {}, now: () => at,
    fetch: () => assert.fail('Readiness must not create a backup or access providers.') });
  const result = await adapter(now).captureRecovery('production', candidate, evidence);
  assert.equal(result.status, 'verified', result.reasons.join(', '));
  assert.equal(result.backup.sha256, f.fresh.archive.sha256);
  assert.equal(result.restoreQualification.testedBackupSha256, f.tested.archive.sha256);
  assert.equal(result.restoreQualification.latestCaptureRestored, false);
  assert.equal(result.restore, undefined);
  assert.equal((await adapter(Date.parse(evidence.expiresAt) + 1).captureRecovery('production', candidate, evidence)).status, 'blocked');
  const lookup = f.requests.find(url => url.pathname.includes('/release-recovery.yml/runs'));
  assert.equal(lookup.searchParams.get('head_sha'), null);
  assert.equal(lookup.searchParams.get('created'), '>=' + new Date(now - 30 * day).toISOString());
  assert(f.requests.some(url => url.pathname.endsWith('/runs/8/attempts/1')));
  assert(f.requests.some(url => url.pathname.endsWith('/runs/18/attempts/1')));
});

test('periodic qualification keeps report completion as its deadline and rejects mode confusion or failed evidence', () => {
  const f = fixture();
  assert.equal(f.attest({ now }).expiresAt, f.controls.expiresAt, 'Re-attestation cannot renew the qualification deadline.');
  for (const change of [
    value => { value.report.schemaVersion = 1; value.report.kind = 'release-restore-report'; },
    value => { value.report.continuation = { status: 'verified' }; },
    value => { value.report.recoveryCompatibility.procedureSha256 = digest('changed procedure'); },
    value => { value.report.failures = ['restore failed']; },
    value => { value.report.targetProjectRef = projectRef; },
    value => { value.report.checks.playerSmoke.status = 'failed'; },
    value => { value.report.completedAt = date(1000); },
    value => { value.report.completedAt = date(-31 * day); },
  ]) { const changed = fixture(); change(changed); assert.throws(() => changed.attest({ now })); }
  assert.throws(() => f.attest({ env: { ...f.env, RELEASE_RESTORE_PURPOSE: 'exact' } }), { code: 'CONTROL_BINDING' });
  assert.throws(() => f.attest({ target: configuration.environments.staging }), { code: 'CONTROL_PURPOSE' });
  assert.throws(() => validateControlArtifact(f.controls, { manifest, environment: 'production', projectRef, configuration,
    origin: origin(f.controlRun, f.controlArtifact), independent: true, now, maxAgeMs: 30 * day }), { code: 'CONTROLS_UNAVAILABLE' });
});

test('ordinary production rejects stale/future capture, stale or exact qualification, wrong target and hostile provenance', async t => {
  for (const [name, change, code] of [
    ['old capture start despite recent completion', f => { f.fresh.startedAt = date(-25 * 3600000); }, 'RECOVERY_EXPIRED'],
    ['future capture', f => { f.fresh.startedAt = date(1000); f.fresh.completedAt = date(2000); }, 'CONTROL_CUSTODY'],
    ['wrong capture target', f => { f.fresh.sourceProjectRef = configuration.environments.staging.supabase.projectRef; }, 'CONTROL_CUSTODY'],
    ['forked capture', f => { f.freshRun.head_repository = { ...repository, id: repository.id + 1 }; }, 'RUN_REPOSITORY'],
    ['failed capture', f => { f.freshRun.conclusion = 'failure'; }, 'RUN_CONCLUSION'],
    ['changed capture artifact', f => { f.freshArtifact.workflow_run.head_sha = 'f'.repeat(40); }, 'ARTIFACT_ORIGIN'],
    ['exact title', f => { f.controlRun.display_title = 'controls for production'; }, 'CONTROLS_UNAVAILABLE'],
    ['legacy controls relabeled periodic', f => { f.controls.schemaVersion = 1; }, 'CONTROLS_UNAVAILABLE'],
    ['stale drill with fresh attestation', f => { f.controls.restore.completedAt = date(-31 * day); f.controls.capturedAt = date(-1000); }, 'CONTROLS_UNAVAILABLE'],
    ['forked qualification', f => { f.controlRun.head_repository = { ...repository, id: repository.id + 1 }; }, 'RUN_REPOSITORY'],
  ]) await t.test(name, async t => { const f = await transport(t, change); await assert.rejects(f.read(), { code }); });
});

test('changed or unknown schema, procedure, key, format and coverage cannot borrow the previous drill', async t => {
  for (const [name, change] of [
    ['schema changed', fresh => { fresh.recoveryCompatibility.schemaSha256 = digest('schema changed'); }],
    ['extension or role bootstrap changed', fresh => { fresh.recoveryCompatibility.bootstrapSha256 = digest('bootstrap changed'); }],
    ['procedure changed', fresh => { fresh.recoveryCompatibility.procedureSha256 = digest('procedure changed'); }],
    ['recipient changed', fresh => { fresh.recoveryCompatibility.encryptionKeyReference = fresh.archive.encryptionKeyReference = 'age-sha256:' + digest('new key'); }],
    ['legacy receipt', fresh => { delete fresh.recoveryCompatibility; }],
    ['format unknown', fresh => { fresh.recoveryCompatibility.exportScope = 'data-only'; }],
    ['copied historical coverage', fresh => { fresh.coverage = Object.fromEntries(COVERAGE.map(key => [key, 'complete'])); }],
  ]) await t.test(name, async t => {
    const f = await transport(t, f => change(f.fresh));
    const evidence = await f.read();
    const result = assessProductionRecovery({ environment: 'production', projectRef, manifest: candidate, ...evidence, now,
      maxAgeMs: configuration.recovery.maxAgeMs, restoreQualificationMaxAgeMs: configuration.recovery.restoreQualificationMaxAgeMs });
    assert.equal(result.status, 'blocked');
    assert.equal(result.backup, undefined);
  });
});
