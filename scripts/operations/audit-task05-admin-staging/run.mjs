import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanStagingProject, previewAssetPath, qualifyAdminNotificationsStaging } from './fixture.mjs';
import { assertSessionPrerequisites,attestEdgeSource,edgeSourceDigest,reviewedEdgeSource } from './edge-artifact.mjs';
import { createAdminGenerationFence,createEdgeGenerationFence } from './generation.mjs';
import { createOriginLease, webOriginSetting } from './origin-lease.mjs';

const approvalBytes = readFileSync(new URL('approval.json', import.meta.url));
const approval = JSON.parse(approvalBytes);
const repository = 'kohnerbouchard-star/Student-Profile';
const repositoryId = 1264495890;
const ownerId = 287640607;
const stagingEnvironmentId = 18428073637;
const ref = 'refs/heads/chore/staging-suffix-permission-preflight-20261126';
const candidate = '90715d85ffb0a21f5ea7a47bae7d7aa4ef74274a';
const prefix = 'scripts/operations/audit-task05-admin-staging';
const reviewedFunctionId = '4a45fdc4-1769-4fce-b632-38c4c458453a';
const priorAdminBundle = 'd274217285e96de78671e28afec253d534257d0d36dfd1a201617b8c33929c08';
const reviewedWebFunctionId = '4d62b497-0e53-4bad-adb8-dd2c68710f16';
const priorWebBundle = 'a06433b0181792d3f9142d3b1f27234230a3b7a62059b5f6fa9c3af85b60a11d';
const previousOrigin = 'https://econovaria-staging-clean-9jqdtobbi-econovaria.vercel.app';
const previewOrigin = 'https://econovaria-staging-clean-rc79xd6aq-econovaria.vercel.app';
const allow = ['.github/workflows/audit-task05-protected-admin-staging.yml',
  ...['approval.json','edge-artifact.mjs','fixture.mjs','generation.mjs','qualification.test.mjs','run.mjs','source-graphs.json']
    .map(name => `${prefix}/${name}`)].sort();
const root = fileURLToPath(new URL('../../../', import.meta.url));
const source = resolve(root, '../reviewed-admin-source');
const webSource = resolve(root,'../reviewed-web-session-source');
const sourcePath = 'backend/supabase/functions/admin-api';
const hash = value => createHash('sha256').update(value).digest('hex');
const protectedInputs = ['STAGING_MANAGEMENT_TOKEN', 'STAGING_AUTH_SERVICE_ROLE_KEY', 'STAGING_VERCEL_DEPLOYMENT_ACCESS'];
let phase = 'admission';
let confirmedDeployment;
let confirmedWebDeployment;
let receiptAllowed = false;

function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, ...args], {encoding:'utf8', stdio:['ignore','pipe','pipe'], timeout:10_000}).trim();
}

