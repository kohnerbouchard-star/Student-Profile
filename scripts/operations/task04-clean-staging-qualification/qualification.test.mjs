import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { fxFenceLedgerDigest, prepareFixture, readFixture, retireFixture, stagingTarget } from './fixture.mjs';
import { processJournal, verifyApproval } from './run.mjs';
import { checkReview } from './review.mjs';

test('the protected staged scheduler rejects the wrong target, ref, review, or source', () => {
  const head = 'a'.repeat(40);
  const environment = {
    GITHUB_ACTIONS:'true', GITHUB_EVENT_NAME:'push', GITHUB_REPOSITORY:'kohnerbouchard-star/Student-Profile',
    GITHUB_REPOSITORY_ID:'1264495890', GITHUB_ACTOR_ID:'287640607',
    GITHUB_REF:'refs/heads/chore/staging-suffix-permission-preflight-20261126',
    GITHUB_RUN_ATTEMPT:'1', GITHUB_RUN_ID:'1', GITHUB_SHA:head, TASK04_REVIEWED_HEAD:head,
    TASK04_PROJECT_REF:stagingTarget, TASK04_WORKER_SOURCE_SHA:'e165a0792da7eeba691e6f6f80279205f29b2582',
  };
  assert.doesNotThrow(() => verifyApproval(environment));
  for (const [field,value] of Object.entries({ GITHUB_REF:'refs/heads/main', GITHUB_RUN_ATTEMPT:'2',
    TASK04_PROJECT_REF:'cgiukdjwicykrmtkhudh', TASK04_REVIEWED_HEAD:'b'.repeat(40), TASK04_WORKER_SOURCE_SHA:'c'.repeat(40) })) {
    assert.throws(() => verifyApproval({ ...environment,[field]:value }));
  }
});

test('fixture SQL binds approved migration bytes, keeps due-time authority, and restricts retirement', () => {
  const relative = 'backend/supabase/migrations/20261208005833_fence_standard_fx_worker_game_lifecycle_v1.sql';
  const file = process.env.TASK04_WORKER_CHECKOUT ? resolve(process.env.TASK04_WORKER_CHECKOUT,relative) : new URL(`../../../${relative}`,import.meta.url);
  const normalized = readFileSync(file,'utf8').replaceAll('\r\n','\n').trim();
  assert.equal(createHash('sha256').update(normalized).digest('hex'),fxFenceLedgerDigest);
  const ids = Object.fromEntries(['staff','auth','active','paused'].map(key => [key,randomUUID()]));
  const tokenHash = 'd'.repeat(64);
  const prepare = prepareFixture(ids,tokenHash);
  assert.ok(prepare.includes(fxFenceLedgerDigest));
  assert.match(prepare,/private\.fx_next_boundary_v1\(statement_timestamp\(\), z\.name\)/u);
  assert.match(prepare,/public\.submit_player_standard_fx_order_v1/u);
  assert.doesNotMatch(prepare,/(update public\.fx_orders|cron\.(schedule|alter_job)|vault\.create_secret)/u);
  assert.match(readFixture(ids),/business_operating_period_close_receipts/u);
  assert.match(retireFixture(ids,tokenHash),/cancel_player_standard_fx_order_v1/u);
  assert.match(retireFixture(ids,tokenHash),new RegExp(`and token_sha256='${tokenHash}'`,'u'));
  assert.throws(() => prepareFixture({ ...ids,paused:ids.active },tokenHash));
  assert.throws(() => retireFixture(ids,"' or true --"));
});

test('the native approval is from the named staging reviewer and pins the exact operation', async () => {
  const approved=JSON.parse(readFileSync(new URL('./approval.json',import.meta.url),'utf8'));
  const head='e'.repeat(40);
  const approvalDigest='f'.repeat(64);
  const environment={ GH_TOKEN:'test-only',GITHUB_RUN_ID:'99' };
  const review={
    state:'approved',user:{type:'User',id:287640607},environments:[{name:'staging',id:18428073637}],
    comment:`task04-clean-staging-v1 99 ${head} ${approved.workerSource} ${approvalDigest}`,
  };
  const check = (reviews,vars=environment) => checkReview({ approved,approvalDigest,head,environment:vars,
    fetchImpl:async (url,options) => {
      assert.match(url,/actions\/runs\/99\/approvals$/u);
      assert.equal(options.redirect,'error');
      return Response.json(reviews);
    } });
  await assert.doesNotReject(check([review]));
  await assert.rejects(check([{...review,user:{type:'User',id:1}}]));
  await assert.rejects(check([{...review,environments:[{name:'staging',id:1}]}]));
  await assert.rejects(check([{...review,comment:''}]));
  await assert.rejects(check([review],{...environment,STAGING_MANAGEMENT_TOKEN:'must-not-enter-admission'}));
});

test('journal evidence requires two distinct successful service invocations after timer startup', () => {
  const job='standard-fx-settlement';
  const entry = (id,time,processed,extra = {}) => JSON.stringify({ _SYSTEMD_INVOCATION_ID:id,
    __REALTIME_TIMESTAMP:String(time*1000),MESSAGE:JSON.stringify({ job,target:'staging',ok:true,
      counts:{ appliedCount:processed,failedCount:0 },...extra }) });
  const entries = [entry('old',5_000,1),entry('one',60_000,1),entry('two',120_000,0)];
  assert.deepEqual(processJournal(entries.join('\n'),job,'appliedCount',30_000),[
    {time:60_000,processed:1},{time:120_000,processed:0},
  ]);
  assert.throws(() => processJournal([...entries,entry('one',90_000,1)].join('\n'),job,'appliedCount',30_000));
  assert.throws(() => processJournal([...entries,entry('bad',90_000,1,{ok:false})].join('\n'),job,'appliedCount',30_000));
  assert.deepEqual(processJournal(entry('wrong',70_000,0,{target:'production'}),job,'appliedCount',30_000),[]);
});
