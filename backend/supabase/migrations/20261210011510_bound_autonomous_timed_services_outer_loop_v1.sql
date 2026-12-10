begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- This is a single scheduler position, not a second per-game work queue.
create table private.autonomous_timed_services_cursor_v1 (
  singleton boolean primary key default true check (singleton),
  after_id uuid
);
alter table private.autonomous_timed_services_cursor_v1 enable row level security;
revoke all on table private.autonomous_timed_services_cursor_v1 from public, anon, authenticated, service_role;
insert into private.autonomous_timed_services_cursor_v1 (singleton) values (true);

create index game_sessions_autonomous_timed_services_ready_idx
  on public.game_sessions (id)
  where status = 'active' and lifecycle_state = 'active' and provisioning_status = 'ready';

create index audit_log_autonomous_timed_service_outcomes_idx
  on public.audit_log (game_session_id, target_type, created_at desc, id desc)
  where actor_type = 'system' and action in ('autonomous_timed_service_failed', 'autonomous_timed_service_recovered');

create function private.record_autonomous_timed_service_outcome_v1(
  p_game_session_id uuid,
  p_service text,
  p_error_state text
)
returns void
language plpgsql
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_last_action text;
  v_last_error text;
  v_action text;
begin
  select row.action, row.metadata ->> 'sqlstate'
  into v_last_action, v_last_error
  from public.audit_log row
  where row.game_session_id = p_game_session_id
    and row.target_type = p_service
    and row.actor_type = 'system'
    and row.action in ('autonomous_timed_service_failed', 'autonomous_timed_service_recovered')
  order by row.created_at desc, row.id desc
  limit 1;

  if p_error_state is null then
    if v_last_action is distinct from 'autonomous_timed_service_failed' then
      return;
    end if;
    v_action := 'autonomous_timed_service_recovered';
  else
    if v_last_action = 'autonomous_timed_service_failed' and v_last_error = p_error_state then
      return;
    end if;
    v_action := 'autonomous_timed_service_failed';
  end if;

  insert into public.audit_log (game_session_id, actor_type, action, target_type, metadata, created_at)
  values (p_game_session_id, 'system', v_action, p_service,
    jsonb_strip_nulls(jsonb_build_object('sqlstate', p_error_state)), clock_timestamp());
exception when others then
  -- Preserve the independently committed game work if recording its status fails.
  raise log 'Autonomous timed services outcome record failed (service %, SQLSTATE %)', p_service, sqlstate;
end;
$function$;

revoke all on function private.record_autonomous_timed_service_outcome_v1(uuid, text, text)
  from public, anon, authenticated, service_role;

-- Preserve the existing Cron command, grants and result shape.
create or replace function public.run_due_autonomous_timed_services_v1(
  p_now timestamptz default clock_timestamp()
)
returns table (
  game_session_id uuid,
  marketplace_listings_expired integer,
  loans_accrued integer,
  loans_delinquent integer,
  loans_defaulted integer
)
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
set lock_timeout = '1s'
as $function$
declare
  v_start_after uuid;
  v_last_game_id uuid;
  v_game_id uuid;
  v_remaining integer := 8;
  v_range integer;
  v_deadline timestamptz;
  v_error_state text;
begin
  if p_now is null then
    raise exception using errcode = '22023', message = 'current time is required';
  end if;

  -- Death or rollback releases ownership and rolls back the cursor with the work.
  if not pg_try_advisory_xact_lock(hashtextextended('econovaria:autonomous-timed-services:v1', 0)) then
    return;
  end if;

  begin
    perform private.run_due_business_manufacturing_v1();
  exception when others then
    raise log 'Business manufacturing timed batch failed (SQLSTATE %)', sqlstate;
  end;

  select cursor_row.after_id into strict v_start_after
  from private.autonomous_timed_services_cursor_v1 cursor_row
  where cursor_row.singleton;

  v_deadline := clock_timestamp() + interval '15 seconds';
  <<rotation>>
  for v_range in 1..2 loop
    exit when v_remaining = 0 or (v_range = 2 and v_start_after is null);
    for v_game_id in
      select game_row.id
      from public.game_sessions game_row
      where game_row.status = 'active'
        and game_row.lifecycle_state = 'active'
        and game_row.provisioning_status = 'ready'
        and case when v_range = 1 then v_start_after is null or game_row.id > v_start_after
          else game_row.id <= v_start_after end
      order by game_row.id
      limit v_remaining
      for share of game_row skip locked
    loop
      exit rotation when clock_timestamp() >= v_deadline;
      game_session_id := v_game_id;

      v_error_state := null;
      marketplace_listings_expired := null;
      begin
        marketplace_listings_expired := coalesce(public.expire_marketplace_listings_v1(v_game_id, p_now), 0);
      exception when others then
        v_error_state := sqlstate;
        raise log 'Autonomous Marketplace expiry failed (SQLSTATE %)', sqlstate;
      end;
      perform private.record_autonomous_timed_service_outcome_v1(v_game_id, 'marketplace_expiry', v_error_state);

      v_error_state := null;
      loans_accrued := null;
      loans_delinquent := null;
      loans_defaulted := null;
      begin
        select coalesce(serviced.loans_accrued, 0), coalesce(serviced.loans_delinquent, 0), coalesce(serviced.loans_defaulted, 0)
        into strict loans_accrued, loans_delinquent, loans_defaulted
        from public.service_player_loan_status_v1(v_game_id, p_now) serviced;
      exception when others then
        v_error_state := sqlstate;
        raise log 'Autonomous Player loan service failed (SQLSTATE %)', sqlstate;
      end;
      perform private.record_autonomous_timed_service_outcome_v1(v_game_id, 'player_loan_service', v_error_state);

      v_remaining := v_remaining - 1;
      v_last_game_id := v_game_id;
      return next;
    end loop;
  end loop;

  if v_last_game_id is not null then
    update private.autonomous_timed_services_cursor_v1 set after_id = v_last_game_id where singleton;
  end if;
end;
$function$;

comment on function public.run_due_autonomous_timed_services_v1(timestamptz) is
  'Runs manufacturing and up to eight active ready games in rotating order. Marketplace and loan operations have independent rollback boundaries. Null counts report failed domain operations.';

commit;
