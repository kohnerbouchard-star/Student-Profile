import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { demand, writeJson } from './common.mjs';
import { executionRisk, validateManifest } from './manifest.mjs';
import { planMigrations, renderMigrationTransaction, verifyAppliedPlan } from './migrations.mjs';
import { verifySchemaReference } from './schema.mjs';
import { maintenanceGuardSql } from './maintenance.mjs';
import { newReceipt, receiptSummary, sealReceipt, validateReceipt } from './receipts.mjs';

const verified = (value, environment, projectRef, sourceCommit, phase) => {
  demand(value?.status === 'verified' && value.environment === environment && value.projectRef === projectRef &&
    value.sourceCommit === sourceCommit, 'PHASE_UNVERIFIED', `${phase} did not verify the exact environment and source.`);
  return value;
};

/** One mutation state machine for both environments. All provider effects are
 * injected, but the live CLI only supplies the canonical production adapters. */
export async function executeRelease({ root, output, configuration, environment, manifest, previousManifest, previousReceipt,
  stagingEvidence, qualification, reference, referenceRunId, adapters, acceptance,
  controls = {}, refreshControls, runId, runAttempt, now = () => new Date(), onProgress = () => {},
  services = { planMigrations, renderMigrationTransaction, verifyAppliedPlan, verifySchemaReference, maintenanceGuardSql } }) {
  validateManifest(manifest);
  demand(['staging', 'production'].includes(environment), 'ENVIRONMENT', 'Unknown release environment.');
  const target = configuration.environments[environment];
  let receipt = newReceipt({ environment, operation: environment, manifest, configuration, runId, runAttempt, now: now() });
  let hold;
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
      demand(qualification?.artifact?.sourceCommit === manifest.source.commit && qualification.run.conclusion === 'success' &&
        String(referenceRunId) === String(qualification.run.id), 'QUALIFICATION_SOURCE', 'Exact-source native CI evidence is required.');
      if (environment === 'production') {
        demand(stagingEvidence?.origin?.run, 'STAGING_EVIDENCE', 'Production requires a trusted staging release origin.');
        validateReceipt(stagingEvidence.receipt, { manifest, configuration, environment: 'staging',
          runId: stagingEvidence.origin.run.id, runAttempt: stagingEvidence.origin.run.run_attempt, now: now().getTime() });
      }
      return { status: 'verified', runId: qualification.run.id, runAttempt: qualification.run.run_attempt,
        sourceCommit: manifest.source.commit, artifactId: qualification.artifact.id,
        ...(stagingEvidence ? { stagingRunId: stagingEvidence.origin.run.id, stagingReceiptSha256: stagingEvidence.receipt.receiptSha256 } : {}) };
    });
    let plan;
    let effective;
    await phase('preflight', async () => {
      // Validate non-database setup before the first mutation. In particular a
      // missing browser fixture must never be discovered after SQL is committed.
      await acceptance.preflight();
      demand(typeof adapters.preflight === 'function', 'PREFLIGHT_REQUIRED', 'Provider readiness validation is required.');
      verified(await adapters.preflight(environment, manifest), environment, target.supabase.projectRef, manifest.source.commit, 'preflight');
      demand(typeof adapters.preflightOriginAdmission === 'function', 'ORIGIN_PREFLIGHT_REQUIRED', 'Current exact-origin allowlist authentication is required before release mutation.');
      const originAdmission = verified(await adapters.preflightOriginAdmission(environment, manifest, { previousReceipt }),
        environment, target.supabase.projectRef, manifest.source.commit, 'origin preflight');
      if (previousManifest) await adapters.verifyWeb(environment, previousManifest, { published: true,
        deploymentId: previousReceipt?.steps.publication.deploymentId ?? previousReceipt?.steps.web.deploymentId });
      const ledger = await adapters.readLedger(environment);
      plan = services.planMigrations({ root, environment, projectRef: target.supabase.projectRef, ledger });
      effective = { ...manifest, risk: executionRisk(manifest, plan, previousManifest) };
      receipt.risk = effective.risk;
      await writeJson(path.join(output, 'migration-plan.json'), plan);
      return { status: 'verified', pendingVersions: plan.pending.map(row => row.version),
        planSha256: plan.planSha256, beforeLedgerSha256: plan.beforeLedgerSha256,
        afterLedgerSha256: plan.afterLedgerSha256, risk: effective.risk,
        previousSourceCommit: previousManifest?.source.commit ?? null, originAdmission };
    });
    await phase('recovery', () => adapters.captureRecovery(environment, effective, controls),
      { required: effective.risk.requiresMaintenance || plan.pending.length > 0, identity: true });
    await phase('maintenance', async () => {
      hold = await adapters.holdWorkers(environment, { manifest: effective, callerEvidence: controls.paused });
      demand(hold?.status === 'held' && hold.environment === environment && hold.projectRef === target.supabase.projectRef &&
        hold.sourceCommit === manifest.source.commit && hold.releaseId === manifest.id,
      'MAINTENANCE_UNVERIFIED', 'Maintenance did not become quiescent.');
      return { ...hold, status: 'verified', holdStatus: hold.status };
    }, { required: effective.risk.requiresMaintenance });
    await phase('database', async () => {
      const guardSql = hold ? services.maintenanceGuardSql({ hold, policy: configuration.maintenance }) : '';
      const sql = services.renderMigrationTransaction({ root, plan, guardSql });
      if (plan.pending.length === 0) {
        const proof = services.verifyAppliedPlan(plan, await adapters.readLedger(environment));
        return { status: 'verified', environment, projectRef: target.supabase.projectRef, sourceCommit: manifest.source.commit,
          appliedCount: 0, ledgerSha256: proof.ledgerSha256 };
      }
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
      return services.verifySchemaReference({ root, environment, projectRef: target.supabase.projectRef, manifest,
        reference, referenceRunId, actualSchema: actual.schema, actualCatalog: actual.catalog, maintenanceHold: hold });
    });
    const checkHold = async () => {
      if (!hold) return;
      demand(typeof adapters.verifyWorkerHold === 'function', 'MAINTENANCE_GUARD_REQUIRED', 'Current worker hold verification is required.');
      verified(await adapters.verifyWorkerHold(environment, { manifest: effective, hold }), environment, target.supabase.projectRef, manifest.source.commit, 'maintenance');
    };
    await checkHold();
    await phase('edge', () => previousManifest?.artifacts.edge.sha256 === manifest.artifacts.edge.sha256
      ? adapters.verifyEdge(environment, effective) : adapters.deployEdge(environment, effective), { identity: true });
    const web = await phase('web', () => adapters.deployWeb(environment, effective), { identity: true });
    const deploymentId = web.deploymentId;
    await phase('origins', async () => {
      demand(typeof adapters.admitWebOrigin === 'function', 'ORIGIN_ADMISSION_REQUIRED', 'The immutable deployment needs exact-origin admission before acceptance.');
      return adapters.admitWebOrigin(environment, effective, { deploymentId, previousReceipt });
    }, { identity: true });
    await phase('runtime', () => adapters.verifyRuntime(environment, effective, { deploymentId, published: false }), { identity: true });
    const accepted = await phase('acceptance', () => acceptance.verify({ environment, projectRef: target.supabase.projectRef,
      manifest, origin: web.deploymentUrl ?? web.origin ?? web.url }), { identity: true });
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
      demand(typeof refreshControls === 'function', 'RESUME_OBSERVATION_REQUIRED', 'Fresh external caller observations are required after runtime verification.');
      const freshControls = await refreshControls();
      const resumed = await adapters.resumeWorkers(environment, { manifest: effective, hold,
        verification: { status: 'verified', environment, projectRef: target.supabase.projectRef,
          sourceCommit: manifest.source.commit, releaseId: manifest.id, schemaCompatible: schema.status === 'verified', verifiedAt,
          player: accepted.player, staff: accepted.staff }, callerEvidence: freshControls.resumed });
      demand(resumed?.status === 'resumed', 'RESUME_UNVERIFIED', 'Prior worker states did not verify.');
      receipt.workersResumed = true;
      const resumedSchema = await adapters.readSchema(environment);
      services.verifySchemaReference({ root, environment, projectRef: target.supabase.projectRef, manifest,
        reference, referenceRunId, actualSchema: resumedSchema.schema, actualCatalog: resumedSchema.catalog });
      return { ...resumed, status: 'verified', resumeStatus: resumed.status };
    }, { required: !!hold });
    receipt.status = 'completed'; receipt.completedAt = now().toISOString(); await save();
    return receipt;
  } catch (error) {
    if (!hold && error.receipt?.kind === 'release-worker-maintenance') hold = error.receipt;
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
