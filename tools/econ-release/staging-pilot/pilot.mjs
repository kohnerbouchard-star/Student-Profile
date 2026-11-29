import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
export const project='eecvbssdvarfcykcfrny';
const expectedLedger='abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312';
const requestPath='.github/release-requests/staging-rollback-pilot-v3.json';
// Same Supabase root already pinned by the repository's staging reconciliation workflow.
export const caPath=fileURLToPath(new URL('../../../scripts/operations/live-migration-reconciliation/supabase-prod-ca-2021.crt',import.meta.url));
const expectedCa='700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7';
export function caStatus(read=readFileSync) {
  try {
    return createHash('sha256').update(read(caPath)).digest('hex')===expectedCa
      ? null : 'STAGING_PILOT_CA_MISMATCH';
  } catch { return 'STAGING_PILOT_CA_UNAVAILABLE'; }
}
export function bind(raw){
  const u=new URL(raw);
  assert(['postgres:','postgresql:'].includes(u.protocol) && u.pathname==='/postgres'
    && (!u.port || u.port==='5432') && !u.hash);
  const direct=u.hostname==='db.'+project+'.supabase.co';
  const pooler=/^aws-[01]-ap-northeast-2\.pooler\.supabase\.com$/.test(u.hostname);
  assert(direct || pooler);
  const user=decodeURIComponent(u.username), password=decodeURIComponent(u.password);
  assert(user===(direct?'postgres':'postgres.'+project) && password && !/[\r\n\0]/.test(password));
  const options=[...u.searchParams];
  assert(options.length===0 || options.length===1 && options[0][0]==='sslmode' &&
    ['require','verify-full'].includes(options[0][1]));
  return {PGHOST:u.hostname,PGPORT:'5432',PGDATABASE:'postgres',PGUSER:user,PGPASSWORD:password,
    PGSSLMODE:'verify-full',PGSSLROOTCERT:caPath,PGCONNECT_TIMEOUT:'8',
    PGAPPNAME:'econovaria-staging-rollback-pilot'};
}
export function verifyRequest(env, event, git, request) {
  assert(env.GITHUB_REPOSITORY==='kohnerbouchard-star/Student-Profile' &&
    env.GITHUB_REF==='refs/heads/release/candidate' && env.GITHUB_REF_PROTECTED==='true' &&
    env.GITHUB_EVENT_NAME==='push' && env.GITHUB_RUN_ATTEMPT==='1');
  const sha=/^[0-9a-f]{40}$/;
  assert(sha.test(event.before) && sha.test(event.after) && !event.forced && !event.deleted && !event.created);
  assert(event.after===env.GITHUB_SHA && git('rev-parse','HEAD')===event.after);
  assert(git('show','-s','--format=%P',event.after)===event.before);
  assert(git('diff','--name-status',event.before,event.after)==='A\t'+requestPath);
  assert.deepEqual(request,{schemaVersion:1,project,operation:'temporary-write-and-rollback-only',predecessor:expectedLedger});
}
const snapshot=`select count(*)=468 and count(*) filter(where version>'20260921044500')=0
  and encode(sha256(convert_to(jsonb_agg(to_jsonb(m) order by version collate "C")::text,'UTF8')),'hex')='${expectedLedger}'
  from supabase_migrations.schema_migrations m`;
