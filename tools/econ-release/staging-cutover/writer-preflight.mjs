// Hosted staging diagnostics. No phase in this tool can pause, drain, or apply.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {bind,caStatus,project} from '../staging-pilot/pilot.mjs';
const baseline='abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312';
export const requestPath='.github/release-requests/staging-writer-preflight.json';
export const expectedRequest=Object.freeze({schemaVersion:1,project,operation:'writer-preflight-read-only',baseline});
export function admit(env,event,git,request) {
  assert.equal(env.GITHUB_REPOSITORY,'kohnerbouchard-star/Student-Profile');
  assert.equal(env.GITHUB_REPOSITORY_ID,'1264495890');
  assert.equal(env.GITHUB_REF,'refs/heads/release/candidate');
  assert.equal(env.GITHUB_REF_PROTECTED,'true');
  assert.equal(env.GITHUB_RUN_ATTEMPT,'1');
  assert.equal(env.GITHUB_EVENT_NAME,'push');
  for(const key of ['created','deleted','forced']) assert.equal(event[key],false);
  for(const sha of [event.before,event.after]) assert.match(sha,/^[a-f0-9]{40}$/);
  assert.equal(env.GITHUB_SHA,event.after);
  assert.equal(git('rev-parse','HEAD'),event.after);
  assert.equal(git('show','-s','--format=%P',event.after),event.before);
  assert.equal(git('diff','--name-status',event.before,event.after),'A\t'+requestPath);
  assert.deepEqual(request,expectedRequest);
}
export const sql=`begin read only;
set local search_path=pg_catalog,pg_temp;
set local statement_timeout='8s';
set local lock_timeout='2s';
select json_build_object(
  'primary',current_setting('transaction_read_only')='on' and current_database()='postgres'
    and current_user='postgres' and session_user=current_user and not pg_is_in_recovery(),
  'baseline',(select count(*)=468 and count(*) filter(where version>'20260921044500')=0 and
    encode(sha256(convert_to(jsonb_agg(to_jsonb(m) order by version collate "C")::text,'UTF8')),'hex')='${baseline}'
    from supabase_migrations.schema_migrations m),
  'cleanupArms',(select count(*) from private.game_data_purge_control where singleton and
    (arm_id is not null or armed_until>statement_timestamp())),
  'resetDbHolds',(select count(*) from staging_app_auth_guard.control where singleton and deployment is not null and held_at is not null),
  'campaignControl',to_regprocedure('staging_campaign.attest_drain(uuid)') is not null,
  'admissionControl',to_regprocedure('staging_writer_admission.require_drained(uuid)') is not null,
  'applyHoldControl',to_regprocedure('staging_writer_hold.require_apply_hold(uuid)') is not null,
  'canInspectTransactions',pg_has_role(current_user,'pg_read_all_stats','USAGE'),
  'otherTransactions',(select count(*) from pg_stat_activity a where a.datname=current_database() and a.pid<>pg_backend_pid()
    and (a.state='disabled' or a.xact_start is not null or (a.state is null and (a.backend_type='client backend' or
      exists(select from pg_locks l where l.pid=a.pid and l.locktype='virtualxid' and l.granted
        and l.mode='ExclusiveLock' and l.virtualxid=l.virtualtransaction))))),
  'preparedTransactions',(select count(*) from pg_prepared_xacts where database=current_database()),
  'livePlayerSessions',(select count(*) from public.player_sessions where revoked_at is null and expires_at>statement_timestamp()));
rollback;`;
export function assess(state) {
  for(const key of ['primary','baseline','campaignControl','admissionControl','applyHoldControl','canInspectTransactions'])
    assert.equal(typeof state?.[key],'boolean');
  for(const key of ['cleanupArms','resetDbHolds','otherTransactions','preparedTransactions','livePlayerSessions'])
    assert(Number.isSafeInteger(state[key])&&state[key]>=0);
  assert.equal(state.primary,true,'STAGING_PRIMARY_NOT_VERIFIED');
  return Object.freeze({
    baselineExact:state.baseline,
    cleanupDisarmed:state.cleanupArms===0,
    resetDatabaseHoldObserved:state.resetDbHolds===1,
    campaignControlPresent:state.campaignControl,
    writerControlsPresent:state.admissionControl&&state.applyHoldControl,
    livePlayerSessions:state.livePlayerSessions,
    databaseTransactionsVisible:state.canInspectTransactions,
    databaseQuietAtSample:state.canInspectTransactions&&state.otherTransactions===0&&state.preparedTransactions===0,
    // Empty database activity, an installed DB routine, and an unarmed cleanup
    // worker cannot attest terminal outcomes of previous Auth or Storage requests.
    priorProviderWrites:'UNVERIFIED',
    applyAuthorized:false,
  });
}
function main() {
  assert.equal(process.argv.length,3);
  const mode=process.argv[2]; assert(['admit','inspect'].includes(mode));
  const git=(...args)=>execFileSync('/usr/bin/git',args,{encoding:'utf8',timeout:5000,stdio:['ignore','pipe','pipe']}).trim();
  admit(process.env,JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')),git,JSON.parse(readFileSync(requestPath,'utf8')));
  if(mode==='admit') return;
  assert.equal(caStatus(),null);
  const env={...bind(process.env.STAGING_DB_URL),PGAPPNAME:'econovaria-staging-writer-preflight',PGGSSENCMODE:'disable',
    PGOPTIONS:'-c default_transaction_read_only=on'};
  const result=execFileSync('/usr/bin/psql',['-X','-w','-qAt','-v','ON_ERROR_STOP=1'],
    {env,input:sql,encoding:'utf8',timeout:21000,maxBuffer:8192,stdio:['pipe','pipe','pipe']});
  console.log(JSON.stringify(assess(JSON.parse(result))));
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  try { main(); }
  catch { console.error('STAGING_WRITER_PREFLIGHT_UNVERIFIED'); process.exitCode=1; }
}
