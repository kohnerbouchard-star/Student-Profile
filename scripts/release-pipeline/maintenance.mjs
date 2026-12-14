import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { digest } from './common.mjs';

const REF = /^[a-z0-9]{20}$/u;
const HASH = /^[a-f0-9]{64}$/u;
const IDENTIFIER = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,159}$/u;
const CHECKS = new Set(['manufacturing', 'business', 'standardFx', 'purger']);

export class MaintenanceError extends Error {
  constructor(code, message, receipt = undefined) {
    super(message);
    this.name = 'MaintenanceError';
    this.code = code;
    this.status = 'blocked';
    if (receipt) this.receipt = receipt;
  }
}

function requireThat(condition, code, message) {
  if (!condition) throw new MaintenanceError(code, message);
}

function sqlJson(value) {
  return `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
}

function publicControlReference(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

export function validateMaintenancePolicy(policy) {
  requireThat(Array.isArray(policy?.cronJobs), 'MAINTENANCE_POLICY', 'Explicit cron job allowlist is required.');
  const cronJobs = policy.cronJobs.map((item) => typeof item === 'string' ? { jobName: item, required: true } : item);
  requireThat(cronJobs.every((item) => IDENTIFIER.test(item?.jobName ?? '') &&
    (item.required === undefined || typeof item.required === 'boolean') &&
    (item.commandSha256 === undefined || HASH.test(item.commandSha256))),
  'MAINTENANCE_POLICY', 'Cron job identities must be named and optionally pinned by command digest.');
  requireThat(new Set(cronJobs.map((item) => item.jobName)).size === cronJobs.length,
    'MAINTENANCE_POLICY', 'Duplicate cron job allowlist identity.');
  const externalCallers = policy.externalCallers ?? [];
  requireThat(Array.isArray(externalCallers) && externalCallers.every((item) => IDENTIFIER.test(item)) &&
    new Set(externalCallers).size === externalCallers.length,
  'MAINTENANCE_POLICY', 'External callers must have unique allowlisted identities.');
  const leaseChecks = policy.leaseChecks ?? [];
  requireThat(Array.isArray(leaseChecks) && leaseChecks.every((check) => CHECKS.has(check)),
    'MAINTENANCE_POLICY', 'Unknown worker drain check.');
  const drainTimeoutMs = policy.drainTimeoutMs ?? 180_000;
  const pollIntervalMs = policy.pollIntervalMs ?? 2_000;
  requireThat(Number.isSafeInteger(drainTimeoutMs) && drainTimeoutMs > 0 && drainTimeoutMs <= 900_000 &&
    Number.isSafeInteger(pollIntervalMs) && pollIntervalMs > 0 && pollIntervalMs <= 30_000,
  'MAINTENANCE_POLICY', 'Drain polling must have finite time bounds.');
  return { ...policy, cronJobs, externalCallers, leaseChecks, drainTimeoutMs, pollIntervalMs };
}

// No commands, request headers, Vault values, or user identifiers leave the database.
export function cronSnapshotSql(policy) {
  validateMaintenancePolicy(policy);
  return `BEGIN TRANSACTION READ ONLY;
SET LOCAL row_security = off;
SELECT coalesce(jsonb_agg(jsonb_build_object(
  'jobId', jobid, 'jobName', jobname, 'active', active, 'schedule', schedule,
  'commandSha256', encode(sha256(convert_to(command, 'UTF8')), 'hex'),
  'identitySha256', encode(sha256(convert_to(jsonb_build_array(jobid, jobname,
    schedule, command, database, username, nodename, nodeport)::text, 'UTF8')), 'hex')
) ORDER BY jobid), '[]'::jsonb)::text
FROM cron.job;
ROLLBACK;`;
}

/** Inventory every visible scheduler identity; never mutate unowned jobs. */
export function validateCronInventory(rows, policy) {
  const normalized = validateMaintenancePolicy(policy);
  requireThat(Array.isArray(rows) && rows.length <= 10_000, 'CRON_SNAPSHOT', 'Complete cron inventory is unavailable.');
  const ids = new Set();
  const allowed = new Set(normalized.cronJobs.map((item) => item.jobName));
  const inventory = rows.map((job) => {
    requireThat(Number.isSafeInteger(job?.jobId) && job.jobId > 0 && !ids.has(job.jobId) &&
      (job.jobName === null || (typeof job.jobName === 'string' && job.jobName.length <= 256)) &&
      typeof job.active === 'boolean' && typeof job.schedule === 'string' && job.schedule.length <= 160 &&
      HASH.test(job.commandSha256 ?? '') && HASH.test(job.identitySha256 ?? ''),
    'CRON_SNAPSHOT', 'Cron inventory contains an incomplete or duplicate identity.');
    ids.add(job.jobId);
    requireThat(allowed.has(job.jobName) || job.active === false, 'CRON_UNMANAGED_ACTIVE',
      'An active cron job is outside the release control allowlist. No unknown job will be disabled.');
    const { jobId, jobName, active, schedule, commandSha256, identitySha256 } = job;
    return { jobId, jobName, active, schedule, commandSha256, identitySha256 };
  }).sort((a, b) => a.jobId - b.jobId);
  const jobs = validateCronSnapshot(inventory.filter((job) => allowed.has(job.jobName)), normalized);
  return { jobs, cronInventory: inventory, cronInventorySha256: digest(inventory) };
}

export function validateCronSnapshot(jobs, policy) {
  const normalized = validateMaintenancePolicy(policy);
  requireThat(Array.isArray(jobs), 'CRON_SNAPSHOT', 'Cron snapshot is unavailable.');
  const allowed = new Map(normalized.cronJobs.map((item) => [item.jobName, item]));
  const seen = new Set();
  const ids = new Set();
  for (const job of jobs) {
    requireThat(Number.isSafeInteger(job?.jobId) && job.jobId > 0 && allowed.has(job.jobName) &&
      !seen.has(job.jobName) && !ids.has(job.jobId) && typeof job.active === 'boolean' &&
      typeof job.schedule === 'string' && job.schedule.length <= 160 &&
      HASH.test(job.commandSha256 ?? '') && HASH.test(job.identitySha256 ?? ''),
    'CRON_SNAPSHOT', 'Cron identity is absent, duplicated, or outside the allowlist.');
    const expectedDigest = allowed.get(job.jobName).commandSha256;
    requireThat(!expectedDigest || expectedDigest === job.commandSha256,
      'CRON_IDENTITY_CHANGED', 'Cron command differs from its configured identity.');
    seen.add(job.jobName);
    ids.add(job.jobId);
  }
  requireThat(normalized.cronJobs.every((item) => item.required === false || seen.has(item.jobName)),
    'CRON_MISSING', 'A required cron job is missing.');
  return jobs.map(({ jobId, jobName, active, schedule, commandSha256, identitySha256 }) =>
    ({ jobId, jobName, active, schedule, commandSha256, identitySha256 }));
}

export function cronTransitionSql(jobs, action) {
  requireThat(['hold', 'resume'].includes(action), 'MAINTENANCE_ACTION', 'Unknown cron transition.');
  validateCronSnapshot(jobs, { cronJobs: jobs.map((job) => job.jobName) });
  const expected = sqlJson(jobs);
  return `BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL row_security = off;
LOCK TABLE cron.job IN SHARE ROW EXCLUSIVE MODE;
DO $release_maintenance$
DECLARE expected jsonb := ${expected}; item jsonb; actual cron.job%ROWTYPE; desired boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('econovaria.release-pipeline.maintenance', 0));
  IF EXISTS (SELECT FROM cron.job WHERE active AND jobid NOT IN
    (SELECT (value->>'jobId')::bigint FROM jsonb_array_elements(expected))) THEN
    RAISE EXCEPTION 'An unmanaged active cron job blocks the release transition';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(expected) LOOP
    SELECT * INTO STRICT actual FROM cron.job WHERE jobid = (item->>'jobId')::bigint FOR UPDATE;
    IF actual.jobname <> item->>'jobName' OR
      encode(sha256(convert_to(jsonb_build_array(actual.jobid, actual.jobname,
        actual.schedule, actual.command, actual.database, actual.username, actual.nodename,
        actual.nodeport)::text, 'UTF8')), 'hex') <> item->>'identitySha256' THEN
      RAISE EXCEPTION 'Release cron identity changed';
    END IF;
    IF actual.active IS DISTINCT FROM ${action === 'hold' ? "(item->>'active')::boolean" : 'false'} THEN
      RAISE EXCEPTION 'Release cron prior state changed';
    END IF;
    desired := ${action === 'hold' ? 'false' : "(item->>'active')::boolean"};
    PERFORM cron.alter_job(actual.jobid, active := desired);
    IF NOT EXISTS (SELECT FROM cron.job WHERE jobid = actual.jobid AND active = desired) THEN
      RAISE EXCEPTION 'Release cron state did not converge';
    END IF;
  END LOOP;
