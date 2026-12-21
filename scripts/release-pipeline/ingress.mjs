// The ingress provider owns the fence. This client never infers a pause from
// idle traffic, cron flags, an acknowledgement, or a pre-release artifact.
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import { demand, digest, HASH, stable } from './common.mjs';
import { privateDirectory, storeObject } from './custody.mjs';
import { validateCallerEvidence } from './maintenance.mjs';

async function persist({ env, environment, target, checkpoint }) {
  return privateDirectory(async dir => {
    const file = path.join(dir, 'ingress.json');
    await writeFile(file, stable(checkpoint), { flag: 'wx', mode: 0o600 });
    return storeObject({ env, environment, target, file, purpose: 'maintenance' });
  });
}

export function createIngress({ env, target, manifest, predecessor, preparation = false, request = fetch, now = Date.now, save = persist }) {
  const environment = target.githubEnvironment;
  const projectRef = target.supabase.projectRef;
  const policy = target.maintenance;
  const identity = { environment, projectRef, releaseId: manifest.id, sourceCommit: manifest.source.commit,
    ...(preparation ? { protocol: 'database-preparation-v1' } : {}),
    runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT };
  const ids = [...policy.externalCallers].sort();
  const staging = configuration.environments.staging;
  demand(preparation === false || (preparation === true && environment === 'staging' && predecessor === undefined &&
    projectRef === staging.supabase.projectRef && digest(ids) === digest([...staging.maintenance.externalCallers].sort())),
  'INGRESS_PREPARATION', 'Database preparation requires the exact clean staging inventory without a predecessor.');
  let prepared;
  let anchor;
  let held = false;
  let resumed = false;
  let pinned;

  async function exchange(action, options = {}) {
    const origin = env.RELEASE_INGRESS_ORIGIN;
    const key = env.RELEASE_INGRESS_HMAC;
    demand(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/u.test(origin ?? '') && new URL(origin).origin === origin &&
      HASH.test(key ?? '') && environment === env.RELEASE_ENVIRONMENT && /^[1-9]\d*$/u.test(identity.runId ?? '') &&
      /^[1-9]\d*$/u.test(identity.runAttempt ?? ''), 'INGRESS_CONFIG', 'Protected ingress controller required.');
    const issued = now();
    const payload = { schemaVersion: 1, ...identity, action, nonce: randomUUID(), issuedAt: new Date(issued).toISOString(),
      callerIds: ids, ...options };
    const sign = (type, data) => createHmac('sha256', Buffer.from(key, 'hex')).update(type + '\n' + stable(data)).digest();
    const response = await request(origin + '/v1/release/callers', { method: 'POST', redirect: 'error',
      signal: AbortSignal.timeout(action === 'pause' ? policy.drainTimeoutMs : 30000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload, signature: sign('request', payload).toString('hex') }) });
    demand(response.ok, 'INGRESS_PROVIDER', 'Controller request failed.');
    const raw = await response.text();
    demand(raw.length <= 65536, 'INGRESS_SIZE', 'Caller response too large.');
    const { observation, signature } = JSON.parse(raw);
    demand(HASH.test(signature ?? '') && timingSafeEqual(sign('observation', observation), Buffer.from(signature, 'hex')) &&
      observation.requestSha256 === digest(payload) && observation.status === 'verified' &&
      observation.inventoryComplete === true && Object.entries(identity).every(([k, v]) => observation[k] === v) &&
      Date.parse(observation.observedAt) >= issued && Date.parse(observation.observedAt) <= now() &&
      Date.parse(observation.expiresAt) > now() && Date.parse(observation.expiresAt) <= now() + 3 * 3600000,
    'INGRESS_AUTH', 'Fresh attempt-bound provider observation required.');
    if (environment === 'staging') demand(observation.protocol === (preparation ? identity.protocol : 'bind-deployment-v1') &&
      observation.predecessorSha256 === (predecessor ? digest(predecessor) : null),
    'INGRESS_PROTOCOL', 'Staging requires controller support for this exact deployment or recovery target.');
    const rows = observation.callers;
    demand(Array.isArray(rows) && rows.length === ids.length &&
      ids.every(id => rows.some(row => row.id === id && typeof row.enabled === 'boolean' &&
        Number.isSafeInteger(row.inFlight) && row.inFlight >= 0)),
    'INGRESS_INVENTORY', 'Caller inventory mismatch.');
    if (preparation) {
      const snapshot = action === 'snapshot';
      demand(rows.every(row => row.enabled === false && row.inFlight === 0 &&
        row.state === (snapshot ? 'disabled' : 'paused')) &&
        observation.deploymentSha256 === undefined && observation.fixtureOnly === false &&
        observation.held === !snapshot && observation.durableFence === !snapshot &&
        (!snapshot || observation.anchorSha256 === null),
      'INGRESS_PREPARATION', 'Preparation requires every caller disabled, idle and closed to probes.');
    }
    const flags = ids.map(id => ({ id, enabled: rows.find(row => row.id === id).enabled }));
    return { observation, flags, origin };
  }

  async function observe(action, verifiedAt, deployment) {
    const state = action === 'resume' ? 'resumed' : 'paused';
    const { observation, flags, origin } = await exchange(action, { anchor, ...(verifiedAt ? { verifiedAt } : {}),
      ...(deployment ? { deployment } : {}) });
    if (deployment || pinned) demand(observation.deploymentSha256 === digest(deployment ?? pinned),
      'INGRESS_DEPLOYMENT', 'The held deployment binding changed or was not acknowledged.');
    demand(observation.anchorSha256 === digest(anchor) &&
      (state === 'paused' ? flags.every(row => !row.enabled) && observation.fixtureOnly === !preparation &&
        observation.durableFence === true : digest(flags) === anchor.priorSha256 && observation.fixtureOnly === false &&
        Date.parse(observation.observedAt) >= Date.parse(verifiedAt)),
    'INGRESS_FENCE', 'Caller fence or original state did not verify.');
    const evidence = { ...identity, status: observation.status, inventoryComplete: true,
      observedAt: new Date(observation.observedAt).toISOString(), expiresAt: new Date(observation.expiresAt).toISOString(),
      callers: observation.callers.map(({ id, state: observed, inFlight }) => ({
        id, state: observed, inFlight, controlReference: origin + '/v1/observations/' + digest(observation) })) };
    validateCallerEvidence(evidence, { ...identity, policy, state, now: now() });
    return evidence;
  }
  return {
    async preflightPreparation() {
      demand(preparation && !anchor && !held, 'INGRESS_SEQUENCE', 'A fresh database preparation is required.');
      prepared = undefined;
      const { observation, flags } = await exchange('snapshot');
      prepared = digest(flags);
      return { status: 'verified', protocol: identity.protocol, priorSha256: prepared, snapshotSha256: digest(observation) };
    },
    async pause({ prior, onCheckpoint }) {
      demand(!anchor && !held, 'INGRESS_SEQUENCE', 'Caller pause already started.');
      if (preparation) demand(prepared && !prior, 'INGRESS_PREPARATION', 'A fresh preflight with no prior checkpoint is required.');
      const { observation, flags } = await exchange('snapshot');
      if (preparation) demand(prepared === digest(flags), 'INGRESS_PREPARATION', 'The disabled inventory changed.');
      if (observation.held === true) {
        demand(prior && observation.anchorSha256 === digest(prior) && flags.every(row => !row.enabled),
          'INGRESS_PRIOR', 'An existing fence requires its authenticated prior checkpoint.');
        anchor = prior;
      } else {
        demand(observation.held === false && (!prior || prior.priorSha256 === digest(flags)),
          'INGRESS_PRIOR', 'Caller states differ from their original snapshot.');
        const checkpoint = { ...identity, kind: 'release-caller-checkpoint', prior: flags,
          priorSha256: digest(flags), snapshotSha256: digest(observation) };
        const stored = await save({ env, environment, target, checkpoint });
        demand(stored.sha256 === digest(checkpoint) && stored.readbackSha256 === stored.sha256 &&
          Date.parse(stored.retentionUntil) > now(), 'INGRESS_CHECKPOINT', 'Locked caller readback required.');
        anchor = { ...checkpoint, stored };
      }
      await onCheckpoint(anchor);
      const evidence = await observe('pause');
      held = true;
      return evidence;
    },
    async bindDeployment({ deploymentId, origin, runtime }) {
      const expected = predecessor ?? { releaseId: manifest.id, sourceCommit: manifest.source.commit };
      demand(!preparation && environment === 'staging' && held && !resumed && !pinned &&
        typeof deploymentId === 'string' && typeof origin === 'string' &&
        /^dpl_[a-zA-Z0-9]+$/u.test(deploymentId) && /^https:\/\/[a-z0-9-]+\.vercel\.app$/u.test(origin) &&
        runtime?.status === 'verified' && runtime.deploymentId === deploymentId &&
        (predecessor ? runtime.scope === 'immutable-web-artifact-identity' && deploymentId === predecessor.deploymentId
          : runtime.published === false) &&
        runtime.deploymentUrl === origin && runtime.origin === origin && runtime.projectId === target.vercel.projectId &&
        runtime.target === target.vercel.target && runtime.releaseId === expected.releaseId &&
        [runtime, runtime.identityHealth].every(row => row?.status === 'verified' && row.environment === environment &&
          row.projectRef === projectRef && row.sourceCommit === expected.sourceCommit && row.origin === origin),
      'INGRESS_DEPLOYMENT', 'A held, verified immutable staging deployment is required.');
      const deployment = { deploymentId, origin, projectId: target.vercel.projectId };
      await observe('bind-deployment', undefined, deployment);
      pinned = deployment;
      return digest(deployment);
    },
    async check() {
      demand(held && !resumed, 'INGRESS_SEQUENCE', 'No current caller fence.');
      return observe('inspect');
    },
    async resume(verifiedAt) {
      demand(!preparation && held && !resumed && Date.parse(verifiedAt) <= now(), 'INGRESS_SEQUENCE', 'Verify release before resuming callers.');
      await observe('inspect');
      resumed = true;
      return { resumed: await observe('resume', verifiedAt) };
    },
  };
}
