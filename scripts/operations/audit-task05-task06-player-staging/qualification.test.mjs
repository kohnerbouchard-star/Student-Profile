import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { approvedSuccessRun, assertArchiveEvidence, buildArchiveEvidence, retainedArchive, verifyWorkerReceipt } from './archive.mjs';
import { readBoundedBody, verifyServedBody } from './body.mjs';
import { assertCandidateSource, assertCurrentMainEquivalence, attestAndDeployRoots, createManagement, getRootKeys, validateApproval, verifyFriendshipDependencies, verifyWorkerRun } from './run.mjs';
import { friendshipAdmissionFields, friendshipAdmissionSql } from './friendship-stage-dependencies.mjs';

const recordedApproval=JSON.parse(readFileSync(new URL('./approval.json',import.meta.url),'utf8'));
// Only the offline test fills the unobserved provider pins. Native review and
// qualification both read the real manifest and reject unset placeholders.
const approval={...recordedApproval,purger:recordedApproval.purger.version===null
  ? {...recordedApproval.purger,version:21,artifactVersion:17,ezbrSha256:'1'.repeat(64)}
  : recordedApproval.purger};
const stage=approval.projectRef;
const token='synthetic_management_fixture_012345';
const publicKey='sb_publishable_public_fixture_012345';
const legacyJwt=(ref,role='anon')=>[{alg:'HS256'}, {ref,role,exp:Math.floor(Date.now()/1000)+60}]
  .map(value=>Buffer.from(JSON.stringify(value)).toString('base64url')).concat('mockSignature').join('.');
const anonRecord=api_key=>({id:'anon',name:'anon',type:'legacy',disabled:false,api_key});
const publicRecords=[{id:'public',name:'default',type:'publishable',disabled:false,api_key:publicKey}];
const settledArchive={...approvedSuccessRun,artifactId:1,artifactSha256:'a'.repeat(64),
  createdAt:'2026-12-08T23:59:00.123456Z',dueAt:'2026-12-09T00:15:00Z',archivedAt:'2026-12-09T00:17:00.123456Z',fxJournalLines:4};
const due=Date.parse(settledArchive.dueAt);
const successReceipt={status:'PASS',projectRef:stage,runId:approvedSuccessRun.runId,sourceCommit:approvedSuccessRun.sourceCommit,
  dueAt:settledArchive.dueAt,businessPreflight:{status:200,counts:{processed:0}},
  database:{exclusive:true,cronDisabled:true,active:{businessCloses:1,payrollRuns:1,advancedClock:true,fxCloses:1,fxStatus:'settled',
    fxJournalLines:settledArchive.fxJournalLines,heldFunding:0},paused:{state:'paused',businessCloses:0,businessClaims:0,fxCloses:0,fxStatus:'pending',fxClaims:0}},
  cleanup:{fixturesArchived:true,temporaryVerifierAbsent:true,temporaryBusinessSecretAbsent:true,unreleasedFixtureFunding:0},
  scheduledTicks:[0.000123,5.000789].map(second=>[{time:due+second*1000,processed:1},{time:due+(60+second)*1000,processed:0}])};
const receiptBytes=Buffer.from(JSON.stringify(successReceipt));
const successfulArchive={...settledArchive,receiptSha256:createHash('sha256').update(receiptBytes).digest('hex')};

test('requires the exact candidate review shape and the retained gateway verification modes',()=>{
  assert.equal(validateApproval(approval).projectRef,'hyagywlfurjjscsfxhkr');
  assert.throws(()=>validateApproval({...approval,projectRef:'cgiukdjwicykrmtkhudh'}),/APPROVAL_SCOPE_INVALID/);
  assert.throws(()=>validateApproval({...approval,previousRoots:approval.previousRoots.map(row=>({...row,verifyJwt:false}))}),/APPROVAL_ROOTS_INVALID/);
  assert.throws(()=>validateApproval({...approval,previousRoots:approval.previousRoots.map(row=>({...row,action:'attest'}))}),/APPROVAL_ROOTS_INVALID/);
  assert.throws(()=>validateApproval({...approval,previousRoots:approval.previousRoots.map(row=>({...row,graph:undefined}))}),/APPROVAL_ROOTS_INVALID/);
  assert.throws(()=>validateApproval({...approval,purger:{...approval.purger,version:null}}),/APPROVAL_FRIENDSHIP_PURGER_INVALID/);
  assert.throws(()=>validateApproval({...approval,candidate:'refs/heads/main'}),/APPROVAL_CANDIDATE_INVALID/);
  assert.throws(()=>validateApproval({...approval,currentMain:null}),/APPROVAL_SCOPE_INVALID/);
  assert.throws(()=>assertCurrentMainEquivalence({checkout:'.',main:'unreviewed',currentMain:approval.main}),/UPSTREAM_PINS_MISMATCH/);
  if(process.env.AUDIT_PROOF_CANDIDATE_CHECKOUT) {
    const checkout=process.env.AUDIT_PROOF_CANDIDATE_CHECKOUT;
    assertCandidateSource({approval,checkout});
    assert.throws(()=>assertCurrentMainEquivalence({checkout,main:approval.main,currentMain:approval.candidate}),/UPSTREAM_PINS_MISMATCH/);
  }
});

