import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { digest } from './common.mjs';
import { continuationAttemptIdentity, continuationRisk, validateContinuationEvidence, validateContinuationProof,
  validateContinuationPublication, validateContinuationRehearsal } from './continuation.mjs';
import { classifyLedgerAgainstPlan, discoverMigrations, planMigrations } from './migrations.mjs';
import { newReceipt, PHASES, sealReceipt } from './receipts.mjs';
import configuration from '../../config/release/environments.json' with { type: 'json' };

const root = fileURLToPath(new URL('../../', import.meta.url));
const environment = 'staging';
const projectRef = configuration.environments.staging.supabase.projectRef;
const provenance = JSON.parse(readFileSync(new URL('../../config/release/ledger-baseline.json', import.meta.url), 'utf8'));
const migrations = discoverMigrations(root);
const correctionVersion = String(BigInt(migrations.at(-1).version) + 1n);
const stored = (row, sha = row.sha256, count = 1) => ({ version: row.version, name: row.name, statementCount: count, statementSha256: sha });
const ledgerRows = new Map(migrations.map(row => [row.version, stored(row)]));
for (const row of provenance.postCutoff.aliases) ledgerRows.set(row.canonicalVersion,
  stored({ ...row, version: row.canonicalVersion }, row.stagingStatementSha256, row.stagingStatementCount));
for (const row of provenance.postCutoff.forwardMigrations) ledgerRows.set(row.version, stored(row, row.stagingStatementSha256));
const savedPlan = planMigrations({ root, environment, projectRef, ledger: { projectRef, migrations: [...ledgerRows.values()] } });
const now = new Date('2026-12-14T02:00:00.000Z');
const runtimeRisk = { class: 'C', requiresMaintenance: true, requiredWorkers: ['fixture-worker'], affectedCallers: ['fixture-caller'] };

function candidate(source = 'a'.repeat(40), rows = migrations) {
  const content = { schemaVersion: 1, kind: 'econovaria-release-candidate', repository: configuration.repository,
    source: { commit: source, tree: 'b'.repeat(40) }, configuration: { sha256: digest(configuration) }, migrations: rows,
    artifacts: { edge: { sha256: digest({ source, kind: 'edge' }), functions: [{ name: 'fixture-worker' }] },
      web: { sha256: digest({ source, kind: 'web' }), files: [] } }, risk: runtimeRisk };
  const candidateSha256 = digest(content);
  return { ...content, candidateSha256, id: `release-${source.slice(0, 12)}-${candidateSha256.slice(0, 16)}`, createdAt: now.toISOString() };
}

function fixture({ manifest = candidate(), runId = 101, runAttempt = 1, hold, risk = runtimeRisk, inherited } = {}) {
  const jobs = [true, false].map((active, i) => ({ jobId: i + 1, jobName: `fixture-${i}`, active, schedule: '* * * * *',
    commandSha256: digest({ command: i }), identitySha256: digest({ identity: i }) }));
  hold ??= { schemaVersion: 1, kind: 'release-worker-maintenance', status: 'held', environment, projectRef,
    releaseId: manifest.id, sourceCommit: manifest.source.commit, jobs, priorStateSha256: digest(jobs),
    capturedAt: now.toISOString(), heldAt: now.toISOString() };
  const run = { id: runId, run_attempt: runAttempt, path: '.github/workflows/deploy-staging.yml',
    repository: { id: configuration.repository.id, full_name: configuration.repository.fullName },
    head_repository: { id: configuration.repository.id, full_name: configuration.repository.fullName },
    head_branch: configuration.repository.defaultBranch, event: 'workflow_dispatch', head_sha: manifest.source.commit,
    status: 'completed', conclusion: 'failure' };
  const artifact = { id: runId + 5000, name: `econovaria-staging-release-${runAttempt}`, digest: `sha256:${digest({ runId, runAttempt })}`,
    runId, runAttempt, workflow: run.path, sourceCommit: run.head_sha };
  const receipt = newReceipt({ manifest, configuration, environment, operation: environment, runId, runAttempt, now });
  Object.assign(receipt, { status: 'failed', phase: 'edge', risk, maintenanceHold: hold,
    ...(inherited ? { continuation: inherited } : {}) });
  receipt.steps.preflight = { status: 'verified', planSha256: savedPlan.planSha256,
    beforeLedgerSha256: savedPlan.beforeLedgerSha256, afterLedgerSha256: savedPlan.afterLedgerSha256 };
  receipt.steps.maintenance = { ...hold, status: 'verified', holdStatus: hold.status };
  return { manifest, receipt: sealReceipt(receipt), plan: structuredClone(savedPlan), origin: { run, artifact } };
}

