import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import { digest } from './common.mjs';
import { validateConfiguration } from './configuration.mjs';
import { createMaintenanceController, validateCronInventory } from './maintenance.mjs';
import { inspectStagingScheduler, registerStagingScheduler, stagingCronCatalog } from './staging-scheduler.mjs';

const target = configuration.environments.staging;
const policy = target.maintenance;
const purge = 'econovaria-game-data-purge-scheduler-v1';
const manifest = { id: 'staging-test', source: { commit: 'a'.repeat(40) }, risk: { requiresMaintenance: true } };
const replay = policy.cronJobs.filter(row => row.jobName !== purge).map(({ jobName: name, schedule, commandSha256 }) =>
  ({ name, schedule, commandSha256, active: true, database: 'postgres', username: 'postgres' }));
const reference = { source: { schemaVersion: 1, kind: 'disposable-database-reference', workflow: 'release-pipeline-ci.yml',
  sourceCommit: manifest.source.commit, runId: '100' }, catalog: { schemaVersion: 'econovaria.phase15.catalog-supplement.v2', cron: replay } };
const observed = stagingCronCatalog(replay, target).map(({ name: jobName, schedule, commandSha256 }, i) =>
  ({ jobName, schedule, commandSha256, active: false, jobId: i + 1, identitySha256: digest(i), ownerMatches: true }));
const prior = observed.filter(row => row.jobName !== purge);
const quiet = { activeCron: 0, unmanagedActiveCron: 0, cronRuns: 0, queuedHttp: 0,
  leases: Object.fromEntries(policy.leaseChecks.map(id => [id, 0])) };
const now = Date.now();
const time = offset => new Date(now + offset).toISOString();
const stored = { sha256: digest('object'), readbackSha256: digest('object'), retentionUntil: time(31 * 86400000) };
const evidence = (state = 'paused') => ({ environment: 'staging', projectRef: target.supabase.projectRef,
  releaseId: manifest.id, status: 'verified', inventoryComplete: true, observedAt: time(0), expiresAt: time(300000),
  callers: policy.externalCallers.map(id => ({ id, state, inFlight: 0, controlReference: 'https://example.invalid/pause' })) });
const inspect = (rows, options) => inspectStagingScheduler({ target, manifest, reference, referenceRunId: '100',
  firstDeployment: true, read: async () => JSON.stringify(rows), ...options });

test('only an exact staging bootstrap may begin with six disabled jobs and the qualified source', async () => {
  assert.equal((await inspect(prior)).needsRegistration, true);
  assert.equal((await inspect(observed, { firstDeployment: false })).needsRegistration, false);
  await assert.rejects(inspect(prior, { firstDeployment: false }), { code: 'CRON_MISSING' });
  for (const field of ['source', 'catalog']) {
    const invalid = structuredClone(reference);
    invalid[field].schemaVersion = 'wrong';
    await assert.rejects(inspect(prior, { reference: invalid }), { code: 'STAGING_SCHEDULER_SOURCE' });
  }
  await assert.rejects(inspect(prior, { referenceRunId: '2' }), { code: 'STAGING_SCHEDULER_SOURCE' });
  await assert.rejects(inspect(prior, { target: configuration.environments.production }), { code: 'STAGING_SCHEDULER_TARGET' });
  for (const edit of [
    rows => { rows[0].active = true; }, rows => { rows[0].ownerMatches = false; },
    rows => { rows[0].commandSha256 = digest('changed'); }, rows => { rows[0].schedule = '1 * * * *'; },
    rows => rows.splice(1, 1), rows => rows.push({ ...rows[0], jobId: 100, jobName: 'unknown' }),
    rows => { rows[0].jobName = purge; }, rows => { rows[0].jobId = rows[1].jobId; },
  ]) {
    const rows = structuredClone(prior); edit(rows);
    await assert.rejects(inspect(rows));
  }
  for (const edit of [
    c => { delete c.environments.staging.maintenance.cronProfile; },
    c => { c.environments.production.maintenance.cronProfile = policy.cronProfile; },
    c => { c.environments.staging.maintenance.cronJobs.pop(); },
  ]) {
    const c = structuredClone(configuration); edit(c);
    assert.throws(() => validateConfiguration(c), { code: 'CONFIG_CRON_PROFILE' });
  }
});

