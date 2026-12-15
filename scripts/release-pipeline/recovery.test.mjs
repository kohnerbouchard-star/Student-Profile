import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { assessRecovery, backupMetadata, rollbackArtifacts, validateArtifactRollback, validateControlArtifact } from './recovery.mjs';
import { stable } from './common.mjs';

const now = Date.parse('2026-12-14T12:00:00Z');
const projectRef = 'cgiukdjwicykrmtkhudh';
const manifest = { id: 'release-test', source: { commit: 'a'.repeat(40) },
  migrations: [{ version: '20261208003418', sha256: 'b'.repeat(64) }], risk: { requiresMaintenance: true } };
const previousManifest = { id: 'previous', source: { commit: 'c'.repeat(40) },
  artifacts: { edge: { sha256: 'd'.repeat(64) }, web: { sha256: 'e'.repeat(64) } } };
const digest = (value) => createHash('sha256').update(stable(value)).digest('hex');

function recoveryEvidence() {
  const backup = { schemaVersion: 1, status: 'complete', sourceProjectRef: projectRef,
    sourceCommit: manifest.source.commit, dumpSha256: '2'.repeat(64), completedAt: '2026-12-14T10:00:00Z', containsSecretValues: false,
    archive: { format: 'encrypted-archive', storageClass: 'approved-immutable-off-platform',
      sha256: '1'.repeat(64), readbackSha256: '1'.repeat(64), sizeBytes: 4096,
      locationReference: 's3://econovaria-prod-db-backups/database/' + projectRef + '/fixture-' + '1'.repeat(64) + '.age', encryptionKeyReference: 'age-sha256:' + '3'.repeat(64),
      objectVersion: 'immutable-object-version', retentionUntil: '2027-01-14T00:00:00Z' },
    coverage: Object.fromEntries(['schema', 'migrationLedger', 'applicationData', 'authMapping', 'storageInventory', 'edgeFunctionSource', 'configurationNames'].map((key) => [key, 'complete'])) };
  const restore = { schemaVersion: 1, status: 'complete', sourceProjectRef: projectRef,
    targetProjectRef: 'isolatedrestoreprojx', productionProjectRef: projectRef,
    releaseCommit: manifest.source.commit, dumpSha256: backup.dumpSha256, backupSha256: backup.archive.sha256,
    completedAt: '2026-12-14T11:00:00Z', rpoMinutes: 2, rtoMinutes: 7,
    productionModified: false, containsSecretValues: false, failures: [],
    checks: Object.fromEntries(['targetIdentityDistinct', 'migrationLedger', 'balancesAndLedger', 'inventoryAndContracts',
      'stockHoldingsAndOrders', 'notifications', 'authMapping', 'storageInventory', 'edgeFunctionSource', 'adminSmoke', 'playerSmoke'].map((key) => [key, 'passed'])) };
  return { environment: 'production', projectRef, manifest, backup, restore, now,
    providerBackup: { status: 'observed', pitrEnabled: false, backups: [] } };
}

function rollbackEvidence() {
  return { environment: 'production', projectRef, manifest, previousManifest, now,
    compatibility: { status: 'verified', environment: 'production', projectRef, releaseId: manifest.id,
      currentSourceCommit: manifest.source.commit, previousSourceCommit: previousManifest.source.commit,
      databaseMigrationsSha256: digest(manifest.migrations), previousEdgeSha256: previousManifest.artifacts.edge.sha256,
      previousWebSha256: previousManifest.artifacts.web.sha256, schemaCompatible: true, authCompatible: true,
      workerCompatible: true, playerStaffAcceptance: 'passed', verifiedAt: '2026-12-14T11:30:00Z' },
    hold: { status: 'held', environment: 'production', projectRef, releaseId: manifest.id, sourceCommit: manifest.source.commit } };
}

test('provider backup metadata is a sanitized projection and malformed statuses fail', () => {
  const input = { pitr_enabled: true, walg_enabled: true, physical_backup_data: {
    earliest_physical_backup_date_unix: 1797242400, latest_physical_backup_date_unix: 1797246000,
    password: 'not-for-evidence' }, backups: [{ id: 1, is_physical_backup: true, status: 'COMPLETED',
    inserted_at: '2026-12-14T10:00:00Z', downloadToken: 'private-provider-value' }] };
  const observed = backupMetadata(input);
  assert.equal(observed.status, 'observed');
  assert.equal(observed.backups[0].status, 'COMPLETED');
  assert.ok(!JSON.stringify(observed).includes('private-provider-value'));
  assert.ok(!JSON.stringify(observed).includes('not-for-evidence'));
  assert.throws(() => backupMetadata({ ...input, backups: [{ ...input.backups[0], status: 'not-completed' }] }), { code: 'BACKUP_METADATA_INVALID' });
});