function admit() {
  const env = process.env;
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const head = git(root, 'rev-parse', 'HEAD');
  assert.equal(env.GITHUB_ACTIONS, 'true');
  assert.equal(env.GITHUB_WORKFLOW, 'Audit Task 05 Protected Admin Staging');
  assert.equal(env.GITHUB_EVENT_NAME, 'push');
  assert.equal(env.GITHUB_REPOSITORY, repository);
  assert.equal(env.GITHUB_REPOSITORY_ID, String(repositoryId));
  assert.equal(env.GITHUB_ACTOR_ID, String(ownerId));
  assert.equal(env.GITHUB_REF, ref);
  assert.equal(env.GITHUB_SHA, head);
  assert.equal(env.GITHUB_RUN_ATTEMPT, '1');
  assert.match(env.GITHUB_RUN_ID, /^[1-9][0-9]*$/u);
  assert.equal(event.repository?.id, repositoryId);
  assert.equal(event.repository?.owner?.id, ownerId);
  assert.equal(event.sender?.id, ownerId);
  assert.equal(event.sender?.type, 'User');
  assert.equal(event.ref, ref);
  for (const flag of ['created','deleted','forced']) assert.equal(event[flag], false);
  assert.equal(event.after, head);
  assert.equal(event.before, git(root,'show','-s','--format=%P',head));
  assert.equal(event.before,approval.operationsBase);
  assert.deepEqual(git(root,'diff','--name-only',approval.operationsBase,head).split('\n').sort(), allow);
  for (const checkout of [root,source,webSource]) assert.equal(git(checkout,'status','--porcelain','--untracked-files=all'),'');
  assert.equal(approval.scope, 'clean-staging-admin-notifications-runtime-only');
  assert.equal(approval.projectRef, cleanStagingProject);
  assert.equal(approval.pullRequest, 1108);
  assert.equal(approval.candidate, candidate);
  assert.equal(approval.slug, 'admin-api');
  assert.equal(approval.jwtVerification, true);
  assert.equal(approval.functionId, reviewedFunctionId);
  assert.equal(approval.previousBundleSha256, priorAdminBundle);
  const { webSession } = approval;
  assert.equal(webSession.pullRequest,1117);
  assert.equal(webSession.slug,'web-session-api');
  assert.equal(webSession.jwtVerification,false);
  assert.equal(webSession.functionId,reviewedWebFunctionId);
  assert.equal(webSession.previousBundleSha256,priorWebBundle);
  for (const baseline of [approval.previousVersion,webSession.previousVersion]) {
    assert.ok(Number.isSafeInteger(baseline) && baseline >= 13,'An exact observed staging generation is required.');
  }
  assert.match(webSession.candidate,/^[0-9a-f]{40}$/u);
  assert.equal(git(webSource,'rev-parse','HEAD'),webSession.candidate);
  assert.equal(git(webSource,'rev-parse','HEAD^{tree}'),webSession.tree);
  assert.equal(edgeSourceDigest(reviewedEdgeSource(webSource,webSession.candidate,webSession.slug)),webSession.sourceGraphSha256);
  assert.match(readFileSync(join(webSource,'backend/supabase/config.toml'),'utf8'),
    /^\[functions\.web-session-api\]\r?\nverify_jwt = false$/mu);
  assert.equal(approval.preview.sourceCommit, candidate);
  assert.equal(approval.preview.projectRef, cleanStagingProject);
  assert.equal(approval.previousWebOrigin, previousOrigin);
  assert.equal(approval.preview.origin, previewOrigin);
  assert.equal(git(source, 'rev-parse', 'HEAD'), candidate);
  assert.equal(git(source, 'rev-parse', `${candidate}:${sourcePath}`), approval.adminSourceTree);
  assert.equal(hash(readFileSync(join(source, sourcePath, 'gameRoutes.ts'))), approval.dashboardSourceSha256);
  assert.equal(hash(readFileSync(join(source, 'package-lock.json'))), approval.lockfileSha256);
  assert.equal(hash(readFileSync(join(source, previewAssetPath.slice(1)))), approval.preview.servedArtifactSha256);
  assert.equal(edgeSourceDigest(reviewedEdgeSource(source,candidate,'admin-api')),approval.adminSourceGraphSha256);
  assert.match(readFileSync(join(source,'backend/supabase/config.toml'),'utf8'), /^\[functions\.admin-api\]\r?\nverify_jwt = true$/mu);
  return head;
}

async function verifyReview(head) {
  assert.ok(process.env.GH_TOKEN);
  for (const input of protectedInputs) assert.ok(!process.env[input]);
  const run = process.env.GITHUB_RUN_ID;
  const headers = {Authorization:`Bearer ${process.env.GH_TOKEN}`, Accept:'application/vnd.github+json'};
  const request = path => fetch(`https://api.github.com/repos/${repository}/${path}`,
    {headers, redirect:'error', signal:AbortSignal.timeout(10_000)});
  const response = await request(`actions/runs/${run}/approvals`);
  assert.equal(response.status, 200);
  const reviews = (await response.json()).filter(review => review.environments?.some(({id,name}) =>
    id === stagingEnvironmentId && name === 'staging'));
  assert.equal(reviews.length, 1);
  const [review] = reviews;
  assert.equal(review.state, 'approved');
  assert.equal(review.user?.id, ownerId);
  assert.equal(review.user?.type, 'User');
  assert.equal(review.comment, `audit-task05-admin-staging-v1 ${run} ${head} ${hash(approvalBytes)}`);
  for (const [number,sourceSha] of [[approval.pullRequest,candidate],[approval.webSession.pullRequest,approval.webSession.candidate]]) {
    const pr = await request(`pulls/${number}`);
    assert.equal(pr.status,200);
    const current = await pr.json();
    assert.equal(current.state,'open');
    assert.equal(current.base?.ref,'main');
    assert.equal(current.head?.repo?.id,repositoryId);
    assert.equal(current.head?.sha,sourceSha);
  }
  appendFileSync(process.env.GITHUB_OUTPUT,`reviewed_head=${head}\n`);
}

