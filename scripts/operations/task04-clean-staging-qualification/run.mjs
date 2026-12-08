import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { prepareFixture, readFixture, retireFixture, stagingTarget } from './fixture.mjs';

const repository = 'kohnerbouchard-star/Student-Profile';
const operationsRef = 'refs/heads/chore/staging-suffix-permission-preflight-20261126';
const approvedWorkerSource = 'e165a0792da7eeba691e6f6f80279205f29b2582';
const businessSecretName = 'STOCK_MARKET_RUNNER_SECRET';
const unitName = 'econovaria-staging-worker@';
const installRoot = '/opt/econovaria/worker-schedulers/staging';
const credentialRoot = '/etc/econovaria/worker-schedulers/staging';
const unitRoot = '/run/systemd/system';
const workerJobs = ['business-operating-periods', 'standard-fx-settlement'];
export const workerDeployments = [
  { slug:'business-operations-worker',id:'c5ed814d-3541-47b3-bff6-7dbf31eea8f9',version:9,
    ezbrDigest:'9559d37f3598888f51abd4eb05d6e8616e69b9034d526b9b4278ebb7d1b809b2' },
  { slug:'banking-fx-orchestrator',id:'2f445572-7333-42d3-ac0b-d38dbce7c3a1',version:9,
    ezbrDigest:'45c8c60056394f5f24fe110a38581c0cd69ba4af43808de02deb5a515da29d87' },
];
const processingCounts = ['closedCount', 'appliedCount'];
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

function command(executable, args, cwd) {
  const run = spawnSync(executable, args, { cwd, encoding: 'utf8', timeout: 90_000, maxBuffer: 1024 * 1024 });
  if (run.status !== 0) throw new Error(`${executable} ${args[0]} failed`);
  return run.stdout.trim();
}

function sudo(...args) { return command('sudo', ['-n', ...args]); }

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

