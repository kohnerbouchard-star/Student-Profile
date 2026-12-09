import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync,mkdtempSync,readFileSync,rmSync,statSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { assertSessionPrerequisites,edgeSourceDigest,reviewedEdgeSource,verifyEdgeSource } from './edge-artifact.mjs';
import { anonymousFailureCode,buildAdminStagingFixtureSql } from './fixture.mjs';
import { createEdgeGenerationFence,createRestorationJournal } from './generation.mjs';
import { createOriginLease } from './origin-lease.mjs';
import { assertPrerequisiteMutation,createPrerequisiteLease,prerequisiteNames } from './prerequisite-lease.mjs';
import { createManagement,restoreStageRuntimeSettings } from './run.mjs';
import { createTrustedIpHeaderLease } from './trusted-ip-header-lease.mjs';

const root = fileURLToPath(new URL('../../../',import.meta.url));
const approval = JSON.parse(readFileSync(new URL('approval.json',import.meta.url),'utf8'));
const boundary = 'task05-reviewed-provider-response';
const contentType = `multipart/form-data; boundary=${boundary}`;
const [encryptionKey,rateLimitKey,trustedIpHeader,mfaHandleKey] = prerequisiteNames;
const originKey = 'ECONOVARIA_WEB_ALLOWED_ORIGINS';
const digest = value => createHash('sha256').update(value).digest('hex');

function sourceResponse(rows) {
  return new Response(Buffer.concat([
    ...Array.from(rows,([path,content]) => [
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"\r\nSupabase-Path: ${path.slice('backend/'.length)}\r\n\r\n`),
      content,Buffer.from('\r\n'),
    ]).flat(),
    Buffer.from(`--${boundary}--\r\n`),
  ]),{headers:{'Content-Type':contentType}});
}

test('full exact Admin and web-session source graphs match the reviewed checked-out commits', async () => {
  const inputs = [
    ['admin-api',approval.candidate,approval.adminSourceGraphSha256,156,
      process.env.TASK05_ADMIN_TEST_CHECKOUT ?? resolve(root,'../reviewed-admin-source')],
    ['web-session-api',approval.webSession.candidate,approval.webSession.sourceGraphSha256,29,
      process.env.TASK05_WEB_TEST_CHECKOUT ?? resolve(root,'../reviewed-web-session-source')],
  ];
  for (const [slug,sha,graphDigest,count,checkout] of inputs) {
    const files = reviewedEdgeSource(checkout,sha,slug);
    assert.equal(files.size,count);
    assert.equal(edgeSourceDigest(files),graphDigest);
    assert.equal(await verifyEdgeSource(sourceResponse(files),files,checkout,slug),graphDigest);
    const [path,bytes] = files.entries().next().value;
    const changed = new Map(files).set(path,Buffer.concat([bytes,Buffer.from('\n')]));
    const [, ...omitted] = files;
    for (const rows of [changed,omitted,[...files,[path,bytes]],[...files,['backend/src/unreviewed.ts',bytes]]]) {
      await assert.rejects(verifyEdgeSource(sourceResponse(rows),files,checkout,slug),/source graph differed/u);
    }
    if (slug === 'admin-api') {
      const campaignContract = 'backend/src/domains/campaign/contracts/campaignRuntimeContracts.ts';
      const campaignBytes = files.get(campaignContract);
      assert.ok(campaignBytes);
      const legacyGraph = new Map(files);
      legacyGraph.delete(campaignContract);
      await assert.rejects(verifyEdgeSource(sourceResponse(legacyGraph),files,checkout,slug),/source graph differed/u);
      const changedCampaign = new Map(files).set(campaignContract,Buffer.concat([campaignBytes,Buffer.from('\n')]));
      await assert.rejects(verifyEdgeSource(sourceResponse(changedCampaign),files,checkout,slug),/source graph differed/u);
    }
  }
  assert.throws(() => reviewedEdgeSource(root,approval.candidate,'banking-fx-orchestrator'),/Unreviewed Edge root/u);
});

