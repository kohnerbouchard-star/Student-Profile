import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { digest } from './common.mjs';
import { classifyMigrationRisk } from './migration-risk.mjs';
import { executeRelease } from './orchestrator.mjs';
import { validateReceipt } from './receipts.mjs';
import configuration from '../../config/release/environments.json' with { type: 'json' };

function candidate(edgeHash = 'd'.repeat(64)) {
  const content = { schemaVersion: 1, kind: 'econovaria-release-candidate', repository: configuration.repository,
    source: { commit: 'a'.repeat(40), tree: 'b'.repeat(40) }, configuration: { sha256: digest(configuration) },
    migrations: [{ version: '20261215090000', name: 'fixture', path: 'backend/supabase/migrations/20261215090000_fixture.sql', sha256: 'c'.repeat(64) }],
    artifacts: { edge: { sha256: edgeHash, functions: [{ name: 'worker' }] }, web: { sha256: 'e'.repeat(64), files: [] } }, risk: { class: 'C' } };
  const candidateSha256 = digest(content);
  return { ...content, candidateSha256, id: `release-${content.source.commit.slice(0, 12)}-${candidateSha256.slice(0, 16)}`, createdAt: new Date().toISOString() };
}
async function fixture(t, riskClass = 'A', environment = 'staging') {
  const output = await mkdtemp(path.join(os.tmpdir(), 'release-state-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  const manifest = candidate(); const calls = [];
  const identity = { status: 'verified', environment, projectRef: configuration.environments[environment].supabase.projectRef,
    sourceCommit: manifest.source.commit, releaseId: manifest.id };
  const method = (name, extra = {}) => async () => { calls.push(name); return { ...identity, ...extra }; };
  const hold = { ...identity, kind: 'release-worker-maintenance', status: 'held', jobs: [], priorStateSha256: digest('prior') };
  const plan = { target: { environment, projectRef: identity.projectRef },
    pending: riskClass === 'A' ? [] : [{ version: '20261215090000' }], riskClass, requiresMaintenance: riskClass === 'C',
    planSha256: 'f'.repeat(64), beforeLedgerSha256: '1'.repeat(64), afterLedgerSha256: '2'.repeat(64) };
  const adapters = { preflight: method('preflight', { previousDeploymentId: null }), preflightOriginAdmission: method('origin-preflight'),
    admitWebOrigin: method('origins'), verifyWeb: method('previous'), readLedger: method('ledger'),
    inspectScheduler: async () => ({ needsRegistration: false, priorStateSha256: digest('prior'), expectedSha256: digest('expected') }),
    inspectWorkers: method('inspect-workers'), captureRecovery: method('backup'), holdWorkers: method('hold', hold), applyMigrations: method('apply'),
    readSchema: method('capture-schema', { schema: {}, catalog: {} }), deployEdge: method('edge'), verifyEdge: method('verify-edge'), verifyWorkerHold: method('verify-hold'),
    deployWeb: method('web', { deploymentId: 'dpl_fixture', deploymentUrl: 'https://fixture.vercel.app' }),
    verifyRuntime: method('runtime'), publishWeb: method('publish'), resumeWorkers: method('resume', { status: 'resumed' }) };
  const services = { planMigrations: () => plan, renderMigrationTransaction: () => 'BEGIN READ WRITE; COMMIT;',
    verifyAppliedPlan: () => ({ ledgerSha256: plan.afterLedgerSha256 }), maintenanceGuardSql: () => 'SELECT 1;',
    verifySchemaReference: () => { calls.push('schema'); return identity; } };
  const acceptance = { preflight: method('browser-preflight'), verify: method('acceptance', { player: 'passed', staff: 'passed' }) };
  const args = { root: '.', output, configuration, environment, manifest, previousManifest: manifest,
    loadControls: async () => assert.fail('Unexpected backup artifact lookup'),
    qualification: { artifact: { sourceCommit: manifest.source.commit, id: 9 }, run: { id: 7, run_attempt: 1, conclusion: 'success' } },
    referenceRunId: '7', reference: {}, adapters, services, acceptance, ingress: {
      pause: async ({ onCheckpoint }) => { await onCheckpoint({ prior: [] }); calls.push('pause-ingress'); return {}; },
      bindDeployment: async ({ deploymentId, origin }) => {
        calls.push('bind-ingress');
        return digest({ deploymentId, origin });
      },
      check: method('check-ingress'), resume: method('resume-ingress', { resumed: {} }) }, runId: '123', runAttempt: 1 };
  if (environment === 'production') {
    const staging = await fixture(t, riskClass);
    args.stagingEvidence = { origin: { run: { id: 123, run_attempt: 1 } }, receipt: await executeRelease(staging.args) };
  }
  return { args, calls, hold, identity, plan, receipt: async () => JSON.parse(await readFile(path.join(output, 'receipt.json'), 'utf8')) };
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

test('first deployment, changed Edge and additive production SQL retain maintenance and ordering without backup lookup', async t => {
  for (const change of ['first', 'edge', 'additive', 'additive with hold']) {
    const f = await fixture(t, 'A', 'production');
    if (change === 'first') delete f.args.previousManifest;
    if (change === 'edge') f.args.previousManifest = candidate('b'.repeat(64));
    if (change.startsWith('additive')) f.plan.pending.push({ version: '20261215090000' });
    if (change === 'additive with hold') f.plan.requiresMaintenance = true;
    const result = await executeRelease(f.args);
    assert.equal(result.steps.recovery.status, 'not_required');
    assert(!f.calls.includes('backup'));
    assert.equal(result.databaseApplied, change.startsWith('additive'));
    if (result.databaseApplied) assert(f.calls.indexOf('apply') < f.calls.indexOf('schema'));
    if (change !== 'additive') {
      assert(f.calls.includes('inspect-workers'));
      assert(f.calls.indexOf('inspect-workers') < f.calls.indexOf('pause-ingress'));
      assert.equal(result.workersResumed, true);
    }
    assert.equal(result.published, true);
  }
});

test('nonadditive production migrations consume existing evidence after planning and before any mutation', async t => {
  for (const sql of ['UPDATE scores SET points = 0;', 'DROP TABLE scores;']) {
    const risk = classifyMigrationRisk({ version: '20261215090000', name: 'fixture', sql,
      metadata: { riskClass: 'A', reason: 'Review pending score changes', transactional: true, affectedCallers: ['player'], requiredWorkers: [] } });
    const f = await fixture(t, risk.riskClass, 'production');
    const evidence = { expiresAt: new Date(Date.now() + 900000).toISOString(), recoveryPoint: { id: 'independent-fixture' } };
    f.args.loadControls = async options => {
      assert.deepEqual(options, { exact: false });
      f.calls.push('load-evidence');
      return evidence;
    };
    f.args.adapters.captureRecovery = async (environment, manifest, controls) => {
      assert.equal(environment, 'production');
      assert.equal(manifest.id, f.args.manifest.id);
      assert.equal(controls, evidence);
      f.calls.push('check-evidence');
      return f.identity;
    };
    const result = await executeRelease(f.args);
    assert.equal(result.steps.recovery.status, 'verified');
    assert.equal(result.steps.preflight.migrationRiskClass, risk.riskClass);
    assert.deepEqual(f.calls.filter(call => ['ledger', 'load-evidence', 'check-evidence', 'pause-ingress', 'apply', 'schema'].includes(call)),
      ['ledger', 'load-evidence', 'check-evidence', ...(risk.requiresMaintenance ? ['pause-ingress'] : []), 'apply', 'schema',
        ...(risk.requiresMaintenance ? ['schema'] : [])]);
    assert.equal(result.databaseApplied, true);
  }
});

test('a recovery point expiring during maintenance cannot authorize the database write', async t => {
  const f = await fixture(t, 'C', 'production');
  const start = Date.now();
  f.args.now = () => new Date(start + (f.calls.includes('hold') ? 2000 : 0));
  f.args.loadControls = async () => ({ expiresAt: new Date(start + 1000).toISOString() });
  await assert.rejects(executeRelease(f.args), { code: 'RECOVERY_EXPIRED' });
  assert.equal((await f.receipt()).databaseWriteAttempted, false);
  assert(!f.calls.includes('apply'));
});

test('production fails closed on missing risk, unavailable evidence or a different recovery target before mutation', async t => {
  for (const failure of ['unknown risk', 'missing risk', 'missing loader', 'unavailable evidence', 'blocked', 'wrong project']) {
    const f = await fixture(t, 'C', 'production');
    if (failure === 'unknown risk') f.plan.riskClass = 'unknown';
    if (failure === 'missing risk') delete f.plan.riskClass;
    if (failure === 'missing loader') delete f.args.loadControls;
    if (failure === 'unavailable evidence') f.args.loadControls = async () => { throw new Error('unavailable evidence'); };
    if (['blocked', 'wrong project'].includes(failure)) {
      f.args.loadControls = async () => ({});
      f.args.adapters.captureRecovery = async () => failure === 'blocked'
        ? { ...f.identity, status: 'blocked' } : { ...f.identity, projectRef: configuration.environments.staging.supabase.projectRef };
    }
    await assert.rejects(executeRelease(f.args), /reviewed risk class|Recovery evidence is required|unavailable evidence|exact environment/);
    const receipt = await f.receipt();
    assert.equal(receipt.databaseWriteAttempted, false);
    assert.equal(receipt.steps.maintenance.status, 'pending');
    assert(!f.calls.some(name => ['pause-ingress', 'hold', 'apply', 'web', 'publish'].includes(name)));
  }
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

// Pure evidence and provider controllers have their own tamper/SQL suites. These
// fixtures exercise the state machine boundary: ordering, interrupted phases,
// and which immutable checkpoint is kept when an injected provider fails.
async function continuationFixture(t, state = 'after') {
  const f = await fixture(t, 'C');
  f.plan.pending = state === 'before' ? [{ version: '20261215090000' }] : [];
  f.plan.riskClass = state === 'before' ? 'C' : 'A';
  f.plan.requiresMaintenance = state === 'before';
  const riskFloor = { class: 'C', requiresMaintenance: true, requiredWorkers: ['worker'], affectedCallers: ['player'] };
  const proof = { mode: 'same-candidate', riskFloor, originalHold: { sha256: digest(f.hold) },
    migrationPrefix: { appendedVersions: [], requiresRehearsal: false }, continuationSha256: 'c'.repeat(64) };
  const failed = { manifest: f.args.manifest, receipt: { status: 'failed' }, plan: { planSha256: 'b'.repeat(64) },
    hold: structuredClone(f.hold), origin: { run: { id: 100, run_attempt: 2 } } };
  const lineage = { schemaVersion: 1, kind: 'econovaria-release-continuation', root: { runId: 100, runAttempt: 2 },
    selected: { runId: 100, runAttempt: 2 }, resolvedAttempts: [{ runId: 100, runAttempt: 2 }], baseline: null };
  f.args.continuation = { selected: failed, root: failed, proof, lineage };
  Object.assign(f.args.services, {
    validateContinuationEvidence: () => proof,
    classifyLedgerAgainstPlan: () => ({ status: 'PASS', state, ledgerSha256: f.plan.beforeLedgerSha256 }),
    continuationRisk: ({ risk }) => ({ ...risk, ...riskFloor }),
    validateContinuationPublication: ({ publication }) => {
      assert.equal(publication.deploymentId, 'dpl_failed');
      return { status: 'verified', deploymentId: publication.deploymentId, matched: 'failed-candidate' };
    },
    validateContinuationRehearsal: () => { f.calls.push('continuation-rehearsal'); return { status: 'not_required' }; },
    validateWorkerHold: held => assert.equal(held.kind, 'release-worker-maintenance-adopted'),
  });
  f.args.adapters.preflight = async () => { f.calls.push('preflight'); return { ...f.identity, previousDeploymentId: 'dpl_failed' }; };
  f.args.adapters.readPublication = async () => { f.calls.push('publication-observation'); return { ...f.identity, deploymentId: 'dpl_failed' }; };
  f.args.adapters.continueWorkerHold = async (_environment, options) => {
    f.calls.push('continue-hold');
    assert.deepEqual(options.originalHold, failed.hold);
    const saved = await f.receipt();
    assert.deepEqual(saved.continuation, lineage);
    assert.deepEqual(saved.inheritedMaintenanceHold, failed.hold);
    return { ...f.hold, kind: 'release-worker-maintenance-adopted', originalHold: failed.hold };
  };
  return f;
}

test('continuation after committed SQL keeps its risk floor, skips SQL replay, and converges every Edge function', async t => {
  const f = await continuationFixture(t);
  const result = await executeRelease(f.args);
  assert.equal(result.status, 'completed');
  assert.equal(result.risk.class, 'C'); assert.equal(result.risk.requiresMaintenance, true);
  assert.equal(result.steps.preflight.continuationLedger.state, 'after');
  assert.equal(result.steps.preflight.provider.previousDeploymentId, 'dpl_failed');
  assert.equal(result.databaseWriteAttempted, false); assert.equal(result.databaseApplied, false);
  assert.equal(result.steps.database.appliedCount, 0);
  assert(!f.calls.includes('apply')); assert(!f.calls.includes('verify-edge')); assert(!f.calls.includes('previous'));
  assert(!f.calls.includes('backup'));
  assert(f.calls.includes('inspect-workers') && f.calls.indexOf('inspect-workers') < f.calls.indexOf('continue-hold'));
  assert(f.calls.indexOf('continue-hold') < f.calls.indexOf('edge'));
  assert(f.calls.indexOf('acceptance') < f.calls.indexOf('publish'));
  assert(f.calls.indexOf('publish') < f.calls.indexOf('resume'));
  assert.deepEqual(result.inheritedMaintenanceHold, f.args.continuation.selected.hold);
  assert.equal(result.maintenanceHold.kind, 'release-worker-maintenance-adopted');
});

test('continuation before the saved transaction applies its freshly planned pending set exactly once', async t => {
  const f = await continuationFixture(t, 'before');
  const result = await executeRelease(f.args);
  assert.equal(result.steps.preflight.continuationLedger.state, 'before');
  assert.equal(result.databaseApplied, true);
  assert.equal(f.calls.filter(call => call === 'apply').length, 1);
});

test('an intermediate or changed ledger cannot start a continuation chain or mutate runtime', async t => {
  const f = await continuationFixture(t);
  f.args.services.classifyLedgerAgainstPlan = () => { throw new Error('partial ledger rejected'); };
  await assert.rejects(executeRelease(f.args), /partial ledger/);
  const saved = await f.receipt();
  assert.equal(saved.phase, 'preflight'); assert.equal(saved.continuation, undefined);
  assert.equal(saved.maintenanceHold, undefined); assert.equal(saved.inheritedMaintenanceHold, undefined);
  assert.equal(saved.databaseWriteAttempted, false);
  assert(!f.calls.includes('backup')); assert(!f.calls.includes('continue-hold')); assert(!f.calls.includes('edge'));
});

test('continuation cannot omit a worker still required by the failed release', async t => {
  const f = await continuationFixture(t);
  f.args.continuation.proof.riskFloor.requiredWorkers.push('omitted-required-worker');
  await assert.rejects(executeRelease(f.args), { code: 'EDGE_REQUIRED_WORKER_MISSING' });
  const saved = await f.receipt();
  assert.equal(saved.phase, 'preflight'); assert.equal(saved.continuation, undefined);
  assert.equal(saved.databaseWriteAttempted, false);
  assert(!f.calls.includes('backup')); assert(!f.calls.includes('continue-hold')); assert(!f.calls.includes('apply'));
});

async function correctionFixture(t) {
  const f = await continuationFixture(t);
  f.args.continuation.proof.mode = 'forward';
  f.args.continuation.proof.migrationPrefix = { appendedVersions: ['20261216090000'], requiresRehearsal: true };
  f.plan.pending.push({ version: '20261216090000' });
  f.args.loadControls = async options => {
    assert.deepEqual(options, { exact: true });
    f.calls.push('load-exact');
    return { expiresAt: new Date(Date.now() + 900000).toISOString(), restore: { continuation: { version: '20261216090000' } } };
  };
  return f;
}

test('failed correction recovery validation leaves the original failure unresolved', async t => {
  const f = await correctionFixture(t);
  f.args.adapters.captureRecovery = async () => ({ ...f.identity, status: 'blocked' });
  await assert.rejects(executeRelease(f.args), /exact environment and source/);
  const saved = await f.receipt();
  assert.equal(saved.phase, 'recovery'); assert.equal(saved.continuation, undefined);
  assert.equal(saved.steps.preflight.status, 'verified'); assert.equal(saved.steps.maintenance.status, 'pending');
  assert.equal(saved.recoveryRequired, false); assert.equal(saved.inheritedMaintenanceHold, undefined);
  assert.deepEqual(saved.requestedContinuation, { runId: 100, runAttempt: 2 });
  assert(!f.calls.includes('continue-hold')); assert(!f.calls.includes('apply'));
});

test('forward continuation refuses missing exact observed-state rehearsal before any new worker or SQL mutation', async t => {
  const f = await correctionFixture(t);
  f.args.services.validateContinuationRehearsal = () => { throw new Error('exact continuation rehearsal required'); };
  await assert.rejects(executeRelease(f.args), /exact continuation rehearsal/);
  assert.equal((await f.receipt()).continuation, undefined);
  assert(!f.calls.includes('continue-hold')); assert(!f.calls.includes('apply')); assert(!f.calls.includes('web'));
});

test('an appended correction authenticates both the recovery point and the exact rehearsal before reusing the hold', async t => {
  const f = await correctionFixture(t);
  f.args.services.validateContinuationRehearsal = ({ controls, plan }) => {
    assert.equal(controls.restore.continuation.version, plan.pending[0].version);
    f.calls.push('rehearsal');
    return { status: 'verified' };
  };
  const result = await executeRelease(f.args);
  assert.equal(result.steps.recovery.continuationRehearsal.status, 'verified');
  assert.deepEqual(f.calls.filter(call => ['load-exact', 'backup', 'rehearsal', 'continue-hold', 'apply'].includes(call)),
    ['load-exact', 'backup', 'rehearsal', 'continue-hold', 'apply']);
});

test('publication changing during continuation preflight blocks all mutations', async t => {
  const f = await continuationFixture(t);
  f.args.adapters.preflight = async () => ({ ...f.identity, previousDeploymentId: 'dpl_unrelated' });
  await assert.rejects(executeRelease(f.args), /published deployment changed/);
  assert(!f.calls.includes('continue-hold')); assert(!f.calls.includes('apply')); assert(!f.calls.includes('edge'));
  assert.equal((await f.receipt()).continuation, undefined);
});

test('pre-adoption failure preserves authenticated inherited state without claiming a new hold', async t => {
  const f = await continuationFixture(t);
  f.args.adapters.continueWorkerHold = async () => { throw new Error('read unavailable before adoption'); };
  await assert.rejects(executeRelease(f.args), /before adoption/);
  const saved = await f.receipt();
  assert.deepEqual(saved.continuation, f.args.continuation.lineage);
  assert.deepEqual(saved.continuationProof, f.args.continuation.proof);
  assert.deepEqual(saved.inheritedMaintenanceHold, f.args.continuation.selected.hold);
  assert.equal(saved.maintenanceHold, undefined); assert.equal(saved.recoveryRequired, true);
  assert(!f.calls.includes('apply')); assert(!f.calls.includes('edge'));
});

test('uncertain adopted pause preserves its candidate checkpoint and unchanged original active states', async t => {
  const f = await continuationFixture(t);
  const adopted = { ...f.hold, kind: 'release-worker-maintenance-adopted', status: 'hold_failed', originalHold: f.hold };
  f.args.adapters.continueWorkerHold = async () => {
    const error = new Error('pause response lost'); error.receipt = adopted; throw error;
  };
  await assert.rejects(executeRelease(f.args), /response lost/);
  assert.deepEqual((await f.receipt()).maintenanceHold, adopted);
  assert.deepEqual((await f.receipt()).inheritedMaintenanceHold, f.args.continuation.selected.hold);
  assert(!f.calls.includes('apply')); assert(!f.calls.includes('resume'));
});

test('continuation authenticates selected origin checkpoint and retains the qualified predecessor for admission', async t => {
  const f = await continuationFixture(t);
  const qualified = { status: 'completed', releaseId: 'qualified' };
  const originCheckpoint = { status: 'write_uncertain', valueSha256: 'a'.repeat(64) };
  f.args.previousReceipt = qualified;
  f.args.continuation.selected.originAdmission = originCheckpoint;
  for (const name of ['preflightOriginAdmission', 'admitWebOrigin']) f.args.adapters[name] = async (_environment, _manifest, options) => {
    assert.equal(options.previousReceipt, f.args.continuation.selected.receipt);
    assert.equal(options.qualifiedReceipt, qualified);
    assert.equal(options.originCheckpoint, originCheckpoint);
    assert.equal(options.continuation.proof, f.args.continuation.proof);
    return f.identity;
  };
  assert.equal((await executeRelease(f.args)).status, 'completed');
});

test('under the same lock, caller snapshot and pause precede SQL, caller resume follows acceptance and publication', async t => {
  const f = await fixture(t, 'C');
  const result = await executeRelease(f.args);
  assert(!f.calls.includes('backup'));
  assert.equal(result.steps.recovery.status, 'not_required');
  const order = ['inspect-workers', 'pause-ingress', 'hold', 'check-ingress', 'apply', 'runtime', 'bind-ingress', 'acceptance',
    'publish', 'resume-ingress', 'resume'];
  for (const [index, phase] of order.entries()) {
    assert.ok(f.calls.includes(phase));
    if (index) assert.ok(f.calls.indexOf(order[index - 1]) < f.calls.indexOf(phase));
  }
  assert.deepEqual(result.callerCheckpoint, { prior: [] });
});

test('lost caller pause response retains the prior external checkpoint and forbids SQL and publication', async t => {
  const f = await fixture(t, 'C');
  f.args.ingress.pause = async ({ onCheckpoint }) => { await onCheckpoint({ prior: ['fixture'] }); throw new Error('lost'); };
  await assert.rejects(executeRelease(f.args), /lost/);
  const receipt = await f.receipt();
  assert.equal(receipt.recoveryRequired, true);
  assert.deepEqual(receipt.callerCheckpoint.prior, ['fixture']);
  assert(!f.calls.includes('hold') && !f.calls.includes('apply') && !f.calls.includes('publish'));
});

async function bootstrapFixture(t, dataPolicy = 'disposable') {
  const f = await fixture(t);
  f.args.configuration = structuredClone(configuration);
  f.args.configuration.environments.staging.dataPolicy = dataPolicy;
  delete f.args.previousManifest;
  f.args.loadControls = async () => {
    assert.notEqual(dataPolicy, 'disposable', 'Disposable staging must not look up backup or restore artifacts.');
    f.calls.push('load-controls');
    return { expiresAt: new Date(Date.now() + 900_000).toISOString(), restore: { status: 'complete' } };
  };
  f.args.adapters.inspectScheduler = async (_environment, { firstDeployment }) => {
    f.calls.push('scheduler-preflight');
    assert.equal(firstDeployment, true);
    return { needsRegistration: true, priorStateSha256: digest('prior'), expectedSha256: digest('expected') };
  };
  f.args.adapters.registerScheduler = async (_environment, { onAttempt }) => {
    await onAttempt({ status: 'commit-uncertain' });
    assert.equal((await f.receipt()).schedulerRegistration.status, 'commit-uncertain');
    f.calls.push('disabled-registration');
    return { status: 'verified', afterStateSha256: digest('prior') };
  };
  return f;
}

test('disposable first staging registers after caller checkpoint and drain without archive or restore evidence', async t => {
  const f = await bootstrapFixture(t);
  const result = await executeRelease(f.args);
  assert.equal(result.steps.recovery.status, 'not_required');
  assert.deepEqual(result.recoveryPolicy, { dataPolicy: 'disposable', required: false, reason: 'disposable-staging' });
  assert(!f.calls.includes('backup'));
  const ordered = ['scheduler-preflight', 'pause-ingress', 'check-ingress', 'disabled-registration',
    'inspect-workers', 'hold', 'schema', 'acceptance', 'publish', 'resume'];
  for (const [index, name] of ordered.entries()) {
    assert(f.calls.includes(name), name);
    if (index) assert(f.calls.indexOf(ordered[index - 1]) < f.calls.indexOf(name), name);
  }
  assert.equal(result.schedulerRegistration.status, 'verified');
  assert.equal(result.databaseWriteAttempted, false);
});

test('disposable first staging with pending forward SQL retains disabled registration and worker hold before SQL', async t => {
  const f = await bootstrapFixture(t);
  f.plan.pending.push({ version: '20261215090000' });
  const result = await executeRelease(f.args);
  assert.equal(result.steps.recovery.status, 'not_required');
  assert.equal(result.schedulerRegistration.status, 'verified');
  assert.equal(result.databaseApplied, true);
  const milestones = new Set(['backup', 'pause-ingress', 'disabled-registration', 'hold', 'apply']);
  assert.deepEqual(f.calls.filter(call => milestones.has(call)),
    ['pause-ingress', 'disabled-registration', 'hold', 'apply']);
});

test('preserved first staging cannot change providers with missing, unverified or expired restore proof', async t => {
  for (const failure of ['missing', 'unverified', 'expired before pause', 'expired during drain']) {
    const f = await bootstrapFixture(t, 'preserve');
    const start = Date.now();
    if (failure === 'missing') delete f.args.loadControls;
    if (failure === 'unverified') f.args.adapters.captureRecovery = async () => ({ ...f.identity, status: 'blocked' });
    if (failure === 'expired before pause') f.args.loadControls = async () => ({ expiresAt: new Date(start - 1000).toISOString() });
    if (failure === 'expired during drain') {
      f.args.loadControls = async () => ({ expiresAt: new Date(start + 1000).toISOString() });
      f.args.now = () => new Date(start + (f.calls.includes('pause-ingress') ? 2000 : 0));
    }
    await assert.rejects(executeRelease(f.args), /Recovery evidence is required|recovery did not verify|evidence expired|requires current/);
    if (failure !== 'expired during drain') assert(!f.calls.includes('pause-ingress'));
    assert(!f.calls.some(name => ['disabled-registration', 'hold', 'apply', 'web', 'publish'].includes(name)));
  }
});

test('disposable first staging with seven disabled jobs proceeds without a controls loader', async t => {
  const f = await fixture(t);
  delete f.args.previousManifest;
  delete f.args.loadControls;
  const result = await executeRelease(f.args);
  assert.equal(result.steps.recovery.status, 'not_required');
  assert.equal(result.steps.maintenance.status, 'verified');
  assert.equal(result.steps.acceptance.status, 'verified');
  assert.equal(result.published, true);
  assert.equal(result.workersResumed, true);
  assert(!f.calls.includes('backup'));
});

test('preserved or unclassified staging still requires recovery for first release and material SQL changes', async t => {
  for (const dataPolicy of ['preserve', undefined, 'unknown']) {
    for (const change of ['first', 'data migration']) {
      const f = await fixture(t, change === 'first' ? 'A' : 'B');
      f.args.configuration = structuredClone(configuration);
      f.args.configuration.environments.staging.dataPolicy = dataPolicy;
      if (change === 'first') delete f.args.previousManifest;
      delete f.args.loadControls;
      await assert.rejects(executeRelease(f.args), { code: 'CONTROLS_UNAVAILABLE' });
      assert(!f.calls.some(name => ['pause-ingress', 'hold', 'apply', 'web', 'publish'].includes(name)));
    }
  }
  const f = await bootstrapFixture(t, 'preserve');
  const result = await executeRelease(f.args);
  assert.equal(result.steps.recovery.status, 'verified');
  assert.equal(result.recoveryPolicy.reason, 'preserved-staging');
  assert(f.calls.indexOf('backup') < f.calls.indexOf('pause-ingress'));
  assert(f.calls.indexOf('pause-ingress') < f.calls.indexOf('disabled-registration'));
});

test('failed registration retains uncertain checkpoint without publication or worker resume', async t => {
  const f = await bootstrapFixture(t);
  f.args.adapters.registerScheduler = async (_environment, { onAttempt }) => {
    await onAttempt({ status: 'commit-uncertain', priorStateSha256: digest('prior') });
    throw new Error('lost response');
  };
  await assert.rejects(executeRelease(f.args), /lost response/);
  const receipt = await f.receipt();
  assert.equal(receipt.schedulerRegistration.status, 'commit-uncertain');
  assert.equal(receipt.recoveryRequired, true);
  assert(!f.calls.some(name => ['apply', 'hold', 'resume', 'publish', 'resume-ingress'].includes(name)));
});

test('scheduler bootstrap cannot run after failed preflight or on an already published or non-staging release', async t => {
  for (const event of ['failed preflight', 'previous release', 'published', 'production', 'failed fence']) {
    const f = await bootstrapFixture(t);
    if (event === 'previous release') f.args.previousManifest = f.args.manifest;
    if (event === 'published') f.args.adapters.preflight = async () => ({ ...f.identity, previousDeploymentId: 'dpl_existing' });
    if (event === 'production') f.args.environment = 'production';
    f.args.adapters.inspectScheduler = async () => ({ needsRegistration: true,
      priorStateSha256: digest('prior'), expectedSha256: digest('expected') });
    if (event === 'failed preflight') f.args.adapters.preflight = async () => ({ status: 'unverified' });
    if (event === 'failed fence') f.args.ingress.check = async () => { throw new Error('caller drift'); };
    await assert.rejects(executeRelease(f.args), /first qualified|preflight did not verify|caller drift|exact environment|trusted staging release origin/);
    assert(!f.calls.some(name => ['disabled-registration', 'hold', 'apply', 'publish'].includes(name)));
  }
});

test('staging hold uses fresh post-registration evidence and rejects a replaced scheduler identity', async t => {
  const f = await bootstrapFixture(t);
  let count = 0;
  f.args.ingress.check = async () => ({ observation: ++count });
  f.args.adapters.holdWorkers = async (_environment, { callerEvidence }) => {
    assert.equal(callerEvidence.observation, 2);
    return { ...f.hold, priorStateSha256: digest('changed') };
  };
  await assert.rejects(executeRelease(f.args), { code: 'STAGING_CRON_DRIFT' });
  assert(!f.calls.includes('publish'));
  assert.equal((await f.receipt()).schedulerRegistration.status, 'verified');
});

test('failed held deployment binding leaves recovery required before acceptance or publication', async t => {
  const f = await fixture(t, 'C');
  f.args.ingress.bindDeployment = async () => { throw new Error('binding failed'); };
  await assert.rejects(executeRelease(f.args), /binding failed/);
  const receipt = await f.receipt();
  assert.equal(receipt.recoveryRequired, true);
  assert.equal(receipt.published, false);
  for (const phase of ['acceptance', 'publish', 'resume-ingress', 'resume']) assert(!f.calls.includes(phase));
});
