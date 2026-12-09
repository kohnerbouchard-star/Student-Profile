import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const purgerSlug = 'game-data-purger';
export const purgerPaths = [
  'backend/supabase/functions/_shared/vendor/tslib-2.8.1/tslib.mjs',
  'backend/supabase/functions/game-data-purger/deno.json',
  'backend/supabase/functions/game-data-purger/index.ts',
  'backend/supabase/functions/game-data-purger/runtimeBinding.ts',
];
const hash = value => createHash('sha256').update(value).digest('hex');

export function purgerGraph(checkout) {
  const files = new Map(purgerPaths.map(path => [path, readFileSync(join(checkout, path))]));
  const digest = hash(JSON.stringify([...files].map(([path,bytes]) => [path,hash(bytes)])));
  return {files, digest};
}

async function readBundle(response) {
  const reader = response.body?.getReader();
  assert.ok(reader, 'The clean staging purger body is missing');
  const parts = [];
  let size = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) return Buffer.concat(parts, size);
      size += value.length;
      if (size > 1024 * 1024) {
        void reader.cancel().catch(() => {});
        throw new Error('The clean staging purger body exceeded its size limit');
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

function sourcePath(headers) {
  const disposition = headers.get('content-disposition') ?? '';
  const filename = /(?:^|;)\s*filename=(?:"([^"\\]+)"|([^;\s]+))/iu.exec(disposition);
  let path = headers.get('supabase-path') ?? filename?.[1] ?? filename?.[2];
  if (!path && /(?:^|;)\s*name="?metadata"?(?:;|$)/iu.test(disposition)) return null;
  assert.ok(path, 'A clean staging purger source part does not name a file');
  path = path.replace(/^\.\//u,'').replace(/^supabase\/functions\/game-data-purger\/backend\//u,'backend/');
  if (path.startsWith('functions/')) path = 'supabase/' + path;
  return path.startsWith('backend/') ? path : 'backend/' + path;
}

export async function attestPurgerBody(response, approved) {
  const type = response.headers.get('content-type') ?? '';
  const parsed = /(?:^|;)\s*boundary=(?:"([A-Za-z0-9'()+_,./:=? -]+)"|([A-Za-z0-9'()+_,./:=?-]+))/iu.exec(type);
  const boundary = parsed?.[1] ?? parsed?.[2];
  assert.ok(/^multipart\//iu.test(type) && boundary && boundary.length <= 200);
  const payload = await readBundle(response);
  const delimiter = Buffer.from(`--${boundary}`);
  const next = Buffer.concat([Buffer.from('\r\n'),delimiter]);
  const separator = Buffer.from('\r\n\r\n');
  assert.ok(payload.subarray(0,delimiter.length).equals(delimiter));
  const observed = new Set();
  let cursor = delimiter.length;
  for (;;) {
    const marker = payload.toString('ascii',cursor,cursor+2);
    if (marker === '--') break;
    assert.equal(marker,'\r\n');
    const bodyStart = payload.indexOf(separator,cursor + 2);
    assert.ok(bodyStart >= cursor + 2);
    const lines = payload.subarray(cursor + 2, bodyStart).toString('utf8').split('\r\n');
    const headers = new Headers();
    for (const line of lines) {
      const index = line.indexOf(':');
      assert.ok(index > 0);
      const name = line.slice(0,index).trim();
      assert.ok(!headers.has(name));
      headers.set(name,line.slice(index+1).trim());
    }
    const contentStart = bodyStart + separator.length;
    const end = payload.indexOf(next,contentStart);
    assert.ok(end >= contentStart);
    const path = sourcePath(headers);
    if (path !== null) {
      assert.ok(!observed.has(path) && approved.files.has(path), 'The served purger graph has unexpected or duplicate files');
      assert.ok(payload.subarray(contentStart,end).equals(approved.files.get(path)), 'A served purger source file differs from Git');
      observed.add(path);
    }
    cursor = end + next.length;
  }
  assert.equal(observed.size,approved.files.size,'The served purger graph is incomplete');
  return {sourceGraphSha256:approved.digest,sourceFileCount:observed.size};
}