test('clean staging preflight checks names and the exact trusted IP without leaking secret values', () => {
  const names = [originKey,...prerequisiteNames];
  const values = names.map(name => ({name,value:'a'.repeat(64)}));
  values[3].value = createHash('sha256').update('x-real-ip').digest('hex');
  assert.doesNotThrow(() => assertSessionPrerequisites(values));
  for (const providerHeader of ['cf-connecting-ip', createHash('sha256').update('cf-connecting-ip\n').digest('hex')]) {
    const compatible = values.map((entry,index) => index === 3 ? {...entry,value:providerHeader} : entry);
    assert.doesNotThrow(() => assertSessionPrerequisites(compatible));
  }
  const untrusted = values.map((entry,index) => index === 3 ? {...entry,value:'x-forwarded-for'} : entry);
  assert.throws(() => assertSessionPrerequisites(untrusted),/trusted-IP header is incompatible/u);
  assert.throws(() => assertSessionPrerequisites(values.slice(1)),/ECONOVARIA_WEB_ALLOWED_ORIGINS/u);
  assert.throws(() => assertSessionPrerequisites([...values,values[1]]),/ECONOVARIA_WEB_SESSION_ENCRYPTION_KEY/u);
  for (const [index,expectation] of [[1,/web session key has an invalid shape/u],[2,/rate-limit key has an invalid shape/u],
    [3,/trusted-IP header is incompatible/u],[4,/MFA handle key has an invalid shape/u]]) {
    const malformed = values.map((item,i) => i===index ? {...item,value:'do-not-disclose-this-test-value'} : item);
    assert.throws(() => assertSessionPrerequisites(malformed),error => {
      assert.match(error.message,expectation);
      assert.doesNotMatch(error.message,/do-not-disclose/u);
      return true;
    });
  }
});

function leaseHarness(t, present = {}) {
  const directory = mkdtempSync(join(tmpdir(),'task05-prerequisite-test-'));
  t.after(() => rmSync(directory,{recursive:true,force:true}));
  const state = new Map([[originKey,digest('exact untouched stage origin')],...Object.entries(present)]);
  const mutations = [];
  const provisioned = [];
  const receiptPath = join(directory,'receipt.json');
  const dependencies = {
    head:'a'.repeat(40),runId:'12345',receiptPath,wait:async () => {},
    listSecrets:async () => Array.from(state,([name,value]) => ({name,value})),
    putMissing:async entries => {
      mutations.push(['POST',entries.map(({name}) => name)]);
      for (const {name,value} of entries) {
        assert.ok(!state.has(name));
        state.set(name,digest(value));
        provisioned.push({name,value});
      }
    },
    deleteOwned:async names => {
      mutations.push(['DELETE',names]);
      for (const name of names) state.delete(name);
    },
  };
  return { state,mutations,receiptPath,provisioned,dependencies,lease:createPrerequisiteLease(dependencies) };
}

test('the lease generates only absent input, preserves origin and existing keys, and restores idempotently', async t => {
  const installed = {[rateLimitKey]:'b'.repeat(64),[trustedIpHeader]:digest('x-real-ip\r\n')};
  const {lease,state,mutations,provisioned,receiptPath} = leaseHarness(t,installed);
  const baseline = [...state];
  assert.deepEqual(await lease.enable(),[encryptionKey,mfaHandleKey]);
  assert.deepEqual(mutations,[['POST',[encryptionKey,mfaHandleKey]]]);
  assert.ok(provisioned.every(({value}) => /^[A-Za-z0-9_-]{43}$/u.test(value) && Buffer.from(value,'base64url').length===32));
  assert.equal(statSync(receiptPath).mode & 0o777,0o600);
  const stored = readFileSync(receiptPath,'utf8');
  assert.ok(provisioned.every(({value}) => !stored.includes(value)));
  assert.equal(await lease.restore(),'RESTORED');
  assert.equal(await lease.restore(),'RESTORED');
  assert.deepEqual(mutations,[['POST',[encryptionKey,mfaHandleKey]],['DELETE',[encryptionKey,mfaHandleKey]]]);
  assert.deepEqual([...state],baseline);
});

test('all present prerequisites are preserved without mutations or a recovery record', async t => {
  const {lease,mutations,receiptPath} = leaseHarness(t,{
    [encryptionKey]:'a'.repeat(64),[rateLimitKey]:'b'.repeat(64),
    [trustedIpHeader]:'x-real-ip',[mfaHandleKey]:'c'.repeat(64),
  });
  assert.deepEqual(await lease.enable(),[]);
  assert.equal(await lease.restore(),'NOT_REQUIRED');
  assert.deepEqual(mutations,[]);
  assert.equal(existsSync(receiptPath),false);
});

