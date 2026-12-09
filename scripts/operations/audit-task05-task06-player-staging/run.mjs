import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { approvedSuccessRun, assertArchiveEvidence, buildArchiveEvidence, retainedArchive, validateSuccessArchive, verifyWorkerReceipt } from './archive.mjs';
import { readBoundedBody, verifyServedBody } from './body.mjs';
import { assertPlayerStagingSource, playerStageTarget, qualifyPlayerStaging } from './fixture.mjs';
import { requireCleanStagingAnonJwt } from './task05-stage-player-capabilities.mjs';

export const operationsRef = 'refs/heads/chore/staging-suffix-permission-preflight-20261126';
const repository = 'kohnerbouchard-star/Student-Profile';
const repositoryId = 1264495890;
const ownerId = 287640607;
const stageEnvironmentId = 18428073637;
const workflow = 'Audit Tasks 05 and 06 Protected Player Staging';
const scope = 'clean-staging-player-metadata-dispatch-runtime-only';
const prefix = 'scripts/operations/audit-task05-task06-player-staging';
const opsBase = 'd46a051deff57597dd340ab41b0a2364a400b231';
const reviewedMain = 'fd0a42905161c0a050ae6828a2afcbab0cd44309';
const reviewedMainTree = '948bedc2e0535188d699cc3fd6c231d8320b11f0';
const visibleRoots = ['classroom-api','player-api'];
const shaPattern = /^[0-9a-f]{40}$/u;
const hashPattern = /^[0-9a-f]{64}$/u;
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const approvedPaths = ['.github/workflows/audit-task05-task06-protected-player-staging.yml',
  ...['approval.json','body.mjs','fixture.mjs','qualification.test.mjs','run.mjs','task05-stage-player-capabilities.mjs']
    .map(name=>`${prefix}/${name}`)].sort();
const metadataPaths = [
  'backend/src/domains/players/api/playerCapabilityManifestHttpHandler.test.ts',
  'backend/src/domains/players/api/playerCapabilityManifestHttpHandler.ts',
  'backend/src/domains/players/contracts/playerBusinessCapabilityEndpoints.ts',
  'backend/src/domains/players/contracts/playerCapabilityManifestContracts.test.ts',
  'backend/src/domains/players/contracts/playerCapabilityManifestContracts.ts',
  'backend/src/domains/players/contracts/playerSocialCapabilityEndpoints.ts',
  'backend/src/security/playerRateLimitOperationRegistry.ts',
  'backend/supabase/functions/player-api/dispatchPlayerWorldRoutes.ts',
  'player-terminal/src/integrations/student-profile-capability-manifest.js',
  'player-terminal/tests/current-capability-manifest.mjs',
];
const dispatchPaths = [
  'backend/package.json',
  'backend/src/security/edgeCompositionSource.test.support.ts',
  'backend/supabase/functions/_shared/dispatchPlayerEconomyRoutes.ts',
  'backend/supabase/functions/_shared/playerEconomyDispatchParity.test.ts',
  'backend/supabase/functions/classroom-api/dispatchPlayerEconomyRoutes.ts',
  'backend/supabase/functions/player-api/dispatchPlayerEconomyRoutes.ts',
];
const checkoutRoot = fileURLToPath(new URL('../../../',import.meta.url));
const candidateCheckout = resolve(checkoutRoot,'../reviewed-player-source');
const hash = value => createHash('sha256').update(value).digest('hex');
const protectedEnvironmentInputs = ['STAGING_MANAGEMENT_TOKEN','SUPABASE_ACCESS_TOKEN','STAGING_PUBLISHABLE_KEY','STAGING_CLASSROOM_GATEWAY_ANON_JWT'];
const receiptName = 'audit-task05-task06-player-staging-receipt.json';
let phase = 'source-admission';
const verified = [];

function requireThat(condition,error) {
  if (!condition) throw new Error(`TASK05_TASK06_${error}`);
}

function git(checkout,...args) {
  return execFileSync('git',args,{cwd:checkout,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:15_000}).trim();
}

function same(left,right) {
  return JSON.stringify(left)===JSON.stringify(right);
}

