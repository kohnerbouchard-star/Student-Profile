#!/usr/bin/env node
import { appendFile, lstat, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { COMMIT, HASH, demand, digest, hash, loadJson, run, writeJson } from './common.mjs';
import { assertMutationContext, loadConfiguration } from './configuration.mjs';
import { assertSource, buildManifest, validateManifest, verifyManifestSource } from './manifest.mjs';
import { discoverMigrations, planMigrations } from './migrations.mjs';
import { createGitHub, qualificationBinding, qualifyStagingCandidate } from './github.mjs';
import { runEnrollment, rollbackBundle } from './enrollment.mjs';
import { requirePreparationDispatch, verifyPreparation } from './preparation.mjs';
import { createAdapters, databaseEnvironment } from './adapters.mjs';
import { restoreOffline, rehearseSynthetic } from './restore.mjs';
import { createIngress } from './ingress.mjs';
import { assertBackupContext, backupSource, checkBackupHealth, checkCustodyReceipt } from './backup-evidence.mjs';
import { attestControls } from './controls.mjs';
import { captureDatabase } from './custody.mjs';
import { deploymentPlan } from '../edge-function-inventory/deployment-plan.mjs';
import { validateControlArtifact } from './recovery.mjs';
import { recoveryProcedureSha256 } from './recovery-compatibility.mjs';
import { preflightAcceptance, verifyAcceptance } from './acceptance.mjs';
import { executeRelease } from './orchestrator.mjs';
import { newReceipt, PHASES, receiptSummary, sealReceipt, validateReceipt } from './receipts.mjs';
import { verifySchemaReference } from './schema.mjs';
import { compareSchemaSnapshots } from './schema-compare.mjs';
import { auditWorkflowInventory } from './workflow-inventory.mjs';
import { validateContinuationEvidence } from './continuation.mjs';

const COMMANDS = Object.freeze({
  'backup-health': ['output'], 'qualify-staging': ['output'],
  'rehearse-ingress': ['output'],
  'restore-offline': ['receipt', 'archive', 'output'], 'rehearse-synthetic': ['output'],
  controls: ['environment', 'output'], custody: ['environment', 'output'], validate: ['output'], candidate: ['source', 'output'],
  staging: ['candidate', 'output', 'continue-from-run', 'continue-from-attempt'],
  production: ['candidate-run', 'candidate', 'staging-receipt', 'output', 'continue-from-run', 'continue-from-attempt'],
  'verify-run': ['run-id', 'kind', 'allow-incomplete', 'output'],
  verify: ['environment', 'candidate', 'output'],
  recover: ['environment', 'candidate-run', 'candidate', 'current-receipt', 'output'],
});
export function parseArguments(argv) {
  const [command, ...args] = argv;
  demand(Object.hasOwn(COMMANDS, command), 'COMMAND', `Command must be one of: ${Object.keys(COMMANDS).join(', ')}.`);
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index]; const key = flag?.slice(2); const value = args[index + 1];
    demand(flag?.startsWith('--') && COMMANDS[command].includes(key) && !Object.hasOwn(options, key) &&
      value && !value.startsWith('--'), 'ARGUMENT', 'Unknown, duplicate, or incomplete command argument.');
    options[key] = value;
  }
  demand((options['continue-from-run'] === undefined) === (options['continue-from-attempt'] === undefined),
    'CONTINUATION_SELECTION', 'Continuation requires both the failed run ID and its exact attempt.');
  for (const key of ['continue-from-run', 'continue-from-attempt']) if (options[key] !== undefined)
    demand(/^[1-9]\d*$/u.test(options[key]) && Number.isSafeInteger(Number(options[key])),
      'CONTINUATION_SELECTION', 'Continuation run and attempt must be positive safe integers.');
  demand(options.output, 'OUTPUT', '--output is required for durable evidence.');
  return { command, options };
}
const required = (options, key) => { demand(options[key], 'ARGUMENT', `--${key} is required.`); return options[key]; };

