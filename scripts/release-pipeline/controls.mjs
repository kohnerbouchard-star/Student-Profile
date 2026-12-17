// Only the independent custodian signs the application and restore observations.
// Bind them to the separately authenticated immutable database-custody artifact.
import { createPublicKey, verify } from 'node:crypto';
import { demand, digest, HASH, stable } from './common.mjs';
import { checkCustodyReceipt } from './backup-evidence.mjs';
import { assessRestore, COVERAGE, RESTORE_CHECKS } from './recovery.mjs';
import { recoveryCompatible } from './recovery-compatibility.mjs';

function proofSet(observations, required, status) {
  demand(observations && Object.keys(observations).length === required.length &&
    required.every(key => observations[key]?.status === status && typeof observations[key].evidenceSha256 === 'string' &&
      HASH.test(observations[key].evidenceSha256)),
  'CONTROL_SCOPE', 'Missing independent evidence for one or more required checks.');
  return Object.fromEntries(required.map(key => [key, observations[key].status]));
}

export function attestControls({ custody, origin, signed, manifest, target, env, now = Date.now(), maxAgeMs = 86400000,
  restoreQualificationMaxAgeMs, procedureSha256 }) {
  const environment = target.githubEnvironment;
  const projectRef = target.supabase.projectRef;
  const purpose = env.RELEASE_RESTORE_PURPOSE ?? 'exact';
  const periodic = purpose === 'periodic';
  demand(['exact', 'periodic'].includes(purpose) && (!periodic || (environment === 'production' &&
    Number.isSafeInteger(restoreQualificationMaxAgeMs) && restoreQualificationMaxAgeMs > 0 &&
    restoreQualificationMaxAgeMs <= 30 * 86400000)), 'CONTROL_PURPOSE', 'Unknown or unsupported restore qualification purpose.');
  const { run, artifact } = origin;
  checkCustodyReceipt(custody, origin, target, now);
  const recoveryPoint = { artifactId: artifact.id, artifactDigest: artifact.digest, runId: run.id,
    runAttempt: run.run_attempt, receiptSha256: digest(custody), backupCommit: custody.sourceCommit,
    verificationCommit: manifest.source.commit };
  const { report, signature } = signed;
  const key = createPublicKey({ key: Buffer.from(env.RELEASE_RESTORE_PUBLIC_KEY, 'base64'), type: 'spki', format: 'der' });
  demand(key.asymmetricKeyType === 'ed25519' && verify(null, Buffer.from(stable(report)), key, Buffer.from(signature, 'base64')),
    'CONTROL_SIGNATURE', 'Independent restore signature did not verify.');
  demand((periodic
    ? report.schemaVersion === 2 && report.kind === 'database-restore-qualification' && report.purpose === 'periodic' &&
      !report.continuation && recoveryCompatible(report.recoveryCompatibility, custody.recoveryCompatibility, procedureSha256)
    : report.schemaVersion === 1 && report.kind === 'release-restore-report' &&
      (report.purpose === undefined || report.purpose === 'exact')) &&
    report.custodySha256 === digest(custody) && report.artifactDigest === artifact.digest &&
    report.artifactId === artifact.id && report.runId === run.id && report.runAttempt === run.run_attempt &&
    report.candidateSha256 === manifest.candidateSha256 && report.edgeSha256 === manifest.artifacts.edge.sha256 &&
    report.configurationSha256 === manifest.configuration.sha256 && report.environment === environment &&
    report.releaseId === manifest.id && report.sourceCommit === manifest.source.commit &&
    report.sourceProjectRef === projectRef && report.backupSha256 === custody.archive.sha256 &&
    report.dumpSha256 === custody.dumpSha256 && report.productionModified === false &&
    report.containsSecretValues === false && report.disposable === true && report.destroyed === true &&
    new Date(report.completedAt).toISOString() === report.completedAt &&
    HASH.test(report.isolatedInstanceSha256 ?? '') && HASH.test(report.imageSha256 ?? '') &&
    Array.isArray(report.failures) && report.failures.length === 0,
  'CONTROL_BINDING', 'Restore must match the exact protected backup, image, candidate and isolated target.');
  const backup = { ...custody, status: 'complete', coverage: proofSet(report.coverage, COVERAGE, 'complete') };
  const checks = proofSet(report.checks, RESTORE_CHECKS, 'passed');
  const hashes = [...Object.values(report.coverage), ...Object.values(report.checks)].map(item => item.evidenceSha256);
  demand(new Set(hashes).size === hashes.length, 'CONTROL_SCOPE', 'Every coverage item and restore check requires distinct evidence.');
  const restore = { schemaVersion: 1, status: 'complete', sourceProjectRef: projectRef,
    targetProjectRef: report.targetProjectRef, releaseCommit: report.sourceCommit,
    completedAt: report.completedAt, backupSha256: report.backupSha256, dumpSha256: report.dumpSha256,
    rpoMinutes: report.rpoMinutes, rtoMinutes: report.rtoMinutes, failures: [],
    checks, productionModified: false, containsSecretValues: false,
    reportSha256: digest(report), isolatedInstanceSha256: report.isolatedInstanceSha256, imageSha256: report.imageSha256,
    ...(report.continuation ? { continuation: projectRehearsal(report.continuation, manifest, environment, projectRef) } : {}) };
  const completedAt = Date.parse(report.completedAt);
  demand(!periodic || (completedAt <= now && now - completedAt <= restoreQualificationMaxAgeMs),
    'CONTROL_RESTORE', 'Periodic restore qualification is stale or dated in the future.');
  demand(assessRestore({ environment, projectRef, manifest, backup, restore, recoveryPoint,
    now: periodic ? completedAt : now, maxAgeMs }).status === 'verified',
    'CONTROL_RESTORE', 'The authenticated restore did not pass recovery policy.');
  return { schemaVersion: periodic ? 2 : 1, kind: 'release-operational-controls', status: 'verified',
    ...(periodic ? { purpose, recoveryCompatibility: report.recoveryCompatibility } : {}),
    environment, projectRef, sourceCommit: manifest.source.commit, releaseId: manifest.id,
    runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT, capturedAt: new Date(now).toISOString(),
    expiresAt: new Date(periodic
      ? Math.min(completedAt + restoreQualificationMaxAgeMs, Date.parse(custody.archive.retentionUntil))
      : Math.min(Date.parse(custody.startedAt) + maxAgeMs, now + (report.continuation ? 900000 : maxAgeMs))).toISOString(),
    containsSecretValues: false, backup, restore, custody: recoveryPoint };
}

