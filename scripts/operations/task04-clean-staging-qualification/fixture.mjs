import assert from 'node:assert/strict';
import { archivePreserved,archiveRows } from './archive.mjs';

const fixtureId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const fxSchedulerName = 'econovaria-fx-runtime-scheduler-v1';
export const stagingTarget = 'hyagywlfurjjscsfxhkr';
export const fxFenceVersion = '20261208005833';
export const fxFenceLedgerDigest = 'c1483f099642db479bf6758a938eaadad64c910149d2bdcc69863468a22f85b4';

const cleanStaging = `
  current_database()='postgres' and not pg_is_in_recovery()
  and ${archivePreserved}
  and (select count(*)=2 from public.game_sessions)
  and not exists (select 1 from cron.job where active)
  and not exists (select 1 from public.player_sessions where revoked_at is null and expires_at > clock_timestamp())
  and not exists (select 1 from private.runtime_scheduler_tokens where scheduler_name='${fxSchedulerName}')
  and not exists (select 1 from vault.secrets where name='${fxSchedulerName}')`;

export function readEmptyStage() {
  return `${archiveRows} select jsonb_build_object('empty', ${cleanStaging}) as receipt`;
}

function scope(fixture) {
  const { staff, auth, active, paused } = fixture;
  for (const id of [staff, auth, active, paused]) assert.match(id, fixtureId);
  assert.equal(new Set([staff, auth, active, paused]).size, 4);
  return { staff, auth, active, paused, tag: `task04-staging-${staff}` };
}

function withWriter(body) {
  return `create function pg_temp.task04_operation() returns jsonb
language plpgsql security invoker set search_path = pg_catalog, public, pg_temp as $task04$
begin
  if current_database() <> 'postgres' or pg_is_in_recovery()
    then raise exception 'TASK04_STAGING_DATABASE_REQUIRED'; end if;
  if current_user <> 'postgres' then
    if not pg_has_role(session_user,'postgres','SET') then raise exception 'TASK04_PROTECTED_WRITER_REQUIRED'; end if;
    set local role postgres;
  end if;
${body}
end;
$task04$;
select pg_temp.task04_operation() as receipt;`;
}

