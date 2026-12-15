import { COMMIT, HASH, demand, digest } from './common.mjs';
import { validateTrustedRun } from './github.mjs';
import { validateManifest } from './manifest.mjs';
import { classifyLedgerAgainstPlan } from './migrations.mjs';
import { PHASES, validateReceipt } from './receipts.mjs';

const CLASSES = ['A', 'B', 'C'];
const WORKFLOWS = { staging: '.github/workflows/deploy-staging.yml', production: '.github/workflows/promote-production.yml' };
const RECOVERY_WORKFLOW = '.github/workflows/release-recovery.yml';
const REF_FIELDS = ['runId', 'runAttempt', 'workflow', 'artifactId', 'artifactDigest', 'sourceCommit', 'releaseId', 'candidateSha256', 'receiptSha256'];
const compact = value => Object.fromEntries(REF_FIELDS.map(key => [key, value[key]]));
const same = (left, right) => left === undefined || right === undefined ? left === right : digest(left) === digest(right);
const candidateIdentity = manifest => ({ releaseId: manifest.id, candidateSha256: manifest.candidateSha256, sourceCommit: manifest.source.commit });
const nullableHash = value => value === null || HASH.test(value ?? '');

function checkedReference(reference, environment) {
  demand(reference && Number.isSafeInteger(reference.runId) && reference.runId > 0 &&
    Number.isSafeInteger(reference.runAttempt) && reference.runAttempt > 0 &&
    Number.isSafeInteger(reference.artifactId) && reference.artifactId > 0 &&
    [WORKFLOWS[environment], RECOVERY_WORKFLOW].includes(reference.workflow) &&
    /^sha256:[a-f0-9]{64}$/u.test(reference.artifactDigest ?? '') &&
    COMMIT.test(reference.sourceCommit ?? '') && HASH.test(reference.candidateSha256 ?? '') &&
    HASH.test(reference.receiptSha256 ?? '') &&
    reference.releaseId === `release-${reference.sourceCommit.slice(0, 12)}-${reference.candidateSha256.slice(0, 16)}`,
  'CONTINUATION_REFERENCE', 'Continuation evidence has an incomplete workflow attempt or immutable artifact identity.');
  return compact(reference);
}

/** This is an identity projection, not a replacement for authenticating the
 * referenced run and immutable artifact through the canonical GitHub loader. */
export function continuationAttemptIdentity(evidence) {
  return {
    runId: evidence.origin.run.id, runAttempt: evidence.origin.run.run_attempt,
    workflow: evidence.origin.run.path, artifactId: evidence.origin.artifact.id,
    artifactDigest: evidence.origin.artifact.digest, sourceCommit: evidence.manifest.source.commit,
    releaseId: evidence.manifest.id, candidateSha256: evidence.manifest.candidateSha256,
    receiptSha256: evidence.receipt.receiptSha256,
  };
}

function checkedRisk(risk) {
  demand(risk && CLASSES.includes(risk.class) && typeof risk.requiresMaintenance === 'boolean' &&
    (risk.class !== 'C' || risk.requiresMaintenance), 'CONTINUATION_RISK', 'The failed attempt must retain its effective release risk.');
  for (const field of ['requiredWorkers', 'affectedCallers']) demand(Array.isArray(risk[field]) &&
    risk[field].every(value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_./:-]*$/u.test(value)),
  'CONTINUATION_RISK', 'The failed attempt has incomplete worker or caller compatibility requirements.');
  return { class: risk.class, requiresMaintenance: risk.requiresMaintenance,
    requiredWorkers: [...new Set(risk.requiredWorkers)].sort(), affectedCallers: [...new Set(risk.affectedCallers)].sort() };
}

function mergeRisks(risks, inheritedHold = false) {
  const checked = risks.map(checkedRisk);
  const riskClass = CLASSES[Math.max(...checked.map(risk => CLASSES.indexOf(risk.class)))];
  return { class: riskClass, requiresMaintenance: inheritedHold || checked.some(risk => risk.requiresMaintenance),
    requiredWorkers: [...new Set(checked.flatMap(risk => risk.requiredWorkers))].sort(),
    affectedCallers: [...new Set(checked.flatMap(risk => risk.affectedCallers))].sort() };
}

function savedHold(evidence) {
  if (evidence.hold) return evidence.hold;
  if (evidence.receipt.maintenanceHold) return evidence.receipt.maintenanceHold;
  const step = evidence.receipt.steps?.maintenance;
  if (step?.status === 'verified' && step.holdStatus) {
    const { holdStatus, ...hold } = step;
    return { ...hold, status: holdStatus };
  }
  return null;
}

function originalHold(hold) {
  return hold?.kind === 'release-worker-maintenance-adopted' ? hold.originalHold : hold;
}

