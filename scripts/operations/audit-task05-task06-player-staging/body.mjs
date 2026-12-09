import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const hash = value => createHash('sha256').update(value).digest('hex');
const boundaryLimit = 200;
export async function readBoundedBody(response, limit) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('TASK05_TASK06_BODY_MISSING');
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) return Buffer.concat(chunks, size);
      size += part.value.length;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        throw new Error('TASK05_TASK06_BODY_LIMIT');
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
}

function partPath(headers, slug) {
  const disposition = headers.get('content-disposition') ?? '';
  let path = headers.get('supabase-path');
  if (!path) {
    const extended = /(?:^|;)\s*filename\*="?(?:UTF-8|US-ASCII)'[^']*'([^;"\s]+)/iu.exec(disposition)?.[1];
    const filename = /(?:^|;)\s*filename=(?:"([^"\\]+)"|([^;\s]+))/iu.exec(disposition);
    path = extended ? decodeURIComponent(extended) : filename?.[1] ?? filename?.[2];
  }
  if (!path && /(?:^|;)\s*name="?metadata"?(?:;|$)/iu.test(disposition)) return null;
  if (!path) throw new Error('TASK05_TASK06_BODY_PATH_MISSING');
  const normalized = path.replace(/^\.\//u, '').replace(new RegExp(`^supabase/functions/${slug}/backend/`, 'u'), 'backend/');
  const full = slug==='game-data-purger' && /^functions\//u.test(normalized)
    ? `backend/supabase/${normalized}`
    : normalized.startsWith('backend/') ? normalized : `backend/${normalized}`;
  if (!/^backend\/(?:src|supabase\/functions)\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+$/u.test(full)
    || full.split('/').some(segment => segment === '.' || segment === '..')) throw new Error('TASK05_TASK06_BODY_PATH_INVALID');
  return full;
}

const commonPaths = [
  'backend/src/domains/players/api/playerCapabilityManifestHttpHandler.ts',
  'backend/src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts',
  'backend/src/domains/crafting/infrastructure/supabasePlayerCraftingRepository.ts',
  'backend/src/domains/players/contracts/playerCapabilityManifestContracts.ts',
  'backend/supabase/functions/_shared/dispatchPlayerEconomyRoutes.ts',
  'backend/supabase/functions/_shared/vendor/tslib-2.8.1/tslib.mjs',
];
const purgerPaths = [
  'backend/supabase/functions/_shared/vendor/tslib-2.8.1/tslib.mjs',
  ...['deno.json','index.ts','runtimeBinding.ts'].map(name=>`backend/supabase/functions/game-data-purger/${name}`),
];

// Compare the provider's returned source graph byte-for-byte with the clean
// immutable Git checkout and the complete root-specific runtime graph. Deno's
// type-only edges (including campaignRuntimeContracts.ts) are not served files.
export async function verifyServedBody(response, { slug, checkout, graph }) {
  const mime = response.headers.get('content-type') ?? '';
  const parsed = /(?:^|;)\s*boundary=(?:"([A-Za-z0-9'()+_,./:=? -]+)"|([A-Za-z0-9'()+_,./:=?-]+))/iu.exec(mime);
  const boundary = parsed?.[1] ?? parsed?.[2];
  if (!/^multipart\//iu.test(mime) || !boundary || boundary.length > boundaryLimit) throw new Error('TASK05_TASK06_BODY_BOUNDARY_INVALID');
  const payload = await readBoundedBody(response, 16 * 1024 * 1024);
  const delimiter = Buffer.from(`--${boundary}`);
  const boundaryLine = Buffer.from(`\r\n--${boundary}`);
  const separator = Buffer.from('\r\n\r\n');
  if (!payload.subarray(0,delimiter.length).equals(delimiter)) throw new Error('TASK05_TASK06_BODY_OPEN_INVALID');
  const files = new Map();
  let cursor = delimiter.length;
  for (;;) {
    const marker = payload.subarray(cursor,cursor+2).toString();
    if (marker === '--') {
      const remaining = payload.subarray(cursor+2);
      if (remaining.length !== 0 && !remaining.equals(Buffer.from('\r\n'))) throw new Error('TASK05_TASK06_BODY_CLOSE_INVALID');
      break;
    }
    if (marker !== '\r\n') throw new Error('TASK05_TASK06_BODY_PART_BOUNDARY_INVALID');
    const start = cursor+2;
    const end = payload.indexOf(separator,start);
    if (end < start || end-start > 4096) throw new Error('TASK05_TASK06_BODY_PART_HEADER_INVALID');
    const headers = new Map();
    for (const line of payload.subarray(start,end).toString('utf8').split('\r\n')) {
      const match = /^([a-z0-9-]+):\s*([^\r\n\u0000]*)$/iu.exec(line);
      const key = match?.[1].toLowerCase();
      if (!match || headers.has(key)) throw new Error('TASK05_TASK06_BODY_PART_HEADER_INVALID');
      headers.set(key,match[2]);
    }
    const contentStart = end+separator.length;
    const next = payload.indexOf(boundaryLine,contentStart);
    if (next < contentStart) throw new Error('TASK05_TASK06_BODY_CLOSE_INVALID');
    const path = partPath(headers,slug);
    if (path) {
      if (files.size>=1000 || files.has(path)) throw new Error('TASK05_TASK06_BODY_DUPLICATE_PATH');
      const observed = payload.subarray(contentStart,next);
      let reviewed;
      try { reviewed = readFileSync(join(checkout,path)); }
      catch { throw new Error('TASK05_TASK06_BODY_UNREVIEWED_PATH'); }
      if (!observed.equals(reviewed)) throw new Error('TASK05_TASK06_BODY_SOURCE_BYTES_MISMATCH');
      files.set(path,hash(observed));
    }
    cursor = next+boundaryLine.length;
  }
  const required = slug==='game-data-purger' ? purgerPaths : [...commonPaths,`backend/supabase/functions/${slug}/index.ts`,`backend/supabase/functions/${slug}/deno.json`,
    `backend/supabase/functions/${slug}/dispatchPlayerEconomyRoutes.ts`];
  if (!required.every(path=>files.has(path)) || files.size !== graph.verifiedFiles) throw new Error('TASK05_TASK06_BODY_GRAPH_INCOMPLETE');
  const rows = [...files].sort(([left],[right])=>left<right?-1:left>right?1:0);
  const sourceGraphSha256 = hash(JSON.stringify(rows));
  if (sourceGraphSha256 !== graph.sourceGraphSha256) throw new Error('TASK05_TASK06_BODY_GRAPH_DIGEST_MISMATCH');
  return { verifiedFiles: files.size, sourceGraphSha256 };
}