export function prepareFixture(fixture, tokenHash) {
  const { staff, auth, active, paused, tag } = scope(fixture);
  assert.match(tokenHash, /^[0-9a-f]{64}$/u);
  return withWriter(`
  set local lock_timeout = '3s';
  set local statement_timeout = '30s';
  perform pg_advisory_xact_lock(hashtextextended('econovaria:task04:clean-staging',0));
  lock public.game_sessions in share row exclusive mode;
  if not (${archiveRows} select ${cleanStaging}) then raise exception 'TASK04_STAGING_EXCLUSIVITY_FAILED'; end if;
  if not exists (select 1 from supabase_migrations.schema_migrations where version='${fxFenceVersion}'
      and name='fence_standard_fx_worker_game_lifecycle_v1' and cardinality(statements)=1
      and encode(sha256(convert_to(statements[1],'UTF8')),'hex')='${fxFenceLedgerDigest}')
    or to_regprocedure('private.assert_standard_fx_worker_game_active_v1(uuid)') is null
    then raise exception 'TASK04_EXACT_FX_FENCE_REQUIRED'; end if;

  declare
    fixture_game uuid;
    fixture_player uuid;
    fixture_business uuid;
    fixture_country public.country_profiles%rowtype;
    fixture_zone text;
    fixture_boundary timestamptz;
    source_account text;
    quote_result jsonb;
    order_result jsonb;
  begin
    select z.name, d.boundary into strict fixture_zone, fixture_boundary
    from pg_timezone_names z
    cross join lateral (select private.fx_next_boundary_v1(statement_timestamp(), z.name) as boundary) d
    where z.name ~ '^(Africa|America|Antarctica|Asia|Atlantic|Australia|Europe|Indian|Pacific)/[A-Za-z_]+$'
      and d.boundary between statement_timestamp()+interval '8 minutes' and statement_timestamp()+interval '70 minutes'
    order by d.boundary,z.name limit 1;
    select * into strict fixture_country from public.country_profiles
    where status='active' and country_code='NORTHREACH' and currency_code='NRC';

    insert into public.staff_users(id,supabase_auth_user_id,email,display_name,status,role)
    values('${staff}','${auth}','${tag}@example.invalid','Synthetic Task 04','active','game_admin');

    foreach fixture_game in array array['${active}'::uuid,'${paused}'::uuid] loop
      fixture_player := gen_random_uuid();
      fixture_business := gen_random_uuid();
      insert into public.game_sessions(id,owner_staff_user_id,name,lifecycle_state,provisioning_status)
      values(fixture_game,'${staff}','${tag}-'||fixture_game::text,'draft','pending');
      insert into public.game_settings(game_session_id,stock_market_window)
      values(fixture_game,jsonb_build_object('timezone',fixture_zone))
      on conflict(game_session_id) do update set stock_market_window=
        coalesce(public.game_settings.stock_market_window,'{}'::jsonb)||excluded.stock_market_window;
      insert into public.players(id,game_session_id,display_name,status,country_id)
      values(fixture_player,fixture_game,'Synthetic Task 04 Player','active',fixture_country.id);
      insert into public.player_country_assignments(game_session_id,player_id,country_profile_id,status,assignment_reason)
      values(fixture_game,fixture_player,fixture_country.id,'active','staging_task04');
      update public.game_sessions set status='active',lifecycle_state='active',provisioning_status='ready',
        provisioning_pack_id='econovaria.beta-seed-pack.v1',provisioning_pack_version='1.0.0-beta',
        provisioning_pack_sha256=repeat('a',64),provisioning_source_game_session_id=id,provisioned_at=clock_timestamp()
      where id=fixture_game;
      if not exists(select 1 from private.fx_runtime_state where game_session_id=fixture_game
          and cutover_status='ready' and current_fixing_id is not null and next_due_at=fixture_boundary)
        then raise exception 'TASK04_FX_READINESS_OR_BOUNDARY_FAILED'; end if;

      insert into public.business_entities(id,game_session_id,owner_player_id,legal_name,entity_type,industry_code,
        country_code,currency_code,status,capitalization,valuation,tax_classification,formation_state,ownership_model_version)
      values(fixture_business,fixture_game,fixture_player,'Synthetic Task 04 LLC','llc','manufacturing',
        fixture_country.country_code,fixture_country.currency_code,'active',100,100,'disregarded','operational',2);
      insert into public.business_ownership_positions(game_session_id,business_id,player_id,ownership_kind,units,voting_units)
      values(fixture_game,fixture_business,fixture_player,'membership_interest',10000,10000) on conflict do nothing;
      perform public.ensure_business_payroll_clock_v2(fixture_game,fixture_business);
      update public.business_payroll_clocks set
        period_started_at=fixture_boundary-make_interval(secs=>period_duration_seconds),
        next_due_at=fixture_boundary,version=version+1
      where game_session_id=fixture_game and business_id=fixture_business;
      if not found then raise exception 'TASK04_BUSINESS_CLOCK_MISSING'; end if;

      perform * from public.record_player_ledger_entry(fixture_game,fixture_player,
        'checking',100,'ECO','credit','setup','initial_balance_seed',fixture_player,'system',null,
        '{"bankTransactionIdempotencyKey":"task04-fixture-opening-balance"}'::jsonb);
      select a.public_key into strict source_account from public.bank_accounts a
      join public.economic_parties p on p.game_session_id=a.game_session_id and p.id=a.party_id
      where a.game_session_id=fixture_game and p.player_id=fixture_player and p.party_kind='player'
        and a.account_kind='checking' and a.currency_code='ECO' and a.status='active' and a.legacy_account_type is null;
      quote_result:=public.create_player_fx_quote_v1(fixture_game,fixture_player,source_account,'NRC',1,'standard','task04-stage-quote');
      order_result:=public.submit_player_standard_fx_order_v1(fixture_game,fixture_player,
        quote_result#>>'{quote,quote_key}','task04-stage-order');
      if order_result#>>'{order,status}' is distinct from 'pending'
        or not exists(select 1 from public.fx_orders where game_session_id=fixture_game and product='standard' and settles_at=fixture_boundary)
        then raise exception 'TASK04_FUNDED_STANDARD_ORDER_MISSING'; end if;
    end loop;
    update public.game_sessions set status='disabled',lifecycle_state='paused'
    where id='${paused}' and owner_staff_user_id='${staff}';

    insert into private.runtime_scheduler_tokens(scheduler_name,token_sha256)
    values('${fxSchedulerName}','${tokenHash}');
    return jsonb_build_object('dueAt',fixture_boundary,'prepared',true);
  end;
`);
}

export function readFixture(fixture) {
  const { staff, active, paused } = scope(fixture);
  return `select jsonb_build_object(
    'exclusive', (select count(*)=4 from public.game_sessions)
      and (select count(*)=1 and bool_and(id='${active}' and owner_staff_user_id='${staff}')
        from public.game_sessions where status='active' or lifecycle_state='active'),
    'cronDisabled', not exists(select 1 from cron.job where active),
    'active', (select jsonb_build_object(
      'businessClaims',(select count(*) from public.business_operating_period_claims where game_session_id=g.id),
      'businessCloses',(select count(*) from public.business_operating_period_close_receipts where game_session_id=g.id),
      'payrollRuns',(select count(*) from public.business_payroll_runs where game_session_id=g.id),
      'fxClaims',(select count(*) from public.fx_order_events where game_session_id=g.id and event_type='claimed'),
      'fxCloses',(select count(*) from public.fx_settlement_receipts where game_session_id=g.id),
      'fxStatus',(select status from private.fx_order_runtime_state where game_session_id=g.id),
      'fxJournalLines',(select count(*) from public.ledger_entries l join public.fx_settlement_receipts r
        on r.game_session_id=l.game_session_id and r.bank_transaction_id=l.bank_transaction_id where r.game_session_id=g.id),
      'advancedClock',(select next_due_at>clock_timestamp() from public.business_payroll_clocks where game_session_id=g.id),
      'heldFunding',(select count(*) from public.fx_orders o join public.bank_account_holds h
        on h.game_session_id=o.game_session_id and h.id in (o.payer_hold_id,o.clearing_hold_id,o.reserve_hold_id)
        where o.game_session_id=g.id and h.status in ('active','claimed')))
      from public.game_sessions g where g.id='${active}' and g.owner_staff_user_id='${staff}'),
    'paused', (select jsonb_build_object(
      'state',g.lifecycle_state,
      'businessCloses',(select count(*) from public.business_operating_period_close_receipts where game_session_id=g.id),
      'businessClaims',(select count(*) from public.business_operating_period_claims where game_session_id=g.id),
      'fxCloses',(select count(*) from public.fx_settlement_receipts where game_session_id=g.id),
      'fxStatus',(select status from private.fx_order_runtime_state where game_session_id=g.id),
      'fxClaims',(select count(*) from public.fx_order_events where game_session_id=g.id and event_type='claimed'))
      from public.game_sessions g where g.id='${paused}' and g.owner_staff_user_id='${staff}')
  ) as receipt`;
}

