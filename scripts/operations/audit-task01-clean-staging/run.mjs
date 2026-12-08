import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { countryCandidate, countryStagingProject, qualifyCountryStaging } from './fixture.mjs';

const approvalBytes = readFileSync(new URL('approval.json', import.meta.url));
const approval = JSON.parse(approvalBytes);
const repository = 'kohnerbouchard-star/Student-Profile';
const repositoryId = 1264495890;
const ownerId = 287640607;
const stagingEnvironmentId = 18428073637;
const ref = 'refs/heads/chore/staging-suffix-permission-preflight-20261126';
const opsBase = '0a8bde9b35ad2b9e49491f23ee1350ecbf848929';
const sourcePath = 'backend/src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts';
const sourceSha256 = '54b9f643837360fbda6f7c05352c6f71d0fe4536b1e31be19adf44baf0d22fbe';
const prefix = 'scripts/operations/audit-task01-clean-staging';
const allow = ['approval.json','fixture.mjs','run.mjs'].map((n) => `${prefix}/${n}`).sort();
const root = fileURLToPath(new URL('../../../', import.meta.url));
const source = resolve(root, '../reviewed-country-source');
const hash = (value) => createHash('sha256').update(value).digest('hex');
let phase = 'source';

function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'], timeout: 8000 }).trim();
}

function admit() {
  const env = process.env;
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const head = git(root, 'rev-parse', 'HEAD');
  assert.equal(env.GITHUB_ACTIONS, 'true');
  assert.equal(env.GITHUB_WORKFLOW, 'Audit Task 01 Protected Clean Staging');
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
  assert.equal(event.created, false);
  assert.equal(event.deleted, false);
  assert.equal(event.forced, false);
  assert.equal(event.after, head);
  assert.equal(event.before, git(root,'show','-s','--format=%P',head));
  assert.equal(git(root,'merge-base',opsBase,head), opsBase);
  assert.deepEqual(git(root,'diff','--name-only',opsBase,head).split('\n').sort(), allow);
  for (const checkout of [root, source]) assert.equal(git(checkout, 'status', '--porcelain', '--untracked-files=all'), '');
  assert.equal(approval.scope, 'clean-staging-player-country-runtime-only');
  assert.equal(approval.projectRef, countryStagingProject);
  assert.equal(approval.pullRequest, 1104);
  assert.equal(approval.candidate, countryCandidate);
  assert.equal(approval.slug, 'player-api');
  assert.equal(approval.jwtVerification, false);
  assert.equal(git(source, 'rev-parse', 'HEAD'), countryCandidate);
  assert.equal(hash(readFileSync(join(source, sourcePath))), sourceSha256);
  assert.match(readFileSync(join(source,'backend/supabase/config.toml'),'utf8'), /^\[functions\.player-api\]\r?\nverify_jwt = false$/mu);
  return head;
}