export function validateApproval(value) {
  requireThat(value?.schemaVersion===4 && value.scope===scope && value.projectRef===playerStageTarget
    && value.operationsBase===opsBase && value.main===reviewedMain && value.currentMain===reviewedMain
    && value.sourceBaseTree===reviewedMainTree, 'APPROVAL_SCOPE_INVALID');
  requireThat(typeof value.candidate==='string' && shaPattern.test(value.candidate)
    && typeof value.candidateRef==='string' && /^refs\/heads\/[a-zA-Z0-9][a-zA-Z0-9/._-]{4,120}$/u.test(value.candidateRef)
    && !value.candidateRef.includes('..') && !value.candidateRef.includes('//')
    && !['refs/heads/main',operationsRef].includes(value.candidateRef)
    && typeof value.candidateTree==='string' && shaPattern.test(value.candidateTree), 'APPROVAL_CANDIDATE_INVALID');
  requireThat(Array.isArray(value.reviewedPullRequests) && same(value.reviewedPullRequests.map(row=>row.number),[1106,1111])
    && value.reviewedPullRequests.every(row=>typeof row.sha==='string' && shaPattern.test(row.sha)), 'APPROVAL_PR_HEADS_INVALID');
  requireThat(same(value.retainedArchive,retainedArchive), 'APPROVAL_ARCHIVE_INVALID');
  validateSuccessArchive(value.retainedSuccessfulArchive);
  requireThat(Array.isArray(value.previousRoots) && same(value.previousRoots.map(row=>row.slug),visibleRoots)
    && value.previousRoots.every(row=>typeof row.id==='string' && uuidPattern.test(row.id) && Number.isSafeInteger(row.version)
      && row.version>0 && typeof row.ezbrSha256==='string' && hashPattern.test(row.ezbrSha256)
      && Number.isSafeInteger(row.artifactVersion) && row.artifactVersion>0 && row.artifactVersion<=row.version
      && row.verifyJwt===(row.slug==='classroom-api') && row.action===(row.slug==='classroom-api'?'attest':'deploy')
      && Number.isSafeInteger(row.graph?.verifiedFiles) && row.graph.verifiedFiles>=250 && row.graph.verifiedFiles<=1000
      && typeof row.graph.sourceGraphSha256==='string' && hashPattern.test(row.graph.sourceGraphSha256)), 'APPROVAL_ROOTS_INVALID');
  return value;
}

export function assertCandidateSource({checkout,approval}) {
  const {candidate, main, currentMain, reviewedPullRequests} = approval;
  assertPlayerStagingSource({checkout,candidate});
  requireThat(git(checkout,'rev-parse',`${candidate}^{tree}`)===approval.candidateTree, 'CANDIDATE_TREE_MISMATCH');
  for(const sha of [main,...reviewedPullRequests.map(row=>row.sha)]) git(checkout,'merge-base','--is-ancestor',sha,candidate);
  assertCurrentMainEquivalence({checkout,main,currentMain});
  requireThat(same(git(checkout,'diff','--name-only',main,candidate,'--','backend','player-terminal').split('\n').sort(),
    [...metadataPaths,...dispatchPaths].sort()), 'CANDIDATE_RUNTIME_SCOPE_CHANGED');
  for(const [paths,{sha}] of [[metadataPaths,reviewedPullRequests[0]],[dispatchPaths,reviewedPullRequests[1]]]) {
    for(const path of paths) requireThat(git(checkout,'rev-parse',`${candidate}:${path}`)===git(checkout,'rev-parse',`${sha}:${path}`),
      'CANDIDATE_REVIEWED_BYTES_CHANGED');
  }
  const config = readFileSync(join(checkout,'backend/supabase/config.toml'),'utf8');
  for(const slug of visibleRoots) {
    const flag = slug==='classroom-api';
    requireThat(new RegExp(`^\\[functions\\.${slug}\\]\\r?\\nverify_jwt = ${flag}$`,'mu').test(config), 'CANDIDATE_JWT_CONFIGURATION_CHANGED');
  }
  const deployOptOuts = JSON.parse(readFileSync(join(checkout,'vercel.json'),'utf8')).git?.deploymentEnabled;
  requireThat(deployOptOuts?.[approval.candidateRef.slice('refs/heads/'.length)]===false, 'CANDIDATE_PREVIEW_NOT_OPTED_OUT');
}

export function assertCurrentMainEquivalence({checkout,main,currentMain}) {
  requireThat(main===reviewedMain && currentMain===reviewedMain, 'UPSTREAM_PINS_MISMATCH');
  requireThat(git(checkout,'rev-parse',`${main}^{tree}`)===reviewedMainTree, 'UPSTREAM_RUNTIME_SCOPE_CHANGED');
}

