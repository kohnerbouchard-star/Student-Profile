import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { readRetainedArchive,retainedArchive } from './archive.mjs';
import { attestBusinessCandidate } from './candidate.mjs';
import { prepareFixture, readArchivedFixture, readEmptyStage, readFixture, retireFixture, stagingTarget } from './fixture.mjs';

const repository = 'kohnerbouchard-star/Student-Profile';
const operationsRef = 'refs/heads/chore/staging-suffix-permission-preflight-20261126';
const approval = JSON.parse(readFileSync(new URL('./approval.json',import.meta.url),'utf8'));
const approvedWorkerSource = approval.workerSource;
export const finalScope = 'protected-clean-staging-scheduled-worker-proof';
const diagnosticSource = '2cbddb76ae12556859a70401ebf5c9277d66f293';
const diagnosticGraph = '902c7bc6284e99941ada3563c20570e6b98a3efdfde8789768dd02c71e6fcfe0';
const frozenFxDigest = '45c8c60056394f5f24fe110a38581c0cd69ba4af43808de02deb5a515da29d87';
const businessSecretName = 'STOCK_MARKET_RUNNER_SECRET';
const unitName = 'econovaria-staging-worker@';
const installRoot = '/opt/econovaria/worker-schedulers/staging';
const credentialRoot = '/etc/econovaria/worker-schedulers/staging';
const unitRoot = '/run/systemd/system';
const workerJobs = ['business-operating-periods', 'standard-fx-settlement'];
const [businessJob,fxJob] = workerJobs;
const businessWorkerUrl = `https://${stagingTarget}.supabase.co/functions/v1/business-operations-worker`;
const supabaseCli = '2.109.1';
const businessErrorCodes = new Set([
  'browser_business_operations_request_forbidden',
  'invalid_publishable_key',
  'publishable_key_bearer_prohibited',
  'legacy_runner_secret_forbidden',
  'invalid_internal_runner_signature',
  'stale_internal_runner_signature',
  'internal_runner_secret_not_configured',
  'internal_runner_replay_denied',
  'internal_runner_nonce_store_unavailable',
  'unauthorized_business_operations_worker',
  'business_operations_worker_secret_not_configured',
  'invalid_business_operations_worker_request',
  'missing_edge_runtime_config',
  'business_operating_period_batch_incomplete',
]);
export const workerIdentities = [
  { slug:'business-operations-worker',id:'c5ed814d-3541-47b3-bff6-7dbf31eea8f9' },
  { slug:'banking-fx-orchestrator',id:'2f445572-7333-42d3-ac0b-d38dbce7c3a1' },
];
export const workerDeployments = workerIdentities.map((identity,index) => ({ ...identity,
  version:approval.workers[index].version,ezbrDigest:approval.workers[index].ezbrDigest,
}));
const processingCounts = ['closedCount', 'appliedCount'];
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

function command(executable, args, cwd) {
  const run = spawnSync(executable, args, { cwd, encoding: 'utf8', timeout: 90_000, maxBuffer: 1024 * 1024 });
  if (run.status !== 0) throw new Error(`${executable} ${args[0]} failed`);
  return run.stdout.trim();
}

function sudo(...args) { return command('sudo', ['-n', ...args]); }

export function businessDeploymentArguments(checkout, target) {
  assert.equal(target,stagingTarget,'The staged Business deployment requires the exact clean project');
  return ['functions','deploy','business-operations-worker','--project-ref',target,
    '--workdir',join(checkout,'backend'),'--use-api','--no-verify-jwt','--yes'];
}

function deployBusinessWorker(environment, checkout) {
  assert.equal(command('supabase',['--version']),supabaseCli);
  const scratch = mkdtempSync(join(environment.RUNNER_TEMP,'task04-business-deployment-'));
  try {
    const result = spawnSync('supabase',businessDeploymentArguments(checkout,environment.TASK04_PROJECT_REF),{
      cwd:checkout, env:{ PATH:environment.PATH,HOME:scratch,SUPABASE_ACCESS_TOKEN:environment.STAGING_MANAGEMENT_TOKEN },
      stdio:['ignore','pipe','pipe'], timeout:180_000, maxBuffer:1024 * 1024,
    });
    if (result.status !== 0) throw new Error('The protected clean staging Business deployment failed');
  } finally {
    rmSync(scratch,{recursive:true,force:true});
  }
}

