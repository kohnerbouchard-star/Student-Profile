import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const manifest=JSON.parse(readFileSync(new URL('./held-batch.json',import.meta.url),'utf8'));
const migrationSource='f04d410fe6566e66920316ae0600f808fe4569f2';
const campaignSource='531cf3cc0851f6e871083454c73de5bb68ed98b1';
const campaign='scripts/operations/staging-campaign-hold-admission/';
const writer='scripts/operations/staging-suffix-apply/manual.mjs';
const transport='scripts/operations/staging-recovery-evidence/protected-transport.mjs';
const bs='2cc38d29b36772f41416c9be02dea1b010846b89ad1305d47ffdb0696c6fb602';
const proof = (algorithm,bytes) => createHash(algorithm).update(bytes).digest('hex');
const blob = bytes => proof('sha1',Buffer.concat([Buffer.from('blob '+bytes.length+'\0'),bytes]));
const staged = (repo,commit,path) => execFileSync('git',['-C',repo,'show',commit+':'+path],{
  stdio:['ignore','pipe','pipe'],timeout:10000,maxBuffer:4*1024*1024,
});
function ordered(text, ...markers) {
  let cursor=0;
  for(const marker of markers){
    const next=text.indexOf(marker,cursor);
    assert(next>=cursor,'GUARD_SEQUENCE_CHANGED');
    cursor=next+marker.length;
  }
}
export function verifyCutoverSources(read) {
  assert.equal(manifest.source,migrationSource);
  assert.equal(manifest.digest,bs);
  assert.equal(manifest.files.length,15);
  assert.equal(proof('sha256',manifest.files.map(m=>m.name+' '+m.rawSha256).join('\n')),bs);
  for(const row of manifest.files) {
    assert.match(row.name,/^\d{14}_[a-z0-9_]+\.sql$/);
    assert.equal(proof('sha256',read(migrationSource,'backend/supabase/migrations/'+row.name)),row.rawSha256);
  }
  const install=read(campaignSource,campaign+'install.sql');
  const inverse=read(campaignSource,campaign+'abort-before-suffix.sql');
  assert.equal(blob(install),'905a3ca4599893b41fe733151cd4a74590032168');
  assert.equal(blob(inverse),'7f46cdd2b27b101c01b383df208ed6ac2086070c');
  const packet=read(campaignSource,campaign+'packet.mjs').toString('utf8');
  const runner=read(migrationSource,writer).toString('utf8');
  const gate=read(migrationSource,transport).toString('utf8');
  ordered(packet,'const suffixAbsent','if (op.type === \'install\')','campaign_abort_setup_changed','campaign_abort_drain_unproven');
  ordered(runner,'function heldChecks','staging_campaign.attest_drain(','staging_writer_admission.require_drained(','staging_writer_hold.require_apply_hold(');
  ordered(runner,'export function renderGuardedBatch','ledgerGuard(baselineRows','heldChecks(operation)','ledgerGuard(committedRows','staging_writer_hold.seal_recovery(','staging_campaign.seal_v2(');
  ordered(runner,'const decision = verifyProtectedEvidence(request)','const operation = requireAuthorizedOperation','applyOnStaging(process.env.');
  assert.match(gate,/fenceVerified: false, applyAuthorized: false/);
  return {
    project:'eecvbssdvarfcykcfrny', migrationSource, campaignSource, batchDigest:bs,
    migrationCount:15, sourceIntegration:'PASS', liveWriterAuthority:'NOT_ISSUED',
    allowedToApply:false,
  };
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  try {
    const repo=process.argv[2]??'.';
    console.log(JSON.stringify(verifyCutoverSources((commit,path)=>staged(repo,commit,path))));
  } catch {
    console.error('STAGING_CUTOVER_SOURCE_INTEGRATION_REJECTED');
    process.exitCode=1;
  }
}