export function readArchivedFixture(fixture) {
  const { staff, active, paused, tag } = scope(fixture);
  return `select jsonb_build_object(
    'stageArchived',(select count(*)=4 and bool_and(status='archived' and lifecycle_state='archived') from public.game_sessions),
    'cronDisabled',not exists(select 1 from cron.job where active),
    'temporaryVerifierAbsent',not exists(select 1 from private.runtime_scheduler_tokens where scheduler_name='${fxSchedulerName}'),
    'games',(select jsonb_object_agg(case when g.id='${active}' then 'active' else 'paused' end,jsonb_build_object(
      'id',g.id,'createdAt',g.created_at,'archivedAt',g.updated_at,
      'businessCloses',(select count(*) from public.business_operating_period_close_receipts where game_session_id=g.id),
      'fxStatus',(select status from private.fx_order_runtime_state where game_session_id=g.id)
    )) from public.game_sessions g where g.id in ('${active}','${paused}') and g.owner_staff_user_id='${staff}'
      and g.name='${tag}-'||g.id::text and g.status='archived' and g.lifecycle_state='archived')
  ) as receipt`;
}

export function retireFixture(fixture, tokenHash) {
  const { staff, active, paused, tag } = scope(fixture);
  assert.match(tokenHash, /^[0-9a-f]{64}$/u);
  return withWriter(`
  set local lock_timeout='3s';
  perform pg_advisory_xact_lock(hashtextextended('econovaria:task04:clean-staging',0));
  if not exists(select 1 from public.staff_users where id='${staff}')
    and not exists(select 1 from public.game_sessions where id in ('${active}','${paused}'))
    and not exists(select 1 from private.runtime_scheduler_tokens where scheduler_name='${fxSchedulerName}')
    then return jsonb_build_object('fixturesArchived',true,'temporaryVerifierAbsent',true,'unreleasedFixtureFunding',0); end if;
  if not exists(select 1 from public.staff_users where id='${staff}' and email='${tag}@example.invalid')
    or (select count(*) from public.game_sessions where owner_staff_user_id='${staff}' and id in ('${active}','${paused}')
      and name='${tag}-'||id::text)<>2
    then raise exception 'TASK04_FIXTURE_OWNER_MISMATCH'; end if;
  declare fixture_order record;
  begin
    for fixture_order in select o.game_session_id,o.player_id,o.public_key from public.fx_orders o
      join private.fx_order_runtime_state r on r.game_session_id=o.game_session_id and r.order_id=o.id
      where o.game_session_id in ('${active}','${paused}') and r.status='pending'
    loop
      begin
        perform public.cancel_player_standard_fx_order_v1(fixture_order.game_session_id,fixture_order.player_id,
          fixture_order.public_key,'task04-stage-teardown');
      exception when others then
        -- Isolate the fixture and remove its verifier even if a hold needs repair.
        raise log 'Task 04 synthetic order cleanup failed (SQLSTATE %)', sqlstate;
      end;
    end loop;
  end;
  update public.game_sessions set status='archived',lifecycle_state='archived'
  where owner_staff_user_id='${staff}' and id in ('${active}','${paused}');
  delete from private.runtime_scheduler_tokens where scheduler_name='${fxSchedulerName}' and token_sha256='${tokenHash}';
  return jsonb_build_object('fixturesArchived',true,
    'temporaryVerifierAbsent',not exists(select 1 from private.runtime_scheduler_tokens where scheduler_name='${fxSchedulerName}'),
    'unreleasedFixtureFunding',(select count(*) from public.fx_orders o join public.bank_account_holds h
      on h.game_session_id=o.game_session_id and h.id in (o.payer_hold_id,o.clearing_hold_id,o.reserve_hold_id)
      where o.game_session_id in ('${active}','${paused}') and h.status in ('active','claimed')));
`);
}