export function assertFinalPins(approved) {
  assert.equal(approved.schemaVersion,3);
  assert.equal(approved.scope,finalScope);
  assert.equal(approved.projectRef,stagingTarget);
  assert.equal(approved.pullRequest,1109);
  assert.equal(approved.temporaryBusinessSecret,true);
  assert.match(approved.workerSource ?? '',/^[a-f0-9]{40}$/u,'Pin the final fixed #1109 head');
  assert.notEqual(approved.workerSource,diagnosticSource,'The stage diagnostic source cannot qualify the final proof');
  assert.match(approved.businessCandidate.sourceGraphSha256 ?? '',/^[a-f0-9]{64}$/u,'Pin the final Business source graph');
  assert.notEqual(approved.businessCandidate.sourceGraphSha256,diagnosticGraph,'The stage diagnostic graph cannot qualify the final proof');
  assert.deepEqual(approved.workers.map(({slug,id})=>({slug,id})),workerIdentities);
  assert.ok(approved.workers.every(worker => Number.isSafeInteger(worker.version) && worker.version >= 11 &&
    /^[a-f0-9]{64}$/u.test(worker.ezbrDigest ?? '')),
  'Pin fresh Business and FX baseline versions and bundle digests after diagnostic recovery');
  assert.equal(approved.workers[1].ezbrDigest,frozenFxDigest,'The final proof requires the unchanged staged FX bundle');
  assert.equal(approved.businessCandidate.version,approved.workers[0].version+1);
  if (approved.businessCandidate.ezbrDigest !== undefined) {
    assert.match(approved.businessCandidate.ezbrDigest,/^[a-f0-9]{64}$/u);
    assert.notEqual(approved.businessCandidate.ezbrDigest,approved.workers[0].ezbrDigest);
  }
}

export function verifyApproval(environment) {
  assertFinalPins(approval);
  assert.equal(environment.GITHUB_ACTIONS, 'true');
  assert.equal(environment.GITHUB_EVENT_NAME, 'push');
  assert.equal(environment.GITHUB_REPOSITORY, repository);
  assert.equal(environment.GITHUB_REPOSITORY_ID, '1264495890');
  assert.equal(environment.GITHUB_ACTOR_ID, '287640607');
  assert.equal(environment.GITHUB_REF, operationsRef);
  assert.equal(environment.GITHUB_RUN_ATTEMPT, '1');
  assert.match(environment.GITHUB_RUN_ID ?? '', /^[1-9][0-9]*$/u);
  assert.match(environment.GITHUB_SHA ?? '', /^[0-9a-f]{40}$/u);
  assert.equal(environment.TASK04_REVIEWED_HEAD, environment.GITHUB_SHA);
  assert.equal(environment.TASK04_PROJECT_REF, stagingTarget);
  assert.equal(environment.TASK04_WORKER_SOURCE_SHA, approvedWorkerSource);
}