const validate = (evidence, overrides = {}) => validateContinuationEvidence({ manifest: evidence.manifest,
  failedEvidence: evidence, configuration, environment, ...overrides });
const reseal = evidence => { evidence.receipt = sealReceipt(evidence.receipt); return evidence; };
function lineage(rootEvidence, selected = rootEvidence, references = [continuationAttemptIdentity(rootEvidence)]) {
  const holdAnchor = { ...continuationAttemptIdentity(rootEvidence), originalHoldSha256: digest(rootEvidence.hold ?? rootEvidence.receipt.maintenanceHold) };
  return { schemaVersion: 1, kind: 'econovaria-release-continuation',
    root: holdAnchor, holdAnchor,
    selected: continuationAttemptIdentity(selected), resolvedAttempts: references, baseline: null };
}

function adoptedChain() {
  const first = fixture();
  const next = candidate('c'.repeat(40));
  const inherited = lineage(first);
  const proof = validate(first, { manifest: next, lineage: inherited });
  const hold = { ...first.receipt.maintenanceHold, kind: 'release-worker-maintenance-adopted', releaseId: next.id,
    sourceCommit: next.source.commit, originalHold: first.receipt.maintenanceHold, continuation: proof };
  const selected = fixture({ manifest: next, runId: 102, hold, inherited });
  const chain = lineage(first, selected, [continuationAttemptIdentity(first), continuationAttemptIdentity(selected)]);
  return { first, selected, chain };
}

test('same-candidate continuation binds exact failed attempt, plan, original active flags, and risk floor', () => {
  const evidence = fixture();
  const proof = validate(evidence);
  assert.equal(proof.mode, 'same-candidate');
  assert.equal(proof.failed.runId, 101); assert.equal(proof.failed.runAttempt, 1);
  assert.equal(proof.failed.receiptSha256, evidence.receipt.receiptSha256);
  assert.equal(proof.failed.planSha256, savedPlan.planSha256);
  assert.equal(proof.originalHold.sha256, digest(evidence.receipt.maintenanceHold));
  assert.equal(proof.root.originalHoldSha256, proof.originalHold.sha256);
  assert.equal(proof.migrationPrefix.requiresRehearsal, false);
  assert.deepEqual(proof.resolvedAttempts, [continuationAttemptIdentity(evidence)]);
  const currentRisk = { class: 'A', requiresMaintenance: false, requiredWorkers: [], affectedCallers: [] };
  const effective = continuationRisk({ risk: currentRisk, continuation: proof });
  assert.equal(effective.class, 'C'); assert.equal(effective.requiresMaintenance, true);
  assert.deepEqual(effective.requiredWorkers, ['fixture-worker']);
  assert.deepEqual(effective.affectedCallers, ['fixture-caller']);
  assert.deepEqual(evidence.receipt.maintenanceHold.jobs.map(job => job.active), [true, false]);
});

test('forward correction preserves every migration byte and marks append rehearsal required', () => {
  const evidence = fixture();
  const append = { version: correctionVersion, name: 'correction', path: `backend/supabase/migrations/${correctionVersion}_correction.sql`, sha256: 'a'.repeat(64) };
  const corrected = candidate('c'.repeat(40), [...migrations, append]);
  const proof = validate(evidence, { manifest: corrected });
  assert.equal(proof.mode, 'forward');
  assert.deepEqual(proof.migrationPrefix.appendedVersions, [append.version]);
  assert.equal(proof.migrationPrefix.requiresRehearsal, true);
  assert.equal(proof.migrationPrefix.candidateManifestSha256, digest(corrected.migrations));
  assert.equal(continuationRisk({ risk: { class: 'B', requiresMaintenance: false, requiredWorkers: ['new-worker'], affectedCallers: [] }, continuation: proof }).class, 'C');
});

