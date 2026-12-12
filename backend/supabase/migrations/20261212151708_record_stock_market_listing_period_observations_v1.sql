begin;

set local lock_timeout = '5s';

-- Keep the two most recently evidenced windows on the existing class runtime
-- owner. These are observations, with no assertion of period completeness.
alter table private.stock_market_runtime_state
  add column listing_period_observation jsonb,
  add column previous_recorded_listing_period_observation jsonb;

create function private.stock_market_listing_window_v1(
  p_timezone text,
  p_at timestamptz
)
returns table (trading_day date, opens_at timestamptz, closes_at timestamptz)
language sql
stable
set search_path = ''
as $function$
  select
    local_time.observed_at::date,
    (local_time.observed_at::date + time '08:00') at time zone p_timezone,
    (local_time.observed_at::date + time '17:00') at time zone p_timezone
  from (select p_at at time zone p_timezone as observed_at) as local_time
  where extract(isodow from local_time.observed_at) between 1 and 5
    and local_time.observed_at::time >= time '08:00'
    and local_time.observed_at::time < time '17:00'
$function$;

revoke all on function private.stock_market_listing_window_v1(text, timestamptz)
from public, anon, authenticated, service_role;

create or replace function public.is_stock_market_open_at(
  p_game_session_id uuid,
  p_at timestamptz default now()
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if p_game_session_id is null or p_at is null then
    return false;
  end if;

  if not exists (
    select 1
    from public.game_sessions as game_session
    where game_session.id = p_game_session_id
      and game_session.status = 'active'
  ) then
    return false;
  end if;

  return exists (
    select 1
    from private.stock_market_listing_window_v1(
      public.stock_market_timezone_for_game(p_game_session_id), p_at
    )
  );
end;
$function$;

create function private.record_stock_market_listing_period_observation_v1(
  p_game_session_id uuid,
  p_tick_index integer,
  p_tick_rows jsonb,
  p_recorded_at timestamptz
)
returns void
language plpgsql
set search_path = ''
as $function$
declare
  v_timezone text;
  v_window record;
  v_current jsonb;
  v_observed_at timestamptz;
  v_observations jsonb;
  v_receipt jsonb;
  v_same_window boolean;
begin
  -- The cursor trigger already updates this class row before the runner hook.
  -- Lock it when reading the prior receipt to serialize window rollover.
  select
    nullif(btrim(settings.stock_market_window ->> 'timezone'), ''),
    runtime.listing_period_observation
  into v_timezone, v_current
  from private.stock_market_runtime_state as runtime
  join public.game_sessions as game on game.id = runtime.game_session_id
  join public.game_settings as settings on settings.game_session_id = game.id
  where runtime.game_session_id = p_game_session_id
    and runtime.current_tick_index = p_tick_index
    and runtime.runtime_mode = 'active'
    and game.status = 'active'
    and game.lifecycle_state = 'active'
    and game.provisioning_status = 'ready'
    and game.license_expired_at is null
    and exists (
      select 1
      from public.entitlements as entitlement
      where entitlement.game_session_id = game.id
        and entitlement.status = 'active'
        and (entitlement.license_expires_at is null or entitlement.license_expires_at > p_recorded_at)
    )
    and exists (select 1 from pg_catalog.pg_timezone_names as zone
      where zone.name = nullif(btrim(settings.stock_market_window ->> 'timezone'), ''))
  for update of runtime;

  if not found then
    return;
  end if;

  select hours.* into v_window
  from private.stock_market_listing_window_v1(v_timezone, p_recorded_at) as hours
  where p_recorded_at >= hours.opens_at and p_recorded_at < hours.closes_at;
  if not found then
    return;
  end if;

  v_same_window := v_current is not null
    and (v_current ->> 'opensAt')::timestamptz = v_window.opens_at
    and (v_current ->> 'closesAt')::timestamptz = v_window.closes_at
    and v_current ->> 'timezone' = v_timezone;
  if v_current is not null and (
    (v_current ->> 'tickIndex')::integer >= p_tick_index
    or (v_current ->> 'recordedAt')::timestamptz > p_recorded_at
    or (not v_same_window and (v_current ->> 'closesAt')::timestamptz > v_window.opens_at)
  ) then
    return;
  end if;

  -- Use only this apply's persisted tick rows. Price precision and currency
  -- come from the existing tick and immutable runtime listing respectively.
  select min(tick.created_at), jsonb_agg(jsonb_build_object(
    'assetId', tick.stock_asset_id,
    'priceDecimal', tick.price::text,
    'listingCurrencyCode', asset.listing_currency_code
  ) order by tick.stock_asset_id)
  into v_observed_at, v_observations
  from jsonb_to_recordset(p_tick_rows) as incoming(stock_asset_id uuid)
  join public.stock_price_ticks as tick
    on tick.game_session_id = p_game_session_id
    and tick.stock_asset_id = incoming.stock_asset_id
    and tick.tick_index = p_tick_index
  join public.game_session_stock_assets as asset
    on asset.game_session_id = tick.game_session_id
    and asset.id = tick.stock_asset_id
  having count(*) = jsonb_array_length(p_tick_rows)
    and min(tick.created_at) = max(tick.created_at)
    and min(tick.created_at) >= v_window.opens_at
    and min(tick.created_at) <= p_recorded_at;

  if v_observations is null then
    return;
  end if;

  v_receipt := jsonb_build_object(
    'calendar', 'class_weekdays_0800_to_1700_v1',
    'tradingDay', v_window.trading_day,
    'timezone', v_timezone,
    'opensAt', v_window.opens_at,
    'closesAt', v_window.closes_at,
    'tickIndex', p_tick_index,
    'observedAt', v_observed_at,
    'recordedAt', p_recorded_at,
    'observations', v_observations
  );

  update private.stock_market_runtime_state as runtime
  set listing_period_observation = v_receipt,
      previous_recorded_listing_period_observation = case when v_same_window
        then runtime.previous_recorded_listing_period_observation else v_current end
  where runtime.game_session_id = p_game_session_id;
end;
$function$;

revoke all on function private.record_stock_market_listing_period_observation_v1(uuid, integer, jsonb, timestamptz)
from public, anon, authenticated, service_role;

-- Keep the existing atomic tick, registered archive ownership and checkpoint.
do $migration$
declare
  v_definition text := pg_get_functiondef('public.apply_stock_market_runner_tick(uuid,integer,jsonb,jsonb)'::regprocedure);
  v_boundary text := '  perform public.maybe_capture_stock_market_checkpoint_v3(';
begin
  if strpos(v_definition, v_boundary) = 0 then
    raise exception 'STOCK_RUNNER_LISTING_PERIOD_BOUNDARY_NOT_FOUND';
  end if;
  execute replace(v_definition, v_boundary,
    '  perform private.record_stock_market_listing_period_observation_v1('
    || 'p_game_session_id, p_tick_index, p_tick_rows, clock_timestamp());' || chr(10) || chr(10)
    || v_boundary);
end;
$migration$;

comment on column private.stock_market_runtime_state.listing_period_observation is
  'Latest committed runner observation in a materialized class market window. A receipt does not certify a completed period or its closing price.';
comment on column private.stock_market_runtime_state.previous_recorded_listing_period_observation is
  'Latest retained observation from the preceding evidenced window. One or more calendar windows may have had no admitted observation.';

commit;