function createManagement(token) {
  const host = `https://api.supabase.com/v1/projects/${cleanStagingProject}`;
  return async (path, body) => {
    if (path === 'database/query') assert.ok(body && typeof body.query === 'string' && typeof body.read_only === 'boolean');
    else if (path === 'secrets') {
      if (body !== undefined) {
        assert.ok(Array.isArray(body) && body.length === 1 && body[0].name === webOriginSetting && typeof body[0].value === 'string');
      }
    } else {
      assert.ok(['functions/admin-api','functions/admin-api/body','functions/web-session-api',
        'functions/web-session-api/body','api-keys?reveal=true'].includes(path) && body === undefined);
    }
    const response = await fetch(`${host}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {Authorization:`Bearer ${token}`, Accept:path.endsWith('/body') ? 'multipart/form-data' : 'application/json',
        ...(body ? {'Content-Type':'application/json'} : {})},
      body: body ? JSON.stringify(body) : undefined, signal:AbortSignal.timeout(path === 'functions/admin-api' ? 8_000 : 90_000), redirect:'error',
    });
    if (!response.ok) {
      const summary = {provider: 'supabase-management', httpStatus: response.status};
      if (path === 'database/query') {
        const payload = await response.json().catch(() => null);
        const message = payload?.message ?? payload?.error?.message ?? payload?.error;
        if (typeof message === 'string') {
          summary.assertion = message.match(/\bTASK05_[A-Z0-9_]{4,80}\b/u)?.[0];
          summary.sqlstate = message.match(/\bSQLSTATE[ :]+([0-9A-Z]{5})\b/u)?.[1];
          summary.constraint = message.match(/constraint "([a-z0-9_]{4,80})"/u)?.[1];
        }
      }
      console.error(JSON.stringify(summary));
      throw new Error('Clean staging Management request failed.');
    }
    if (path.endsWith('/body')) return response;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  };
}

function stagingOriginLease(head, management) {
  const runId = process.env.GITHUB_RUN_ID;
  return createOriginLease({previousOrigin, previewOrigin, head, runId,
    receiptPath:join(process.env.RUNNER_TEMP, `audit-task05-web-origin-${runId}.json`),
    listSecrets:() => management('secrets'),
    setOriginValue:value => management('secrets', [{name:webOriginSetting, value}]),
    checkOptions:async origin => {
      const response = await fetch(`https://${cleanStagingProject}.supabase.co/functions/v1/web-session-api/login`, {
        method:'OPTIONS', headers:{origin, 'access-control-request-method':'POST'}, cache:'no-store',
        redirect:'error', signal:AbortSignal.timeout(5_000),
      });
      const allowed = response.headers.get('access-control-allow-origin');
      if (response.status === 204 && allowed === origin && response.headers.get('access-control-allow-credentials') === 'true') return true;
      if (response.status === 403 && !allowed) return false;
      return null;
    },
  });
}

function deployReviewedEdge(slug,checkout,token) {
  assert.ok((slug === 'admin-api' && checkout === source) || (slug === 'web-session-api' && checkout === webSource));
  try {
    const options = {cwd:checkout,env:{
      PATH:process.env.PATH, SUPABASE_ACCESS_TOKEN:token, SUPABASE_TELEMETRY_DISABLED:'1',
    },stdio:['ignore','pipe','pipe'],timeout:150_000,maxBuffer:1_000_000};
    assert.equal(execFileSync('supabase',['--version'],options).toString().trim(),'2.109.1');
    const command = ['functions','deploy',slug,'--project-ref',cleanStagingProject,'--workdir','backend','--use-api','--yes'];
    if (slug === 'web-session-api') command.push('--no-verify-jwt');
    execFileSync('supabase',command,options);
  } catch { throw new Error(`The reviewed clean staging ${slug} deployment failed.`); }
}

