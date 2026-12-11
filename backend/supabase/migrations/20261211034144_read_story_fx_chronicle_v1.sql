begin;

create function public.read_story_fx_chronicle_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_delivery_ref text,
  p_limit integer,
  p_before_eligible_at timestamptz,
  p_before_receipt_ref text
)
returns table (
  receipt_id text,
  authorized_at text,
  eligible_at text,
  currency_codes text[],
  fixing_ref text,
  fixing_effective_at text,
  fixing_local_date text,
  fixing_time_zone text
)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
begin
  if p_game_session_id is null or p_player_id is null
    or p_delivery_ref is null or p_delivery_ref !~ '^ndl_[a-f0-9]{32}$'
    or p_limit is null or p_limit not between 1 and 51
    or num_nonnulls(p_before_eligible_at, p_before_receipt_ref) not in (0, 2)
    or (p_before_eligible_at is not null and (
      not isfinite(p_before_eligible_at) or p_before_receipt_ref !~ '^fxs_[a-f0-9]{32}$'
    ))
  then
    raise exception 'STORY_FX_CHRONICLE_REQUEST_INVALID' using errcode = '22023';
  end if;

  return query
    with scoped_claim as (
      select claim.*
      from public.notification_deliveries as delivery
      join public.notifications as notification
        on notification.id = delivery.notification_id
        and notification.game_session_id = delivery.game_session_id
      join public.story_event_execution_claims as claim
        on claim.game_session_id = notification.game_session_id
        and claim.storyline_event_id = case
          when notification.source_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
          then notification.source_id::uuid
        end
        and claim.status = 'completed'
        and claim.effective_at = notification.published_at
        and claim.effective_at = delivery.delivered_at
        and claim.execution_plan->'version' = '1'::jsonb
        and jsonb_typeof(claim.execution_plan->'notificationPlayerIds') = 'array'
        and claim.execution_plan->'notificationPlayerIds' @> jsonb_build_array(delivery.player_id::text)
      join public.story_event_resolutions as resolution
        on resolution.id = claim.completed_resolution_id
        and resolution.game_session_id = claim.game_session_id
        and resolution.storyline_event_id = claim.storyline_event_id
        and resolution.status = 'resolved'
        and resolution.resolved_at = claim.effective_at
      where delivery.game_session_id = p_game_session_id
        and delivery.player_id = p_player_id
        and delivery.public_delivery_id = p_delivery_ref
        and notification.notification_type = 'story_cutscene'
        and notification.source_type = 'storyline_event'
    ), planned_commands as (
      select claim.game_session_id, claim.storyline_event_id, claim.effective_at,
        claim.created_at, claim.updated_at,
        case when jsonb_typeof(effect.item->'effectIndex') = 'number'
            and effect.item->>'effectIndex' ~ '^(0|[1-9][0-9]{0,15})$'
          then (effect.item->>'effectIndex')::bigint
        end as effect_index,
        effect.item->'playerId' as target,
        effect.item->'effect'->'type' as effect_type,
        effect.item #> '{effect,payload,adjustmentsBasisPoints}' as adjustments,
        count(*) over (partition by claim.id, effect.item->'effectIndex') as same_index_count
      from scoped_claim as claim
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(claim.execution_plan->'effects') = 'array'
          then case when jsonb_array_length(claim.execution_plan->'effects') between 1 and 5000
            then claim.execution_plan->'effects' else '[]'::jsonb end
          else '[]'::jsonb end
      ) as effect(item)
    )
    select
      shock.public_key,
      to_char(shock.authorized_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      to_char(shock.eligible_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      currencies.codes,
      fixing.public_key,
      to_char(fixing.effective_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      to_char(fixing.fixing_local_date, 'YYYY-MM-DD'),
      fixing.game_timezone
    from planned_commands as command
    join public.fx_story_shock_authorizations as shock
      on shock.game_session_id = command.game_session_id
      and shock.command_key = 'story_fx:' || command.storyline_event_id::text || ':' || command.effect_index::text
      and shock.eligible_at = command.effective_at
      -- Reacquiring a failed lease keeps this original claim creation time.
      and shock.authorized_at between command.created_at and command.updated_at
      and isfinite(shock.authorized_at)
      and isfinite(shock.eligible_at)
      and shock.adjustments_basis_points = command.adjustments
    cross join lateral (
      select array_agg(adjustment.key order by adjustment.key collate "C") filter (
        where adjustment.key <> 'ECO' and adjustment.value <> '0'::jsonb
      ) as codes,
      bool_and(case when jsonb_typeof(adjustment.value) = 'number'
        then adjustment.key in ('ECO','NRC','YRC','THD','SLV','ELD','VAL','LUM','SYN','XAL','DRV')
          and adjustment.value::numeric between -1500 and 1500
          and adjustment.value::numeric = trunc(adjustment.value::numeric)
          and (adjustment.key <> 'ECO' or adjustment.value = '0'::jsonb)
        else false end) as valid
      from jsonb_each(shock.adjustments_basis_points) as adjustment
    ) as currencies
    -- Detect a consumption even when it fails qualified fixing lineage.
    left join public.fx_fixing_story_shocks as consumption
      on consumption.shock_authorization_id = shock.id
    left join public.fx_fixings as fixing
      on fixing.id = consumption.fixing_id
      and fixing.game_session_id = consumption.game_session_id
      and fixing.game_session_id = shock.game_session_id
      and consumption.adjustments_basis_points = shock.adjustments_basis_points
      and fixing.fixing_kind = 'daily'
      and fixing.source_kind = 'daily_engine'
      and fixing.effective_at >= greatest(shock.eligible_at, shock.authorized_at)
      and fixing.calculated_at >= fixing.effective_at
      and isfinite(fixing.effective_at)
      and isfinite(fixing.calculated_at)
      and isfinite(fixing.fixing_local_date)
      and case when exists (
        select 1 from pg_catalog.pg_timezone_names as zone where zone.name = fixing.game_timezone
      ) then (fixing.effective_at at time zone fixing.game_timezone)::date = fixing.fixing_local_date
        else false end
    where command.effect_type = '"currency_volatility"'::jsonb
      and command.target = 'null'::jsonb
      and command.effect_index between 0 and 9007199254740991
      and command.effect_index % 2 = 0
      and command.same_index_count = 1
      and currencies.valid
      and cardinality(currencies.codes) > 0
      and (consumption.shock_authorization_id is null or fixing.id is not null)
      and (
        p_before_eligible_at is null
        or (shock.eligible_at, shock.public_key) < (p_before_eligible_at, p_before_receipt_ref)
      )
    order by shock.eligible_at desc, shock.public_key desc
    limit p_limit;
end;
$function$;

revoke all on function public.read_story_fx_chronicle_v1(uuid, uuid, text, integer, timestamptz, text)
  from public, anon, authenticated, service_role;
grant execute on function public.read_story_fx_chronicle_v1(uuid, uuid, text, integer, timestamptz, text)
  to service_role;

comment on function public.read_story_fx_chronicle_v1(uuid, uuid, text, integer, timestamptz, text) is
  'Returns canonical FX shock authorization and qualifying immutable fixing inclusion for an exact scoped Story delivery.';

commit;