test('deleted, edited, reordered, renamed, duplicate, and backdated history cannot continue', () => {
  const evidence = fixture();
  const cases = [
    rows => { rows.pop(); },
    rows => { rows[0].sha256 = '0'.repeat(64); },
    rows => { [rows[0], rows[1]] = [rows[1], rows[0]]; },
    rows => { rows[0].name = 'renamed'; },
    rows => { rows.push({ ...rows.at(-1) }); },
    rows => { rows.push({ version: '20261201000000', name: 'old', path: 'backend/supabase/migrations/20261201000000_old.sql', sha256: 'a'.repeat(64) }); },
  ];
  for (const change of cases) {
    const rows = structuredClone(migrations); change(rows);
    assert.throws(() => validate(evidence, { manifest: candidate('c'.repeat(40), rows) }), { code: 'CONTINUATION_MIGRATION_PREFIX' });
  }
  const changed = candidate(evidence.manifest.source.commit, [...migrations]);
  changed.artifacts.edge.sha256 = '0'.repeat(64);
  const { id: _id, candidateSha256: _hash, createdAt: _created, ...content } = changed;
  changed.candidateSha256 = digest(content); changed.id = `release-${changed.source.commit.slice(0, 12)}-${changed.candidateSha256.slice(0, 16)}`;
  assert.throws(() => validate(evidence, { manifest: changed }), { code: 'CONTINUATION_SOURCE_IDENTITY' });
});

test('wrong run attempt, artifact, operation, repository, and mutable receipt are rejected', () => {
  const cases = [
    [e => { e.origin.artifact.runAttempt++; }, 'CONTINUATION_ARTIFACT'],
    [e => { e.origin.artifact.workflow = '.github/workflows/unknown.yml'; }, 'CONTINUATION_ARTIFACT'],
    [e => { e.origin.artifact.digest = 'sha256:invalid'; }, 'CONTINUATION_REFERENCE'],
    [e => { e.origin.run.conclusion = 'success'; }, 'CONTINUATION_FAILED_RUN'],
    [e => { e.origin.run.status = 'in_progress'; }, 'RUN_CONCLUSION'],
    [e => { e.origin.run.head_repository.id++; }, 'RUN_REPOSITORY'],
    [e => { e.receipt.runAttempt++; reseal(e); }, 'RECEIPT_IDENTITY'],
    [e => { e.receipt.operation = 'recover'; reseal(e); }, 'CONTINUATION_RECEIPT'],
    [e => { e.receipt.databaseApplied = true; }, 'RECEIPT_DIGEST'],
    [e => { e.receipt.steps.preflight.planSha256 = '0'.repeat(64); reseal(e); }, 'CONTINUATION_PLAN_RECEIPT'],
  ];
  for (const [change, code] of cases) {
    const evidence = fixture(); change(evidence);
    assert.throws(() => validate(evidence), { code });
  }
});

test('authenticated phase-local hold and origin checkpoints bind without rewriting the original receipt', () => {
  const evidence = fixture();
  const { maintenanceHold, ...receipt } = evidence.receipt;
  evidence.hold = { ...maintenanceHold, status: 'captured' };
  evidence.receipt = sealReceipt({ ...receipt, status: 'running', phase: 'maintenance',
    steps: { ...receipt.steps, maintenance: { status: 'running' } } });
  evidence.originAdmission = { schemaVersion: 1, kind: 'release-web-origin-admission', status: 'write_uncertain',
    environment, projectRef, releaseId: evidence.manifest.id, sourceCommit: evidence.manifest.source.commit,
    intendedSha256: 'b'.repeat(64) };
  const original = JSON.stringify(evidence.receipt);
  const proof = validate(evidence);
  assert.equal(proof.failed.maintenanceHoldSha256, digest(evidence.hold));
  assert.equal(proof.failed.originAdmissionSha256, digest(evidence.originAdmission));
  assert.equal(JSON.stringify(evidence.receipt), original);
  evidence.originAdmission.projectRef = configuration.environments.production.supabase.projectRef;
  assert.throws(() => validate(evidence), { code: 'CONTINUATION_ORIGIN' });
});

test('successful maintenance step retains the exact original checkpoint when catch did not copy it', () => {
  const evidence = fixture(); const original = evidence.receipt.maintenanceHold;
  delete evidence.receipt.maintenanceHold; reseal(evidence);
  assert.equal(validate(evidence).originalHold.sha256, digest(original));
});

test('lost checkpoint after maintenance begins blocks continuation', () => {
  const evidence = fixture();
  delete evidence.receipt.maintenanceHold;
  evidence.receipt.steps.maintenance = { status: 'running' };
  reseal(evidence);
  assert.throws(() => validate(evidence), { code: 'CONTINUATION_HOLD_MISSING' });
});

