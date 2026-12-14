import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { digest } from './common.mjs';
import { createMaintenanceController, cronSnapshotSql, cronTransitionSql, validateCallerEvidence,
  validateCronInventory, validateCronSnapshot, validateDrain, workerDrainSql, maintenanceGuardSql } from './maintenance.mjs';

const projectRef = 'hyagywlfurjjscsfxhkr';
const sourceCommit = 'a'.repeat(40);
const releaseId = 'release-test-123';
const job = { jobId: 7, jobName: 'econovaria-worker-v1', active: true, schedule: '* * * * *',
  commandSha256: 'b'.repeat(64), identitySha256: 'c'.repeat(64) };
const disabled = { ...job, jobId: 8, jobName: 'econovaria-disabled-v1', active: false, identitySha256: 'd'.repeat(64) };
const policy = { cronJobs: [job.jobName, disabled.jobName], leaseChecks: ['business', 'purger'],
  drainTimeoutMs: 5, pollIntervalMs: 1 };
const quiet = { activeCron: 0, unmanagedActiveCron: 0, cronRuns: 0, queuedHttp: 0, leases: { business: 0, purger: 0 } };
const verification = { status: 'verified', environment: 'staging', projectRef, releaseId, sourceCommit, schemaCompatible: true };

async function fixture(t, overrides = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'release-maintenance-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let current = (overrides.initialJobs ?? [job, disabled]).map((row) => ({ ...row }));
  const writes = [];
  const controller = createMaintenanceController({ environment: 'staging', projectRef, policy,
    evidenceDirectory: directory,
    executeRead: async (sql) => sql.includes('activeCron') ? quiet : current,
    executeWrite: async (sql) => {
      // The receipt is durably present before the first database mutation.
      const receipt = JSON.parse(await readFile(path.join(directory, `maintenance-staging-${releaseId}.json`), 'utf8'));
      assert.equal(receipt.priorStateSha256.length, 64);
      writes.push(sql);
      current = current.map((row) => {
        const prior = [job, disabled].find((item) => item.jobId === row.jobId);
        return prior ? { ...row, active: sql.includes('desired := false') ? false : prior.active } : row;
      });
    }, wait: async () => {}, ...overrides });
  return { controller, directory, writes };
}

test('hold persists original states, drains, and resume restores active and inactive jobs exactly', async (t) => {
  const { controller, writes } = await fixture(t);
  const held = await controller.hold({ releaseId, sourceCommit });
  assert.equal(held.status, 'held');
  assert.equal(held.priorStateSha256, digest(held.jobs));
  assert.deepEqual(held.jobs.map((row) => row.active), [true, false]);
  const guard = maintenanceGuardSql({ hold: held, policy });
  assert.match(guard, /Release worker hold drifted/u);
  assert.match(guard, /db_delete_cursor <> 0/u);
  assert.doesNotMatch(guard, /BEGIN TRANSACTION|COMMIT;|ROLLBACK;/u);
  const resumed = await controller.resume({ hold: held, verification });
  assert.equal(resumed.status, 'resumed');
  assert.equal(resumed.resumeRequired, false);
  assert.match(writes[1], /desired := \(item->>'active'\)::boolean/u);
  assert.equal(JSON.parse(await readFile(held.receiptPath, 'utf8')).status, 'resumed');
});

test('a timed out drain records recovery state and never automatically resumes workers', async (t) => {
  let reads = 0;
  const { controller, writes } = await fixture(t, {
    executeRead: async (sql) => { reads++; return sql.includes('activeCron') ? { ...quiet, cronRuns: 1 } : [job, disabled]; },
  });
  await assert.rejects(controller.hold({ releaseId, sourceCommit }), (error) => {
    assert.equal(error.code, 'WORKER_DRAIN_TIMEOUT');
    assert.equal(error.receipt.status, 'hold_failed');
    assert.equal(error.receipt.resumeRequired, true);
    assert.deepEqual(error.receipt.jobs, [job, disabled]);
    return true;
  });
  assert.equal(writes.length, 1);
  assert.ok(reads <= 7);
});

test('unknown external callers are a concrete prerequisite before pausing known jobs', async (t) => {
  const { controller, writes } = await fixture(t, { policy: { ...policy, externalCallers: ['business-operations-worker'], externalInventoryRequired: true } });
  await assert.rejects(controller.hold({ releaseId, sourceCommit }), { code: 'EXTERNAL_CALLER_EVIDENCE_REQUIRED' });
  assert.equal(writes.length, 0);
});