// Project only bounded, public rehearsal fields. Full plan and ledger equality
// is checked against live observations in validateContinuationRehearsal.
function projectRehearsal(value, manifest, environment, projectRef) {
  const hashes = ['failedPlanSha256', 'currentPlanSha256', 'observedLedgerSha256', 'beforeLedgerSha256',
    'afterLedgerSha256', 'pendingManifestSha256'];
  const checks = ['atomicApplication', 'ledgerAfter', 'schemaAndPermissions', 'workerCompatibility'];
  demand(value.schemaVersion === 1 && value.kind === 'release-continuation-rehearsal' && value.status === 'verified' &&
    value.environment === environment && value.projectRef === projectRef && value.sourceCommit === manifest.source.commit &&
    value.releaseId === manifest.id && value.candidateSha256 === manifest.candidateSha256 &&
    hashes.every(key => HASH.test(value[key] ?? '')) && ['before', 'after', 'unchanged'].includes(value.observedLedgerState) &&
    Array.isArray(value.appliedVersions) && value.appliedVersions.every(v => /^\d{14}$/u.test(v)) &&
    new Date(value.completedAt).toISOString() === value.completedAt && checks.every(key => value.checks?.[key] === 'passed') &&
    Object.keys(value.checks).length === checks.length, 'CONTROL_REHEARSAL', 'Invalid correction rehearsal.');
  return Object.fromEntries(['schemaVersion', 'kind', 'status', 'environment', 'projectRef', 'sourceCommit',
    'releaseId', 'candidateSha256', ...hashes, 'observedLedgerState', 'appliedVersions', 'completedAt', 'checks']
    .map(key => [key, value[key]]));
}