END $release_maintenance$;
COMMIT;`;
}

export function workerDrainSql({ projectRef, jobs, policy }) {
  requireThat(REF.test(projectRef ?? ''), 'MAINTENANCE_TARGET', 'Invalid worker project binding.');
  const normalized = validateMaintenancePolicy(policy);
  validateCronSnapshot(jobs, normalized);
  const ids = jobs.map((job) => job.jobId).join(',') || 'NULL';
  const urlPrefix = `https://${projectRef}.supabase.co/functions/v1/`;
  const expressions = {
    manufacturing: "(SELECT count(*) FROM public.business_manufacturing_jobs WHERE status IN ('queued', 'in_progress') AND completion_lease_expires_at > now())",
    business: "(SELECT count(*) FROM public.business_operating_period_claims WHERE status = 'claimed' AND lease_expires_at > now())",
    standardFx: "(SELECT count(*) FROM private.fx_order_runtime_state WHERE status = 'claimed' AND lease_expires_at > now())",
    // A failed cleanup with a nonzero cursor is still a recovery concern. Never reset it to pass a gate.
    purger: "(SELECT count(*) FROM private.game_data_purge_requests WHERE status IN ('confirmed', 'r2_deleting', 'r2_deleted', 'db_deleting') OR (status NOT IN ('completed', 'cancelled') AND db_delete_cursor <> 0))",
  };
  const checks = normalized.leaseChecks.flatMap((key) => [`'${key}'`, expressions[key]]);
  return `BEGIN TRANSACTION READ ONLY;
SET LOCAL row_security = off;
SELECT jsonb_build_object(
  'activeCron', (SELECT count(*) FROM cron.job WHERE jobid IN (${ids}) AND active),
  'unmanagedActiveCron', (SELECT count(*) FROM cron.job WHERE ${jobs.length ? `jobid NOT IN (${ids}) AND ` : ''}active),
  'cronRuns', (SELECT count(*) FROM cron.job_run_details WHERE end_time IS NULL AND
    status IS DISTINCT FROM 'succeeded' AND status IS DISTINCT FROM 'failed'),
  'queuedHttp', (SELECT count(*) FROM net.http_request_queue WHERE url LIKE '${urlPrefix}%'),
  'leases', jsonb_build_object(${checks.join(', ')})
)::text;
ROLLBACK;`;
}

