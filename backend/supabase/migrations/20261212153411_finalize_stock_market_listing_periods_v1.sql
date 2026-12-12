begin;

set local lock_timeout = '5s';

alter table private.stock_market_runtime_state
  add column listing_period_pending jsonb,
  add column listing_period_finalized jsonb,
  add column listing_period_check_at timestamptz;

create index stock_market_runtime_listing_period_check_idx
  on private.stock_market_runtime_state (listing_period_check_at nulls first, game_session_id)
  where listing_period_pending is not null or runtime_mode = 'active';

alter table private.stock_observation_revision_touches
  add column listing_membership_changes jsonb not null default '[]';

alter table private.stock_tick_archive_state
  add column listing_membership_changes jsonb;

create function private.merge_stock_listing_membership_changes_v1(p_earlier jsonb, p_newer jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $function$
  with changes as (
    select item.data, (item.data ->> 'at')::timestamptz as at,
      row_number() over (order by (item.data ->> 'at')::timestamptz desc, item.data ->> 'assetId') as ordinal
    from jsonb_array_elements(
      coalesce(p_earlier -> 'events', '[]'::jsonb) || coalesce(p_newer -> 'events', '[]'::jsonb)
    ) as item(data)
  )
  select jsonb_build_object(
    'events', coalesce(jsonb_agg(changes.data order by changes.ordinal)
      filter (where changes.ordinal <= 64), '[]'::jsonb),
    'discardedFrom', least(
      (p_earlier ->> 'discardedFrom')::timestamptz,
      (p_newer ->> 'discardedFrom')::timestamptz,
      min(changes.at) filter (where changes.ordinal > 64)
    ),
    'discardedThrough', greatest(
      (p_earlier ->> 'discardedThrough')::timestamptz,
      (p_newer ->> 'discardedThrough')::timestamptz,
      max(changes.at) filter (where changes.ordinal > 64)
    )
  )
  from changes
$function$;

revoke all on function private.merge_stock_listing_membership_changes_v1(jsonb, jsonb)
from public, anon, authenticated, service_role;

-- Queue membership alongside the existing revision using the same statement
-- transition tables. The existing deferred class lock order stays unchanged.
create or replace function private.queue_stock_observation_revision_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_classes uuid[];
  v_changes jsonb;
  v_at timestamptz;
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct observation.game_session_id)
    into v_classes
    from new_observations as observation
    where case when tg_table_name = 'stock_price_candles'
      then to_jsonb(observation) ->> 'timeframe' = '5m' else true end;
  elsif tg_op = 'UPDATE' then
    select array_agg(affected.game_session_id)
    into v_classes
    from (
      select observation.game_session_id from old_observations as observation
      where case when tg_table_name = 'stock_price_candles'
        then to_jsonb(observation) ->> 'timeframe' = '5m' else true end
      union
      select observation.game_session_id from new_observations as observation
      where case when tg_table_name = 'stock_price_candles'
        then to_jsonb(observation) ->> 'timeframe' = '5m' else true end
    ) as affected;
  elsif tg_op = 'DELETE' then
    select array_agg(affected.game_session_id)
    into v_classes
    from (
      select distinct observation.game_session_id from old_observations as observation
      where case when tg_table_name = 'stock_price_candles'
        then to_jsonb(observation) ->> 'timeframe' = '5m' else true end
    ) as affected
    where not private.is_game_data_purge_delete_authorized_v1(
      affected.game_session_id, tg_table_schema, tg_table_name
    );
  end if;

  if v_classes is null then
    return null;
  end if;

  if tg_table_name = 'game_session_stock_assets' then
    v_at := clock_timestamp();
    if tg_op = 'INSERT' then
      select jsonb_agg(jsonb_build_object('classId', asset.game_session_id, 'assetId', asset.id, 'at', v_at))
      into v_changes
      from new_observations as asset
      where asset.is_active;
    elsif tg_op = 'UPDATE' then
      select jsonb_agg(jsonb_build_object(
        'classId', coalesce(after_asset.game_session_id, before_asset.game_session_id),
        'assetId', coalesce(after_asset.id, before_asset.id), 'at', v_at
      ))
      into v_changes
      from old_observations as before_asset
      full join new_observations as after_asset
        on after_asset.game_session_id = before_asset.game_session_id and after_asset.id = before_asset.id
      where coalesce(before_asset.is_active, false) <> coalesce(after_asset.is_active, false);
    elsif tg_op = 'DELETE' then
      select jsonb_agg(jsonb_build_object('classId', asset.game_session_id, 'assetId', asset.id, 'at', v_at))
      into v_changes
      from old_observations as asset
      where asset.is_active and asset.game_session_id = any(v_classes);
    end if;
  end if;

  insert into private.stock_observation_revision_touches as queued (
    observation_xact_id, affected_classes, listing_membership_changes
  )
  values (pg_current_xact_id(), v_classes, coalesce(v_changes, '[]'::jsonb))
  on conflict (observation_xact_id) do update
  set affected_classes = array(select distinct unnest(queued.affected_classes || excluded.affected_classes)),
      listing_membership_changes = queued.listing_membership_changes || excluded.listing_membership_changes;

  return null;