test('adopted retries keep root active states, every resolved attempt, and the exact preceding lineage', () => {
  const { first, selected, chain } = adoptedChain();
  for (const manifest of [selected.manifest, candidate('d'.repeat(40))]) {
    const proof = validate(selected, { manifest, rootEvidence: first, lineage: chain });
    assert.equal(proof.mode, manifest === selected.manifest ? 'same-candidate' : 'forward');
    assert.equal(proof.originalHold.sha256, digest(first.receipt.maintenanceHold));
    assert.equal(proof.failed.maintenanceHoldSha256, digest(selected.receipt.maintenanceHold));
    assert.equal(proof.resolvedAttempts.length, 2);
    assert.deepEqual(proof.root, chain.root);
  }
  const truncated = structuredClone(chain); truncated.resolvedAttempts = [chain.resolvedAttempts[1]];
  assert.throws(() => validate(selected, { rootEvidence: first, lineage: truncated }), { code: 'CONTINUATION_LINEAGE' });
  const duplicated = structuredClone(chain); duplicated.resolvedAttempts.splice(1, 0, duplicated.resolvedAttempts[0]);
  assert.throws(() => validate(selected, { rootEvidence: first, lineage: duplicated }), { code: 'CONTINUATION_LINEAGE' });
  const otherRoot = fixture({ runId: 103 });
  assert.throws(() => validate(selected, { rootEvidence: otherRoot, lineage: chain }), { code: 'CONTINUATION_LINEAGE' });
});

test('changing an adopted original active flag cannot become a new pause baseline', () => {
  const { first, selected, chain } = adoptedChain();
  selected.receipt.maintenanceHold = structuredClone(selected.receipt.maintenanceHold);
  selected.receipt.maintenanceHold.jobs[0].active = false;
  selected.receipt.maintenanceHold.priorStateSha256 = digest(selected.receipt.maintenanceHold.jobs);
  reseal(selected);
  assert.throws(() => validate(selected, { rootEvidence: first, lineage: chain }), { code: 'CONTINUATION_HOLD_LINEAGE' });
});

test('a later first worker hold gains an explicit authenticated anchor without retagging the original failure', () => {
  const first = fixture({ risk: { class: 'A', requiresMaintenance: false, requiredWorkers: [], affectedCallers: [] } });
  delete first.receipt.maintenanceHold;
  first.receipt.steps.maintenance = { status: 'not_required' };
  reseal(first);
  const firstRef = continuationAttemptIdentity(first);
  const inherited = { schemaVersion: 1, kind: 'econovaria-release-continuation',
    root: { ...firstRef, originalHoldSha256: null }, holdAnchor: null, selected: firstRef,
    resolvedAttempts: [firstRef], baseline: null };
  const withoutHold = validate(first, { lineage: inherited });
  assert.equal(withoutHold.originalHold, null);
  assert.equal(withoutHold.holdAnchor, null);
  const selected = fixture({ manifest: candidate('c'.repeat(40)), runId: 102, inherited });
  const selectedRef = continuationAttemptIdentity(selected);
  const anchor = { ...selectedRef, originalHoldSha256: digest(selected.receipt.maintenanceHold) };
  const chain = { ...inherited, selected: selectedRef, holdAnchor: anchor, resolvedAttempts: [firstRef, selectedRef] };
  const proof = validate(selected, { manifest: candidate('d'.repeat(40)), rootEvidence: first, holdEvidence: selected, lineage: chain });
  assert.equal(proof.root.releaseId, first.manifest.id);
  assert.equal(proof.root.originalHoldSha256, null);
  assert.equal(proof.originalHold.releaseId, selected.manifest.id);
  assert.deepEqual(proof.holdAnchor, anchor);
  assert.equal(proof.riskFloor.class, 'C');
  assert.doesNotThrow(() => validateContinuationProof(proof));
  assert.throws(() => validate(selected, { rootEvidence: first, lineage: chain }), { code: 'CONTINUATION_HOLD_LINEAGE' });
  const wrong = { ...chain, holdAnchor: { ...anchor, runAttempt: 2 } };
  assert.throws(() => validate(selected, { rootEvidence: first, holdEvidence: selected, lineage: wrong }), { code: 'CONTINUATION_LINEAGE' });
});