test('recovery removes confirmed owned inputs after a lost write reply and preserves a replacement', async t => {
  const {state,dependencies,mutations,receiptPath} = leaseHarness(t);
  const lease = createPrerequisiteLease({...dependencies,putMissing:async entries => {
    await dependencies.putMissing(entries);
    throw new Error('reply lost');
  }});
  await assert.rejects(lease.enable(),/reply lost/u);
  assert.ok(existsSync(receiptPath));
  const replacement = 'b'.repeat(64);
  state.set(encryptionKey,replacement);
  const recovery = createPrerequisiteLease(dependencies);
  await assert.rejects(recovery.restore(),/changed outside this run/u);
  assert.equal(state.get(encryptionKey),replacement);
  assert.deepEqual(mutations,[['POST',prerequisiteNames],['DELETE',[rateLimitKey,trustedIpHeader,mfaHandleKey]]]);
  assert.equal(state.size,2);
});

test('a stale temp file cannot prevent recovery and a late same-run value is compare-removed on a second attempt', async t => {
  const {state,dependencies,mutations,provisioned,receiptPath} = leaseHarness(t);
  const lease = createPrerequisiteLease(dependencies);
  await lease.enable();
  writeFileSync(`${receiptPath}.tmp`,'stale interrupted temp',{mode:0o600,flag:'wx'});
  assert.equal(await lease.restore(),'RESTORED');
  const late = provisioned.find(({name}) => name === mfaHandleKey);
  state.set(late.name,digest(late.value));
  state.set(encryptionKey,'b'.repeat(64));
  let writes = 0;
  await assert.rejects(lease.restore({recordWrite:() => { writes += 1; }}),/changed outside this run/u);
  assert.equal(writes,1);
  assert.equal(state.has(late.name),false);
  assert.equal(state.get(encryptionKey),'b'.repeat(64));
  assert.deepEqual(mutations.at(-1),['DELETE',[mfaHandleKey]]);
});

function generationJournalHarness(t) {
  const directory = mkdtempSync(join(tmpdir(),'task05-restoration-test-'));
  t.after(() => rmSync(directory,{recursive:true,force:true}));
  const options = {head:'a'.repeat(40),runId:'12345',path:join(directory,'restore.json')};
  const initial = Object.fromEntries(['admin','web','mfa'].map((name,index) => [
    name,{version:19+index,bundleSha256:'b'.repeat(64)},
  ]));
  const advance = before => Object.fromEntries(Object.entries(before).map(([name,state]) => [
    name,{...state,version:state.version+1},
  ]));
  return {journal:createRestorationJournal(options),options,initial,advance};
}

test('restoration attests each sequential write and idempotent rechecks expect no further versions', async t => {
  const {journal,options,initial,advance} = generationJournalHarness(t);
  const {lease:prerequisites,dependencies,state:secrets} = leaseHarness(t);
  secrets.set(trustedIpHeader,digest('cf-connecting-ip\r\n'));
  await prerequisites.enable();
  const previousOrigin = 'https://econovaria-staging-clean-old-econovaria.vercel.app';
  const previewOrigin = 'https://econovaria-staging-clean-new-econovaria.vercel.app';
  let configuredOrigin = previousOrigin;
  let state = initial;
  const origin = createOriginLease({head:options.head,runId:options.runId,previousOrigin,previewOrigin,
    receiptPath:join(options.path,'../origin.json'),
    listSecrets:async () => [{name:originKey,value:digest(configuredOrigin)}],
    setOriginValue:async value => {
      configuredOrigin=value;
      state=advance(state);
    },
    checkOptions:async value => configuredOrigin.split(',').includes(value),wait:async () => {},
  });
  const trustedIpHeaderLease = createTrustedIpHeaderLease({...dependencies,head:options.head,runId:options.runId,
    receiptPath:join(options.path,'../trusted-header.json'),
    setHeaderValue:async value => {
      secrets.set(trustedIpHeader,digest(value));
      state=advance(state);
    },
  });
  await trustedIpHeaderLease.enable({beforeWrite:async () => {},recordWrite:() => {}});
  await origin.enable();
  state = initial;
  const prerequisiteRestore = createPrerequisiteLease({...dependencies,deleteOwned:async names => {
    await dependencies.deleteOwned(names);
    state=advance(state);
  }});
  const captures = [];
  const proofs = [];
  const reports = [];
  const verification = {journal,trustedIpHeaderLease,report:value => reports.push(value),
    capture:async () => { captures.push(state); return state; },
    attest:async before => { assert.deepEqual(state,advance(before)); proofs.push(state); return state; }};
  assert.deepEqual(await restoreStageRuntimeSettings(origin,prerequisiteRestore,verification),
    {origin:'RESTORED',trustedIpHeader:'RESTORED',prerequisites:'RESTORED'});
  assert.equal(captures.length,3);
  assert.equal(proofs.length,3);
  assert.deepEqual(reports[0].transitions.origin.after,{admin:20,web:21,mfa:22});
  assert.deepEqual(reports[0].transitions.trustedIpHeader.after,{admin:21,web:22,mfa:23});
  assert.deepEqual(reports[0].transitions.prerequisites.after,{admin:22,web:23,mfa:24});
  assert.equal(secrets.get(trustedIpHeader),digest('cf-connecting-ip\r\n'));
  assert.doesNotMatch(JSON.stringify(reports),/b{64}/u);
  assert.equal(statSync(options.path).mode & 0o777,0o600);
  assert.deepEqual(await restoreStageRuntimeSettings(origin,prerequisiteRestore,verification),
    {origin:'RESTORED',trustedIpHeader:'RESTORED',prerequisites:'RESTORED'});
  assert.equal(captures.length,3);
  assert.equal(proofs.length,3);
});

