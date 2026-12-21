import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import postgres from 'postgres';
import { web, worker } from './node-entry.mjs';
import { verifyClosed } from './inspect.mjs';
import { binding, signedFixture } from './fixture-identity.mjs';
import { runEconomyWorkerTick } from '../../run-economy-worker-tick.mjs';
import scheduler from '../../../ops/worker-schedulers/economy-workers-v1.json' with { type: 'json' };

const dir = process.env.PGHOST;
assert.match(dir, /^\/tmp\/stage-admit\.[A-Za-z0-9]+$/);
const rest = 'http://127.0.0.1:' + Number(process.env.PGRST_SERVER_PORT);
const clients = new Map();
function connect(username) {
  if (!clients.has(username)) {
    clients.set(username, postgres({ path: dir + '/.s.PGSQL.5432', username, database: 'postgres', max: 4 }));
  }
  return clients.get(username);
}
const owner = connect('postgres');
const observer = connect('admission_observer');
const producerConnection = caller => ({ sql: connect('admit_' + caller), binding });
const auth = { authorization: 'Bearer local-fixture' };
const files = name => readFile(dir + '/' + name, 'utf8').catch(error => {
  if (error.code === 'ENOENT') return '';
  throw error;
});
async function until(check) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (await check()) return;
    await delay(30);
  }
  throw Error('Fixture condition did not become true');
}

function jwt(role) {
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const payload = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ role, exp: Math.floor(Date.now() / 1000) + 60 });
  return payload + '.' + createHmac('sha256', process.env.PGRST_JWT_SECRET).update(payload).digest('base64url');
}
async function restStatus(route, options) {
  const response = await fetch(rest + route, options);
  await response.text();
  return response.status;
}
async function restDenied(route, options) {
  const response = await fetch(rest + route, options);
  assert.equal(response.status, 503);
  const { code } = await response.json();
  assert.equal(code, 'PT503', 'The installed hook must reject the request');
}
async function ready() {
  await until(async () => {
    try {
      const response = await fetch(rest + '/marker');
      assert.equal(response.status, 503);
      return (await response.json()).code === 'PT503';
    } catch (error) {
      if (error.cause?.code === 'ECONNREFUSED') return false;
      throw error;
    }
  });
}

let child;
async function edge() {
  child = spawn('deno', ['run', '--node-modules-dir=manual', '--allow-env', '--allow-net=127.0.0.1,unix:' + dir + '/.s.PGSQL.5432',
    '--allow-read', '--allow-write=' + dir, 'fixture-edge.mjs'], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PGHOST: dir, FIXTURE_BINDING: binding }
  });
  const [chunk] = await Promise.race([once(child.stdout, 'data'), once(child, 'exit').then(() => {
    throw Error('Deno listener exited before startup');
  })]);
  const port = Number(String(chunk).trim());
  assert.ok(port > 0);
  return 'http://127.0.0.1:' + port;
}
async function stopEdge() {
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = once(child, 'exit');
    child.kill('SIGKILL');
    await stopped;
  }
}

async function closedRest() {
  for (const role of ['anon', 'authenticated', 'service_role']) {
    const headers = { Authorization: 'Bearer ' + jwt(role), 'Content-Type': 'application/json' };
    for (const route of ['/marker', '/marker_view']) await restDenied(route, { headers });
    await restDenied('/marker', { method: 'POST', headers, body: '{"id":1}' });
    await restDenied('/rpc/work', { method: 'POST', headers, body: '{}' });
  }
  assert.deepEqual((await owner`select id from public.marker order by id`).map(row => row.id), [7]);
}

function launch(job, fetchImpl) {
  const environment = { SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture', STOCK_MARKET_RUNNER_SECRET: 'fixture-secret',
    ECONOVARIA_FX_SCHEDULER_TOKEN: '1'.repeat(64) };
  return worker(job, () => runEconomyWorkerTick({ job, target: 'staging', environment, fetchImpl }), producerConnection);
}
const jobs = { 'business-operating-periods': 'business-operations-worker', 'standard-fx-settlement': 'banking-fx-orchestrator' };

