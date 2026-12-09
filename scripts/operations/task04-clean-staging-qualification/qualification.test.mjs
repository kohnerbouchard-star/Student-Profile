import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { readRetainedArchive,retainedArchive } from './archive.mjs';
import { approvedBusinessSource,attestBusinessCandidate,businessCandidateMetadata,sourceGraphDigest,verifyBusinessBundle } from './candidate.mjs';
import { fxFenceLedgerDigest, prepareFixture, readArchivedFixture, readEmptyStage, readFixture, retireFixture, stagingTarget } from './fixture.mjs';
import { api,assertFinalPins,attestWorkerGeneration,businessDeploymentArguments,deployAndAttest,preflightBusiness,preflightFx,
  qualificationManagement,summarizeJournal,validatePhaseFacts,validatePhaseReceipts,verifyApproval,workerDeployments } from './run.mjs';
import { checkReview } from './review.mjs';

const approval = JSON.parse(readFileSync(new URL('./approval.json',import.meta.url),'utf8'));

test('the protected Management transport requests multipart only for the exact Business source readback', async () => {
  const requests = [];
  const bundle = new Response('source', {headers:{'Content-Type':'multipart/form-data; boundary=test'}});
  const request = api('test-management-token-for-clean-staging', async (url, options) => {
    requests.push({url, method:options.method, accept:options.headers.Accept});
    return url.endsWith('/body') ? bundle : Response.json({version:14});
  });
  const path = 'functions/business-operations-worker';
  assert.deepEqual(await request(path),{version:14});
  assert.equal(await request(`${path}/body`,{rawResponse:true}),bundle);
  await assert.rejects(request('functions/banking-fx-orchestrator/body',{rawResponse:true}));
  await assert.rejects(request(`${path}/body`,{rawResponse:true,method:'POST'}));
  assert.deepEqual(requests,[
    {url:`https://api.supabase.com/v1/projects/${stagingTarget}/${path}`,method:'GET',accept:'application/json'},
    {url:`https://api.supabase.com/v1/projects/${stagingTarget}/${path}/body`,method:'GET',accept:'multipart/form-data'},
  ]);
});

