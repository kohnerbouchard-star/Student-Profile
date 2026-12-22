// Local, single-host staging controller. No listener, deployment or provider
// credentials. Every protected handler must await all work before returning.
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { closeSync, lstatSync, openSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import { COMMIT, HASH, demand, digest, hash, sleep, stable } from './common.mjs';

const target = configuration.environments.staging;
const ids = [...target.maintenance.externalCallers].sort();
const probe = 'x-econovaria-release-probe';
const signature = 'x-econovaria-release-signature';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
const iso = ms => new Date(ms).toISOString();
const requireState = ok => demand(ok, 'CONTROLLER_STATE', 'Caller control cannot be established.');
const denied = () => new Response(null, { status: 403, headers: { 'cache-control': 'no-store' } });
const isRecent = (value, time) => typeof value === 'string' && Date.parse(value) <= time &&
  time - Date.parse(value) <= 30000 && iso(Date.parse(value)) === value;

export function openStagingController({ file, initialize = false, identity, key, bindings, predecessor, preparation = false,
  verifyPreparationAdmission, now = Date.now, wait = sleep, drainTimeoutMs = target.maintenance.drainTimeoutMs }) {
  requireState(identity.environment === 'staging' && identity.projectRef === target.supabase.projectRef &&
    COMMIT.test(identity.sourceCommit) && /^release-[a-f0-9]{12}-[a-f0-9]{16}$/u.test(identity.releaseId) &&
    identity.releaseId.startsWith('release-' + identity.sourceCommit.slice(0, 12) + '-') &&
    [identity.runId, identity.runAttempt].every(x => typeof x === 'string' && /^[1-9]\d*$/u.test(x)) &&
    typeof key === 'string' && HASH.test(key) &&
    Number.isSafeInteger(drainTimeoutMs) &&
    drainTimeoutMs > 0 && drainTimeoutMs <= target.maintenance.drainTimeoutMs);
  requireState(typeof preparation === 'boolean' && identity.protocol === undefined &&
    (preparation ? predecessor === undefined && typeof verifyPreparationAdmission === 'function'
      : verifyPreparationAdmission === undefined));
  const scope = Object.freeze({ ...identity, ...(preparation ? { protocol: 'database-preparation-v1' } : {}) });
  // An independently pinned predecessor is required for a recovery attempt.
  // The current source still owns every control request and the checkpoint.
  const previous = predecessor === undefined ? null : Object.freeze({ ...predecessor });
  if (previous) requireState(typeof previous.sourceCommit === 'string' && COMMIT.test(previous.sourceCommit) &&
    typeof previous.releaseId === 'string' && /^release-[a-f0-9]{12}-[a-f0-9]{16}$/u.test(previous.releaseId) &&
    previous.releaseId.startsWith('release-' + previous.sourceCommit.slice(0, 12) + '-') &&
    typeof previous.deploymentId === 'string' && /^dpl_[a-zA-Z0-9]+$/u.test(previous.deploymentId) &&
    Object.keys(previous).length === 3);
  const protocol = { protocol: scope.protocol ?? 'bind-deployment-v1', predecessorSha256: previous ? digest(previous) : null };
  // Holds and leases survive a restart. Authorization to resume does not.
  const session = randomUUID();
  const routes = new Map();
  requireState(bindings instanceof Map && bindings.size === ids.length);
  for (const id of ids) {
    const entry = bindings.get(id);
    requireState(typeof entry?.enabled === 'boolean' && typeof entry.handle === 'function');
    const persona = { 'web-player-writes': 'player', 'web-staff-writes': 'staff' }[id];
    if (preparation) requireState(entry.enabled === false);
    else if (persona) requireState(typeof entry.isEnrolled === 'function' &&
      Array.isArray(entry.probeRoutes) && entry.probeRoutes.length > 0 &&
      entry.probeRoutes.every(route => /^(GET|POST) \/api\/[a-z0-9/-]+$/u.test(route)));
    routes.set(id, { ...entry, persona, probeRoutes: new Set(preparation ? [] : entry.probeRoutes ?? []) });
  }
  const flags = ids.map(id => ({ id, enabled: routes.get(id).enabled }));
  const binding = digest({ scope, flags, ...protocol, keyDigest: hash(key),
    probes: ids.map(id => [...routes.get(id).probeRoutes].sort()) });
  const sign = (type, value) => createHmac('sha256', Buffer.from(key, 'hex')).update(type + '\n' + stable(value)).digest();
  const authenticate = (type, value, mac) => requireState(typeof mac === 'string' && HASH.test(mac) &&
    timingSafeEqual(Buffer.from(mac, 'hex'), sign(type, value)) && uuid.test(value.nonce) && isRecent(value.issuedAt, now()));

  // Initialization is exclusive. Losing the file must never recreate an open
  // gate on restart. Keep the database on a private, persistent local volume.
  if (initialize) closeSync(openSync(file, 'wx', 0o600));
  const stat = lstatSync(file);
  requireState(stat.isFile() && stat.nlink === 1 && (stat.mode & 0o077) === 0);
  const db = new DatabaseSync(file);
  const get = (sql, ...params) => db.prepare(sql).get(...params);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  const state = () => {
    const row = get('SELECT * FROM fence WHERE id=1');
    requireState(row?.binding === binding);
    return row;
  };
  const atomic = fn => {
    db.exec('BEGIN IMMEDIATE');
    try { const value = fn(); db.exec('COMMIT'); return value; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  try {
    db.exec('PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
    if (initialize) atomic(() => {
      db.exec(`CREATE TABLE fence(id INTEGER PRIMARY KEY CHECK(id=1), binding TEXT NOT NULL,
        phase TEXT NOT NULL CHECK(phase IN ('open','draining','held','resumed')),
        snapshot TEXT, anchor TEXT, deployment TEXT, heldAt INTEGER, inspectedAt INTEGER, inspector TEXT);
        CREATE TABLE nonces(nonce TEXT PRIMARY KEY, issued INTEGER NOT NULL);
        CREATE TABLE activity(lease TEXT PRIMARY KEY, caller TEXT NOT NULL);
        CREATE TABLE audit(sequence INTEGER PRIMARY KEY, at INTEGER NOT NULL, action TEXT NOT NULL, evidence TEXT NOT NULL);`);
      run("INSERT INTO fence(id,binding,phase) VALUES(1,?,'open')", binding);
    });
    state();
  } catch (error) { db.close(); throw error; }

  // Persist even rejected signed commands. An early resume must never become
  // valid merely because an inspection took place after the rejection.
  function consume(value) {
    run('DELETE FROM nonces WHERE issued < ?', now() - 60000);
    run('INSERT INTO nonces VALUES(?,?)', value.nonce, Date.parse(value.issuedAt));
  }
  const count = () => get('SELECT count(*) AS n FROM activity').n;
  function observe(payload, row) {
    const held = ['held', 'draining'].includes(row.phase);
    const time = now();
    const callers = flags.map(({ id, enabled }) => ({ id, enabled: enabled && !held,
      state: held ? 'paused' : preparation ? 'disabled' : 'resumed', inFlight: get('SELECT count(*) AS n FROM activity WHERE caller=?', id).n }));
    const observation = { ...scope, ...protocol, held, fixtureOnly: !preparation && row.phase === 'held', durableFence: held,
      ...(row.deployment ? { deploymentSha256: hash(row.deployment) } : {}),
      requestSha256: digest(payload), anchorSha256: row.anchor, inventoryComplete: true, status: 'verified',
      observedAt: iso(time), expiresAt: iso(time + 2 * 3600000), callers };
    run('INSERT INTO audit(at,action,evidence) VALUES(?,?,?)', time, payload.action, digest(observation));
    return observation;
  }
  function start(payload) {
    const row = state();
    requireState(payload.schemaVersion === 1 && payload.protocol === scope.protocol &&
      Object.entries(scope).every(([k,v]) => payload[k] === v) &&
      digest(payload.callerIds) === digest(ids));
    // A database preparation can only move an already-disabled inventory
    // into a durable hold. There is no fixture exception or resume action.
    if (preparation) requireState(['snapshot', 'pause', 'inspect'].includes(payload.action) &&
      !payload.deployment && !payload.verifiedAt && row.deployment === null && count() === 0 &&
      (payload.action !== 'snapshot' || row.phase === 'open'));
    if (payload.action === 'snapshot') {
      requireState(row.phase !== 'resumed');
      const observation = observe(payload, row);
      if (row.phase === 'open') run('UPDATE fence SET snapshot=?', digest(observation));
      return observation;
    }
    const { anchor } = payload;
    const anchorHash = digest(anchor);
    if (payload.action === 'pause') {
      if (row.phase === 'open') {
        const { stored, ...checkpoint } = anchor;
        requireState(row.snapshot && checkpoint.kind === 'release-caller-checkpoint' && checkpoint.protocol === scope.protocol &&
          Object.entries(scope).every(([k,v]) => checkpoint[k] === v) && checkpoint.snapshotSha256 === row.snapshot &&
          checkpoint.priorSha256 === digest(flags) && digest(checkpoint.prior) === digest(flags) &&
          stored.sha256 === digest(checkpoint) && stored.readbackSha256 === stored.sha256 &&
          Date.parse(stored.retentionUntil) > now());
        run("UPDATE fence SET phase='draining', anchor=?, snapshot=NULL", anchorHash);
      } else requireState(['draining','held'].includes(row.phase) && anchorHash === row.anchor);
      return null;
    }
    requireState(row.phase === 'held' && row.anchor === anchorHash && count() === 0);
    // The immutable URL is assigned after pause. Only the existing authenticated
    // control channel can bind it, once per held attempt. Never learn it from a probe.
    if (payload.action === 'bind-deployment') {
      const value = payload.deployment;
      requireState(value?.projectId === target.vercel.projectId &&
        /^dpl_[a-zA-Z0-9]+$/u.test(value.deploymentId) && typeof value.deploymentId === 'string' &&
        typeof value.origin === 'string' && /^https:\/\/[a-z0-9-]+\.vercel\.app$/u.test(value.origin) &&
        (!previous || previous.deploymentId === value.deploymentId) &&
        Object.keys(value).length === 3 && (!row.deployment || row.deployment === stable(value)));
      run('UPDATE fence SET deployment=?, heldAt=max(heldAt,?), inspectedAt=NULL, inspector=NULL', stable(value), now());
    } else if (payload.action === 'inspect') run('UPDATE fence SET inspectedAt=?, inspector=?', now(), session);
    else {
      const verifiedAt = Date.parse(payload.verifiedAt);
      requireState(payload.action === 'resume' && row.deployment && row.inspector === session && isRecent(payload.verifiedAt, now()) &&
        row.heldAt <= verifiedAt && verifiedAt <= row.inspectedAt && row.inspectedAt <= Date.parse(payload.issuedAt));
      run("UPDATE fence SET phase='resumed', inspectedAt=NULL, inspector=NULL");
    }
    return observe(payload, state());
  }

  async function boundedBytes(request, maximum) {
    const reader = request.body?.getReader();
    if (!reader) return Buffer.alloc(0);
    const parts = [];
    let size = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return Buffer.concat(parts, size);
        size += value.byteLength;
        if (size > maximum) {
          void reader.cancel().catch(() => {});
          requireState(false);
        }
        parts.push(value);
      }
    } finally { reader.releaseLock(); }
  }

  async function control(request) {
    try {
      requireState(request.method === 'POST' && new URL(request.url).pathname === '/v1/release/callers' &&
        request.headers.get('content-type') === 'application/json');
      const raw = (await boundedBytes(request, 65536)).toString('utf8');
      const { payload, signature: mac } = JSON.parse(raw);
      authenticate('request', payload, mac);
      atomic(() => consume(payload));
      const deadline = now() + drainTimeoutMs;
      if (preparation) requireState(await verifyPreparationAdmission() === true);
      let observation = atomic(() => start(payload));
      // Blocking new traffic and waiting for admitted work are separate
      // transactions. A timeout or process loss leaves the fence closed.
      while (!observation) {
        if (now() >= deadline) return new Response(null, { status: 503 });
        observation = atomic(() => {
          const row = state();
          requireState(row.anchor === digest(payload.anchor) && ['draining','held'].includes(row.phase));
          if (count()) return null;
          run("UPDATE fence SET phase='held', heldAt=?, inspectedAt=NULL, inspector=NULL", now());
          return observe(payload, state());
        });
        if (!observation) await wait(25);
      }
      return Response.json({ observation, signature: sign('observation', observation).toString('hex') },
        { headers: { 'cache-control': 'no-store' } });
    } catch { return denied(); }
  }

  async function dispatch(id, request) {
    const entry = routes.get(id);
    if (!entry || preparation) return denied();
    let lease;
    let clean;
    let fixtureRequest = false;
    try {
      const encoded = request.headers.get(probe);
      const mac = request.headers.get(signature);
      let proof;
      if (encoded !== null || mac !== null) {
        requireState(entry.persona && encoded && encoded.length < 4096 && mac);
        fixtureRequest = true;
        proof = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
        authenticate('probe', proof, mac);
        atomic(() => consume(proof));
        const url = new URL(request.url);
        requireState(proof.persona === entry.persona && proof.origin === url.origin &&
          !url.pathname.endsWith('/mfa/enroll') && !url.pathname.endsWith('/mfa/enroll/') &&
          proof.method === request.method && entry.probeRoutes.has(request.method + ' ' + url.pathname) &&
          proof.pathSha256 === hash(url.pathname + url.search) &&
          proof.sourceCommit === (previous?.sourceCommit ?? scope.sourceCommit) &&
          ['environment','runId','runAttempt'].every(k => proof[k] === scope[k]) &&
          proof.bodySha256 === hash(await boundedBytes(request.clone(), 1048576)));
      }
      const headers = new Headers(request.headers);
      headers.delete(probe); headers.delete(signature);
      clean = new Request(request, { headers });
      lease = atomic(() => {
        const row = state();
        if (proof) {
          const allowedOrigin = row.deployment && JSON.parse(row.deployment).origin;
          requireState(row.phase === 'held' && proof.origin === allowedOrigin && isRecent(proof.issuedAt, now()));
          run('UPDATE fence SET inspectedAt=NULL, inspector=NULL');
        } else requireState(['open','resumed'].includes(row.phase) && entry.enabled);
        const token = randomUUID();
        run('INSERT INTO activity VALUES(?,?)', token, id);
        return token;
      });
    } catch { return denied(); }
    try {
      // Principal resolution is a trusted server-side check. A signed header
      // alone never authenticates a game, account or session.
      if (fixtureRequest && await entry.isEnrolled(clean.clone(), entry.persona) !== true) return denied();
      return await entry.handle(clean);
    } finally {
      // Orphaned leases intentionally never expire into a false idle state.
      atomic(() => {
        requireState(run('DELETE FROM activity WHERE lease=? AND caller=?', lease, id).changes === 1);
        if (fixtureRequest) run('UPDATE fence SET heldAt=max(heldAt,?), inspectedAt=NULL, inspector=NULL', now());
      });
    }
  }
  return { control, dispatch, close: () => db.close() };
}
