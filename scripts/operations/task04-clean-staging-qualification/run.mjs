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
import { prepareFixture, readEmptyStage, readFixture, retireFixture, stagingTarget } from './fixture.mjs';

const repository = 'kohnerbouchard-star/Student-Profile';
const operationsRef = 'refs/heads/chore/staging-suffix-permission-preflight-20261126';
const approval = JSON.parse(readFileSync(new URL('./approval.json',import.meta.url),'utf8'));
const approvedWorkerSource = approval.workerSource;
export const diagnosticScope = 'protected-clean-staging-business-signature-diagnostic';
const scheduledScope = 'protected-clean-staging-scheduled-worker-proof';
const businessSecretName = 'STOCK_MARKET_RUNNER_SECRET';
const unitName = 'econovaria-staging-worker@';
const installRoot = '/opt/econovaria/worker-schedulers/staging';
const credentialRoot = '/etc/econovaria/worker-schedulers/staging';
const unitRoot = '/run/systemd/system';
const workerJobs = ['business-operating-periods', 'standard-fx-settlement'];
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

export function verifyApproval(environment) {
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

export function diagnosticManagement(request) {
  const readQueries = new Set([readEmptyStage(),readRetainedArchive()]);
  const readPaths = new Set([
    ...workerIdentities.map(({slug}) => `functions/${slug}`),
    'functions/business-operations-worker/body',
    'api-keys?reveal=false','secrets',
  ]);
  return (path, options = {}) => {
    const { method='GET',body,rawResponse=false }=options;
    if (path==='database/query') {
      assert.ok(method==='POST' && !rawResponse && body?.read_only===true && readQueries.has(body.query),
        'The diagnostic accepts only the exact stage and retained archive reads');
    } else if (path==='secrets' && method!=='GET') {
      assert.ok(!rawResponse && Array.isArray(body) && body.length===1);
      if (method==='POST') {
        assert.deepEqual(Object.keys(body[0]).sort(),['name','value']);
        assert.equal(body[0].name,businessSecretName);
        assert.ok(typeof body[0].value==='string' && /^[0-9a-f]{64}$/u.test(body[0].value),'Invalid diagnostic signer shape');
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

async function holdCandidate(request, checkout) {
  const business = await attestBusinessCandidate(request,checkout,approval);
  const { sourceGraphSha256,sourceFileCount,...baseline } = business;
  const [fx] = await attestWorkers(request,workerDeployments.slice(1));
  return { baseline:[baseline,fx],businessSource:{ sourceGraphSha256,sourceFileCount } };
}

async function deploy(environment, request = api(environment.STAGING_MANAGEMENT_TOKEN)) {
  verifyApproval(environment);
  const checkout = resolve(environment.TASK04_WORKER_CHECKOUT ?? '');
  assert.equal(command('git',['rev-parse','HEAD'],checkout),approvedWorkerSource);
  assert.equal(command('git',['status','--porcelain','--untracked-files=all'],checkout),'');
  assert.equal((await sql(request,readEmptyStage(),true))?.empty,true,'Business deployment requires the exact retained clean staging archive');
  await businessSecret(request,'assert-absent');
  await attestWorkers(request,workerDeployments);

  deployBusinessWorker(environment,checkout);
  const deadline = Date.now() + 60_000;
  do {
    const metadata = await request('functions/business-operations-worker');
    if (metadata.version !== workerDeployments[0].version) {
      const proof = await holdCandidate(request,checkout);
      return { status:'CANDIDATE_DEPLOYED_AND_ATTESTED',projectRef:stagingTarget,sourceCommit:approvedWorkerSource,...proof };
    }
    attestWorkerGeneration(metadata,workerDeployments[0],0,0);
    await sleep(3_000);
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
      assert.equal(++requests,1,'The Business diagnostic sends a single signed request');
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

function installTimers(source, scratch, credentials) {
  assert.equal(process.platform, 'linux');
  assert.equal(command('ps', ['-p','1','-o','comm=']), 'systemd');
  assert.ok(Number(command('systemctl', ['--version']).match(/^systemd (\d+)/u)?.[1]) >= 247);
  assert.equal(command('git',['rev-parse','HEAD'],source), approvedWorkerSource);
  assert.equal(process.version,'v22.23.1');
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
  const units = workerJobs.flatMap(job => [`${unitName}${job}.timer`,`${unitName}${job}.service`]);
  sudo('systemctl','stop',...units);
  for (const unit of units) {
    assert.ok(['inactive','failed'].includes(sudo('systemctl','show','-p','ActiveState','--value',unit)));
  }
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

function receipts(startedAt) {
  const batches = workerJobs.map((job,index) => summarizeJournal(sudo('journalctl','--unit',`${unitName}${job}.service`,
    '--since',`@${Math.floor(startedAt/1000)}`,'-o','json','-n','100','--no-pager'),job,processingCounts[index],startedAt));
  if (batches.some(batch => batch.failures.length > 0)) {
    const jobs = Object.fromEntries(workerJobs.map((job,index) => [job,{
      successfulTicks:batches[index].ticks.length, failures:batches[index].failures,
    }]));
    console.error(JSON.stringify({ stage:'systemd-journal', jobs }));
    throw new Error('A staging worker timer reported a failed tick');
  }
  return batches.map(batch => batch.ticks);
}

function validateIsolated(facts) {
  assert.equal(facts?.exclusive, true, 'An unexpected active game is present in clean staging.');
  assert.equal(facts?.cronDisabled, true, 'An unrelated staging Cron became active.');
  assert.deepEqual(facts?.paused, {
    state: 'paused', businessClaims: 0, businessCloses: 0, fxClaims: 0, fxCloses: 0, fxStatus: 'pending',
  });
}

function validateSuccess(facts) {
  validateIsolated(facts);
  assert.equal(facts.active.businessCloses, 1);
  assert.equal(facts.active.payrollRuns, 1);
  assert.equal(facts.active.advancedClock, true);
  assert.equal(facts.active.fxCloses, 1);
  assert.equal(facts.active.fxStatus, 'settled');
  assert.ok(facts.active.fxJournalLines >= 2);
  assert.equal(facts.active.heldFunding, 0);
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
  if (await businessSecret(request,'assert-matches',ownedDigest)) {
    await request('secrets',{ method:'DELETE', body:[businessSecretName] });
    await businessSecret(request,'assert-absent');
    return true;
  }
  return false;
}

async function recover(environment) {
  verifyApproval(environment);
  const path = recoveryPath(environment);
  if (!existsSync(path)) return { status:'NO_RECOVERY_REQUIRED' };
  const state = JSON.parse(readFileSync(path,'utf8'));
  assert.equal(state.operationsHead,environment.GITHUB_SHA);
  assert.equal(state.projectRef,stagingTarget);
  assert.match(state.tokenHash ?? '', /^[0-9a-f]{64}$/u);
  const request = api(environment.STAGING_MANAGEMENT_TOKEN);
  const operations = [];
  if (existsSync(join(unitRoot,`${unitName}.timer`))) {
    try { stopTimers(); } catch { operations.push('timer-stop'); }
  }
  try { removeTimerFiles(); } catch { operations.push('timer-files'); }
  try { await retire(request,state.fixture,state.tokenHash); } catch { operations.push('fixture-retirement'); }
  if (state.temporaryBusinessDigest !== null) {
    assert.match(state.temporaryBusinessDigest ?? '', /^[0-9a-f]{64}$/u);
    try { await removeBusinessSecret(request,state.temporaryBusinessDigest); } catch { operations.push('temporary-business-credential'); }
  }
  if (operations.length > 0) throw new Error(`Qualification cleanup requires operator inspection (${operations.join(', ')})`);
  rmSync(path);
  return { status:'RECOVERED',projectRef:stagingTarget };
}

async function qualify(environment) {
  assert.equal(approval.scope,scheduledScope);
  verifyApproval(environment);
  const workerCheckout = resolve(environment.TASK04_WORKER_CHECKOUT ?? '');
  assert.equal(command('git',['rev-parse','HEAD'],workerCheckout),approvedWorkerSource);
  const temporaryBusiness = environment.TASK04_TEMPORARY_BUSINESS_SECRET === 'true';
  const businessRunnerSecret = temporaryBusiness ? randomBytes(32).toString('hex') : environment.TASK04_STAGING_BUSINESS_SECRET;
  assert.ok(/^[A-Za-z0-9_+/=-]{16,512}$/u.test(businessRunnerSecret ?? ''),'Business staging credential is invalid');
  if (temporaryBusiness) assert.ok(!environment.TASK04_STAGING_BUSINESS_SECRET);
  const businessDigest = digest(businessRunnerSecret);
  const fxToken = randomBytes(32).toString('hex');
  const tokenHash = digest(fxToken);
  const request = api(environment.STAGING_MANAGEMENT_TOKEN);
  const keys = await request('api-keys?reveal=false');
  const published = keys.filter(({type,name,disabled})=>type==='publishable' && name==='default' && disabled!==true);
  assert.equal(published.length,1);
  const publishable = published[0].api_key;
  assert.ok(/^sb_publishable_[a-z0-9_-]+$/iu.test(publishable ?? ''),'Clean staging publishable key is invalid');
  const { baseline,businessSource } = await holdCandidate(request,workerCheckout);
  const { runEconomyWorkerTick } = await import(pathToFileURL(join(workerCheckout,'scripts/run-economy-worker-tick.mjs')));
  const businessEnvironment = {
    SUPABASE_PUBLISHABLE_KEY:publishable,
    [businessSecretName]:businessRunnerSecret,
  };
  const fixture = Object.fromEntries(['staff','auth','active','paused'].map(key => [key,randomUUID()]));
  const files = [installRoot,credentialRoot,join(unitRoot,`${unitName}.service`),join(unitRoot,`${unitName}.timer`)];
  assert(files.every(path => !existsSync(path)), 'The qualification VM already has scheduler files.');
  const scratch = mkdtempSync(join(environment.RUNNER_TEMP,'task04-systemd-'));
  const recovery = recoveryPath(environment);
  const recoveryState = { operationsHead:environment.GITHUB_SHA,projectRef:stagingTarget,
    fixture,tokenHash,temporaryBusinessDigest:null };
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
    let attestation = baseline;
    if (temporaryBusiness) {
      await businessSecret(request,'assert-absent');
      recoveryState.temporaryBusinessDigest = businessDigest;
      const update = join(scratch,'recovery.json');
      writeFileSync(update,JSON.stringify(recoveryState),{ mode:0o600,flag:'wx' });
      renameSync(update,recovery);
      businessSet = true;
      await request('secrets',{ method:'POST', body:[{ name:businessSecretName,value:businessRunnerSecret }] });
      attestation = await waitForSecretRollout(request,baseline,1,cancel.signal);
    }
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

    installing = true;
    installTimers(workerCheckout,scratch,{
      'business-operating-periods': `SUPABASE_PUBLISHABLE_KEY=${publishable}\n${businessSecretName}=${businessRunnerSecret}\n`,
      'standard-fx-settlement': `ECONOVARIA_FX_SCHEDULER_TOKEN=${fxToken}\n`,
    });

    while (Date.now() < due) {
      validateIsolated(await sql(request,readFixture(fixture),true));
      await sleep(Math.min(30_000,Math.max(0,due-Date.now())),undefined,{ signal:cancel.signal });
    }
    const before = await sql(request,readFixture(fixture),true);
    validateIsolated(before);
    assert.equal(before.active.businessCloses,0);
    assert.equal(before.active.fxCloses,0);
    assert.equal(before.active.fxStatus,'pending');
    assert.ok(before.active.heldFunding > 0);
    const startedAt = Date.now();
    starting = true;
    sudo('systemctl','start',...workerJobs.map(job => `${unitName}${job}.timer`));
    let first;
    let batches;
    do {
      await sleep(10_000,undefined,{ signal:cancel.signal });
      batches = receipts(startedAt);
      const facts = await sql(request,readFixture(fixture),true);
      validateIsolated(facts);
      if (!first && batches.every(batch => batch.length > 0)) {
        validateSuccess(facts);
        first = facts;
      }
      if (Date.now()-startedAt > 190_000) throw new Error('Timed out waiting for two autonomous timer ticks.');
    } while (batches.some(batch => batch.length < 2));

    stopTimers();
    starting = false;
    for (const batch of batches) {
      assert.equal(batch[0].processed,1);
      assert.ok(batch.slice(1).every(tick => tick.processed===0));
      assert.ok(Math.floor(batch[1].time/60_000)>Math.floor(batch[0].time/60_000),
        'The receipts did not arrive on distinct UTC minute ticks.');
    }
    const after = await sql(request,readFixture(fixture),true);
    validateSuccess(after);
    assert.deepEqual(after,first);
    assert.deepEqual(await attestWorkers(request,baseline,temporaryBusiness ? 1 : 0),attestation);
    results = { workerBaselines:baseline,workers:attestation,businessSource,businessPreflight,
      dueAt:fixtureStatus.dueAt,scheduledTicks:batches,database:after };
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
        if (results) results.cleanup = cleanup;
      } catch { failures.push('fixture-retirement'); }
    }
    if (businessSet) {
      try {
        await removeBusinessSecret(request,businessDigest);
        if (results) {
          results.cleanup.temporaryBusinessSecretAbsent = true;
          results.cleanup.workerGenerations = await waitForSecretRollout(request,baseline,2);
        }
      } catch { failures.push('temporary-business-credential'); }
    }
    rmSync(scratch,{ recursive:true,force:true });
    if (failures.length > 0) throw new Error(`Qualification cleanup requires operator inspection (${failures.join(', ')})`);
    rmSync(recovery);
  }

  return { status:'PASS',projectRef:stagingTarget,sourceCommit:approvedWorkerSource,runId:environment.GITHUB_RUN_ID,...results };
}

function diagnosticRecoveryPath(environment) {
  return join(environment.RUNNER_TEMP,`task04-business-diagnostic-${environment.GITHUB_RUN_ID}.json`);
}

async function verifyDiagnosticStage(request) {
  assert.equal((await sql(request,readEmptyStage(),true))?.empty,true,
    'The Business diagnostic requires the exact retained archive and no active games or schedulers');
  assert.equal((await sql(request,readRetainedArchive(),true))?.retainedArchivePreserved,true,
    'The prior protected Task 04 archive must remain intact');
}

async function readDiagnosticCleanup(request, baseline, ownedDigest) {
  const removed = await removeBusinessSecret(request,ownedDigest);
  const current = await attestWorkers(request,baseline,0,2);
  const workerGenerations = removed || current.some((worker,index) => worker.version!==baseline[index].version)
    ? await waitForSecretRollout(request,baseline,2)
    : current;
  await businessSecret(request,'assert-absent');
  await verifyDiagnosticStage(request);
  return { temporaryBusinessSecretAbsent:true,retainedArchivePreserved:true,workerGenerations };
}

export async function observeWithDiagnosticSigner({ request, baseline, businessRunnerSecret, remember, forget, probe }) {
  const ownedDigest = digest(businessRunnerSecret);
  await verifyDiagnosticStage(request);
  await businessSecret(request,'assert-absent');
  remember(ownedDigest);
  let observation;
  let cleanup;
  let signerConfirmed = false;
  try {
    await request('secrets',{method:'POST',body:[{name:businessSecretName,value:businessRunnerSecret}]});
    signerConfirmed = true;
    const serving = await waitForSecretRollout(request,baseline,1);
    assert.equal(await businessSecret(request,'assert-matches',ownedDigest),true);
    await verifyDiagnosticStage(request);
    observation = await probe();
    await attestWorkers(request,baseline,1);
    observation = { ...observation,servingBusinessVersion:serving[0].version };
  } finally {
    cleanup = await readDiagnosticCleanup(request,baseline,ownedDigest);
    if (signerConfirmed) forget();
  }
  return { observation,cleanup };
}

async function diagnose(environment) {
  assert.equal(approval.scope,diagnosticScope);
  verifyApproval(environment);
  assert.equal(environment.TASK04_TEMPORARY_BUSINESS_SECRET,'true');
  assert.ok(!environment.TASK04_STAGING_BUSINESS_SECRET && !environment.STAGING_DATABASE_URL);
  const checkout = resolve(environment.TASK04_WORKER_CHECKOUT ?? '');
  const request = diagnosticManagement(api(environment.STAGING_MANAGEMENT_TOKEN));
  const path = diagnosticRecoveryPath(environment);
  assert.ok(!existsSync(path),'A prior signer recovery record exists');
  const keys = await request('api-keys?reveal=false');
  const published = keys.filter(({type,name,disabled})=>type==='publishable'&&name==='default'&&disabled!==true);
  assert.equal(published.length,1);
  const publishable = published[0].api_key;
  assert.ok(/^sb_publishable_[a-z0-9_-]+$/iu.test(publishable ?? ''),'Clean staging publishable key is invalid');
  const { baseline,businessSource } = await deploy(environment,request);
  const { runEconomyWorkerTick } = await import(pathToFileURL(join(checkout,'scripts/run-economy-worker-tick.mjs')));
  const businessRunnerSecret = randomBytes(32).toString('hex');
  const { observation,cleanup } = await observeWithDiagnosticSigner({
    request,baseline,businessRunnerSecret,
    remember: (temporaryBusinessDigest) => writeFileSync(path,JSON.stringify({ mode:'business-signature-diagnostic',
      operationsHead:environment.GITHUB_SHA,projectRef:stagingTarget,runId:environment.GITHUB_RUN_ID,baseline,temporaryBusinessDigest,
    }),{mode:0o600,flag:'wx'}),
    forget: () => rmSync(path),
    probe: () => observeBusinessPreflight(runEconomyWorkerTick,{
      SUPABASE_PUBLISHABLE_KEY:publishable,[businessSecretName]:businessRunnerSecret,
    }),
  });
  return { status:observation.result==='unexpected-response'?'DIAGNOSTIC_UNEXPECTED_RESPONSE':'DIAGNOSTIC_CAPTURED',
    projectRef:stagingTarget,sourceCommit:approvedWorkerSource,businessSource,observation,cleanup };
}

async function recoverDiagnostic(environment) {
  assert.equal(approval.scope,diagnosticScope);
  verifyApproval(environment);
  const request = diagnosticManagement(api(environment.STAGING_MANAGEMENT_TOKEN));
  const path = diagnosticRecoveryPath(environment);
  if (!existsSync(path)) {
    await businessSecret(request,'assert-absent');
    await verifyDiagnosticStage(request);
    return { status:'NO_DIAGNOSTIC_RECOVERY_REQUIRED',temporaryBusinessSecretAbsent:true,retainedArchivePreserved:true };
  }
  const record = JSON.parse(readFileSync(path,'utf8'));
  assert.equal(record.mode,'business-signature-diagnostic');
  assert.equal(record.operationsHead,environment.GITHUB_SHA);
  assert.equal(record.projectRef,stagingTarget);
  assert.equal(record.runId,environment.GITHUB_RUN_ID);
  assert.ok(typeof record.temporaryBusinessDigest==='string' && /^[0-9a-f]{64}$/u.test(record.temporaryBusinessDigest),
    'Invalid diagnostic signer recovery state');
  assert.ok(Array.isArray(record.baseline) && record.baseline.length===2);
  for (const [index,worker] of record.baseline.entries()) {
    assert.equal(worker.slug,workerIdentities[index].slug);
    assert.equal(worker.id,workerIdentities[index].id);
    assert.equal(worker.version,index===0?approval.businessCandidate.version:approval.workers[1].version);
    assert.match(worker.ezbrDigest,/^[0-9a-f]{64}$/u);
    if (index===1) assert.equal(worker.ezbrDigest,approval.workers[1].ezbrDigest);
  }
  const cleanup = await readDiagnosticCleanup(request,record.baseline,record.temporaryBusinessDigest);
  rmSync(path);
  return { status:'DIAGNOSTIC_RECOVERED',...cleanup };
}

async function hold(environment) {
  verifyApproval(environment);
  const checkout = resolve(environment.TASK04_WORKER_CHECKOUT ?? '');
  assert.equal(command('git',['rev-parse','HEAD'],checkout),approvedWorkerSource);
  const result = await holdCandidate(api(environment.STAGING_MANAGEMENT_TOKEN),checkout);
  return { status:'CANDIDATE_ATTESTED',projectRef:stagingTarget,sourceCommit:approvedWorkerSource,...result };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    let operation;
    if (approval.scope===diagnosticScope) {
      assert.ok(args.length===1 && ['diagnose','recover'].includes(args[0]),'Only diagnostic or signer recovery is approved');
      operation=args[0]==='diagnose'?diagnose:recoverDiagnostic;
    } else {
      assert.equal(approval.scope,scheduledScope);
      assert.ok(args.length===0 || (args.length===1 && ['deploy','hold','recover'].includes(args[0])));
      operation = { deploy, hold, recover }[args[0]] ?? qualify;
    }
    const result = await operation(process.env);
    console.log(JSON.stringify(result));
    if(result.status==='DIAGNOSTIC_UNEXPECTED_RESPONSE') process.exitCode=1;
  } catch (error) {
    console.error(JSON.stringify({ status:'FAIL',message: error.message }));
    process.exitCode = 1;
  }
}