function admit(approval) {
  const env = process.env;
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH,'utf8'));
  const head = git(checkoutRoot,'rev-parse','HEAD');
  requireThat(env.GITHUB_ACTIONS==='true' && env.GITHUB_WORKFLOW===workflow && env.GITHUB_EVENT_NAME==='push'
    && env.GITHUB_REPOSITORY===repository && env.GITHUB_REPOSITORY_ID===String(repositoryId)
    && env.GITHUB_ACTOR_ID===String(ownerId) && env.GITHUB_REF===operationsRef && env.GITHUB_SHA===head
    && env.GITHUB_RUN_ATTEMPT==='1' && /^[1-9][0-9]{0,18}$/u.test(env.GITHUB_RUN_ID ?? ''), 'OPERATIONS_CONTEXT_INVALID');
  requireThat(event.repository?.id===repositoryId && event.repository?.owner?.id===ownerId
    && event.sender?.id===ownerId && event.sender?.type==='User' && event.ref===operationsRef
    && event.created===false && event.deleted===false && event.forced===false
    && event.after===head && event.before===opsBase && event.before===git(checkoutRoot,'show','-s','--format=%P',head),
  'OPERATIONS_EVENT_INVALID');
  requireThat(same(git(checkoutRoot,'diff','--name-only',opsBase,head).split('\n').sort(),approvedPaths)
    && !git(checkoutRoot,'status','--porcelain','--untracked-files=all'), 'OPERATIONS_FILES_INVALID');
  assertCandidateSource({checkout:candidateCheckout,approval});
  return head;
}

async function verifiedReview(approval, approvalBytes, head) {
  const env = process.env;
  requireThat(env.GH_TOKEN && protectedEnvironmentInputs.every(name=>!env[name]), 'REVIEW_CREDENTIAL_SCOPE_INVALID');
  const runId = env.GITHUB_RUN_ID;
  const headers = {Authorization:`Bearer ${env.GH_TOKEN}`,Accept:'application/vnd.github+json'};
  const read = async path => {
    const result = await fetch(`https://api.github.com/repos/${repository}/${path}`,{headers,redirect:'error',signal:AbortSignal.timeout(12_000)});
    requireThat(result.status===200,'REVIEW_LOOKUP_FAILED');
    return JSON.parse((await readBoundedBody(result,1024*1024)).toString('utf8'));
  };
  const review = (await read(`actions/runs/${runId}/approvals`)).filter(row=>row.environments?.some(({id,name})=>id===stageEnvironmentId&&name==='staging'));
  const expectedComment = `audit-task05-task06-player-staging-v1 ${runId} ${head} ${hash(approvalBytes)}`;
  requireThat(review.length===1 && review[0].state==='approved' && review[0].user?.id===ownerId
    && review[0].user?.type==='User' && review[0].comment===expectedComment, 'NATIVE_REVIEW_MISMATCH');
  const main = await read('git/ref/heads/main');
  requireThat(main.ref==='refs/heads/main' && main.object?.sha===approval.currentMain, 'REMOTE_MAIN_CHANGED');
  const candidateRef = approval.candidateRef.slice('refs/'.length).split('/').map(encodeURIComponent).join('/');
  const carrier = await read(`git/ref/${candidateRef}`);
  requireThat(carrier.ref===approval.candidateRef && carrier.object?.sha===approval.candidate, 'REMOTE_CANDIDATE_CHANGED');
  for(const {number,sha} of approval.reviewedPullRequests) {
    const pr = await read(`pulls/${number}`);
    requireThat(pr.number===number && pr.state==='open' && pr.base?.ref==='main' && pr.base?.repo?.id===repositoryId
      && pr.head?.repo?.id===repositoryId && pr.head?.sha===sha, 'REMOTE_REVIEWED_PR_CHANGED');
  }
  await verifyWorkerRun(read,approval.retainedSuccessfulArchive);
  appendFileSync(env.GITHUB_OUTPUT,`reviewed_head=${head}\n`);
}

