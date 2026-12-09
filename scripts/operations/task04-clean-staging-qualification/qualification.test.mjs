import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { readRetainedArchive,retainedArchive } from './archive.mjs';
import { approvedBusinessSource,attestBusinessCandidate,businessCandidateMetadata,sourceGraphDigest,verifyBusinessBundle } from './candidate.mjs';
import { fxFenceLedgerDigest, prepareFixture, readEmptyStage, readFixture, retireFixture, stagingTarget } from './fixture.mjs';
import { api,attestWorkerGeneration,businessDeploymentArguments,diagnosticManagement,observeBusinessPreflight,observeWithDiagnosticSigner,
  preflightBusiness,summarizeJournal,verifyApproval,workerDeployments as recordedWorkerDeployments } from './run.mjs';
import { checkInputs,checkReview } from './review.mjs';

const recordedApproval = JSON.parse(readFileSync(new URL('./approval.json',import.meta.url),'utf8'));
const workerDeployments=recordedWorkerDeployments.map((worker,index)=>({...worker,
  version:worker.version??(19+index),ezbrDigest:worker.ezbrDigest??String(index+1).repeat(64),
}));
const approval={...recordedApproval,workers:workerDeployments,businessCandidate:{...recordedApproval.businessCandidate,
  version:recordedApproval.businessCandidate.version??(workerDeployments[0].version+1),
}};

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

test('the protected diagnostic deploys only Business and does not route to timers or fixture seeding', () => {
  assert.deepEqual(businessDeploymentArguments('/reviewed-checkout',stagingTarget),[
    'functions','deploy','business-operations-worker','--project-ref',stagingTarget,
    '--workdir','/reviewed-checkout/backend','--use-api','--no-verify-jwt','--yes',
  ]);
  assert.throws(() => businessDeploymentArguments('/reviewed-checkout','cgiukdjwicykrmtkhudh'));
  const workflow = readFileSync(new URL('../../../.github/workflows/task04-protected-clean-staging.yml',import.meta.url),'utf8');
  assert.match(workflow,/environment: staging/u);
  assert.match(workflow,/group: econovaria-task03-clean-staging/u);
  assert.match(workflow,/if: always\(\) && steps\.approval\.outputs\.reviewed_head == github\.sha/u);
  const diagnose = workflow.indexOf('node scripts/operations/task04-clean-staging-qualification/run.mjs diagnose | tee');
  const review = workflow.indexOf('node scripts/operations/task04-clean-staging-qualification/review.mjs');
  assert.ok(review >= 0 && diagnose > review);
  assert.ok(diagnose < workflow.indexOf('node scripts/operations/task04-clean-staging-qualification/run.mjs recover'));
  assert.doesNotMatch(workflow,/run\.mjs (?:deploy|hold|qualify)\b|run\.mjs \| tee/u);
  assert.throws(()=>checkInputs({...recordedApproval,workers:recordedApproval.workers.map(worker=>({...worker,version:null,ezbrDigest:null}))},{}),
    /Pin fresh Business and FX baseline/u);
  for (const args of [[],['deploy'],['hold'],['qualify']]) {
    const url = new URL('./run.mjs',import.meta.url);
    const child = spawnSync(process.execPath,[url.pathname,...args],{encoding:'utf8',timeout:3_000});
    assert.equal(child.status,1);
    assert.match(child.stderr,/Only diagnostic or signer recovery is approved/u);
  }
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
  const requestId='00000000-0000-4000-8000-000000000001';
  const observed=await observeBusinessPreflight(run,{mocked:true},async()=>Response.json(
    {ok:false,error:{code:'invalid_internal_runner_signature',message:'untrusted secret'}},{status:401,headers:{'sb-request-id':requestId}}));
  assert.equal(observed.result,'signature-rejected');
  assert.equal(observed.requestId,requestId);
  assert.doesNotMatch(JSON.stringify(observed),/untrusted secret/u);
});

