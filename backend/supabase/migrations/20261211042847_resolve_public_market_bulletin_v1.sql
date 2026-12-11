begin;

create function public.resolve_public_market_bulletin_v1(
  p_game_session_id uuid,
  p_bulletin_ref text
)
returns uuid
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  v_event_ids uuid[];
begin
  if p_game_session_id is null
      or p_bulletin_ref is null or p_bulletin_ref !~ '^mnb_[a-f0-9]{64}$'
  then
    raise exception 'PUBLIC_MARKET_BULLETIN_REFERENCE_INVALID' using errcode = '22023';
  end if;

  select array_agg(candidate.id) into v_event_ids
  from (
    select event.id
    from public.stock_market_events as event
    where event.game_session_id = p_game_session_id
      and event.visibility = 'public'
      and event.is_active
      and private.market_bulletin_reference_v1(event.game_session_id, event.id) = p_bulletin_ref
    limit 2
  ) as candidate;

  return case when cardinality(v_event_ids) = 1 then v_event_ids[1] end;
end;
$function$;

revoke all on function public.resolve_public_market_bulletin_v1(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.resolve_public_market_bulletin_v1(uuid, text) to service_role;

comment on function public.resolve_public_market_bulletin_v1(uuid, text) is
  'Resolves one exact public active Market bulletin to an internal row ID for the scoped server projection.';

commit;