function checkedHold(hold, { environment, projectRef, manifest }) {
  if (!hold) return null;
  demand(hold.schemaVersion === 1 && ['release-worker-maintenance', 'release-worker-maintenance-adopted'].includes(hold.kind) &&
    ['captured', 'paused', 'held', 'hold_failed', 'resumed'].includes(hold.status) &&
    hold.environment === environment && hold.projectRef === projectRef &&
    hold.releaseId === manifest.id && hold.sourceCommit === manifest.source.commit &&
    Array.isArray(hold.jobs) && hold.priorStateSha256 === digest(hold.jobs),
  'CONTINUATION_HOLD', 'The authenticated maintenance checkpoint does not belong to the failed candidate.');
  const ids = new Set();
  for (const job of hold.jobs) {
    demand(Number.isSafeInteger(job.jobId) && job.jobId > 0 && !ids.has(job.jobId) &&
      typeof job.jobName === 'string' && job.jobName.length > 0 && typeof job.active === 'boolean' &&
      typeof job.schedule === 'string' && HASH.test(job.commandSha256 ?? '') && HASH.test(job.identitySha256 ?? ''),
    'CONTINUATION_HOLD', 'The authenticated maintenance checkpoint has incomplete original worker states.');
    ids.add(job.jobId);
  }
  if (hold.kind === 'release-worker-maintenance-adopted') {
    const root = hold.originalHold;
    demand(root?.kind === 'release-worker-maintenance' && root.environment === environment && root.projectRef === projectRef &&
      same(root.jobs, hold.jobs) && root.priorStateSha256 === hold.priorStateSha256,
    'CONTINUATION_HOLD_LINEAGE', 'An adopted hold must retain the original snapshot and active flags unchanged.');
    validateContinuationProof(hold.continuation, { environment, projectRef, manifest });
    demand(hold.continuation.originalHold?.sha256 === digest(root), 'CONTINUATION_HOLD_LINEAGE', 'The adopted hold changed its original checkpoint.');
  }
  return hold;
}

function checkedEvidence(evidence, { configuration, environment }) {
  demand(evidence?.manifest && evidence.receipt && evidence.plan && evidence.origin?.run && evidence.origin.artifact,
    'CONTINUATION_EVIDENCE', 'The exact failed manifest, receipt, saved migration plan, and authenticated artifact are required.');
  const manifest = validateManifest(evidence.manifest);
  demand(same(manifest.repository, configuration.repository), 'CONTINUATION_REPOSITORY', 'Failed release evidence belongs to another repository.');
  const run = validateTrustedRun(evidence.origin.run, { configuration, kind: environment, allowFailure: true });
  demand(['failure', 'cancelled', 'timed_out'].includes(run.conclusion), 'CONTINUATION_FAILED_RUN', 'Continuation requires a completed failed or interrupted release attempt.');
  const reference = checkedReference(continuationAttemptIdentity(evidence), environment);
  const artifact = evidence.origin.artifact;
  demand(artifact.runId === run.id && artifact.runAttempt === run.run_attempt && artifact.workflow === run.path &&
    artifact.sourceCommit === run.head_sha && artifact.name === `econovaria-${environment}-release-${run.run_attempt}`,
  'CONTINUATION_ARTIFACT', 'Failed release artifact belongs to another workflow run attempt.');
  if (run.path === WORKFLOWS.staging) demand(manifest.source.commit === run.head_sha,
    'CONTINUATION_SOURCE', 'Staging failure source differs from the authenticated workflow source.');
  const receipt = validateReceipt(evidence.receipt, { manifest, configuration, environment,
    runId: run.id, runAttempt: run.run_attempt, requireComplete: false, checkAge: false });
  demand(['failed', 'running'].includes(receipt.status) && PHASES.includes(receipt.phase) &&
    receipt.operation === (run.path === RECOVERY_WORKFLOW ? 'recover' : environment),
  'CONTINUATION_RECEIPT', 'Continuation requires the original incomplete receipt from the selected operation.');
  const projectRef = configuration.environments[environment].supabase.projectRef;
  const plan = evidence.plan;
  classifyLedgerAgainstPlan({ plan, ledger: plan.beforeLedger });
  demand(plan.target.environment === environment && plan.target.projectRef === projectRef &&
    same(plan.manifest, manifest.migrations), 'CONTINUATION_PLAN_SOURCE', 'Saved migration plan belongs to another target or source candidate.');
  const preflight = receipt.steps?.preflight;
  demand(preflight?.status === 'verified' && preflight.planSha256 === plan.planSha256 &&
    preflight.beforeLedgerSha256 === plan.beforeLedgerSha256 && preflight.afterLedgerSha256 === plan.afterLedgerSha256,
  'CONTINUATION_PLAN_RECEIPT', 'The failed receipt does not authenticate this complete saved migration plan.');
  const risk = checkedRisk(receipt.risk);
  const minimum = mergeRisks([risk, { class: plan.riskClass, requiresMaintenance: plan.requiresMaintenance,
    requiredWorkers: plan.requiredWorkers, affectedCallers: plan.affectedCallers }]);
  demand(same(risk, minimum), 'CONTINUATION_RISK', 'The failed receipt downgraded its recorded migration requirements.');
  const currentHold = savedHold(evidence);
  const inheritedHold = !currentHold ? evidence.inheritedHold ?? receipt.inheritedMaintenanceHold : null;
  let holdSource = currentHold ? candidateIdentity(manifest) : null;
  let inheritedProof;
  if (inheritedHold) {
    inheritedProof = validateContinuationProof(receipt.continuationProof, { manifest, environment, projectRef });
    holdSource = inheritedProof.failed.maintenanceHoldSource;
    demand(holdSource && digest(inheritedHold) === inheritedProof.failed.maintenanceHoldSha256 &&
      inheritedHold.releaseId === holdSource.releaseId && inheritedHold.sourceCommit === holdSource.sourceCommit &&
      same(receipt.continuation?.root, inheritedProof.root) && same(receipt.continuation?.selected, compact(inheritedProof.failed)) &&
      same(receipt.continuation?.resolvedAttempts, inheritedProof.resolvedAttempts) &&
      same(receipt.continuation?.holdAnchor, inheritedProof.holdAnchor) &&
      same(receipt.continuation?.baseline, inheritedProof.baseline),
    'CONTINUATION_INHERITED_HOLD', 'An inherited snapshot must retain its older identity and the exact preceding continuation proof.');
    demand(same(risk, mergeRisks([risk, inheritedProof.riskFloor], true)),
      'CONTINUATION_RISK', 'An interrupted continuation downgraded its inherited maintenance requirements.');
  }
  const holdManifest = inheritedHold ? { id: holdSource.releaseId, source: { commit: holdSource.sourceCommit },
    candidateSha256: holdSource.candidateSha256 } : manifest;
  const hold = checkedHold(currentHold ?? inheritedHold, { environment, projectRef, manifest: holdManifest });
  if (inheritedHold) demand(inheritedProof.originalHold?.sha256 === digest(originalHold(hold)),
    'CONTINUATION_INHERITED_HOLD', 'An interrupted continuation changed the original worker-state anchor.');
  const maintenanceStarted = PHASES.indexOf(receipt.phase) >= PHASES.indexOf('maintenance') ||
    !['pending', 'not_required'].includes(receipt.steps?.maintenance?.status);
  demand(!risk.requiresMaintenance || !maintenanceStarted || hold,
    'CONTINUATION_HOLD_MISSING', 'Maintenance may have started but its authenticated original snapshot is missing.');
  if (evidence.originAdmission) demand(evidence.originAdmission.kind === 'release-web-origin-admission',
    'CONTINUATION_ORIGIN', 'The authenticated origin checkpoint has an unsupported identity.');
  const admission = [evidence.originAdmission, receipt.originAdmission, receipt.steps?.origins, preflight.originAdmission]
    .find(value => value?.kind === 'release-web-origin-admission') ?? null;
  if (admission) demand(admission.environment === environment && admission.projectRef === projectRef &&
    admission.releaseId === manifest.id && admission.sourceCommit === manifest.source.commit,
  'CONTINUATION_ORIGIN', 'The authenticated origin checkpoint belongs to another failed candidate.');
  return { manifest, receipt, plan, reference, risk, hold,
    holdKind: currentHold ? 'current' : inheritedHold ? 'inherited' : null, holdSource, originAdmission: admission };
}

