import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { assertArchiveEvidence } from './archive.mjs';
import { readBoundedBody, verifyServedBody } from './body.mjs';
import { assertCandidateSource, createManagement, getRootKeys, validateApproval } from './run.mjs';

const approval=JSON.parse(readFileSync(new URL('./approval.json',import.meta.url),'utf8'));
const stage=approval.projectRef;
const token='synthetic_management_fixture_012345';
const publicKey='sb_publishable_public_fixture_012345';
const legacyJwt=(ref,role='anon')=>[{alg:'HS256'}, {ref,role,exp:Math.floor(Date.now()/1000)+60}]
  .map(value=>Buffer.from(JSON.stringify(value)).toString('base64url')).concat('mockSignature').join('.');
const anonRecord=api_key=>({id:'anon',name:'anon',type:'legacy',disabled:false,api_key});
const publicRecords=[{id:'public',name:'default',type:'publishable',disabled:false,api_key:publicKey}];

test('requires the exact candidate review shape and the retained gateway verification modes',()=>{
  assert.equal(validateApproval(approval).projectRef,'hyagywlfurjjscsfxhkr');
  assert.throws(()=>validateApproval({...approval,projectRef:'cgiukdjwicykrmtkhudh'}),/APPROVAL_SCOPE_INVALID/);
  assert.throws(()=>validateApproval({...approval,previousRoots:approval.previousRoots.map(row=>({...row,verifyJwt:false}))}),/APPROVAL_ROOTS_INVALID/);
  assert.throws(()=>validateApproval({...approval,candidate:'refs/heads/main'}),/APPROVAL_CANDIDATE_INVALID/);
  if(process.env.AUDIT_PROOF_CANDIDATE_CHECKOUT) assertCandidateSource({approval,checkout:process.env.AUDIT_PROOF_CANDIDATE_CHECKOUT});
});

test('only the exact failed Task 04 archive pair and two expected terminal states are accepted',()=>{
  const row={target_ready:true,game_count:2,active_cron:0,live_player_sessions:0,owners:1,fx_verifier_absent:true,fx_vault_absent:true,
    game_ids:['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'],outcomes:['cancelled','settled']};
  assert.deepEqual(assertArchiveEvidence([row]),row.game_ids);
  for(const mismatch of [{game_count:3},{owners:2},{active_cron:1},{live_player_sessions:1},{fx_verifier_absent:false},
    {outcomes:['settled','settled']},{game_ids:[row.game_ids[0],row.game_ids[0]]}]) {
    assert.throws(()=>assertArchiveEvidence([{...row,...mismatch}]),/ARCHIVE_EVIDENCE_MISMATCH/);
  }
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
    ['database/query',{query:'drop table public.game_sessions;',read_only:false}]]) {
    await assert.rejects(management(path,body),/SCOPE_INVALID/);
  }
  assert.equal(seen.length,0);
  await management('functions/classroom-api/body');
  await management('api-keys/anon?reveal=true');
  assert.deepEqual(seen.map(row=>[row.url,row.method,row.accept]),[
    [`https://api.supabase.com/v1/projects/${stage}/functions/classroom-api/body`,'GET','multipart/form-data'],
    [`https://api.supabase.com/v1/projects/${stage}/api-keys/anon?reveal=true`,'GET','application/json'],
  ]);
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

test('multipart served graph compares byte, identity and retained code from each root',async()=>{
  const checkout=mkdtempSync(join(tmpdir(),'player-graph-'));
  const boundary='012345abcdef';
  const common=['src/domains/players/api/playerCapabilityManifestHttpHandler.ts',
    'src/domains/players/contracts/playerCapabilityManifestContracts.ts',
    'src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts',
    'src/domains/crafting/infrastructure/supabasePlayerCraftingRepository.ts',
    'supabase/functions/_shared/dispatchPlayerEconomyRoutes.ts'];
  const additional=Array.from({length:245},(_,i)=>`src/shared/auditSyntheticFile${i}.ts`);
  const mime=(files,badPath)=>new Response(Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n{}\r\n`),
    ...files.map(path=>Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"\r\nSupabase-Path: backend/${path}\r\n\r\n`),
      path===badPath?Buffer.from('different bytes'):readFileSync(join(checkout,'backend',path)),Buffer.from('\r\n')])),
    Buffer.from(`--${boundary}--\r\n`),
  ]),{headers:{'Content-Type':`multipart/form-data; boundary=${boundary}`}});
  try {
    for(const slug of ['player-api','classroom-api']) {
      const paths=[...common,...additional,...['index.ts','deno.json','dispatchPlayerEconomyRoutes.ts'].map(name=>`supabase/functions/${slug}/${name}`)];
      for(const path of paths) {
        const target=join(checkout,'backend',path);
        mkdirSync(dirname(target),{recursive:true});
        writeFileSync(target,`// synthetic fixture ${path}\n`);
      }
      const result=await verifyServedBody(mime(paths),{slug,checkout});
      assert.equal(result.verifiedFiles,253);
      assert.match(result.sourceGraphSha256,/^[0-9a-f]{64}$/u);
      await assert.rejects(verifyServedBody(mime(paths,common[2]),{slug,checkout}),/BODY_SOURCE_BYTES_MISMATCH/);
      await assert.rejects(verifyServedBody(mime(paths.filter(path=>path!==common[2])),{slug,checkout}),/BODY_GRAPH_INCOMPLETE/);
      await assert.rejects(verifyServedBody(mime([...paths,paths[0]]),{slug,checkout}),/BODY_DUPLICATE_PATH/);
    }
    await assert.rejects(readBoundedBody(new Response('x'.repeat(8)),7),/BODY_LIMIT/);
  } finally {
    rmSync(checkout,{recursive:true,force:true});
  }
});
