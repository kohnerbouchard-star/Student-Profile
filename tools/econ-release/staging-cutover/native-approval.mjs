import assert from 'node:assert/strict';
const repo='kohnerbouchard-star/Student-Profile';
const repoId=1264495890;
const branch='release/candidate';
const owner=287640607;
const environmentId=18428073637;
const stage='eecvbssdvarfcykcfrny';
const batch='2cc38d29b36772f41416c9be02dea1b010846b89ad1305d47ffdb0696c6fb602';
const workflow='.github/workflows/econovaria-staging-cutover.yml';
const sha=/^[0-9a-f]{40}$/;
const digest=/^[0-9a-f]{64}$/;
const nativeReceipts=new WeakSet();
function validateIntent(intent,now) {
  assert.equal(intent.project,stage);
  assert.equal(intent.batch,batch);
  assert.match(intent.head,sha);
  for(const hash of [intent.workflowDigest,intent.requestDigest]) assert.match(hash,digest);
  assert(Number.isSafeInteger(intent.runId) && intent.runId>0);
  assert(Number.isSafeInteger(intent.jobId) && intent.jobId>0);
  const start=Date.parse(intent.startsAt), end=Date.parse(intent.endsAt);
  assert.equal(new Date(start).toISOString(),intent.startsAt);
  assert.equal(new Date(end).toISOString(),intent.endsAt);
  assert(start<=now && now<end && end-start<=30*60_000);
}
export function stagingCutoverApprovalComment(intent,now=Date.now()) {
  validateIntent(intent,now);
  return ['econovaria-staging-cutover-v1',stage,batch,intent.head,intent.runId,intent.jobId,
    intent.workflowDigest,intent.requestDigest,intent.startsAt,intent.endsAt].join(' ');
}
export function verifyNativeStagingReview(intent,facts,now=Date.now()) {
  const comment=stagingCutoverApprovalComment(intent,now);
  const {run,job,tip,environment,reviews}=facts;
  assert.equal(run.id,intent.runId);
  assert.equal(run.repository?.id,repoId);
  assert.equal(run.repository?.full_name,repo);
  assert.equal(run.head_repository?.id,repoId);
  assert.equal(run.head_sha,intent.head);
  assert.equal(run.head_branch,branch);
  assert.equal(run.path,workflow);
  assert.equal(run.event,'push');
  assert.equal(run.run_attempt,1);
  assert.equal(run.status,'in_progress');
  assert.equal(job.id,intent.jobId);
  assert.equal(job.run_id,intent.runId);
  assert.equal(job.head_sha,intent.head);
  assert.equal(job.name,'staging-cutover');
  assert.equal(job.status,'in_progress');
  assert.equal(tip.name,branch);
  assert.equal(tip.protected,true);
  assert.equal(tip.commit?.sha,intent.head);
  assert.equal(environment.id,environmentId);
  assert.equal(environment.name,'staging');
  assert(environment.protection_rules?.some(r=>r.type==='required_reviewers' &&
    r.reviewers?.some(x=>x.type==='User' && x.reviewer?.id===owner)));
  assert(Array.isArray(reviews));
  const staged=reviews.filter(r=>r.environments?.some(e=>e.name==='staging' && e.id===environmentId));
  assert.equal(staged.length,1);
  const [review]=staged;
  assert.equal(review.environments.length,1);
  assert.equal(review.state,'approved');
  assert.equal(review.user?.id,owner);
  assert.equal(review.user?.type,'User');
  assert.equal(review.comment,comment);
  const receipt=Object.freeze({project:stage,head:intent.head,runId:intent.runId,jobId:intent.jobId,
    requestDigest:intent.requestDigest,endsAt:intent.endsAt,nativeApprovalVerified:true,applyAuthorized:false});
  nativeReceipts.add(receipt);
  return receipt;
}
// Only use receipts from this verifier in-process, not deserialized flags.
export function requireCurrentNativeStagingReceipt(receipt,now=Date.now()) {
  assert(nativeReceipts.has(receipt),'STAGING_NATIVE_RECEIPT_REQUIRED');
  assert(now < Date.parse(receipt.endsAt),'STAGING_NATIVE_RECEIPT_EXPIRED');
  return receipt;
}
// Trusted caller supplies the token at runtime; the result is only a native
// review receipt, not database write authority or writer settlement evidence.
export async function observeNativeStagingReview(intent,token,http=fetch,now=Date.now()) {
  validateIntent(intent,now);
  assert(typeof token==='string' && token.length>0 && token.length<=4096 && /^[!-~]+$/.test(token));
  const read=async path=>{
    const r=await http('https://api.github.com/repos/'+repo+'/'+path,{
      method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'},
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),
    });
    assert.equal(r.status,200);
    assert.equal(r.headers.get('link'),null);
    return r.json();
  };
  const [run,job,tip,environment,reviews]=await Promise.all([
    read('actions/runs/'+intent.runId),read('actions/jobs/'+intent.jobId),
    read('branches/'+encodeURIComponent(branch)),read('environments/staging'),
    read('actions/runs/'+intent.runId+'/approvals'),
  ]);
  return verifyNativeStagingReview(intent,{run,job,tip,environment,reviews},Math.max(now,Date.now()));
}
