begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- The journey foreign key is by quote ID. Inspect all linked rows so an
-- ambiguous or mismatched journey cannot be mistaken for no departure.
create index player_travel_journeys_quote_id_idx
  on public.player_travel_journeys (quote_id);

create function public.close_expired_player_travel_quote_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_quote_public_id text
)
returns text
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  v_quote public.player_travel_quotes%rowtype;
  v_journey_count integer;
  v_matching_journey_count integer;
begin
  if p_game_session_id is null
    or p_player_id is null
    or coalesce(p_quote_public_id, '') !~ '^trq_[0-9a-f]{32}$'
  then
    return 'unresolved';
  end if;

  -- Match departure's lock order. A departure already holding the Player
  -- lock must commit or roll back before this command can decide the quote.
  perform 1
  from public.players as player_row
  join public.game_sessions as game_row on game_row.id = player_row.game_session_id
  where player_row.game_session_id = p_game_session_id
    and player_row.id = p_player_id
    and player_row.status = 'active'
    and game_row.status = 'active'
  for update of player_row;

  if not found then
    return 'unresolved';
  end if;

  select quote_row.* into v_quote
  from public.player_travel_quotes as quote_row
  where quote_row.game_session_id = p_game_session_id
    and quote_row.player_id = p_player_id
    and quote_row.public_id = p_quote_public_id
  for update;

  if not found then
    return 'unresolved';
  end if;

  select count(*), count(*) filter (where
    journey.game_session_id = p_game_session_id
    and journey.player_id = p_player_id
    and journey.from_location_id = v_quote.from_location_id
    and journey.to_location_id = v_quote.to_location_id
    and journey.currency_code = v_quote.currency_code
    and journey.total_cost_minor = v_quote.total_cost_minor
    and journey.total_duration_minutes = v_quote.total_duration_minutes
    and journey.departed_at = v_quote.consumed_at
    and journey.arrival_at = journey.departed_at + make_interval(mins => v_quote.total_duration_minutes)
    and (journey.total_cost_minor = 0 or journey.ledger_entry_id is not null)
    and (
      (journey.status = 'in_transit' and journey.completed_at is null)
      or (journey.status = 'completed' and journey.completed_at >= journey.arrival_at)
    )
  ) into v_journey_count, v_matching_journey_count
  from (
    select journey_row.*
    from public.player_travel_journeys as journey_row
    where journey_row.quote_id = v_quote.id
    limit 2
  ) as journey;

  if v_quote.status = 'consumed' and v_journey_count = 1 and v_matching_journey_count = 1 then
    return 'committed';
  end if;

  if v_journey_count <> 0 or v_quote.status = 'consumed' or v_quote.consumed_at is not null then
    return 'unresolved';
  end if;

  if v_quote.status = 'expired' then
    return 'expired';
  end if;

  if v_quote.status <> 'created' or v_quote.expires_at > clock_timestamp() then
    return 'unresolved';
  end if;

  update public.player_travel_quotes as quote_row
  set status = 'expired'
  where quote_row.id = v_quote.id
    and quote_row.game_session_id = p_game_session_id
    and quote_row.player_id = p_player_id
    and quote_row.status = 'created';

  if found then
    return 'expired';
  end if;
  return 'unresolved';
end;
$function$;

revoke all on function public.close_expired_player_travel_quote_v1(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.close_expired_player_travel_quote_v1(uuid, uuid, text)
  to service_role;

commit;
