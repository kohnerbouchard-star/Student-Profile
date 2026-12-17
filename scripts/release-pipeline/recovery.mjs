import { digest } from './common.mjs';
import { recoveryCompatible, validRecoveryCompatibility } from './recovery-compatibility.mjs';

const COMMIT = /^[a-f0-9]{40}$/u;
const HASH = /^[a-f0-9]{64}$/u;
const REF = /^[a-z0-9]{20}$/u;
export const COVERAGE = ['schema', 'migrationLedger', 'applicationData', 'authMapping', 'storageInventory', 'edgeFunctionSource', 'configurationNames'];
export const RESTORE_CHECKS = ['targetIdentityDistinct', 'migrationLedger', 'balancesAndLedger', 'inventoryAndContracts',
  'stockHoldingsAndOrders', 'notifications', 'authMapping', 'storageInventory', 'edgeFunctionSource', 'adminSmoke', 'playerSmoke'];
const BACKUP_STATUSES = new Set(['COMPLETED', 'FAILED', 'PENDING', 'REMOVED', 'ARCHIVED', 'CANCELLED']);

function scanSensitive(value) {
  if (Array.isArray(value)) return value.flatMap(scanSensitive);
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, nested]) =>
    [(/password|token|secretvalue|connection|string|service.?role.?key|anon.?key|authorization|cookie|access.?code/iu.test(key) &&
      nested && !['containsSecretValues', 'encryptionKeyReference'].includes(key)) ? key : null,
    ...scanSensitive(nested)].filter(Boolean));
  return typeof value === 'string' && /postgres(?:ql)?:\/\/|bearer\s+[a-z0-9._-]+|eyJ[a-zA-Z0-9_-]{20,}|-----BEGIN [A-Z ]+PRIVATE KEY-----/iu.test(value) ? ['sensitive_value'] : [];
}

/** Explicit provider metadata projection; backup credentials/locations are never echoed. */
export function backupMetadata(value) {
  const requireThat = (condition) => { if (!condition) throw new RecoveryError('BACKUP_METADATA_INVALID', 'Provider backup metadata is malformed.'); };
  requireThat(typeof value?.pitr_enabled === 'boolean' && typeof value.walg_enabled === 'boolean' &&
    Array.isArray(value.backups) && value.backups.length <= 1000 && Object.hasOwn(value, 'physical_backup_data'));
  const backups = value.backups.map((item) => {
    requireThat(Number.isSafeInteger(item?.id) && item.id > 0 && typeof item.is_physical_backup === 'boolean' &&
      BACKUP_STATUSES.has(item.status) && typeof item.inserted_at === 'string' && Number.isFinite(Date.parse(item.inserted_at)));
    return { id: item.id, physical: item.is_physical_backup, status: item.status, insertedAt: new Date(item.inserted_at).toISOString() };
  });
  const timestamp = (input) => {
    if (input === undefined || input === null || input === 0) return null;
    requireThat(Number.isSafeInteger(input) && input > 0 && input <= 8_640_000_000_000);
    return new Date(input * 1000).toISOString();
  };
  return { status: 'observed', pitrEnabled: value.pitr_enabled, walgEnabled: value.walg_enabled, backups,
    physicalRecoveryWindow: { earliest: timestamp(value.physical_backup_data?.earliest_physical_backup_date_unix),
      latest: timestamp(value.physical_backup_data?.latest_physical_backup_date_unix) } };
}

export class RecoveryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RecoveryError';
    this.code = code;
    this.status = 'blocked';
  }
}

function recent(value, now, maxAgeMs) {
  const instant = Date.parse(value);
  return Number.isFinite(instant) && instant <= now && now - instant <= maxAgeMs;
}

function sourceCommit(manifest) { return manifest?.source?.commit ?? manifest?.sourceCommit; }