test('only the exact failed Task 04 archive pair and two expected terminal states are accepted',()=>{
  const failedPair={run_id:retainedArchive.runId,owners:1,game_ids:['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'],
    outcomes:['cancelled','settled']};
  const row={target_ready:true,game_count:2,active_cron:0,live_player_sessions:0,owners:1,fx_verifier_absent:true,fx_vault_absent:true,pairs:[failedPair]};
  assert.deepEqual(assertArchiveEvidence([row],null),failedPair.game_ids);
  for(const mismatch of [{game_count:3},{owners:2},{active_cron:1},{live_player_sessions:1},{fx_verifier_absent:false},
    {pairs:[{...failedPair,outcomes:['settled','settled']}]},{pairs:[{...failedPair,game_ids:[failedPair.game_ids[0],failedPair.game_ids[0]]}]}]) {
    assert.throws(()=>assertArchiveEvidence([{...row,...mismatch}],null),/ARCHIVE_EVIDENCE_MISMATCH/);
  }
  const successPair={...failedPair,run_id:successfulArchive.runId,
    game_ids:['00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004']};
  const both={...row,game_count:4,owners:2,pairs:[failedPair,successPair]};
  assert.deepEqual(assertArchiveEvidence([both],successfulArchive),[...failedPair.game_ids,...successPair.game_ids]);
  assert.throws(()=>assertArchiveEvidence([both],null),/ARCHIVE_EVIDENCE_MISMATCH/);
  assert.throws(()=>assertArchiveEvidence([row],successfulArchive),/ARCHIVE_EVIDENCE_MISMATCH/);
  assert.throws(()=>assertArchiveEvidence([{...both,owners:1}],successfulArchive),/ARCHIVE_EVIDENCE_MISMATCH/);
  const approvedRun = new RegExp(`'${approvedSuccessRun.runId}'`, 'u');
  assert.match(buildArchiveEvidence(successfulArchive),approvedRun);
  assert.doesNotMatch(buildArchiveEvidence(null),approvedRun);
});

test('a second archive requires exact GitHub worker and receipt evidence',async()=>{
  if (recordedApproval.retainedSuccessfulArchive) {
    verifyWorkerReceipt(readFileSync(new URL('./worker-receipt.json',import.meta.url)),recordedApproval.retainedSuccessfulArchive);
  }
  verifyWorkerReceipt(Buffer.from('null\n'),null);
  assert.throws(()=>verifyWorkerReceipt(receiptBytes,null),/UNAPPROVED_WORKER_RECEIPT/);
  verifyWorkerReceipt(receiptBytes,successfulArchive);
  assert.throws(()=>verifyWorkerReceipt(receiptBytes,{...successfulArchive,receiptSha256:'b'.repeat(64)}),/WORKER_RECEIPT_DIGEST_MISMATCH/);
  assert.throws(()=>verifyWorkerReceipt(receiptBytes,{...successfulArchive,fxJournalLines:5}),/WORKER_RECEIPT_BEHAVIOR_MISMATCH/);
  const run={id:Number(approvedSuccessRun.runId),repository:{id:1264495890},head_repository:{id:1264495890},head_sha:approvedSuccessRun.operationsHead,
    head_branch:'chore/staging-suffix-permission-preflight-20261126',path:'.github/workflows/task04-protected-clean-staging.yml',run_attempt:1,
    event:'push',status:'completed',conclusion:'success',run_started_at:'2026-12-08T23:58:00Z',updated_at:'2026-12-09T00:18:00Z'};
  const artifact={id:successfulArchive.artifactId,name:`task04-clean-staging-${successfulArchive.runId}`,expired:false,
    digest:`sha256:${successfulArchive.artifactSha256}`};
  const getter=(run,artifact)=>path=>path.endsWith('/artifacts')?{artifacts:[artifact]}:run;
  await verifyWorkerRun(getter(run,artifact),successfulArchive);
  await verifyWorkerRun(getter({...run,conclusion:'failure'},artifact),null);
  await assert.rejects(verifyWorkerRun(getter(run,artifact),null),/WORKER_SUCCESS_ARCHIVE_REQUIRED/);
  await assert.rejects(verifyWorkerRun(getter({...run,status:'queued'},artifact),null),/WORKER_RUN_ATTESTATION_MISMATCH/);
  await assert.rejects(verifyWorkerRun(getter({...run,conclusion:'failure'},artifact),successfulArchive),/WORKER_RUN_ATTESTATION_MISMATCH/);
  await assert.rejects(verifyWorkerRun(getter(run,{...artifact,digest:`sha256:${'0'.repeat(64)}`}),successfulArchive),/WORKER_ARTIFACT_ATTESTATION_MISMATCH/);
});

