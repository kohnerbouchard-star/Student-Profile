import { readFileSync } from 'node:fs';
import { demand, digest, hash } from './common.mjs';
import { cronSnapshotSql, validateCallerEvidence, validateCronInventory, validateDrain, workerDrainSql } from './maintenance.mjs';

const purge = 'econovaria-game-data-purge-scheduler-v1';
const migration = new URL('../../backend/supabase/migrations/20260920081400_phase15_reconcile_game_purge_operator_controls_v1.sql', import.meta.url);
const byName = (a, b) => a.name.localeCompare(b.name);

// This migration defines the environment-specific command but does not install it.
// Never invoke the configurator (it creates a credential and schedules active work).
function registration(target) {
  const policy = target.maintenance;
  demand(target.githubEnvironment === 'staging' && target.supabase.projectRef === 'hyagywlfurjjscsfxhkr' &&
    target.supabase.url === 'https://' + target.supabase.projectRef + '.supabase.co' &&
    policy.cronProfile === 'staging-disabled-v1' && policy.cronJobs.length === 7 &&
    new Set(policy.cronJobs.map(job => job.jobName)).size === 7 && policy.cronJobs.every(j => j.required === true),
  'STAGING_SCHEDULER_TARGET', 'Only the approved staging scheduler profile supports registration.');
  const job = policy.cronJobs.find(item => item.jobName === purge);
  const template = readFileSync(migration, 'utf8').split('$command$');
  const command = template[1]?.replace('%L', "'" + target.supabase.url + "/functions/v1/game-data-purger'");
  demand(template.length === 3 && job?.migration === '20260920081400' && job.schedule === '*/5 * * * *' &&
    hash(command) === job.commandSha256, 'STAGING_SCHEDULER_COMMAND', 'The staging dispatcher differs from its reviewed migration.');
  return { job, command };
}

// Project only the expected catalog. Never derive expected rows from hosted observations.
export function stagingCronCatalog(referenceRows, target) {
  registration(target);
  const desired = target.maintenance.cronJobs.map(({ jobName: name, schedule, commandSha256 }) =>
    ({ name, schedule, commandSha256, database: 'postgres', username: 'postgres', active: false })).sort(byName);
  const replay = desired.filter(row => row.name !== purge).map(row => ({ ...row, active: true }));
  demand(Array.isArray(referenceRows) && digest([...referenceRows].sort(byName)) === digest(replay),
    'STAGING_SCHEDULER_REFERENCE', 'Disposable replay must contain exactly the six reviewed active jobs.');
  return desired;
}

function beforeRegistration(policy) {
  return { ...policy, cronJobs: policy.cronJobs.filter(job => job.jobName !== purge) };
}

export async function inspectStagingScheduler({ target, reference, manifest, referenceRunId, firstDeployment, previousRegistration, read }) {
  demand(reference?.source?.schemaVersion === 1 && reference.catalog?.schemaVersion === 'econovaria.phase15.catalog-supplement.v2' &&
    reference.source.sourceCommit === manifest.source.commit && reference.source.kind === 'disposable-database-reference' &&
    reference.source.workflow === 'release-pipeline-ci.yml' && String(reference.source.runId) === referenceRunId,
  'STAGING_SCHEDULER_SOURCE', 'The scheduler must use the qualified database reference for this source.');
  const expected = stagingCronCatalog(reference.catalog.cron, target);
  const policy = target.maintenance;
  const rows = JSON.parse(await read(cronSnapshotSql(policy)));
  const needsRegistration = firstDeployment === true && rows.length === 6 && rows.every(row => row.jobName !== purge);
  const checked = validateCronInventory(rows, needsRegistration ? beforeRegistration(policy) : policy);
  if (previousRegistration) {
    const retained = checked.jobs.filter(job => job.jobName !== purge);
    demand(previousRegistration.environment === 'staging' && previousRegistration.projectRef === target.supabase.projectRef &&
      previousRegistration.expectedSha256 === digest(expected) && previousRegistration.priorStateSha256 === digest(retained) &&
      (previousRegistration.status === 'commit-uncertain' || (previousRegistration.status === 'verified' &&
        !needsRegistration && previousRegistration.afterStateSha256 === digest(checked.jobs))),
    'STAGING_CRON_CONTINUATION', 'The staging inventory differs from the authenticated registration receipt.');
  }
  return { needsRegistration, jobs: checked.jobs, expectedSha256: digest(expected), priorStateSha256: digest(checked.jobs) };
}