function checkedMigrationPrefix(previous, candidate) {
  demand(Array.isArray(candidate) && candidate.length >= previous.length && same(candidate.slice(0, previous.length), previous),
    'CONTINUATION_MIGRATION_PREFIX', 'A continuation must retain every failed-candidate migration path, identity, order, and raw source hash.');
  let last = previous.at(-1).version;
  for (const row of candidate.slice(previous.length)) {
    demand(/^\d{14}$/u.test(row?.version ?? '') && row.version > last && /^[A-Za-z0-9_]+$/u.test(row.name ?? '') &&
      row.path === `backend/supabase/migrations/${row.version}_${row.name}.sql` && HASH.test(row.sha256 ?? '') &&
      same(row, { version: row.version, name: row.name, path: row.path, sha256: row.sha256 }),
    'CONTINUATION_MIGRATION_PREFIX', 'Forward correction migrations must append new, increasing canonical versions.');
    last = row.version;
  }
  return candidate.slice(previous.length);
}

function checkedLineage(lineage, { failed, root, anchor, original, environment }) {
  const rootReference = { ...root.reference, originalHoldSha256: root.hold ? digest(originalHold(root.hold)) : null };
  const holdAnchor = original ? { ...anchor.reference, originalHoldSha256: digest(original) } : null;
  const sameAttempt = same(root.reference, failed.reference);
  const value = lineage ?? { schemaVersion: 1, kind: 'econovaria-release-continuation', root: rootReference,
    selected: failed.reference, resolvedAttempts: [failed.reference], baseline: null, holdAnchor };
  demand(value.schemaVersion === 1 && value.kind === 'econovaria-release-continuation' &&
    same(value.root, rootReference) && same(value.selected, failed.reference) &&
    same(value.holdAnchor, holdAnchor) &&
    Array.isArray(value.resolvedAttempts) && value.resolvedAttempts.length > 0 && value.resolvedAttempts.length <= 100,
  'CONTINUATION_LINEAGE', 'Continuation lineage does not bind the authenticated root and selected failed attempt.');
  const refs = value.resolvedAttempts.map(item => checkedReference(item, environment));
  demand(same(refs, value.resolvedAttempts) && same(refs[0], root.reference) && same(refs.at(-1), failed.reference) &&
    new Set(refs.map(item => `${item.runId}:${item.runAttempt}`)).size === refs.length,
  'CONTINUATION_LINEAGE', 'Continuation lineage must preserve each exact attempt once in root-to-selected order.');
  if (value.baseline !== null) checkedReference(value.baseline, environment);
  demand(!holdAnchor || refs.some(item => same(item, anchor.reference)),
    'CONTINUATION_HOLD_ANCHOR', 'The original worker snapshot must belong to an authenticated attempt in this continuation chain.');
  const inherited = failed.receipt.continuation;
  if (sameAttempt) {
    demand(refs.length === 1 && !inherited, 'CONTINUATION_LINEAGE', 'A root failure cannot discard inherited continuation history.');
  } else {
    demand(inherited?.schemaVersion === 1 && inherited.kind === 'econovaria-release-continuation' &&
      same(inherited.root, rootReference) && same(inherited.baseline, value.baseline) &&
      same(inherited.resolvedAttempts, refs.slice(0, -1)) && same(inherited.selected, refs.at(-2)),
    'CONTINUATION_LINEAGE', 'The selected failure does not preserve the complete authenticated preceding attempt chain.');
    // A chain that began without maintenance may acquire its first snapshot in
    // the selected attempt. This adds an explicit anchor; it never rewrites the
    // original root failure or treats a later paused state as an original flag.
    const firstHold = inherited.holdAnchor === null && holdAnchor && same(anchor.reference, failed.reference) &&
      failed.holdKind === 'current' && failed.hold?.kind === 'release-worker-maintenance';
    demand(same(inherited.holdAnchor, holdAnchor) || firstHold,
      'CONTINUATION_HOLD_ANCHOR', 'An inherited original worker-state anchor cannot be replaced.');
  }
  return { rootReference, holdAnchor, refs, baseline: value.baseline };
}

