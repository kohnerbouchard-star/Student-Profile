import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const worker = 'business-operations-worker';
const entrypoint = `backend/supabase/functions/${worker}/index.ts`;
const importMap = `backend/supabase/functions/${worker}/deno.json`;
const sourcePaths = [
  'backend/src/domains/business/api/businessOperationsWorkerHttpHandler.ts',
  'backend/src/domains/business/contracts/businessTreasuryContracts.ts',
  'backend/src/domains/business/infrastructure/supabaseBusinessOperationsRepository.ts',
  'backend/src/domains/business/services/businessOperationsWorker.ts',
  'backend/src/platform/supabase/edgeAuth.ts',
  'backend/src/platform/supabase/edgeResponse.ts',
  'backend/src/platform/supabase/edgeStaffSession.ts',
  'backend/src/security/internalRunnerAuth.ts',
  'backend/src/security/playerRateLimitPolicy.ts',
  'backend/src/security/playerRateLimitService.ts',
  'backend/src/security/rateLimitContracts.ts',
  'backend/src/security/rateLimitKeying.ts',
  'backend/src/security/staffRequestRateLimit.ts',
  'backend/src/security/supabaseRateLimitRepository.ts',
  'backend/supabase/functions/_shared/econovariaAuth.ts',
  'backend/supabase/functions/_shared/vendor/tslib-2.8.1/tslib.mjs',
  importMap,
  entrypoint,
];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const graphLimit = 1024 * 1024;
const hasSourcePath = (value,path) => typeof value === 'string' &&
  [path,path.slice('backend/'.length)].some(source => value.endsWith(`/source/${source}`));

export function approvedBusinessSource(checkout, sha) {
  assert.match(sha,/^[0-9a-f]{40}$/u);
  return new Map(sourcePaths.map(path => [
    path, execFileSync('git',['show',`${sha}:${path}`],{
      cwd:checkout, maxBuffer:graphLimit, timeout:10_000, stdio:['ignore','pipe','pipe'],
    }),
  ]));
}

export function sourceGraphDigest(files) {
  const rows = Array.from(files,([path,bytes]) => ({
    name:path.slice('backend/'.length), bytes:bytes.length, sha256:sha256(bytes),
  })).sort((a,b) => a.name.localeCompare(b.name));
  return sha256(JSON.stringify(rows));
}

export function businessCandidateMetadata(metadata, baseline, candidate) {
  assert.equal(metadata.slug,worker);
  assert.equal(metadata.id,baseline.id);
  assert.equal(metadata.status,'ACTIVE');
  assert.equal(metadata.verify_jwt,false);
  assert.equal(metadata.import_map,true);
  assert.ok(hasSourcePath(metadata.entrypoint_path,entrypoint),'Business candidate entrypoint differed');
  assert.ok(hasSourcePath(metadata.import_map_path,importMap),'Business candidate import map differed');
  assert.equal(candidate.version,baseline.version + 1,'Business candidate version must follow the reviewed baseline');
  assert.equal(metadata.version,candidate.version,'Business candidate deployment is absent or outside the reviewed version');
  const ezbrDigest = metadata.ezbr_sha256;
  assert.ok(/^[0-9a-f]{64}$/u.test(ezbrDigest) && ezbrDigest !== baseline.ezbrDigest,
    'Business candidate bundle digest is missing or unchanged');
  if (candidate.ezbrDigest !== undefined) assert.equal(ezbrDigest,candidate.ezbrDigest);
  return { slug:worker,id:metadata.id,version:metadata.version,ezbrDigest };
}

async function readBundle(response) {
  const reader = response.body?.getReader();
  assert.ok(reader,'Expected a deployed Business source bundle');
  const parts = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done,value } = await reader.read();
      if (done) return Buffer.concat(parts);
      bytes += value.byteLength;
      if (bytes > graphLimit) {
        await reader.cancel();
        throw new Error('Deployed Business source bundle exceeded its byte limit');
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export async function verifyBusinessBundle(response, files, checkout) {
  const contentType = response.headers.get('content-type');
  assert.ok(/^multipart\/[a-z0-9.-]+;[^\u0000-\u001f]*$/iu.test(contentType ?? ''),
    'Expected a multipart Business source bundle');
  const payload = await readBundle(response);
  const scratch = mkdtempSync(join(tmpdir(),'task04-business-readback-'));
  try {
    const boundary = 'econovaria-task04-exact-git-source';
    const expected = Buffer.concat([
      ...Array.from(files,([path,bytes]) => [
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${path}"\r\n\r\n`),
        bytes, Buffer.from('\r\n'),
      ]).flat(),
      Buffer.from(`--${boundary}--\r\n`),
    ]);
    const expectedPath = join(scratch,'approved.body');
    const expectedHeaders = join(scratch,'approved.headers');
    const actualPath = join(scratch,'deployed.body');
    const actualHeaders = join(scratch,'deployed.headers');
    writeFileSync(expectedPath,expected,{mode:0o600});
    writeFileSync(expectedHeaders,`Content-Type: multipart/form-data; boundary=${boundary}\r\n`,{mode:0o600});
    writeFileSync(actualPath,payload,{mode:0o600});
    writeFileSync(actualHeaders,`Content-Type: ${contentType}\r\n`,{mode:0o600});
    try {
      const args = [expectedPath,expectedHeaders,actualPath,actualHeaders,worker];
      return execFileSync(process.execPath,[join(checkout,'scripts/verify-edge-function-multipart-source.mjs'),...args],{
        encoding:'utf8', maxBuffer:16_384, timeout:20_000, stdio:['ignore','pipe','pipe'],
      }).trim();
    } catch {
      throw new Error('Deployed Business source graph differed from the reviewed Git source');
    }
  } finally {
    rmSync(scratch,{recursive:true,force:true});
  }
}

export async function attestBusinessCandidate(request, checkout, approval) {
  const { workerSource,workers,businessCandidate } = approval;
  const source = approvedBusinessSource(checkout,workerSource);
  assert.equal(sourceGraphDigest(source),businessCandidate.sourceGraphSha256,
    'Checked-out Business source graph differed from the protected approval');
  const path = `functions/${worker}`;
  const before = businessCandidateMetadata(await request(path),workers[0],businessCandidate);
  const response = await request(`${path}/body`,{rawResponse:true});
  assert.equal(await verifyBusinessBundle(response,source,checkout),businessCandidate.sourceGraphSha256);
  const after = businessCandidateMetadata(await request(path),workers[0],businessCandidate);
  assert.deepEqual(after,before,'Business worker changed during source readback');
  return { ...after,sourceGraphSha256:businessCandidate.sourceGraphSha256,sourceFileCount:source.size };
}