test('Management transport refuses production/foreign routes, secrets and arbitrary writer packets before requests',async()=>{
  const seen=[];
  const management=createManagement(token,(url,options)=>{
    seen.push({url,method:options.method,accept:options.headers.Accept,body:options.body});
    assert(options.headers.Authorization===`Bearer ${token}`);
    assert(options.redirect==='error'&&options.signal instanceof AbortSignal);
    return Response.json({ok:true});
  });
  for(const [path,body] of [['../cgiukdjwicykrmtkhudh',undefined],['secrets',undefined],['functions/admin-api',undefined],
    ['api-keys?reveal=true',undefined],['api-keys/service_role?reveal=true',undefined],['functions/player-api',{fake:true}],
    ['database/query',{query:'drop table public.game_sessions;',read_only:false}],
    ['database/query',{query:friendshipAdmissionSql+'\nselect 1;',read_only:false}],
    ['database/query',{query:'select jsonb_build_object()',read_only:false}]]) {
    await assert.rejects(management(path,body),/SCOPE_INVALID/);
  }
  assert.equal(seen.length,0);
  await management('functions/classroom-api/body');
  await management('api-keys/anon?reveal=true');
  assert.deepEqual(seen.map(row=>[row.url,row.method,row.accept]),[
    [`https://api.supabase.com/v1/projects/${stage}/functions/classroom-api/body`,'GET','multipart/form-data'],
    [`https://api.supabase.com/v1/projects/${stage}/api-keys/anon?reveal=true`,'GET','application/json'],
  ]);
  await management('database/query',{query:friendshipAdmissionSql,read_only:false});
  assert.deepEqual(JSON.parse(seen.at(-1).body),{query:friendshipAdmissionSql,read_only:false});
  const hostile=createManagement(token,()=>Response.json({message:'Misleading secret-in-error'},{status:403}));
  await assert.rejects(hostile('api-keys?reveal=false'),{message:'TASK05_TASK06_MANAGEMENT_HTTP_403'});
});

test('legacy JWT fallback reveals one anon record exclusively and rejects wrong-project credentials',async()=>{
  const expectedJwt=legacyJwt(stage);
  const calls=[];
  const selected=await getRootKeys(path=>{
    calls.push(path);
    return path==='api-keys?reveal=false'?[...publicRecords,anonRecord('********')]:anonRecord(expectedJwt);
  });
  assert(selected.publishableKey===publicKey && selected.classroomGatewayAnonJwt===expectedJwt);
  assert.deepEqual(calls,['api-keys?reveal=false','api-keys/anon?reveal=true']);
  for(const invalid of [legacyJwt('cgiukdjwicykrmtkhudh'),legacyJwt(stage,'service_role')]) {
    await assert.rejects(getRootKeys(path=>{
      assert.equal(path,'api-keys?reveal=false');
      return [...publicRecords,anonRecord(invalid)];
    }),/STAGING_ANON_JWT_INVALID/);
  }
});