function api(token) {
  assert.match(token ?? '', /^[!-~]{21,8192}$/u);
  return async (path, { method = 'GET', body } = {}) => {
    const response = await fetch(`https://api.supabase.com/v1/projects/${stagingTarget}/${path}`, {
      method, redirect: 'error', signal: AbortSignal.timeout(60_000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const problem = path === 'database/query' ? await response.text() : '';
      const details = problem.match(/TASK04_[A-Z0-9_]+/gu) ?? [];
      throw new Error(`Clean staging ${method} ${path} failed (${response.status}) ${[...new Set(details)].join('/')}`);
    }
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  };
}

async function sql(request, query, readOnly) {
  const rows = await request('database/query', { method: 'POST', body: { query, read_only: readOnly } });
  assert.equal(rows.length, 1);
  const value = rows[0].receipt;
  return typeof value === 'string' ? JSON.parse(value) : value;
}

async function attestWorkers(request) {
  const values = [];
  for (const expected of workerDeployments) {
    const metadata = await request(`functions/${expected.slug}`);
    assert.equal(metadata.status, 'ACTIVE');
    assert.equal(metadata.verify_jwt, false);
    const actual = { slug:metadata.slug,id:metadata.id,version:metadata.version,ezbrDigest:metadata.ezbr_sha256 };
    assert.deepEqual(actual,expected,'Served worker deployment differs from the audited staging artifact');
    values.push(actual);
  }
  return values;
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

export function processJournal(lines, job, countKey, startedAt) {
  const byInvocation = new Map();
  for (const line of lines.split('\n').filter(Boolean)) {
    const event = JSON.parse(line);
    const id = event._SYSTEMD_INVOCATION_ID;
    const time = Number(event.__REALTIME_TIMESTAMP) / 1000;
    if (typeof id !== 'string' || !Number.isFinite(time) || time < startedAt || typeof event.MESSAGE !== 'string') continue;
    let message;
    try { message = JSON.parse(event.MESSAGE); } catch { continue; }
    if (message.ok === false) throw new Error(`The ${job} timer reported a failed tick`);
    if (message.job !== job || message.target !== 'staging' || message.ok !== true) continue;
    const processed = message.counts?.[countKey];
    assert.ok(Number.isSafeInteger(processed) && processed >= 0);
    assert.equal(message.counts.failedCount, 0);
    assert(!byInvocation.has(id), 'A timer invocation logged multiple receipts');
    byInvocation.set(id, { time, processed });
  }
  return [...byInvocation.values()].sort((a,b) => a.time-b.time);
}

function receipts(startedAt) {
  return workerJobs.map((job,index) => processJournal(sudo('journalctl','--unit',`${unitName}${job}.service`,
    '--since',`@${Math.floor(startedAt/1000)}`,'-o','json','-n','100','--no-pager'),job,processingCounts[index],startedAt));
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
  return cleanup;
}

async function removeBusinessSecret(request, ownedDigest) {
  if (await businessSecret(request,'assert-matches',ownedDigest)) {
    await request('secrets',{ method:'DELETE', body:[businessSecretName] });
    await businessSecret(request,'assert-absent');
  }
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
  verifyApproval(environment);
  const workerCheckout = resolve(environment.TASK04_WORKER_CHECKOUT ?? '');
  assert.equal(command('git',['rev-parse','HEAD'],workerCheckout),approvedWorkerSource);
  const temporaryBusiness = environment.TASK04_TEMPORARY_BUSINESS_SECRET === 'true';
  const businessRunnerSecret = temporaryBusiness ? randomBytes(32).toString('hex') : environment.TASK04_STAGING_BUSINESS_SECRET;
  assert.match(businessRunnerSecret ?? '', /^[A-Za-z0-9_+/=-]{16,512}$/u);
  if (temporaryBusiness) assert.ok(!environment.TASK04_STAGING_BUSINESS_SECRET);
  const businessDigest = digest(businessRunnerSecret);
  const fxToken = randomBytes(32).toString('hex');
  const tokenHash = digest(fxToken);
  const request = api(environment.STAGING_MANAGEMENT_TOKEN);
  const keys = await request('api-keys?reveal=false');
  const published = keys.filter(({type,name,disabled})=>type==='publishable' && name==='default' && disabled!==true);
  assert.equal(published.length,1);
  const publishable = published[0].api_key;
  assert.match(publishable ?? '', /^sb_publishable_[a-z0-9_-]+$/iu);
  const attestation = await attestWorkers(request);
  const fixture = Object.fromEntries(['staff','auth','active','paused'].map(key => [key,randomUUID()]));
  const files = [installRoot,credentialRoot,join(unitRoot,`${unitName}.service`),join(unitRoot,`${unitName}.timer`)];
  assert(files.every(path => !existsSync(path)), 'The qualification VM already has scheduler files.');
  const scratch = mkdtempSync(join(environment.RUNNER_TEMP,'task04-systemd-'));
  const recovery = recoveryPath(environment);
  writeFileSync(recovery,JSON.stringify({ operationsHead:environment.GITHUB_SHA,projectRef:stagingTarget,
    fixture,tokenHash,temporaryBusinessDigest:temporaryBusiness ? businessDigest : null }),{ mode:0o600,flag:'wx' });
  let businessSet = false;
  let preparing = false;
  let installing = false;
  let starting = false;
  let results;
  const failures = [];
  const cancel = new AbortController();
  for (const name of ['SIGINT','SIGTERM']) process.once(name, () => cancel.abort());

  try {
    preparing = true;
    const fixtureStatus = await sql(request,prepareFixture(fixture,tokenHash),false);
    assert.equal(fixtureStatus?.prepared,true);
    const due = Date.parse(fixtureStatus.dueAt);
    assert(due > Date.now() + 120_000 && due < Date.now() + 71 * 60_000, 'Staging FX fixture is outside its approved real-time window.');

    if (temporaryBusiness) {
      await businessSecret(request,'assert-absent');
      businessSet = true;
      await request('secrets',{ method:'POST', body:[{ name:businessSecretName,value:businessRunnerSecret }] });
    }
    assert.equal(await businessSecret(request,'assert-matches',businessDigest),true);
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
    assert.deepEqual(await attestWorkers(request),attestation);
    results = { workers:attestation, dueAt:fixtureStatus.dueAt, scheduledTicks:batches, database:after };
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
        if (results) results.cleanup.temporaryBusinessSecretAbsent = true;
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
    assert.ok(args.length===0 || (args.length===1 && args[0]==='recover'));
    const result = await (args.length===0 ? qualify(process.env) : recover(process.env));
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(JSON.stringify({ status:'FAIL',message: error.message }));
    process.exitCode = 1;
  }
}