test('the protected staged scheduler rejects the wrong target, ref, review, or source', () => {
  const head = 'a'.repeat(40);
  const environment = {
    GITHUB_ACTIONS:'true', GITHUB_EVENT_NAME:'push', GITHUB_REPOSITORY:'kohnerbouchard-star/Student-Profile',
    GITHUB_REPOSITORY_ID:'1264495890', GITHUB_ACTOR_ID:'287640607',
    GITHUB_REF:'refs/heads/chore/staging-suffix-permission-preflight-20261126',
    GITHUB_RUN_ATTEMPT:'1', GITHUB_RUN_ID:'1', GITHUB_SHA:head, TASK04_REVIEWED_HEAD:head,
    TASK04_PROJECT_REF:stagingTarget, TASK04_WORKER_SOURCE_SHA:approval.workerSource,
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
  assert.match(readEmptyStage(),/select jsonb_build_object\('empty',/u);
  assert.match(readEmptyStage(),/g\.lifecycle_state='archived'/u);
  assert.match(readEmptyStage(),/not exists \(select 1 from cron\.job where active\)/u);
  assert.match(readFixture(ids),/business_operating_period_close_receipts/u);
  const archived = readArchivedFixture(ids);
  assert.match(archived,/g\.status='archived' and g\.lifecycle_state='archived'/u);
  assert.match(archived,new RegExp(`g.id in \\('${ids.active}','${ids.paused}'\\)`,'u'));
  assert.doesNotMatch(archived,/\b(?:insert|update|delete)\b/iu);
  assert.match(retireFixture(ids,tokenHash),/cancel_player_standard_fx_order_v1/u);
  assert.match(retireFixture(ids,tokenHash),new RegExp(`and token_sha256='${tokenHash}'`,'u'));
  assert.throws(() => prepareFixture({ ...ids,paused:ids.active },tokenHash));
  assert.throws(() => retireFixture(ids,"' or true --"));
});

test('the retry admits only the exact prior failed-run archive and proves it survived teardown', () => {
  assert.deepEqual(approval.retainedArchive,retainedArchive);
  const admission = readEmptyStage();
  for (const timestamp of [retainedArchive.createdAt,retainedArchive.archivedAt,retainedArchive.dueAt]) {
    assert.ok(admission.includes(timestamp));
    assert.ok(readRetainedArchive().includes(timestamp));
  }
  assert.match(admission,/\(fx_closes,settled,cancelled,claimed\)=\(1,1,0,1\)/u);
  assert.match(admission,/\(fx_closes,settled,cancelled,claimed\)=\(0,0,1,0\)/u);
  assert.match(admission,/count\(distinct owner_staff_user_id\)=1/u);
  assert.match(admission,/select count\(\*\)=2 from public\.game_sessions/u);
  assert.doesNotMatch(admission,/\b(?:insert|update|delete)\b/iu);
  assert.doesNotMatch(readRetainedArchive(),/\b(?:insert|update|delete)\b/iu);
});

test('only the integrated native operation may deploy Business and prove both timers', () => {
  assert.deepEqual(businessDeploymentArguments('/reviewed-checkout',stagingTarget),[
    'functions','deploy','business-operations-worker','--project-ref',stagingTarget,
    '--workdir','/reviewed-checkout/backend','--use-api','--no-verify-jwt','--yes',
  ]);
  assert.throws(() => businessDeploymentArguments('/reviewed-checkout','cgiukdjwicykrmtkhudh'));
  const workflow = readFileSync(new URL('../../../.github/workflows/task04-protected-clean-staging.yml',import.meta.url),'utf8');
  assert.match(workflow,/environment: staging/u);
  assert.match(workflow,/group: econovaria-task03-clean-staging/u);
  assert.match(workflow,/if: always\(\) && steps\.approval\.outputs\.reviewed_head == github\.sha/u);
  const qualify = workflow.indexOf('node scripts/operations/task04-clean-staging-qualification/run.mjs qualify | tee');
  const review = workflow.indexOf('node scripts/operations/task04-clean-staging-qualification/review.mjs');
  assert.ok(review >= 0 && qualify > review);
  assert.ok(qualify < workflow.indexOf('node scripts/operations/task04-clean-staging-qualification/run.mjs recover'));
  assert.doesNotMatch(workflow,/run\.mjs (?:deploy|hold|diagnose)\b/u);
  assert.ok(workflow.includes(`ref: ${approval.workerSource}`));
  for (const args of [[],['deploy'],['hold'],['diagnose']]) {
    const child = spawnSync(process.execPath,[new URL('./run.mjs',import.meta.url).pathname,...args],{
      encoding:'utf8',timeout:3_000,
    });
    assert.equal(child.status,1);
    assert.match(child.stderr,/Only the integrated final proof or its recovery is approved/u);
  }
});

test('template pins fail closed and the previous diagnostic or a changed FX artifact cannot qualify', () => {
  assert.doesNotThrow(() => assertFinalPins(approval));
  const changed = update => { const candidate=structuredClone(approval); update(candidate); return candidate; };
  for (const remove of [
    candidate => { candidate.workerSource=null; },
    candidate => { candidate.businessCandidate.sourceGraphSha256=null; },
    candidate => { candidate.workers[0].version=null; },
    candidate => { candidate.workers[1].ezbrDigest=null; },
    candidate => { candidate.businessCandidate.version=null; },
    candidate => { candidate.workers[1].ezbrDigest='f'.repeat(64); },
    candidate => { candidate.workerSource='2cbddb76ae12556859a70401ebf5c9277d66f293'; },
    candidate => { candidate.businessCandidate.sourceGraphSha256='902c7bc6284e99941ada3563c20570e6b98a3efdfde8789768dd02c71e6fcfe0'; },
  ]) assert.throws(()=>assertFinalPins(changed(remove)));
});

test('the same run deploys Business once, attests its new provider digest, and rechecks unchanged FX', async () => {
  const [business,fx] = workerDeployments;
  const deployed = {...business,version:business.version+1,ezbrDigest:'e'.repeat(64)};
  for (const failure of [undefined,'stage','fx']) {
    const requests = [];
    let deployCount = 0;
    const request=qualificationManagement(async (path,{method='GET',body}={}) => {
      requests.push(path);
      if (path==='database/query') {
        assert.equal(method,'POST');
        assert.deepEqual(body,{query:readEmptyStage(),read_only:true});
        return [{receipt:{empty:failure!=='stage'}}];
      }
      if (path==='secrets') return [];
      const current = path===`functions/${business.slug}` ? (deployCount ? deployed : business)
        : {...fx,...(deployCount && failure==='fx' ? {ezbrDigest:'9'.repeat(64)} : {})};
      return {...current,status:'ACTIVE',verify_jwt:false,ezbr_sha256:current.ezbrDigest};
    });
    const outcome=deployAndAttest({
      request,before:workerDeployments,pause:async()=>{},
      deployWorker:()=>{requests.push('deploy Business'); assert.equal(++deployCount,1);},
      attestCandidate:async()=>{
        requests.push('attest Business source');
        return {...deployed,sourceGraphSha256:approval.businessCandidate.sourceGraphSha256,sourceFileCount:18};
      },
    });
    if(failure==='stage') {
      await assert.rejects(outcome,/exact retained clean staging archive/u);
      assert.deepEqual(requests,['database/query']);
      assert.equal(deployCount,0);
    } else {
      if(failure==='fx') await assert.rejects(outcome,/differs from the audited staging artifact/u);
      else assert.deepEqual(await outcome,{baseline:[deployed,fx],
        businessSource:{sourceGraphSha256:approval.businessCandidate.sourceGraphSha256,sourceFileCount:18}});
      assert.equal(deployCount,1);
      assert.deepEqual(requests,['database/query','secrets',`functions/${business.slug}`,`functions/${fx.slug}`,
        'deploy Business',`functions/${business.slug}`,'attest Business source',`functions/${fx.slug}`]);
    }
  }
});

test('protected Management permits fixture writes only against exact owned SQL and the temporary signer', () => {
  const fixture=Object.fromEntries(['staff','auth','active','paused'].map(key=>[key,randomUUID()]));
  const tokenHash='f'.repeat(64);
  const forwarded = [];
  const request=qualificationManagement((path,options)=>forwarded.push({path,options}),fixture,tokenHash);
  const query=(statement,read_only) => request('database/query',{method:'POST',body:{query:statement,read_only}});
  query(prepareFixture(fixture,tokenHash),false);
  query(readFixture(fixture),true);
  query(retireFixture(fixture,tokenHash),false);
  for (const attempt of [
    ()=>query(readFixture(fixture),false),
    ()=>query(prepareFixture({...fixture,paused:randomUUID()},tokenHash),false),
    ()=>query(retireFixture(fixture,'a'.repeat(64)),false),
    ()=>request('functions/banking-fx-orchestrator/body',{rawResponse:true}),
    ()=>request('secrets',{method:'DELETE',body:['UNOWNED_SIGNER']}),
    ()=>request('api-keys?reveal=true'),
  ]) assert.throws(attempt);
  assert.equal(forwarded.length,3);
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
  const candidate = {state:'open',base:{ref:'main'},head:{
    repo:{id:approved.repositoryId},ref:'feat/audit-20261208-04-worker-schedulers',sha:approved.workerSource,
  }};
  const check = (reviews,vars=environment,change=candidate) => checkReview({ approved,approvalDigest,head,environment:vars,
    fetchImpl:async (url,options) => {
      assert.equal(options.redirect,'error');
      if (url.endsWith('/pulls/1109')) return Response.json(change);
      assert.match(url,/actions\/runs\/99\/approvals$/u);
      return Response.json(reviews);
    } });
  await assert.doesNotReject(check([review]));
  await assert.rejects(check([{...review,user:{type:'User',id:1}}]));
  await assert.rejects(check([{...review,environments:[{name:'staging',id:1}]}]));
  await assert.rejects(check([{...review,comment:''}]));
  await assert.rejects(check([review],environment,{...candidate,head:{...candidate.head,sha:'8'.repeat(40)}}),
    /actual reviewed #1109 head/u);
  await assert.rejects(check([review],{...environment,STAGING_MANAGEMENT_TOKEN:'must-not-enter-admission'}));
});

test('journal evidence requires two distinct successful service invocations after timer startup', () => {
  const job='standard-fx-settlement';
  const entry = (id,time,processed,extra = {}) => JSON.stringify({ _SYSTEMD_INVOCATION_ID:id,
    __REALTIME_TIMESTAMP:String(time*1000),MESSAGE:JSON.stringify({ job,target:'staging',ok:true,
      counts:{ appliedCount:processed,failedCount:0 },...extra }) });
  const entries = [entry('old',5_000,1),entry('one',60_000,1),entry('two',120_000,0)];
  const result = summarizeJournal([...entries,entry('bad',90_000,1,{ok:false,status:401,error:'untrusted-secret-output'})].join('\n'),
    job,'appliedCount',30_000);
  assert.deepEqual(result,{
    ticks:[{time:60_000,processed:1},{time:120_000,processed:0}], failures:[{time:90_000,status:401}],
  });
  assert.throws(() => summarizeJournal([...entries,entry('one',90_000,1)].join('\n'),job,'appliedCount',30_000));
  assert.deepEqual(summarizeJournal(entry('wrong',70_000,0,{ok:false,target:'production'}),job,'appliedCount',30_000),
    { ticks:[], failures:[] });
  const late = Array.from({length:6},(_,index)=>entry(String(index),80_000+index,0,{ok:false,status:'untrusted'}));
  assert.deepEqual(summarizeJournal(late.join('\n'),job,'appliedCount',30_000).failures,
    [2,3,4,5].map(index=>({time:80_000+index,status:null})));
});

test('both workers must process once and then idle on a distinct UTC minute', () => {
  const ticks = [{time:60_050,processed:1},{time:120_127,processed:0}];
  assert.doesNotThrow(() => validatePhaseReceipts(ticks));
  assert.throws(() => validatePhaseReceipts(ticks.slice(0,1)));
  assert.throws(() => validatePhaseReceipts([ticks[0],{time:118_000,processed:0}]),/distinct UTC minute/u);
  assert.throws(() => validatePhaseReceipts([...ticks,{time:180_000,processed:1}]));
});

test('phase facts prove FX completes before Business and paused work stays untouched', () => {
  const paused = {state:'paused',businessClaims:0,businessCloses:0,fxClaims:0,fxCloses:0,fxStatus:'pending'};
  const fx = {exclusive:true,cronDisabled:true,paused,active:{
    businessClaims:0,businessCloses:0,payrollRuns:0,advancedClock:false,
    fxClaims:1,fxCloses:1,fxStatus:'settled',fxJournalLines:2,heldFunding:0,
  }};
  const business = {...fx,active:{...fx.active,businessClaims:1,businessCloses:1,payrollRuns:1,advancedClock:true}};
  assert.doesNotThrow(() => validatePhaseFacts(fx,'standard-fx-settlement'));
  assert.doesNotThrow(() => validatePhaseFacts(business,'business-operating-periods'));
  assert.throws(() => validatePhaseFacts(fx,'business-operating-periods'));
  assert.throws(() => validatePhaseFacts(business,'standard-fx-settlement'));
  assert.throws(() => validatePhaseFacts({...fx,paused:{...paused,fxClaims:1}},'standard-fx-settlement'));
  assert.throws(() => validatePhaseFacts({...business,active:{...business.active,fxCloses:2}},'business-operating-periods'));
});

test('the protected secret rollout allows exactly the pinned generations of unchanged active workers', () => {
  const [worker] = workerDeployments;
  const metadata = { ...worker,status:'ACTIVE',verify_jwt:false,ezbr_sha256:worker.ezbrDigest };
  assert.deepEqual(attestWorkerGeneration(metadata,worker,0,0),worker);
  const rollout = { ...metadata,version:worker.version+1 };
  assert.equal(attestWorkerGeneration(rollout,worker,0,1).version,worker.version+1);
  assert.equal(attestWorkerGeneration(rollout,worker,1,1).version,worker.version+1);
  assert.throws(() => attestWorkerGeneration(metadata,worker,1,1));
  assert.throws(() => attestWorkerGeneration({ ...rollout,version:worker.version+3 },worker,1,2));
  assert.throws(() => attestWorkerGeneration({ ...rollout,ezbr_sha256:'f'.repeat(64) },worker,1,1));
  assert.throws(() => attestWorkerGeneration({ ...rollout,verify_jwt:true },worker,1,1));
});

test('Business no-game preflight requires authenticated HTTP 200, empty processing, and allowlisted diagnostics', async () => {
  const run = async ({ job, target, environment, fetchImpl }) => {
    assert.equal(job,'business-operating-periods');
    assert.equal(target,'staging');
    assert.deepEqual(environment,{ mocked:true });
    const response = await fetchImpl('exact URL from pinned runner',{method:'POST'});
    const json = await response.json();
    return { ok:response.ok && json.ok===true,status:response.status,counts:json.counts ?? {} };
  };
  const check = (body,status) => preflightBusiness(run,{ mocked:true },async (url,options) => {
    assert.equal(url,'exact URL from pinned runner');
    assert.equal(options.method,'POST');
    return Response.json(body,{status});
  });
  await assert.doesNotReject(check({ok:true,counts:{closedCount:0,claimedCount:0}},200));
  await assert.rejects(check({ok:true,counts:{closedCount:1,claimedCount:1}},200),/encountered processing work/u);
  await assert.rejects(check({ok:false,error:{code:'invalid_internal_runner_signature',message:'secret'}},401),
    { message:'Authenticated no-game Business preflight failed (HTTP 401; invalid_internal_runner_signature)' });
  await assert.rejects(check({ok:false,error:{code:'untrusted-data',message:'secret'}},401),
    { message:'Authenticated no-game Business preflight failed (HTTP 401; unclassified)' });
});

test('FX preflight requires authenticated HTTP 200 before accepting a zero-work receipt', async () => {
  const token = 'fixture-token';
  const check = (receipt) => preflightFx(async (options) => {
    assert.deepEqual(options,{
      job:'standard-fx-settlement',target:'staging',environment:{ECONOVARIA_FX_SCHEDULER_TOKEN:token},
    });
    return receipt;
  },token);
  const idle = {ok:true,status:200,counts:{appliedCount:0,claimedCount:0}};
  assert.deepEqual(await check(idle),{ status:200,counts:idle.counts });
  await assert.rejects(check({...idle,counts:{appliedCount:1}}),/encountered processing work/u);
  await assert.rejects(check({...idle,counts:{}}),/encountered processing work/u);
  await assert.rejects(check({ok:false,status:401,secret:'ignored'}),{
    message:'Authenticated pre-due FX preflight failed (HTTP 401)',
  });
});

test('worker deployment hold rejects wrong project artifact, generation, and gateway configuration', () => {
  const [baseline] = workerDeployments;
  const { businessCandidate } = approval;
  const artifact = businessCandidate.ezbrDigest ?? 'f'.repeat(64);
  const metadata = {
    slug:baseline.slug,id:baseline.id,status:'ACTIVE',verify_jwt:false,import_map:true,
    entrypoint_path:`/tmp/project/source/backend/supabase/functions/${baseline.slug}/index.ts`,
    import_map_path:`/tmp/project/source/backend/supabase/functions/${baseline.slug}/deno.json`,
    ezbr_sha256:artifact,version:baseline.version+1,
  };
  assert.deepEqual(businessCandidateMetadata(metadata,baseline,businessCandidate),
    { ...baseline,ezbrDigest:artifact,version:baseline.version+1 });
  assert.equal(businessCandidateMetadata({ ...metadata,
    entrypoint_path:metadata.entrypoint_path.replace('/backend/','/'),
    import_map_path:metadata.import_map_path.replace('/backend/','/'),
  },baseline,businessCandidate).ezbrDigest,artifact);
  for (const patch of [
    {id:'other-project-worker'}, {status:'REMOVED'}, {verify_jwt:true}, {import_map:false},
    {entrypoint_path:`/tmp/project/source/backend/supabase/functions/banking-fx-orchestrator/index.ts`},
    {import_map_path:'/tmp/project/source/backend/supabase/functions/stock-market-runner/deno.json'},
    {ezbr_sha256:baseline.ezbrDigest}, {version:baseline.version}, {version:baseline.version+2},
  ]) assert.throws(() => businessCandidateMetadata({ ...metadata,...patch },baseline,businessCandidate));
  const wrongDigest = artifact === 'c'.repeat(64) ? 'd'.repeat(64) : 'c'.repeat(64);
  assert.throws(() => businessCandidateMetadata(metadata,baseline,{ ...businessCandidate,ezbrDigest:wrongDigest }));
});

test('deployed Business readback requires all 18 approved source files and exact bytes', async () => {
  const checkout = resolve(process.env.TASK04_WORKER_CHECKOUT ?? new URL('../../../',import.meta.url).pathname);
  const files = approvedBusinessSource(checkout,approval.workerSource);
  assert.equal(files.size,18);
  const expected = sourceGraphDigest(files);
  assert.equal(expected,approval.businessCandidate.sourceGraphSha256);
  const contentType = 'multipart/form-data; boundary=task04-test-provider-body';
  const bundle = (rows) => new Response(Buffer.concat([
    ...Array.from(rows,([path,bytes]) => [
      Buffer.from(`--task04-test-provider-body\r\nContent-Disposition: form-data; name="file"\r\nSupabase-Path: ${path}\r\n\r\n`),
      bytes,Buffer.from('\r\n'),
    ]).flat(),
    Buffer.from('--task04-test-provider-body--\r\n'),
  ]),{headers:{'Content-Type':contentType}});
  assert.equal(await verifyBusinessBundle(bundle(files),files,checkout),expected);
  const [path,data] = files.entries().next().value;
  const [, ...missing] = files;
  const tampered = new Map(files).set(path,Buffer.concat([data,Buffer.from('\n')]));
  for (const rows of [missing,tampered,[...files,[path,data]],[...files,['backend/src/extra.ts',data]]]) {
    await assert.rejects(verifyBusinessBundle(bundle(rows),files,checkout),/source graph differed/u);
  }
  await assert.rejects(verifyBusinessBundle(new Response('raw output'),files,checkout),/multipart Business source/u);
  await assert.rejects(verifyBusinessBundle(new Response(Buffer.alloc(1024 * 1024 + 1),{
    headers:{'Content-Type':contentType},
  }),files,checkout),/exceeded its byte limit/u);

  const [baseline] = workerDeployments;
  const artifact = approval.businessCandidate.ezbrDigest ?? 'f'.repeat(64);
  const wrongArtifact = artifact === 'd'.repeat(64) ? 'e'.repeat(64) : 'd'.repeat(64);
  const metadata = {
    slug:baseline.slug,id:baseline.id,status:'ACTIVE',verify_jwt:false,import_map:true,
    entrypoint_path:`/tmp/project/source/backend/supabase/functions/${baseline.slug}/index.ts`,
    import_map_path:`/tmp/project/source/backend/supabase/functions/${baseline.slug}/deno.json`,
    ezbr_sha256:artifact,version:baseline.version+1,
  };
  const requests = [];
  const query = (drift) => async (path,options) => {
    requests.push(path);
    if (path.endsWith('/body')) {
      assert.deepEqual(options,{rawResponse:true});
      return bundle(files);
    }
    return requests.length===3 && drift ? { ...metadata,ezbr_sha256:wrongArtifact } : metadata;
  };
  assert.equal((await attestBusinessCandidate(query(false),checkout,approval)).sourceGraphSha256,expected);
  assert.deepEqual(requests,[
    `functions/${baseline.slug}`,`functions/${baseline.slug}/body`,`functions/${baseline.slug}`,
  ]);
  requests.length = 0;
  await assert.rejects(attestBusinessCandidate(query(true),checkout,approval),
    approval.businessCandidate.ezbrDigest === undefined ? /changed during source readback/u : {name:'AssertionError'});
});
