begin;

create function private.market_bulletin_reference_v1(p_game_session_id uuid, p_event_id uuid)
returns text
language sql
immutable
strict
parallel safe
security invoker
set search_path = ''
as $function$
  select 'mnb_' || encode(sha256(convert_to(
    'econovaria:market-bulletin:v1:' || p_game_session_id::text || ':' || p_event_id::text, 'UTF8'
  )), 'hex');
$function$;

revoke all on function private.market_bulletin_reference_v1(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.market_bulletin_reference_v1(uuid, uuid) to service_role;

create index stock_market_events_public_bulletin_ref_idx
  on public.stock_market_events (
    game_session_id, private.market_bulletin_reference_v1(game_session_id, id), created_tick
  )
  where visibility = 'public' and is_active;

create function private.trim_story_market_bulletin_text_v1(p_value text)
returns text
language sql
immutable
strict
parallel safe
security invoker
set search_path = ''
as $function$
  -- ECMAScript String.trim's whitespace and line terminators.
  select btrim(p_value, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
$function$;

revoke all on function private.trim_story_market_bulletin_text_v1(text)
  from public, anon, authenticated, service_role;
grant execute on function private.trim_story_market_bulletin_text_v1(text) to service_role;

create function public.read_public_market_bulletin_cursor_v1(
  p_game_session_id uuid,
  p_bulletin_ref text,
  p_created_tick bigint
)
returns text
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  v_shock_ids text[];
begin
  if p_game_session_id is null
      or p_bulletin_ref is null or p_bulletin_ref !~ '^mnb_[a-f0-9]{64}$'
      or p_created_tick is null or p_created_tick not between 0 and 9007199254740991
  then
    raise exception 'PUBLIC_MARKET_BULLETIN_CURSOR_INVALID' using errcode = '22023';
  end if;

  select array_agg(candidate.shock_id) into v_shock_ids
  from (
    select event.shock_id
    from public.stock_market_events as event
    where event.game_session_id = p_game_session_id
      and event.visibility = 'public'
      and event.is_active
      and event.created_tick = p_created_tick
      and private.market_bulletin_reference_v1(event.game_session_id, event.id) = p_bulletin_ref
    limit 2
  ) as candidate;

  return case when cardinality(v_shock_ids) = 1 then v_shock_ids[1] end;
end;
$function$;

revoke all on function public.read_public_market_bulletin_cursor_v1(uuid, text, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.read_public_market_bulletin_cursor_v1(uuid, text, bigint) to service_role;

comment on function public.read_public_market_bulletin_cursor_v1(uuid, text, bigint) is
  'Resolves a public bulletin page boundary to the internal sort key for the trusted scoped reader.';

create function public.read_story_market_bulletin_chronicle_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_delivery_ref text,
  p_limit integer,
  p_before_posted_at timestamptz,
  p_before_receipt_ref text
)
returns table (
  receipt_id text,
  headline text,
  explanation text,
  posted_at text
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
      or num_nonnulls(p_before_posted_at, p_before_receipt_ref) not in (0, 2)
      or (p_before_posted_at is not null and (
        not isfinite(p_before_posted_at) or p_before_receipt_ref !~ '^mnb_[a-f0-9]{64}$'
      ))
  then
    raise exception 'STORY_MARKET_BULLETIN_CHRONICLE_REQUEST_INVALID' using errcode = '22023';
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
        and resolution.resolved_market_tick = claim.effective_market_tick
      where delivery.game_session_id = p_game_session_id
        and delivery.player_id = p_player_id
        and delivery.public_delivery_id = p_delivery_ref
        and notification.notification_type = 'story_cutscene'
        and notification.source_type = 'storyline_event'
    ), planned_effects as (
      select claim.game_session_id, claim.storyline_event_id, claim.effective_market_tick,
        claim.created_at as claim_started_at, claim.updated_at as claim_completed_at,
        effect.item,
        case when jsonb_typeof(effect.item->'effectIndex') = 'number'
            and effect.item->>'effectIndex' ~ '^(0|[1-9][0-9]{0,15})$'
          then (effect.item->>'effectIndex')::bigint
        end as effect_index,
        key.shock_key,
        count(*) over (partition by claim.id, effect.item->'effectIndex') as same_index_count,
        count(*) filter (where effect.item #> '{effect,type}' = '"market_news_post"'::jsonb)
          over (partition by claim.id, key.shock_key) as same_news_key_count
      from scoped_claim as claim
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(claim.execution_plan->'effects') = 'array'
          then case when jsonb_array_length(claim.execution_plan->'effects') between 1 and 5000
            then claim.execution_plan->'effects' else '[]'::jsonb end
          else '[]'::jsonb end
      ) as effect(item)
      cross join lateral (
        select private.trim_story_market_bulletin_text_v1(effect.item #>> '{effect,payload,shockKey}') as shock_key
      ) as key
    ), planned_bulletins as (
      select effect.*,
        'story_market_news:' || effect.game_session_id::text || ':' || effect.storyline_event_id::text ||
          ':' || effect.shock_key as raw_key,
        private.trim_story_market_bulletin_text_v1(effect.item #>> '{effect,payload,headline}') as authored_headline,
        private.trim_story_market_bulletin_text_v1(effect.item #>> '{effect,payload,explanation}') as authored_explanation
      from planned_effects as effect
      where effect.item->'playerId' = 'null'::jsonb
        and effect.item #> '{effect,type}' = '"market_news_post"'::jsonb
        and effect.effect_index between 0 and 9007199254740991
        and effect.effect_index % 2 = 0
        and effect.same_index_count = 1
        and effect.same_news_key_count = 1
        and jsonb_typeof(effect.item #> '{effect,payload,shockKey}') = 'string'
        and jsonb_typeof(effect.item #> '{effect,payload,headline}') = 'string'
        and jsonb_typeof(effect.item #> '{effect,payload,explanation}') = 'string'
        and effect.shock_key <> ''
    )
    select reference.public_ref, event.headline, event.explanation,
      to_char(event.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
    from planned_bulletins as planned
    cross join lateral (
      select case when planned.raw_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
        then planned.raw_key
        else 'story_market_news:' || encode(sha256(convert_to(planned.raw_key, 'UTF8')), 'hex')
      end as canonical_key
    ) as identifier
    join public.stock_market_events as event
      on event.game_session_id = planned.game_session_id
      and (
        event.shock_id = identifier.canonical_key
        -- The earlier Story writer stored the same composed raw key without a length bound.
        or (event.shock_id = planned.raw_key and length(planned.raw_key) > 128
          and planned.raw_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]+$')
      )
    cross join lateral (
      select private.market_bulletin_reference_v1(event.game_session_id, event.id) as public_ref
    ) as reference
    where event.visibility = 'public'
      and event.is_active
      and event.source = 'system'
      and event.metadata->'sourceType' = '"story_event"'::jsonb
      and event.metadata->'sourceStorylineEventId' = to_jsonb(planned.storyline_event_id::text)
      and event.metadata->'storyShockKey' = to_jsonb(planned.shock_key)
      and event.created_tick::bigint = planned.effective_market_tick::bigint + 1
      and isfinite(event.created_at)
      and event.created_at between planned.claim_started_at and planned.claim_completed_at
      and event.headline = planned.authored_headline
      and event.explanation = planned.authored_explanation
      -- Neither spelling wins when both exist, even if one twin fails public or owner checks.
      and not exists (
        select 1 from public.stock_market_events as twin
        where twin.game_session_id = planned.game_session_id and twin.id <> event.id
          and twin.shock_id in (identifier.canonical_key, planned.raw_key)
      )
      and (
        p_before_posted_at is null
        or (event.created_at, reference.public_ref) < (p_before_posted_at, p_before_receipt_ref)
      )
    order by event.created_at desc, reference.public_ref desc
    limit p_limit;
end;
$function$;

revoke all on function public.read_story_market_bulletin_chronicle_v1(uuid, uuid, text, integer, timestamptz, text)
  from public, anon, authenticated, service_role;
grant execute on function public.read_story_market_bulletin_chronicle_v1(uuid, uuid, text, integer, timestamptz, text)
  to service_role;

comment on function public.read_story_market_bulletin_chronicle_v1(uuid, uuid, text, integer, timestamptz, text) is
  'Reads exact public bulletins posted by the completed Story delivered to this scoped player.';

commit;