/** Inputs must already have been downloaded by the exact-attempt GitHub
 * verifier. The CLI also authenticates every compact lineage reference and
 * merged-source ancestry. This pure gate checks their content binding; neither
 * a self-consistent digest nor this proof authenticates a caller-supplied file.
 * The orchestrator must then classify a FRESH live ledger against failed.plan,
 * replan the current source normally, and run all release phases again. */
export function validateContinuationEvidence({ manifest, failedEvidence, rootEvidence = failedEvidence,
  holdEvidence = rootEvidence, lineage, configuration, environment }) {
  validateManifest(manifest);
  demand(WORKFLOWS[environment] && configuration?.environments?.[environment] &&
    same(manifest.repository, configuration.repository), 'CONTINUATION_TARGET', 'Continuation candidate targets an unknown environment or repository.');
  const projectRef = configuration.environments[environment].supabase.projectRef;
  holdEvidence ??= rootEvidence;
  const failed = checkedEvidence(failedEvidence, { configuration, environment });
  const root = rootEvidence === failedEvidence ? failed : checkedEvidence(rootEvidence, { configuration, environment });
  const anchor = holdEvidence === rootEvidence ? root : holdEvidence === failedEvidence ? failed :
    checkedEvidence(holdEvidence, { configuration, environment });
  const appended = checkedMigrationPrefix(failed.manifest.migrations, manifest.migrations);
  checkedMigrationPrefix(root.manifest.migrations, failed.manifest.migrations);
  const sameCandidate = manifest.candidateSha256 === failed.manifest.candidateSha256;
  demand(sameCandidate || manifest.source.commit !== failed.manifest.source.commit,
    'CONTINUATION_SOURCE_IDENTITY', 'One immutable source commit cannot identify different continuation candidates.');
  const original = originalHold(anchor.hold);
  demand(!root.hold || root.hold.kind === 'release-worker-maintenance', 'CONTINUATION_ROOT_HOLD', 'Root evidence must retain the first original maintenance snapshot.');
  demand(!anchor.hold || anchor.hold.kind === 'release-worker-maintenance',
    'CONTINUATION_HOLD_ANCHOR', 'The worker-state anchor must contain the original snapshot, not a retagged adoption.');
  demand(!root.hold || same(root.hold, original), 'CONTINUATION_HOLD_ANCHOR', 'A root snapshot cannot be replaced by a later worker hold.');
  if (failed.hold) demand(original && same(originalHold(failed.hold), original),
    'CONTINUATION_HOLD_LINEAGE', 'The selected failure does not preserve the authenticated original worker snapshot.');
  const { rootReference, holdAnchor, refs, baseline } = checkedLineage(lineage, { failed, root, anchor, original, environment });
  const riskFloor = mergeRisks([failed.risk, root.risk, anchor.risk], Boolean(original));
  const content = {
    schemaVersion: 1, kind: 'release-continuation', status: 'verified', mode: sameCandidate ? 'same-candidate' : 'forward',
    environment, projectRef, candidate: candidateIdentity(manifest),
    failed: { ...failed.reference, planSha256: failed.plan.planSha256,
      maintenanceHoldSha256: failed.hold ? digest(failed.hold) : null,
      maintenanceHoldKind: failed.holdKind, maintenanceHoldSource: failed.holdSource,
      originAdmissionSha256: failed.originAdmission ? digest(failed.originAdmission) : null },
    root: rootReference, holdAnchor, resolvedAttempts: refs, baseline,
    originalHold: original ? { sha256: digest(original), releaseId: original.releaseId,
      sourceCommit: original.sourceCommit, priorStateSha256: original.priorStateSha256 } : null,
    beforeLedgerSha256: failed.plan.beforeLedgerSha256, afterLedgerSha256: failed.plan.afterLedgerSha256,
    migrationPrefix: { failedCount: failed.manifest.migrations.length, candidateCount: manifest.migrations.length,
      failedManifestSha256: digest(failed.manifest.migrations), candidateManifestSha256: digest(manifest.migrations),
      appendedVersions: appended.map(row => row.version), requiresRehearsal: appended.length > 0 },
    riskFloor,
  };
  return { ...content, continuationSha256: digest(content) };
}