export function validateDrain(snapshot, policy) {
  const { leaseChecks } = validateMaintenancePolicy(policy);
  const counts = [snapshot?.activeCron, snapshot?.unmanagedActiveCron, snapshot?.cronRuns, snapshot?.queuedHttp,
    ...leaseChecks.map((name) => snapshot?.leases?.[name])];
  requireThat(counts.every((value) => Number.isSafeInteger(value) && value >= 0),
    'DRAIN_UNAVAILABLE', 'Worker drain evidence is missing or malformed.');
  return counts.every((value) => value === 0);
}

/** Envelope-free guard for use both before and after SQL inside the migration transaction. */
export function maintenanceGuardSql({ hold, policy }) {
  const normalized = validateMaintenancePolicy(policy);
  requireThat(hold?.status === 'held' && REF.test(hold.projectRef ?? '') &&
    hold.priorStateSha256 === digest(hold.jobs), 'MAINTENANCE_RECEIPT_INVALID', 'An intact verified worker hold is required for the migration guard.');
  const jobs = validateCronSnapshot(hold.jobs, normalized);
  const query = workerDrainSql({ projectRef: hold.projectRef, jobs, policy: normalized })
    .replace(/^BEGIN TRANSACTION READ ONLY;\nSET LOCAL row_security = off;\n/u, '')
    .replace(/\nROLLBACK;$/u, '').replace(/::text;\s*$/u, ' INTO observed;');
  const externalRequired = normalized.externalCallers.length > 0 || normalized.externalInventoryRequired === true;
  requireThat(!externalRequired || Number.isFinite(Date.parse(hold.callerEvidenceExpiresAt)),
    'EXTERNAL_CALLER_EVIDENCE_REQUIRED', 'The hold must include the external control evidence expiry.');
  const expires = externalRequired ? new Date(hold.callerEvidenceExpiresAt).toISOString() : null;
  return `DO $release_held_guard$
DECLARE item jsonb; observed jsonb; actual cron.job%ROWTYPE;
BEGIN
  PERFORM set_config('row_security', 'off', true);
  FOR item IN SELECT value FROM jsonb_array_elements(${sqlJson(jobs)}) LOOP
    SELECT * INTO STRICT actual FROM cron.job WHERE jobid = (item->>'jobId')::bigint;
    IF actual.active OR actual.jobname <> item->>'jobName' OR
      encode(sha256(convert_to(jsonb_build_array(actual.jobid, actual.jobname,
        actual.schedule, actual.command, actual.database, actual.username, actual.nodename,
        actual.nodeport)::text, 'UTF8')), 'hex') <> item->>'identitySha256' THEN
      RAISE EXCEPTION 'Release worker hold drifted';
    END IF;
  END LOOP;
  ${query}
  IF (observed->>'activeCron')::bigint <> 0 OR (observed->>'unmanagedActiveCron')::bigint <> 0 OR
    (observed->>'cronRuns')::bigint <> 0 OR
    (observed->>'queuedHttp')::bigint <> 0 OR
    EXISTS (SELECT FROM jsonb_each_text(observed->'leases') WHERE value::bigint <> 0) THEN
    RAISE EXCEPTION 'Release workers are no longer drained';
  END IF;
  ${expires ? `IF clock_timestamp() >= '${expires}'::timestamptz THEN RAISE EXCEPTION 'External caller hold evidence expired'; END IF;` : ''}
END $release_held_guard$;`;
}