end;
$function$;

create or replace function private.commit_stock_observation_revision_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_classes uuid[];
  v_changes jsonb;
begin
  delete from private.stock_observation_revision_touches as queued
  where queued.observation_xact_id = new.observation_xact_id
  returning queued.affected_classes, queued.listing_membership_changes into v_classes, v_changes;

  insert into private.stock_tick_archive_state as class_state (
    game_session_id, observation_revision, observation_xact_id, listing_membership_changes
  )
  select game.id, 1, new.observation_xact_id,
    case when membership.events is not null then private.merge_stock_listing_membership_changes_v1(
      null, jsonb_build_object('events', membership.events)
    ) end
  from public.game_sessions as game
  cross join lateral (
    select jsonb_agg(change.data - 'classId') as events
    from jsonb_array_elements(v_changes) as change(data)
    where change.data ->> 'classId' = game.id::text
  ) as membership
  where game.id = any(v_classes)
  order by game.id
  on conflict (game_session_id) do update
  set observation_revision = class_state.observation_revision + case
        when class_state.observation_xact_id is distinct from excluded.observation_xact_id then 1 else 0 end,
      observation_xact_id = excluded.observation_xact_id,
      listing_membership_changes = case when excluded.listing_membership_changes is not null
        then private.merge_stock_listing_membership_changes_v1(
          class_state.listing_membership_changes, excluded.listing_membership_changes
        ) else class_state.listing_membership_changes end
  where class_state.observation_xact_id is distinct from excluded.observation_xact_id
    or excluded.listing_membership_changes is not null;

  return null;
end;
$function$;

create function private.stock_listing_membership_changed_v1(
  p_changes jsonb,
  p_asset_id uuid,
  p_from timestamptz,
  p_cutoff timestamptz
)
returns boolean
language sql
stable
set search_path = ''
as $function$
  select coalesce(
    (p_changes ->> 'discardedFrom')::timestamptz < p_cutoff
    and (p_changes ->> 'discardedThrough')::timestamptz >= p_from,
    false
  ) or exists (
    select 1
    from jsonb_array_elements(p_changes -> 'events') as change(data)
    where (p_asset_id is null or change.data ->> 'assetId' = p_asset_id::text)
      and (change.data ->> 'at')::timestamptz >= p_from
      and (change.data ->> 'at')::timestamptz < p_cutoff
  )
$function$;

revoke all on function private.stock_listing_membership_changed_v1(jsonb, uuid, timestamptz, timestamptz)
from public, anon, authenticated, service_role;

create function private.stock_listing_lifecycle_interrupted_v1(
  p_game_session_id uuid,
  p_opens_at timestamptz,
  p_cutoff timestamptz
)
returns boolean
language sql
stable
set search_path = ''
as $function$
  select exists (
    select 1 from public.game_sessions as game
    where game.id = p_game_session_id and (
      (game.paused_at >= p_opens_at and game.paused_at < p_cutoff)
      or (game.resumed_at >= p_opens_at and game.resumed_at < p_cutoff)
    )
  ) or exists (
    select 1 from public.game_lifecycle_transition_requests as transition
    where transition.game_session_id = p_game_session_id
      and transition.created_at >= p_opens_at and transition.created_at < p_cutoff
      and transition.action in ('pause', 'resume')
      and transition.outcome = 'applied'
      and transition.previous_state <> transition.lifecycle_state
  )