export function validateContinuationProof(proof, { manifest, environment = proof?.environment, projectRef = proof?.projectRef } = {}) {
  const { continuationSha256, ...content } = proof ?? {};
  demand(proof?.schemaVersion === 1 && proof.kind === 'release-continuation' && proof.status === 'verified' &&
    ['same-candidate', 'forward'].includes(proof.mode) && digest(content) === continuationSha256 &&
    proof.environment === environment && proof.projectRef === projectRef && WORKFLOWS[environment] &&
    /^[a-z0-9]{20}$/u.test(projectRef ?? ''), 'CONTINUATION_PROOF', 'Continuation proof was changed or belongs to another target.');
  checkedReference(proof.failed, environment); checkedReference(proof.root, environment);
  demand(proof.candidate && COMMIT.test(proof.candidate.sourceCommit ?? '') && HASH.test(proof.candidate.candidateSha256 ?? '') &&
    proof.candidate.releaseId === `release-${proof.candidate.sourceCommit.slice(0, 12)}-${proof.candidate.candidateSha256.slice(0, 16)}` &&
    (proof.mode === 'same-candidate' ? proof.candidate.candidateSha256 === proof.failed.candidateSha256 &&
      proof.candidate.sourceCommit === proof.failed.sourceCommit : proof.candidate.sourceCommit !== proof.failed.sourceCommit),
  'CONTINUATION_PROOF', 'Continuation proof has inconsistent immutable candidate identities.');
  demand(HASH.test(proof.failed.planSha256 ?? '') && nullableHash(proof.failed.maintenanceHoldSha256) &&
    nullableHash(proof.failed.originAdmissionSha256) && nullableHash(proof.root.originalHoldSha256) &&
    HASH.test(proof.beforeLedgerSha256 ?? '') && HASH.test(proof.afterLedgerSha256 ?? ''),
  'CONTINUATION_PROOF', 'Continuation proof is missing the failed plan or checkpoint binding.');
  if (manifest) demand(same(proof.candidate, candidateIdentity(manifest)), 'CONTINUATION_PROOF', 'Continuation proof belongs to another candidate.');
  demand(Array.isArray(proof.resolvedAttempts) && proof.resolvedAttempts.length > 0 && proof.resolvedAttempts.length <= 100,
    'CONTINUATION_PROOF', 'Continuation proof is missing its resolved attempt chain.');
  const refs = proof.resolvedAttempts.map(item => checkedReference(item, environment));
  demand(same(refs, proof.resolvedAttempts) && same(refs[0], compact(proof.root)) && same(refs.at(-1), compact(proof.failed)) &&
    new Set(refs.map(item => `${item.runId}:${item.runAttempt}`)).size === refs.length,
  'CONTINUATION_PROOF', 'Continuation proof has an inconsistent resolved attempt chain.');
  const holdSource = proof.failed.maintenanceHoldSource;
  if (proof.failed.maintenanceHoldSha256 === null) demand(proof.failed.maintenanceHoldKind === null && holdSource === null,
    'CONTINUATION_PROOF', 'Continuation proof has an inconsistent empty maintenance checkpoint.');
  else demand(['current', 'inherited'].includes(proof.failed.maintenanceHoldKind) && holdSource &&
    refs.some(item => same(candidateIdentity({ id: item.releaseId, candidateSha256: item.candidateSha256,
      source: { commit: item.sourceCommit } }), holdSource)) &&
    (proof.failed.maintenanceHoldKind !== 'current' || same(holdSource, { releaseId: proof.failed.releaseId,
      sourceCommit: proof.failed.sourceCommit, candidateSha256: proof.failed.candidateSha256 })),
  'CONTINUATION_PROOF', 'Continuation proof lost the actual source identity of its maintenance checkpoint.');
  if (proof.baseline !== null) checkedReference(proof.baseline, environment);
  const prefix = proof.migrationPrefix;
  demand(Number.isSafeInteger(prefix?.failedCount) && prefix.failedCount > 0 && Number.isSafeInteger(prefix.candidateCount) &&
    prefix.candidateCount >= prefix.failedCount && HASH.test(prefix.failedManifestSha256 ?? '') && HASH.test(prefix.candidateManifestSha256 ?? '') &&
    Array.isArray(prefix.appendedVersions) && prefix.appendedVersions.every((version, i, rows) =>
      /^\d{14}$/u.test(version) && (i === 0 || rows[i - 1] < version)) &&
    prefix.candidateCount - prefix.failedCount === prefix.appendedVersions.length &&
    prefix.requiresRehearsal === (prefix.appendedVersions.length > 0) &&
    (proof.mode !== 'same-candidate' || !prefix.requiresRehearsal),
  'CONTINUATION_PROOF', 'Continuation proof has inconsistent migration-prefix or rehearsal requirements.');
  checkedRisk(proof.riskFloor);
  if (proof.originalHold) {
    const anchor = checkedReference(proof.holdAnchor, environment);
    demand(refs.some(item => same(item, anchor)) && HASH.test(proof.holdAnchor.originalHoldSha256 ?? '') &&
      proof.originalHold.sha256 === proof.holdAnchor.originalHoldSha256 &&
      (proof.root.originalHoldSha256 === null || proof.root.originalHoldSha256 === proof.originalHold.sha256) &&
      HASH.test(proof.originalHold.priorStateSha256 ?? '') && COMMIT.test(proof.originalHold.sourceCommit ?? '') &&
      proof.originalHold.sourceCommit === proof.holdAnchor.sourceCommit && proof.originalHold.releaseId === proof.holdAnchor.releaseId &&
      proof.riskFloor.requiresMaintenance, 'CONTINUATION_PROOF', 'Continuation proof lost the immutable worker-state authority.');
  }
  else demand(proof.root.originalHoldSha256 === null && proof.holdAnchor === null,
    'CONTINUATION_PROOF', 'Continuation proof discarded its original worker-state authority.');
  return proof;
}