function locationReference(value) {
  try {
    const url = new URL(value);
    return ['https:', 's3:'].includes(url.protocol) && !!url.hostname && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

/** Authenticate ordinary control artifacts; this never creates provider proof. */
export function validateControlArtifact(value, { manifest, environment, projectRef, configuration, origin, independent = false, periodic = false,
  now = Date.now(), maxAgeMs = 15 * 60 * 1000 } = {}) {
  const demand = (condition, message) => { if (!condition) throw new RecoveryError('CONTROLS_UNAVAILABLE', message); };
  const run = origin?.run;
  const artifact = origin?.artifact;
  const repository = configuration?.repository;
  demand(repository && run?.repository?.id === repository.id && run.repository.full_name === repository.fullName &&
    run.head_repository?.id === repository.id && run.head_repository.full_name === repository.fullName &&
    run.path === '.github/workflows/release-recovery.yml' && run.head_branch === repository.defaultBranch &&
    run.event === 'workflow_dispatch' && run.status === 'completed' && run.conclusion === 'success' &&
    COMMIT.test(run.head_sha ?? '') && (independent ? environment === 'production' : run.head_sha === sourceCommit(manifest)),
  'Controls require the successful protected workflow at the permitted source.');
  demand(Number.isSafeInteger(run.id) && run.id > 0 && Number.isSafeInteger(run.run_attempt) && run.run_attempt > 0 &&
    artifact?.runId === run.id && artifact.runAttempt === run.run_attempt && artifact.sourceCommit === run.head_sha &&
    artifact.workflow === run.path && artifact.name === `econovaria-release-controls-${run.run_attempt}` &&
    Number.isSafeInteger(artifact.id) && artifact.id > 0 && /^sha256:[a-f0-9]{64}$/u.test(artifact.digest ?? ''),
  'Controls must come from the verified immutable artifact and exact workflow attempt.');
  demand((periodic
    ? independent && environment === 'production' && value?.schemaVersion === 2 && value.purpose === 'periodic' &&
      run.display_title === 'restore qualification for production' && validRecoveryCompatibility(value.recoveryCompatibility) &&
      !value.restore?.continuation && recent(value.restore?.completedAt, now, maxAgeMs) &&
      Date.parse(value.expiresAt) <= Date.parse(value.restore.completedAt) + maxAgeMs
    : value?.schemaVersion === 1 && (value.purpose === undefined || value.purpose === 'exact')) &&
    value.kind === 'release-operational-controls' && value.status === 'verified' &&
    value.environment === environment && value.projectRef === projectRef && (independent
      ? /^release-[a-f0-9]{12}-[a-f0-9]{16}$/u.test(value.releaseId) &&
        value.releaseId.startsWith('release-' + run.head_sha.slice(0, 12) + '-') : value.releaseId === manifest.id) &&
    value.sourceCommit === run.head_sha && String(value.runId) === String(run.id) &&
    Number(value.runAttempt) === run.run_attempt && value.containsSecretValues === false &&
    recent(value.capturedAt, now, maxAgeMs) && Number.isFinite(Date.parse(value.expiresAt)) && Date.parse(value.expiresAt) > now,
  'Control observations are missing, stale, incomplete, or bound to a different release.');
  if (independent || value.custody) {
    demand(value.custody?.verificationCommit === run.head_sha && value.restore?.releaseCommit === run.head_sha &&
      value.custody.backupCommit === value.backup?.sourceCommit && COMMIT.test(value.custody.backupCommit ?? '') &&
      value.backup.environment === environment && value.backup.sourceProjectRef === projectRef &&
      value.restore.sourceProjectRef === projectRef && HASH.test(value.custody.receiptSha256 ?? '') &&
      Date.parse(value.restore.completedAt) <= Date.parse(value.capturedAt),
    'The signed recovery point must retain its original archive and verification identities.');
  }
  demand(scanSensitive(value).length === 0, 'Sensitive values must not be included in control artifacts.');
  const scopes = ['backup', 'restore', 'paused', 'resumed'];
  const supplied = scopes.filter((name) => value[name] !== undefined);
  demand(supplied.length > 0 && supplied.every((name) => value[name] && typeof value[name] === 'object' &&
    !Array.isArray(value[name]) && ['complete', 'verified'].includes(value[name].status)),
  'A control artifact must contain actual completed provider or restore observations.');
  // Detailed backup, rehearsal, caller, and phase-time validation stays with the
  // corresponding consumers; an authenticated envelope is not proof of a hold.
  return { ...Object.fromEntries(supplied.map((name) => [name, value[name]])),
    ...(periodic ? { schemaVersion: 2, purpose: 'periodic', recoveryCompatibility: value.recoveryCompatibility } : {}),
    ...(value.custody ? { recoveryPoint: value.custody } : {}),
    origin: { artifactId: artifact.id, artifactDigest: artifact.digest, runId: run.id, runAttempt: run.run_attempt,
      workflow: run.path, sourceCommit: run.head_sha }, observedAt: value.capturedAt, expiresAt: value.expiresAt };
}

/**
 * Recovery evidence is an input downloaded from a trusted workflow artifact, never
 * an assertion generated from a provider's "backups enabled" flag. Storage object
 * contents are a separate recovery scope from PostgreSQL storage metadata.
 */
export function assessRecovery({ environment, projectRef, manifest, providerBackup, backup, restore,
  now = Date.now(), maxAgeMs = 24 * 60 * 60 * 1000 }) {
  return assessRestore({ environment, projectRef, manifest, backup, restore, now, maxAgeMs },
    providerBackup?.status === 'observed' ? [] : ['provider_backup_inventory_unavailable']);
}

export function assessRestore({ environment, projectRef, manifest, backup, restore, recoveryPoint, now = Date.now(),
  maxAgeMs = 86400000 }, reasons = []) {
  const requireThat = (condition, reason) => { if (!condition) reasons.push(reason); };
  requireThat(['staging', 'production'].includes(environment) && REF.test(projectRef ?? ''), 'recovery_target_invalid');
  requireThat(COMMIT.test(sourceCommit(manifest) ?? ''), 'recovery_source_invalid');
  requireThat(backup?.schemaVersion === 1 && backup.status === 'complete' &&
    backup.sourceProjectRef === projectRef && backup.containsSecretValues === false,
  'current_target_backup_required');
  if (recoveryPoint) {
    requireThat(COMMIT.test(recoveryPoint.backupCommit ?? '') && COMMIT.test(recoveryPoint.verificationCommit ?? '') &&
      (environment === 'production' || recoveryPoint.verificationCommit === sourceCommit(manifest)) &&
      backup?.environment === environment && recent(backup?.startedAt, now, maxAgeMs) &&
      Date.parse(backup.startedAt) <= Date.parse(backup.completedAt), 'invalid_recovery_point');
  }
  requireThat(backup?.sourceCommit === (recoveryPoint?.backupCommit ?? sourceCommit(manifest)) && recent(backup?.completedAt, now, maxAgeMs),
    'backup_freshness_or_source_invalid');
  const archive = backup?.archive;
  requireThat(archive?.format === 'encrypted-archive' && archive.storageClass === 'approved-immutable-off-platform' &&
    HASH.test(archive.sha256 ?? '') && Number.isSafeInteger(archive.sizeBytes) && archive.sizeBytes > 0 &&
    locationReference(archive.locationReference) &&
    /^[a-zA-Z0-9:/_.-]{1,200}$/u.test(archive.encryptionKeyReference ?? ''),
  'encrypted_immutable_backup_custody_required');
  const bucket = environment === 'production' ? 'econovaria-prod-db-backups' : 'econovaria-staging-db-backups';
  requireThat(archive?.locationReference?.startsWith?.('s3://' + bucket + '/database/' + projectRef + '/') &&
    archive.locationReference.endsWith('-' + archive.sha256 + '.age') && !archive.locationReference.includes('..') &&
    /^age-sha256:[a-f0-9]{64}$/u.test(archive.encryptionKeyReference ?? '') &&
    Date.parse(archive.retentionUntil) - Date.parse(backup.completedAt) >= 29 * 86400000,
  'dedicated_locked_database_bucket_required');
  requireThat(archive?.readbackSha256 === archive?.sha256 && HASH.test(archive?.readbackSha256 ?? '') &&
    typeof archive?.objectVersion === 'string' && archive.objectVersion.length > 0 &&
    Number.isFinite(Date.parse(archive?.retentionUntil)) && Date.parse(archive.retentionUntil) > now,
  'immutable_backup_readback_required');
  requireThat(COVERAGE.every((scope) => backup?.coverage?.[scope] === 'complete'), 'backup_scope_incomplete');
  requireThat(restore?.schemaVersion === 1 && restore.status === 'complete' &&
    restore.sourceProjectRef === projectRef && REF.test(restore.targetProjectRef ?? '') &&
    restore.targetProjectRef !== projectRef && restore.targetProjectRef !== restore.productionProjectRef &&
    !['cgiukdjwicykrmtkhudh', 'hyagywlfurjjscsfxhkr', 'eecvbssdvarfcykcfrny'].includes(restore.targetProjectRef) &&
    HASH.test(backup?.dumpSha256 ?? '') && restore.dumpSha256 === backup.dumpSha256 &&
    Date.parse(restore.completedAt) >= Date.parse(backup.completedAt) &&
    restore.releaseCommit === (recoveryPoint?.verificationCommit ?? sourceCommit(manifest)) && restore.backupSha256 === archive?.sha256 &&
    restore.containsSecretValues === false && restore.productionModified === false,
  'exact_candidate_isolated_restore_required');
  requireThat(recent(restore?.completedAt, now, maxAgeMs) &&
    Number.isFinite(restore?.rpoMinutes) && restore.rpoMinutes >= 0 &&
    Number.isFinite(restore?.rtoMinutes) && restore.rtoMinutes >= 0,
  'measured_recent_restore_required');
  requireThat(RESTORE_CHECKS.every((check) => restore?.checks?.[check] === 'passed') &&
    Object.values(restore?.checks ?? {}).every((result) => result === 'passed') &&
    Array.isArray(restore?.failures) && restore.failures.length === 0,
  'restore_checks_incomplete');
  requireThat(backup && restore && scanSensitive(backup).length === 0 && scanSensitive(restore).length === 0,
    'recovery_evidence_contains_sensitive_fields');
  const result = { schemaVersion: 1, kind: 'release-recovery-readiness',
    status: reasons.length ? 'blocked' : 'verified', environment, projectRef,
    sourceCommit: sourceCommit(manifest), releaseId: manifest?.id, capturedAt: new Date(now).toISOString(),
    reasons: [...new Set(reasons)], schemaRollback: 'forward_only', containsSecretValues: false };
  if (!reasons.length) {
    if (recoveryPoint) result.recoveryPoint = recoveryPoint;
    result.backup = { sha256: archive.sha256, completedAt: backup.completedAt,
      objectVersion: archive.objectVersion, retentionUntil: archive.retentionUntil,
      locationReference: archive.locationReference, sizeBytes: archive.sizeBytes };
    result.restore = { completedAt: restore.completedAt, targetProjectRef: restore.targetProjectRef,
      rpoMinutes: restore.rpoMinutes, rtoMinutes: restore.rtoMinutes, evidenceSha256: digest(restore) };
  }
  return result;
}

/** A current captured recovery point and a separate, compatible restoration
 * qualification. The qualification always identifies the archive actually
 * restored; it never claims that the newer capture was exercised. */
export function assessProductionRecovery({ environment, projectRef, manifest, backup, capture,
  restoreQualification, procedureSha256, now = Date.now(), maxAgeMs = 86400000,
  restoreQualificationMaxAgeMs }) {
  const reasons = [];
  const requireThat = (condition, reason) => { if (!condition) reasons.push(reason); };
  const qualification = restoreQualification;
  const archive = backup?.archive;
  requireThat(environment === 'production' && REF.test(projectRef ?? '') && COMMIT.test(sourceCommit(manifest) ?? ''),
    'recovery_target_invalid');
  requireThat(Number.isSafeInteger(restoreQualificationMaxAgeMs) && restoreQualificationMaxAgeMs > 0 &&
    restoreQualificationMaxAgeMs <= 30 * 86400000, 'restore_cadence_invalid');
  requireThat(capture && Number.isSafeInteger(capture.runId) && capture.runId > 0 &&
    Number.isSafeInteger(capture.runAttempt) && capture.runAttempt > 0 &&
    Number.isSafeInteger(capture.artifactId) && capture.artifactId > 0 &&
    /^sha256:[a-f0-9]{64}$/u.test(capture.artifactDigest ?? '') && HASH.test(capture.receiptSha256 ?? '') &&
    COMMIT.test(capture.backupCommit ?? '') && capture.workflow === '.github/workflows/database-backup.yml' &&
    backup?.schemaVersion === 1 && backup.kind === 'release-database-custody' && backup.status === 'complete' &&
    backup.environment === environment && backup.sourceProjectRef === projectRef &&
    backup.sourceCommit === capture.backupCommit && backup.releaseId === 'backup-' + capture.backupCommit &&
    backup.containsSecretValues === false && backup.exportScope === 'postgresql-custom-full-database' &&
    backup.coverage === undefined && digest({ ...backup, status: 'verified' }) === capture.receiptSha256,
  'authenticated_fresh_capture_required');
  requireThat(recent(backup?.startedAt, now, maxAgeMs) && recent(backup?.completedAt, now, maxAgeMs) &&
    Date.parse(backup?.startedAt) <= Date.parse(backup?.completedAt), 'backup_freshness_or_source_invalid');
  requireThat(archive?.format === 'encrypted-archive' && archive.storageClass === 'approved-immutable-off-platform' &&
    HASH.test(backup?.dumpSha256 ?? '') && HASH.test(archive.sha256 ?? '') && backup.backupId === archive.sha256 &&
    archive.readbackSha256 === archive.sha256 && HASH.test(archive.objectVersion ?? '') &&
    Number.isSafeInteger(archive.sizeBytes) && archive.sizeBytes > 0 &&
    archive.locationReference?.startsWith('s3://econovaria-prod-db-backups/database/' + projectRef + '/') &&
    archive.locationReference.endsWith('-' + archive.sha256 + '.age') && !archive.locationReference.includes('..') &&
    /^age-sha256:[a-f0-9]{64}$/u.test(archive.encryptionKeyReference ?? '') &&
    Date.parse(archive.retentionUntil) - Date.parse(backup.completedAt) >= 29 * 86400000 &&
    Date.parse(archive.retentionUntil) > now,
  'encrypted_immutable_backup_custody_required');
  requireThat(qualification?.schemaVersion === 2 && qualification.purpose === 'periodic' &&
    !qualification.restore?.continuation && qualification.origin?.workflow === '.github/workflows/release-recovery.yml' &&
    qualification.origin.sourceCommit === qualification.recoveryPoint?.verificationCommit &&
    recent(qualification.observedAt, now, restoreQualificationMaxAgeMs) &&
    recent(qualification.restore?.completedAt, now, restoreQualificationMaxAgeMs) &&
    Date.parse(qualification.restore.completedAt) <= Date.parse(qualification.observedAt) &&
    Date.parse(qualification.expiresAt) > now &&
    Date.parse(qualification.expiresAt) <= Date.parse(qualification.restore.completedAt) + restoreQualificationMaxAgeMs,
  'periodic_restore_qualification_required');
  requireThat(recoveryCompatible(backup?.recoveryCompatibility, qualification?.recoveryCompatibility, procedureSha256) &&
    recoveryCompatible(qualification?.backup?.recoveryCompatibility, qualification?.recoveryCompatibility, procedureSha256) &&
    archive?.encryptionKeyReference === backup?.recoveryCompatibility?.encryptionKeyReference &&
    qualification?.backup?.archive?.encryptionKeyReference === qualification?.recoveryCompatibility?.encryptionKeyReference &&
    /^17\.\d/u.test(backup?.versions?.postgres ?? '') && /^17\.\d/u.test(backup?.versions?.pgDump ?? ''),
  'recovery_compatibility_changed_or_unknown');
  const completedAt = Date.parse(qualification?.restore?.completedAt);
  if (Number.isFinite(completedAt)) {
    const tested = assessRestore({ environment, projectRef, manifest, backup: qualification.backup,
      restore: qualification.restore, recoveryPoint: qualification.recoveryPoint, now: completedAt, maxAgeMs });
    requireThat(tested.status === 'verified', 'periodic_restore_scope_or_result_invalid');
  } else requireThat(false, 'periodic_restore_scope_or_result_invalid');
  requireThat(backup && qualification && scanSensitive(backup).length === 0 && scanSensitive(qualification).length === 0,
    'recovery_evidence_contains_sensitive_fields');
  const result = { schemaVersion: 1, kind: 'release-recovery-readiness', status: reasons.length ? 'blocked' : 'verified',
    scope: 'database-capture-with-periodic-restore-qualification', environment, projectRef,
    sourceCommit: sourceCommit(manifest), releaseId: manifest?.id, capturedAt: new Date(now).toISOString(),
    reasons: [...new Set(reasons)], schemaRollback: 'forward_only', containsSecretValues: false };
  if (!reasons.length) {
    result.recoveryPoint = capture;
    result.backup = { sha256: archive.sha256, startedAt: backup.startedAt, completedAt: backup.completedAt,
      objectVersion: archive.objectVersion, retentionUntil: archive.retentionUntil,
      locationReference: archive.locationReference, sizeBytes: archive.sizeBytes };
    result.restoreQualification = { completedAt: qualification.restore.completedAt,
      testedBackupSha256: qualification.backup.archive.sha256, testedDumpSha256: qualification.backup.dumpSha256,
      verificationCommit: qualification.recoveryPoint.verificationCommit,
      reportSha256: qualification.restore.reportSha256, recoveryCompatibility: qualification.recoveryCompatibility,
      evidenceSha256: digest(qualification), latestCaptureRestored: false };
  }
  return result;
}

export function validateArtifactRollback({ environment, projectRef, manifest, previousManifest, compatibility, hold,
  now = Date.now(), maxAgeMs = 24 * 60 * 60 * 1000 }) {
  const requireThat = (condition, code, message) => {
    if (!condition) throw new RecoveryError(code, message);
  };
  const current = sourceCommit(manifest);
  const previous = sourceCommit(previousManifest);
  requireThat(['staging', 'production'].includes(environment) && REF.test(projectRef ?? '') &&
    COMMIT.test(current ?? '') && COMMIT.test(previous ?? '') && current !== previous,
  'ROLLBACK_IDENTITY', 'Rollback must bind distinct exact release and previous artifact identities.');
  requireThat(previousManifest?.artifacts?.edge && HASH.test(previousManifest.artifacts.edge.sha256 ?? '') &&
    previousManifest.artifacts?.web && HASH.test(previousManifest.artifacts.web.sha256 ?? ''),
  'ROLLBACK_ARTIFACTS', 'Previous web and Edge artifact digests are required.');
  // Identical historic migration heads do not prove old code can serve a newer schema.
  requireThat(compatibility?.status === 'verified' && compatibility.environment === environment &&
    compatibility.projectRef === projectRef && compatibility.releaseId === manifest.id &&
    compatibility.currentSourceCommit === current && compatibility.previousSourceCommit === previous &&
    compatibility.databaseMigrationsSha256 === digest(manifest.migrations) &&
    compatibility.previousEdgeSha256 === previousManifest.artifacts.edge.sha256 &&
    compatibility.previousWebSha256 === previousManifest.artifacts.web.sha256 &&
    compatibility.schemaCompatible === true && compatibility.authCompatible === true &&
    compatibility.workerCompatible === true && compatibility.playerStaffAcceptance === 'passed' &&
    recent(compatibility.verifiedAt, now, maxAgeMs),
  'ROLLBACK_COMPATIBILITY_REQUIRED', 'Previous artifacts need recent, exact current-schema, auth, worker, Player and Staff compatibility evidence.');
  const unchangedEdge = manifest.artifacts?.edge?.sha256 === previousManifest.artifacts.edge.sha256;
  if (manifest.risk?.requiresMaintenance || !unchangedEdge) {
    requireThat(hold?.status === 'held' && hold.environment === environment && hold.projectRef === projectRef &&
      hold.releaseId === manifest.id && hold.sourceCommit === current,
    'ROLLBACK_MAINTENANCE_REQUIRED', 'The current release worker hold must remain verified for artifact rollback.');
  }
  return { schemaVersion: 1, kind: 'release-artifact-rollback-plan', status: 'verified', environment,
    projectRef, releaseId: manifest.id, fromSourceCommit: current, toSourceCommit: previous,
    compatibilitySha256: digest(compatibility), databaseAction: 'none', schemaRollback: 'forward_only',
    steps: [...(unchangedEdge ? ['verify_unchanged_edge_artifacts'] : ['restore_edge_artifacts', 'verify_edge_artifacts']),
      'restore_web_artifact', 'verify_runtime', 'verify_acceptance', ...(hold ? ['resume_prior_worker_states'] : [])] };
}

export async function rollbackArtifacts({ environment, projectRef, manifest, previousManifest, compatibility, hold,
  restoreEdge, restoreWeb, verifyRuntime, verifyAcceptance, now = Date.now() }) {
  const plan = validateArtifactRollback({ environment, projectRef, manifest, previousManifest, compatibility, hold, now });
  if ([restoreEdge, restoreWeb, verifyRuntime, verifyAcceptance].some((adapter) => typeof adapter !== 'function')) {
    throw new RecoveryError('ROLLBACK_ADAPTER_REQUIRED', 'Every artifact restore and verification adapter is required before rollback starts.');
  }
  const verified = async (adapter, name) => {
    const result = await adapter(previousManifest);
    if (result?.status !== 'verified' || result.environment !== environment || result.projectRef !== projectRef ||
      result.sourceCommit !== plan.toSourceCommit) {
      throw new RecoveryError('ROLLBACK_VERIFICATION_FAILED', `${name} did not verify the exact rollback artifact. Workers remain held.`);
    }
    return result;
  };
  const edge = await verified(restoreEdge, 'Edge restoration');
  const web = await verified(restoreWeb, 'Web restoration');
  const runtime = await verified(verifyRuntime, 'Runtime verification');
  const acceptance = await verified(verifyAcceptance, 'Player and Staff acceptance');
  return { ...plan, kind: 'release-artifact-rollback', sourceCommit: plan.toSourceCommit,
    edge, web, runtime, acceptance, workersResumed: false, completedAt: new Date(now).toISOString() };
}