$function$;

revoke all on function private.stock_listing_lifecycle_interrupted_v1(uuid, timestamptz, timestamptz)
from public, anon, authenticated, service_role;

-- The core apply can persist rows for a listing retired since the runner load.
-- Preserve that existing write contract, but require membership for evidence.
do $migration$
declare
  v_definition text := pg_get_functiondef(
    'private.record_stock_market_listing_period_observation_v1(uuid,integer,jsonb,timestamptz)'::regprocedure
  );
  v_boundary text := '    and asset.id = tick.stock_asset_id';
begin
  if strpos(v_definition, v_boundary) = 0 then
    raise exception 'STOCK_RUNNER_LISTING_MEMBERSHIP_BOUNDARY_NOT_FOUND';
  end if;
  execute replace(v_definition, v_boundary, v_boundary || chr(10) || '    and asset.is_active');
end;
$migration$;

create function private.stock_market_listing_windows_near_v1(p_timezone text, p_at timestamptz)
returns table (trading_day date, opens_at timestamptz, closes_at timestamptz)
language sql
stable
set search_path = ''
as $function$
  select window_row.trading_day, window_row.opens_at, window_row.closes_at
  from generate_series(-7, 7) as day_offset(days)
  cross join lateral private.stock_market_listing_window_v1(
    p_timezone,
    (((p_at at time zone p_timezone)::date + day_offset.days) + time '12:00') at time zone p_timezone
  ) as window_row
$function$;

revoke all on function private.stock_market_listing_windows_near_v1(text, timestamptz)
from public, anon, authenticated, service_role;

create function private.stock_market_eligible_listing_period_timezone_v1(
  p_game_session_id uuid,
  p_at timestamptz,
  p_as_of_cutoff boolean default false
)
returns text
language sql
stable
set search_path = ''
as $function$
  select zone.name
  from public.game_sessions as game
  join public.game_settings as settings on settings.game_session_id = game.id
  join pg_catalog.pg_timezone_names as zone
    on zone.name = nullif(btrim(settings.stock_market_window ->> 'timezone'), '')
  left join lateral (
    -- A later Staff transition names the actual class state before that write.
    select transition.previous_state
    from public.game_lifecycle_transition_requests as transition
    where p_as_of_cutoff and transition.game_session_id = game.id
      and transition.created_at >= p_at
      and transition.outcome = 'applied'
      and transition.previous_state <> transition.lifecycle_state
    order by transition.created_at, transition.lifecycle_version
    limit 1
  ) as later_transition on true
  where game.id = p_game_session_id
    and case when later_transition.previous_state is not null then later_transition.previous_state = 'active'
      else game.status = 'active' and game.lifecycle_state = 'active' end
    and game.provisioning_status = 'ready'
    and game.license_expired_at is null
    and exists (
      select 1 from public.entitlements as entitlement
      where entitlement.game_session_id = game.id
        and entitlement.status = 'active'
        and (entitlement.license_expires_at is null or entitlement.license_expires_at > p_at)
    )
$function$;

revoke all on function private.stock_market_eligible_listing_period_timezone_v1(uuid, timestamptz, boolean)
from public, anon, authenticated, service_role;

create function private.arm_stock_market_listing_period_v1(
  p_game_session_id uuid,
  p_cursor integer,
  p_at timestamptz,
  p_include_future boolean
)
returns jsonb
language sql
stable
set search_path = ''
as $function$
  select jsonb_build_object(
    'calendar', 'class_weekdays_0800_to_1700_v1',
    'tradingDay', window_row.trading_day,
    'timezone', eligibility.timezone,
    'opensAt', window_row.opens_at,
    'closesAt', window_row.closes_at,
    'emptyStartRevision', case when p_at <= window_row.opens_at and not exists (
      select 1 from public.game_session_stock_assets as asset
      where asset.game_session_id = p_game_session_id and asset.is_active
    ) then coalesce(archive.observation_revision, 0) end,
    'startCursor', p_cursor,
    'interrupted', false
  )
  from private.stock_market_eligible_listing_period_timezone_v1(p_game_session_id, p_at) as eligibility(timezone)
  cross join lateral private.stock_market_listing_windows_near_v1(eligibility.timezone, p_at) as window_row
  left join private.stock_tick_archive_state as archive on archive.game_session_id = p_game_session_id
  where window_row.closes_at > p_at and (p_include_future or window_row.opens_at <= p_at)
  order by window_row.opens_at
  limit 1