test('complete cron inventory blocks unknown active jobs before any pause and preserves inactive unowned jobs', async (t) => {
  const unknown = { ...job, jobId: 9, jobName: 'outside-release-control', identitySha256: 'f'.repeat(64) };
  const blocked = await fixture(t, { initialJobs: [job, disabled, unknown] });
  await assert.rejects(blocked.controller.hold({ releaseId, sourceCommit }), { code: 'CRON_UNMANAGED_ACTIVE' });
  assert.equal(blocked.writes.length, 0);
  await assert.rejects(readFile(path.join(blocked.directory, `maintenance-staging-${releaseId}.json`)), { code: 'ENOENT' });
  const inactive = { ...unknown, active: false };
  const observed = validateCronInventory([job, disabled, inactive], policy);
  assert.equal(observed.cronInventory.length, 3);
  assert.equal(observed.jobs.length, 2);
  const permitted = await fixture(t, { initialJobs: [job, disabled, inactive] });
  const hold = await permitted.controller.hold({ releaseId, sourceCommit });
  assert.deepEqual(hold.cronInventory[2], inactive);
  assert.equal(hold.cronInventorySha256, digest(hold.cronInventory));
  await permitted.controller.resume({ hold, verification });
  assert.ok(permitted.writes.every((sql) => !sql.includes(unknown.jobName)));
  assert.throws(() => validateCronInventory([job, disabled, { ...unknown, jobName: null }], policy),
    { code: 'CRON_UNMANAGED_ACTIVE' });
});

test('caller evidence must be complete, fresh, target bound and quiescent', () => {
  const now = Date.parse('2026-12-14T00:00:00Z');
  const options = { policy: { ...policy, externalCallers: ['business-operations-worker'] },
    environment: 'staging', projectRef, releaseId, state: 'paused', now };
  const evidence = { status: 'verified', inventoryComplete: true, environment: 'staging', projectRef, releaseId,
    observedAt: '2026-12-13T23:59:00Z', expiresAt: '2026-12-14T00:10:00Z',
    callers: [{ id: 'business-operations-worker', state: 'paused', inFlight: 0, controlReference: 'https://github.com/org/repo/actions/runs/12' }] };
  assert.equal(validateCallerEvidence(evidence, options).length, 1);
  for (const changed of [
    { inventoryComplete: false }, { projectRef: 'cgiukdjwicykrmtkhudh' }, { releaseId: 'other' },
    { observedAt: '2026-12-12T00:00:00Z' }, { expiresAt: '2026-12-14T00:00:00Z' },
    { callers: [{ ...evidence.callers[0], inFlight: 1 }] }, { callers: [] },
  ]) assert.throws(() => validateCallerEvidence({ ...evidence, ...changed }, options), { code: 'EXTERNAL_CALLER_EVIDENCE_REQUIRED' });
});

test('resume refuses health-only evidence and altered prior states', async (t) => {
  const { controller, writes } = await fixture(t);
  const hold = await controller.hold({ releaseId, sourceCommit });
  await assert.rejects(controller.resume({ hold, verification: { ...verification, schemaCompatible: false } }), { code: 'RESUME_VERIFICATION_REQUIRED' });
  await assert.rejects(controller.resume({ hold: { ...hold, jobs: [{ ...job, active: false }, disabled] }, verification }), { code: 'MAINTENANCE_RECEIPT_INVALID' });
  await assert.rejects(controller.resume({ hold: { ...hold, receiptPath: '/tmp/unrelated-receipt.json' }, verification }), { code: 'MAINTENANCE_RECEIPT_INVALID' });
  assert.equal(writes.length, 1);
});

test('a retry cannot overwrite the receipt containing originally active workers', async (t) => {
  const { controller, writes } = await fixture(t);
  await controller.hold({ releaseId, sourceCommit });
  await assert.rejects(controller.hold({ releaseId, sourceCommit }), { code: 'MAINTENANCE_RECEIPT_REQUIRED' });
  assert.equal(writes.length, 1);
});

test('authenticated prior hold rehydrates locally without recapturing disabled flags or writing to the database', async (t) => {
  const original = await fixture(t);
  const held = await original.controller.hold({ releaseId, sourceCommit });
  const recovery = await fixture(t, { executeRead: async (sql) => sql.includes('activeCron') ? quiet :
    [job, disabled].map((row) => ({ ...row, active: false })) });
  const restored = await recovery.controller.restore(held);
  assert.equal(restored.status, 'held');
  assert.notEqual(restored.receiptPath, held.receiptPath);
  assert.deepEqual(restored.jobs.map((row) => row.active), [true, false]);
  assert.equal(restored.priorStateSha256, held.priorStateSha256);
  assert.equal(restored.reconciliation.mode, 'restored_paused_hold');
  assert.deepEqual(JSON.parse(await readFile(restored.reconciliation.originalReceiptPath, 'utf8')), held);
  assert.equal(recovery.writes.length, 0);
});