test('interruption before hold adoption preserves the older checkpoint under its original source identity', () => {
  const first = fixture();
  const next = candidate('c'.repeat(40));
  const inherited = lineage(first);
  const inheritedProof = validate(first, { manifest: next, lineage: inherited });
  const selected = fixture({ manifest: next, runId: 102, inherited });
  delete selected.receipt.maintenanceHold;
  selected.receipt.inheritedMaintenanceHold = first.receipt.maintenanceHold;
  selected.receipt.continuationProof = inheritedProof;
  selected.receipt.steps.maintenance = { status: 'running' };
  selected.receipt.phase = 'maintenance'; selected.receipt.status = 'running'; reseal(selected);
  const chain = lineage(first, selected, [continuationAttemptIdentity(first), continuationAttemptIdentity(selected)]);
  const proof = validate(selected, { manifest: candidate('d'.repeat(40)), rootEvidence: first, lineage: chain });
  assert.equal(proof.failed.sourceCommit, selected.manifest.source.commit);
  assert.equal(proof.failed.maintenanceHoldKind, 'inherited');
  assert.equal(proof.failed.maintenanceHoldSource.sourceCommit, first.manifest.source.commit);
  assert.equal(proof.failed.maintenanceHoldSha256, digest(first.receipt.maintenanceHold));
  assert.equal(proof.originalHold.sha256, digest(first.receipt.maintenanceHold));
  assert.doesNotThrow(() => validateContinuationProof(proof));
  delete selected.receipt.continuationProof; reseal(selected);
  assert.throws(() => validate(selected, { rootEvidence: first, lineage: chain }), { code: 'CONTINUATION_PROOF' });
});

test('continuation risk union cannot downgrade and changed or cross-target proofs fail', () => {
  const evidence = fixture(); const proof = validate(evidence);
  const current = { class: 'C', requiresMaintenance: true, requiredWorkers: ['other-worker'], affectedCallers: ['other-caller'] };
  const risk = continuationRisk({ risk: current, continuation: proof });
  assert.deepEqual(risk.requiredWorkers, ['fixture-worker', 'other-worker']);
  assert.deepEqual(risk.affectedCallers, ['fixture-caller', 'other-caller']);
  const changed = structuredClone(proof); changed.riskFloor.requiresMaintenance = false;
  assert.throws(() => continuationRisk({ risk: current, continuation: changed }), { code: 'CONTINUATION_PROOF' });
  assert.throws(() => validateContinuationProof(proof, { environment: 'production', projectRef }), { code: 'CONTINUATION_PROOF' });
  assert.throws(() => validateContinuationProof(proof, { manifest: candidate('c'.repeat(40)) }), { code: 'CONTINUATION_PROOF' });
});

function rehearsalFixture(t) {
  const source = mkdtempSync(path.join(tmpdir(), 'release-continuation-'));
  t.after(() => rmSync(source, { recursive: true, force: true }));
  cpSync(path.join(root, 'backend/supabase/migrations'), path.join(source, 'backend/supabase/migrations'), { recursive: true });
  mkdirSync(path.join(source, 'config/release'), { recursive: true });
  const policy = JSON.parse(readFileSync(path.join(root, 'config/release/migration-policy.json'), 'utf8'));
  policy.migrations[correctionVersion] = { riskClass: 'A', transactional: true, reason: 'Reviewed additive continuation fixture.',
    requiredWorkers: [], affectedCallers: ['fixture-reader'] };
  writeFileSync(path.join(source, 'config/release/migration-policy.json'), JSON.stringify(policy));
  writeFileSync(path.join(source, `backend/supabase/migrations/${correctionVersion}_correction.sql`), 'CREATE TABLE public.continuation_fixture (id bigint PRIMARY KEY);\n');
  const plan = planMigrations({ root: source, environment, projectRef, ledger: savedPlan.afterLedger });
  const manifest = candidate('c'.repeat(40), plan.manifest);
  const failed = fixture(); const continuation = validate(failed, { manifest });
  const ledgerOutcome = classifyLedgerAgainstPlan({ plan: failed.plan, ledger: failed.plan.afterLedger });
  const pending = plan.pending.map(({ version, name, path, sha256 }) => ({ version, name, path, sha256 }));
  const rehearsal = { schemaVersion: 1, kind: 'release-continuation-rehearsal', status: 'verified',
    environment, projectRef, releaseId: manifest.id, sourceCommit: manifest.source.commit, candidateSha256: manifest.candidateSha256,
    failedPlanSha256: failed.plan.planSha256, currentPlanSha256: plan.planSha256,
    observedLedgerSha256: ledgerOutcome.ledgerSha256, observedLedgerState: ledgerOutcome.state,
    beforeLedgerSha256: plan.beforeLedgerSha256, afterLedgerSha256: plan.afterLedgerSha256,
    pendingManifestSha256: digest(pending), appliedVersions: pending.map(row => row.version), completedAt: now.toISOString(),
    checks: { atomicApplication: 'passed', ledgerAfter: 'passed', schemaAndPermissions: 'passed', workerCompatibility: 'passed' } };
  // This is synthetic consumer-validation data, never a backup or restore producer.
  const controls = { origin: { workflow: '.github/workflows/release-recovery.yml', sourceCommit: manifest.source.commit,
    runId: 900, runAttempt: 1, artifactId: 901, artifactDigest: `sha256:${'d'.repeat(64)}` },
    observedAt: now.toISOString(), expiresAt: new Date(now.getTime() + 600_000).toISOString(),
    backup: { archive: { sha256: 'e'.repeat(64) } },
    restore: { schemaVersion: 1, status: 'complete', sourceProjectRef: projectRef, releaseCommit: manifest.source.commit,
      productionModified: false, backupSha256: 'e'.repeat(64), completedAt: now.toISOString(), continuation: rehearsal } };
  return { manifest, continuation, plan, ledgerOutcome, controls, now };
}