export function api(token, fetchImpl = fetch) {
  assert.match(token ?? '', /^[!-~]{21,8192}$/u);
  return async (path, { method = 'GET', body, rawResponse = false } = {}) => {
    if (rawResponse) {
      assert.equal(path, 'functions/business-operations-worker/body');
      assert.equal(method, 'GET');
      assert.equal(body, undefined);
    }
    const response = await fetchImpl(`https://api.supabase.com/v1/projects/${stagingTarget}/${path}`, {
      method, redirect: 'error', signal: AbortSignal.timeout(60_000),
      headers: { Authorization: `Bearer ${token}`, Accept: rawResponse ? 'multipart/form-data' : 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const problem = path === 'database/query' ? await response.text() : '';
      const details = problem.match(/TASK04_[A-Z0-9_]+/gu) ?? [];
      throw new Error(`Clean staging ${method} ${path} failed (${response.status}) ${[...new Set(details)].join('/')}`);
    }
    if (rawResponse) return response;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  };
}

export function qualificationManagement(request, fixture, tokenHash) {
  const readQueries = new Set([readEmptyStage(),readRetainedArchive()]);
  const writeQueries = new Set();
  if (fixture) {
    readQueries.add(readFixture(fixture));
    readQueries.add(readArchivedFixture(fixture));
    writeQueries.add(prepareFixture(fixture,tokenHash));
    writeQueries.add(retireFixture(fixture,tokenHash));
  }
  const readPaths = new Set([
    ...workerIdentities.map(({slug}) => `functions/${slug}`),
    'functions/business-operations-worker/body','api-keys?reveal=false','secrets',
  ]);
  return (path, options = {}) => {
    const { method='GET',body,rawResponse=false }=options;
    if (path==='database/query') {
      assert.ok(method==='POST' && !rawResponse && typeof body?.read_only==='boolean' &&
        (body.read_only ? readQueries : writeQueries).has(body.query),
      'The protected proof accepts only exact admitted or owned fixture SQL');
    } else if (path==='secrets' && method!=='GET') {
      assert.ok(!rawResponse && Array.isArray(body) && body.length===1);
      if (method==='POST') {
        assert.deepEqual(Object.keys(body[0]).sort(),['name','value']);
        assert.equal(body[0].name,businessSecretName);
        assert.ok(typeof body[0].value==='string' && /^[a-f0-9]{64}$/u.test(body[0].value),'Invalid temporary signer shape');
      } else assert.ok(method==='DELETE' && body[0]===businessSecretName);
    } else {
      assert.ok(method==='GET' && body===undefined && readPaths.has(path));
      assert.equal(rawResponse,path==='functions/business-operations-worker/body');
    }
    return request(path,options);
  };
}

async function sql(request, query, readOnly) {
  const rows = await request('database/query', { method: 'POST', body: { query, read_only: readOnly } });
  assert.equal(rows.length, 1);
  const value = rows[0].receipt;
  return typeof value === 'string' ? JSON.parse(value) : value;
}

export function attestWorkerGeneration(metadata, expected, minimum, maximum) {
  assert.equal(metadata.status, 'ACTIVE');
  assert.equal(metadata.verify_jwt, false);
  const { slug, id, version, ezbr_sha256: ezbrDigest } = metadata;
  assert.ok(Number.isSafeInteger(version) && version >= expected.version + minimum && version <= expected.version + maximum,
    'Unexpected clean staging worker generation');
  assert.ok(slug === expected.slug && id === expected.id && ezbrDigest === expected.ezbrDigest,
    'Served worker deployment differs from the audited staging artifact');
  return { slug, id, version, ezbrDigest };
}

async function attestWorkers(request, baseline, minimum = 0, maximum = minimum) {
  const values = [];
  for (const expected of baseline) {
    const metadata = await request(`functions/${expected.slug}`);
    values.push(attestWorkerGeneration(metadata, expected, minimum, maximum));
  }
  return values;
}

async function waitForSecretRollout(request, baseline, generation, signal) {
  const deadline = Date.now() + 60_000;
  do {
    const workers = await attestWorkers(request, baseline, generation - 1, generation);
    if (workers.every((worker, index) => worker.version === baseline[index].version + generation)) return workers;
    await sleep(3_000, undefined, { signal });
  } while (Date.now() < deadline);
  throw new Error('Clean staging worker generation did not reach the approved secret rollout');
}

export async function deployAndAttest({ request, before, deployWorker, attestCandidate, pause = sleep }) {
  assert.equal((await sql(request,readEmptyStage(),true))?.empty,true,'Business deployment requires the exact retained clean staging archive');
  await businessSecret(request,'assert-absent');
  await attestWorkers(request,before);

  await deployWorker();
  const deadline = Date.now() + 60_000;
  do {
    const metadata = await request('functions/business-operations-worker');
    if (metadata.version !== before[0].version) {
      const { sourceGraphSha256,sourceFileCount,...business } = await attestCandidate();
      const [fx] = await attestWorkers(request,before.slice(1));
      return { baseline:[business,fx],businessSource:{ sourceGraphSha256,sourceFileCount } };
    }
    attestWorkerGeneration(metadata,before[0],0,0);
    await pause(3_000);
  } while (Date.now() < deadline);
  throw new Error('The approved Business candidate generation was not observed in clean staging');
}

function task04BusinessRequest(url, { method, headers, signal, redirect }) {
  assert.equal(url,businessWorkerUrl,'The Business preflight requires the reviewed clean staging route');
  assert.equal(method,'POST');
  assert.equal(redirect,'error');
  return new Promise((resolve, reject) => {
    const request = httpsRequest(url, {
      method, headers:{ ...headers,'accept-encoding':'identity' }, signal, agent:false,
    }, (response) => {
      const status = response.statusCode;
      if (!Number.isSafeInteger(status) || status < 200 || status > 599 || (status >= 300 && status < 400)) {
        response.destroy();
        reject(new Error('The Business preflight rejected an unexpected transport response'));
        return;
      }
      const chunks = [];
      let bytes = 0;
      response.on('error', reject);
      response.on('data', (chunk) => {
        bytes += chunk.length;
        if (bytes > 4096) {
          response.destroy();
          reject(new Error('The Business preflight response exceeded its byte limit'));
        } else {
          chunks.push(chunk);
        }
      });
      response.on('end', () => {
        const body = status === 204 || status === 205 ? null : Buffer.concat(chunks);
        const value = response.headers['sb-request-id'];
        const requestId = typeof value==='string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(value);
        resolve(new Response(body, { status,headers:requestId?{'sb-request-id':value}:{} }));
      });
    });
    request.on('error', reject);
    request.end();
  });
}

export async function observeBusinessPreflight(run, environment, transport = task04BusinessRequest) {
  let code = 'unclassified';
  let requestId = null;
  let requests = 0;
  const startedAt = new Date().toISOString();
  const receipt = await run({
    job:workerJobs[0],target:'staging',environment,
    fetchImpl:async (url,options) => {
      assert.equal(++requests,1,'The preflight sends a single signed Business request');
      const response = await transport(url,options);
      const requestHeader=response.headers.get('sb-request-id');
      if (requestHeader && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(requestHeader)) requestId=requestHeader;
      if (!response.ok) {
        try {
          const candidate = (await response.clone().json())?.error?.code;
          if (businessErrorCodes.has(candidate)) code = candidate;
        } catch {}
      }
      return response;
    },
  });
  assert.equal(requests,1);
  if (receipt.ok && receipt.status===200) {
    assert.ok(Object.keys(receipt.counts).length > 0 && Object.values(receipt.counts).every(count => count === 0),
      'Authenticated no-game Business preflight encountered processing work');
    return { result:'authenticated-empty',status:200,counts:receipt.counts,requestId,startedAt,finishedAt:new Date().toISOString() };
  }
  const result=receipt.status===401 && code==='invalid_internal_runner_signature'?'signature-rejected':'unexpected-response';
  return { result,status:receipt.status,code,requestId,startedAt,finishedAt:new Date().toISOString() };
}

export async function preflightBusiness(run, environment, transport = task04BusinessRequest) {
  const receipt=await observeBusinessPreflight(run,environment,transport);
  if(receipt.result!=='authenticated-empty') {
    throw new Error(`Authenticated no-game Business preflight failed (HTTP ${receipt.status}; ${receipt.code})`);
  }
  return { status:receipt.status,counts:receipt.counts };
}

export async function preflightFx(run, fxToken) {
  const receipt = await run({
    job:fxJob,target:'staging',environment:{ ECONOVARIA_FX_SCHEDULER_TOKEN:fxToken },
  });
  if (!receipt.ok || receipt.status !== 200) {
    throw new Error(`Authenticated pre-due FX preflight failed (HTTP ${receipt.status})`);
  }
  assert.ok(Object.keys(receipt.counts).length > 0 && Object.values(receipt.counts).every(count => count === 0),
    'Authenticated pre-due FX preflight encountered processing work');
  return { status:receipt.status, counts:receipt.counts };
}

async function businessSecret(request, mode, ownedDigest) {
  const rows = await request('secrets');
  assert.ok(Array.isArray(rows));
  const matches = rows.filter(({ name }) => name === businessSecretName);
  assert(matches.length <= 1);
  if (mode === 'assert-absent') {
    assert.equal(matches.length, 0, 'Business signer already exists; preserve it and supply its approved staging credential.');
    return false;
  }
  if (matches.length === 0) return false;
  assert.ok(typeof matches[0].value === 'string' &&
    (matches[0].value === ownedDigest || digest(matches[0].value) === ownedDigest),
    'The configured staging signing credential does not match the approved or temporary input.');
  return true;
}

function assertNativeRunner() {
  assert.equal(process.platform, 'linux');
  assert.equal(command('ps', ['-p','1','-o','comm=']), 'systemd');
  assert.ok(Number(command('systemctl', ['--version']).match(/^systemd (\d+)/u)?.[1]) >= 247);
  assert.equal(process.version,'v22.23.1');
}

function installTimers(source, scratch, credentials) {
  assert.equal(command('git',['rev-parse','HEAD'],source), approvedWorkerSource);
  const archive = join(scratch, 'worker-source.tar');
  command('git',['archive','--output',archive,approvedWorkerSource,'scripts','ops/worker-schedulers'],source);
  sudo('install','-d','-m','0755',join(installRoot,'node/bin'),join(installRoot,'release'));
  sudo('install','-m','0755',process.execPath,join(installRoot,'node/bin/node'));
  sudo('tar','-xf',archive,'--directory',join(installRoot,'release'),'--no-same-owner','--no-same-permissions');
  sudo('install','-d','-m','0700',credentialRoot);
  for (const [job, contents] of Object.entries(credentials)) {
    const credentialFile = join(scratch, `${job}.env`);
    writeFileSync(credentialFile, contents, { mode: 0o600, flag: 'wx' });
    sudo('install','-m','0600',credentialFile,join(credentialRoot,`${job}.env`));
    rmSync(credentialFile);
  }
  for (const extension of ['service','timer']) {
    const unitFile = `${unitName}.${extension}`;
    sudo('install','-m','0644',join(installRoot,'release/ops/worker-schedulers/systemd',unitFile),join(unitRoot,unitFile));
  }
  sudo('systemd-analyze','verify',join(unitRoot,`${unitName}.service`),join(unitRoot,`${unitName}.timer`));
  sudo('systemctl','daemon-reload');
}

function stopTimers() {
  const timers = workerJobs.map(job => `${unitName}${job}.timer`);
  const services = workerJobs.map(job => `${unitName}${job}.service`);
  sudo('systemctl','stop',...timers);
  sudo('systemctl','stop',...services);
  for (const unit of [...timers,...services]) {
    assert.ok(['inactive','failed'].includes(sudo('systemctl','show','-p','ActiveState','--value',unit)));
  }
}

async function stopAndDrainTimer(job, signal) {
  const timer = `${unitName}${job}.timer`;
  const service = `${unitName}${job}.service`;
  sudo('systemctl','stop',timer);
  assert.equal(sudo('systemctl','show','-p','ActiveState','--value',timer),'inactive');
  const deadline = Date.now() + 55_000;
  do {
    const state = sudo('systemctl','show','-p','ActiveState','--value',service);
    if (state === 'inactive') return;
    assert.notEqual(state,'failed',`The ${job} service failed before it drained`);
    await sleep(1_000,undefined,{ signal });
  } while (Date.now() < deadline);
  throw new Error(`Timed out draining the ${job} service`);
}

function removeTimerFiles() {
  sudo('rm','-rf','--',installRoot,credentialRoot);
  sudo('rm','-f','--',join(unitRoot,`${unitName}.service`),join(unitRoot,`${unitName}.timer`));
  sudo('systemctl','daemon-reload');
}

export function summarizeJournal(lines, job, countKey, startedAt) {
  const byInvocation = new Map();
  const failures = [];
  for (const line of lines.split('\n').filter(Boolean)) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    const id = event._SYSTEMD_INVOCATION_ID;
    const time = Number(event.__REALTIME_TIMESTAMP) / 1000;
    if (typeof id !== 'string' || !Number.isFinite(time) || time < startedAt || typeof event.MESSAGE !== 'string') continue;
    let message;
    try { message = JSON.parse(event.MESSAGE); } catch { continue; }
    if (message?.ok === false) {
      if ((message.job !== undefined && message.job !== job) ||
        (message.target !== undefined && message.target !== 'staging')) continue;
      const status = Number.isInteger(message.status) && message.status >= 100 && message.status <= 599 ? message.status : null;
      failures.push({ time, status });
      continue;
    }
    if (!message) continue;
    if (message.job !== job || message.target !== 'staging' || message.ok !== true) continue;
    const processed = message.counts?.[countKey];
    assert.ok(Number.isSafeInteger(processed) && processed >= 0);
    assert.equal(message.counts.failedCount, 0);
    assert(!byInvocation.has(id), 'A timer invocation logged multiple receipts');
    byInvocation.set(id, { time, processed });
  }
  return { ticks:[...byInvocation.values()].sort((a,b) => a.time-b.time), failures:failures.slice(-4) };
}

function receipts(job, startedAt) {
  const batch = summarizeJournal(sudo('journalctl','--unit',`${unitName}${job}.service`,
    '--since',`@${Math.floor(startedAt/1000)}`,'-o','json','-n','100','--no-pager'),
  job,processingCounts[workerJobs.indexOf(job)],startedAt);
  if (batch.failures.length > 0) {
    console.error(JSON.stringify({ stage:'systemd-journal', job,
      successfulTicks:batch.ticks.length, failures:batch.failures }));
    throw new Error(`The ${job} staging timer reported a failed tick`);
  }
  return batch.ticks;
}

function validateIsolated(facts) {
  assert.equal(facts?.exclusive, true, 'An unexpected active game is present in clean staging.');
  assert.equal(facts?.cronDisabled, true, 'An unrelated staging Cron became active.');
  assert.deepEqual(facts?.paused, {
    state: 'paused', businessClaims: 0, businessCloses: 0, fxClaims: 0, fxCloses: 0, fxStatus: 'pending',
  });
}

function validatePending(facts) {
  validateIsolated(facts);
  assert.equal(facts.active.businessClaims, 0);
  assert.equal(facts.active.businessCloses, 0);
  assert.equal(facts.active.payrollRuns, 0);
  assert.equal(facts.active.fxClaims, 0);
  assert.equal(facts.active.fxCloses, 0);
  assert.equal(facts.active.fxStatus, 'pending');
  assert.ok(facts.active.heldFunding > 0);
}

export function validatePhaseFacts(facts, job) {
  validateIsolated(facts);
  assert.ok(workerJobs.includes(job));
  const businessProcessed = job === businessJob;
  const expectedBusinessCount = businessProcessed ? 1 : 0;
  assert.equal(facts.active.businessClaims, expectedBusinessCount);
  assert.equal(facts.active.businessCloses, expectedBusinessCount);
  assert.equal(facts.active.payrollRuns, expectedBusinessCount);
  assert.equal(facts.active.advancedClock, businessProcessed);
  assert.equal(facts.active.fxClaims, 1);
  assert.equal(facts.active.fxCloses, 1);
  assert.equal(facts.active.fxStatus, 'settled');
  assert.ok(facts.active.fxJournalLines >= 2);
  assert.equal(facts.active.heldFunding, 0);
}

export function validatePhaseReceipts(ticks) {
  assert.ok(ticks.length >= 2,'A scheduled worker must run on at least two minute boundaries');
  assert.equal(ticks[0].processed,1);
  assert.ok(ticks.slice(1).every(tick => tick.processed === 0));
  assert.ok(ticks.slice(1).every((tick,index) =>
    Math.floor(tick.time/60_000) > Math.floor(ticks[index].time/60_000)),
  'The receipts did not arrive on distinct UTC minute ticks.');
}

async function proveTimer(job, read, signal) {
  const startedAt = Date.now();
  sudo('systemctl','start',`${unitName}${job}.timer`);
  let first;
  let ticks;
  do {
    await sleep(10_000,undefined,{ signal });
    ticks = receipts(job,startedAt);
    const facts = await read();
    validateIsolated(facts);
    if (!first && ticks.length > 0) {
      validatePhaseFacts(facts,job);
      first = facts;
    }
    if (Date.now()-startedAt > 190_000) throw new Error(`Timed out waiting for two autonomous ${job} timer ticks`);
  } while (ticks.length < 2);
  await stopAndDrainTimer(job,signal);
  ticks = receipts(job,startedAt);
  validatePhaseReceipts(ticks);
  const after = await read();
  validatePhaseFacts(after,job);
  assert.deepEqual(after,first,'A repeat tick changed the fixture receipts or funding');
  return { ticks,database:after };
}

function recoveryPath(environment) {
  return join(environment.RUNNER_TEMP,`task04-recovery-${environment.GITHUB_RUN_ID}.json`);
}

async function retire(request, fixture, tokenHash) {
  const cleanup = await sql(request,retireFixture(fixture,tokenHash),false);
  assert.deepEqual(cleanup,{ fixturesArchived:true,temporaryVerifierAbsent:true,unreleasedFixtureFunding:0 });
  assert.equal((await sql(request,readRetainedArchive(),true))?.retainedArchivePreserved,true,
    'The prior protected Task 04 archive must remain intact');
  return { ...cleanup,retainedArchiveRun:retainedArchive.runId };
}

async function removeBusinessSecret(request, ownedDigest) {
  if (!(await businessSecret(request,'assert-matches',ownedDigest))) return false;
  await request('secrets',{ method:'DELETE', body:[businessSecretName] });
  await businessSecret(request,'assert-absent');
  return true;
}

async function restoreBusinessSigner(request, baseline, ownedDigest) {
  const removed = await removeBusinessSecret(request,ownedDigest);
  const current = await attestWorkers(request,baseline,0,2);
  const workers = removed || current.some((worker,index) => worker.version!==baseline[index].version)
    ? await waitForSecretRollout(request,baseline,2)
    : current;
  await businessSecret(request,'assert-absent');
  return workers;
}

function assertRecoveryBaseline(baseline) {
  assert.ok(Array.isArray(baseline) && baseline.length===2);
  const [business,fx] = baseline;
  assert.deepEqual(fx,workerDeployments[1]);
  assert.deepEqual({slug:business.slug,id:business.id},workerIdentities[0]);
  assert.equal(business.version,approval.businessCandidate.version);
  assert.match(business.ezbrDigest,/^[a-f0-9]{64}$/u);
  assert.notEqual(business.ezbrDigest,workerDeployments[0].ezbrDigest);
  if (approval.businessCandidate.ezbrDigest !== undefined) assert.equal(business.ezbrDigest,approval.businessCandidate.ezbrDigest);
}

async function recover(environment) {
  verifyApproval(environment);
  const path = recoveryPath(environment);
  const transport = api(environment.STAGING_MANAGEMENT_TOKEN);
  if (!existsSync(path)) {
    const request = qualificationManagement(transport);
    await businessSecret(request,'assert-absent');
    assert.equal((await sql(request,readRetainedArchive(),true))?.retainedArchivePreserved,true);
    return { status:'NO_RECOVERY_REQUIRED',temporaryBusinessSecretAbsent:true,retainedArchivePreserved:true };
  }
  const state = JSON.parse(readFileSync(path,'utf8'));
  assert.equal(state.operationsHead,environment.GITHUB_SHA);
  assert.equal(state.projectRef,stagingTarget);
  assert.equal(state.runId,environment.GITHUB_RUN_ID);
  assert.equal(state.sourceCommit,approvedWorkerSource);
  assert.match(state.tokenHash ?? '', /^[0-9a-f]{64}$/u);
  assertRecoveryBaseline(state.baseline);
  const request = qualificationManagement(transport,state.fixture,state.tokenHash);
  const operations = [];
  if (existsSync(join(unitRoot,`${unitName}.timer`))) {
    try { stopTimers(); } catch { operations.push('timer-stop'); }
  }
  try { removeTimerFiles(); } catch { operations.push('timer-files'); }
  try { await retire(request,state.fixture,state.tokenHash); } catch { operations.push('fixture-retirement'); }
  if (state.temporaryBusinessDigest !== null) {
    assert.match(state.temporaryBusinessDigest ?? '', /^[0-9a-f]{64}$/u);
    try { await restoreBusinessSigner(request,state.baseline,state.temporaryBusinessDigest); }
    catch { operations.push('temporary-business-credential'); }
  }
  if (operations.length > 0) throw new Error(`Qualification cleanup requires operator inspection (${operations.join(', ')})`);
  rmSync(path);
  return { status:'RECOVERED',projectRef:stagingTarget };
}

async function qualify(environment) {
  verifyApproval(environment);
  assertNativeRunner();
  const workerCheckout = resolve(environment.TASK04_WORKER_CHECKOUT ?? '');
  assert.equal(command('git',['rev-parse','HEAD'],workerCheckout),approvedWorkerSource);
  assert.equal(command('git',['status','--porcelain','--untracked-files=all'],workerCheckout),'');
  assert.equal(environment.TASK04_TEMPORARY_BUSINESS_SECRET,'true');
  assert.ok(!environment.TASK04_STAGING_BUSINESS_SECRET && !environment.STAGING_DATABASE_URL);
  const businessRunnerSecret = randomBytes(32).toString('hex');
  const businessDigest = digest(businessRunnerSecret);
  const fxToken = randomBytes(32).toString('hex');
  const tokenHash = digest(fxToken);
  const fixture = Object.fromEntries(['staff','auth','active','paused'].map(key => [key,randomUUID()]));
  const files = [installRoot,credentialRoot,join(unitRoot,`${unitName}.service`),join(unitRoot,`${unitName}.timer`)];
  assert(files.every(path => !existsSync(path)), 'The qualification VM already has scheduler files.');
  const recovery = recoveryPath(environment);
  assert.ok(!existsSync(recovery),'A prior qualification recovery record exists');
  const request = qualificationManagement(api(environment.STAGING_MANAGEMENT_TOKEN),fixture,tokenHash);
  const keys = await request('api-keys?reveal=false');
  const published = keys.filter(({type,name,disabled})=>type==='publishable' && name==='default' && disabled!==true);
  assert.equal(published.length,1);
  const publishable = published[0].api_key;
  assert.ok(/^sb_publishable_[a-z0-9_-]+$/iu.test(publishable ?? ''),'Clean staging publishable key is invalid');
  const { runEconomyWorkerTick } = await import(pathToFileURL(join(workerCheckout,'scripts/run-economy-worker-tick.mjs')));
  const { baseline,businessSource } = await deployAndAttest({
    request,before:workerDeployments,
    deployWorker:() => deployBusinessWorker(environment,workerCheckout),
    attestCandidate:() => attestBusinessCandidate(request,workerCheckout,approval),
  });
  assertRecoveryBaseline(baseline);
  console.error(JSON.stringify({stage:'business-candidate-deployed-and-attested',projectRef:stagingTarget,
    sourceCommit:approvedWorkerSource,businessSource,workerBaselines:baseline}));
  const businessEnvironment = {
    SUPABASE_PUBLISHABLE_KEY:publishable,
    [businessSecretName]:businessRunnerSecret,
  };
  const scratch = mkdtempSync(join(environment.RUNNER_TEMP,'task04-systemd-'));
  const recoveryState = { operationsHead:environment.GITHUB_SHA,projectRef:stagingTarget,
    runId:environment.GITHUB_RUN_ID,sourceCommit:approvedWorkerSource,baseline,fixture,tokenHash,temporaryBusinessDigest:null };
  writeFileSync(recovery,JSON.stringify(recoveryState),{ mode:0o600,flag:'wx' });
  let businessSet = false;
  let preparing = false;
  let installing = false;
  let starting = false;
  let results;
  const failures = [];
  const cancel = new AbortController();
  for (const name of ['SIGINT','SIGTERM']) process.once(name, () => cancel.abort());

  try {
    assert.equal((await sql(request,readEmptyStage(),true))?.empty,true,'Business preflight requires exclusive clean staging');
    await businessSecret(request,'assert-absent');
    recoveryState.temporaryBusinessDigest = businessDigest;
    const update = join(scratch,'recovery.json');
    writeFileSync(update,JSON.stringify(recoveryState),{ mode:0o600,flag:'wx' });
    renameSync(update,recovery);
    businessSet = true;
    await request('secrets',{ method:'POST', body:[{ name:businessSecretName,value:businessRunnerSecret }] });
    const attestation = await waitForSecretRollout(request,baseline,1,cancel.signal);
    assert.equal(await businessSecret(request,'assert-matches',businessDigest),true);
    assert.equal((await sql(request,readEmptyStage(),true))?.empty,true,'Business preflight requires zero active games');
    const businessPreflight = await preflightBusiness(runEconomyWorkerTick,businessEnvironment);
    assert.equal((await sql(request,readEmptyStage(),true))?.empty,true,'Business preflight preserved empty staging');
    console.error(JSON.stringify({ stage:'no-game-business-preflight', status:businessPreflight.status }));

    preparing = true;
    const fixtureStatus = await sql(request,prepareFixture(fixture,tokenHash),false);
    assert.equal(fixtureStatus?.prepared,true);
    const due = Date.parse(fixtureStatus.dueAt);
    assert(due > Date.now() + 120_000 && due < Date.now() + 71 * 60_000, 'Staging FX fixture is outside its approved real-time window.');
    const read = () => sql(request,readFixture(fixture),true);
    const beforeFxPreflight = await read();
    validatePending(beforeFxPreflight);
    const fxPreflight = await preflightFx(runEconomyWorkerTick,fxToken);
    assert.deepEqual(await read(),beforeFxPreflight,'The pre-due FX preflight changed fixture state');
    console.error(JSON.stringify({ stage:'pre-due-fx-preflight', status:fxPreflight.status }));

    installing = true;
    installTimers(workerCheckout,scratch,{
      'business-operating-periods': `SUPABASE_PUBLISHABLE_KEY=${publishable}\n${businessSecretName}=${businessRunnerSecret}\n`,
      'standard-fx-settlement': `ECONOVARIA_FX_SCHEDULER_TOKEN=${fxToken}\n`,
    });

    while (Date.now() < due) {
      validatePending(await read());
      await sleep(Math.min(30_000,Math.max(0,due-Date.now())),undefined,{ signal:cancel.signal });
    }
    validatePending(await read());
    starting = true;
    const fx = await proveTimer(fxJob,read,cancel.signal);
    const business = await proveTimer(businessJob,read,cancel.signal);
    starting = false;
    assert.ok(business.ticks[0].time > fx.ticks.at(-1).time);
    assert.deepEqual(await attestWorkers(request,baseline,1),attestation);
    results = { workerBaselines:baseline,workers:attestation,businessSource,businessPreflight,fxPreflight,
      dueAt:fixtureStatus.dueAt,scheduledOrder:[fxJob,businessJob],scheduledTicks:[business.ticks,fx.ticks],
      fxDatabase:fx.database,database:business.database };
  } finally {
    if (starting) {
      try { stopTimers(); } catch { failures.push('timer-stop'); }
    }
    if (installing) {
      try { removeTimerFiles(); } catch { failures.push('timer-files'); }
    }
    if (preparing) {
      try {
        const cleanup = await retire(request,fixture,tokenHash);
        if (results) {
          const { games,...exclusivity } = await sql(request,readArchivedFixture(fixture),true);
          assert.deepEqual(exclusivity,{ stageArchived:true,cronDisabled:true,temporaryVerifierAbsent:true });
          assert.equal(games?.active?.id,fixture.active);
          assert.equal(games?.active?.businessCloses,1);
          assert.equal(games?.active?.fxStatus,'settled');
          assert.equal(games?.paused?.id,fixture.paused);
          assert.equal(games?.paused?.businessCloses,0);
          assert.equal(games?.paused?.fxStatus,'cancelled');
          const due = Date.parse(results.dueAt);
          for (const {createdAt,archivedAt} of Object.values(games)) {
            assert.ok(Date.parse(createdAt) < due && Date.parse(archivedAt) >= due);
          }
          results.cleanup = { ...cleanup,archivedGames:games };
        }
      } catch { failures.push('fixture-retirement'); }
    }
    if (businessSet) {
      try {
        const workers = await restoreBusinessSigner(request,baseline,businessDigest);
        if (results?.cleanup) {
          results.cleanup.temporaryBusinessSecretAbsent = true;
          results.cleanup.workerGenerations = workers;
        }
      } catch { failures.push('temporary-business-credential'); }
    }
    rmSync(scratch,{ recursive:true,force:true });
    if (failures.length > 0) throw new Error(`Qualification cleanup requires operator inspection (${failures.join(', ')})`);
    rmSync(recovery);
  }

  return { status:'PASS',projectRef:stagingTarget,sourceCommit:approvedWorkerSource,runId:environment.GITHUB_RUN_ID,...results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    assert.ok(args.length===1 && ['qualify','recover'].includes(args[0]),'Only the integrated final proof or its recovery is approved');
    const operation = args[0]==='qualify' ? qualify : recover;
    const result = await operation(process.env);
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(JSON.stringify({ status:'FAIL',message: error.message }));
    process.exitCode = 1;
  }
}
