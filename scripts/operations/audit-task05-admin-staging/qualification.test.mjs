import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { assertSessionPrerequisites,edgeSourceDigest,reviewedEdgeSource,verifyEdgeSource } from './edge-artifact.mjs';
import { anonymousFailureCode } from './fixture.mjs';
import { createEdgeGenerationFence } from './generation.mjs';

const root = fileURLToPath(new URL('../../../',import.meta.url));
const approval = JSON.parse(readFileSync(new URL('approval.json',import.meta.url),'utf8'));
const boundary = 'task05-reviewed-provider-response';
const contentType = `multipart/form-data; boundary=${boundary}`;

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
    ['admin-api',approval.candidate,approval.adminSourceGraphSha256,155,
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
  }
  assert.throws(() => reviewedEdgeSource(root,approval.candidate,'banking-fx-orchestrator'),/Unreviewed Edge root/u);
});

test('clean staging preflight checks names and the exact trusted IP without leaking secret values', () => {
  const names = ['ECONOVARIA_WEB_ALLOWED_ORIGINS','ECONOVARIA_WEB_SESSION_ENCRYPTION_KEY',
    'ECONOVARIA_RATE_LIMIT_HMAC_SECRET','ECONOVARIA_TRUSTED_CLIENT_IP_HEADER'];
  const values = names.map(name => ({name,value:'a'.repeat(64)}));
  values[3].value = createHash('sha256').update('x-real-ip').digest('hex');
  assert.doesNotThrow(() => assertSessionPrerequisites(values));
  assert.throws(() => assertSessionPrerequisites(values.slice(1)),/ECONOVARIA_WEB_ALLOWED_ORIGINS/u);
  assert.throws(() => assertSessionPrerequisites([...values,values[1]]),/ECONOVARIA_WEB_SESSION_ENCRYPTION_KEY/u);
  for (const [index,expectation] of [[1,/web session key has an invalid shape/u],[3,/trusted-IP header is incompatible/u]]) {
    const malformed = values.map((item,i) => i===index ? {...item,value:'do-not-disclose-this-test-value'} : item);
    assert.throws(() => assertSessionPrerequisites(malformed),error => {
      assert.match(error.message,expectation);
      assert.doesNotMatch(error.message,/do-not-disclose/u);
      return true;
    });
  }
});

test('Admin and web-session generation fences preserve the intended JWT policies', async () => {
  const base = {version:13,bundleSha256:'a'.repeat(64)};
  for (const [slug,jwtVerification] of [['admin-api',true],['web-session-api',false]]) {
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
    await assert.rejects(fence.transition(base,14,true),/Unexpected staged Admin state/u);
  }
});

test('anonymous failures disclose only bounded allowlisted response codes', async () => {
  const response = (body,type = 'application/json') => ({
    headers:() => ({'content-type':type}), body:async () => Buffer.from(JSON.stringify(body)),
  });
  assert.equal(await anonymousFailureCode(response({error:{code:'admin_bff_configuration_invalid',message:'hidden'}})),
    'admin_bff_configuration_invalid');
  assert.equal(await anonymousFailureCode(response({error:{code:'unrelated-private-input'}})),null);
  assert.equal(await anonymousFailureCode(response({error:{code:'web_session_unavailable',message:'x'.repeat(8192)}})),null);
  assert.equal(await anonymousFailureCode(response({error:{code:'web_session_unavailable'}},'text/html')),null);
});