test('recovery reholds exact original states after resume committed but its verification failed', async (t) => {
  let live = [job, disabled].map((row) => ({ ...row }));
  let committedResume = false;
  const original = await fixture(t, {
    executeRead: async (sql) => {
      if (committedResume) throw new Error('simulated post-COMMIT connection failure');
      return sql.includes('activeCron') ? quiet : live;
    },
    executeWrite: async (sql) => {
      if (sql.includes('desired := false')) live = live.map((row) => ({ ...row, active: false }));
      else { live = [job, disabled].map((row) => ({ ...row })); committedResume = true; }
    },
  });
  const held = await original.controller.hold({ releaseId, sourceCommit });
  await assert.rejects(original.controller.resume({ hold: held, verification }), /post-COMMIT/u);
  assert.deepEqual(live.map((row) => row.active), [true, false]);
  assert.equal(JSON.parse(await readFile(held.receiptPath, 'utf8')).status, 'held');
  const recovery = await fixture(t);
  const restored = await recovery.controller.restore(held);
  assert.equal(restored.status, 'held');
  assert.equal(restored.reconciliation.mode, 'reheld_after_uncertain_resume');
  assert.equal(restored.reconciliation.originalReceiptSha256, digest(held));
  assert.deepEqual(JSON.parse(await readFile(restored.reconciliation.originalReceiptPath, 'utf8')), held);
  assert.equal(restored.sourceCommit, sourceCommit);
  assert.equal(restored.releaseId, releaseId);
  assert.deepEqual(restored.jobs.map((row) => row.active), [true, false]);
  assert.equal(recovery.writes.length, 1);
  assert.equal(JSON.parse(await readFile(held.receiptPath, 'utf8')).status, 'held');
  await recovery.controller.resume({ hold: restored, verification });
  assert.equal(recovery.writes.length, 2);
});

test('recovery rejects mixed flags, changed identities, and missing fresh external pause observations', async (t) => {
  const original = await fixture(t);
  const held = await original.controller.hold({ releaseId, sourceCommit });
  for (const initialJobs of [[{ ...job, active: false }, { ...disabled, active: true }],
    [job, { ...disabled, active: true }], [{ ...job, identitySha256: 'f'.repeat(64) }, disabled]]) {
    const recovery = await fixture(t, { initialJobs });
    await assert.rejects(recovery.controller.restore(held), { code: 'WORKER_HOLD_NOT_CURRENT' });
    assert.equal(recovery.writes.length, 0);
  }
  const recovery = await fixture(t, { policy: { ...policy, externalCallers: ['web-player-writes'], externalInventoryRequired: true } });
  await assert.rejects(recovery.controller.restore(held), { code: 'EXTERNAL_CALLER_EVIDENCE_REQUIRED' });
  assert.equal(recovery.writes.length, 0);
});

test('worker snapshots reject missing, duplicated, or unallowlisted identities', () => {
  assert.throws(() => validateCronSnapshot([job], policy), { code: 'CRON_MISSING' });
  assert.throws(() => validateCronSnapshot([job, job, disabled], policy), { code: 'CRON_SNAPSHOT' });
  assert.throws(() => validateCronSnapshot([{ ...job, jobName: 'other' }, disabled], policy), { code: 'CRON_SNAPSHOT' });
  assert.throws(() => validateCronSnapshot([job], { cronJobs: [{ jobName: job.jobName, commandSha256: 'f'.repeat(64) }] }), { code: 'CRON_IDENTITY_CHANGED' });
});

test('generated SQL protects identities, keeps commands private, and checks real blockers', () => {
  const capture = cronSnapshotSql(policy);
  assert.match(capture, /sha256\(convert_to\(command/u);
  assert.match(capture, /SET LOCAL row_security = off/u);
  assert.match(capture, /FROM cron\.job;/u);
  assert.doesNotMatch(capture, /'command',\s*command/u);
  const hold = cronTransitionSql([job, disabled], 'hold');
  assert.match(hold, /FOR UPDATE/u);
  assert.match(hold, /pg_advisory_xact_lock/u);
  assert.match(hold, /LOCK TABLE cron\.job IN SHARE ROW EXCLUSIVE MODE/u);
  assert.match(hold, /An unmanaged active cron job blocks/u);
  assert.match(hold, /identitySha256/u);
  assert.match(hold, /BEGIN;[\s\S]*COMMIT;/u);
  const drain = workerDrainSql({ projectRef, jobs: [job, disabled], policy });
  assert.match(drain, /end_time IS NULL/u);
  assert.match(drain, /unmanagedActiveCron/u);
  assert.doesNotMatch(drain, /cron\.job_run_details WHERE jobid IN/u);
  assert.match(drain, /lease_expires_at > now\(\)/u);
  assert.match(drain, /db_delete_cursor <> 0/u);
  assert.doesNotMatch(drain, /UPDATE|DELETE FROM|reset/iu);
  assert.throws(() => cronSnapshotSql({ cronJobs: ["x');select pg_sleep(10);--"] }), { code: 'MAINTENANCE_POLICY' });
});

test('missing drain capability and expired lease evidence cannot become a successful hold', () => {
  assert.equal(validateDrain(quiet, policy), true);
  assert.equal(validateDrain({ ...quiet, leases: { business: 1, purger: 0 } }, policy), false);
  assert.equal(validateDrain({ ...quiet, unmanagedActiveCron: 1 }, policy), false);
  assert.throws(() => validateDrain({ ...quiet, leases: {} }, policy), { code: 'DRAIN_UNAVAILABLE' });
});
