import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { digest } from './common.mjs';
import { executeRelease } from './orchestrator.mjs';
import { validateReceipt } from './receipts.mjs';
import configuration from '../../config/release/environments.json' with { type: 'json' };

function candidate() {
  const content = { schemaVersion: 1, kind: 'econovaria-release-candidate', repository: configuration.repository,
    source: { commit: 'a'.repeat(40), tree: 'b'.repeat(40) }, configuration: { sha256: digest(configuration) },
    migrations: [{ version: '20261215090000', name: 'fixture', path: 'backend/supabase/migrations/20261215090000_fixture.sql', sha256: 'c'.repeat(64) }],
    artifacts: { edge: { sha256: 'd'.repeat(64), functions: [{ name: 'worker' }] }, web: { sha256: 'e'.repeat(64), files: [] } }, risk: { class: 'C' } };
  const candidateSha256 = digest(content);
  return { ...content, candidateSha256, id: `release-${content.source.commit.slice(0, 12)}-${candidateSha256.slice(0, 16)}`, createdAt: new Date().toISOString() };
}
async function fixture(t, riskClass = 'A') {
  const output = await mkdtemp(path.join(os.tmpdir(), 'release-state-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  const manifest = candidate(); const calls = [];
  const identity = { status: 'verified', environment: 'staging', projectRef: configuration.environments.staging.supabase.projectRef,
    sourceCommit: manifest.source.commit, releaseId: manifest.id };
  const method = (name, extra = {}) => async () => { calls.push(name); return { ...identity, ...extra }; };
  const hold = { ...identity, kind: 'release-worker-maintenance', status: 'held', jobs: [] };
  const plan = { target: { environment: 'staging', projectRef: identity.projectRef },
    pending: riskClass === 'A' ? [] : [{ version: '20261215090000' }], riskClass, requiresMaintenance: riskClass === 'C',
    planSha256: 'f'.repeat(64), beforeLedgerSha256: '1'.repeat(64), afterLedgerSha256: '2'.repeat(64) };
  const adapters = { preflight: method('preflight'), preflightOriginAdmission: method('origin-preflight'),
    admitWebOrigin: method('origins'), verifyWeb: method('previous'), readLedger: method('ledger'),
    captureRecovery: method('backup'), holdWorkers: method('hold', hold), applyMigrations: method('apply'),
    readSchema: method('capture-schema', { schema: {}, catalog: {} }), deployEdge: method('edge'), verifyEdge: method('verify-edge'), verifyWorkerHold: method('verify-hold'),
    deployWeb: method('web', { deploymentId: 'dpl_fixture', deploymentUrl: 'https://fixture.vercel.app' }),
    verifyRuntime: method('runtime'), publishWeb: method('publish'), resumeWorkers: method('resume', { status: 'resumed' }) };
  const services = { planMigrations: () => plan, renderMigrationTransaction: () => 'BEGIN READ WRITE; COMMIT;',
    verifyAppliedPlan: () => ({ ledgerSha256: plan.afterLedgerSha256 }), maintenanceGuardSql: () => 'SELECT 1;',
    verifySchemaReference: () => { calls.push('schema'); return identity; } };
  const acceptance = { preflight: method('browser-preflight'), verify: method('acceptance', { player: 'passed', staff: 'passed' }) };
  const args = { root: '.', output, configuration, environment: 'staging', manifest, previousManifest: manifest,
    qualification: { artifact: { sourceCommit: manifest.source.commit, id: 9 }, run: { id: 7, run_attempt: 1, conclusion: 'success' } },
    referenceRunId: '7', reference: {}, adapters, services, acceptance, refreshControls: async () => ({}), runId: '123', runAttempt: 1 };
  return { args, calls, hold, identity, receipt: async () => JSON.parse(await readFile(path.join(output, 'receipt.json'), 'utf8')) };
}

test('publication follows schema, deployed identity, and both authenticated journeys', async t => {
  const f = await fixture(t); const result = await executeRelease(f.args);
  assert.deepEqual(f.calls, ['browser-preflight', 'preflight', 'origin-preflight', 'previous', 'ledger', 'ledger', 'capture-schema', 'schema', 'verify-edge', 'web', 'origins', 'runtime', 'acceptance', 'publish']);
  assert.equal(result.status, 'completed'); assert.equal(result.published, true);
  assert.equal(result.databaseWriteAttempted, false); assert.equal(result.steps.maintenance.status, 'not_required');
  assert.doesNotThrow(() => validateReceipt(result, { manifest: f.args.manifest, configuration, environment: 'staging', runId: '123', runAttempt: 1 }));
  assert.throws(() => validateReceipt(result, { manifest: f.args.manifest, configuration, environment: 'staging', runId: '123', runAttempt: 2 }), /attempt/);
});

test('production cannot replace missing staging acceptance with green source CI', async t => {
  const f = await fixture(t); f.args.environment = 'production';
  await assert.rejects(executeRelease(f.args), /trusted staging/);
  assert.deepEqual(f.calls, []); assert.equal((await f.receipt()).published, false);
});

test('missing provider preflight fails before database or runtime mutation', async t => {
  const f = await fixture(t); delete f.args.adapters.preflight;
  await assert.rejects(executeRelease(f.args), /Provider readiness/);
  assert.deepEqual(f.calls, ['browser-preflight']);
});

test('schema drift blocks all runtime deployment and publication', async t => {
  const f = await fixture(t); f.args.services.verifySchemaReference = () => { throw new Error('drift'); };
  await assert.rejects(executeRelease(f.args), /drift/);
  assert(!f.calls.includes('edge')); assert(!f.calls.includes('publish'));
});

test('unverified existing origin allowlist blocks before SQL, worker hold, or runtime mutations', async t => {
  const f = await fixture(t, 'C');
  f.args.adapters.preflightOriginAdmission = async () => { throw new Error('Current origin baseline does not match'); };
  await assert.rejects(executeRelease(f.args), /origin baseline/);
  assert(!f.calls.includes('hold')); assert(!f.calls.includes('apply')); assert(!f.calls.includes('web'));
  assert.equal((await f.receipt()).databaseWriteAttempted, false);
});

test('uncertain origin admission retains provider state and blocks acceptance and publication', async t => {
  const f = await fixture(t);
  f.args.adapters.admitWebOrigin = async () => {
    const error = new Error('Origin write response was lost');
    error.originAdmission = { ...f.identity, status: 'write_uncertain', priorSha256: 'a'.repeat(64), intendedSha256: 'b'.repeat(64) };
    throw error;
  };
  await assert.rejects(executeRelease(f.args), /response was lost/);
  const receipt = await f.receipt();
  assert.equal(receipt.originAdmission.intendedSha256, 'b'.repeat(64));
  assert.equal(receipt.recoveryRequired, true); assert.equal(receipt.phase, 'origins');
  assert(!f.calls.includes('acceptance')); assert(!f.calls.includes('publish'));
});

test('SQL commit followed by lost response remains an uncertain write requiring recovery', async t => {
  const f = await fixture(t, 'B'); f.args.adapters.applyMigrations = async () => { throw new Error('connection lost after commit'); };
  await assert.rejects(executeRelease(f.args)); const receipt = await f.receipt();
  assert.equal(receipt.databaseWriteAttempted, true); assert.equal(receipt.databaseApplied, false);
  assert.equal(receipt.databaseCommitUncertain, true); assert.equal(receipt.recoveryRequired, true);
  assert.equal(receipt.published, false); assert(!f.calls.includes('edge'));
});

test('failed drain preserves the original paused-job receipt and recovery requirement', async t => {
  const f = await fixture(t, 'C'); f.args.adapters.holdWorkers = async () => {
    const error = new Error('drain timeout'); error.receipt = { ...f.hold, status: 'hold_failed' }; throw error;
  };
  await assert.rejects(executeRelease(f.args)); const receipt = await f.receipt();
  assert.equal(receipt.maintenanceHold.status, 'hold_failed'); assert.equal(receipt.recoveryRequired, true);
  assert(!f.calls.includes('apply')); assert(!f.calls.includes('resume'));
});

test('failed Player or Staff acceptance cannot publish or automatically resume workers', async t => {
  const f = await fixture(t, 'C'); f.args.acceptance.verify = async () => { throw new Error('staff login failed'); };
  await assert.rejects(executeRelease(f.args)); const receipt = await f.receipt();
  assert.equal(receipt.databaseApplied, true); assert.equal(receipt.published, false);
  assert.equal(receipt.maintenanceHold.status, 'held'); assert(!f.calls.includes('publish')); assert(!f.calls.includes('resume'));
});

test('published runtime followed by failed resume is a failed release, not qualified evidence', async t => {
  const f = await fixture(t, 'C'); f.args.adapters.resumeWorkers = async () => { throw new Error('resume failed'); };
  await assert.rejects(executeRelease(f.args)); const receipt = await f.receipt();
  assert.equal(receipt.published, true); assert.equal(receipt.status, 'failed'); assert.equal(receipt.workersResumed, false);
  assert.throws(() => validateReceipt(receipt, { manifest: f.args.manifest, configuration, environment: 'staging', runId: '123', runAttempt: 1 }), /every required/);
});

test('provider result from another project is rejected even when it says verified', async t => {
  const f = await fixture(t); f.args.adapters.deployWeb = async () => ({ ...f.identity, projectRef: configuration.environments.production.supabase.projectRef });
  await assert.rejects(executeRelease(f.args), /exact environment/); assert(!f.calls.includes('publish'));
});