function controlArtifact() {
  const configuration = { repository: { id: 123, fullName: 'org/repo', defaultBranch: 'main' } };
  const repository = { id: 123, full_name: 'org/repo' };
  const origin = { run: { id: 100, run_attempt: 2, repository, head_repository: repository,
    path: '.github/workflows/release-recovery.yml', head_branch: 'main', event: 'workflow_dispatch',
    status: 'completed', conclusion: 'success', head_sha: manifest.source.commit }, artifact: {
    id: 200, name: 'econovaria-release-controls-2', runId: 100, runAttempt: 2,
    sourceCommit: manifest.source.commit, workflow: '.github/workflows/release-recovery.yml', digest: `sha256:${'a'.repeat(64)}` } };
  const value = { schemaVersion: 1, kind: 'release-operational-controls', status: 'verified',
    environment: 'production', projectRef, releaseId: manifest.id, sourceCommit: manifest.source.commit,
    runId: 100, runAttempt: 2, capturedAt: '2026-12-14T11:59:00Z', expiresAt: '2026-12-14T12:10:00Z',
    containsSecretValues: false, backup: recoveryEvidence().backup };
  return { value, options: { manifest, environment: 'production', projectRef, configuration, origin, now } };
}

test('control handoff authenticates repository, workflow attempt and immutable artifact without inventing missing scopes', () => {
  const { value, options } = controlArtifact();
  const checked = validateControlArtifact(value, options);
  assert.equal(checked.origin.artifactId, 200);
  assert.equal(checked.backup.archive.sha256, value.backup.archive.sha256);
  assert.equal(checked.paused, undefined);
  assert.equal(checked.restore, undefined);
});

test('control handoff rejects failed/forked origins, mismatched attempts and stale envelopes', () => {
  for (const mutate of [
    (fixture) => { fixture.options.origin.run.conclusion = 'failure'; },
    (fixture) => { fixture.options.origin.run.head_repository = { id: 456, full_name: 'fork/repo' }; },
    (fixture) => { fixture.options.origin.artifact.runAttempt = 1; },
    (fixture) => { fixture.value.runAttempt = 1; },
    (fixture) => { fixture.value.capturedAt = '2026-12-12T12:00:00Z'; },
    (fixture) => { fixture.value.releaseId = 'different'; },
    (fixture) => { delete fixture.value.backup; },
  ]) {
    const fixture = controlArtifact(); mutate(fixture);
    assert.throws(() => validateControlArtifact(fixture.value, fixture.options), { code: 'CONTROLS_UNAVAILABLE' });
  }
});

test('actual immutable archive and isolated exact-candidate restore qualify without inventing provider PITR', () => {
  const result = assessRecovery(recoveryEvidence());
  assert.equal(result.status, 'verified');
  assert.equal(result.schemaRollback, 'forward_only');
  assert.equal(result.backup.sha256, '1'.repeat(64));
  assert.equal(result.restore.rtoMinutes, 7);
});

test('provider backup flags alone never qualify recovery', () => {
  const { backup, restore, ...evidence } = recoveryEvidence();
  const result = assessRecovery({ ...evidence, providerBackup: { status: 'observed', pitrEnabled: true, backups: [{ status: 'COMPLETED' }] } });
  assert.equal(result.status, 'blocked');
  assert.ok(result.reasons.includes('encrypted_immutable_backup_custody_required'));
  assert.ok(result.reasons.includes('exact_candidate_isolated_restore_required'));
  assert.equal(result.backup, undefined);
});

test('local archive without independent immutable custody readback is an explicit prerequisite', () => {
  const evidence = recoveryEvidence();
  delete evidence.backup.archive.readbackSha256;
  const result = assessRecovery(evidence);
  assert.equal(result.status, 'blocked');
  assert.ok(result.reasons.includes('immutable_backup_readback_required'));
});

