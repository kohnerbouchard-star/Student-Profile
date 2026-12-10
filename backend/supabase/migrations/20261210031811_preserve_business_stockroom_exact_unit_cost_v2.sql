-- PostgreSQL JSONB keeps NUMERIC exact. Add text before the SDK parses JSON.
-- Keep the existing scoped RPC and the legacy numeric fields for older callers.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

create function public.read_owned_business_stockroom_snapshot_exact_v2(
  p_game_session_id uuid,
  p_player_id uuid
) returns jsonb
language sql stable security invoker
set search_path = pg_catalog, pg_temp
as $function$
  with snapshot as materialized (
    select public.read_owned_business_stockroom_snapshot_v2(p_game_session_id, p_player_id) as payload
  )
  select case when jsonb_typeof(payload -> 'items') = 'array' then
    jsonb_set(payload, '{items}', (
      select coalesce(jsonb_agg(
        item || jsonb_build_object('average_unit_cost_decimal', item ->> 'average_unit_cost')
        order by position
      ), '[]'::jsonb)
      from jsonb_array_elements(payload -> 'items') with ordinality as items(item, position)
    ), false)
  else payload end
  from snapshot;
$function$;

revoke all on function public.read_owned_business_stockroom_snapshot_exact_v2(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.read_owned_business_stockroom_snapshot_exact_v2(uuid, uuid) to service_role;

comment on function public.read_owned_business_stockroom_snapshot_exact_v2(uuid, uuid) is
  'Adds exact unit costs to the existing player-owned Stockroom snapshot.';

commit;