test('appended corrections require an isolated rehearsal bound to the actual prior outcome and exact new plan', t => {
  const args = rehearsalFixture(t);
  const result = validateContinuationRehearsal(args);
  assert.equal(result.status, 'verified');
  assert.equal(result.currentPlanSha256, args.plan.planSha256);
  assert.equal(result.observedLedgerState, 'unchanged');
  assert.deepEqual(result.appliedVersions, [correctionVersion]);
  assert.throws(() => validateContinuationRehearsal({ ...args, controls: {} }), { code: 'CONTINUATION_REHEARSAL_REQUIRED' });
  for (const field of ['failedPlanSha256', 'currentPlanSha256', 'observedLedgerSha256', 'beforeLedgerSha256', 'afterLedgerSha256', 'pendingManifestSha256']) {
    const controls = structuredClone(args.controls); controls.restore.continuation[field] = '0'.repeat(64);
    assert.throws(() => validateContinuationRehearsal({ ...args, controls }), { code: 'CONTINUATION_REHEARSAL_REQUIRED' });
  }
  const ledgerOutcome = { ...args.ledgerOutcome, planSha256: '0'.repeat(64) };
  assert.throws(() => validateContinuationRehearsal({ ...args, ledgerOutcome }), { code: 'CONTINUATION_REHEARSAL_PLAN' });
  const incomplete = structuredClone(args.controls); incomplete.restore.continuation.checks.workerCompatibility = 'skipped';
  assert.throws(() => validateContinuationRehearsal({ ...args, controls: incomplete }), { code: 'CONTINUATION_REHEARSAL_REQUIRED' });
  const wrongBatch = structuredClone(args.controls); wrongBatch.restore.continuation.appliedVersions = [];
  assert.throws(() => validateContinuationRehearsal({ ...args, controls: wrongBatch }), { code: 'CONTINUATION_REHEARSAL_REQUIRED' });
  assert.throws(() => validateContinuationRehearsal({ ...args, now: new Date(now.getTime() + 900_000) }), { code: 'CONTINUATION_REHEARSAL_REQUIRED' });
});

test('unchanged migration prefix does not invent an additional rehearsal or waive normal recovery', () => {
  const evidence = fixture(); const proof = validate(evidence);
  assert.equal(validateContinuationRehearsal({ manifest: evidence.manifest, continuation: proof }).status, 'not_required');
});

function publicationFixture() {
  const failed = fixture();
  failed.receipt.phase = 'publication';
  const observed = { status: 'verified', environment, projectRef, sourceCommit: failed.manifest.source.commit, deploymentId: 'dpl_failed' };
  failed.receipt.steps.web = { ...observed };
  failed.receipt.steps.publication = { status: 'running' };
  reseal(failed);
  return { failedEvidence: failed, publication: observed, manifest: candidate('c'.repeat(40)), environment, projectRef,
    continuation: validate(failed, { manifest: candidate('c'.repeat(40)) }) };
}

test('lost publication response can continue only the exact built deployment, never another ID at the same source', () => {
  const args = publicationFixture();
  assert.equal(validateContinuationPublication(args).matched, 'failed-candidate');
  assert.throws(() => validateContinuationPublication({ ...args, publication: { ...args.publication, deploymentId: 'dpl_unrelated' } }),
    { code: 'CONTINUATION_PUBLICATION' });
  assert.throws(() => validateContinuationPublication({ ...args, publication: { ...args.publication, sourceCommit: 'f'.repeat(40) } }),
    { code: 'CONTINUATION_PUBLICATION' });
});