test('recovery resumes an interrupted pending generation proof without replaying a settings write', async t => {
  const {journal,options,initial,advance} = generationJournalHarness(t);
  journal.set('origin',{status:'PENDING',before:initial});
  let attestations = 0;
  const idempotent = {restore:async () => 'RESTORED'};
  const absent = {restore:async () => 'NOT_REQUIRED'};
  const recoveredJournal = createRestorationJournal(options);
  assert.deepEqual(await restoreStageRuntimeSettings(idempotent,absent,{
    journal:recoveredJournal,
    capture:async () => assert.fail('idempotent recovery should not capture a new write'),
    attest:async before => { attestations += 1; return advance(before); },
    report:() => {},
  }),{origin:'RESTORED',prerequisites:'NOT_REQUIRED'});
  assert.equal(attestations,1);
  assert.equal(recoveredJournal.get('origin').status,'ATTESTED');
});

test('restoration still performs both writes when metadata capture or generation attestation fails', async t => {
  const {journal,initial} = generationJournalHarness(t);
  const writes = [];
  let captures = 0;
  const restore = name => ({restore:async ({beforeWrite,recordWrite}) => {
    await beforeWrite();
    recordWrite();
    writes.push(name);
    return 'RESTORED';
  }});
  const reports = [];
  await assert.rejects(restoreStageRuntimeSettings(restore('origin'),restore('prerequisites'),{
    journal,report:value => reports.push(value),
    capture:async () => { if (captures++ === 0) throw new Error('metadata unavailable'); return initial; },
    attest:async () => { throw new Error('generation did not propagate'); },
  }),/settings restoration needs recovery/u);
  assert.deepEqual(writes,['origin','prerequisites']);
  assert.deepEqual(reports[0].settings,{origin:'RESTORED',prerequisites:'RESTORED'});
  assert.deepEqual(reports[0].transitions,{origin:{status:'UNVERIFIED'},prerequisites:{status:'PENDING'}});
});

test('a settings write cannot target origin, another key, invalid plaintext, or duplicate names', async t => {
  const {lease,provisioned} = leaseHarness(t);
  assert.deepEqual(await lease.enable(),prerequisiteNames);
  assert.ok(provisioned.every(({name,value}) => name===trustedIpHeader ? value==='x-real-ip' : value.length>=43));
  const hmac = provisioned.find(({name}) => name===rateLimitKey).value;
  assert.ok(/^[A-Za-z0-9_-]{86}$/u.test(hmac) && new Set(hmac).size >= 20);
  for (const names of [[],[originKey],[encryptionKey,encryptionKey],['OTHER']]) {
    assert.throws(() => assertPrerequisiteMutation('DELETE',names));
  }
  for (const body of [[{name:originKey,value:'x-real-ip'}],[{name:trustedIpHeader,value:'x-forwarded-for'}],
    [{name:rateLimitKey,value:'x'.repeat(86)}],[{name:encryptionKey,value:'bad'}],
    [{name:mfaHandleKey,value:'b'.repeat(64)}]]) {
    assert.throws(() => assertPrerequisiteMutation('POST',body));
  }
  assert.equal(await lease.restore(),'RESTORED');
});

