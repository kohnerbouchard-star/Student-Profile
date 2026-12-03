import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const [dir] = process.argv.slice(2);
if (!dir) throw Error('Missing isolated output directory');
const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url),'utf8'));
const m = read('./manifest.json');
const git = (...args) => execFileSync('git',args,{stdio:['ignore','pipe','ignore']});
const blob = b => createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const root = 'backend/supabase/';
function bytes(path, oid) {
  if (String(git('rev-parse',m.sourceCommit+':'+path)).trim()!==oid || String(git('rev-parse','HEAD:'+path)).trim()!==oid) throw Error('Source drift: '+path);
  const b = git('cat-file','blob',oid);
  if(blob(b)!==oid) throw Error('Blob mismatch: '+path);
  return b;
}
mkdirSync(dir,{mode:0o700,recursive:true});
const reviewed = ['20261004145731','20261004202506','20261004221307','20261004235046','20261005004013'];
if (m.migrations.map(x=>x.version).join()!==reviewed.join()) throw Error('Migration sequence changed');
for (const {version,name,path,blob:oid} of m.migrations) {
  if (path!==root+'migrations/'+version+'_'+name+'.sql' || !/^[a-z0-9_]+$/.test(name)) throw Error('Invalid migration path');
  const s=bytes(path,oid).toString('utf8');
  const markers = s.match(/^(?:begin|commit);[ \t]*$/gim)||[];
  if (markers.length!==2 || !/^begin;/i.test(markers[0]) || !/^commit;\s*$/im.test(s.trimEnd().split('\n').at(-1))) throw Error('Unexpected outer SQL transaction: '+version);
  writeFileSync(join(dir,version+'.sql'),s.replace(/^begin;[ \t]*$/im,'').replace(/^commit;[ \t]*$/im,'')+
    "\nINSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('"+version+"','"+name+"',ARRAY['"+path+"@"+oid+"']);\n",{flag:'wx'});
}
const source=read('./rollback-v30.json');
const slug='game-data-purger';
const entry=root+'functions/'+slug+'/index.ts';
const config=root+'functions/'+slug+'/deno.json';
const forward=m.forward.map(([path,digest])=>[path,bytes(path,digest)]);
const rollback=source.map(x=>[root+x.name,Buffer.from(x.content)]);
if(rollback.length!==2 || !rollback.every(([path])=>[entry,root+'functions/'+slug+'/runtimeBinding.ts'].includes(path)) ||
   !rollback.find(([p,b])=>p===entry && b.toString().includes('EXPECTED_FK_GRAPH_EDGES = 456'))) throw Error('Unexpected rollback source');
for (const [lane,list] of [['forward',forward],['rollback',rollback]]) {
  const out=join(dir,lane); mkdirSync(out,{mode:0o700});
  for (const [p,b] of list) {
    if(!p.startsWith(root+'functions/') || !/^[a-zA-Z0-9_./-]+$/.test(p) || p.split('/').some(x=>x==='.'||x==='..'||x==='')) throw Error('Invalid worker input');
    mkdirSync(dirname(join(out,p)),{recursive:true,mode:0o700}); writeFileSync(join(out,p),b,{flag:'wx'});
  }
  writeFileSync(join(out,'files'),list.map(([p])=>p).join('\n')+'\n',{flag:'wx'});
  writeFileSync(join(out,'metadata'),JSON.stringify({name:slug,entrypoint_path:entry,verify_jwt:false,...(lane==='forward'?{import_map_path:config}:{})}),{flag:'wx'});
}
