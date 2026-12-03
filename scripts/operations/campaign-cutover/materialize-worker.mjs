import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const [mode, out] = process.argv.slice(2);
if (!['forward','rollback'].includes(mode) || !out) throw Error('Invalid bundle preparation arguments.');
const m = JSON.parse(readFileSync(new URL('./manifest.json',import.meta.url),'utf8'));
const git = (...args) => execFileSync('git',args,{stdio:['ignore','pipe','ignore'],maxBuffer:5*1024*1024});
const names = new Set();
const id = /^[a-f0-9]{40}$/;
const listed = m.bundles[mode];
if (!m.migration.path.startsWith('backend/supabase/migrations/20261009000000_')
  || !id.test(m.migration.blob) || !id.test(m.sourceCommit)
  || String(git('rev-parse',m.sourceCommit+':'+m.migration.path)).trim() !== m.migration.blob
  || String(git('rev-parse','HEAD:'+m.migration.path)).trim() !== m.migration.blob) {
  throw Error('Pinned Campaign migration drifted.');
}
const gitBlob = (bytes) => createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const workspace = resolve(out);
for (const [path, digest] of listed) {
  if (!/^backend\/[a-zA-Z0-9_./-]+$/.test(path) || path.split('/').some(p=>!p||p==='.'||p==='..')
    || names.has(path) || !id.test(digest)) throw Error('Invalid Campaign bundle member.');
  names.add(path);
  if (mode==='forward' && (String(git('rev-parse',m.sourceCommit+':'+path)).trim()!==digest
    || String(git('rev-parse','HEAD:'+path)).trim()!==digest)) throw Error('Pinned worker source drifted.');
  const bytes=git('cat-file','blob',digest);
  if (gitBlob(bytes)!==digest) throw Error('Worker input hash mismatch.');
  const file=join(workspace,path);
  mkdirSync(dirname(file),{mode:0o700,recursive:true});writeFileSync(file,bytes,{flag:'wx',mode:0o600});
}
if (!names.has(m.entrypoint) || (mode==='forward')!==names.has(m.importMap)) throw Error('Invalid Campaign entrypoint or import map.');
writeFileSync(join(workspace,'metadata.json'),JSON.stringify({name:m.slug,entrypoint_path:m.entrypoint,verify_jwt:false,
  ...(mode==='forward'?{import_map_path:m.importMap}:{})}),{flag:'wx',mode:0o600});
writeFileSync(join(workspace,'file-list.txt'),[...names].join('\n')+'\n',{flag:'wx',mode:0o600});
