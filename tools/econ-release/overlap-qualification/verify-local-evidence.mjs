import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const file=(path)=>readFileSync(new URL(path,import.meta.url));
const hash=(bytes)=>createHash('sha256').update(bytes).digest('hex');
const evidence=file('evidence/local-integrated.json'),batch=file('evidence/held-batch.json');
assert.equal(hash(evidence),'6b0b3edd1e1c84c1dc25149f17a337d11ae30f1f4557b6014367c8ffbd08fb06');
assert.equal(hash(batch),'d2ef9d2b9720518ad0ad267a364ffdc196ad3f0659807e3a0ae9d61f7373decc');
const r=JSON.parse(evidence),m=JSON.parse(batch);
assert.equal(r.candidate,'f04d410fe6566e66920316ae0600f808fe4569f2');
assert.equal(r.tests.length,12);
assert.equal(m.length,15);
assert.equal(new Set(m.map(v=>v.version)).size,15);
for(const item of m){
  assert.match(item.filename,/^[0-9]{14}_[a-z0-9_]+\.sql$/);
  assert.equal(hash(file('../../../backend/supabase/migrations/'+item.filename)),item.rawSha256);
}
const cases=Object.fromEntries(r.tests.map(t=>[t.name,t]));
const cutoff=cases.intact_full_batch_and_cleanup_cutoff;
assert.deepEqual([cutoff.before,cutoff.rollback,cutoff.committed],[468,468,483]);
assert(cutoff.lateProgressRefused&&cutoff.lateFailureRefused&&cutoff.syntheticCleanupRecordUnchanged);
assert.equal(cutoff.simulatedExternalResponse,true);
assert.equal(cases.unchanged_v20_untracked_boundary.recoveryStatus,403);
assert(cases.mounted_BFF_fresh_password_TOTP_recovery.ownedActiveGamesOnly);
assert(cases.mounted_BFF_fresh_password_TOTP_recovery.preResetRefreshRejected);
assert.equal(cases.concurrent_role_change.issuanceStatus,403);
console.log('Retained local evidence and 15 unchanged source files verified; not a hosted release result.');