const markers={
  connected:'PILOT_CONNECTED',
  baselineOk:'PILOT_BASELINE_OK',
  writeOk:'PILOT_TEMP_WRITE_OK',
};
export const probeSql=`
\\echo ${markers.connected}
begin read write;
set local statement_timeout='8s';
set local lock_timeout='1s';
do $guard$ begin
  if current_database()<>'postgres' or pg_is_in_recovery() or (${snapshot}) is distinct from true
  then raise exception 'STAGING_PILOT_BASELINE_MISMATCH'; end if;
end $guard$;
\\echo ${markers.baselineOk}
create temp table econovaria_staging_rollback_probe (marker text primary key) on commit drop;
insert into pg_temp.econovaria_staging_rollback_probe values ('temporary-test-only');
do $probe$ begin
  if (select count(*) from pg_temp.econovaria_staging_rollback_probe where marker='temporary-test-only') <> 1
  then raise exception 'STAGING_PILOT_WRITE_NOT_OBSERVED'; end if;
end $probe$;
\\echo ${markers.writeOk}
rollback;
select to_regclass('pg_temp.econovaria_staging_rollback_probe') is null;
`;
export const verificationSql=`
begin read only;
set local statement_timeout='8s';
select (${snapshot}) and not exists(select 1 from pg_class where relname='econovaria_staging_rollback_probe');
commit;
`;
const expectedProbeOutput=[markers.connected,markers.baselineOk,markers.writeOk,'t'].join('\n');
export function connectionStatus(raw) {
  if(!raw?.trim()) return 'STAGING_PILOT_SECRET_MISSING';
  try { bind(raw); } catch { return 'STAGING_PILOT_DSN_REJECTED'; }
  return null;
}
export function psqlFailure(phase, error) {
  if(error?.code==='ENOENT') return 'STAGING_PILOT_PSQL_MISSING';
  if(phase==='verification') return 'STAGING_PILOT_POSTCHECK_UNCONFIRMED';
  const steps=String(error?.stdout??'').split(/\r?\n/);
  if(steps.includes(markers.writeOk)) return 'STAGING_PILOT_ROLLBACK_UNCONFIRMED';
  if(steps.includes(markers.baselineOk)) return 'STAGING_PILOT_TEMP_WRITE_NOT_PROVEN';
  const stderr=String(error?.stderr??'');
  if(steps.includes(markers.connected)) {
    return stderr.includes('STAGING_PILOT_BASELINE_MISMATCH')
      ? 'STAGING_PILOT_BASELINE_MISMATCH' : 'STAGING_PILOT_BASELINE_CHECK_FAILED';
  }
  if(/(?:password authentication failed|no password supplied|tenant or user not found|role .* does not exist)/i.test(stderr))
    return 'STAGING_PILOT_AUTH_REJECTED';
  if(/(?:certificate|SSL error|SSL is required|TLS|does not support SSL)/i.test(stderr))
    return 'STAGING_PILOT_TLS_FAILED';
  return 'STAGING_PILOT_CONNECTION_NOT_PROVEN';
}
export function runProbe(psql) {
  let observed;
  try { observed=psql(probeSql); } catch(error) { return psqlFailure('probe',error); }
  if(observed!==expectedProbeOutput) return 'STAGING_PILOT_ROLLBACK_UNCONFIRMED';
  try {
    if(psql(verificationSql)!=='t') return 'STAGING_PILOT_POSTCHECK_MISMATCH';
  } catch(error) { return psqlFailure('verification',error); }
  return null;
}
function main(mode) {
  if(!['admit','probe'].includes(mode)) return 'STAGING_PILOT_INVALID_MODE';
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8',timeout:5000,stdio:['ignore','pipe','pipe']}).trim();
  try {
    verifyRequest(process.env,JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')),git,
      JSON.parse(readFileSync(requestPath,'utf8')));
  } catch {
    return 'STAGING_PILOT_REQUEST_REJECTED';
  }
  if(mode==='admit'){console.log('STAGING_PILOT_REQUEST_VERIFIED');return null;}
  const raw=process.env.STAGING_DB_URL;
  const invalid=connectionStatus(raw);
  if(invalid) return invalid;
  const badCa=caStatus();
  if(badCa) return badCa;
  const env=bind(raw);
  const psql=input=>execFileSync('/usr/bin/psql',['-X','-w','-qAt','-v','ON_ERROR_STOP=1'],
    {input,env,encoding:'utf8',timeout:18000,stdio:['pipe','pipe','pipe']}).trim();
  const failure=runProbe(psql);
  if(failure) return failure;
  console.log('STAGING TEMP WRITE OBSERVED; ROLLED BACK; EXACT MIGRATION LEDGER UNCHANGED.');
  return null;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  let failure;
  try { failure=main(process.argv[2]); } catch { failure='STAGING_PILOT_INTERNAL_ERROR'; }
  if(failure){console.error(failure);process.exitCode=1;}
}