export async function verifyWorkerRun(read, archive) {
  const run=await read(`actions/runs/${approvedSuccessRun.runId}`);
  requireThat(String(run.id)===approvedSuccessRun.runId && run.repository?.id===repositoryId && run.head_repository?.id===repositoryId
    && run.head_sha===approvedSuccessRun.operationsHead && run.head_branch===operationsRef.slice('refs/heads/'.length)
    && run.run_attempt===1 && run.event==='push' && run.status==='completed'
    && run.path?.split('@')[0]==='.github/workflows/task04-protected-clean-staging.yml', 'WORKER_RUN_ATTESTATION_MISMATCH');
  if(archive===null) {
    requireThat(['cancelled','failure'].includes(run.conclusion), 'WORKER_SUCCESS_ARCHIVE_REQUIRED');
    return;
  }
  requireThat(run.conclusion==='success' && Date.parse(run.run_started_at)<=Date.parse(archive.createdAt)
    && Date.parse(run.updated_at)>=Date.parse(archive.archivedAt), 'WORKER_RUN_ATTESTATION_MISMATCH');
  const artifact=await read(`actions/runs/${archive.runId}/artifacts`);
  const receipts=artifact.artifacts?.filter(row=>row.name===`task04-clean-staging-${archive.runId}`) ?? [];
  requireThat(receipts.length===1 && receipts[0].id===archive.artifactId && receipts[0].expired===false
    && receipts[0].digest===`sha256:${archive.artifactSha256}`, 'WORKER_ARTIFACT_ATTESTATION_MISMATCH');
}