test('stale, cross-project and older-candidate recovery cannot be relabeled for release', () => {
  for (const mutate of [
    (value) => { value.backup.completedAt = '2026-12-10T00:00:00Z'; },
    (value) => { value.backup.sourceProjectRef = 'hyagywlfurjjscsfxhkr'; },
    (value) => { value.restore.releaseCommit = '9'.repeat(40); },
    (value) => { value.backup.sourceCommit = '9'.repeat(40); },
    (value) => { value.restore.dumpSha256 = '9'.repeat(64); },
    (value) => { value.restore.targetProjectRef = 'hyagywlfurjjscsfxhkr'; },
    (value) => { value.backup.archive.locationReference = 's3://stock-history/database/fixture.age'; },
    (value) => { value.restore.targetProjectRef = projectRef; },
    (value) => { value.restore.checks.playerSmoke = 'pending'; },
    (value) => { value.restore.checks = {}; },
    (value) => { value.providerBackup.status = 'unavailable'; },
  ]) {
    const evidence = recoveryEvidence();
    mutate(evidence);
    assert.equal(assessRecovery(evidence).status, 'blocked');
  }
});

test('recovery evidence containing connection strings is rejected and excluded from the result', () => {
  const evidence = recoveryEvidence();
  evidence.backup.archive.locationReference = 'postgres://admin:private-password@db.test/postgres';
  const result = assessRecovery(evidence);
  assert.equal(result.status, 'blocked');
  assert.ok(!JSON.stringify(result).includes('private-password'));
  evidence.backup.archive.locationReference = 'https://storage.example/archive?X-Amz-Signature=private-signature';
  assert.equal(assessRecovery(evidence).status, 'blocked');
});

test('rollback plan requires current-schema, auth, worker and Player/Staff compatibility', () => {
  const evidence = rollbackEvidence();
  assert.equal(validateArtifactRollback(evidence).databaseAction, 'none');
  for (const field of ['schemaCompatible', 'authCompatible', 'workerCompatible']) {
    assert.throws(() => validateArtifactRollback({ ...evidence, compatibility: { ...evidence.compatibility, [field]: false } }), { code: 'ROLLBACK_COMPATIBILITY_REQUIRED' });
  }
  assert.throws(() => validateArtifactRollback({ ...evidence, compatibility: { ...evidence.compatibility, databaseMigrationsSha256: '0'.repeat(64) } }), { code: 'ROLLBACK_COMPATIBILITY_REQUIRED' });
  assert.throws(() => validateArtifactRollback({ ...evidence, hold: { ...evidence.hold, status: 'resumed' } }), { code: 'ROLLBACK_MAINTENANCE_REQUIRED' });
});

test('unchanged Edge web rollback avoids a hold; changed Edge requires one regardless of risk label', () => {
  const evidence = rollbackEvidence();
  const current = { ...manifest, risk: { class: 'A', requiresMaintenance: false },
    artifacts: { edge: previousManifest.artifacts.edge } };
  const plan = validateArtifactRollback({ ...evidence, manifest: current, hold: undefined });
  assert.ok(plan.steps.includes('verify_unchanged_edge_artifacts'));
  assert.ok(!plan.steps.includes('resume_prior_worker_states'));
  assert.throws(() => validateArtifactRollback({ ...evidence,
    manifest: { ...current, artifacts: { edge: { sha256: 'f'.repeat(64) } } }, hold: undefined }),
  { code: 'ROLLBACK_MAINTENANCE_REQUIRED' });
});

test('all rollback adapters must exist before the first mutation', async () => {
  let invoked = false;
  await assert.rejects(rollbackArtifacts({ ...rollbackEvidence(), restoreEdge: () => { invoked = true; } }), { code: 'ROLLBACK_ADAPTER_REQUIRED' });
  assert.equal(invoked, false);
});

test('rollback verifies each artifact and acceptance, never executes schema migration or resumes workers', async () => {
  const calls = [];
  const adapter = (name) => async (previous) => {
    calls.push(name);
    assert.equal(previous.source.commit, previousManifest.source.commit);
    return { status: 'verified', environment: 'production', projectRef, sourceCommit: previous.source.commit };
  };
  const result = await rollbackArtifacts({ ...rollbackEvidence(), restoreEdge: adapter('edge'),
    restoreWeb: adapter('web'), verifyRuntime: adapter('runtime'), verifyAcceptance: adapter('acceptance') });
  assert.deepEqual(calls, ['edge', 'web', 'runtime', 'acceptance']);
  assert.equal(result.status, 'verified');
  assert.equal(result.databaseAction, 'none');
  assert.equal(result.workersResumed, false);
});

test('failed Edge verification prevents web rollback and cannot return a successful receipt', async () => {
  let web = false;
  await assert.rejects(rollbackArtifacts({ ...rollbackEvidence(),
    restoreEdge: async () => ({ status: 'unavailable' }), restoreWeb: async () => { web = true; },
    verifyRuntime: async () => {}, verifyAcceptance: async () => {} }), { code: 'ROLLBACK_VERIFICATION_FAILED' });
  assert.equal(web, false);
});
