import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { demand, digest, writeJson } from './common.mjs';
import { continuationRisk, validateContinuationEvidence, validateContinuationPublication,
  validateContinuationRehearsal } from './continuation.mjs';
import { assertRequiredWorkers, executionRisk, validateManifest } from './manifest.mjs';
import { classifyLedgerAgainstPlan, planMigrations, renderMigrationTransaction, verifyAppliedPlan } from './migrations.mjs';
import { verifySchemaReference } from './schema.mjs';
import { maintenanceGuardSql, validateWorkerHold, workerHoldFromEvidence } from './maintenance.mjs';
import { newReceipt, receiptSummary, sealReceipt, validateReceipt } from './receipts.mjs';
import { requirePreparationPlan, verifyPreparation } from './preparation.mjs';

const verified = (value, environment, projectRef, sourceCommit, phase) => {
  demand(value?.status === 'verified' && value.environment === environment && value.projectRef === projectRef &&
    value.sourceCommit === sourceCommit, 'PHASE_UNVERIFIED', `${phase} did not verify the exact environment and source.`);
  return value;
};

/** One mutation state machine for both environments. All provider effects are
 * injected, but the live CLI only supplies the canonical production adapters. */
export async function executeRelease({ root, output, configuration, environment, manifest, previousManifest, previousReceipt,
  stagingEvidence, qualification, reference, referenceRunId, adapters, acceptance, continuation,
  loadControls, ingress, runId, runAttempt, now = () => new Date(), onProgress = () => {},
  preparation = false, assertCurrentMain, services = {} }) {
  validateManifest(manifest);
  demand(['staging', 'production'].includes(environment), 'ENVIRONMENT', 'Unknown release environment.');
  const target = configuration.environments[environment];
  const checkPreparationTarget = async () => {
    await assertCurrentMain();
    const publication = await adapters.readPublication(environment, { allowAbsent: true });
    demand(publication.status === 'verified' && publication.environment === 'staging' &&
      publication.projectRef === target.supabase.projectRef && publication.publicationState === 'absent' &&
      publication.deploymentId === null, 'PREPARATION_PUBLICATION', 'Clean staging must still be unpublished.');
  };
  const gates = { planMigrations, renderMigrationTransaction, verifyAppliedPlan, verifySchemaReference, maintenanceGuardSql,
    classifyLedgerAgainstPlan, validateContinuationEvidence, validateContinuationPublication, validateContinuationRehearsal,
    continuationRisk, validateWorkerHold, ...services };
  let receipt = newReceipt({ environment, operation: environment, manifest, configuration, runId, runAttempt, now: now() });
  let hold;
  let continued;
  let continuedHold;
  let ledgerOutcome;
  if (continuation) receipt.requestedContinuation = { runId: continuation.selected?.origin?.run?.id,
    runAttempt: continuation.selected?.origin?.run?.run_attempt };
  const save = async () => {
    receipt = sealReceipt(receipt);
    await writeJson(path.join(output, 'receipt.json'), receipt);
    await writeFile(path.join(output, 'summary.md'), receiptSummary(receipt));
  };
  const phase = async (name, action, { required = true, identity = false } = {}) => {
    receipt.phase = name; receipt.steps[name] = { status: 'running' }; await save();
    onProgress({ phase: name, environment, releaseId: manifest.id });
    if (!required) { receipt.steps[name] = { status: 'not_required' }; await save(); return null; }
    const result = await action();
    if (identity) verified(result, environment, target.supabase.projectRef, manifest.source.commit, name);
    else demand(result?.status === 'verified', 'PHASE_UNVERIFIED', `${name} did not verify.`);
    receipt.steps[name] = result; await save(); return result;
  };
  await writeJson(path.join(output, 'manifest.json'), manifest);
  await save();
  try {
    await phase('qualification', async () => {
      if (preparation) demand(preparation === true && environment === 'staging' &&
        target.dataPolicy === 'disposable' && target.maintenance.cronProfile === 'staging-disabled-v1' &&
        target.maintenance.durableCheckpointRequired && target.maintenance.externalInventoryRequired &&
        !previousManifest && !previousReceipt && !continuation && !stagingEvidence && Number(runAttempt) === 1,
      'PREPARATION_CONTEXT', 'Database preparation requires clean disposable staging.');
      demand(qualification?.artifact?.sourceCommit === manifest.source.commit && qualification.run.conclusion === 'success' &&
        String(referenceRunId) === String(qualification.run.id), 'QUALIFICATION_SOURCE', 'Exact-source native CI evidence is required.');
      if (environment === 'production') {
        demand(stagingEvidence?.origin?.run, 'STAGING_EVIDENCE', 'Production requires a trusted staging release origin.');
        validateReceipt(stagingEvidence.receipt, { manifest, configuration, environment: 'staging',
          runId: stagingEvidence.origin.run.id, runAttempt: stagingEvidence.origin.run.run_attempt, now: now().getTime() });
      }
      if (continuation) {
        const proof = gates.validateContinuationEvidence({ manifest, failedEvidence: continuation.selected,
          rootEvidence: continuation.root, holdEvidence: continuation.holdAnchor,
          lineage: continuation.lineage, configuration, environment });
        demand(!continuation.proof || digest(continuation.proof) === digest(proof),
          'CONTINUATION_PROOF', 'Continuation evidence changed after authenticated history resolution.');
        continued = { ...continuation, proof };
        continuedHold = workerHoldFromEvidence(continued.selected);
      }
      return { status: 'verified', runId: qualification.run.id, runAttempt: qualification.run.run_attempt,
        sourceCommit: manifest.source.commit, artifactId: qualification.artifact.id,
        ...(stagingEvidence ? { stagingRunId: stagingEvidence.origin.run.id, stagingReceiptSha256: stagingEvidence.receipt.receiptSha256 } : {}) };
    });
    let plan;
    let effective;
    let scheduler;
    await phase('preflight', async () => {
      // Validate non-database setup before the first mutation. In particular a
      // missing browser fixture must never be discovered after SQL is committed.
      if (preparation) {
        await assertCurrentMain();
        const closed = await ingress.preflightPreparation();
        demand(closed.status === 'verified' && closed.protocol === 'database-preparation-v1',
          'PREPARATION_FENCE', 'A closed preparation controller is required.');
        receipt.preparationPreflight = closed;
      } else await acceptance.preflight();
      demand(typeof adapters.preflight === 'function', 'PREFLIGHT_REQUIRED', 'Provider readiness validation is required.');
      const provider = verified(await adapters.preflight(environment, manifest), environment,
        target.supabase.projectRef, manifest.source.commit, 'preflight');
      demand(typeof adapters.preflightOriginAdmission === 'function', 'ORIGIN_PREFLIGHT_REQUIRED', 'Current exact-origin allowlist authentication is required before release mutation.');
      const originOptions = continued ? { previousReceipt: continued.selected.receipt, qualifiedReceipt: previousReceipt,
        originCheckpoint: continued.selected.originAdmission, continuation: continued } : { previousReceipt };
      const originAdmission = verified(await adapters.preflightOriginAdmission(environment, manifest, originOptions),
        environment, target.supabase.projectRef, manifest.source.commit, 'origin preflight');
      let publication;
      if (continued) {
        demand(typeof adapters.readPublication === 'function', 'CONTINUATION_PUBLICATION_REQUIRED',
          'Continuation must observe the current published deployment before any mutation.');
        const observed = await adapters.readPublication(environment, { allowAbsent: true });
        publication = gates.validateContinuationPublication({ publication: observed, manifest,
          failedEvidence: continued.selected, previousManifest, previousReceipt, continuation: continued.proof,
          environment, projectRef: target.supabase.projectRef });
        demand(provider.previousDeploymentId === observed.deploymentId, 'CONTINUATION_PUBLICATION_CHANGED',
          'The published deployment changed during continuation preflight.');
      } else if (previousManifest) await adapters.verifyWeb(environment, previousManifest, { published: true,
        deploymentId: previousReceipt?.steps.publication.deploymentId ?? previousReceipt?.steps.web.deploymentId });
      const ledger = await adapters.readLedger(environment);
      if (continued) ledgerOutcome = gates.classifyLedgerAgainstPlan({ plan: continued.selected.plan, ledger });
      plan = gates.planMigrations({ root, environment, projectRef: target.supabase.projectRef, ledger });
      if (preparation) {
        requirePreparationPlan(plan, manifest);
        demand(provider.previousDeploymentId === null, 'PREPARATION_PUBLICATION', 'Staging already has a published deployment.');
        await checkPreparationTarget();
      }
      const risk = executionRisk(manifest, plan, previousManifest);
      effective = { ...manifest, risk: continued ? gates.continuationRisk({ risk, continuation: continued.proof }) : risk };
      assertRequiredWorkers(effective, manifest.artifacts.edge.functions.map(worker => worker.name));
      if (environment === 'staging') {
        // The pre-migration scheduler catalog is authenticated independently of
        // the candidate's forward plan. Never bootstrap over an existing publication
        // or an earlier attempt's evidence and worker state.
        const firstDeployment = !previousManifest && !continued && !continuedHold &&
          provider.previousDeploymentId === null && effective.risk.requiresMaintenance === true;
        const previousRegistration = continued?.selected?.receipt?.schedulerRegistration;
        scheduler = await adapters.inspectScheduler(environment, { manifest, reference, referenceRunId, firstDeployment,
          previousRegistration });
        if (previousRegistration) receipt.schedulerRegistration = previousRegistration;
        demand(typeof scheduler?.needsRegistration === 'boolean' && (!scheduler.needsRegistration || firstDeployment) &&
          /^[a-f0-9]{64}$/u.test(scheduler.priorStateSha256) && /^[a-f0-9]{64}$/u.test(scheduler.expectedSha256),
          'STAGING_SCHEDULER_PLAN', 'Disabled registration is restricted to the first qualified staging deployment.');
        receipt.schedulerPreflight = { needsRegistration: scheduler.needsRegistration,
          priorStateSha256: scheduler.priorStateSha256, expectedSha256: scheduler.expectedSha256 };
      }
      receipt.risk = effective.risk;
      await writeJson(path.join(output, 'migration-plan.json'), plan);
      // Inventory is a maintenance prerequisite even when no database recovery point is needed.
      // The six-job staging bootstrap inspects all seven jobs immediately after registration.
      if (effective.risk.requiresMaintenance && !scheduler?.needsRegistration) await adapters.inspectWorkers(environment);
      return { status: 'verified', pendingVersions: plan.pending.map(row => row.version), migrationRiskClass: plan.riskClass,
        planSha256: plan.planSha256, beforeLedgerSha256: plan.beforeLedgerSha256,
        afterLedgerSha256: plan.afterLedgerSha256, risk: effective.risk,
        previousSourceCommit: previousManifest?.source.commit ?? null, provider, originAdmission,
        ...(continued ? { continuationLedger: ledgerOutcome, publication } : {}) };
    });
    // Plan risk covers pending SQL only. Class B includes data rewrites and unclassified
    // statements. A first deployment or Edge change can independently require a hold.
    const productionChange = environment === 'production' && plan.pending.length > 0 && plan.riskClass !== 'A';
    const firstStaging = environment === 'staging' && !previousManifest;
    const exact = Boolean(continued?.proof.migrationPrefix.requiresRehearsal);
    // The owner classified staging as disposable test data. This changes only
    // archival recovery readiness, never migration, caller or worker protection.
    // Missing/unknown classifications retain preservation rather than infer it
    // from the environment name. Exact corrective rehearsals remain required.
    const disposableStaging = environment === 'staging' && target.dataPolicy === 'disposable';
    const preservedStaging = environment === 'staging' && !disposableStaging &&
      (firstStaging || scheduler?.needsRegistration === true || (plan.pending.length > 0 && plan.riskClass !== 'A'));
    const recoveryRequired = preservedStaging || productionChange || exact;
    receipt.recoveryPolicy = { dataPolicy: target.dataPolicy ?? 'preserve', required: recoveryRequired,
      reason: exact ? 'corrective-rehearsal' : preservedStaging ? 'preserved-staging' : productionChange
        ? 'production-data-change' : disposableStaging ? 'disposable-staging' : 'no-material-data-change' };
    await phase('recovery', async () => {
      demand(typeof loadControls === 'function', 'CONTROLS_UNAVAILABLE', 'Recovery evidence is required for this migration.');
      const controls = await loadControls({ exact });
      const recovery = await adapters.captureRecovery(environment, effective, controls);
      if (recovery.status !== 'verified') return recovery;
      if (firstStaging || scheduler?.needsRegistration) demand(Date.parse(controls.expiresAt) > now().getTime(),
        'RECOVERY_EXPIRED', 'First staging requires current, authenticated recovery evidence.');
      const point = { ...recovery, expiresAt: controls.expiresAt };
      if (!exact) return point;
      const rehearsal = gates.validateContinuationRehearsal({ manifest, continuation: continued.proof, plan,
        ledgerOutcome, controls, now: now().getTime() });
      demand(rehearsal.status === 'verified', 'CONTINUATION_REHEARSAL', 'The exact correction rehearsal is required.');
      return { ...point, continuationRehearsal: rehearsal };
    }, { required: recoveryRequired, identity: true });
    if (continued) {
      // Keep the last mutating attempt unresolved until this plan and any
      // required recovery checks pass. Preserve the original worker checkpoint.
      receipt.continuation = continued.lineage;
      receipt.continuationProof = continued.proof;
      if (continuedHold) receipt.inheritedMaintenanceHold = continuedHold;
      await save();
    }
    await phase('maintenance', async () => {
      let callerEvidence = await ingress.pause({ prior: continued?.selected?.receipt?.callerCheckpoint,
        onCheckpoint: async snapshot => {
          receipt.callerCheckpoint = snapshot;
          await save();
        } });
      if (scheduler?.needsRegistration) {
        if (preparation) await checkPreparationTarget();
        const fresh = await ingress.check();
        if (recoveryRequired) demand(Date.parse(receipt.steps.recovery.expiresAt) > now().getTime(),
          'RECOVERY_EXPIRED', 'Recovery evidence expired before staging scheduler registration. Reassess the point before writing.');
        const registration = await adapters.registerScheduler(environment, { manifest: effective,
          plan: scheduler, callerEvidence: fresh, onAttempt: async attempt => {
            receipt.schedulerRegistration = attempt;
            await save();
          } });
        demand(registration?.status === 'verified', 'STAGING_CRON_REGISTRATION',
          'Staging scheduler registration has no verified readback.');
        receipt.schedulerRegistration = registration;
        await save();
        await adapters.inspectWorkers(environment);
        callerEvidence = await ingress.check();
      }
      if (continuedHold) {
        demand(typeof adapters.continueWorkerHold === 'function', 'CONTINUATION_MAINTENANCE_REQUIRED',
          'Continuation must reconcile the authenticated original worker states.');
        hold = await adapters.continueWorkerHold(environment, { manifest: effective, originalHold: continuedHold,
          continuation: continued, callerEvidence });
        gates.validateWorkerHold(hold, { environment, projectRef: target.supabase.projectRef, releaseId: manifest.id,
          sourceCommit: manifest.source.commit, candidateSha256: manifest.candidateSha256,
          policy: target.maintenance ?? configuration.maintenance, now: now().getTime() });
      } else hold = await adapters.holdWorkers(environment, { manifest: effective, callerEvidence });
      demand(hold?.status === 'held' && hold.environment === environment && hold.projectRef === target.supabase.projectRef &&
        hold.sourceCommit === manifest.source.commit && hold.releaseId === manifest.id,
      'MAINTENANCE_UNVERIFIED', 'Maintenance did not become quiescent.');
      if (scheduler) {
        const expected = scheduler.needsRegistration ? receipt.schedulerRegistration.afterStateSha256 : scheduler.priorStateSha256;
        demand(/^[a-f0-9]{64}$/u.test(expected) && hold.priorStateSha256 === expected,
          'STAGING_CRON_DRIFT', 'A scheduler identity changed between inspection and the worker hold.');
      }
      receipt.maintenanceHold = hold;
      await save();
      return { ...hold, status: 'verified', holdStatus: hold.status };
    }, { required: effective.risk.requiresMaintenance });
    await phase('database', async () => {
      if (preparation) {
        await checkPreparationTarget();
        demand(hold && hold.jobs.length === 7 && hold.jobs.every(job => job.active === false),
          'PREPARATION_WORKERS', 'Require the complete disabled worker hold.');
      }
      if (hold) await ingress.check();
      const guardSql = hold ? gates.maintenanceGuardSql({ hold, policy: target.maintenance ?? configuration.maintenance }) : '';
      const sql = gates.renderMigrationTransaction({ root, plan, guardSql });
      if (plan.pending.length === 0) {
        const proof = gates.verifyAppliedPlan(plan, await adapters.readLedger(environment));
        return { status: 'verified', environment, projectRef: target.supabase.projectRef, sourceCommit: manifest.source.commit,
          appliedCount: 0, ledgerSha256: proof.ledgerSha256 };
      }
      // A long drain can outlive an otherwise valid preflight.
      if (recoveryRequired) demand(Date.parse(receipt.steps.recovery.expiresAt) > now().getTime(),
        'RECOVERY_EXPIRED', 'Recovery evidence expired before migration. Reassess the point before applying SQL.');
      receipt.databaseWriteAttempted = true;
      await save();
      const applied = await adapters.applyMigrations(environment, { sql, plan, manifest: effective });
      // A provider error after COMMIT still leaves this false/unverified. The
      // subsequent live ledger is the authority when recovering such a run.
      verified(applied, environment, target.supabase.projectRef, manifest.source.commit, 'database');
      receipt.databaseApplied = true;
      return applied;
    }, { identity: true });
    const schema = await phase('schema', async () => {
      const actual = await adapters.readSchema(environment);
      return gates.verifySchemaReference({ root, environment, projectRef: target.supabase.projectRef, manifest,
        reference, referenceRunId, actualSchema: actual.schema, actualCatalog: actual.catalog, maintenanceHold: hold });
    });
    const checkHold = async () => {
      if (!hold) return;
      await ingress.check();
      demand(typeof adapters.verifyWorkerHold === 'function', 'MAINTENANCE_GUARD_REQUIRED', 'Current worker hold verification is required.');
      verified(await adapters.verifyWorkerHold(environment, { manifest: effective, hold }), environment, target.supabase.projectRef, manifest.source.commit, 'maintenance');
    };
    await checkHold();
    if (preparation) {
      await checkPreparationTarget();
      const proof = gates.verifyAppliedPlan(plan, await adapters.readLedger(environment));
      demand(proof.ledgerSha256 === receipt.steps.database.ledgerSha256,
        'PREPARATION_LEDGER', 'The ledger changed during schema verification.');
      receipt.preparationFence = await ingress.check();
      const prepared = { ...receipt, operation: 'prepare-database', status: 'database-only', completedAt: now().toISOString() };
      verifyPreparation({ receipt: prepared, plan, manifest });
      receipt = prepared;
      await save();
      return receipt;
    }
    const verifyUnchangedEdge = previousManifest?.artifacts.edge.sha256 === manifest.artifacts.edge.sha256 &&
      (!continued || !effective.risk.requiresMaintenance);
    await phase('edge', () => verifyUnchangedEdge
      ? adapters.verifyEdge(environment, effective) : adapters.deployEdge(environment, effective), { identity: true });
    const web = await phase('web', () => adapters.deployWeb(environment, effective), { identity: true });
    const deploymentId = web.deploymentId;
    await phase('origins', async () => {
      demand(typeof adapters.admitWebOrigin === 'function', 'ORIGIN_ADMISSION_REQUIRED', 'The immutable deployment needs exact-origin admission before acceptance.');
      return adapters.admitWebOrigin(environment, effective, { deploymentId,
        ...(continued ? { previousReceipt: continued.selected.receipt, qualifiedReceipt: previousReceipt,
          originCheckpoint: continued.selected.originAdmission, continuation: continued } : { previousReceipt }) });
    }, { identity: true });
    const runtime = await phase('runtime', () => adapters.verifyRuntime(environment, effective, { deploymentId, published: false }), { identity: true });
    const accepted = await phase('acceptance', async () => {
      const origin = web.deploymentUrl ?? web.origin ?? web.url;
      if (hold && environment === 'staging') {
        await checkHold();
        receipt.callerDeploymentSha256 = await ingress.bindDeployment({ deploymentId, origin, runtime: runtime.web });
        demand(/^[a-f0-9]{64}$/u.test(receipt.callerDeploymentSha256 ?? ''), 'INGRESS_DEPLOYMENT', 'Missing staging deployment binding.');
        await save();
      }
      return acceptance.verify({ environment, projectRef: target.supabase.projectRef, manifest, origin });
    }, { identity: true });
    demand(accepted.player === 'passed' && accepted.staff === 'passed', 'ACCEPTANCE_INCOMPLETE', 'Both Player and Staff acceptance must pass.');
    await phase('publication', async () => {
      await checkHold();
      const published = await adapters.publishWeb(environment, effective, { deploymentId });
      verified(published, environment, target.supabase.projectRef, manifest.source.commit, 'publication');
      receipt.published = true;
      return published;
    }, { identity: true });
    await phase('resume', async () => {
      const verifiedAt = now().toISOString();
      const freshControls = await ingress.resume(verifiedAt);
      receipt.callerResume = freshControls.resumed;
      await save();
      const resumed = await adapters.resumeWorkers(environment, { manifest: effective, hold,
        verification: { status: 'verified', environment, projectRef: target.supabase.projectRef,
          sourceCommit: manifest.source.commit, releaseId: manifest.id, schemaCompatible: schema.status === 'verified', verifiedAt,
          player: accepted.player, staff: accepted.staff }, callerEvidence: freshControls.resumed });
      demand(resumed?.status === 'resumed', 'RESUME_UNVERIFIED', 'Prior worker states did not verify.');
      receipt.workersResumed = true;
      const resumedSchema = await adapters.readSchema(environment);
      gates.verifySchemaReference({ root, environment, projectRef: target.supabase.projectRef, manifest,
        reference, referenceRunId, actualSchema: resumedSchema.schema, actualCatalog: resumedSchema.catalog });
      return { ...resumed, status: 'verified', resumeStatus: resumed.status };
    }, { required: !!hold });
    receipt.status = 'completed'; receipt.completedAt = now().toISOString(); await save();
    return receipt;
  } catch (error) {
    if (['release-worker-maintenance', 'release-worker-maintenance-adopted'].includes(error.receipt?.kind)) hold = error.receipt;
    receipt.status = 'failed'; receipt.failedAt = now().toISOString();
    receipt.failure = { code: /^[A-Z_0-9]+$/u.test(error.code ?? '') ? error.code : 'RELEASE_PHASE_FAILED' };
    receipt.steps[receipt.phase] = { status: 'failed', code: receipt.failure.code };
    receipt.databaseCommitUncertain = receipt.databaseWriteAttempted === true && !receipt.databaseApplied;
    receipt.recoveryRequired = receipt.databaseWriteAttempted === true || !!hold || ['maintenance', 'edge', 'web', 'origins', 'runtime', 'acceptance', 'publication', 'resume'].includes(receipt.phase);
    if (hold) receipt.maintenanceHold = hold;
    if (error.originAdmission) receipt.originAdmission = error.originAdmission;
    await save();
    error.receipt = receipt;
    throw error;
  }
}