test('diagnostic Management admits only reviewed reads and the exact temporary signer', async () => {
  const requests=[];
  const request=diagnosticManagement((path,options)=>{ requests.push({path,method:options?.method??'GET'});return []; });
  const read={method:'POST',body:{query:readEmptyStage(),read_only:true}};
  request('database/query',read);
  request('functions/business-operations-worker/body',{rawResponse:true});
  request('secrets',{method:'POST',body:[{name:'STOCK_MARKET_RUNNER_SECRET',value:'a'.repeat(64)}]});
  request('secrets',{method:'DELETE',body:['STOCK_MARKET_RUNNER_SECRET']});
  assert.equal(requests.length,4);
  for(const invoke of [
    ()=>request('database/query',{...read,body:{...read.body,read_only:false}}),
    ()=>request('database/query',{...read,body:{...read.body,query:'select 1;'}}),
    ()=>request('secrets',{method:'DELETE',body:['UNOWNED_SECRET']}),
    ()=>request('secrets',{method:'POST',body:[{name:'UNOWNED_SECRET',value:'a'.repeat(64)}]}),
    ()=>request('functions/banking-fx-orchestrator/body',{rawResponse:true}),
    ()=>request('api-keys?reveal=true'),
  ]) assert.throws(invoke);
  assert.equal(requests.length,4);
});

test('one staged diagnostic probe always checks the archive and restores its temporary signer', async () => {
  for(const reject of [false,true]) {
    const secret='b'.repeat(64);
    const digest=createHash('sha256').update(secret).digest('hex');
    let lease=false;
    let generation=0;
    let remembered=false;
    let forgotten=false;
    let requests=0;
    const dbQueries=[];
    const request=diagnosticManagement((path,{method='GET',body}={})=>{
      if(path==='database/query') {
        assert.equal(body.read_only,true);
        dbQueries.push(body.query);
        return [{receipt:body.query===readEmptyStage()?{empty:true}:{retainedArchivePreserved:true}}];
      }
      if(path==='secrets') {
        if(method==='POST') {
          assert.ok(remembered);
          assert.deepEqual(body,[{name:'STOCK_MARKET_RUNNER_SECRET',value:secret}]);
          lease=true;
          generation++;
        } else if(method==='DELETE') {
          assert.ok(lease);
          lease=false;
          generation++;
        }
        return lease?[{name:'STOCK_MARKET_RUNNER_SECRET',value:digest}]:[];
      }
      const worker=workerDeployments.find(row=>path===`functions/${row.slug}`);
      assert(worker);
      return {...worker,version:worker.version+generation,verify_jwt:false,status:'ACTIVE',ezbr_sha256:worker.ezbrDigest};
    });
    const task=observeWithDiagnosticSigner({request,baseline:workerDeployments,businessRunnerSecret:secret,
      remember(value){assert.equal(value,digest);remembered=true;},forget(){forgotten=true;},
      probe: async()=>{
        assert.equal(lease,true);
        assert.equal(++requests,1);
        if(reject) throw new Error('fixture transport timed out');
        return {result:'signature-rejected',status:401,code:'invalid_internal_runner_signature'};
      },
    });
    if(reject) await assert.rejects(task,/fixture transport timed out/u);
    else {
      const outcome=await task;
      assert.equal(outcome.observation.result,'signature-rejected');
      assert.equal(outcome.cleanup.temporaryBusinessSecretAbsent,true);
      assert.doesNotMatch(JSON.stringify(outcome),new RegExp(secret,'u'));
    }
    assert.equal(lease,false);
    assert.equal(generation,2);
    assert.equal(requests,1);
    assert.equal(forgotten,true);
    assert.deepEqual(dbQueries,[readEmptyStage(),readRetainedArchive(),readEmptyStage(),readRetainedArchive(),
      readEmptyStage(),readRetainedArchive()]);
  }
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