export function validateCallerEvidence(evidence, { policy, environment, projectRef, releaseId, state, now = Date.now() }) {
  const { externalCallers } = validateMaintenancePolicy(policy);
  if (!externalCallers.length && policy.externalInventoryRequired !== true) return [];
  const maxAgeMs = policy.callerEvidenceMaxAgeMs ?? 900_000;
  requireThat(evidence?.status === 'verified' && evidence.inventoryComplete === true &&
    evidence.environment === environment && evidence.projectRef === projectRef && evidence.releaseId === releaseId &&
    Number.isFinite(Date.parse(evidence.observedAt)) && Date.parse(evidence.observedAt) <= now &&
    now - Date.parse(evidence.observedAt) <= maxAgeMs && Number.isFinite(Date.parse(evidence.expiresAt)) &&
    Date.parse(evidence.expiresAt) > now && Array.isArray(evidence.callers),
  'EXTERNAL_CALLER_EVIDENCE_REQUIRED', 'Current, release-bound external caller inventory and control evidence is required.');
  const callers = evidence.callers;
  requireThat(callers.length === externalCallers.length && new Set(callers.map((row) => row.id)).size === callers.length &&
    callers.every((row) => externalCallers.includes(row.id) && row.state === state &&
      (state !== 'paused' || row.inFlight === 0) && typeof row.controlReference === 'string' &&
      publicControlReference(row.controlReference)),
  'EXTERNAL_CALLER_EVIDENCE_REQUIRED', 'External callers must all have observed control states; an unknown caller is not evidence of absence.');
  return callers.map(({ id, state: observedState, inFlight, controlReference }) =>
    ({ id, state: observedState, ...(inFlight === undefined ? {} : { inFlight }), controlReference }));
}

