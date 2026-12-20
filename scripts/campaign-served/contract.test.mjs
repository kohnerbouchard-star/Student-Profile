import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {verifyCampaignSource} from './verify-source.mjs';
import {mkdtemp,readFile,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {vendor,lockedContent} from './vendor.mjs';
const bytes=Buffer.from('export const synthetic = 1;');
const hash=createHash('sha256').update(bytes).digest('hex');
test('vendor validates frozen bytes and localizes remote runtime imports',async()=>{
 const out=await mkdtemp(tmpdir()+'/campaign-vendor-');try {
 const graph={roots:['https://example.test/a.mjs'],modules:[{specifier:'https://example.test/a.mjs',local:'synthetic',dependencies:[]}]};
 const result=await vendor(graph,{remote:{'https://example.test/a.mjs':hash}},out,async()=>bytes);
 assert.equal(result.moduleCount,1);assert.equal((await readFile(out+'/'+hash+'.ts')).toString(),bytes.toString());
 const map=JSON.parse(await readFile(out+'/import-map.json'));assert.equal(map.imports['https://example.test/a.mjs'],'./ci_vendor/'+hash+'.ts');
 }finally{await rm(out,{recursive:true,force:true});}
});
test('vendor rejects absent hashes, modified bytes and unresolved code dependency',async()=>{
 for(const mode of ['missing','tampered','unresolved']){
 const out=await mkdtemp(tmpdir()+'/campaign-vendor-');try{
 const graph={roots:['https://example.test/a.mjs'],modules:[{specifier:'https://example.test/a.mjs',local:'synthetic',dependencies:mode==='unresolved'?[{specifier:'./b.mjs',code:{specifier:'https://example.test/b.mjs'}}]:[]}]};
 await assert.rejects(vendor(graph,{remote:mode==='missing'?{}:{'https://example.test/a.mjs':hash}},out,async()=>mode==='tampered'?Buffer.from('changed'):bytes));
 }finally{await rm(out,{recursive:true,force:true});}}
});
test('source-only PR job and global Git deployment disable cannot deploy',async()=>{
 const workflow=await readFile('config/ci/suites/campaign-served-worker.yml','utf8');
 assert.match(workflow,/pull_request:/);assert.doesNotMatch(workflow,/workflow_dispatch|pull_request_target|secrets\.|environment:|functions deploy|push:/);
 assert.equal(JSON.parse(await readFile('vercel.json')).git.deploymentEnabled,false);
 const run=await readFile('scripts/campaign-served/run.sh','utf8');
 assert.ok(run.includes('node scripts/campaign-served/verify-source.mjs'));
 assert.match(run,/--internal/);assert.match(run,/--pull never/);assert.match(run,/--frozen/);assert.doesNotMatch(run,/deno bundle|esbuild|--use-api/);
 assert.match(run,/--platform linux\/amd64/);assert.match(run,/runtime-deno[.]json:/);assert.match(run,/--network none/);assert.match(run,/bundle\s+\\\s+--entrypoint/);assert.match(run,/for control in no-import local-import/);assert.match(run,/CAMPAIGN_HEAD_SHA/);assert.doesNotMatch(run,/--static|LOCKED_SDK_MISSING_FROM_VFS/);assert.match(run,/--main-service \/artifact\/campaign[.]eszip/);assert.match(run,/--user/);assert.doesNotMatch(run,/ --import-map /);assert.doesNotMatch(run,/-p [0-9]/);assert.match(run,/RUNTIME_CONTAINER_ID/);
});

test('Deno cache envelope decoding preserves exact locked content',()=>{
 const url='https://example.test/a.mjs';
 const envelope=Buffer.concat([bytes,Buffer.from('\n// denoCacheMetadata='+JSON.stringify({url,headers:{'content-type':'application/javascript'},time:123}))]);
 assert.deepEqual(lockedContent(envelope,url,hash),bytes);
 assert.throws(()=>lockedContent(envelope,'https://example.test/other',hash));
 const tampered=Buffer.concat([Buffer.from('changed'),envelope.subarray(bytes.length)]);
 assert.throws(()=>lockedContent(tampered,url,hash));
 assert.throws(()=>lockedContent(Buffer.concat([bytes,Buffer.from('\n// denoCacheMetadata=invalid')]),url,hash));
});

test('code closure ignores type-only graph nodes but never an unpinned runtime import',async()=>{
 const out=await mkdtemp(tmpdir()+'/campaign-vendor-');try{
 const graph={roots:['https://example.test/a.mjs'],modules:[
  {specifier:'https://example.test/a.mjs',local:'a',dependencies:[{specifier:'./types.d.ts',type:{specifier:'https://example.test/types.d.ts'}}]},
  {specifier:'https://example.test/types.d.ts',local:'types',dependencies:[]}]};
 assert.equal((await vendor(graph,{remote:{'https://example.test/a.mjs':hash}},out,async()=>bytes)).moduleCount,1);
 graph.modules[0].dependencies[0].code={specifier:'https://example.test/types.d.ts'};
 await assert.rejects(vendor(graph,{remote:{'https://example.test/a.mjs':hash}},out,async()=>bytes));
 }finally{await rm(out,{recursive:true,force:true});}
});

test('provider localization targets remain relative to service config for eszip relocation',async()=>{
 const out=await mkdtemp(tmpdir()+'/campaign-vendor-');try{
 await vendor({roots:['https://example.test/a.mjs'],modules:[{specifier:'https://example.test/a.mjs',local:'a',dependencies:[]}]},{remote:{'https://example.test/a.mjs':hash}},out,async()=>bytes);
 const m=JSON.parse(await readFile(out+'/import-map.json'));
 assert(Object.values(m.imports).every(v=>!v.startsWith('file:')));
 assert(Object.keys(m.scopes).every(k=>k.startsWith('./ci_vendor/')));
 }finally{await rm(out,{recursive:true,force:true});}
});

test('Campaign preflight compares the exact checkout with the main base from the PR event', async t => {
  const cwd = await mkdtemp(tmpdir() + '/campaign-source-');
  t.after(() => rm(cwd, {recursive:true, force:true}));
  const git = (...args) => execFileSync('git', args, {cwd, encoding:'utf8', stdio:'pipe'}).trim();
  const commit = () => {
    git('add', '.');
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture');
    return git('rev-parse','HEAD');
  };
  git('init', '-q');
  const repo = {full_name:'kohnerbouchard-star/Student-Profile'};
  const paths = ['backend/src/test.ts','backend/supabase/functions/test.ts','backend/supabase/config.toml'];
  for (const path of paths) {
    await mkdir(cwd + '/' + path.slice(0, path.lastIndexOf('/')), {recursive:true});
    await writeFile(cwd + '/' + path, 'main');
  }
  const base = {ref:'main', repo, sha:commit()};
  await writeFile(cwd + '/test.mjs', 'synthetic');
  const head = {sha:commit()};
  const env = {GITHUB_ACTIONS:'true', GITHUB_EVENT_NAME:'pull_request', GITHUB_REPOSITORY:repo.full_name,
    CAMPAIGN_HEAD_SHA:head.sha};
  const check = (basePatch={}, headPatch={}, overrides={}) =>
    verifyCampaignSource({pull_request:{base:{...base,...basePatch},head:{...head,...headPatch}}}, {...env,...overrides}, cwd);
  assert.doesNotThrow(() => check());
  for (const patch of [{ref:'other'}, {repo:{full_name:'fork/other'}}, {sha:'main'}, {sha:'0'.repeat(40)}]) {
    assert.throws(() => check(patch));
  }
  assert.throws(() => check({}, {sha:base.sha}, {CAMPAIGN_HEAD_SHA:base.sha}));
  assert.throws(() => check({}, {}, {GITHUB_EVENT_NAME:'push'}));
  const extra = cwd + '/backend/src/extra.ts';
  await writeFile(extra, 'new');
  assert.throws(() => check());
  await rm(extra);
  for (const path of paths) {
    await writeFile(cwd + '/' + path, 'changed');
    assert.throws(() => check());
    const sha = commit();
    assert.throws(() => check({}, {sha}, {CAMPAIGN_HEAD_SHA:sha}));
    git('checkout','--detach',head.sha);
    assert.doesNotThrow(() => check());
  }
});