$function$;

revoke all on function private.arm_stock_market_listing_period_v1(uuid, integer, timestamptz, boolean)
from public, anon, authenticated, service_role;

create function private.seal_stock_market_listing_period_v1(
  p_runtime private.stock_market_runtime_state,
  p_at timestamptz
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $function$
declare
  v_pending jsonb := p_runtime.listing_period_pending;
  v_observation jsonb := p_runtime.listing_period_observation;
  v_opens_at timestamptz := (v_pending ->> 'opensAt')::timestamptz;
  v_cutoff timestamptz := (v_pending ->> 'closesAt')::timestamptz;
  v_observed_at timestamptz := (v_observation ->> 'observedAt')::timestamptz;
  v_membership jsonb;
  v_verified_prices jsonb;
  v_status text := 'incomplete';
begin
  if v_pending is null or p_at < v_cutoff then
    return null;
  end if;

  if p_runtime.runtime_mode = 'active'
    and not (v_pending ->> 'interrupted')::boolean
    and v_pending ->> 'timezone' = private.stock_market_eligible_listing_period_timezone_v1(
      p_runtime.game_session_id, v_cutoff, true
    )
    and not private.stock_listing_lifecycle_interrupted_v1(p_runtime.game_session_id, v_opens_at, v_cutoff)
  then
    select archive.listing_membership_changes into v_membership
    from private.stock_tick_archive_state as archive
    where archive.game_session_id = p_runtime.game_session_id;

    -- The committed runtime sets next_due_at to the observed tick plus one
    -- minute. A later due tick inside this period makes the close unproven.
    if v_observation ->> 'calendar' = v_pending ->> 'calendar'
      and v_observation ->> 'timezone' = v_pending ->> 'timezone'
      and (v_observation ->> 'opensAt')::timestamptz = v_opens_at
      and (v_observation ->> 'closesAt')::timestamptz = v_cutoff
      and (v_observation ->> 'tickIndex')::integer = p_runtime.current_tick_index
      and v_observed_at = p_runtime.last_tick_at
      and v_observed_at >= v_opens_at and v_observed_at < v_cutoff
      and (v_observation ->> 'recordedAt')::timestamptz >= v_observed_at
      and (v_observation ->> 'recordedAt')::timestamptz < v_cutoff
      and p_runtime.next_due_at = v_observed_at + interval '1 minute'
      and p_runtime.next_due_at >= v_cutoff
    then
      select jsonb_agg(price.data order by price.data ->> 'assetId') into v_verified_prices
      from jsonb_array_elements(v_observation -> 'observations') as price(data)
      where not private.stock_listing_membership_changed_v1(
        v_membership, (price.data ->> 'assetId')::uuid, v_observed_at, v_cutoff
      );
      if v_verified_prices is not null then
        v_status := 'verified_close';
      end if;
    elsif (v_pending ->> 'startCursor')::integer = p_runtime.current_tick_index
      and (v_pending ->> 'emptyStartRevision')::bigint = coalesce((
        select archive.observation_revision
        from private.stock_tick_archive_state as archive
        where archive.game_session_id = p_runtime.game_session_id
      ), 0)
      and not exists (
        select 1 from public.game_session_stock_assets as asset
        where asset.game_session_id = p_runtime.game_session_id and asset.is_active
      )
      and not private.stock_listing_membership_changed_v1(v_membership, null, v_opens_at, v_cutoff)
    then
      -- Same revision since an explicit pre-open no-listings observation.
      v_status := 'empty';
    end if;
  end if;

  return jsonb_build_object(
    'status', v_status,
    'tradingDay', v_pending ->> 'tradingDay',
    'timezone', v_pending ->> 'timezone',
    'opensAt', v_opens_at,
    'closesAt', v_cutoff,
    'finalizedAt', p_at,
    'observedAt', case when v_status = 'verified_close' then v_observed_at end,
    'observations', v_verified_prices
  );
end;
$function$;

revoke all on function private.seal_stock_market_listing_period_v1(private.stock_market_runtime_state, timestamptz)
from public, anon, authenticated, service_role;

create function private.guard_stock_market_listing_period_rollover_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_at timestamptz := clock_timestamp();
  v_closed jsonb;
begin
  -- The UPDATE already holds the class row lock. Seal OLD before the cursor
  -- advances, including when a late scheduler overlaps the first new tick.
  v_closed := private.seal_stock_market_listing_period_v1(old, v_at);
  if v_closed is not null then
    new.listing_period_finalized := v_closed;
    new.listing_period_pending := null;
    new.listing_period_check_at := v_at;
  elsif old.runtime_mode is distinct from new.runtime_mode
    and v_at >= (old.listing_period_pending ->> 'opensAt')::timestamptz
  then
    new.listing_period_pending := jsonb_set(old.listing_period_pending, '{interrupted}', 'true'::jsonb);
  end if;

  if new.listing_period_pending is null
    and new.runtime_mode = 'active'
    and old.current_tick_index < new.current_tick_index
  then
    new.listing_period_pending := private.arm_stock_market_listing_period_v1(
      new.game_session_id, old.current_tick_index, v_at, false
    );
    if new.listing_period_pending is not null then
      new.listing_period_check_at := (new.listing_period_pending ->> 'closesAt')::timestamptz;
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function private.guard_stock_market_listing_period_rollover_v1()
from public, anon, authenticated, service_role;

create trigger guard_stock_market_listing_period_rollover_v1
before update of current_tick_index, runtime_mode on private.stock_market_runtime_state
for each row execute function private.guard_stock_market_listing_period_rollover_v1();

create function private.maintain_stock_market_listing_periods_at_v1(p_at timestamptz, p_limit integer)
returns integer
language plpgsql
set search_path = ''
as $function$
declare
  v_runtime private.stock_market_runtime_state%rowtype;
  v_closed jsonb;
  v_pending jsonb;
  v_sealed integer := 0;
begin
  if p_at is null or p_limit is null or p_limit not between 1 and 100 then
    raise exception 'INVALID_STOCK_MARKET_LISTING_PERIOD_MAINTENANCE';
  end if;

  for v_runtime in
    select runtime.*
    from private.stock_market_runtime_state as runtime
    where (runtime.listing_period_pending is not null or runtime.runtime_mode = 'active')
      and (runtime.listing_period_check_at is null or runtime.listing_period_check_at <= p_at)
    order by runtime.listing_period_check_at nulls first, runtime.game_session_id
    limit p_limit
    for update skip locked
  loop
    v_closed := private.seal_stock_market_listing_period_v1(v_runtime, p_at);
    v_pending := case when v_closed is null then v_runtime.listing_period_pending end;
    if v_closed is not null then
      v_sealed := v_sealed + 1;
    end if;
    if v_pending is null and v_runtime.runtime_mode = 'active' then
      v_pending := private.arm_stock_market_listing_period_v1(
        v_runtime.game_session_id, v_runtime.current_tick_index, p_at, true
      );
    end if;

    update private.stock_market_runtime_state as runtime
    set listing_period_pending = v_pending,
        listing_period_finalized = coalesce(v_closed, runtime.listing_period_finalized),
        listing_period_check_at = coalesce((v_pending ->> 'closesAt')::timestamptz, p_at + interval '5 minutes')
    where runtime.game_session_id = v_runtime.game_session_id;
  end loop;
  return v_sealed;
end;
$function$;

revoke all on function private.maintain_stock_market_listing_periods_at_v1(timestamptz, integer)
from public, anon, authenticated, service_role;

create function public.maintain_stock_market_listing_periods_v1(p_limit integer default 100)
returns integer
language sql
security definer
set search_path = ''
as $function$
  select private.maintain_stock_market_listing_periods_at_v1(clock_timestamp(), p_limit)
$function$;

revoke all on function public.maintain_stock_market_listing_periods_v1(integer)
from public, anon, authenticated, service_role;
grant execute on function public.maintain_stock_market_listing_periods_v1(integer) to service_role;

create function private.read_stock_market_previous_listing_period_at_v1(
  p_game_session_id uuid,
  p_stock_asset_id uuid,
  p_at timestamptz
)
returns jsonb
language sql
stable
set search_path = ''
as $function$
  select jsonb_build_object(
    'status', case
      when eligibility.interrupted then 'incomplete'
      when receipt.data ->> 'status' = 'verified_close' and price.data is null then 'incomplete'
      when receipt.data ->> 'status' = 'empty' and private.stock_listing_membership_changed_v1(
        archive.listing_membership_changes, null, ended.opens_at, ended.closes_at
      ) then 'incomplete'
      else receipt.data ->> 'status'
    end,
    'tradingDay', receipt.data ->> 'tradingDay',
    'timezone', receipt.data ->> 'timezone',
    'opensAt', receipt.data ->> 'opensAt',
    'closesAt', receipt.data ->> 'closesAt',
    'finalizedAt', receipt.data ->> 'finalizedAt',
    'observedAt', case when price.data is not null then receipt.data ->> 'observedAt' end,
    'priceDecimal', price.data ->> 'priceDecimal',
    'listingCurrencyCode', price.data ->> 'listingCurrencyCode'
  )
  from public.game_sessions as game
  join public.game_settings as settings on settings.game_session_id = game.id
  join private.stock_market_runtime_state as runtime on runtime.game_session_id = game.id
  join public.game_session_stock_assets as asset on asset.game_session_id = game.id and asset.id = p_stock_asset_id
  left join private.stock_tick_archive_state as archive on archive.game_session_id = game.id
  join pg_catalog.pg_timezone_names as zone
    on zone.name = nullif(btrim(settings.stock_market_window ->> 'timezone'), '')
  cross join lateral (select runtime.listing_period_finalized as data) as receipt
  cross join lateral (
    select window_row.opens_at, window_row.closes_at
    from private.stock_market_listing_windows_near_v1(zone.name, p_at) as window_row
    where window_row.closes_at <= p_at
    order by window_row.closes_at desc
    limit 1
  ) as ended
  cross join lateral (
    select private.stock_listing_lifecycle_interrupted_v1(game.id, ended.opens_at, ended.closes_at) as interrupted
  ) as eligibility
  left join lateral (
    select observation.data
    from jsonb_array_elements(nullif(receipt.data -> 'observations', 'null'::jsonb)) as observation(data)
    where receipt.data ->> 'status' = 'verified_close'
      and not eligibility.interrupted
      and observation.data ->> 'assetId' = asset.id::text
      and observation.data ->> 'listingCurrencyCode' = asset.listing_currency_code
      and not private.stock_listing_membership_changed_v1(
        archive.listing_membership_changes, asset.id,
        (receipt.data ->> 'observedAt')::timestamptz, ended.closes_at
      )
  ) as price on true
  where game.id = p_game_session_id
    and game.status = 'active'
    and receipt.data ->> 'timezone' = zone.name
    and (receipt.data ->> 'opensAt')::timestamptz = ended.opens_at
    and (receipt.data ->> 'closesAt')::timestamptz = ended.closes_at
    and (receipt.data ->> 'finalizedAt')::timestamptz <= p_at
$function$;

revoke all on function private.read_stock_market_previous_listing_period_at_v1(uuid, uuid, timestamptz)
from public, anon, authenticated, service_role;

create function public.read_stock_market_previous_listing_period_v1(p_game_session_id uuid, p_stock_asset_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select private.read_stock_market_previous_listing_period_at_v1(p_game_session_id, p_stock_asset_id, statement_timestamp())
$function$;

revoke all on function public.read_stock_market_previous_listing_period_v1(uuid, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.read_stock_market_previous_listing_period_v1(uuid, uuid) to service_role;

comment on column private.stock_market_runtime_state.listing_period_finalized is
  'Most recent sealed class listing window and its verified close, verified empty or incomplete disposition. Empty and incomplete carry no price.';

commit;