// Keep the complete drain check and exact pre-image inside the same serializable
// transaction as registration. A concurrent upsert of the same name must abort.
export function registrationSql({ target, jobs, expiresAt }) {
  const { job, command } = registration(target);
  const policy = beforeRegistration(target.maintenance);
  const drain = workerDrainSql({ projectRef: target.supabase.projectRef, jobs, policy })
    .replace(/^BEGIN TRANSACTION READ ONLY;\nSET LOCAL row_security = off;\n/u, '')
    .replace(/\nROLLBACK;$/u, '').replace(/::text;\s*$/u, ' INTO observed;');
  const expected = Buffer.from(JSON.stringify(jobs)).toString('hex');
  const body = Buffer.from(command).toString('hex');
  return `BEGIN ISOLATION LEVEL SERIALIZABLE;
SET LOCAL row_security = off;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
DO $release_staging_scheduler$
DECLARE item jsonb; observed jsonb; registered bigint; actual cron.job%ROWTYPE;
  expiry timestamptz := '${new Date(expiresAt).toISOString()}';
  dispatcher text := convert_from(decode('${body}', 'hex'), 'UTF8');
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('econovaria.release-pipeline.maintenance', 0));
  IF current_database() <> 'postgres' OR current_user <> 'postgres' OR
     (SELECT count(*) FROM cron.job) <> 6 OR clock_timestamp() >= expiry THEN
    RAISE EXCEPTION 'Unexpected staging scheduler baseline';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(convert_from(decode('${expected}', 'hex'), 'UTF8')::jsonb) LOOP
    SELECT * INTO STRICT actual FROM cron.job WHERE jobid = (item->>'jobId')::bigint;
    IF actual.active IS DISTINCT FROM false OR actual.database IS DISTINCT FROM 'postgres' OR
       actual.username IS DISTINCT FROM 'postgres' OR actual.jobname IS DISTINCT FROM item->>'jobName' OR
       encode(sha256(convert_to(actual.command, 'UTF8')), 'hex') IS DISTINCT FROM item->>'commandSha256' OR
       actual.schedule IS DISTINCT FROM item->>'schedule' OR
       encode(sha256(convert_to(jsonb_build_array(actual.jobid, actual.jobname, actual.schedule,
         actual.command, actual.database, actual.username, actual.nodename, actual.nodeport)::text, 'UTF8')), 'hex')
         IS DISTINCT FROM item->>'identitySha256' THEN
      RAISE EXCEPTION 'Staging scheduler identity changed';
    END IF;
  END LOOP;
  ${drain}
  IF (observed->>'activeCron')::bigint <> 0 OR (observed->>'unmanagedActiveCron')::bigint <> 0 OR
     (observed->>'cronRuns')::bigint <> 0 OR (observed->>'queuedHttp')::bigint <> 0 OR
     EXISTS (SELECT FROM jsonb_each_text(observed->'leases') WHERE value::bigint <> 0) THEN
    RAISE EXCEPTION 'Staging is not drained';
  END IF;
  registered := cron.schedule_in_database('${purge}', '${job.schedule}', dispatcher, 'postgres', NULL::text, false);
  IF (SELECT count(*) FROM cron.job) <> 7 OR clock_timestamp() >= expiry OR
     NOT EXISTS (SELECT FROM cron.job WHERE jobid = registered AND jobname = '${purge}' AND
       database = 'postgres' AND username = 'postgres' AND schedule = '${job.schedule}' AND
       command = dispatcher AND active IS FALSE) THEN
    RAISE EXCEPTION 'Disabled staging scheduler registration did not converge';
  END IF;
END $release_staging_scheduler$;
COMMIT;`;
}

// A bootstrap checkpoint is separate from the subsequent seven-job hold. Do not
// manufacture a seventh prior identity or treat a lost response as a rollback.
export async function registerStagingScheduler({ target, plan, manifest, callerEvidence, read, write,
  checkpoint, onAttempt, now = () => Date.now() }) {
  registration(target);
  const environment = 'staging';
  const projectRef = target.supabase.projectRef;
  const policy = target.maintenance;
  const initial = beforeRegistration(policy);
  const validateFence = () => validateCallerEvidence(callerEvidence, { environment, projectRef, policy,
    releaseId: manifest.id, state: 'paused', now: now() });
  demand(plan?.needsRegistration === true && plan.jobs.length === 6 && manifest.risk?.requiresMaintenance === true &&
    policy.durableCheckpointRequired === true && policy.externalInventoryRequired === true &&
    plan.priorStateSha256 === digest(plan.jobs), 'STAGING_SCHEDULER_PLAN', 'A first-release staging plan is required.');
  validateFence();
  const before = validateCronInventory(JSON.parse(await read(cronSnapshotSql(initial))), initial);
  demand(digest(before.jobs) === plan.priorStateSha256, 'STAGING_CRON_DRIFT', 'Prior scheduler identities changed.');
  const drain = JSON.parse(await read(workerDrainSql({ projectRef, jobs: before.jobs, policy: initial })));
  demand(validateDrain(drain, initial), 'STAGING_CRON_DRAIN', 'Caller and scheduler drain must finish before registration.');
  const capturedAt = new Date(now()).toISOString();
  const prior = { environment, projectRef, releaseId: manifest.id, sourceCommit: manifest.source.commit,
    capturedAt, status: 'before-disabled-registration', jobs: before.jobs, priorStateSha256: plan.priorStateSha256 };
  const stored = await checkpoint(prior);
  demand(/^[a-f0-9]{64}$/u.test(stored?.sha256 ?? '') && stored.readbackSha256 === stored.sha256 &&
    Date.parse(stored.retentionUntil) > now(), 'STAGING_CRON_CHECKPOINT', 'Independent inventory checkpoint required.');
  const attempt = { ...prior, stored, expectedSha256: plan.expectedSha256, status: 'commit-uncertain' };
  await onAttempt(attempt);
  validateFence();
  await write(registrationSql({ target, jobs: before.jobs, expiresAt: callerEvidence.expiresAt }));
  const after = validateCronInventory(JSON.parse(await read(cronSnapshotSql(policy))), policy);
  demand(digest(after.jobs.filter(row => row.jobName !== purge)) === plan.priorStateSha256,
    'STAGING_CRON_DRIFT', 'Registration changed existing job identities.');
  return { ...attempt, status: 'verified', afterStateSha256: digest(after.jobs) };
}