async function deployAndQualify(head) {
  assert.equal(process.env.AUDIT_REVIEWED_HEAD, head);
  assert.ok(!process.env.GH_TOKEN);
  receiptAllowed = true;
  const token = process.env.STAGING_MANAGEMENT_TOKEN;
  assert.match(token, /^[!-~]{21,512}$/u);
  const management = createManagement(token);
  const originLease = stagingOriginLease(head, management);
  const generations = createAdminGenerationFence({functionId:reviewedFunctionId,checkSourceConfig:true,
    readFunction:() => management('functions/admin-api')});
  const baseline = {version:approval.previousVersion,bundleSha256:priorAdminBundle};
  const leasedBaseline = {version:baseline.version + 1,bundleSha256:priorAdminBundle};
  const webGenerations = createEdgeGenerationFence({slug:'web-session-api',jwtVerification:false,checkSourceConfig:true,
    functionId:reviewedWebFunctionId,readFunction:() => management('functions/web-session-api')});
  const webBaseline = {version:approval.webSession.previousVersion,bundleSha256:priorWebBundle};
  let candidateWeb, leasedWeb;
  const executeSql = (query, read_only) => management('database/query',{query, read_only});
  function cleanStageJwt(key) {
    try {
      const claims = JSON.parse(Buffer.from(String(key).split('.')[1], 'base64url').toString('utf8'));
      return claims.ref === 'hyagywlfurjjscsfxhkr' && claims.role === 'service_role';
    } catch { return false; }
  }
  const savedServiceKey = process.env.STAGING_AUTH_SERVICE_ROLE_KEY;
  let serviceKey = cleanStageJwt(savedServiceKey) ? savedServiceKey : undefined;
  if (!serviceKey) {
    const published = await management('api-keys?reveal=true');
    const legacy = published.find(({name,disabled,api_key})=>name === 'service_role' && disabled!==true && cleanStageJwt(api_key));
    const modern = published.find(({name,disabled,type,api_key})=>name==='default' && disabled!==true &&
      type==='secret' && /^sb_secret_[a-zA-Z0-9_-]{10,200}$/u.test(api_key));
    serviceKey = legacy?.api_key ?? modern?.api_key;
  }
  assert.ok(serviceKey, 'A key bound to the clean staging Auth project is required.');
  const access = process.env.STAGING_VERCEL_DEPLOYMENT_ACCESS;
  assert.ok(access);
  const previewAccess = access.startsWith('https://') ? {shareUrl: access} : {cookie: access};
  const require = createRequire(join(source, 'package.json'));
  assert.equal(require('playwright/package.json').version, approval.playwrightVersion);
  const {chromium} = require('playwright');
  const browserEnv = {...process.env};
  for (const input of protectedInputs) delete browserEnv[input];
  delete browserEnv.DEBUG;
  delete browserEnv.PWDEBUG;
  phase = 'preview-and-auth-admission';
  const browser = await chromium.launch({headless:true, env:browserEnv});
  let evidence, originRestoration;
  try {
    evidence = await qualifyAdminNotificationsStaging({runId:`${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`,
      candidate, preview:approval.preview, previewAccess, executeSql, browser,
      serviceKey,
      beforeAppAccess: async () => {
        phase = 'clean-stage-web-session-prerequisites';
        try { assertSessionPrerequisites(await management('secrets')); }
        catch (error) {
          if (/^(?:Required clean staging secret metadata is missing: ECONOVARIA_[A-Z_]+|The clean staging (?:trusted-IP|web session key))/u.test(error.message)) {
            console.error(error.message);
          }
          throw error;
        }
        await Promise.all([generations.exact(baseline),webGenerations.exact(webBaseline)]);
        phase = 'reviewed-web-session-prerequisite-deploy';
        deployReviewedEdge('web-session-api',webSource,token);
        candidateWeb = await webGenerations.transition(webBaseline,webBaseline.version + 1,false);
        phase = 'reviewed-web-session-source-readback';
        const proof = await attestEdgeSource({management,generations:webGenerations,expected:candidateWeb,checkout:webSource,
          commit:approval.webSession.candidate,slug:'web-session-api',sourceDigest:approval.webSession.sourceGraphSha256});
        confirmedWebDeployment = {projectRef:cleanStagingProject,functionSlug:'web-session-api',sourceCommit:approval.webSession.candidate,
          functionId:reviewedWebFunctionId,servedBundleSha256:candidateWeb.bundleSha256,version:candidateWeb.version,...proof};
        console.log(JSON.stringify({phase,...confirmedWebDeployment}));
        await generations.exact(baseline);
        phase = 'temporary-preview-origin';
        try { await originLease.enable(); }
        catch { throw new Error('Approved web-origin baseline or OPTIONS check failed.'); }
        phase = 'admin-temporary-origin-generation';
        [,leasedWeb] = await Promise.all([
          generations.transition(baseline,leasedBaseline.version,true),
          webGenerations.transition(candidateWeb,candidateWeb.version + 1,true),
        ]);
      },
      deployAdminEdge: async () => {
        phase = 'reviewed-admin-api-deploy';
        await Promise.all([generations.exact(leasedBaseline),webGenerations.exact(leasedWeb)]);
        deployReviewedEdge('admin-api',source,token);
        const after = await generations.transition(leasedBaseline,leasedBaseline.version + 1,false);
        phase = 'reviewed-admin-api-source-readback';
        const proof = await attestEdgeSource({management,generations,expected:after,checkout:source,commit:candidate,
          slug:'admin-api',sourceDigest:approval.adminSourceGraphSha256});
        await webGenerations.exact(leasedWeb);
        confirmedDeployment = {projectRef:cleanStagingProject, functionSlug:'admin-api',sourceCommit:candidate,
          functionId:reviewedFunctionId, servedBundleSha256:after.bundleSha256,version:after.version,...proof};
        console.log(JSON.stringify({phase,...confirmedDeployment}));
        phase = 'real-staged-admin-journey';
        return confirmedDeployment;
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/^Task 05 staging (?:check failed at|synthetic)/u.test(message)) console.error(message);
    throw new Error('Task 05 staged qualification failed.');
  } finally {
    try { originRestoration = await originLease.restore(); }
    catch {
      phase = 'web-origin-restore';
      throw new Error('Clean staging origin restoration needs recovery.');
    } finally { await browser.close(); }
  }
  phase = 'served-admin-api-receipt';
  assert.equal(originRestoration, 'RESTORED');
  const [served,restoredWeb] = await Promise.all([
    generations.transition({version:confirmedDeployment.version,bundleSha256:confirmedDeployment.servedBundleSha256},
      confirmedDeployment.version + 1,true),
    webGenerations.transition(leasedWeb,leasedWeb.version + 1,true),
  ]);
  return {status:'PASS', operationsHead:head, dashboardSourceSha256:approval.dashboardSourceSha256, originRestoration,
    functionId:reviewedFunctionId, baselineAdminApiVersion:baseline.version, originLeaseAdminApiVersion:leasedBaseline.version,
    restoredAdminApiVersion:served.version,adminApiSourceGraphSha256:confirmedDeployment.sourceDigest,
    webSessionApi:{...confirmedWebDeployment,restoredVersion:restoredWeb.version},...evidence};
}

function emit(receipt) {
  writeFileSync(join(process.env.RUNNER_TEMP,'audit-task05-admin-staging-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
  console.log(JSON.stringify(receipt));
}

async function main() {
  const command = process.argv[2];
  assert.ok(['review','qualify','recover-origin'].includes(command));
  const head = admit();
  if (command === 'review') {
    phase = 'review';
    await verifyReview(head);
  } else if (command === 'qualify') emit(await deployAndQualify(head));
  else {
    phase = 'web-origin-recovery';
    assert.equal(process.env.AUDIT_REVIEWED_HEAD, head);
    assert.ok(!process.env.GH_TOKEN);
    const token = process.env.STAGING_MANAGEMENT_TOKEN;
    assert.match(token, /^[!-~]{21,512}$/u);
    const status = await stagingOriginLease(head, createManagement(token)).restore();
    console.log(JSON.stringify({phase, status}));
  }
}
main().catch(() => {
  const failure = {status:'FAILED',phase,...(confirmedDeployment ? {confirmedDeployment} : {}),
    ...(confirmedWebDeployment ? {confirmedWebDeployment} : {})};
  if (receiptAllowed) emit(failure);
  else console.error(JSON.stringify(failure));
  process.exitCode = 1;
});
