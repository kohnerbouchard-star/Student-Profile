begin;

set local lock_timeout = '5s';

-- Reuse the class-owned archive row and its registered purge lifecycle.
-- A row with the archive defaults still describes no archived ticks.
alter table private.stock_tick_archive_state
  add column observation_revision bigint not null default 0 check (observation_revision >= 0),
  add column observation_xact_id xid8,
  add constraint stock_tick_archive_state_observation_revision_valid check (
    (observation_revision = 0) = (observation_xact_id is null)
  );

-- A transition trigger records only the classes touched by this transaction.
-- The deferred owner consumes this row within the same transaction. Keeping a
-- single row per transaction allows all class locks to be acquired in order.
create table private.stock_observation_revision_touches (
  observation_xact_id xid8 primary key,
  affected_classes uuid[] not null
);
alter table private.stock_observation_revision_touches enable row level security;
revoke all on table private.stock_observation_revision_touches
  from public, anon, authenticated, service_role;

create function private.queue_stock_observation_revision_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_classes uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct observation.game_session_id)
      into v_classes
    from new_observations as observation
    where case when tg_table_name = 'stock_price_candles'
      then to_jsonb(observation)->>'timeframe' = '5m' else true end;
  elsif tg_op = 'UPDATE' then
    select array_agg(affected.game_session_id)
      into v_classes
    from (
      select observation.game_session_id from old_observations as observation
      where case when tg_table_name = 'stock_price_candles'
        then to_jsonb(observation)->>'timeframe' = '5m' else true end
      union
      select observation.game_session_id from new_observations as observation
      where case when tg_table_name = 'stock_price_candles'
        then to_jsonb(observation)->>'timeframe' = '5m' else true end
    ) as affected;
  elsif tg_op = 'DELETE' then
    select array_agg(affected.game_session_id)
      into v_classes
    from (
      select distinct observation.game_session_id from old_observations as observation
      where case when tg_table_name = 'stock_price_candles'
        then to_jsonb(observation)->>'timeframe' = '5m' else true end
    ) as affected
    where not private.is_game_data_purge_delete_authorized_v1(
      affected.game_session_id, tg_table_schema, tg_table_name
    );
  end if;

  if v_classes is null then
    return null;
  end if;

  insert into private.stock_observation_revision_touches as queued (
    observation_xact_id, affected_classes
  )
  values (pg_current_xact_id(), v_classes)
  on conflict (observation_xact_id) do update
  set affected_classes = array(
    select distinct unnest(queued.affected_classes || excluded.affected_classes)
  );

  return null;
end;
$function$;

revoke all on function private.queue_stock_observation_revision_v1()
  from public, anon, authenticated, service_role;

create function private.commit_stock_observation_revision_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_classes uuid[];
begin
  delete from private.stock_observation_revision_touches as queued
  where queued.observation_xact_id = new.observation_xact_id
  returning queued.affected_classes into v_classes;

  -- Acquire class locks after observation writes. In particular, retention
  -- can finish its hourly delete before contending with a verified archive.
  insert into private.stock_tick_archive_state as class_state (
    game_session_id, observation_revision, observation_xact_id
  )
  select game.id, 1, new.observation_xact_id
  from public.game_sessions as game
  where game.id = any(v_classes)
  order by game.id
  on conflict (game_session_id) do update
  set observation_revision = class_state.observation_revision + 1,
      observation_xact_id = excluded.observation_xact_id
  where class_state.observation_xact_id is distinct from excluded.observation_xact_id;

  return null;
end;
$function$;

revoke all on function private.commit_stock_observation_revision_v1()
  from public, anon, authenticated, service_role;

create constraint trigger commit_stock_observation_revision_v1
  after insert on private.stock_observation_revision_touches
  deferrable initially deferred for each row
  execute function private.commit_stock_observation_revision_v1();

create trigger queue_stock_asset_observation_revision_insert_v1
  after insert on public.game_session_stock_assets
  referencing new table as new_observations
  for each statement execute function private.queue_stock_observation_revision_v1();
create trigger queue_stock_asset_observation_revision_update_v1
  after update on public.game_session_stock_assets
  referencing old table as old_observations new table as new_observations
  for each statement execute function private.queue_stock_observation_revision_v1();
create trigger queue_stock_asset_observation_revision_delete_v1
  after delete on public.game_session_stock_assets
  referencing old table as old_observations
  for each statement execute function private.queue_stock_observation_revision_v1();

create trigger queue_stock_tick_observation_revision_insert_v1
  after insert on public.stock_price_ticks
  referencing new table as new_observations
  for each statement execute function private.queue_stock_observation_revision_v1();
create trigger queue_stock_tick_observation_revision_update_v1
  after update on public.stock_price_ticks
  referencing old table as old_observations new table as new_observations
  for each statement execute function private.queue_stock_observation_revision_v1();
create trigger queue_stock_tick_observation_revision_delete_v1
  after delete on public.stock_price_ticks
  referencing old table as old_observations
  for each statement execute function private.queue_stock_observation_revision_v1();

create trigger queue_stock_candle_observation_revision_insert_v1
  after insert on public.stock_price_candles
  referencing new table as new_observations
  for each statement execute function private.queue_stock_observation_revision_v1();
create trigger queue_stock_candle_observation_revision_update_v1
  after update on public.stock_price_candles
  referencing old table as old_observations new table as new_observations
  for each statement execute function private.queue_stock_observation_revision_v1();
create trigger queue_stock_candle_observation_revision_delete_v1
  after delete on public.stock_price_candles
  referencing old table as old_observations
  for each statement execute function private.queue_stock_observation_revision_v1();

create function public.read_stock_observation_revision_v1(p_game_session_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(class_state.observation_revision, 0)::text
  from public.game_sessions as game
  left join private.stock_tick_archive_state as class_state on class_state.game_session_id = game.id
  where game.id = p_game_session_id and game.status = 'active'
$function$;

revoke all on function public.read_stock_observation_revision_v1(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.read_stock_observation_revision_v1(uuid) to service_role;

comment on function public.read_stock_observation_revision_v1(uuid) is
  'Exact class stock-observation revision for the service boundary. Read in the same database snapshot as observations to use it as a handover cursor.';

commit;