function graphFixture(checkout) {
  const boundary='012345abcdef';
  const common=['src/domains/players/api/playerCapabilityManifestHttpHandler.ts',
    'src/domains/players/contracts/playerCapabilityManifestContracts.ts',
    'src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts',
    'src/domains/crafting/infrastructure/supabasePlayerCraftingRepository.ts',
    'supabase/functions/_shared/dispatchPlayerEconomyRoutes.ts',
    'supabase/functions/_shared/vendor/tslib-2.8.1/tslib.mjs'];
  const optional='src/shared/reviewedDependency.ts';
  const typeOnly='src/domains/campaign/contracts/campaignRuntimeContracts.ts';
  const pathsFor=slug=>[...common,optional,...['index.ts','deno.json','dispatchPlayerEconomyRoutes.ts']
    .map(name=>`supabase/functions/${slug}/${name}`)];
  for(const path of new Set([...pathsFor('player-api'),...pathsFor('classroom-api'),typeOnly])) {
    const target=join(checkout,'backend',path);
    mkdirSync(dirname(target),{recursive:true});
    writeFileSync(target,`// synthetic fixture ${path}\n`);
  }
  const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
  const graphFor=paths=>({verifiedFiles:paths.length,sourceGraphSha256:digest(JSON.stringify([...paths].sort()
    .map(path=>[`backend/${path}`,digest(readFileSync(join(checkout,'backend',path)))])))});
  const mime=(files,badPath)=>new Response(Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n{}\r\n`),
    ...files.map(path=>Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"\r\nSupabase-Path: backend/${path}\r\n\r\n`),
      path===badPath?Buffer.from('different bytes'):readFileSync(join(checkout,'backend',path)),Buffer.from('\r\n')])),
    Buffer.from(`--${boundary}--\r\n`),
  ]),{headers:{'Content-Type':`multipart/form-data; boundary=${boundary}`}});
  return {common,optional,typeOnly,pathsFor,graphFor,mime};
}

test('requires the exact per-root runtime graph, including the provider import map and mapped local module',async()=>{
  const checkout=mkdtempSync(join(tmpdir(),'player-graph-'));
  try {
    const {common,optional,typeOnly,pathsFor,graphFor,mime}=graphFixture(checkout);
    for(const slug of ['player-api','classroom-api']) {
      const paths=pathsFor(slug);
      const graph=graphFor(paths);
      const verify=(files,badPath)=>verifyServedBody(mime(files,badPath),{slug,checkout,graph});
      assert.deepEqual(await verify([...paths].reverse()),graph);
      await assert.rejects(verify(paths,common[2]),/BODY_SOURCE_BYTES_MISMATCH/);
      await assert.rejects(verify(paths,common[4]),/BODY_SOURCE_BYTES_MISMATCH/);
      for(const required of [common[2],common[4],common[5],optional,`supabase/functions/${slug}/deno.json`]) {
        await assert.rejects(verify(paths.filter(path=>path!==required)),/BODY_GRAPH_INCOMPLETE/);
      }
      await assert.rejects(verify(paths.map(path=>path===optional?typeOnly:path)),/BODY_GRAPH_DIGEST_MISMATCH/);
      await assert.rejects(verify([...paths,paths[0]]),/BODY_DUPLICATE_PATH/);
    }
    await assert.rejects(readBoundedBody(new Response('x'.repeat(8)),7),/BODY_LIMIT/);
  } finally {
    rmSync(checkout,{recursive:true,force:true});
  }
});

test('deploys and attests both roots sequentially, stopping on baseline or source drift',async()=>{
  const checkout=mkdtempSync(join(tmpdir(),'player-graph-'));
  try {
    const {mime,graphFor,pathsFor}=graphFixture(checkout);
    const roots=approval.previousRoots.map(root=>({...root,graph:graphFor(pathsFor(root.slug))}));
    function scenario({badGraph=false,badImport=false,changedPlayer=false,staleDeploy=false}={}) {
      const actions=[];
      const verified=[];
      const phase=[];
      const deployed=new Set();
      const management=path=>{
        actions.push(path);
        const [,slug,body]=path.split('/');
        const root=roots.find(row=>row.slug===slug);
        if(body) {
          const paths=pathsFor(slug);
          return mime(badGraph&&slug==='classroom-api'?paths.slice(1):paths);
        }
        const player=slug==='player-api';
        const newGeneration=deployed.has(slug)&&!staleDeploy;
        const version=root.version+(newGeneration||changedPlayer&&player?1:0);
        const artifactVersion=newGeneration?version:root.artifactVersion;
        const provider=`/tmp/user_fn_${stage}_${root.id}_${artifactVersion}/source/backend/supabase/functions/${slug}`;
        return {slug,id:root.id,status:'ACTIVE',version,verify_jwt:root.verifyJwt,import_map:true,
          ezbr_sha256:newGeneration?'a'.repeat(64):root.ezbrSha256,entrypoint_path:`${provider}/index.ts`,
          import_map_path:`file://${provider}/${badImport&&!player?'index.ts':'deno.json'}`};
      };
      const execute=()=>attestAndDeployRoots({roots,management,checkout,onVerified:row=>verified.push(row),onPhase:next=>phase.push(next),
        deploy:(slug,verifyJwt)=>{assert.equal(verifyJwt,slug==='classroom-api'); actions.push(`deploy:${slug}`); deployed.add(slug);}});
      return {execute,actions,phase,verified};
    }
    const valid=scenario();
    await valid.execute();
    assert.deepEqual(valid.actions.filter(value=>value.startsWith('deploy:')),['deploy:classroom-api','deploy:player-api']);
    assert(valid.actions.indexOf('functions/classroom-api/body')<valid.actions.indexOf('deploy:player-api'));
    assert.deepEqual(valid.verified.map(row=>[row.slug,row.version]),roots.map(row=>[row.slug,row.version+1]));
    assert.deepEqual(valid.phase,['root-admission','deploy-classroom-api','attest-classroom-api','deploy-player-api','attest-player-api']);
    const badGraph=scenario({badGraph:true});
    await assert.rejects(badGraph.execute(),/BODY_GRAPH_INCOMPLETE/);
    assert.deepEqual(badGraph.actions.filter(value=>value.startsWith('deploy:')),['deploy:classroom-api']);
    for(const [option,error] of [[{badImport:true},/ROOT_ARTIFACT_PATH_MISMATCH/],
      [{changedPlayer:true},/PREVIOUS_ROOT_CHANGED/]]) {
      const rejected=scenario(option);
      await assert.rejects(rejected.execute(),error);
      assert(!rejected.actions.some(value=>value.startsWith('deploy:')));
    }
    await assert.rejects(scenario({staleDeploy:true}).execute(),/NEW_ROOT_VERSION_MISMATCH/);
  } finally {
    rmSync(checkout,{recursive:true,force:true});
  }
});