export function createMaintenanceController({ environment, projectRef, policy, executeRead, executeWrite,
  evidenceDirectory, now = () => Date.now(), wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  const normalized = validateMaintenancePolicy(policy);
  requireThat(['staging', 'production'].includes(environment) && REF.test(projectRef ?? ''),
    'MAINTENANCE_TARGET', 'Maintenance environment must be explicitly bound.');
  requireThat(typeof executeRead === 'function' && typeof executeWrite === 'function' &&
    typeof evidenceDirectory === 'string' && evidenceDirectory.length > 0,
  'MAINTENANCE_ADAPTER_REQUIRED', 'Database and evidence adapters are required for maintenance.');
  const parse = (value) => typeof value === 'string' ? JSON.parse(value) : value;
  const persist = async (receipt, first = false) => {
    await mkdir(evidenceDirectory, { recursive: true, mode: 0o700 });
    const receiptPath = path.join(evidenceDirectory, `maintenance-${environment}-${receipt.releaseId}.json`);
    const output = `${JSON.stringify({ ...receipt, receiptPath }, null, 2)}\n`;
    if (first) await writeFile(receiptPath, output, { mode: 0o600, flag: 'wx' });
    else {
      await writeFile(`${receiptPath}.tmp`, output, { mode: 0o600 });
      await rename(`${receiptPath}.tmp`, receiptPath);
    }
    return { ...receipt, receiptPath };
  };
  const inventory = async () => validateCronInventory(parse(await executeRead(cronSnapshotSql(normalized))), normalized);
  const snapshot = async () => (await inventory()).jobs;

  async function preserveOriginal(receipt) {
    const originalReceiptSha256 = digest(receipt);
    const originalReceiptPath = path.join(evidenceDirectory, `maintenance-source-${originalReceiptSha256}.json`);
    try {
      await mkdir(evidenceDirectory, { recursive: true, mode: 0o700 });
      try { await writeFile(originalReceiptPath, `${JSON.stringify(receipt, null, 2)}\n`, { mode: 0o600, flag: 'wx' }); }
      catch (error) {
        if (error.code !== 'EEXIST') throw error;
        requireThat(digest(JSON.parse(await readFile(originalReceiptPath, 'utf8'))) === originalReceiptSha256,
          'MAINTENANCE_RECEIPT_INVALID', 'The saved authenticated source receipt changed.');
      }
      return { originalReceiptSha256, originalReceiptPath };
    } catch { throw new MaintenanceError('MAINTENANCE_RECEIPT_REQUIRED', 'The authenticated original hold could not be preserved. No new pause was attempted.'); }
  }

  async function hold({ releaseId, sourceCommit, callerEvidence } = {}) {
    requireThat(IDENTIFIER.test(releaseId ?? ''), 'MAINTENANCE_RELEASE', 'A bounded release ID is required.');
    requireThat(/^[a-f0-9]{40}$/u.test(sourceCommit ?? ''), 'MAINTENANCE_RELEASE', 'Exact source commit is required.');
    const callers = validateCallerEvidence(callerEvidence, { policy: normalized, environment, projectRef, releaseId, state: 'paused', now: now() });
    const observed = await inventory();
    const { jobs } = observed;
    let receipt = { schemaVersion: 1, kind: 'release-worker-maintenance', status: 'captured', environment,
      projectRef, releaseId, sourceCommit, capturedAt: new Date(now()).toISOString(), jobs,
      priorStateSha256: digest(jobs), cronInventory: observed.cronInventory,
      cronInventorySha256: observed.cronInventorySha256, externalCallers: callers,
      ...(callerEvidence?.expiresAt ? { callerEvidenceExpiresAt: callerEvidence.expiresAt } : {}), containsSecretValues: false };
    try { receipt = await persist(receipt, true); }
    catch { throw new MaintenanceError('MAINTENANCE_RECEIPT_REQUIRED', 'Prior worker state could not be recorded or a hold already exists. No pause was attempted.'); }
    return pauseAndDrain(receipt, callerEvidence);
  }

  async function pauseAndDrain(initial, callerEvidence) {
    let receipt = initial;
    const { jobs, releaseId } = receipt;
    try {
      await executeWrite(cronTransitionSql(jobs, 'hold'));
      receipt = await persist({ ...receipt, status: 'paused', pausedAt: new Date(now()).toISOString() });
      const deadline = now() + normalized.drainTimeoutMs;
      // An attempt bound also prevents a nonadvancing injected clock from polling forever.
      const attempts = Math.ceil(normalized.drainTimeoutMs / normalized.pollIntervalMs) + 1;
      for (let attempt = 0; attempt < attempts; attempt++) {
        validateCallerEvidence(callerEvidence, { policy: normalized, environment, projectRef, releaseId, state: 'paused', now: now() });
        const drain = parse(await executeRead(workerDrainSql({ projectRef, jobs, policy: normalized })));
        if (validateDrain(drain, normalized)) {
          const actual = await snapshot();
          requireThat(actual.length === jobs.length && actual.every((item) => !item.active &&
            jobs.some((prior) => prior.jobId === item.jobId && prior.identitySha256 === item.identitySha256)),
          'CRON_IDENTITY_CHANGED', 'Cron identity or paused state changed during drain.');
          return persist({ ...receipt, status: 'held', heldAt: new Date(now()).toISOString(), drain });
        }
        if (now() >= deadline || attempt === attempts - 1) break;
        await wait(Math.min(normalized.pollIntervalMs, Math.max(1, deadline - now())));
      }
      throw new MaintenanceError('WORKER_DRAIN_TIMEOUT', 'Workers did not become quiescent before the deadline.');
    } catch (error) {
      receipt = { ...receipt, status: 'hold_failed', failureCode: error.code ?? 'MAINTENANCE_OPERATION_FAILED',
        failedAt: new Date(now()).toISOString(), resumeRequired: true };
      try { receipt = await persist(receipt); } catch { receipt.failureReceiptPersisted = false; }
      throw new MaintenanceError(error.code ?? 'MAINTENANCE_OPERATION_FAILED',
        'Maintenance did not verify. Use the saved prior-state receipt for recovery; workers are not resumed automatically.', receipt);
    }
  }

  async function resume({ hold: receipt, verification, callerEvidence } = {}) {
    requireThat(receipt?.kind === 'release-worker-maintenance' && ['held', 'hold_failed', 'paused'].includes(receipt.status) &&
      receipt.environment === environment && receipt.projectRef === projectRef && IDENTIFIER.test(receipt.releaseId ?? '') &&
      receipt.priorStateSha256 === digest(receipt.jobs), 'MAINTENANCE_RECEIPT_INVALID', 'The original worker hold receipt is required.');
    const jobs = validateCronSnapshot(receipt.jobs, normalized);
    requireThat(verification?.status === 'verified' && verification.environment === environment &&
      verification.projectRef === projectRef && verification.releaseId === receipt.releaseId &&
      verification.schemaCompatible === true && /^[a-f0-9]{40}$/u.test(verification.sourceCommit ?? ''),
    'RESUME_VERIFICATION_REQUIRED', 'Verify the served runtime and its current-schema compatibility before resuming workers.');
    validateCallerEvidence(callerEvidence, { policy: normalized, environment, projectRef,
      releaseId: receipt.releaseId, state: 'resumed', now: now() });
    if (normalized.externalCallers.length || normalized.externalInventoryRequired === true) {
      requireThat(Number.isFinite(Date.parse(verification.verifiedAt)) &&
        Date.parse(callerEvidence.observedAt) >= Date.parse(verification.verifiedAt) &&
        Date.parse(verification.verifiedAt) >= Date.parse(receipt.heldAt ?? receipt.capturedAt),
      'RESUME_OBSERVATION_REQUIRED', 'External resume must be observed after this release runtime verification, not taken from its initial paused snapshot.');
    }
    // The saved receipt, rather than current disabled flags, is the authority for prior state.
    const expectedPath = path.resolve(evidenceDirectory, `maintenance-${environment}-${receipt.releaseId}.json`);
    requireThat(typeof receipt.receiptPath === 'string' && path.resolve(receipt.receiptPath) === expectedPath,
      'MAINTENANCE_RECEIPT_INVALID', 'Worker receipt path is outside the configured evidence directory.');
    const saved = JSON.parse(await readFile(expectedPath, 'utf8'));
    requireThat(saved.priorStateSha256 === receipt.priorStateSha256 && saved.releaseId === receipt.releaseId &&
      saved.projectRef === projectRef && saved.status !== 'resumed',
    'MAINTENANCE_RECEIPT_INVALID', 'Saved hold receipt does not match or was already resumed.');
    await executeWrite(cronTransitionSql(jobs, 'resume'));
    const actual = await snapshot();
    requireThat(actual.length === jobs.length && jobs.every((prior) => actual.some((item) =>
      item.jobId === prior.jobId && item.identitySha256 === prior.identitySha256 && item.active === prior.active)),
    'RESUME_VERIFICATION_FAILED', 'Worker prior states were not restored exactly.');
    return persist({ ...receipt, status: 'resumed', resumedAt: new Date(now()).toISOString(),
      resumedSourceCommit: verification.sourceCommit, resumeRequired: false });
  }

  async function restore(receipt, { releaseId = receipt?.releaseId, sourceCommit = receipt?.sourceCommit, callerEvidence } = {}) {
    requireThat(receipt?.kind === 'release-worker-maintenance' && ['held', 'hold_failed', 'paused'].includes(receipt.status) &&
      receipt.environment === environment && receipt.projectRef === projectRef && IDENTIFIER.test(releaseId ?? '') &&
      /^[a-f0-9]{40}$/u.test(sourceCommit ?? '') && receipt.releaseId === releaseId && receipt.sourceCommit === sourceCommit &&
      receipt.priorStateSha256 === digest(receipt.jobs), 'MAINTENANCE_RECEIPT_INVALID', 'An authenticated original hold receipt is required for recovery.');
    const jobs = validateCronSnapshot(receipt.jobs, normalized);
    const callers = validateCallerEvidence(callerEvidence, { policy: normalized, environment, projectRef, releaseId, state: 'paused', now: now() });
    const observed = await inventory();
    const actual = observed.jobs;
    requireThat(actual.length === jobs.length && actual.every((item) => jobs.some((prior) =>
      prior.jobId === item.jobId && prior.jobName === item.jobName && prior.identitySha256 === item.identitySha256 &&
      prior.schedule === item.schedule && prior.commandSha256 === item.commandSha256)),
    'WORKER_HOLD_NOT_CURRENT', 'The authenticated hold no longer matches live worker identities.');
    const allPaused = actual.every((item) => item.active === false);
    const exactPrior = jobs.every((prior) => actual.some((item) => item.jobId === prior.jobId && item.active === prior.active));
    requireThat(allPaused || exactPrior, 'WORKER_HOLD_NOT_CURRENT',
      'Worker states are neither all paused nor the exact authenticated prior states. Mixed recovery requires investigation.');
    const original = await preserveOriginal(receipt);
    const reconciliation = { mode: allPaused ? 'restored_paused_hold' : 'reheld_after_uncertain_resume',
      observedAt: new Date(now()).toISOString(), observedCronInventorySha256: observed.cronInventorySha256, ...original };
    if (!allPaused) {
      // A resume can COMMIT before its verification or receipt write fails. The
      // exact original flags prove which known jobs may be paused again; a
      // freshly captured disabled snapshot must never replace those flags.
      let fresh = { schemaVersion: 1, kind: 'release-worker-maintenance', status: 'captured', environment,
        projectRef, releaseId, sourceCommit, capturedAt: new Date(now()).toISOString(), jobs,
        priorStateSha256: receipt.priorStateSha256, cronInventory: observed.cronInventory,
        cronInventorySha256: observed.cronInventorySha256, externalCallers: callers, reconciliation,
        ...(callerEvidence?.expiresAt ? { callerEvidenceExpiresAt: callerEvidence.expiresAt } : {}), containsSecretValues: false };
      try { fresh = await persist(fresh, true); }
      catch { throw new MaintenanceError('MAINTENANCE_RECEIPT_REQUIRED', 'A fresh recovery hold could not be recorded without overwriting an existing receipt. No pause was attempted.'); }
      return pauseAndDrain(fresh, callerEvidence);
    }
    const drain = parse(await executeRead(workerDrainSql({ projectRef, jobs, policy: normalized })));
    requireThat(validateDrain(drain, normalized), 'WORKER_HOLD_NOT_CURRENT', 'The saved worker hold is no longer drained.');
    const restored = { ...receipt, status: 'held', heldAt: new Date(now()).toISOString(), drain,
      rehydratedAt: new Date(now()).toISOString(), externalCallers: callers, reconciliation,
      cronInventory: observed.cronInventory, cronInventorySha256: observed.cronInventorySha256,
      ...(callerEvidence?.expiresAt ? { callerEvidenceExpiresAt: callerEvidence.expiresAt } : {}) };
    // Persist authenticated original active flags; the live read above is only a
    // hold check and can never replace originally active flags with false.
    delete restored.receiptPath;
    try { return await persist(restored, true); }
    catch { throw new MaintenanceError('MAINTENANCE_RECEIPT_REQUIRED', 'Recovery receipt could not be persisted without overwriting an existing hold.'); }
  }

  return { hold, resume, restore, snapshot };
}
