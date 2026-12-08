begin;

create index country_economic_snapshots_player_latest_idx
on public.country_economic_snapshots (
  game_session_id, country_profile_id, effective_at desc, snapshot_sequence desc
);

create function public.list_latest_player_country_state_snapshots_v1(
  p_game_session_id uuid,
  p_effective_at timestamptz
)
returns table (
  game_session_id uuid,
  country_profile_id uuid,
  snapshot_sequence integer,
  effective_at timestamptz,
  gdp_growth_rate numeric,
  inflation_rate numeric,
  unemployment_rate numeric,
  interest_rate numeric,
  consumer_confidence_index numeric,
  business_confidence_index numeric,
  exchange_rate_index numeric,
  market_risk_index numeric,
  political_stability_index numeric
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select snapshot.game_session_id, snapshot.country_profile_id,
         snapshot.snapshot_sequence, snapshot.effective_at,
         snapshot.gdp_growth_rate, snapshot.inflation_rate,
         snapshot.unemployment_rate, snapshot.interest_rate,
         snapshot.consumer_confidence_index, snapshot.business_confidence_index,
         snapshot.exchange_rate_index, snapshot.market_risk_index,
         snapshot.political_stability_index
  from public.country_profiles as profile
  cross join lateral (
    select history.*
    from public.country_economic_snapshots as history
    where history.game_session_id = p_game_session_id
      and history.country_profile_id = profile.id
      and history.effective_at <= p_effective_at
    order by history.effective_at desc, history.snapshot_sequence desc
    limit 1
  ) as snapshot
  where profile.status = 'active'
  order by profile.id
  -- Return one extra row so the repository can reject an oversized collection.
  limit 51;
$function$;

revoke all on function public.list_latest_player_country_state_snapshots_v1(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.list_latest_player_country_state_snapshots_v1(uuid, timestamptz)
  to service_role;

comment on function public.list_latest_player_country_state_snapshots_v1(uuid, timestamptz) is
  'Service-only country collection projection for the authenticated game and effective-time cutoff.';

commit;