async function checkMigrationLedger() {
  const migration = connect('fixture_migration_reader');
  const rows = await migration.begin('read only', tx =>
    tx`select version, name from supabase_migrations.schema_migrations order by version`);
  assert.deepEqual(Array.from(rows), [
    { version: '1', name: 'first_fixture' }, { version: '2', name: 'second_fixture' }
  ]);
}

async function webFixture() {
  let loads = 0;
  const server = createServer((req, res) => {
    const caller = req.url === '/player' ? 'web-player-writes' : 'web-staff-writes';
    void web(caller, () => {
      loads++;
      return (request, response) => response.end('business');
    }, req, res, producerConnection);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    async check(open) {
      const before = loads;
      for (const path of ['/player', '/staff']) {
        const response = await fetch('http://127.0.0.1:' + server.address().port + path);
        assert.equal(response.status, open ? 200 : 503);
        await response.text();
      }
      assert.equal(loads - before, open ? 2 : 0);
    },
    close() { return new Promise(resolve => server.close(resolve)); }
  };
}

async function rehearse() {
  let address = await edge();
  assert.equal((await fetch(address, { headers: auth })).status, 503);
  assert.equal(await files('imports'), '');
  const signed = signedFixture(dir, observer);
  const webRoutes = await webFixture();
  try {
    await checkMigrationLedger();
    await verifyClosed(observer, binding);
    await assert.rejects(verifyClosed(owner, binding), /configuration or drain is unverified/);
    // Check ACL metadata only. Never exercise the additional grant.
    await owner`grant references (closed) on staging_admission.fence to "admit_web-player-writes"`;
    await assert.rejects(verifyClosed(observer, binding), /configuration or drain is unverified/);
    await owner`revoke references (closed) on staging_admission.fence from "admit_web-player-writes"`;
    await owner`alter role authenticator in database postgres reset pgrst.db_pre_request`;
    await assert.rejects(signed.client.preflightPreparation(), { code: 'INGRESS_PROVIDER' });
    await owner`alter role authenticator in database postgres set pgrst.db_pre_request = 'staging_admission.rest_check'`;
    await owner`alter role "admit_edge-classroom-api" nologin`;
    await assert.rejects(verifyClosed(observer, binding));
    await owner`alter role "admit_edge-classroom-api" login`;
    await webRoutes.check(false);
    // Positive controls. Only the disposable fixture owner opens the gate.
    await owner`update staging_admission.fence set closed=false`;
    await assert.rejects(signed.client.preflightPreparation(), { code: 'INGRESS_PROVIDER' });
    await webRoutes.check(true);
    assert.equal((await fetch(address)).status, 401);
    assert.equal(await (await fetch(address, { headers: auth })).text(), 'business');
    for (const role of ['anon', 'authenticated', 'service_role']) {
      assert.equal(await restStatus('/rpc/work', { headers: { Authorization: 'Bearer ' + jwt(role) } }), 200);
    }

    const headers = { Authorization: 'Bearer ' + jwt('authenticated'), 'Content-Type': 'application/json' };
    assert.equal(await restStatus('/marker', { method: 'POST', headers, body: '{"id":7}' }), 201);
    assert.equal(await restStatus('/marker_view', { headers }), 200);
    const app = connect('admit_standard-fx-worker');
    await assert.rejects(app`select staging_admission.close(${binding})`, { code: '42501' });
    await assert.rejects(app`select staging_admission.enter(${binding}, 'business-worker')`);
    const blocker = await owner.reserve();
    await blocker`select pg_advisory_lock(283606,1)`;
    const busyRest = restStatus('/rpc/busy');
    await until(async () => (await owner`select 1 from pg_locks where locktype='advisory' and classid=283606 and not granted`).length > 0);

    const completion = Promise.withResolvers();
    const active = Object.entries(jobs).map(([job, slug]) => launch(job, async (url, options) => {
      assert.equal(new URL(url).pathname, '/functions/v1/' + slug);
      assert.equal(options.method, 'POST');
      await completion.promise;
      const counts = Object.fromEntries(scheduler.jobs[job].receiptCounts.map(key => [key, 0]));
      return Response.json({ ok: true, ...counts });
    }));
    await until(async () => (await owner`select count(*)::int as n from staging_admission.activity`)[0].n === 2);
    await owner`select staging_admission.close(${binding})`;
    const barrier = verifyClosed(observer, binding).then(() => false, () => true);
    await until(async () => (await owner`select 1 from pg_locks where locktype='advisory' and classid=183606 and not granted`).length > 0);
    await blocker`select pg_advisory_unlock(283606,1)`;
    await blocker.release();
    assert.equal(await busyRest, 200);
    assert.equal(await barrier, true, 'Both producer leases must finish before qualification');
    await assert.rejects(signed.client.preflightPreparation(), { code: 'INGRESS_PROVIDER' });
    for (const job of Object.keys(jobs)) await assert.rejects(launch(job, assert.fail), /producer held/);
    completion.resolve();
    for (const receipt of await Promise.all(active)) assert.equal(receipt.ok, true);
    await verifyClosed(observer, binding);
    await assert.rejects(verifyClosed(observer, '0'.repeat(64)));

    await closedRest();
    await webRoutes.check(false);
    await signed.client.preflightPreparation();
    const held = await signed.client.pause({ onCheckpoint: async () => {} });
    assert.equal(held.callers.length, 26);
    assert.ok(held.callers.every(row => row.inFlight === 0 && row.state === 'paused'));
    signed.restart();
    assert.equal((await signed.client.check()).protocol, 'database-preparation-v1');

    await stopEdge();
    address = await edge();
    const before = await files('dispatches');
    assert.equal((await fetch(address, { headers: { ...auth, 'x-econovaria-release-probe': 'fixture' } })).status, 503);
    assert.equal(await files('imports'), 'import\n');
    assert.equal(await files('dispatches'), before);

    // Kill an admitted isolate mid-operation, then repeat denial and inspection.
    await owner`update staging_admission.fence set closed=false`;
    const abandoned = fetch(address + '/busy', { headers: auth }).catch(() => undefined);
    await until(async () => await files('dispatches') === before + 'hit\n');
    await owner`select staging_admission.close(${binding})`;
    await stopEdge();
    await abandoned;
    address = await edge();
    assert.equal((await fetch(address, { headers: auth })).status, 503);
    await assert.rejects(signed.client.check(), { code: 'INGRESS_PROVIDER' });
    console.log('PASS direct Deno, REST read/write/view/RPC, conflicting transaction, both scheduler producers, signed checkpoint and controller restart');
  } finally {
    signed.close();
    await webRoutes.close();
  }
}

try {
  if (process.argv[2] === '--store-unavailable') {
    const imports = await files('imports');
    assert.equal((await fetch(await edge(), { headers: auth })).status, 503);
    assert.equal(await files('imports'), imports);
    console.log('PASS store outage denies valid Edge request before business import');
  } else if (process.argv[2] === '--after-restart') {
    await ready();
    const [state] = await observer`select binding, closed from staging_admission.fence`;
    assert.equal(state.binding, binding);
    assert.equal(state.closed, true);
    assert.deepEqual((await observer`select principal from staging_admission.activity`).map(r => r.principal), ['admit_edge-player-api']);
    await assert.rejects(verifyClosed(observer, binding));
    assert.equal((await fetch(await edge(), { headers: auth })).status, 503);
    await closedRest();
    await checkMigrationLedger();
    console.log('PASS PostgreSQL and Edge restart, persistent fence and orphan, direct REST denial and separate fixture database connection');
  } else {
    await ready();
    await rehearse();
  }
} finally {
  await stopEdge();
  await Promise.all([...clients.values()].map(sql => sql.end({ timeout: 1 })));
}