test('requires exact applied Messaging schema and matching purger metadata and source before Player deployment',async()=>{
  const checkout=process.env.AUDIT_PROOF_CANDIDATE_CHECKOUT;
  const purger=approval.purger;
  const clean=Object.fromEntries(friendshipAdmissionFields.map(field=>[field,true]));
  const sqlReceipt=(result=clean)=>[{friendship_admission:result}];
  const recorded=[];
  await assert.rejects(verifyFriendshipDependencies({purger,checkout,management:(path,body)=>{
    recorded.push(path);
    assert.deepEqual(body,{query:friendshipAdmissionSql,read_only:false});
    return sqlReceipt({...clean,exact_upstream_migrations:false});
  }}),/DEPENDENCY_EXACT_UPSTREAM_MIGRATIONS/);
  assert.deepEqual(recorded,['database/query']);
  if (!checkout) return;
  const prefix=`/tmp/user_fn_${stage}_${purger.id}_${purger.artifactVersion}/source/backend/supabase/functions/game-data-purger`;
  const metadata={slug:purger.slug,id:purger.id,status:'ACTIVE',version:purger.version,verify_jwt:false,import_map:true,
    ezbr_sha256:purger.ezbrSha256,entrypoint_path:`${prefix}/index.ts`,import_map_path:`file://${prefix}/deno.json`};
  const names=['functions/game-data-purger/index.ts','functions/game-data-purger/runtimeBinding.ts',
    'functions/_shared/vendor/tslib-2.8.1/tslib.mjs','functions/game-data-purger/deno.json'];
  const mime=files=>new Response(Buffer.concat([
    ...files.map(name=>Buffer.concat([Buffer.from(`--bound\r\nSupabase-Path: ${name}\r\n\r\n`),
      readFileSync(join(checkout,'backend','supabase',name)),Buffer.from('\r\n')])),
    Buffer.from('--bound--\r\n'),
  ]),{headers:{'Content-Type':'multipart/form-data; boundary=bound'}});
  const execute=({paths=names,readback=metadata}={})=>{
    let metadataReads=0;
    return verifyFriendshipDependencies({purger,checkout,management:(path,body)=>{
      if(path==='database/query') { assert.equal(body.read_only,false); return sqlReceipt(); }
      if(path.endsWith('/body')) return mime(paths);
      assert.equal(path,'functions/game-data-purger');
      return metadataReads++===0?metadata:readback;
    }});
  };
  const proof=await execute();
  assert.equal(proof.purger.sourceGraphSha256,purger.graph.sourceGraphSha256);
  await assert.rejects(execute({paths:names.slice(1)}),/BODY_GRAPH_INCOMPLETE/);
  await assert.rejects(execute({readback:{...metadata,version:metadata.version+1}}),/FRIENDSHIP_PURGER_CHANGED/);
});