test('Management wire limits bulk POST and DELETE to the approved clean staging settings', async () => {
  assert.deepEqual(approval.prerequisiteLease,prerequisiteNames);
  const requests = [];
  const management = createManagement('synthetic-transport-credential',async (url,options) => {
    requests.push({url,method:options.method,body:options.body && JSON.parse(options.body),redirect:options.redirect});
    return new Response(null,{status:204});
  });
  const payload = [{name:encryptionKey,value:Buffer.alloc(32,19).toString('base64url')},{name:trustedIpHeader,value:'x-real-ip'}];
  const headerPayload = [{name:trustedIpHeader,value:'cf-connecting-ip\r\n'}];
  await management('secrets',payload);
  await management('secrets',headerPayload);
  await management('secrets',[encryptionKey,trustedIpHeader],'DELETE');
  await management('functions/staff-mfa-api');
  await management('config/auth');
  for (const input of [['secrets',[originKey],'DELETE'],['secrets',[{name:originKey,value:'https://unexpected.invalid'}]],
    ['secrets',[{name:trustedIpHeader,value:'x-forwarded-for'}]],['secrets',[{name:trustedIpHeader,value:'cf-connecting-ip',extra:true}]],
    ['functions/staff-mfa-api',[encryptionKey],'DELETE'],['secrets/extra',payload],['secrets',payload,'PUT'],
    ['config/auth',{mfa_totp_enroll_enabled:true},'PATCH']]) {
    await assert.rejects(management(...input));
  }
  const host = 'https://api.supabase.com/v1/projects/hyagywlfurjjscsfxhkr';
  assert.deepEqual(requests,[
    {url:`${host}/secrets`,method:'POST',body:payload,redirect:'error'},
    {url:`${host}/secrets`,method:'POST',body:headerPayload,redirect:'error'},
    {url:`${host}/secrets`,method:'DELETE',body:[encryptionKey,trustedIpHeader],redirect:'error'},
    {url:`${host}/functions/staff-mfa-api`,method:'GET',body:undefined,redirect:'error'},
    {url:`${host}/config/auth`,method:'GET',body:undefined,redirect:'error'},
  ]);
});

test('fixture admission checks live Auth sessions before granting any stage setting lease', () => {
  const fixture = buildAdminStagingFixtureSql({runId:'123-1',candidate:approval.candidate,projectRef:approval.projectRef});
  assert.match(fixture.preflight,/not exists\(select 1 from auth\.sessions where not_after is null or not_after>clock_timestamp\(\)\) as auth_sessions_idle/u);
});

test('Admin and web-session generation fences preserve the intended JWT policies', async () => {
  const base = {version:13,bundleSha256:'a'.repeat(64)};
  for (const [slug,jwtVerification] of [['admin-api',true],['web-session-api',false],['staff-mfa-api',true]]) {
    const valid = {slug,version:base.version,ezbr_sha256:base.bundleSha256,id:'approved-edge-id',
      entrypoint_path:`/tmp/bundle/source/backend/supabase/functions/${slug}/index.ts`,
      import_map_path:`/tmp/bundle/source/supabase/functions/${slug}/deno.json`,
      import_map:true,verify_jwt:jwtVerification,status:'ACTIVE'};
    let provider = valid;
    const fence = createEdgeGenerationFence({slug,jwtVerification,functionId:provider.id,checkSourceConfig:true,
      readFunction:async () => provider});
    await assert.doesNotReject(fence.exact(base));
    provider = {...provider,verify_jwt:!jwtVerification};
    await assert.rejects(fence.exact(base),/JWT verification changed/u);
    provider = {...valid,import_map:false};
    await assert.rejects(fence.exact(base),/import map is missing/u);
    provider = {...valid,entrypoint_path:'/tmp/bundle/source/supabase/functions/other/index.ts'};
    await assert.rejects(fence.exact(base),/provider source paths changed/u);
    provider = {...valid,version:15};
    await assert.rejects(fence.transition(base,14,true),/Unexpected staged Edge state/u);
    provider = {...valid,version:14};
    assert.deepEqual(await fence.transition(base,14,true),{...base,version:14});
    provider = {...valid,version:14,ezbr_sha256:'b'.repeat(64)};
    await assert.rejects(fence.transition(base,14,true),/unexpectedly changed the bundle/u);
  }
});

test('anonymous failures disclose only bounded allowlisted response codes', async () => {
  const response = (body,type = 'application/json') => ({
    headers:() => ({'content-type':type}), body:async () => Buffer.from(JSON.stringify(body)),
  });
  assert.equal(await anonymousFailureCode(response({error:{code:'admin_bff_configuration_invalid',message:'hidden'}})),
    'admin_bff_configuration_invalid');
  assert.equal(await anonymousFailureCode(response({error:{code:'staff_login_unavailable',message:'hidden'}})),
    'staff_login_unavailable');
  assert.equal(await anonymousFailureCode(response({error:{code:'unrelated-private-input'}})),null);
  assert.equal(await anonymousFailureCode(response({error:{code:'web_session_unavailable',message:'x'.repeat(8192)}})),null);
  assert.equal(await anonymousFailureCode(response({error:{code:'web_session_unavailable'}},'text/html')),null);
});