async function run(options = {}) {
  const events = [];
  let registered = false;
  const plan = await inspect(prior);
  const register = () => registerStagingScheduler({ target, plan, manifest, callerEvidence: evidence(), now: () => now,
    read: async sql => JSON.stringify(sql.includes('activeCron') ? quiet : registered ? observed : prior),
    checkpoint: async receipt => { events.push('checkpoint'); assert.deepEqual(receipt.jobs, plan.jobs); return stored; },
    onAttempt: async attempt => { events.push(attempt.status); assert.deepEqual(attempt.stored, stored); },
    write: async sql => {
      events.push('write');
      assert.match(sql, /cron\.schedule_in_database\(.+NULL::text, false\)/u);
      assert.doesNotMatch(sql, /cron\.alter_job|cron\.unschedule|configure_game_data_purge_scheduler|vault\.|\bUPDATE\b/iu);
      registered = true;
    }, ...options });
  return { register, events };
}

test('registration preserves the locked pre-image before a single disabled insert and verifies readback', async () => {
  const { register, events } = await run();
  const result = await register();
  assert.deepEqual(events, ['checkpoint', 'commit-uncertain', 'write']);
  assert.equal(result.status, 'verified');
  assert.equal(result.afterStateSha256, digest(validateCronInventory(observed, policy).jobs));
  await assert.rejects(register(), { code: 'STAGING_CRON_DRIFT' });
  assert.equal(events.filter(x => x === 'write').length, 1);
});

test('registration refuses missing caller, busy leases, modified pre-image, failed persistence and stale proof', async () => {
  const busy = { ...quiet, queuedHttp: 1 };
  for (const options of [
    { callerEvidence: { ...evidence(), callers: evidence().callers.slice(1) } },
    { callerEvidence: { ...evidence(), expiresAt: time(-1) } },
    { read: async sql => JSON.stringify(sql.includes('activeCron') ? busy : prior) },
    { read: async () => JSON.stringify(prior.map(x => ({ ...x, identitySha256: digest('different') }))) },
    { checkpoint: async () => ({ ...stored, readbackSha256: digest('wrong') }) },
    { onAttempt: async () => { throw new Error('no durable receipt'); } },
    { target: configuration.environments.production },
  ]) {
    const { register, events } = await run(options);
    await assert.rejects(register());
    assert(!events.includes('write'));
  }
});

test('readback rejects partial or inconsistent registration', async () => {
  for (const after of [prior, observed.map(r => ({ ...r, identitySha256: digest(r.jobName) }))]) {
    let applied = false;
    const { register } = await run({ write: async () => { applied = true; },
      read: async sql => JSON.stringify(sql.includes('activeCron') ? quiet : applied ? after : prior) });
    await assert.rejects(register());
    assert(applied);
  }
});

test('hold and resume continuously verify disabled staging jobs without a cron write', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'stage-hold-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const setup = { environment: 'staging', projectRef: target.supabase.projectRef };
  const controller = createMaintenanceController({ ...setup, policy, now: () => now, evidenceDirectory: directory,
    executeRead: async sql => sql.includes('activeCron') ? quiet : observed,
    executeWrite: async () => assert.fail('Disabled scheduler cannot use cron writes'), checkpoint: async () => stored });
  const hold = await controller.hold({ releaseId: manifest.id, sourceCommit: manifest.source.commit, callerEvidence: evidence() });
  const resumed = await controller.resume({ hold, callerEvidence: evidence('resumed'),
    verification: { ...setup, releaseId: manifest.id, status: 'verified', schemaCompatible: true,
      verifiedAt: time(0), sourceCommit: manifest.source.commit } });
  assert.equal(resumed.status, 'resumed');
  assert.equal(resumed.jobs.length, 7);
  assert(resumed.jobs.every(x => x.active === false));
});

test('continuation distinguishes an uncertain response from the loss of a previously verified registration', async () => {
  const { register } = await run();
  const previousRegistration = await register();
  const uncertain = { previousRegistration: { ...previousRegistration, status: 'commit-uncertain' } };
  assert.equal((await inspect(prior, uncertain)).needsRegistration, true);
  assert.equal((await inspect(observed, uncertain)).needsRegistration, false);
  assert.equal((await inspect(observed, { previousRegistration })).needsRegistration, false);
  await assert.rejects(inspect(prior, { previousRegistration }), { code: 'STAGING_CRON_CONTINUATION' });
  const changed = observed.map(row => row.jobName === purge ? { ...row, jobId: 123 } : row);
  await assert.rejects(inspect(changed, { previousRegistration }), { code: 'STAGING_CRON_CONTINUATION' });
  await assert.rejects(inspect(prior.map(row => ({ ...row, identitySha256: digest(row) })), uncertain),
    { code: 'STAGING_CRON_CONTINUATION' });
});