export function continuationRisk({ risk, continuation }) {
  const proof = validateContinuationProof(continuation);
  return { ...risk, ...mergeRisks([risk, proof.riskFloor], Boolean(proof.originalHold)),
    reason: 'Current source requirements and the authenticated unresolved release risk floor.' };
}

/** Adds continuation-state binding to the real isolated restore observation.
 * This does not produce a restore receipt, replace assessRecovery(), or make a
 * locally supplied object trusted. The canonical controls loader authenticates
 * its producer and captureRecovery validates custody, scope, and isolation. */
export function validateContinuationRehearsal({ manifest, continuation, plan, ledgerOutcome, controls,
  now = Date.now(), maxAgeMs = 24 * 60 * 60 * 1000 }) {
  const proof = validateContinuationProof(continuation, { manifest });
  if (!proof.migrationPrefix.requiresRehearsal) return { status: 'not_required', scope: 'continuation-migration-rehearsal' };
  classifyLedgerAgainstPlan({ plan, ledger: plan.beforeLedger });
  demand(same(plan.manifest, manifest.migrations) && plan.target.environment === proof.environment &&
    plan.target.projectRef === proof.projectRef && ledgerOutcome?.status === 'PASS' &&
    ['before', 'after', 'unchanged'].includes(ledgerOutcome.state) &&
    ledgerOutcome.projectRef === proof.projectRef && ledgerOutcome.environment === proof.environment &&
    ledgerOutcome.planSha256 === proof.failed.planSha256 &&
    ledgerOutcome.beforeLedgerSha256 === proof.beforeLedgerSha256 && ledgerOutcome.afterLedgerSha256 === proof.afterLedgerSha256 &&
    ledgerOutcome.ledgerSha256 === plan.beforeLedgerSha256 &&
    ledgerOutcome.ledgerSha256 === (ledgerOutcome.state === 'after' ? proof.afterLedgerSha256 : proof.beforeLedgerSha256) &&
    (ledgerOutcome.state !== 'unchanged' || proof.beforeLedgerSha256 === proof.afterLedgerSha256),
  'CONTINUATION_REHEARSAL_PLAN', 'Continuation rehearsal must begin at the freshly classified complete live ledger and exact current plan.');
  const restore = controls?.restore;
  const rehearsal = restore?.continuation;
  const pending = plan.pending.map(({ version, name, path, sha256 }) => ({ version, name, path, sha256 }));
  const binding = {
    environment: proof.environment, projectRef: proof.projectRef, ...candidateIdentity(manifest),
    failedPlanSha256: proof.failed.planSha256, currentPlanSha256: plan.planSha256,
    observedLedgerSha256: ledgerOutcome.ledgerSha256, observedLedgerState: ledgerOutcome.state,
    beforeLedgerSha256: plan.beforeLedgerSha256, afterLedgerSha256: plan.afterLedgerSha256,
    pendingManifestSha256: digest(pending), appliedVersions: pending.map(row => row.version),
  };
  const time = now instanceof Date ? now.getTime() : now;
  const completed = Date.parse(rehearsal?.completedAt);
  const observed = Date.parse(controls?.observedAt);
  demand(Number.isFinite(time) && Number.isSafeInteger(maxAgeMs) && maxAgeMs > 0 &&
    controls?.origin?.workflow === RECOVERY_WORKFLOW && controls.origin.sourceCommit === manifest.source.commit &&
    Number.isSafeInteger(controls.origin.runId) && controls.origin.runId > 0 &&
    Number.isSafeInteger(controls.origin.runAttempt) && controls.origin.runAttempt > 0 &&
    Number.isSafeInteger(controls.origin.artifactId) && controls.origin.artifactId > 0 &&
    /^sha256:[a-f0-9]{64}$/u.test(controls.origin.artifactDigest ?? '') &&
    restore?.schemaVersion === 1 && restore.status === 'complete' && restore.releaseCommit === manifest.source.commit &&
    restore.sourceProjectRef === proof.projectRef && restore.productionModified === false &&
    HASH.test(restore.backupSha256 ?? '') && restore.backupSha256 === controls.backup?.archive?.sha256 &&
    rehearsal?.schemaVersion === 1 && rehearsal.kind === 'release-continuation-rehearsal' && rehearsal.status === 'verified' &&
    Object.entries(binding).every(([key, value]) => same(rehearsal[key], value)) &&
    ['atomicApplication', 'ledgerAfter', 'schemaAndPermissions', 'workerCompatibility']
      .every(check => rehearsal.checks?.[check] === 'passed') &&
    Object.values(rehearsal.checks ?? {}).every(value => value === 'passed') &&
    Number.isFinite(completed) && completed <= time && time - completed <= maxAgeMs &&
    Date.parse(restore.completedAt) >= completed && Date.parse(restore.completedAt) <= time &&
    Number.isFinite(observed) && observed >= completed && observed <= time && Date.parse(controls.expiresAt) > time,
  'CONTINUATION_REHEARSAL_REQUIRED', 'A trusted isolated restore must rehearse this exact forward plan from the observed failed-attempt ledger, including atomic SQL, schema, and worker compatibility.');
  return { status: 'verified', scope: 'continuation-migration-rehearsal', ...binding,
    completedAt: rehearsal.completedAt, rehearsalSha256: digest(rehearsal), restoreSha256: digest(restore),
    artifactId: controls.origin.artifactId, artifactDigest: controls.origin.artifactDigest };
}