async function verifyReview(head) {
  assert.ok(process.env.GH_TOKEN);
  assert.ok(!process.env.STAGING_MANAGEMENT_TOKEN && !process.env.STAGING_PUBLISHABLE_KEY);
  const run = process.env.GITHUB_RUN_ID;
  const headers = { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: 'application/vnd.github+json' };
  const request = (path) => fetch(`https://api.github.com/repos/${repository}/${path}`,{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
  const response = await request(`actions/runs/${run}/approvals`);
  assert.equal(response.status, 200);
  const reviews = (await response.json()).filter((review) => review.environments?.some(({ id,name }) => id===stagingEnvironmentId && name==='staging'));
  assert.equal(reviews.length, 1);
  const [review] = reviews;
  assert.equal(review.state, 'approved');
  assert.equal(review.user?.id, ownerId);
  assert.equal(review.user?.type, 'User');
  assert.equal(review.comment, `audit-task01-clean-staging-v1 ${run} ${head} ${hash(approvalBytes)}`);
  const pr = await request(`pulls/${approval.pullRequest}`);
  assert.equal(pr.status, 200);
  const current = await pr.json();
  assert.equal(current.state,'open');
  assert.equal(current.base?.ref,'main');
  assert.equal(current.head?.repo?.id, repositoryId);
  if (current.head?.sha !== countryCandidate) {
    assert.equal(current.head?.sha, approval.runtimeEquivalentHead);
    const compare = await request(`compare/${countryCandidate}...${approval.runtimeEquivalentHead}`);
    assert.equal(compare.status, 200);
    const differences = await compare.json();
    assert.equal(differences.status, 'ahead');
    assert.deepEqual(differences.files.map(({filename})=>filename).sort(), [
      'docs/operations/contracts/player-cross-cutting/pr-1115.json',
      'scripts/operations/live-migration-reconciliation/phase15-forward-bundle.test.mjs',
      'scripts/operations/staging-suffix-qualification/contract.test.mjs',
      'scripts/roster-connected/sources.json','vercel.json',
    ]);
  }
  appendFileSync(process.env.GITHUB_OUTPUT,`reviewed_head=${head}\n`);
}

function createManagement(token) {
  const host = `https://api.supabase.com/v1/projects/${countryStagingProject}`;
  return async (path, body) => {
    const response = await fetch(`${host}/${path}`,{
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body ? {'Content-Type':'application/json'} : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(90000), redirect:'error',
    });
    if (!response.ok) {
      const summary = { httpStatus:response.status };
      if (body) {
        const payload = await response.json().catch(() => null);
        const message = payload?.message ?? payload?.error?.message ?? payload?.error;
        if (typeof message === 'string') {
          summary.assertion = message.match(/\b(?:TASK01|AUDIT)_[A-Z0-9_]{4,80}\b/u)?.[0];
          summary.sqlstate = message.match(/\bSQLSTATE[ :]+([0-9A-Z]{5})\b/u)?.[1];
          summary.constraint = message.match(/constraint "([a-z0-9_]{4,80})"/u)?.[1];
        }
      }
      console.error(JSON.stringify(summary));
      throw new Error('Clean staging request failed.');
    }
    return response.json();
  };
}

function checkFunction(record) {
  assert.equal(record.slug, 'player-api');
  assert.equal(record.status, 'ACTIVE');
  assert.equal(record.verify_jwt, approval.jwtVerification);
  assert.match(record.id, /^[a-f0-9-]{36}$/u);
  assert.match(record.ezbr_sha256, /^[a-f0-9]{64}$/u);
}

async function deployAndProve(head) {
  assert.equal(process.env.AUDIT_REVIEWED_HEAD, head);
  assert.ok(!process.env.GH_TOKEN);
  const token = process.env.STAGING_MANAGEMENT_TOKEN;
  assert.match(token, /^[!-~]{21,512}$/u);
  const management = createManagement(token);
  phase = 'stage-publishable-key-binding';
  const keys = await management('api-keys?reveal=false');
  const publicKeys = keys.filter(({type,name,disabled})=>type==='publishable' && name==='default' && disabled!==true);
  assert.equal(publicKeys.length, 1);
  const publishableKey = publicKeys[0].api_key;
  assert.match(publishableKey, /^sb_publishable_[a-zA-Z0-9_-]{20,100}$/u);
  const authPreflight = await fetch(`https://${countryStagingProject}.supabase.co/functions/v1/player-api/players/me/world/countries`,{
    headers:{apikey:publishableKey},redirect:'error',signal:AbortSignal.timeout(15000),
  });
  const authResult = await authPreflight.json();
  const authCode = authResult?.error?.code;
  assert.equal(authPreflight.status,401);
  assert.equal(authCode,'missing_player_session');
  const executeSql = (query, read_only) => management('database/query', { query, read_only });
  phase = 'clean-stage-fence';
  const [database] = await executeSql(`select current_database() as database, pg_is_in_recovery() as standby,
    (select count(*) from public.game_sessions)::int games, (select count(*) from cron.job where active)::int active_cron`,true);
  assert.deepEqual(database,{database:'postgres',standby:false,games:0,active_cron:0});
  const before = await management('functions/player-api');
  checkFunction(before);
  assert.equal(before.version, approval.previousVersion);
  assert.equal(before.ezbr_sha256, approval.previousBundleSha256);
  phase = 'attested-staged-player-runtime';
  assert.equal(approval.reuseAttestedDeployment, true);
  const after = before;
  const deployment = { projectRef:countryStagingProject, functionSlug:'player-api',sourceCommit:countryCandidate,
    servedBundleSha256:after.ezbr_sha256,version:after.version };
  console.log(JSON.stringify({phase,...deployment,sourceSha256}));
  phase = 'authenticated-staged-country-receipt';
  const evidence = await qualifyCountryStaging({runId:`${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`,candidate:countryCandidate,
    deployment,publishableKey,executeSql});
  const served = await management('functions/player-api');
  checkFunction(served);
  assert.equal(served.version,after.version);
  assert.equal(served.ezbr_sha256,after.ezbr_sha256);
  const receipt = { status:'PASS',operationsHead:head,sourceSha256,...evidence };
  writeFileSync(join(process.env.RUNNER_TEMP,'audit-task01-clean-staging-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
  console.log(JSON.stringify(receipt));
}

async function main() {
  const command = process.argv[2];
  assert.ok(['review','qualify'].includes(command));
  const head = admit();
  if (command==='review') {
    phase='review';
    await verifyReview(head);
  } else await deployAndProve(head);
}
main().catch(() => {
  console.error(JSON.stringify({status:'FAILED',phase}));
  process.exitCode=1;
});