export async function validateSource(root) {
  const { configuration } = await loadConfiguration(root);
  const inventory = auditWorkflowInventory({ root });
  const catalog = await loadJson(path.join(root, 'backend/supabase/edge-function-manifest.json'));
  const expected = ['web-player-writes', 'web-staff-writes', 'business-worker', 'standard-fx-worker',
    ...deploymentPlan(catalog).map(item => 'edge-' + item.slug)].sort();
  for (const target of Object.values(configuration.environments))
    demand(digest([...target.maintenance.externalCallers].sort()) === digest(expected),
      'CALLER_INVENTORY', 'Reconcile external ingress inventory with the deployed Edge catalog.');
  const migrations = discoverMigrations(root);
  const vercel = await loadJson(path.join(root, 'vercel.json'));
  demand(vercel.git?.deploymentEnabled === false && !vercel.alias, 'PUBLICATION_BYPASS',
    'Automatic Git deployments and source-level domain aliases must be absent; only the canonical provider promotion may publish.');
  const retired = await loadJson(path.join(root, 'config/release/retired-code.json'));
  for (const { path: file, sha256 } of retired.files) {
    demand(/^[a-f0-9]{64}$/u.test(sha256), 'RETIRED_DIGEST', 'Retired source provenance is incomplete.');
    demand(!path.isAbsolute(file) && !file.split('/').includes('..'), 'RETIRED_PATH', 'Invalid retired source path.');
    try { await readFile(path.join(root, file)); demand(false, 'RETIRED_RELEASE_CODE', 'An executable historical release path was restored.'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return { status: 'verified', scope: 'source-only', hostedReleaseVerified: false,
    configurationSha256: digest(configuration), migrationCount: migrations.length,
    workflowCount: inventory.workflowCount, retiredWorkflowCount: inventory.retiredWorkflowCount, retiredCodeCount: retired.files.length };
}

// Look up independently verified recovery points only at the risk boundary.
// A continuation must additionally rehearse the exact corrective candidate.
export async function operationalEvidence(github, manifest, environment, directory, configuration, { exact, procedureSha256 }) {
  const independent = environment === 'production' && !exact;
  const periodic = independent;
  const maxAgeMs = periodic ? configuration.recovery.restoreQualificationMaxAgeMs : exact ? 900000 : configuration.recovery.maxAgeMs;
  const origin = await github.controls(independent ? undefined : manifest.source.commit, environment,
    periodic ? { purpose: 'periodic', maxAgeMs } : {});
  demand(origin, 'CONTROLS_UNAVAILABLE', 'A signed restore for this migration is required.');
  await github.download(origin, directory);
  const value = await loadJson(path.join(directory, environment + '.json'));
  const target = configuration.environments[environment];
  const controls = validateControlArtifact(value, { manifest, environment, projectRef: target.supabase.projectRef,
    configuration, origin, independent, periodic, maxAgeMs });
  const point = controls.recoveryPoint;
  demand(point && controls.backup && controls.restore, 'CONTROLS_UNAVAILABLE', 'Missing recovery point.');
  const custody = await github.verifyRun({ kind: 'custody', runId: point.runId,
    runAttempt: point.runAttempt, expectedCommit: point.backupCommit });
  const { coverage, ...receipt } = controls.backup;
  receipt.status = 'verified';
  demand(custody.artifact.id === point.artifactId && custody.artifact.digest === point.artifactDigest &&
    digest(receipt) === point.receiptSha256, 'CONTROL_CUSTODY', 'Custody evidence changed or expired.');
  checkCustodyReceipt(receipt, custody, target);
  if (periodic) {
    demand(HASH.test(procedureSha256 ?? ''), 'RECOVERY_PROCEDURE', 'Current recovery procedure identity is required.');
    const latest = await github.latestBackup(environment);
    demand(latest, 'CONTROLS_UNAVAILABLE', 'A successful fresh production capture is required.');
    const freshDirectory = path.join(directory, 'fresh-capture');
    await github.download(latest, freshDirectory);
    const fresh = await loadJson(path.join(freshDirectory, 'database-custody.json'));
    checkCustodyReceipt(fresh, latest, target);
    const expiresAt = Math.min(Date.parse(fresh.startedAt) + configuration.recovery.maxAgeMs,
      Date.parse(controls.expiresAt), Date.parse(fresh.archive.retentionUntil));
    demand(Number.isFinite(expiresAt) && expiresAt > Date.now(), 'RECOVERY_EXPIRED', 'The capture or periodic qualification has expired.');
    return { backup: { ...fresh, status: 'complete' }, procedureSha256, restoreQualification: controls,
      expiresAt: new Date(expiresAt).toISOString(),
      capture: { artifactId: latest.artifact.id, artifactDigest: latest.artifact.digest, runId: latest.run.id,
        runAttempt: latest.run.run_attempt, workflow: latest.run.path, receiptSha256: digest(fresh), backupCommit: fresh.sourceCommit } };
  }
  return controls;
}

async function authenticatedArtifact(github, origin, directory, { configuration, kind, allowIncomplete = false, checkAge = true, historyOnly = false }) {
  await github.download(origin, directory);
  const manifest = validateManifest(await loadJson(path.join(directory, 'manifest.json')));
  const receipt = await loadJson(path.join(directory, 'receipt.json'));
  demand(digest(manifest.repository) === digest(configuration.repository), 'MANIFEST_REPOSITORY', 'Release evidence belongs to another repository.');
  if (origin.run.path === '.github/workflows/deploy-staging.yml') demand(manifest.source.commit === origin.run.head_sha, 'STAGING_SOURCE', 'Staging run and candidate source differ.');
  await github.assertMerged(manifest.source.commit);
  if (historyOnly && kind === 'staging' && receipt.operation === 'prepare-database' &&
    origin.run.path === '.github/workflows/deploy-staging.yml' && origin.run.event === 'workflow_dispatch' &&
    origin.run.conclusion === 'success' && origin.run.run_attempt === 1) {
    validateReceipt(receipt, { manifest, environment: kind, configuration, runId: origin.run.id, runAttempt: 1, requireComplete: false });
    verifyPreparation({ receipt, manifest, plan: await loadJson(path.join(directory, 'migration-plan.json')) });
    return { manifest, receipt, origin, setupOnly: true };
  }
  if (historyOnly && kind === 'staging' && receipt.operation === 'first-enrollment' &&
    origin.run.path === '.github/workflows/deploy-staging.yml' && origin.run.event === 'workflow_dispatch' &&
    origin.run.conclusion === 'success' && origin.run.run_attempt === 1 && receipt.status === 'setup-only' &&
    receipt.rollbackBundle === rollbackBundle && receipt.published === false && receipt.databaseWriteAttempted === false &&
    receipt.binding?.commit === manifest.source.commit && receipt.binding.projectId === configuration.environments.staging.vercel.projectId) {
    validateReceipt(receipt, { manifest, environment: kind, configuration, runId: origin.run.id, runAttempt: 1, requireComplete: false });
    return { manifest, receipt, origin, setupOnly: true };
  }
  validateReceipt(receipt, { manifest, environment: kind, configuration, runId: origin.run.id,
    runAttempt: origin.run.run_attempt, requireComplete: !allowIncomplete, checkAge });
  demand(receipt.operation === (origin.run.path === '.github/workflows/release-recovery.yml' ? 'recover' : kind),
    'RECEIPT_OPERATION', 'Release evidence was produced by another operation.');
  return { manifest, receipt, origin };
}

async function optionalArtifactJson(directory, name) {
  const file = path.join(directory, name);
  try {
    const stat = await lstat(file);
    demand(stat.isFile() && stat.size > 0 && stat.size <= 16 * 1024 * 1024,
      'CONTINUATION_EVIDENCE_FILE', 'A continuation checkpoint must be a bounded regular artifact file.');
    return await loadJson(file);
  } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function attemptReference(evidence) {
  const { run: origin, artifact } = evidence.origin;
  return { runId: origin.id, runAttempt: origin.run_attempt, workflow: origin.path,
    artifactId: artifact.id, artifactDigest: artifact.digest, sourceCommit: evidence.manifest.source.commit,
    releaseId: evidence.manifest.id, candidateSha256: evidence.manifest.candidateSha256,
    receiptSha256: evidence.receipt.receiptSha256 };
}
const attemptKey = value => `${value.runId}:${value.runAttempt}`;
const sameReference = (left, right) => {
  const { originalHoldSha256: _left, ...a } = left;
  const { originalHoldSha256: _right, ...b } = right;
  return digest(a) === digest(b);
};

function validateAttemptReference(value, { root = false } = {}) {
  const fields = ['runId', 'runAttempt', 'workflow', 'artifactId', 'artifactDigest', 'sourceCommit', 'releaseId', 'candidateSha256', 'receiptSha256'];
  demand(value && typeof value === 'object' && Object.keys(value).every(key => fields.includes(key) || (root && key === 'originalHoldSha256')) &&
    ['runId', 'runAttempt', 'artifactId'].every(key => Number.isSafeInteger(value[key]) && value[key] > 0) &&
    ['.github/workflows/deploy-staging.yml', '.github/workflows/promote-production.yml', '.github/workflows/release-recovery.yml'].includes(value.workflow) &&
    /^sha256:[a-f0-9]{64}$/u.test(value.artifactDigest ?? '') && COMMIT.test(value.sourceCommit ?? '') &&
    /^release-[a-f0-9]{12}-[a-f0-9]{16}$/u.test(value.releaseId ?? '') &&
    HASH.test(value.candidateSha256 ?? '') && HASH.test(value.receiptSha256 ?? '') &&
    (!root || value.originalHoldSha256 === null || HASH.test(value.originalHoldSha256 ?? '')),
  'CONTINUATION_REFERENCE', 'Continuation lineage has an incomplete or invalid immutable attempt reference.');
  return value;
}

function validateLineageShape(lineage) {
  demand(lineage?.schemaVersion === 1 && lineage.kind === 'econovaria-release-continuation' &&
    Array.isArray(lineage.resolvedAttempts) && lineage.resolvedAttempts.length > 0 && lineage.resolvedAttempts.length <= 50,
  'CONTINUATION_LINEAGE', 'Continuation lineage must name its bounded, exact attempted chain.');
  validateAttemptReference(lineage.root, { root: true });
  if (lineage.holdAnchor !== null) validateAttemptReference(lineage.holdAnchor, { root: true });
  validateAttemptReference(lineage.selected);
  for (const reference of lineage.resolvedAttempts) validateAttemptReference(reference);
  if (lineage.baseline !== null) validateAttemptReference(lineage.baseline);
  demand(new Set(lineage.resolvedAttempts.map(attemptKey)).size === lineage.resolvedAttempts.length &&
    sameReference(lineage.root, lineage.resolvedAttempts[0]) &&
    sameReference(lineage.selected, lineage.resolvedAttempts.at(-1)),
  'CONTINUATION_LINEAGE', 'Continuation lineage is cyclic or does not bind its root and selected attempts.');
  return lineage;
}

async function continuationCheckpoints(evidence, directory, configuration, environment) {
  const plan = await optionalArtifactJson(directory, 'migration-plan.json');
  demand(plan, 'CONTINUATION_PLAN_REQUIRED', 'The selected attempt has no authenticated migration plan; select its last mutation attempt instead.');
  const checkpoint = await optionalArtifactJson(directory, `maintenance-${environment}-${evidence.manifest.id}.json`);
  const maintenance = evidence.receipt.steps?.maintenance;
  const copiedHold = maintenance?.status === 'verified' && maintenance.holdStatus
    ? (({ holdStatus, ...value }) => ({ ...value, status: holdStatus }))(maintenance) : null;
  const hold = checkpoint ?? evidence.receipt.maintenanceHold ?? copiedHold;
  const inheritedHold = evidence.receipt.inheritedMaintenanceHold ?? null;
  if (inheritedHold) demand(inheritedHold.environment === environment &&
    inheritedHold.projectRef === configuration.environments[environment].supabase.projectRef,
  'CONTINUATION_HOLD_TARGET', 'Inherited worker checkpoint belongs to another environment.');
  if (hold) {
    demand(hold.environment === environment && hold.projectRef === configuration.environments[environment].supabase.projectRef,
      'CONTINUATION_HOLD_TARGET', 'Worker checkpoint belongs to another environment.');
    if (checkpoint && evidence.receipt.maintenanceHold) demand(
      digest(checkpoint.jobs) === digest(evidence.receipt.maintenanceHold.jobs) && checkpoint.priorStateSha256 === evidence.receipt.maintenanceHold.priorStateSha256,
      'CONTINUATION_HOLD_CHANGED', 'The phase checkpoint and failure receipt disagree about original worker state.');
  }
  const originAdmission = await optionalArtifactJson(directory, `origin-admission-${environment}-${hash(evidence.manifest.id)}.json`)
    ?? evidence.receipt.originAdmission ?? null;
  if (originAdmission) demand(originAdmission.kind === 'release-web-origin-admission' && originAdmission.environment === environment &&
    originAdmission.projectRef === configuration.environments[environment].supabase.projectRef &&
    originAdmission.sourceCommit === evidence.manifest.source.commit && originAdmission.releaseId === evidence.manifest.id &&
    originAdmission.containsSecretValues === false, 'CONTINUATION_ORIGIN_TARGET', 'Origin checkpoint belongs to another candidate or environment.');
  return { ...evidence, plan, hold, inheritedHold, originAdmission };
}

function firstHoldAnchor(chain) {
  return chain.find(evidence => evidence.hold?.kind === 'release-worker-maintenance') ?? null;
}
const holdAnchorReference = evidence => evidence ? { ...attemptReference(evidence), originalHoldSha256: digest(evidence.hold) } : null;

/** An incomplete attempt is harmless only when its authenticated checkpoint
 * proves it stopped before every mutation phase. In particular, a running
 * maintenance/database/origins checkpoint can precede the catch handler that
 * would add the worker hold or commit-uncertainty flags. */
export function receiptStoppedBeforeMutation(receipt) {
  return ['running', 'failed'].includes(receipt.status) && ['qualification', 'preflight', 'recovery'].includes(receipt.phase) &&
    ['databaseWriteAttempted', 'databaseApplied', 'databaseCommitUncertain', 'published', 'workersResumed']
      .every(flag => receipt[flag] === false) &&
    ['runtimeMutationAttempted', 'recoveryRequired'].every(flag => receipt[flag] === undefined || receipt[flag] === false) &&
    !receipt.maintenanceHold && !receipt.inheritedMaintenanceHold && !receipt.originAdmission && !receipt.continuation &&
    PHASES.slice(PHASES.indexOf('maintenance')).every(phase => receipt.steps?.[phase]?.status === 'pending');
}

/** Return the last authenticated qualified state only after newer failed,
 * cancelled, interrupted, or active attempts have been accounted for. The
 * environment job lock surrounds this entire read and the subsequent release. */
export async function resolveReleaseHistory({ github, configuration, environment, directory, currentRunId, currentRunAttempt,
  manifest, continueFromRun, continueFromAttempt }) {
  const continuing = continueFromRun !== undefined || continueFromAttempt !== undefined;
  if (continuing) {
    demand([continueFromRun, continueFromAttempt].every(value => /^[1-9]\d*$/u.test(String(value)) && Number.isSafeInteger(Number(value))),
      'CONTINUATION_SELECTION', 'Select the exact failed run and attempt together.');
    validateManifest(manifest);
  }
  const cache = new Map();
  async function authenticate(origin, { checkpoints = false, historyOnly = false } = {}) {
    const key = `${origin.run.id}:${origin.run.run_attempt}`;
    const destination = path.join(directory, `${origin.run.id}-${origin.run.run_attempt}`);
    let evidence = cache.get(key);
    if (evidence) demand(evidence.origin.artifact.id === origin.artifact.id && evidence.origin.artifact.digest === origin.artifact.digest,
      'ARTIFACT_CHANGED', 'Historical release evidence changed during authentication.');
    else {
      evidence = await authenticatedArtifact(github, origin, destination,
        { configuration, kind: environment, allowIncomplete: origin.run.conclusion !== 'success', checkAge: false, historyOnly });
      if (evidence.setupOnly) return evidence;
      cache.set(key, evidence);
    }
    if (checkpoints && !evidence.plan) {
      evidence = await continuationCheckpoints(evidence, destination, configuration, environment);
      cache.set(key, evidence);
    }
    return evidence;
  }
  async function referenced(reference, { complete = false, checkpoints = !complete } = {}) {
    validateAttemptReference(reference);
    const origin = await github.verifyRun({ runId: reference.runId, runAttempt: reference.runAttempt, kind: environment, allowFailure: !complete });
    const evidence = await authenticate(origin, { checkpoints });
    demand(sameReference(reference, attemptReference(evidence)), 'CONTINUATION_REFERENCE_CHANGED', 'A referenced attempt differs from its authenticated artifact.');
    if (!complete) demand(origin.run.conclusion !== 'success' && ['failed', 'running'].includes(evidence.receipt.status),
      'CONTINUATION_NOT_FAILED', 'A continuation may resolve only failed or interrupted attempts.');
    return evidence;
  }
  async function authenticatedLineage(owner) {
    const lineage = validateLineageShape(owner.receipt.continuation);
    demand(!lineage.resolvedAttempts.some(reference => attemptKey(reference) === attemptKey(attemptReference(owner))),
      'CONTINUATION_CYCLE', 'A receipt cannot resolve its own run attempt.');
    const chain = [];
    for (let index = 0; index < lineage.resolvedAttempts.length; index++) {
      const evidence = await referenced(lineage.resolvedAttempts[index]);
      if (index === 0) demand(!evidence.receipt.continuation, 'CONTINUATION_ROOT', 'The root must be the original failed attempt.');
      else {
        const inherited = validateLineageShape(evidence.receipt.continuation);
        demand(digest(inherited.root) === digest(lineage.root) && digest(inherited.baseline) === digest(lineage.baseline) &&
          digest(inherited.holdAnchor) === digest(holdAnchorReference(firstHoldAnchor(chain))) &&
          digest(inherited.resolvedAttempts) === digest(lineage.resolvedAttempts.slice(0, index)) &&
          sameReference(inherited.selected, lineage.resolvedAttempts[index - 1]),
        'CONTINUATION_PREFIX', 'Every continued attempt must preserve the exact preceding authenticated chain.');
        await github.assertAncestor(chain.at(-1).manifest.source.commit, evidence.manifest.source.commit);
        const inheritedProof = validateContinuationEvidence({ manifest: evidence.manifest, failedEvidence: chain.at(-1), rootEvidence: chain[0],
          holdEvidence: firstHoldAnchor(chain) ?? chain[0], lineage: inherited, configuration, environment });
        demand(evidence.receipt.continuationProof && digest(evidence.receipt.continuationProof) === digest(inheritedProof),
          'CONTINUATION_PROOF_CHANGED', 'An intermediate continued attempt changed its authenticated plan or lineage proof.');
      }
      chain.push(evidence);
    }
    const root = chain[0]; const selected = chain.at(-1);
    const holdAnchor = firstHoldAnchor(chain);
    demand(lineage.root.originalHoldSha256 === (root.hold ? digest(root.hold) : null),
      'CONTINUATION_ORIGINAL_HOLD', 'Continuation lineage changed the original worker hold.');
    demand(digest(lineage.holdAnchor) === digest(holdAnchorReference(holdAnchor)),
      'CONTINUATION_HOLD_ANCHOR', 'Continuation did not preserve the first authenticated worker snapshot.');
    await github.assertAncestor(selected.manifest.source.commit, owner.manifest.source.commit);
    const baseline = lineage.baseline ? await referenced(lineage.baseline, { complete: true }) : null;
    if (baseline) demand(Date.parse(baseline.receipt.completedAt) < Date.parse(root.receipt.startedAt),
      'CONTINUATION_BASELINE', 'The qualified baseline must precede the original failed attempt.');
    const proof = validateContinuationEvidence({ manifest: owner.manifest, failedEvidence: selected, rootEvidence: root,
      holdEvidence: holdAnchor ?? root, lineage, configuration, environment });
    demand(owner.receipt.continuationProof && digest(owner.receipt.continuationProof) === digest(proof),
      'CONTINUATION_PROOF_CHANGED', 'The operative receipt does not preserve the verified proof for its exact authenticated lineage.');
    return { selected, root, holdAnchor, lineage, proof, baseline, chain };
  }

  let selected;
  if (continuing) {
    const origin = await github.verifyRun({ runId: continueFromRun, runAttempt: continueFromAttempt, kind: environment, allowFailure: true });
    selected = await authenticate(origin, { checkpoints: true });
    demand(origin.run.conclusion !== 'success' && ['failed', 'running'].includes(selected.receipt.status),
      'CONTINUATION_NOT_FAILED', 'Select a failed or interrupted release attempt.');
  }
  let previous = null; let previousResolution = null;
  const uncertain = []; const qualified = []; const observed = new Map();
  let inspected = 0;
  const boundaryTime = () => previousResolution
    ? previousResolution.baseline ? Date.parse(previousResolution.baseline.receipt.completedAt) : -Infinity
    : previous ? Date.parse(previous.receipt.completedAt) : -Infinity;
  for await (const pending of github.releaseAttempts(environment, { currentRunId, currentRunAttempt })) {
    if (!pending.mayStillRun && pending.historyUpperBound + 1000 < boundaryTime()) break;
    const attempt = await pending.inspect(); inspected++;
    if (attempt.activity.state === 'not_started') continue;
    const identity = { runId: attempt.run.id, runAttempt: attempt.run.run_attempt,
      endedAt: attempt.endedAt, active: attempt.run.status !== 'completed' };
    if (identity.active) { uncertain.push({ ...identity, reason: 'ACTIVE_OPERATION' }); continue; }
    if (!attempt.artifact) { uncertain.push({ ...identity, reason: attempt.artifactError ?? 'MISSING_MUTATION_EVIDENCE' }); continue; }
    try {
      const complete = attempt.run.conclusion === 'success';
      const evidence = await authenticate(attempt, { historyOnly: true });
      if (evidence.setupOnly) continue;
      const started = Date.parse(evidence.receipt.startedAt);
      demand(Number.isFinite(started) && started <= attempt.endedAt + 1000 &&
        (attempt.activity.startedAt === undefined || started >= attempt.activity.startedAt - 1000),
      'HISTORY_RECEIPT_TIME', 'Receipt does not belong to the execution interval of this attempt.');
      observed.set(attemptKey(identity), evidence);
      if (complete) {
        const completed = Date.parse(evidence.receipt.completedAt);
        demand(completed >= started && completed <= attempt.endedAt + 1000,
          'HISTORY_RECEIPT_TIME', 'Qualified receipt lies outside its workflow attempt.');
        const resolution = evidence.receipt.continuation ? await authenticatedLineage(evidence) : null;
        qualified.push(evidence);
        if (!previous || completed > Date.parse(previous.receipt.completedAt)) { previous = evidence; previousResolution = resolution; }
      } else if (!receiptStoppedBeforeMutation(evidence.receipt)) {
        uncertain.push({ ...identity, reason: 'UNRESOLVED_MUTATION', phase: evidence.receipt.phase,
          ...attemptReference(evidence) });
      }
    } catch (error) {
      uncertain.push({ ...identity, reason: /^[A-Z_0-9]+$/u.test(error.code ?? '') ? error.code : 'UNREADABLE_MUTATION_EVIDENCE' });
    }
  }
  const boundary = boundaryTime();
  const resolved = previousResolution?.lineage.resolvedAttempts ?? [];
  let unresolved = uncertain.filter(item => (item.active || !Number.isFinite(item.endedAt) || item.endedAt + 1000 >= boundary) &&
    !resolved.some(reference => item.reason === 'UNRESOLVED_MUTATION' && sameReference(reference, {
      runId: item.runId, runAttempt: item.runAttempt, workflow: item.workflow, artifactId: item.artifactId,
      artifactDigest: item.artifactDigest, sourceCommit: item.sourceCommit, releaseId: item.releaseId,
      candidateSha256: item.candidateSha256, receiptSha256: item.receiptSha256 })));
  let continuation = null;
  if (selected) {
    const inherited = selected.receipt.continuation ? await authenticatedLineage(selected) : null;
    const root = inherited?.root ?? selected;
    const chain = [...(inherited?.chain ?? []), selected];
    const baseline = previous ? attemptReference(previous) : null;
    demand(!inherited || digest(inherited.lineage.baseline) === digest(baseline),
      'CONTINUATION_BASELINE_CHANGED', 'The last qualified state changed after this failure chain began.');
    const references = chain.map(attemptReference);
    demand(references.length <= 50 && new Set(references.map(attemptKey)).size === references.length,
      'CONTINUATION_LINEAGE', 'Continuation chain is cyclic or exceeds its bounded length.');
    demand(unresolved.some(item => references.some(reference => attemptKey(item) === attemptKey(reference))) &&
      observed.has(attemptKey(attemptReference(selected))), 'CONTINUATION_NOT_UNRESOLVED', 'The selected chain is not the current unresolved deployment state.');
    const lineage = { schemaVersion: 1, kind: 'econovaria-release-continuation',
      root: { ...attemptReference(root), originalHoldSha256: root.hold ? digest(root.hold) : null },
      holdAnchor: holdAnchorReference(firstHoldAnchor(chain)), selected: attemptReference(selected), resolvedAttempts: references, baseline };
    if (previous) demand(Date.parse(previous.receipt.completedAt) < Date.parse(root.receipt.startedAt),
      'CONTINUATION_BASELINE', 'The original failure has already been superseded by a qualified release.');
    await github.assertAncestor(selected.manifest.source.commit, manifest.source.commit);
    const holdAnchor = firstHoldAnchor(chain);
    const proof = validateContinuationEvidence({ manifest, failedEvidence: selected, rootEvidence: root,
      holdEvidence: holdAnchor ?? root, lineage, configuration, environment });
    continuation = { selected, root, holdAnchor, lineage, proof };
    unresolved = unresolved.filter(item => !references.some(reference => item.reason === 'UNRESOLVED_MUTATION' && sameReference(reference, {
      runId: item.runId, runAttempt: item.runAttempt, workflow: item.workflow, artifactId: item.artifactId,
      artifactDigest: item.artifactDigest, sourceCommit: item.sourceCommit, releaseId: item.releaseId,
      candidateSha256: item.candidateSha256, receiptSha256: item.receiptSha256 })));
  }
  if (previousResolution) {
    const rootStarted = Date.parse(previousResolution.root.receipt.startedAt);
    const baselineCompleted = previousResolution.baseline ? Date.parse(previousResolution.baseline.receipt.completedAt) : -Infinity;
    demand(!qualified.some(evidence => Date.parse(evidence.receipt.completedAt) < rootStarted &&
      Date.parse(evidence.receipt.completedAt) > baselineCompleted),
    'CONTINUATION_BASELINE_CHANGED', 'Completed continuation did not identify the actual prior qualified baseline.');
  }
  if (unresolved.length) throw Object.assign(new Error(`The ${environment} release is blocked by unresolved run ${unresolved[0].runId}, attempt ${unresolved[0].runAttempt}. Explicit continuation may resolve only its authenticated failure chain.`),
    { code: 'RELEASE_HISTORY_UNRESOLVED', history: { status: 'blocked', environment, unresolved, inspected } });
  return { previous, continuation, history: { status: 'verified', environment, inspected,
    qualifiedRunId: previous?.origin.run.id ?? null, qualifiedRunAttempt: previous?.origin.run.run_attempt ?? null,
    continuation: continuation?.lineage ?? null } };
}

async function nativeReference(github, manifest, directory, stagingEnv) {
  const qualification = await github.qualification(manifest.source.commit);
  if (stagingEnv) {
    demand(stagingEnv.GITHUB_SHA === manifest.source.commit && stagingEnv.RELEASE_CI_BINDING === qualificationBinding(qualification),
      'QUALIFICATION_CHANGED', 'The staging source or native CI evidence changed after candidate validation.');
  }
  await github.download(qualification, directory);
  const reference = { schema: await loadJson(path.join(directory, 'schema.json')),
    catalog: await loadJson(path.join(directory, 'catalog.json')), source: await loadJson(path.join(directory, 'source.json')) };
  demand(Number(reference.source.runAttempt) === qualification.run.run_attempt, 'REFERENCE_ATTEMPT', 'Native reference belongs to a different CI attempt.');
  return { qualification, reference, referenceRunId: String(qualification.run.id) };
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const { command, options } = parseArguments(argv);
  const preparation = env.RELEASE_PREPARE_DATABASE === 'true';
  demand([undefined, 'false', 'true'].includes(env.RELEASE_PREPARE_DATABASE) &&
    (!preparation || (command === 'staging' && !options['continue-from-run'] &&
      !options['continue-from-attempt'] && env.RELEASE_FIRST_ENROLLMENT === 'false')),
  'PREPARATION_CONTEXT', 'Database preparation is exclusive to a fresh staging dispatch.');
  const root = process.cwd(); const output = path.resolve(options.output);
  const { configuration } = await loadConfiguration(root);
  if (command === 'rehearse-ingress') {
    demand(!env.CI && !env.GITHUB_ACTIONS, 'INGRESS_LOCAL_ONLY', 'Local rehearsal only.');
    const { rehearseIngress } = await import('./ingress-rehearsal.mjs');
    const result = await rehearseIngress();
    await writeJson(path.join(output, 'local-ingress.json'), result);
    return result;
  }
  if (command === 'rehearse-synthetic') {
    const result = await rehearseSynthetic(env);
    await writeJson(path.join(output, 'synthetic-restore.json'), result);
    return result;
  }
  if (command === 'restore-offline') {
    const receipt = await loadJson(required(options, 'receipt'));
    if (receipt.backupId !== undefined) await assertSource(root, receipt.sourceCommit);
    const manifest = receipt.backupId === undefined
      ? await buildManifest({ root, source: receipt.sourceCommit }) : backupSource(receipt.sourceCommit);
    const result = await restoreOffline({ receipt, manifest, target: configuration.environments[receipt.environment],
      file: required(options, 'archive'), env });
    await writeJson(path.join(output, 'database-restore.json'), result);
    return result;
  }
  if (command === 'validate') {
    const result = await validateSource(root); await writeJson(path.join(output, 'validation.json'), result); return result;
  }
  if (command === 'candidate') {
    await validateSource(root);
    const manifest = await buildManifest({ root, source: required(options, 'source') });
    await writeJson(path.join(output, 'manifest.json'), manifest);
    return { status: 'validated', releaseId: manifest.id, hostedReleaseVerified: false };
  }
  const github = createGitHub({ configuration, token: env.GH_TOKEN });
  if (command === 'qualify-staging') {
    const evidence = await qualifyStagingCandidate(github, configuration, env);
    const binding = qualificationBinding(evidence);
    await writeJson(path.join(output, 'qualification.json'), evidence.artifact);
    if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT, `ci_binding=${binding}\n`);
    return { status: 'verified', sourceCommit: evidence.run.head_sha, runId: evidence.run.id, runAttempt: evidence.run.run_attempt };
  }
  // Upstream archives are working inputs, never nested into the next release
  // artifact. This prevents recursive receipt growth and accidental republishing.
  const inputs = await mkdtemp(path.join(env.RUNNER_TEMP || os.tmpdir(), 'econovaria-release-inputs-'));
  if (command === 'backup-health') return checkBackupHealth({ configuration, env, github, inputs, output });
  if (command === 'custody') {
    const environment = required(options, 'environment');
    assertBackupContext(configuration, env, environment);
    await assertSource(root, env.GITHUB_SHA);
    await github.assertMerged(env.GITHUB_SHA);
    const target = configuration.environments[environment];
    const manifest = { ...backupSource(env.GITHUB_SHA), recoveryProcedureSha256: await recoveryProcedureSha256(root) };
    const pgEnv = databaseEnvironment({ databaseUrl: env.RELEASE_BACKUP_DB_URL,
      projectRef: target.supabase.projectRef, root, env, readOnly: true, statementTimeoutMs: 600000 });
    const result = await captureDatabase({ environment, target, manifest, env, pgEnv });
    await writeJson(path.join(output, 'database-custody.json'), result);
    return result;
  }
  if (command === 'controls') {
    const environment = required(options, 'environment');
    demand(['staging', 'production'].includes(environment) && env.GITHUB_EVENT_NAME === 'workflow_dispatch' &&
      env.GITHUB_WORKFLOW_REF === configuration.repository.fullName + '/.github/workflows/release-recovery.yml@refs/heads/main',
    'CUSTODY_CONTEXT', 'Only protected recovery dispatch can attest a restore.');
    assertMutationContext(environment, command, env, configuration);
    const manifest = await buildManifest({ root, source: env.GITHUB_SHA });
    await github.assertMerged(manifest.source.commit);
    const signed = JSON.parse(env.RELEASE_RESTORE_REPORT);
    const origin = await github.verifyRun({ kind: 'custody', runId: signed.report.runId, runAttempt: signed.report.runAttempt });
    if (origin.run.head_sha !== manifest.source.commit) await github.assertAncestor(origin.run.head_sha, manifest.source.commit);
    const directory = path.join(inputs, 'custody');
    await github.download(origin, directory);
    const result = attestControls({ custody: await loadJson(path.join(directory, 'database-custody.json')),
      origin, signed, manifest, target: configuration.environments[environment], env, maxAgeMs: configuration.recovery.maxAgeMs,
      restoreQualificationMaxAgeMs: configuration.recovery.restoreQualificationMaxAgeMs,
      procedureSha256: await recoveryProcedureSha256(root) });
    await writeJson(path.join(output, environment + '.json'), result);
    return result;
  }
  if (command === 'verify-run') {
    const kind = required(options, 'kind'); const allowIncomplete = options['allow-incomplete'] === 'true';
    demand(options['allow-incomplete'] === undefined || allowIncomplete, 'ARGUMENT', '--allow-incomplete only accepts true.');
    const origin = await github.verifyRun({ runId: required(options, 'run-id'), kind, allowFailure: allowIncomplete });
    const evidence = await authenticatedArtifact(github, origin, path.join(inputs, 'authenticated'),
      { configuration, kind, allowIncomplete, checkAge: false });
    await writeJson(path.join(output, 'origin.json'), { ...origin.artifact, sourceCommit: evidence.manifest.source.commit });
    if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT,
      `source_commit=${evidence.manifest.source.commit}\nartifact_id=${origin.artifact.id}\nrun_attempt=${origin.run.run_attempt}\n`);
    return { status: 'verified', sourceCommit: evidence.manifest.source.commit, artifactId: origin.artifact.id };
  }
  const environment = ['staging', 'production'].includes(command) ? command : required(options, 'environment');
  demand(['staging', 'production'].includes(environment), 'ENVIRONMENT', 'Unknown environment.');
  const manifest = validateManifest(await loadJson(path.resolve(required(options, 'candidate'))));
  const mutationCommand = ['staging', 'production', 'recover'].includes(command);
  const pending = mutationCommand ? newReceipt({ environment, operation: command, manifest, configuration,
    runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT }) : null;
  if (pending && options['continue-from-run']) pending.requestedContinuation = {
    runId: Number(options['continue-from-run']), runAttempt: Number(options['continue-from-attempt']) };
  let executionCheckpointStarted = false;
  const savePending = async () => {
    await writeJson(path.join(output, 'manifest.json'), manifest);
    await writeJson(path.join(output, 'receipt.json'), sealReceipt(pending));
    await writeFile(path.join(output, 'summary.md'), receiptSummary(pending));
  };
  // Qualification/provenance/history failures are demonstrably read-only. Keep
  // an authenticated incomplete receipt so a later retry can distinguish these
  // failures from a lost runner after a provider mutation. This is runner-local
  // evidence until the workflow's always-upload step succeeds.
  if (pending) await savePending();
  try {
    if (command !== 'recover') await verifyManifestSource({ root, manifest });
    const qualified = await nativeReference(github, manifest, path.join(inputs, 'database-reference'), command === 'staging' ? env : undefined);
    let adapters;
    adapters = createAdapters({ root, env, configuration: { ...configuration, evidenceDirectory: output },
      verifyAcceptance: async previous => {
        const web = await adapters.verifyArtifactWeb(environment, previous, { deploymentId: previous.deployment?.web?.deploymentId });
        return verifyAcceptance({ environment, projectRef: configuration.environments[environment].supabase.projectRef,
          manifest: previous, origin: web.origin, env });
      } });
    const acceptance = { preflight: async () => preflightAcceptance(env),
      verify: args => verifyAcceptance({ ...args, env }) };
    if (command === 'verify') {
      await acceptance.preflight();
      const ledger = await adapters.readLedger(environment);
      const plan = planMigrations({ root, environment, projectRef: configuration.environments[environment].supabase.projectRef, ledger });
      demand(plan.pending.length === 0, 'VERIFY_PENDING', 'Environment is missing candidate migrations.');
      const actual = await adapters.readSchema(environment);
      const schema = verifySchemaReference({ root, environment, projectRef: plan.target.projectRef, manifest, ...qualified,
        actualSchema: actual.schema, actualCatalog: actual.catalog });
      const runtime = await adapters.verifyRuntime(environment, manifest, { published: true });
      const browser = await acceptance.verify({ environment, projectRef: plan.target.projectRef, manifest,
        origin: runtime.web.origin ?? runtime.web.deploymentUrl });
      const result = { status: 'verified', operation: 'verify', environment, sourceCommit: manifest.source.commit,
        schema, runtime, acceptance: browser, databaseMutation: false, runtimePublication: false };
      await writeJson(path.join(output, 'verification.json'), result); return result;
    }
    assertMutationContext(environment, command, env, configuration);
    if (command === 'recover') return await recover({ root, output, environment, manifest, configuration, github, qualified, adapters,
      options, env, acceptance, inputs, onCheckpoint: () => { executionCheckpointStarted = true; } });
    let stagingEvidence;
    if (command === 'production') {
      const origin = await github.verifyRun({ runId: required(options, 'candidate-run'), kind: 'staging' });
      stagingEvidence = await authenticatedArtifact(github, origin, path.join(inputs, 'authenticated-staging'), { configuration, kind: 'staging' });
      demand(stagingEvidence.manifest.candidateSha256 === manifest.candidateSha256 &&
        digest(stagingEvidence.receipt) === digest(await loadJson(path.resolve(required(options, 'staging-receipt')))),
      'STAGING_ARTIFACT_CHANGED', 'Local staging candidate or receipt differs from the authenticated artifact.');
    }
    const { previous, continuation, history } = await resolveReleaseHistory({ github, configuration, environment, manifest,
      continueFromRun: options['continue-from-run'], continueFromAttempt: options['continue-from-attempt'],
      directory: path.join(inputs, 'release-history'), currentRunId: env.GITHUB_RUN_ID, currentRunAttempt: env.GITHUB_RUN_ATTEMPT });
    await writeJson(path.join(output, 'history.json'), history);
    if (preparation) requirePreparationDispatch({ command, env, manifest, previous, continuation });
    if (env.RELEASE_FIRST_ENROLLMENT === 'true') {
      const projectRef = configuration.environments.staging.supabase.projectRef;
      const binding = await runEnrollment({ command, env, manifest, previous, continuation, adapters,
        compatibility: async () => {
          const main = await github.api('/commits/main');
          demand(main.sha === manifest.source.commit, 'ENROLLMENT_MAIN', 'Enrollment requires current main.');
          const ledger = await adapters.readLedger('staging');
          const plan = planMigrations({ root, environment: 'staging', projectRef, ledger });
          demand(plan.pending.length === 0, 'ENROLLMENT_PENDING', 'Enrollment cannot apply migrations.');
          const actual = await adapters.readSchema('staging');
          return verifySchemaReference({ root, environment: 'staging', projectRef, manifest, ...qualified,
            actualSchema: actual.schema, actualCatalog: actual.catalog, enrollment: true });
        },
        checkpoint: async baseline => {
          executionCheckpointStarted = true;
          Object.assign(pending, baseline, { operation: 'first-enrollment', runtimeMutationAttempted: true, phase: 'web' });
          await savePending();
        } });
      Object.assign(pending, { status: 'setup-only', binding, completedAt: new Date().toISOString() });
      await savePending();
      return { status: 'setup-only', origin: binding.origin, published: false };
    }
    if (previous) await run('git', ['merge-base', '--is-ancestor', previous.manifest.source.commit, manifest.source.commit], { cwd: root });
    executionCheckpointStarted = true;
    return await executeRelease({ root, output, environment, configuration, manifest, previousManifest: previous?.manifest, previousReceipt: previous?.receipt,
      stagingEvidence, ...qualified, adapters, acceptance, continuation,
      loadControls: async policy => operationalEvidence(github, manifest, environment, path.join(inputs, 'controls'), configuration,
        { ...policy, procedureSha256: await recoveryProcedureSha256(root) }),
      preparation, assertCurrentMain: async () => demand((await github.api('/commits/main')).sha === manifest.source.commit,
        'PREPARATION_MAIN', 'Preparation requires the current qualified main commit.'),
      ingress: createIngress({ env, target: configuration.environments[environment], manifest, preparation }),
      runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT,
      onProgress: value => console.log(JSON.stringify(value)) });
  } catch (error) {
    if (pending && !executionCheckpointStarted) {
      pending.status = 'failed'; pending.failedAt = new Date().toISOString();
      pending.steps.qualification = { status: 'failed' };
      pending.failure = { code: /^[A-Z_0-9]+$/u.test(error.code ?? '') ? error.code : 'QUALIFICATION_FAILED' };
      if (error.history) await writeJson(path.join(output, 'history.json'), error.history);
      await savePending();
    }
    throw error;
  }
}

async function recover({ root, output, environment, manifest: previousManifest, configuration, github, adapters,
  options, env, acceptance, inputs, qualified, onCheckpoint }) {
  const predecessor = await github.verifyRun({ runId: required(options, 'candidate-run'), kind: environment });
  const prior = await authenticatedArtifact(github, predecessor, path.join(inputs, 'authenticated-predecessor'),
    { configuration, kind: environment, checkAge: false });
  demand(prior.manifest.candidateSha256 === previousManifest.candidateSha256, 'RECOVERY_SOURCE', 'Predecessor differs from authenticated source.');
  demand(env.CURRENT_RUN_ID, 'RECOVERY_CURRENT_RUN', 'Current release run identity is required.');
  const currentOrigin = await github.verifyRun({ runId: env.CURRENT_RUN_ID, kind: environment, allowFailure: true });
  const current = await authenticatedArtifact(github, currentOrigin, path.join(inputs, 'authenticated-current'),
    { configuration, kind: environment, allowIncomplete: true, checkAge: false });
  demand(digest(current.receipt) === digest(await loadJson(path.resolve(required(options, 'current-receipt')))),
    'RECOVERY_RECEIPT_CHANGED', 'Current receipt differs from authenticated failure or release evidence.');
  demand(current.receipt.risk, 'RECOVERY_EXECUTION_RISK', 'The current release has no verified execution plan; inspect before recovery.');
  const currentManifest = { ...current.manifest, risk: current.receipt.risk };
  const priorApi = previousManifest.artifacts.web.files.filter(row => row.path.startsWith('api/'));
  const currentApi = current.manifest.artifacts.web.files.filter(row => row.path.startsWith('api/'));
  demand(digest(current.manifest.migrations) === digest(previousManifest.migrations) &&
    current.manifest.artifacts.edge.sha256 === previousManifest.artifacts.edge.sha256 && digest(priorApi) === digest(currentApi),
  'RECOVERY_FORWARD_CORRECTION_REQUIRED', 'Automatic artifact recovery requires unchanged database, Edge, and authorization contracts. Prepare a qualified forward correction for other changes.');
  await acceptance.preflight();
  const directory = await mkdtemp(path.join(os.tmpdir(), 'econovaria-recovery-'));
  const sourceRoot = path.join(directory, 'source');
  const progress = newReceipt({ environment, operation: 'recover', manifest: current.manifest, configuration,
    runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT });
  Object.assign(progress, { phase: 'preflight', risk: current.receipt.risk, recoveredFrom: current.manifest.id,
    originalCurrentRunId: currentOrigin.run.id, originalCurrentReceiptSha256: current.receipt.receiptSha256,
    currentDeploymentId: current.receipt.steps.publication?.deploymentId ?? current.receipt.steps.web?.deploymentId ?? current.receipt.currentDeploymentId,
    intendedPreviousReleaseId: previousManifest.id, intendedPreviousSourceCommit: previousManifest.source.commit });
  const currentOriginState = [current.receipt.originAdmission, current.receipt.steps?.origins,
    current.receipt.steps?.preflight?.originAdmission].find(state => state?.kind === 'release-web-origin-admission');
  if (currentOriginState) progress.steps.preflight.originAdmission = currentOriginState;
  const saveProgress = async () => {
    await writeJson(path.join(output, 'manifest.json'), current.manifest);
    await writeJson(path.join(output, 'receipt.json'), sealReceipt(progress));
    await writeFile(path.join(output, 'summary.md'), receiptSummary(progress));
  };
  await saveProgress();
  onCheckpoint?.();
  let hold;
  try {
    await run('git', ['worktree', 'add', '--detach', sourceRoot, previousManifest.source.commit], { cwd: root });
    await verifyManifestSource({ root: sourceRoot, manifest: previousManifest });
    const projectRef = configuration.environments[environment].supabase.projectRef;
    const ledger = await adapters.readLedger(environment);
    const plan = planMigrations({ root: sourceRoot, environment, projectRef, ledger });
    demand(plan.pending.length === 0, 'RECOVERY_SCHEMA', 'Current database does not match the predecessor migration contract.');
    const currentQualified = await nativeReference(github, current.manifest, path.join(inputs, 'current-database-reference'));
    demand(compareSchemaSnapshots(qualified.reference.schema, currentQualified.reference.schema).matched &&
      compareSchemaSnapshots(qualified.reference.catalog, currentQualified.reference.catalog).matched,
    'RECOVERY_REFERENCE_DRIFT', 'Current and previous source do not have identical qualified database contracts.');
    const priorDeploymentId = prior.receipt.steps.publication.deploymentId ?? prior.receipt.steps.web.deploymentId;
    const ingress = createIngress({ env, target: configuration.environments[environment], manifest: currentManifest,
      predecessor: { deploymentId: priorDeploymentId, sourceCommit: previousManifest.source.commit, releaseId: previousManifest.id } });
    if (currentManifest.risk.requiresMaintenance) {
      await adapters.inspectWorkers(environment);
      progress.phase = 'maintenance'; await saveProgress();
      const callerEvidence = await ingress.pause({ prior: current.receipt.callerCheckpoint,
        onCheckpoint: async snapshot => {
          progress.callerCheckpoint = snapshot;
          progress.recoveryRequired = true;
          await saveProgress();
        } });
      hold = current.receipt.maintenanceHold && current.receipt.workersResumed !== true
        ? await adapters.restoreWorkerHold(environment, current.receipt.maintenanceHold, { manifest: currentManifest, callerEvidence })
        : await adapters.holdWorkers(environment, { manifest: currentManifest, callerEvidence });
      progress.maintenanceHold = hold; await saveProgress();
    }
    const actual = await adapters.readSchema(environment);
    verifySchemaReference({ root, environment, projectRef, manifest: current.manifest, ...currentQualified,
      actualSchema: actual.schema, actualCatalog: actual.catalog, maintenanceHold: hold });
    const previousArtifact = { ...previousManifest, deployment: { web: { deploymentId: priorDeploymentId } } };
    const oldWeb = await adapters.verifyArtifactWeb(environment, previousArtifact, { deploymentId: priorDeploymentId });
    const originAdmission = await adapters.verifyOriginAdmission(environment, previousManifest,
      { receipt: current.receipt, deploymentId: priorDeploymentId });
    // This proof describes the predecessor artifact; the in-progress receipt
    // still identifies the failed/current source until recovery completes.
    progress.recoveryOriginAdmission = originAdmission; await saveProgress();
    if (hold && environment === 'staging') {
      progress.callerDeploymentSha256 = await ingress.bindDeployment({
        deploymentId: priorDeploymentId, origin: oldWeb.origin, runtime: oldWeb });
      await saveProgress();
    }
    const preAcceptance = await acceptance.verify({ environment, projectRef, manifest: previousManifest, origin: oldWeb.origin });
    const publication = await adapters.readPublication(environment);
    const currentDeploymentId = current.receipt.steps.publication?.deploymentId ?? current.receipt.steps.web?.deploymentId ?? current.receipt.currentDeploymentId;
    demand((publication.sourceCommit === current.manifest.source.commit && publication.deploymentId === currentDeploymentId) ||
      (publication.sourceCommit === previousManifest.source.commit && publication.deploymentId === priorDeploymentId),
    'RECOVERY_PUBLICATION_CHANGED', 'An unrelated deployment is published; recovery cannot overwrite it.');
    const compatibility = { status: 'verified', environment, projectRef, releaseId: current.manifest.id,
      currentSourceCommit: current.manifest.source.commit, previousSourceCommit: previousManifest.source.commit,
      databaseMigrationsSha256: digest(current.manifest.migrations),
      previousEdgeSha256: previousManifest.artifacts.edge.sha256, previousWebSha256: previousManifest.artifacts.web.sha256,
      schemaCompatible: true, authCompatible: true, workerCompatible: true,
      playerStaffAcceptance: preAcceptance.player === 'passed' && preAcceptance.staff === 'passed' ? 'passed' : 'failed',
      verifiedAt: new Date().toISOString() };
    await writeJson(path.join(output, 'compatibility.json'), compatibility);
    if (hold) await ingress.check();
    progress.phase = 'publication'; progress.runtimeMutationAttempted = true; progress.recoveryRequired = true; await saveProgress();
    const result = await adapters.rollbackArtifacts(environment, { manifest: currentManifest, previousManifest: previousArtifact,
      compatibility, hold, sourceRoot, expectedPredecessor: publication.deploymentId,
      currentReceipt: current.receipt, previousReceipt: prior.receipt });
    progress.published = true; await saveProgress();
    if (hold) {
      progress.phase = 'resume'; await saveProgress();
      const verifiedAt = new Date().toISOString();
      const fresh = await ingress.resume(verifiedAt);
      progress.callerResume = fresh.resumed; await saveProgress();
      const resumed = await adapters.resumeWorkers(environment, { manifest: currentManifest, hold,
        verification: { status: 'verified', environment, projectRef, releaseId: current.manifest.id,
          sourceCommit: previousManifest.source.commit, schemaCompatible: true, verifiedAt }, callerEvidence: fresh.resumed });
      demand(resumed.status === 'resumed', 'RECOVERY_RESUME', 'Recovery could not restore prior worker states.');
      result.workersResumed = true;
      progress.workersResumed = true; await saveProgress();
      const restored = await adapters.readSchema(environment);
      verifySchemaReference({ root, environment, projectRef, manifest: current.manifest, ...currentQualified,
        actualSchema: restored.schema, actualCatalog: restored.catalog });
    }
    await writeJson(path.join(output, 'recovery.json'), result);
    const final = newReceipt({ environment, operation: 'recover', manifest: previousManifest, configuration,
      runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT });
    Object.assign(final, { status: 'completed', completedAt: new Date().toISOString(), phase: 'resume', published: true,
      workersResumed: result.workersResumed, risk: current.receipt.risk, recoveredFrom: current.manifest.id,
      originalCurrentRunId: currentOrigin.run.id, originalCurrentRunAttempt: currentOrigin.run.run_attempt,
      originalCurrentReceiptSha256: current.receipt.receiptSha256 });
    final.steps = {
      qualification: { status: 'verified', runId: predecessor.run.id, runAttempt: predecessor.run.run_attempt },
      preflight: { status: 'verified', compatibility }, recovery: { status: 'not_required' },
      maintenance: hold ? { status: 'verified' } : { status: 'not_required' },
      database: { status: 'verified', appliedCount: 0, databaseAction: 'none' }, schema: { status: 'verified' },
      edge: result.edge, web: result.web, origins: originAdmission, runtime: result.runtime, acceptance: result.acceptance,
      publication: result.web, resume: hold ? { status: 'verified' } : { status: 'not_required' },
    };
    const sealed = sealReceipt(final);
    await writeJson(path.join(output, 'manifest.json'), previousManifest);
    await writeJson(path.join(output, 'receipt.json'), sealed);
    await writeFile(path.join(output, 'summary.md'), receiptSummary(sealed));
    return result;
  } catch (error) {
    if (['release-worker-maintenance', 'release-worker-maintenance-adopted'].includes(error.receipt?.kind)) hold = error.receipt;
    if (hold) progress.maintenanceHold = hold;
    progress.status = 'failed'; progress.failedAt = new Date().toISOString();
    progress.failure = { code: /^[A-Z_0-9]+$/u.test(error.code ?? '') ? error.code : 'RECOVERY_FAILED' };
    progress.steps[progress.phase] = { ...progress.steps[progress.phase], status: 'failed', code: progress.failure.code };
    progress.recoveryRequired = !!progress.callerCheckpoint || !!hold || progress.runtimeMutationAttempted === true;
    await saveProgress();
    throw error;
  } finally {
    await run('git', ['worktree', 'remove', '--force', sourceRoot], { cwd: root }).catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(result => console.log(JSON.stringify({ status: result.status, releaseId: result.releaseId,
    sourceCommit: result.sourceCommit, environment: result.environment })))
    .catch(error => { console.error(JSON.stringify({ status: 'blocked', code: /^[A-Z_0-9]+$/u.test(error.code ?? '') ? error.code : 'RELEASE_COMMAND_FAILED',
      message: 'Release command did not complete. Review the sanitized receipt and prerequisite checks.' })); process.exitCode = 1; });
}