export function createManagement(token,fetchImpl=fetch) {
  const hostname=`https://api.supabase.com/v1/projects/${playerStageTarget}`;
  const metadata = new Set(visibleRoots.map(slug=>`functions/${slug}`));
  const sources = new Set(visibleRoots.map(slug=>`functions/${slug}/body`));
  const publicKeys = new Set(['api-keys?reveal=false','api-keys/anon?reveal=true']);
  requireThat(typeof token==='string' && /^[!-~]{21,512}$/u.test(token), 'MANAGEMENT_CREDENTIAL_INVALID');
  return async (path,body) => {
    if(path==='database/query') {
      requireThat(typeof body?.query==='string' && typeof body.read_only==='boolean' && body.query.length<=40_000
        && (body.read_only ? /^(?:with expected\(run_id,|select jsonb_build_object\()/u.test(body.query)
          : /^do \$player_audit_(?:seed|cleanup)\$/u.test(body.query)), 'SQL_PACKET_SCOPE_INVALID');
    } else requireThat((metadata.has(path)||sources.has(path)||publicKeys.has(path)) && body===undefined, 'MANAGEMENT_PATH_SCOPE_INVALID');
    const result=await fetchImpl(`${hostname}/${path}`,{
      method: body ? 'POST':'GET', redirect:'error', signal:AbortSignal.timeout(90_000),
      headers:{Authorization:`Bearer ${token}`,Accept:sources.has(path)?'multipart/form-data':'application/json',
        ...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,
    });
    if(!result.ok) {
      let code;
      if(path==='database/query') {
        const message=(await readBoundedBody(result,48*1024).catch(()=>null))?.toString('utf8') ?? '';
        code=message.match(/\bTASK05_TASK06_[A-Z0-9_]{4,80}\b/u)?.[0];
      }
      throw new Error(code ?? `TASK05_TASK06_MANAGEMENT_HTTP_${result.status}`);
    }
    if(sources.has(path)) return result;
    return JSON.parse((await readBoundedBody(result,1024*1024)).toString('utf8'));
  };
}

export async function getRootKeys(management) {
  const listed=await management('api-keys?reveal=false');
  requireThat(Array.isArray(listed),'PUBLIC_KEY_INVENTORY_UNAVAILABLE');
  const publicKeys=listed.filter(row=>row.type==='publishable'&&row.name==='default'&&row.disabled!==true);
  const legacyKeys=listed.filter(row=>row.id==='anon'&&row.type==='legacy'&&row.name==='anon'&&row.disabled!==true);
  requireThat(publicKeys.length===1 && legacyKeys.length===1
    && typeof publicKeys[0].api_key==='string' && /^sb_publishable_[A-Za-z0-9_-]{20,100}$/u.test(publicKeys[0].api_key), 'PUBLIC_KEY_SCOPE_INVALID');
  let legacy=legacyKeys[0];
  // Fail closed on an unmasked but mismatched JWT. Reveal only the one public
  // legacy anon record when the list represents that key with a mask.
  if(typeof legacy.api_key!=='string' || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u.test(legacy.api_key)) legacy=await management('api-keys/anon?reveal=true');
  requireThat(legacy.id==='anon'&&legacy.type==='legacy'&&legacy.name==='anon'&&legacy.disabled!==true,'LEGACY_KEY_SCOPE_INVALID');
  requireCleanStagingAnonJwt(legacy.api_key);
  return {publishableKey:publicKeys[0].api_key,classroomGatewayAnonJwt:legacy.api_key};
}

function checkedRoot(record,expected) {
  requireThat(record?.status==='ACTIVE'&&record.slug===expected.slug&&record.id===expected.id
    && record.verify_jwt===expected.verifyJwt&&Number.isSafeInteger(record.version)
    && typeof record.ezbr_sha256==='string'&&hashPattern.test(record.ezbr_sha256)
    && record.import_map===true && typeof record.entrypoint_path==='string' && typeof record.import_map_path==='string',
  'ROOT_IDENTITY_MISMATCH');
  const rootDir=`/tmp/user_fn_${playerStageTarget}_${expected.id}_`;
  const sourceDir=`/source/backend/supabase/functions/${expected.slug}`;
  const entrypoint=record.entrypoint_path.replace(/^file:\/\//u,'');
  const artifactVersion=Number(new RegExp(`^${rootDir}([1-9][0-9]*)${sourceDir}/index[.]ts$`,'u').exec(entrypoint)?.[1]);
  requireThat(Number.isSafeInteger(artifactVersion)&&artifactVersion<=record.version
    && record.import_map_path.replace(/^file:\/\//u,'')===`${rootDir}${artifactVersion}${sourceDir}/deno.json`,
  'ROOT_ARTIFACT_PATH_MISMATCH');
  return {slug:record.slug,id:record.id,version:record.version,verifyJwt:record.verify_jwt,
    artifactVersion,ezbrSha256:record.ezbr_sha256};
}

function matchesRoot(observed,expected) {
  return observed.version===expected.version && observed.artifactVersion===expected.artifactVersion
    && observed.ezbrSha256===expected.ezbrSha256;
}

export async function attestAndDeployRoots({roots,management,checkout,deploy,onPhase,onVerified}) {
  const [classroom,player]=roots;
  const readRoot=async expected=>checkedRoot(await management(`functions/${expected.slug}`),expected);
  const readBaseline=async expected=>{
    const observed=await readRoot(expected);
    requireThat(matchesRoot(observed,expected),'PREVIOUS_ROOT_CHANGED');
    return observed;
  };
  const readBody=async ({slug,graph})=>verifyServedBody(await management(`functions/${slug}/body`),{slug,checkout,graph});
  onPhase('root-admission');
  await readBaseline(classroom);
  await readBaseline(player);
  onPhase('attest-classroom-api');
  const classroomSource=await readBody(classroom);
  const classroomRoot=await readBaseline(classroom);
  await readBaseline(player);
  onVerified({...classroomRoot,...classroomSource});
  onPhase('deploy-player-api');
  await deploy(player.slug,player.verifyJwt);
  onPhase('attest-player-api');
  const next=await readRoot(player);
  requireThat(next.version===player.version+1&&next.artifactVersion===next.version&&next.ezbrSha256!==player.ezbrSha256,
    'NEW_ROOT_VERSION_MISMATCH');
  const playerSource=await readBody(player);
  requireThat(matchesRoot(await readRoot(classroom),classroom)&&matchesRoot(await readRoot(player),next),'SERVED_ROOT_CHANGED');
  onVerified({...next,...playerSource});
}

async function gatewayPreflight({publishableKey,classroomGatewayAnonJwt}) {
  for(const slug of visibleRoots) {
    const classroom=slug==='classroom-api';
    const path=classroom?'/players/me/capabilities':'/players/me/world/countries';
    const response=await fetch(`https://${playerStageTarget}.supabase.co/functions/v1/${slug}${path}`,{
      method:'GET',redirect:'error',signal:AbortSignal.timeout(12_000),
      headers:{apikey:publishableKey,...(classroom?{authorization:`Bearer ${classroomGatewayAnonJwt}`}:{})},
    });
    const payload=JSON.parse((await readBoundedBody(response,32*1024)).toString('utf8'));
    requireThat(response.status===401&&payload?.error?.code==='missing_player_session','GATEWAY_PREFLIGHT_MISMATCH');
  }
}

function writeReceipt(data) {
  writeFileSync(join(process.env.RUNNER_TEMP,receiptName),JSON.stringify(data,null,2)+'\n',{mode:0o600});
}

async function qualify(approval,head) {
  const env=process.env;
  requireThat(env.AUDIT_REVIEWED_HEAD===head&&!env.GH_TOKEN,'QUALIFICATION_REVIEW_REQUIRED');
  const management=createManagement(env.STAGING_MANAGEMENT_TOKEN);
  const executeSql=(query,read_only)=>management('database/query',{query,read_only});
  const archiveEvidenceSql=buildArchiveEvidence(approval.retainedSuccessfulArchive);
  phase='archive-admission';
  const archivedTask04GameIds=assertArchiveEvidence(await executeSql(archiveEvidenceSql,true),approval.retainedSuccessfulArchive);
  phase='gateway-admission';
  const keys=await getRootKeys(management);
  await gatewayPreflight(keys);
  const cliEnvironment={PATH:env.PATH,HOME:env.HOME,SUPABASE_ACCESS_TOKEN:env.STAGING_MANAGEMENT_TOKEN,SUPABASE_TELEMETRY_DISABLED:'1'};
  const supabase=args=>execFileSync('supabase',args,{cwd:candidateCheckout,env:cliEnvironment,encoding:'utf8',
    stdio:['ignore','pipe','pipe'],timeout:150_000,maxBuffer:1024*1024}).trim();
  requireThat(supabase(['--version'])==='2.109.1','SUPABASE_CLI_VERSION_MISMATCH');
  await attestAndDeployRoots({roots:approval.previousRoots,management,checkout:candidateCheckout,
    deploy:(slug,verifyJwt)=>supabase(['functions','deploy',slug,'--project-ref',playerStageTarget,'--workdir','backend',
      ...(verifyJwt?[]:['--no-verify-jwt']),'--use-api']),
    onPhase:next=>{phase=next;},onVerified:root=>verified.push(root)});
  async function readDeployments() {
    const records=[];
    for(const prior of verified) {
      const now=checkedRoot(await management(`functions/${prior.slug}`),prior);
      requireThat(matchesRoot(now,prior),'SERVED_ROOT_CHANGED');
      records.push({functionSlug:now.slug,projectRef:playerStageTarget,sourceCommit:approval.candidate,
        version:now.version,servedBundleSha256:now.ezbrSha256,verifyJwt:now.verifyJwt});
    }
    return records;
  }
  phase='scoped-player-requests';
  const proof=await qualifyPlayerStaging({runId:`${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}`,candidate:approval.candidate,
    archivedTask04GameIds,...keys,executeSql,readDeployments});
  phase='archive-postflight';
  requireThat(same(assertArchiveEvidence(await executeSql(archiveEvidenceSql,true),approval.retainedSuccessfulArchive),archivedTask04GameIds),'RETAINED_ARCHIVE_CHANGED');
  const receipt={...proof,operationsHead:head,reviewedPullRequests:approval.reviewedPullRequests,
    runId:env.GITHUB_RUN_ID,currentMain:approval.currentMain,privateArchivePreserved:true,
    archiveEvidenceRuns:[retainedArchive.runId,...(approval.retainedSuccessfulArchive?[approval.retainedSuccessfulArchive.runId]:[])],
    verifiedSource:verified};
  writeReceipt(receipt);
  console.log(JSON.stringify(receipt));
}

async function main() {
  const [command]=process.argv.slice(2);
  requireThat(process.argv.length===3&&['review','qualify'].includes(command),'COMMAND_INVALID');
  const bytes=readFileSync(new URL('./approval.json',import.meta.url));
  const approval=validateApproval(JSON.parse(bytes));
  verifyWorkerReceipt(readFileSync(new URL('./worker-receipt.json',import.meta.url)),approval.retainedSuccessfulArchive);
  const head=admit(approval);
  if(command==='review') {
    phase='native-review';
    return verifiedReview(approval,bytes,head);
  }
  return qualify(approval,head);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) main().catch(error=>{
  const code=/^TASK05_(?:TASK06|CAPABILITIES)_[A-Z0-9_]{4,120}$/u.test(error?.message??'')?error.message:'TASK05_TASK06_PROTECTED_OPERATION_FAILED';
  // Only status and already verified public deployment metadata are printed.
  const failure={status:'FAIL',phase,code,verifiedSource:verified};
  if(process.argv[2]==='qualify'&&process.env.RUNNER_TEMP) writeReceipt(failure);
  console.error(JSON.stringify(failure));
  process.exitCode=1;
});