function boundReceipt(manifest, receipt, { environment, projectRef, complete = false }) {
  validateManifest(manifest);
  const { receiptSha256, ...content } = receipt ?? {};
  demand(receipt?.schemaVersion === 1 && receipt.kind === 'econovaria-release-receipt' &&
    digest(content) === receiptSha256 && receipt.containsSecretValues === false &&
    receipt.releaseId === manifest.id && receipt.candidateSha256 === manifest.candidateSha256 &&
    receipt.sourceCommit === manifest.source.commit && receipt.environment === environment && receipt.projectRef === projectRef &&
    (!complete || (receipt.status === 'completed' && receipt.published === true &&
      PHASES.every(phase => ['verified', 'not_required'].includes(receipt.steps?.[phase]?.status)))),
  'CONTINUATION_PUBLICATION_RECEIPT', 'Publication identity must come from the exact authenticated candidate receipt.');
}

/** A successful source identity alone never authorizes a different deployment.
 * A bootstrap predecessor is intentionally identified only by its previously
 * observed immutable provider ID; it is not presented as a qualified release. */
export function validateContinuationPublication({ publication, manifest, failedEvidence, previousManifest, previousReceipt,
  continuation, environment, projectRef }) {
  const proof = validateContinuationProof(continuation, { manifest, environment, projectRef });
  boundReceipt(failedEvidence?.manifest, failedEvidence?.receipt, { environment, projectRef });
  demand(same(continuationAttemptIdentity(failedEvidence), compact(proof.failed)),
    'CONTINUATION_PUBLICATION_RECEIPT', 'Publication selection belongs to another failed attempt.');
  const absent = publication?.publicationState === 'absent' && publication.deploymentId === null && publication.sourceCommit === null;
  demand(publication?.status === 'verified' && publication.environment === environment && publication.projectRef === projectRef &&
    (absent ? environment === 'staging' : /^dpl_[a-zA-Z0-9]+$/u.test(publication.deploymentId ?? '') && COMMIT.test(publication.sourceCommit ?? '')),
  'CONTINUATION_PUBLICATION', 'The current provider publication must be observed with exact target, source, and deployment identity.');
  demand(!absent || (proof.baseline === null && failedEvidence.receipt.published === false &&
    failedEvidence.receipt.steps?.publication?.status !== 'verified'),
  'CONTINUATION_PUBLICATION', 'A known qualified or successfully published deployment cannot be replaced by publication absence.');
  const allowed = [];
  function candidatePublications(candidate, receipt, matched) {
    const steps = [receipt.steps?.web, receipt.steps?.publication].filter(step => step?.status === 'verified' && step.deploymentId !== undefined);
    const ids = new Set();
    for (const step of steps) {
      demand(/^dpl_[a-zA-Z0-9]+$/u.test(step.deploymentId ?? '') && step.environment === environment && step.projectRef === projectRef &&
        step.sourceCommit === candidate.source.commit, 'CONTINUATION_PUBLICATION_RECEIPT', 'A recorded deployment is not bound to its candidate and target.');
      ids.add(step.deploymentId);
      allowed.push({ deploymentId: step.deploymentId, sourceCommit: candidate.source.commit, matched, bootstrap: false });
    }
    demand(ids.size <= 1, 'CONTINUATION_PUBLICATION_RECEIPT', 'A release receipt records conflicting built and published deployment IDs.');
  }
  candidatePublications(failedEvidence.manifest, failedEvidence.receipt, 'failed-candidate');
  const earlier = failedEvidence.receipt.steps?.preflight?.publication;
  if (earlier !== undefined) {
    const priorProof = validateContinuationProof(failedEvidence.receipt.continuationProof,
      { manifest: failedEvidence.manifest, environment, projectRef });
    const priorLineage = failedEvidence.receipt.continuation;
    const provider = failedEvidence.receipt.steps.preflight.provider;
    const earlierAbsent = earlier?.publicationState === 'absent' && earlier.deploymentId === null && earlier.sourceCommit === null;
    demand(earlier?.status === 'verified' && earlier.environment === environment && earlier.projectRef === projectRef &&
      (earlierAbsent ? environment === 'staging' && proof.baseline === null && earlier.bootstrap === true :
        /^dpl_[a-zA-Z0-9]+$/u.test(earlier.deploymentId ?? '') && COMMIT.test(earlier.sourceCommit ?? '')) &&
      ['predecessor', 'failed-candidate'].includes(earlier.matched) && typeof earlier.bootstrap === 'boolean' &&
      earlier.continuationSha256 === priorProof.continuationSha256 &&
      earlier.failedReceiptSha256 === priorProof.failed.receiptSha256 &&
      provider?.status === 'verified' && provider.environment === environment && provider.projectRef === projectRef &&
      provider.sourceCommit === failedEvidence.manifest.source.commit && provider.previousDeploymentId === earlier.deploymentId &&
      same(priorProof.baseline, proof.baseline) && same(priorProof.root, proof.root) &&
      same(priorProof.resolvedAttempts, proof.resolvedAttempts.slice(0, -1)) &&
      priorLineage?.schemaVersion === 1 && priorLineage.kind === 'econovaria-release-continuation' &&
      same(priorLineage.root, priorProof.root) && same(priorLineage.holdAnchor, priorProof.holdAnchor) &&
      same(priorLineage.baseline, priorProof.baseline) && same(priorLineage.selected, compact(priorProof.failed)) &&
      same(priorLineage.resolvedAttempts, priorProof.resolvedAttempts),
    'CONTINUATION_PUBLICATION_RECEIPT', 'A retained continuation publication must preserve its exact provider observation, proof, and authenticated predecessor chain.');
    allowed.push({ deploymentId: earlier.deploymentId, sourceCommit: earlier.sourceCommit, matched: 'predecessor', bootstrap: earlier.bootstrap });
  }
  if (previousManifest || previousReceipt) {
    boundReceipt(previousManifest, previousReceipt, { environment, projectRef, complete: true });
    demand(proof.baseline && proof.baseline.sourceCommit === previousManifest.source.commit &&
      proof.baseline.releaseId === previousManifest.id && proof.baseline.candidateSha256 === previousManifest.candidateSha256 &&
      proof.baseline.receiptSha256 === previousReceipt.receiptSha256,
    'CONTINUATION_PUBLICATION_RECEIPT', 'The publication predecessor differs from the authenticated qualified baseline.');
    candidatePublications(previousManifest, previousReceipt, 'predecessor');
  } else {
    demand(proof.baseline === null, 'CONTINUATION_PUBLICATION_RECEIPT', 'The qualified predecessor receipt is missing.');
    const provider = failedEvidence.receipt.steps?.preflight?.provider;
    if (provider?.status === 'verified' && Object.hasOwn(provider, 'previousDeploymentId')) {
      demand(provider.environment === environment && provider.projectRef === projectRef &&
        provider.sourceCommit === failedEvidence.manifest.source.commit &&
        (/^dpl_[a-zA-Z0-9]+$/u.test(provider.previousDeploymentId ?? '') ||
          (environment === 'staging' && provider.previousDeploymentId === null)),
      'CONTINUATION_PUBLICATION_RECEIPT', 'Bootstrap predecessor is not an authenticated provider preflight observation.');
      allowed.push({ deploymentId: provider.previousDeploymentId, sourceCommit: null, matched: 'predecessor', bootstrap: true });
    }
  }
  const match = allowed.find(item => item.deploymentId === publication.deploymentId &&
    (item.sourceCommit === null || item.sourceCommit === publication.sourceCommit));
  demand(match, 'CONTINUATION_PUBLICATION', 'Current publication is not an exact authenticated predecessor or failed-candidate deployment.');
  return { status: 'verified', environment, projectRef, sourceCommit: publication.sourceCommit,
    deploymentId: publication.deploymentId, matched: match.matched, bootstrap: match.bootstrap,
    publicationState: absent ? 'absent' : 'present',
    failedReceiptSha256: proof.failed.receiptSha256, continuationSha256: proof.continuationSha256 };
}
