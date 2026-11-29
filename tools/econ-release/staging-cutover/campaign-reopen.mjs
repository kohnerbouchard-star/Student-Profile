import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const sha=x=>createHash('sha256').update(x).digest('hex');
const ledger=JSON.parse(readFileSync(new URL('./campaign-reopen-ledger.json',import.meta.url)));
const stage='eecvbssdvarfcykcfrny';
const source='f04d410fe6566e66920316ae0600f808fe4569f2';
const batch='2cc38d29b36772f41416c9be02dea1b010846b89ad1305d47ffdb0696c6fb602';
const baseline='abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312';
const reopenBody='14626beea1db4023f234ae1e3f878af992317db539c6748fd09e05f42769aa8b';

export function verifyReopenLedger(load) {
  assert.equal(ledger.length,15);
  assert.equal(sha(JSON.stringify(ledger)),'3649d1edbdca4e250e0d1b352a2c8d933315b53d442aca3a20e423501f8abb66');
  for(const [version,name,digest] of ledger) {
    assert.match(version,/^\d{14}$/);
    assert.match(name,/^[a-z0-9_]+$/);
    assert.match(digest,/^[0-9a-f]{64}$/);
    assert.equal(sha(load(source,'backend/supabase/migrations/'+version+'_'+name+'.sql')
      .toString('utf8').replaceAll('\r\n','\n').trim()),digest);
  }
  return true;
}
function bound(x) {
  return x?.project===stage && x?.source===source && x?.batch===batch && x?.predecessorDigest===baseline;
}

// Renderer only. The protected caller must independently observe a terminal commit
// and the correct hosted worker; native approval cannot be inferred from inputs.
export function renderCommittedCampaignReopen(observed) {
  assert(bound(observed),'REOPEN_SCOPE_MISMATCH');
  assert(observed.result==='committed' && observed.inspectedIndependently===true &&
    observed.recoverySealed===true && observed.allPostconditions===true &&
    observed.cleanupDisarmed===true && observed.ledgerCount===483 &&
    observed.campaignWorkerVerified===true,'REOPEN_NOT_QUALIFIED');
  const epoch=observed.campaignEpoch;
  assert.match(epoch,/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  assert.equal(sha(JSON.stringify(ledger)),'3649d1edbdca4e250e0d1b352a2c8d933315b53d442aca3a20e423501f8abb66');
  const expected=ledger.map(columns=>'('+columns.map(x=>"'"+x+"'").join(',')+')').join(',\n');
  const uuid="'"+epoch+"'::uuid";
  return `begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='10s';
lock table supabase_migrations.schema_migrations in share mode;
do $campaign_reopen$ begin
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>current_user or pg_is_in_recovery()
  then raise exception 'REOPEN_PRIMARY_NOT_VERIFIED'; end if;
  if (select count(*) from supabase_migrations.schema_migrations)<>483
     or (select count(*) from supabase_migrations.schema_migrations where version>'20260921044500')<>15
     or (select encode(sha256(convert_to(jsonb_agg(to_jsonb(m) order by version collate "C")::text,'UTF8')),'hex')
         from supabase_migrations.schema_migrations m where version<='20260921044500') is distinct from '${baseline}'
     or exists(select 1 from (values ${expected}) e(version,name,digest)
         left join supabase_migrations.schema_migrations l using(version)
         where l.name is distinct from e.name or cardinality(l.statements) is distinct from 1
         or encode(sha256(convert_to(l.statements[1],'UTF8')),'hex') is distinct from e.digest)
  then raise exception 'REOPEN_LEDGER_MISMATCH'; end if;
  if not exists(select from pg_proc p where p.oid=to_regprocedure('staging_campaign.open_after_cutover(uuid)')
       and p.proowner=current_user::regrole and not p.prosecdef
       and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='${reopenBody}')
  then raise exception 'REOPEN_FUNCTION_DRIFT'; end if;
  if not exists(select from staging_campaign.fence where singleton and epoch=${uuid} and held and not opened_once
       and sealed and drained_at is not null and smoke_passed for update)
       or exists(select from staging_campaign.smoke_window)
  then raise exception 'REOPEN_SMOKE_OR_DRAIN_NOT_VERIFIED'; end if;
  if not exists(select from private.game_data_purge_control where singleton
       and arm_id is null and (armed_until is null or armed_until<=clock_timestamp()) for share)
  then raise exception 'REOPEN_CLEANUP_NOT_DISARMED'; end if;
  perform staging_campaign.open_after_cutover(${uuid});
  if not exists(select from staging_campaign.fence where singleton and epoch=${uuid} and not held and opened_once and sealed)
  then raise exception 'REOPEN_POSTCONDITION_FAILED'; end if;
end $campaign_reopen$;
commit;
`;
}
