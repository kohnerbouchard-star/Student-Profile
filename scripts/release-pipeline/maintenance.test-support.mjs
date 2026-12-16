// Synthetic, content-bound fixtures for adapter and SQL tests. These fixtures
// do not authenticate GitHub or qualify any hosted control operation.
import { digest } from './common.mjs';

export function continuationCandidate(character = 'b') {
  const sourceCommit = character.repeat(40);
  const candidateSha256 = character.repeat(64);
  return { id: `release-${sourceCommit.slice(0, 12)}-${candidateSha256.slice(0, 16)}`,
    source: { commit: sourceCommit }, candidateSha256 };
}

export function continuationEvidence({ manifest = continuationCandidate('a'), hold, inheritedHold,
  originAdmission, environment = 'staging', projectRef = 'hyagywlfurjjscsfxhkr', runId = 101,
  continuation, continuationProof, steps = {} } = {}) {
  const workflow = `.github/workflows/${environment === 'production' ? 'promote-production' : 'deploy-staging'}.yml`;
  const run = { id: runId, run_attempt: 1, path: workflow, head_sha: manifest.source.commit,
    status: 'completed', conclusion: 'failure' };
  const artifact = { id: runId + 1000, digest: `sha256:${digest({ runId })}`, runId, runAttempt: 1,
    workflow, sourceCommit: run.head_sha, name: `econovaria-${environment}-release-1` };
  const plan = { planSha256: digest({ runId, kind: 'plan' }) };
  const content = { schemaVersion: 1, kind: 'econovaria-release-receipt', status: 'failed',
    environment, projectRef, releaseId: manifest.id, sourceCommit: manifest.source.commit,
    candidateSha256: manifest.candidateSha256, runId: String(runId), runAttempt: 1,
    containsSecretValues: false, steps,
    ...(hold ? { maintenanceHold: hold } : {}), ...(inheritedHold ? { inheritedMaintenanceHold: inheritedHold } : {}),
    ...(continuation ? { continuation } : {}), ...(continuationProof ? { continuationProof } : {}) };
  return { manifest, receipt: { ...content, receiptSha256: digest(content) }, plan, origin: { run, artifact },
    ...(hold ? { hold } : {}), ...(inheritedHold ? { inheritedHold } : {}), ...(originAdmission ? { originAdmission } : {}) };
}

export function continuationReference(evidence) {
  return { runId: evidence.origin.run.id, runAttempt: evidence.origin.run.run_attempt,
    workflow: evidence.origin.run.path, artifactId: evidence.origin.artifact.id,
    artifactDigest: evidence.origin.artifact.digest, releaseId: evidence.manifest.id,
    sourceCommit: evidence.manifest.source.commit, candidateSha256: evidence.manifest.candidateSha256,
    receiptSha256: evidence.receipt.receiptSha256 };
}

export function continuationEnvelope({ manifest = continuationCandidate('b'), selected, root = selected,
  holdAnchor = root, attempts = root === selected ? [root] : [root, selected], baseline = null } = {}) {
  const selectedHold = selected.hold ?? selected.inheritedHold ?? null;
  const original = holdAnchor?.hold ?? null;
  const selectedRef = continuationReference(selected);
  const rootRef = { ...continuationReference(root), originalHoldSha256: root.hold ? digest(root.hold) : null };
  const anchorRef = original ? { ...continuationReference(holdAnchor), originalHoldSha256: digest(original) } : null;
  const source = selectedHold ? attempts.map((item) => item.manifest).find((item) =>
    item.id === selectedHold.releaseId && item.source.commit === selectedHold.sourceCommit) : null;
  const proofContent = { schemaVersion: 1, kind: 'release-continuation', status: 'verified',
    mode: manifest.candidateSha256 === selected.manifest.candidateSha256 ? 'same-candidate' : 'forward',
    environment: selected.receipt.environment, projectRef: selected.receipt.projectRef,
    candidate: { releaseId: manifest.id, sourceCommit: manifest.source.commit, candidateSha256: manifest.candidateSha256 },
    failed: { ...selectedRef, planSha256: selected.plan.planSha256,
      maintenanceHoldSha256: selectedHold ? digest(selectedHold) : null,
      maintenanceHoldKind: selectedHold ? selected.hold ? 'current' : 'inherited' : null,
      maintenanceHoldSource: source ? { releaseId: source.id, sourceCommit: source.source.commit,
        candidateSha256: source.candidateSha256 } : null,
      originAdmissionSha256: selected.originAdmission ? digest(selected.originAdmission) : null },
    root: rootRef, holdAnchor: anchorRef, resolvedAttempts: attempts.map(continuationReference), baseline,
    originalHold: original ? { sha256: digest(original), releaseId: original.releaseId,
      sourceCommit: original.sourceCommit, priorStateSha256: original.priorStateSha256 } : null,
    beforeLedgerSha256: '1'.repeat(64), afterLedgerSha256: '2'.repeat(64),
    migrationPrefix: { failedCount: 1, candidateCount: 1, failedManifestSha256: '3'.repeat(64),
      candidateManifestSha256: '3'.repeat(64), appendedVersions: [], requiresRehearsal: false },
    riskFloor: { class: original ? 'C' : 'A', requiresMaintenance: Boolean(original), requiredWorkers: [], affectedCallers: [] } };
  const proof = { ...proofContent, continuationSha256: digest(proofContent) };
  const lineage = { schemaVersion: 1, kind: 'econovaria-release-continuation', root: rootRef,
    selected: selectedRef, resolvedAttempts: proof.resolvedAttempts, baseline, holdAnchor: anchorRef };
  return { selected, root, lineage, proof, ...(original ? { holdAnchor } : {}) };
}
