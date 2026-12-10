-- Run against a fresh disposable stack after replaying the Travel XP migration.
-- The fixtures seed settled departures and call the normal arrival RPC.
begin;
set local time zone 'UTC';

do $travel_progression$
declare
  staff_id constant uuid := '7b070000-0000-4000-8000-000000000001';
  game_id constant uuid := '7b070000-0000-4000-8000-000000000010';
  other_game_id constant uuid := '7b070000-0000-4000-8000-000000000011';
  fixture_player_id constant uuid := '7b070000-0000-4000-8000-000000000020';
  other_player_id constant uuid := '7b070000-0000-4000-8000-000000000021';
  completed constant timestamptz := transaction_timestamp();
  origin text;
  destination text;
  quote_id uuid;
  journey_id uuid;
  journey_key text;
  result record;
  award public.progression_events%rowtype;
begin
  insert into public.staff_users (id, supabase_auth_user_id, email, display_name)
  values (staff_id, '7b070000-0000-4000-8000-000000000002', 'travel-progression@example.test', 'Travel XP Fixture');
  insert into public.game_sessions (id, owner_staff_user_id, name, lifecycle_state, status) values
    (game_id, staff_id, 'Travel XP fixture', 'active', 'active'),
    (other_game_id, staff_id, 'Travel XP scope control', 'active', 'active');
  insert into public.game_settings (game_session_id, difficulty_preset, stock_market_window)
  values (game_id, 'easy', '{"timezone":"UTC"}');
  insert into public.players (id, game_session_id, display_name, roster_label, status) values
    (fixture_player_id, game_id, 'Travel Player', 'TP-01', 'active'),
    (other_player_id, game_id, 'Other Player', 'TP-02', 'active');
  insert into public.world_location_states (game_session_id, public_location_id, country_id) values
    (game_id, 'loc_xp_fixture_a', 'fixture_country'), (game_id, 'loc_xp_fixture_b', 'fixture_country');
  insert into public.player_travel_states (game_session_id, player_id, current_location_id)
  values (game_id, fixture_player_id, 'loc_xp_fixture_a');

  if has_function_privilege('anon', 'public.complete_player_travel_v1(uuid,uuid,text,timestamptz)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.complete_player_travel_v1(uuid,uuid,text,timestamptz)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.complete_player_travel_v1(uuid,uuid,text,timestamptz)', 'EXECUTE')
  then raise exception 'Travel completion grants changed'; end if;

  for attempt in 1..11 loop
    select state.current_location_id into strict origin from public.player_travel_states as state
    where state.game_session_id = game_id and state.player_id = fixture_player_id;
    destination := case when origin = 'loc_xp_fixture_a' then 'loc_xp_fixture_b' else 'loc_xp_fixture_a' end;
    insert into public.player_travel_quotes (
      game_session_id, player_id, from_location_id, to_location_id, currency_code, total_cost_minor,
      total_duration_minutes, route_state_revision, legs, status, expires_at, consumed_at
    ) values (
      game_id, fixture_player_id, origin, destination, 'ECO', 100,
      1, 0, '[{"publicRouteId":"rte_xp_fixture","routeRevision":0}]', 'consumed', completed, completed - interval '2 minutes'
    ) returning id into strict quote_id;
    insert into public.player_travel_journeys as journey (
      game_session_id, player_id, quote_id, idempotency_key, from_location_id, to_location_id, currency_code,
      total_cost_minor, total_duration_minutes, departed_at, arrival_at
    ) values (game_id, fixture_player_id, quote_id, 'fixture-travel-' || attempt, origin, destination, 'ECO',
      100, 1, completed - interval '2 minutes', completed - interval '1 minute')
    returning journey.id, journey.public_id into strict journey_id, journey_key;
    update public.player_travel_states as state
    set status = 'in_transit', active_journey_id = journey_id, arrival_at = completed - interval '1 minute'
    where state.game_session_id = game_id and state.player_id = fixture_player_id;

    if attempt = 1 then
      begin
        perform public.complete_player_travel_v1(game_id, fixture_player_id, journey_key, completed - interval '2 minutes');
        raise exception 'Early travel completed';
      exception when raise_exception then
        if sqlerrm <> 'TRAVEL_NOT_ARRIVED' then raise; end if;
      end;
      begin
        perform public.complete_player_travel_v1(game_id, other_player_id, journey_key, completed);
        raise exception 'Wrong Player completed travel';
      exception when raise_exception then
        if sqlerrm <> 'TRAVEL_JOURNEY_NOT_FOUND' then raise; end if;
      end;
      begin
        perform public.complete_player_travel_v1(other_game_id, fixture_player_id, journey_key, completed);
        raise exception 'Wrong game completed travel';
      exception when raise_exception then
        if sqlerrm <> 'TRAVEL_JOURNEY_NOT_FOUND' then raise; end if;
      end;
      if exists (select 1 from public.progression_events where game_session_id = game_id) then
        raise exception 'Uncompleted travel awarded XP';
      end if;
    end if;

    if attempt = 10 then
      update public.game_sessions set lifecycle_state = 'paused', status = 'disabled', paused_at = completed where id = game_id;
      begin
        perform public.complete_player_travel_v1(game_id, fixture_player_id, journey_key, completed);
        raise exception 'Paused travel committed';
      exception when raise_exception then
        if sqlerrm <> 'GAME_SESSION_DISABLED' then raise; end if;
      end;
      if not exists (
        select 1 from public.player_travel_states as state
        where state.game_session_id = game_id and state.player_id = fixture_player_id
          and state.active_journey_id = journey_id and state.current_location_id = origin
      ) then raise exception 'Paused award failure changed World location'; end if;
      update public.game_sessions set lifecycle_state = 'active', status = 'active', paused_at = null where id = game_id;
    end if;

    if attempt = 11 then
      -- Force an existing ingress conflict. The expected award must fail
      -- after the journey/state updates and roll those updates back.
      perform public.record_progression_integration_event_v1(
        game_id, fixture_player_id, 'world', 'world.travel.completed',
        'fixture_conflicting_source', 'world-travel:' || journey_key, completed
      );
      begin
        perform public.complete_player_travel_v1(game_id, fixture_player_id, journey_key, completed);
        raise exception 'Conflicting award allowed travel to commit';
      exception when raise_exception then
        if sqlerrm <> 'PROGRESSION_IDEMPOTENCY_CONFLICT' then raise; end if;
      end;
      if not exists (
        select 1 from public.player_travel_journeys as journey
        join public.player_travel_states as state on state.game_session_id = journey.game_session_id
          and state.player_id = journey.player_id and state.active_journey_id = journey.id
        where journey.id = journey_id and journey.status = 'in_transit' and journey.completed_at is null
          and state.current_location_id = origin and state.status = 'in_transit' and state.revision = 10
      ) or exists (
        select 1 from public.progression_events as event where event.game_session_id = game_id
          and event.source_public_id = journey_key
      ) then raise exception 'Award failure left a partial travel or XP receipt'; end if;
      exit;
    end if;

    select * into strict result from public.complete_player_travel_v1(game_id, fixture_player_id, journey_key, completed);
    if result.journey_id <> journey_key or result.status <> 'completed'
      or result.current_location_id <> destination or result.completed_at is distinct from completed
      or result.travel_state_revision <> attempt
    then raise exception 'Wrong canonical travel receipt'; end if;

    select * into strict award from public.progression_events as event
    where event.game_session_id = game_id and event.player_id = fixture_player_id
      and event.source_domain = 'world' and event.source_event_type = 'world.travel.completed'
      and event.source_public_id = journey_key;
    if award.idempotency_key <> 'world-travel:' || journey_key or award.occurred_at is distinct from completed
      or award.experience_delta <> (case when attempt <= 8 then 40 else 0 end)
      or award.country_reputation_delta <> (case when attempt <= 8 then 2 else 0 end)
      or award.award_outcome <> (case when attempt <= 8 then 'applied' else 'capped' end)
    then raise exception 'Wrong travel XP/cap receipt'; end if;

    select * into strict result from public.complete_player_travel_v1(game_id, fixture_player_id, journey_key, completed + interval '1 minute');
    if result.completed_at is distinct from completed or result.travel_state_revision <> attempt
      or (select count(*) from public.progression_events as event where event.game_session_id = game_id) <> attempt
    then raise exception 'Lost-response replay changed the committed receipt'; end if;
  end loop;

  if (select profile.experience from public.player_progression_profiles as profile
      where profile.game_session_id = game_id and profile.player_id = fixture_player_id) is distinct from 320
    or exists (select 1 from public.progression_events as event where event.game_session_id = other_game_id
      or event.player_id = other_player_id)
  then raise exception 'Unexpected Player XP total or scope'; end if;
end;
$travel_progression$;

rollback;
select 'WORLD_TRAVEL_PROGRESSION_DATABASE_PASSED';
