// Disposable fixture only. No sockets, live keys, provider calls or hosted
// artifacts. Use the same client, wire format and probe signer as the CLI.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import scheduler from '../../ops/worker-schedulers/economy-workers-v1.json' with { type: 'json' };
import { probeHeaders } from './acceptance.mjs';
import { demand, digest, hash, stable } from './common.mjs';
import { privateDirectory } from './custody.mjs';
import { createIngress } from './ingress.mjs';
import { openStagingController } from './staging-controller.mjs';

const target = configuration.environments.staging;
const fixtureOrigin = 'https://candidate-local.vercel.app';
const gameId = '00000000-0000-4000-8000-000000000001';
const paths = { player: '/api/player/players/me/game/dashboard', staff: '/api/admin/games/' + gameId + '/dashboard' };
const ids = target.maintenance.externalCallers;
const check = ok => demand(ok, 'INGRESS_REHEARSAL', 'Local ingress rehearsal did not verify.');

export async function rehearseIngress() {
  return privateDirectory(async dir => {
    const source = hash(randomBytes(32)).slice(0, 40);
    const manifest = { source: { commit: source }, id: 'release-' + source.slice(0, 12) + '-' + hash(source).slice(0, 16) };
    const env = { RELEASE_ENVIRONMENT: 'staging', GITHUB_RUN_ID: '1', GITHUB_RUN_ATTEMPT: '1',
      RELEASE_INGRESS_ORIGIN: 'https://controller.invalid', RELEASE_INGRESS_HMAC: randomBytes(32).toString('hex') };
    const identity = { environment: 'staging', projectRef: target.supabase.projectRef, releaseId: manifest.id,
      sourceCommit: source, runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT };
    const fixtures = { staff: randomBytes(32).toString('hex'), player: randomBytes(32).toString('hex') };
    const disabled = 'business-worker';
    const active = 'standard-fx-worker';
    const workers = { [disabled]: 'business-operating-periods', [active]: 'standard-fx-settlement' };
    check(Object.keys(scheduler.jobs).length === Object.keys(workers).length && scheduler.timezone === 'UTC');
    for (const [id, name] of Object.entries(workers)) {
      const job = scheduler.jobs[name];
      check(ids.includes(id) && job?.cron === '* * * * *' && ids.includes('edge-' + job.functionSlug));
    }
    const started = Promise.withResolvers();
    const finish = Promise.withResolvers();
    const draining = Promise.withResolvers();
    const bindings = new Map(ids.map(id => [id, {
      enabled: id !== disabled, probeRoutes: ['GET ' + paths[id === 'web-staff-writes' ? 'staff' : 'player']],
      isEnrolled: (request, persona) => request.headers.get('cookie') === 'fixture=' + fixtures[persona] &&
        (persona !== 'staff' || request.headers.get('x-econovaria-game-id') === gameId),
      handle: async request => {
        check(!request.headers.has('x-econovaria-release-probe') && !request.headers.has('x-econovaria-release-signature'));
        if (id === active && new URL(request.url).pathname === '/busy') {
          started.resolve(); await finish.promise;
        }
        return new Response(null, { status: 204 });
      },
    }]));
    const open = initialize => openStagingController({ file: path.join(dir, 'state.sqlite'), initialize,
      identity, key: env.RELEASE_INGRESS_HMAC, bindings,
      wait: async ms => { draining.resolve(); await new Promise(resolve => setTimeout(resolve, ms)); } });
    let controller = open(true);
    const send = (id, suffix = '/ordinary') => controller.dispatch(id, new Request(fixtureOrigin + suffix));
    const startClient = () => createIngress({ env, target, manifest,
      request: (url, init) => controller.control(new Request(url, init)),
      save: async ({ checkpoint }) => {
        const file = path.join(dir, 'checkpoint.json');
        await writeFile(file, stable(checkpoint), { flag: 'wx', mode: 0o600 });
        return { sha256: digest(checkpoint), readbackSha256: hash(await readFile(file)),
          retentionUntil: new Date(Date.now() + 3600000).toISOString() };
      } });
    try {
      check((await send(disabled)).status === 403);
      const current = send(active, '/busy');
      await Promise.race([started.promise, current.then(() => check(false))]);
      let client = startClient();
      let persisted;
      const paused = client.pause({ onCheckpoint: async checkpoint => {
        const receipt = path.join(dir, 'receipt.json');
        await writeFile(receipt, stable(checkpoint), { flag: 'wx', mode: 0o600 });
        persisted = receipt;
      } });
      await Promise.race([draining.promise, paused.then(() => check(false))]);
      check(persisted && (await send(active)).status === 403);
      finish.resolve();
      check((await current).status === 204);
      const hold = await paused;
      check(hold.callers.every(row => row.state === 'paused' && row.inFlight === 0));
      controller.close();
      controller = open(false);
      const prior = JSON.parse(await readFile(persisted, 'utf8'));
      let missingDenied = false;
      try { await startClient().pause({ onCheckpoint: async () => {} }); }
      catch (error) { missingDenied = error.code === 'INGRESS_PRIOR'; }
      check(missingDenied);
      client = startClient();
      await client.pause({ prior, onCheckpoint: async restored => check(digest(restored) === digest(prior)) });
      await client.check();
      const health = { status: 'verified', environment: 'staging', projectRef: identity.projectRef,
        sourceCommit: source, origin: fixtureOrigin };
      const runtime = { ...health, identityHealth: health, projectId: target.vercel.projectId, target: target.vercel.target,
        deploymentId: 'dpl_local', deploymentUrl: fixtureOrigin, releaseId: manifest.id, published: false };
      const deployment = { deploymentId: runtime.deploymentId, origin: fixtureOrigin, runtime };
      let wrongDenied = false;
      try { await client.bindDeployment({ ...deployment, origin: 'https://wrong.vercel.app' }); }
      catch (error) { wrongDenied = error.code === 'INGRESS_DEPLOYMENT'; }
      check(wrongDenied);
      await client.bindDeployment(deployment);
      controller.close();
      controller = open(false);
      await client.check();
      for (const id of ids) check((await send(id)).status === 403);
      for (const [persona, id] of [['player', 'web-player-writes'], ['staff', 'web-staff-writes']]) {
        const url = fixtureOrigin + paths[persona];
        const headers = () => probeHeaders({ env, origin: fixtureOrigin, persona, manifest, now: Date.now,
          request: { url: () => url, method: () => 'GET', postDataBuffer: () => null } });
        const invoke = (proof, principal, game = gameId) => controller.dispatch(id, new Request(url, {
          headers: { ...proof, cookie: 'fixture=' + principal, ...(persona === 'staff' ? { 'x-econovaria-game-id': game } : {}) } }));
        if (persona === 'staff') check((await invoke(headers(), fixtures.staff, 'wrong')).status === 403);
        check((await invoke(headers(), 'unenrolled')).status === 403);
        const proof = headers();
        check((await invoke(proof, fixtures[persona])).status === 204);
        check((await invoke(proof, fixtures[persona])).status === 403);
      }
      await client.resume(new Date().toISOString());
      for (const id of ids) check((await send(id)).status === (id === disabled ? 403 : 204));
      return { schemaVersion: 1, kind: 'local-staging-ingress-rehearsal', status: 'verified',
        inventorySha256: digest([...ids].sort()), callers: ids.length, heldAfterRestart: true, sameAttemptRecovery: true, missingCheckpointDenied: true,
        deploymentBoundAfterHold: true, bindingSurvivedRestart: true, wrongDeploymentDenied: true, wrongGameDenied: true,
        workerContracts: Object.keys(workers).length, drained: true, fixtureProbes: ['player', 'staff'], replayDenied: true, exactPriorStates: true,
        localOnly: true, liveTrafficControlled: false, hostedReleaseVerified: false, personaAcceptanceVerified: false };
    } finally { finish.resolve(); controller.close(); }
  });
}
