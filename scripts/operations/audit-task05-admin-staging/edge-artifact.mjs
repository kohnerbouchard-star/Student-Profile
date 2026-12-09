import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const graphs = JSON.parse(readFileSync(new URL('source-graphs.json',import.meta.url),'utf8'));
const digest = value => createHash('sha256').update(value).digest('hex');
const bundleLimit = 8 * 1024 * 1024;
const approvedRoots = new Set(['admin-api','web-session-api']);
const prerequisites = [
  'ECONOVARIA_WEB_ALLOWED_ORIGINS',
  'ECONOVARIA_WEB_SESSION_ENCRYPTION_KEY',
  'ECONOVARIA_RATE_LIMIT_HMAC_SECRET',
  'ECONOVARIA_TRUSTED_CLIENT_IP_HEADER',
];

export function assertSessionPrerequisites(secrets) {
  assert.ok(Array.isArray(secrets),'Clean staging secret metadata is unavailable.');
  for (const name of prerequisites) {
    const entries = secrets.filter(entry => entry?.name === name);
    assert.ok(entries.length === 1 && typeof entries[0].value === 'string' && entries[0].value.length > 0,
      `Required clean staging secret metadata is missing: ${name}`);
    const { value } = entries[0];
    if (name === 'ECONOVARIA_TRUSTED_CLIENT_IP_HEADER') {
      const headerForms = ['x-real-ip', 'x-real-ip\n', 'x-real-ip\r\n'];
      assert.ok(value.trim().toLowerCase() === 'x-real-ip' || headerForms.some(header => digest(header) === value),
        'The clean staging trusted-IP header is incompatible with the authenticated Admin BFF.');
    }
    if (name === 'ECONOVARIA_WEB_SESSION_ENCRYPTION_KEY' && !/^[0-9a-f]{64}$/u.test(value)) {
      assert.ok(/^[A-Za-z0-9_-]{43}$/u.test(value.trim()) && Buffer.from(value.trim(),'base64url').length === 32,
        'The clean staging web session key has an invalid shape.');
    }
  }
}

export function reviewedEdgeSource(checkout, commit, slug) {
  assert.ok(approvedRoots.has(slug),'Unreviewed Edge root.');
  assert.match(commit,/^[0-9a-f]{40}$/u);
  const paths = graphs[slug];
  assert.equal(paths.length,slug === 'admin-api' ? 155 : 29);
  assert.equal(new Set(paths).size,paths.length);
  return new Map(paths.map(path => {
    assert.match(path,/^backend\/(?:src|supabase\/functions)\/[-A-Za-z0-9_./]+$/u);
    assert.ok(!path.split('/').includes('..'));
    const bytes = execFileSync('git',['-C',checkout,'show',`${commit}:${path}`],{
      stdio:['ignore','pipe','pipe'], timeout:10_000,maxBuffer:bundleLimit,
    });
    return [path,bytes];
  }));
}

export function edgeSourceDigest(files) {
  const rows = Array.from(files,([path,bytes]) => ({
    name:path.slice('backend/'.length), bytes:bytes.length, sha256:digest(bytes),
  })).sort((left,right) => left.name.localeCompare(right.name));
  return digest(JSON.stringify(rows));
}

async function readBoundedBundle(response) {
  const reader = response.body?.getReader();
  assert.ok(reader,'Staged function source body is missing.');
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done,value } = await reader.read();
      if (done) return Buffer.concat(chunks);
      length += value.byteLength;
      if (length > bundleLimit) {
        await reader.cancel();
        throw new Error('Staged function source body exceeded its byte limit.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
}

export async function verifyEdgeSource(response, files, checkout, slug) {
  assert.ok(approvedRoots.has(slug),'Unreviewed Edge root.');
  const type = response.headers.get('content-type');
  assert.ok(/^multipart\/[a-z0-9.-]+;[^\u0000-\u001f]*$/iu.test(type ?? ''),'Staged source response is not multipart.');
  const bytes = await readBoundedBundle(response);
  const scratch = mkdtempSync(join(tmpdir(),'task05-edge-source-'));
  try {
    const boundary = 'econovaria-task05-reviewed-runtime-source';
    const approvedFiles = Buffer.concat([
      ...Array.from(files,([path,content]) => [
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${path}"\r\n\r\n`),
        content, Buffer.from('\r\n'),
      ]).flat(),
      Buffer.from(`--${boundary}--\r\n`),
    ]);
    const filenames = ['expected.body','expected.headers','served.body','served.headers'].map(name => join(scratch,name));
    for (const [i,value] of [approvedFiles,`Content-Type: multipart/form-data; boundary=${boundary}\r\n`,bytes,
      `Content-Type: ${type}\r\n`].entries()) writeFileSync(filenames[i],value,{mode:0o600});
    try {
      return execFileSync(process.execPath,[join(checkout,'scripts/verify-edge-function-multipart-source.mjs'),...filenames,slug],{
        encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:20_000,maxBuffer:16_384,
      }).trim();
    } catch { throw new Error(`The clean staging ${slug} source graph differed from the approved Git source.`); }
  } finally { rmSync(scratch,{recursive:true,force:true}); }
}

export async function attestEdgeSource({management,generations,expected,checkout,commit,slug,sourceDigest}) {
  const files = reviewedEdgeSource(checkout,commit,slug);
  assert.equal(edgeSourceDigest(files),sourceDigest,'The reviewed Git source graph changed.');
  await generations.exact(expected);
  const response = await management(`functions/${slug}/body`);
  assert.equal(await verifyEdgeSource(response,files,checkout,slug),sourceDigest);
  await generations.exact(expected);
  return {sourceDigest,sourceFileCount:files.size};
}