test('qualified predecessor and bootstrap preflight use exact provider deployment identities', () => {
  const args = publicationFixture();
  const previous = fixture({ manifest: candidate('f'.repeat(40)), runId: 99 });
  previous.receipt.steps = Object.fromEntries(PHASES.map(phase => [phase, { status: 'verified' }]));
  const observed = { status: 'verified', environment, projectRef, sourceCommit: previous.manifest.source.commit, deploymentId: 'dpl_previous' };
  previous.receipt.steps.web = observed; previous.receipt.steps.publication = observed;
  previous.receipt.status = 'completed'; previous.receipt.published = true; reseal(previous);
  const chain = lineage(args.failedEvidence); chain.baseline = continuationAttemptIdentity(previous);
  const proof = validate(args.failedEvidence, { manifest: args.manifest, lineage: chain });
  assert.equal(validateContinuationPublication({ ...args, publication: observed, continuation: proof,
    previousManifest: previous.manifest, previousReceipt: previous.receipt }).matched, 'predecessor');
  assert.throws(() => validateContinuationPublication({ ...args, publication: observed, continuation: proof }),
    { code: 'CONTINUATION_PUBLICATION_RECEIPT' });
  const failed = args.failedEvidence;
  failed.receipt.steps.preflight.provider = { status: 'verified', environment, projectRef,
    sourceCommit: failed.manifest.source.commit, previousDeploymentId: 'dpl_bootstrap' };
  reseal(failed);
  const bootstrapProof = validate(failed, { manifest: args.manifest });
  const bootstrap = validateContinuationPublication({ ...args, continuation: bootstrapProof,
    publication: { ...observed, deploymentId: 'dpl_bootstrap' } });
  assert.equal(bootstrap.matched, 'predecessor'); assert.equal(bootstrap.bootstrap, true);
  assert.equal(bootstrap.sourceCommit, observed.sourceCommit);
  delete failed.receipt.steps.preflight.provider; reseal(failed);
  assert.throws(() => validateContinuationPublication({ ...args, continuation: validate(failed, { manifest: args.manifest }),
    publication: { ...observed, deploymentId: 'dpl_bootstrap' } }), { code: 'CONTINUATION_PUBLICATION' });
});

test('a continued attempt interrupted before web retains the authenticated earlier failed publication', () => {
  const first = fixture();
  const observed = { status: 'verified', environment, projectRef, sourceCommit: first.manifest.source.commit, deploymentId: 'dpl_failedfirst' };
  first.receipt.steps.web = observed; reseal(first);
  const previous = fixture({ manifest: candidate('f'.repeat(40)), runId: 99 });
  previous.receipt.steps = Object.fromEntries(PHASES.map(phase => [phase, { status: 'verified' }]));
  previous.receipt.steps.web = { ...observed, sourceCommit: previous.manifest.source.commit, deploymentId: 'dpl_qualified' };
  previous.receipt.steps.publication = previous.receipt.steps.web;
  previous.receipt.status = 'completed'; previous.receipt.published = true; reseal(previous);
  const next = candidate('c'.repeat(40));
  const inherited = lineage(first); inherited.baseline = continuationAttemptIdentity(previous);
  const priorProof = validate(first, { manifest: next, lineage: inherited });
  const priorPublication = validateContinuationPublication({ publication: observed, manifest: next, failedEvidence: first,
    previousManifest: previous.manifest, previousReceipt: previous.receipt, continuation: priorProof, environment, projectRef });
  const selected = fixture({ manifest: next, runId: 102, inherited });
  delete selected.receipt.maintenanceHold;
  selected.receipt.inheritedMaintenanceHold = first.receipt.maintenanceHold;
  selected.receipt.continuationProof = priorProof;
  selected.receipt.steps.maintenance = { status: 'running' };
  selected.receipt.steps.preflight.publication = priorPublication;
  selected.receipt.steps.preflight.provider = { status: 'verified', environment, projectRef,
    sourceCommit: selected.manifest.source.commit, previousDeploymentId: observed.deploymentId };
  selected.receipt.phase = 'maintenance'; reseal(selected);
  const final = candidate('d'.repeat(40));
  function args() {
    const chain = lineage(first, selected, [continuationAttemptIdentity(first), continuationAttemptIdentity(selected)]);
    chain.baseline = inherited.baseline;
    const proof = validate(selected, { manifest: final, rootEvidence: first, lineage: chain });
    return { publication: observed, manifest: final, failedEvidence: selected, previousManifest: previous.manifest,
      previousReceipt: previous.receipt, continuation: proof, environment, projectRef };
  }
  const result = validateContinuationPublication(args());
  assert.equal(result.matched, 'predecessor'); assert.equal(result.deploymentId, observed.deploymentId);
  assert.notEqual(result.sourceCommit, previous.manifest.source.commit);
  selected.receipt.steps.preflight.publication.deploymentId = 'dpl_unrelated'; reseal(selected);
  assert.throws(() => validateContinuationPublication(args()), { code: 'CONTINUATION_PUBLICATION_RECEIPT' });
  selected.receipt.steps.preflight.publication.deploymentId = observed.deploymentId;
  selected.receipt.steps.preflight.publication.continuationSha256 = '0'.repeat(64); reseal(selected);
  assert.throws(() => validateContinuationPublication(args()), { code: 'CONTINUATION_PUBLICATION_RECEIPT' });
});

