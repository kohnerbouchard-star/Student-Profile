import { demand, digest, HASH } from './common.mjs';
import { classifyLedgerAgainstPlan } from './migrations.mjs';
import { validateCallerEvidence, validateWorkerHold } from './maintenance.mjs';
import config from '../../config/release/environments.json' with { type: 'json' };

const staging = config.environments.staging;
const projectRef = staging.supabase.projectRef;
// This pre-canonical publication is only an immovable boundary for SQL.
// It is never qualified as a previous release or a recovery artifact.
export const priorDeployment = 'dpl_8iN6A1PdvojosfqUDfE2zjKPnmjo';
const priorURL = 'econovaria-staging-clean-cgo6awkvo-econovaria.vercel.app';
const aliases = ['econovaria-staging-clean.vercel.app', 'econovaria-staging-clean-econovaria.vercel.app'].sort();
const boundary = { deploymentId: priorDeployment, url: priorURL, aliases, projectId: staging.vercel.projectId,
  teamId: staging.vercel.teamId, sso: 'all' };

export function verifyPreparationPublication({ project, deployment }) {
  demand(project?.id === boundary.projectId && project.accountId === boundary.teamId &&
    String(project.link?.repoId) === String(config.repository.id) &&
    project.ssoProtection?.deploymentType === 'all' && project.ssoProtection.enabled !== false &&
    project.targets?.production?.id === priorDeployment && deployment?.id === priorDeployment &&
    deployment.projectId === boundary.projectId && deployment.url === priorURL &&
    deployment.target === staging.vercel.target && deployment.readyState === 'READY' &&
    deployment.readySubstate === 'PROMOTED' && !deployment.aliasError &&
    Array.isArray(deployment.alias) && digest([...deployment.alias].sort()) === digest(aliases),
  'PREPARATION_PUBLICATION', 'The protected clean staging publication must match its reviewed identity and aliases.');
  return digest(boundary);
}
// Ordered version, name, path and raw SQL hash from the eight reviewed
// migrations after 20261208220500 at e65a37ab1. Never derive this pin at runtime.
const batch = 'da195847bfe73aec137b4daf0e420f7479e58f345d859e5f04689135664747f1';

export function requirePreparationDispatch({ command, env, manifest, previous, continuation }) {
  demand(command === 'staging' && env.RELEASE_ENVIRONMENT === 'staging' && env.RELEASE_OPERATION === 'staging' &&
    env.RELEASE_PREPARE_DATABASE === 'true' && env.RELEASE_FIRST_ENROLLMENT === 'false' &&
    env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.GITHUB_RUN_ATTEMPT === '1' &&
    env.GITHUB_WORKFLOW_REF === config.repository.fullName + '/.github/workflows/deploy-staging.yml@refs/heads/main' &&
    env.GITHUB_SHA === manifest.source.commit && !previous && !continuation &&
    !env.RELEASE_CONTINUE_FROM_RUN && !env.RELEASE_CONTINUE_FROM_ATTEMPT,
  'PREPARATION_CONTEXT', 'Only a fresh manual staging database preparation is permitted.');
}

export function requirePreparationPlan(plan, manifest) {
  demand(plan.target.environment === 'staging' && plan.target.projectRef === projectRef &&
    plan.riskClass === 'C' && plan.requiresMaintenance === true && plan.pending.length === 8 &&
    digest(plan.pending.map(({ risk, ...source }) => source)) === batch &&
    digest(plan.manifest) === digest(manifest.migrations),
  'PREPARATION_BATCH', 'Only the eight reviewed staging migrations in order may be prepared.');
}

// A preparation never opens traffic. Check this before saving a successful
// receipt and again from the authenticated attempt before ignoring it in history.
export function verifyPreparation({ receipt, manifest, plan }) {
  requirePreparationPlan(plan, manifest);
  const { steps, callerCheckpoint: checkpoint, maintenanceHold: hold, preparationFence: fence } = receipt;
  const { database, schema, preflight } = steps;
  const policy = staging.maintenance;
  const completed = Date.parse(receipt.completedAt);
  const identity = { environment: 'staging', projectRef, releaseId: manifest.id };
  const protocol = 'database-preparation-v1';
  demand(receipt.operation === 'prepare-database' && receipt.status === 'database-only' &&
    receipt.environment === 'staging' && receipt.runAttempt === 1 &&
    receipt.databaseWriteAttempted === true && receipt.databaseApplied === true &&
    receipt.databaseCommitUncertain === false && receipt.published === false && receipt.workersResumed === false &&
    !receipt.runtimeMutationAttempted && !receipt.continuation && !receipt.originAdmission &&
    !receipt.recoveryRequired && completed >= Date.parse(receipt.startedAt) &&
    ['qualification','preflight','maintenance','database','schema'].every(name => steps[name]?.status === 'verified') &&
    ['edge','web','origins','runtime','acceptance','publication','resume'].every(name => steps[name]?.status === 'pending') &&
    preflight.provider?.previousDeploymentId === priorDeployment && preflight.planSha256 === plan.planSha256 &&
    receipt.preparationPublicationSha256 === digest(boundary) &&
    database.appliedCount === 8 && database.ledgerSha256 === plan.afterLedgerSha256 &&
    classifyLedgerAgainstPlan({ plan, ledger: database.ledger }).state === 'after' &&
    [database,schema].every(value => value.environment === 'staging' && value.projectRef === projectRef &&
      value.sourceCommit === manifest.source.commit) && schema.differenceCount === 0 &&
    schema.referenceRunId === String(steps.qualification.runId) &&
    HASH.test(schema.actualCatalogSha256) && HASH.test(schema.actualSchemaSha256),
  'PREPARATION_EVIDENCE', 'Incomplete or mismatched database preparation evidence.');
  const { jobs } = validateWorkerHold(hold, { ...identity, sourceCommit: manifest.source.commit, policy, now: completed });
  const prior = [...policy.externalCallers].sort().map(id => ({ id, enabled: false }));
  const { stored, ...snapshot } = checkpoint;
  demand(hold.status === 'held' && hold.priorStateSha256 === digest(jobs) &&
    receipt.preparationPreflight?.protocol === protocol && receipt.preparationPreflight.priorSha256 === digest(prior) &&
    Date.parse(stored.retentionUntil) > completed &&
    hold.priorStateSha256 === (receipt.schedulerPreflight.needsRegistration
      ? receipt.schedulerRegistration?.afterStateSha256 : receipt.schedulerPreflight.priorStateSha256) &&
    (!receipt.schedulerPreflight.needsRegistration || receipt.schedulerRegistration.status === 'verified') &&
    digest(prior) === digest(checkpoint.prior) && checkpoint.priorSha256 === digest(prior) &&
    stored.sha256 === digest(snapshot) && stored.readbackSha256 === stored.sha256 &&
    [checkpoint, fence].every(row => row.protocol === protocol && row.sourceCommit === manifest.source.commit &&
      row.runId === receipt.runId && row.runAttempt === '1' &&
      Object.entries(identity).every(([key,value]) => row[key] === value)) &&
    Date.parse(fence.observedAt) >= Date.parse(hold.heldAt),
  'PREPARATION_FENCE', 'The original disabled caller and worker states must remain closed.');
  validateCallerEvidence(fence, { ...identity, policy, state: 'paused', now: completed });
}
