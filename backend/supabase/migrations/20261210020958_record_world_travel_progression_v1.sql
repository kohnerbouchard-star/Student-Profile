begin;

create or replace function public.complete_player_travel_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_journey_public_id text,
  p_effective_at timestamptz
)
returns table (
  journey_id text,
  current_location_id text,
  status text,
  completed_at timestamptz,
  travel_state_revision bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_journey public.player_travel_journeys%rowtype;
  v_state public.player_travel_states%rowtype;
begin
  if p_game_session_id is null
    or p_player_id is null
    or p_journey_public_id !~ '^trj_[0-9a-f]{32}$'
    or p_effective_at is null
  then
    raise exception 'TRAVEL_COMPLETION_REQUEST_INVALID' using errcode = 'P0001';
  end if;

  select journey_row.* into v_journey
  from public.player_travel_journeys as journey_row
  where journey_row.game_session_id = p_game_session_id
    and journey_row.player_id = p_player_id
    and journey_row.public_id = p_journey_public_id
  for update;

  if not found then
    raise exception 'TRAVEL_JOURNEY_NOT_FOUND' using errcode = 'P0001';
  end if;

  select state_row.* into v_state
  from public.player_travel_states as state_row
  where state_row.game_session_id = p_game_session_id
    and state_row.player_id = p_player_id
  for update;

  if not found then
    raise exception 'TRAVEL_STATE_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_journey.status = 'completed' then
    return query select
      v_journey.public_id,
      v_state.current_location_id,
      v_journey.status,
      v_journey.completed_at,
      v_state.revision;
    return;
  end if;

  if p_effective_at < v_journey.arrival_at then
    raise exception 'TRAVEL_NOT_ARRIVED' using errcode = 'P0001';
  end if;
  if v_state.active_journey_id is distinct from v_journey.id then
    raise exception 'TRAVEL_STATE_CONFLICT' using errcode = '40001';
  end if;

  update public.player_travel_journeys
  set status = 'completed', completed_at = p_effective_at
  where id = v_journey.id
  returning * into v_journey;

  update public.player_travel_states
  set current_location_id = v_journey.to_location_id,
      status = 'available',
      active_journey_id = null,
      arrival_at = null,
      revision = revision + 1
  where id = v_state.id
  returning * into v_state;

  -- Only the first committed completion reaches the award. Use the
  -- persisted journey identity and timestamp so retries cannot award again.
  perform public.record_progression_integration_event_v1(
    v_journey.game_session_id,
    v_journey.player_id,
    'world',
    'world.travel.completed',
    v_journey.public_id,
    'world-travel:' || v_journey.public_id,
    v_journey.completed_at
  );

  return query select
    v_journey.public_id,
    v_state.current_location_id,
    v_journey.status,
    v_journey.completed_at,
    v_state.revision;
end;
$function$;

commit;
