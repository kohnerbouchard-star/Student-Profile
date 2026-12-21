import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import { probeHeaders } from './acceptance.mjs';
import { main, parseArguments } from './cli.mjs';
import { digest, stable } from './common.mjs';
import { createIngress } from './ingress.mjs';
import { openStagingController } from './staging-controller.mjs';

const target = configuration.environments.staging;
const callerIds = [...target.maintenance.externalCallers].sort();
const fixtureOrigin = 'https://candidate-local.vercel.app';
const deployment = { projectId: target.vercel.projectId, origin: fixtureOrigin, deploymentId: 'dpl_local' };
const player = 'web-player-writes';
const identity = { environment: 'staging', sourceCommit: 'b'.repeat(40), projectRef: target.supabase.projectRef,
  releaseId: 'release-bbbbbbbbbbbb-0123456789abcdef', runId: '91', runAttempt: '2' };
const uri = 'https://controller.invalid/v1/release/callers';
const ordinary = () => new Request(fixtureOrigin + '/api/fixture');
const directory = t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'staging-caller-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

function fixture(t, overrides = {}) {
  const file = path.join(directory(t), 'local.sqlite');
  const key = randomBytes(32).toString('hex');
  let time = Date.now();
  const now = () => time;
  const bindings = new Map(callerIds.map(id => [id, { enabled: true,
    probeRoutes: ['POST /api/fixture'], isEnrolled: async () => true, handle: async () => new Response(null) }]));
  // Unit fixtures supply the observations for their disabled routes. The
  // disposable integration test uses the independent PostgreSQL inspector.
  const verifyPreparationAdmission = overrides.preparation ? () => {
    for (const entry of overrides.bindings.values()) assert.equal(entry.enabled, false);
    return true;
  } : undefined;
  const options = { file, key, identity, bindings, now, drainTimeoutMs: 50, verifyPreparationAdmission,
    wait: async ms => { time += ms; }, ...overrides };
  let controller = openStagingController({ ...options, initialize: true });
  t.after(() => controller.close());
  const packet = (action, changes) => {
    const payload = { schemaVersion: 1, ...identity, callerIds, action, nonce: randomUUID(),
      issuedAt: new Date(now()).toISOString(), ...changes };
    return { payload, signature: createHmac('sha256', Buffer.from(key, 'hex')).update('request\n' + stable(payload)).digest('hex') };
  };
  const submit = body => controller.control(new Request(uri,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  const command = (action, data) => submit(packet(action, data));
  const snapshot = async () => {
    const { observation } = await (await command('snapshot')).json();
    const prior = observation.callers.map(({ id, enabled }) => ({ id, enabled }));
    const checkpoint = { ...identity, kind: 'release-caller-checkpoint', prior, priorSha256: digest(prior),
      snapshotSha256: digest(observation) };
    return { ...checkpoint, stored: { sha256: digest(checkpoint), readbackSha256: digest(checkpoint),
      retentionUntil: new Date(now() + 86400000).toISOString() } };
  };
  const pause = async (bind = true) => {
    const anchor = await snapshot();
    assert.equal((await command('pause', { anchor })).status, 200);
    if (bind) assert.equal((await command('bind-deployment', { anchor, deployment })).status, 200);
    return anchor;
  };
  const advance = ms => { time += ms; };
  const headers = (attempt = identity.runAttempt, commit = identity.sourceCommit) => probeHeaders({ env: { RELEASE_INGRESS_HMAC: key, RELEASE_ENVIRONMENT: 'staging',
    GITHUB_RUN_ID: identity.runId, GITHUB_RUN_ATTEMPT: attempt }, manifest: { source: { commit } },
    origin: fixtureOrigin, now, persona: 'player', request: { url: () => ordinary().url, method: () => 'POST',
      postDataBuffer: () => Buffer.from('approved') } });
  return { options, now, snapshot, submit, packet, command, pause, advance, headers,
    restart: () => { controller.close(); controller = openStagingController(options); },
    dispatch: (id, request = ordinary()) => controller.dispatch(id, request) };
}

const preparationProtocol = 'database-preparation-v1';
const disabledBindings = () => new Map(callerIds.map(id => [id, { enabled: false, handle: () => assert.fail(id) }]));
function preparationClient(f, overrides = {}) {
  return createIngress({ target, preparation: true,
    env: { RELEASE_INGRESS_ORIGIN: new URL(uri).origin, RELEASE_INGRESS_HMAC: f.options.key,
      RELEASE_ENVIRONMENT: 'staging', GITHUB_RUN_ID: identity.runId, GITHUB_RUN_ATTEMPT: identity.runAttempt },
    manifest: { id: identity.releaseId, source: { commit: identity.sourceCommit } },
    request: (_, init) => f.submit(JSON.parse(init.body)), now: f.now,
    save: async ({ checkpoint }) => ({ sha256: digest(checkpoint), readbackSha256: digest(checkpoint),
      retentionUntil: new Date(f.now() + 86400000).toISOString() }), ...overrides });
}

test('database preparation locks only a disabled inventory and cannot bind, probe or resume after restart', async t => {
  const f = fixture(t, { preparation: true, bindings: disabledBindings() });
  const client = preparationClient(f);
  let anchor;
  const onCheckpoint = async value => { anchor = value; };
  await assert.rejects(client.pause({ onCheckpoint }), { code: 'INGRESS_PREPARATION' });
  const before = await client.preflightPreparation();
  assert.equal(before.protocol, preparationProtocol);
  await assert.rejects(client.pause({ prior: {}, onCheckpoint }), { code: 'INGRESS_PREPARATION' });
  for (const id of callerIds) assert.equal((await f.dispatch(id)).status, 403);
  const held = await client.pause({ onCheckpoint });
  assert.equal(anchor.protocol, preparationProtocol);
  assert.equal(anchor.priorSha256, before.priorSha256);
  assert.notEqual(anchor.snapshotSha256, before.snapshotSha256);
  assert.equal(held.protocol, preparationProtocol);
  assert.equal(held.callers.length, callerIds.length);
  assert(held.callers.every(c => c.state === 'paused' && c.inFlight === 0));
  f.restart();
  await assert.rejects(preparationClient(f).preflightPreparation(), { code: 'INGRESS_PROVIDER' });
  await assert.rejects(client.resume(new Date(f.now()).toISOString()), { code: 'INGRESS_SEQUENCE' });
  await assert.rejects(client.bindDeployment(deployment), { code: 'INGRESS_DEPLOYMENT' });
  for (const action of ['resume', 'bind-deployment'])
    assert.equal((await f.command(action, { protocol: preparationProtocol, anchor })).status, 403);
  assert.equal((await f.dispatch(player, new Request(ordinary().url, { method: 'POST',
    body: 'approved', headers: f.headers() }))).status, 403);
  assert.equal((await client.check()).protocol, preparationProtocol);
  for (const id of callerIds) assert.equal((await f.dispatch(id)).status, 403);
});

test('preparation requires an independent verifier at initialization and restart', async t => {
  const settings = { preparation: true, bindings: disabledBindings() };
  assert.throws(() => fixture(t, { ...settings, verifyPreparationAdmission: undefined }), { code: 'CONTROLLER_STATE' });
  for (const observation of [false, undefined]) {
    const unverified = fixture(t, { ...settings, verifyPreparationAdmission: async () => observation });
    await assert.rejects(preparationClient(unverified).preflightPreparation(), { code: 'INGRESS_PROVIDER' });
  }
  const f = fixture(t, settings);
  assert.throws(() => openStagingController({ ...f.options, verifyPreparationAdmission: undefined }), { code: 'CONTROLLER_STATE' });
});

test('database preparation rejects mixed protocols, existing deployments, enabled callers and production', async t => {
  const ordinaryController = fixture(t);
  const f = fixture(t, { preparation: true, bindings: disabledBindings() });
  const enabled = disabledBindings();
  enabled.get(player).enabled = true;
  assert.throws(() => fixture(t, { preparation: true, bindings: enabled }));
  assert.throws(() => openStagingController({ ...f.options, predecessor: {} }));
  assert.throws(() => preparationClient(f, { predecessor: {} }));
  assert.throws(() => preparationClient(f, { target: configuration.environments.production }));
  assert.throws(() => preparationClient(f, { target: { ...target, maintenance: { externalCallers: [] } } }));
  await assert.rejects(preparationClient(ordinaryController).preflightPreparation(), { code: 'INGRESS_PROVIDER' });
  const normal = preparationClient(f, { preparation: false });
  await assert.rejects(normal.preflightPreparation(), { code: 'INGRESS_SEQUENCE' });
  await assert.rejects(normal.pause({ onCheckpoint: assert.fail }), { code: 'INGRESS_PROVIDER' });
  assert.equal((await f.command('snapshot', { protocol: 'bind-deployment-v1' })).status, 403);
  assert.equal((await f.command('snapshot')).status, 403);
});

test('preparation rechecks a signed idle snapshot before persisting any checkpoint', async t => {
  const f = fixture(t, { preparation: true, bindings: disabledBindings() });
  let change;
  const client = preparationClient(f, { save: assert.fail, request: async (_, init) => {
    const { observation } = await (await f.submit(JSON.parse(init.body))).json();
    if (change) change(observation);
    const signature = createHmac('sha256', Buffer.from(f.options.key, 'hex'))
      .update('observation\n' + stable(observation)).digest('hex');
    return Response.json({ observation, signature });
  } });
  await client.preflightPreparation();
  for (change of [o => { o.callers[0].enabled = true; }, o => { o.callers[1].inFlight = 1; },
    o => { o.protocol = 'bind-deployment-v1'; }, o => { o.fixtureOnly = true; }, o => { o.held = true; }])
    await assert.rejects(client.pause({ onCheckpoint: assert.fail }), { code: /^INGRESS_(AUTH|PREPARATION)$/u });
  const badStore = preparationClient(f, { save: async () => ({}) });
  await badStore.preflightPreparation();
  await assert.rejects(badStore.pause({ onCheckpoint: assert.fail }), { code: 'INGRESS_CHECKPOINT' });
});

test('local CLI exercises the release client and refuses target selection or hosted execution', async t => {
  const output = directory(t);
  const args = ['rehearse-ingress', '--output', output];
  assert.throws(() => parseArguments([...args, '--environment', 'production']));
  await assert.rejects(main(args, { GITHUB_ACTIONS: 'true' }), { code: 'INGRESS_LOCAL_ONLY' });
  const result = await main(args, {});
  assert.deepEqual(JSON.parse(readFileSync(path.join(output, 'local-ingress.json'))), result);
  assert.equal(result.callers, 26);
  for (const field of ['heldAfterRestart','sameAttemptRecovery','missingCheckpointDenied','drained','replayDenied','deploymentBoundAfterHold','bindingSurvivedRestart',
    'wrongGameDenied','wrongDeploymentDenied','exactPriorStates','localOnly']) assert.equal(result[field], true);
  for (const field of ['liveTrafficControlled','hostedReleaseVerified','personaAcceptanceVerified']) assert.equal(result[field], false);
});

test('missing state, accidental reinitialization, changed inventory and wrong target cannot open a gate', t => {
  const f = fixture(t);
  const missing = new Map(f.options.bindings);
  missing.delete(player);
  for (const override of [{ bindings: missing }, { initialize: true }, { file: f.options.file + '.missing' },
    { identity: { ...identity, environment: 'production' } }, { identity: { ...identity, runAttempt: '3' } },
    { identity: { ...identity, projectRef: configuration.environments.production.supabase.projectRef } },
    { key: randomBytes(32).toString('hex') }])
    assert.throws(() => openStagingController({ ...f.options, ...override }));
});

test('signed controller messages reject forged, stale, future, wrong-scope and replayed requests across restart', async t => {
  const f = fixture(t);
  for (const change of [{ callerIds: callerIds.slice(1) }, { environment: 'production' }, { runAttempt: '3' },
    { projectRef: 'c'.repeat(20) }, { sourceCommit: 'd'.repeat(40) }, { runId: '89' }, { schemaVersion: 2 },
    { issuedAt: new Date(f.now() - 31000).toISOString() }, { issuedAt: new Date(f.now() + 500).toISOString() }])
    assert.equal((await f.command('snapshot', change)).status, 403);
  const packet = f.packet('snapshot');
  assert.equal((await f.submit({ ...packet, signature: '0'.repeat(64) })).status, 403);
  assert.equal((await f.submit(packet)).status, 200);
  f.restart();
  assert.equal((await f.submit(packet)).status, 403);
  assert.equal((await f.dispatch('unknown')).status, 403);
});

test('a competing snapshot or changed checkpoint cannot authorize pause', async t => {
  const f = fixture(t);
  const old = await f.snapshot();
  const anchor = await f.snapshot();
  assert.equal((await f.command('pause', { anchor: old })).status, 403);
  for (const change of [a => { a.prior[0].enabled = false; }, a => { a.stored.readbackSha256 = '1'.repeat(64); },
    a => { a.stored.retentionUntil = new Date(f.now() - 1).toISOString(); }]) {
    const copy = structuredClone(anchor); change(copy);
    assert.equal((await f.command('pause', { anchor: copy })).status, 403);
    assert.equal((await f.dispatch(player)).status, 200);
  }
  assert.equal((await f.command('pause', { anchor })).status, 200);
  assert.equal((await f.dispatch(player)).status, 403);
});

test('probe signature binds origin, method, body, caller, attempt and restricted route', async t => {
  const f = fixture(t);
  const anchor = await f.pause();
  const post = (headers, body = 'approved', url = ordinary().url) => new Request(url, { method: 'POST', body, headers });
  const proof = f.headers();
  for (const [id, req] of [[player, post(proof, 'substituted')], ['web-staff-writes', post(f.headers())],
    ['edge-player-api', post(f.headers())], [player, post(f.headers('4'))], [player, post(f.headers(), 'approved', 'https://other.invalid/api/fixture')],
    [player, post(f.headers(), 'approved', ordinary().url + '?changed')], [player, new Request(ordinary().url, { headers: f.headers() })]])
    assert.equal((await f.dispatch(id, req)).status, 403);
  assert.equal((await f.dispatch(player, post(proof))).status, 403);
  const fresh = f.headers();
  assert.equal((await f.dispatch(player, post(fresh))).status, 200);
  f.restart();
  assert.equal((await f.dispatch(player, post(fresh))).status, 403);
  const stale = f.headers(); f.advance(31000);
  assert.equal((await f.dispatch(player, post(stale))).status, 403);
  assert.equal((await f.command('inspect', { anchor })).status, 200);
});

test('resume requires current inspection, exact checkpoint and fresh verification after the hold', async t => {
  const f = fixture(t);
  const anchor = await f.pause();
  const verifiedAt = new Date(f.now()).toISOString();
  const early = f.packet('resume', { anchor, verifiedAt });
  assert.equal((await f.submit(early)).status, 403);
  assert.equal((await f.command('inspect', { anchor })).status, 200);
  assert.equal((await f.submit(early)).status, 403);
  for (const change of [{ verifiedAt: new Date(f.now() - 1).toISOString() }, { anchor: { ...anchor, runAttempt: '9' } },
    { verifiedAt: new Date(f.now() + 1000).toISOString() }])
    assert.equal((await f.command('resume', { anchor, verifiedAt, ...change })).status, 403);
  assert.equal((await f.dispatch(player)).status, 403);
  assert.equal((await f.command('resume', { anchor, verifiedAt })).status, 200);
  assert.equal((await f.command('resume', { anchor, verifiedAt })).status, 403);
  assert.equal((await f.command('pause', { anchor })).status, 403);
  assert.equal((await f.dispatch(player)).status, 200);
});

test('a dead handler process leaves a durable in-flight lease, blocking a false drain after timeout and restart', async t => {
  const f = fixture(t);
  const { file, key } = f.options;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { openStagingController } from '${new URL('./staging-controller.mjs', import.meta.url).href}';
    const options = JSON.parse(await new Response(process.stdin).text());
    const bindings = new Map(options.ids.map(id => [id, { enabled: true, probeRoutes: ['POST /api/fixture'],
      isEnrolled: () => false, handle: () => process.exit(42) }]));
    await openStagingController({ ...options, bindings }).dispatch('business-worker', new Request(options.fixtureOrigin));
  `], { env: {}, timeout: 10000, input: JSON.stringify({ file, key, identity, fixtureOrigin, ids: callerIds }) });
  assert.equal(child.status, 42);
  const anchor = await f.snapshot();
  assert.equal((await f.command('pause', { anchor })).status, 503);
  f.restart();
  assert.equal((await f.dispatch(player)).status, 403);
  assert.equal((await f.command('inspect', { anchor })).status, 403);
  const { observation } = await (await f.command('snapshot')).json();
  assert.equal(observation.held, true);
  assert.equal(observation.callers.find(c => c.id === 'business-worker').inFlight, 1);
  assert.equal((await f.command('resume', { anchor, verifiedAt: new Date(f.now()).toISOString() })).status, 403);
});

test('probe activity invalidates old verification even after another clean inspection', async t => {
  const f = fixture(t);
  const anchor = await f.pause();
  const verifiedAt = new Date(f.now()).toISOString();
  f.advance(100);
  const probe = new Request(ordinary().url, { method: 'POST', body: 'approved', headers: f.headers() });
  assert.equal((await f.dispatch(player, probe)).status, 200);
  assert.equal((await f.command('inspect', { anchor })).status, 200);
  assert.equal((await f.command('resume', { anchor, verifiedAt })).status, 403);
  assert.equal((await f.command('resume', { anchor, verifiedAt: new Date(f.now()).toISOString() })).status, 200);
});

test('verification requires a new inspection in the same controller session', async t => {
  const f = fixture(t);
  const anchor = await f.pause();
  const inspect = () => f.command('inspect', { anchor });
  const resume = () => f.command('resume', { anchor, verifiedAt: new Date(f.now()).toISOString() });
  assert.equal((await inspect()).status, 200);
  f.advance(1);
  assert.equal((await resume()).status, 403, 'a pre-verification inspection cannot authorize resume');
  assert.equal((await inspect()).status, 200);
  f.advance(31000);
  assert.equal((await resume()).status, 403, 'an expired inspection cannot authorize resume');
  assert.equal((await inspect()).status, 200);
  f.restart();
  assert.equal((await resume()).status, 403, 'restart must invalidate the earlier inspection');
  assert.equal((await f.dispatch(player)).status, 403);
  assert.equal((await inspect()).status, 200);
  assert.equal((await resume()).status, 200);
  assert.equal((await f.dispatch(player)).status, 200);
});

test('only one immutable deployment may bind a held checkpoint, including after controller restart', async t => {
  const f = fixture(t);
  const bind = (anchor, changes) => f.command('bind-deployment', { anchor, deployment: { ...deployment, ...changes } });
  assert.equal((await bind(await f.snapshot())).status, 403);
  const anchor = await f.pause(false);
  const send = () => f.dispatch(player, new Request(ordinary().url, { method: 'POST', body: 'approved', headers: f.headers() }));
  assert.equal((await send()).status, 403);
  assert.equal((await f.command('inspect', { anchor })).status, 200);
  assert.equal((await f.command('resume', { anchor, verifiedAt: new Date(f.now()).toISOString() })).status, 403);
  for (const change of [{ projectId: 'other' }, { origin: fixtureOrigin + '/path' }, { origin: 'https://other.invalid' },
    { deploymentId: 'invalid' }, { extra: true }]) assert.equal((await bind(anchor, change)).status, 403);
  assert.equal((await bind({ ...anchor, runId: '2' })).status, 403);
  assert.equal((await bind(anchor)).status, 200);
  f.restart();
  for (const change of [{ origin: 'https://other.vercel.app' }, { deploymentId: 'dpl_other' }])
    assert.equal((await bind(anchor, change)).status, 403);
  assert.equal((await (await bind(anchor)).json()).observation.deploymentSha256, digest(deployment));
  assert.equal((await send()).status, 200);
});

test('recovery pins the qualified predecessor separately from the current checkpoint across restart', async t => {
  const predecessor = { sourceCommit: 'a'.repeat(40), releaseId: 'release-aaaaaaaaaaaa-0123456789abcdef',
    deploymentId: 'dpl_prior' };
  const f = fixture(t, { predecessor });
  const anchor = await f.pause(false);
  assert.equal(anchor.sourceCommit, identity.sourceCommit);
  assert.equal((await f.command('bind-deployment', { anchor, deployment })).status, 403);
  const response = await f.command('bind-deployment', { anchor,
    deployment: { ...deployment, deploymentId: predecessor.deploymentId } });
  assert.equal((await response.json()).observation.predecessorSha256, digest(predecessor));
  f.restart();
  assert.throws(() => openStagingController({ ...f.options, predecessor: undefined }));
  const send = commit => f.dispatch(player, new Request(ordinary().url, { method: 'POST', body: 'approved',
    headers: f.headers(identity.runAttempt, commit) }));
  assert.equal((await send(identity.sourceCommit)).status, 403);
  assert.equal((await send(predecessor.sourceCommit)).status, 200);
});