test('initial staging continuation accepts only explicitly observed bootstrap publication absence', () => {
  const failed = fixture();
  failed.receipt.steps.preflight.provider = { status: 'verified', environment, projectRef,
    sourceCommit: failed.manifest.source.commit, previousDeploymentId: null };
  reseal(failed);
  const manifest = candidate('c'.repeat(40));
  const absence = { status: 'verified', environment, projectRef, sourceCommit: null, deploymentId: null, publicationState: 'absent' };
  const args = () => ({ publication: absence, manifest, failedEvidence: failed,
    continuation: validate(failed, { manifest }), environment, projectRef });
  const result = validateContinuationPublication(args());
  assert.equal(result.bootstrap, true); assert.equal(result.publicationState, 'absent'); assert.equal(result.deploymentId, null);
  assert.throws(() => validateContinuationPublication({ ...args(), publication: { ...absence, publicationState: undefined } }),
    { code: 'CONTINUATION_PUBLICATION' });
  failed.receipt.steps.preflight.provider.previousDeploymentId = 'dpl_known'; reseal(failed);
  assert.throws(() => validateContinuationPublication(args()), { code: 'CONTINUATION_PUBLICATION' });
  delete failed.receipt.steps.preflight.provider.previousDeploymentId; reseal(failed);
  assert.throws(() => validateContinuationPublication(args()), { code: 'CONTINUATION_PUBLICATION' });
  failed.receipt.steps.preflight.provider.previousDeploymentId = null;
  failed.receipt.published = true; reseal(failed);
  assert.throws(() => validateContinuationPublication(args()), { code: 'CONTINUATION_PUBLICATION' });
});

test('production never accepts an absent publication even with a self-consistent no-predecessor checkpoint', () => {
  const failed = fixture(); const manifest = candidate('c'.repeat(40));
  const productionRef = configuration.environments.production.supabase.projectRef;
  const original = validate(failed, { manifest });
  failed.origin.run.path = '.github/workflows/promote-production.yml';
  failed.origin.artifact.workflow = failed.origin.run.path;
  failed.receipt.environment = 'production'; failed.receipt.projectRef = productionRef; failed.receipt.operation = 'production';
  failed.receipt.steps.preflight.provider = { status: 'verified', environment: 'production', projectRef: productionRef,
    sourceCommit: failed.manifest.source.commit, previousDeploymentId: null };
  reseal(failed);
  const reference = continuationAttemptIdentity(failed);
  const proof = { ...original, environment: 'production', projectRef: productionRef,
    failed: { ...original.failed, ...reference }, root: { ...original.root, ...reference },
    holdAnchor: { ...original.holdAnchor, ...reference }, resolvedAttempts: [reference] };
  delete proof.continuationSha256; proof.continuationSha256 = digest(proof);
  assert.doesNotThrow(() => validateContinuationProof(proof));
  assert.throws(() => validateContinuationPublication({ publication: { status: 'verified', environment: 'production', projectRef: productionRef,
    sourceCommit: null, deploymentId: null, publicationState: 'absent' }, manifest, failedEvidence: failed,
    continuation: proof, environment: 'production', projectRef: productionRef }), { code: 'CONTINUATION_PUBLICATION' });
});
