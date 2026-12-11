begin;

alter table public.world_runtime_commands
  add column location_receipt jsonb,
  add constraint world_runtime_commands_location_receipt_check check (
    location_receipt is null or (
      command_kind = 'location_state'
      and jsonb_typeof(location_receipt) = 'object'
      and location_receipt->'version' is not distinct from '1'::jsonb
    )
  );

create index world_runtime_commands_location_claim_idx
  on public.world_runtime_commands (game_session_id, (location_receipt->>'storyClaimId'))
  where command_kind = 'location_state' and location_receipt is not null;

-- Restore the ledger's originally append-only service ACL after blanket public
-- grants. The owner RPC alone can insert snapshots; the purge owner is unchanged.
revoke insert, update, delete, truncate, references, trigger
  on table public.world_runtime_commands from service_role;
grant insert (id, game_session_id, command_key, command_kind, applied_revision, applied_at)
  on table public.world_runtime_commands to service_role;

comment on column public.world_runtime_commands.location_receipt is
  'Versioned location snapshots written atomically by the World location RPC. Historic commands have no snapshot.';

create function private.story_world_location_effect_matches_v1(
  p_plan jsonb,
  p_effect_index bigint,
  p_location_ids jsonb,
  p_availability text
)
returns boolean
language plpgsql
immutable
security invoker
set search_path = ''
as $function$
declare
  v_effect jsonb;
  v_plan_locations jsonb;
  v_candidates integer;
  v_location_count integer;
begin
  if p_plan->'version' is distinct from '1'::jsonb
    or jsonb_typeof(p_plan->'effects') is distinct from 'array'
    or p_effect_index is null or p_effect_index not between 0 and 9007199254740991
    or p_effect_index % 2 <> 0
    or jsonb_typeof(p_location_ids) is distinct from 'array'
    or p_availability is null or p_availability not in ('normal','shortage','conflict','closed')
  then
    return false;
  end if;
  if jsonb_array_length(p_plan->'effects') not between 1 and 5000 then
    return false;
  end if;

  select count(*), jsonb_agg(effect.item)->0 into v_candidates, v_effect
  from jsonb_array_elements(p_plan->'effects') as effect(item)
  where effect.item->'effectIndex' = to_jsonb(p_effect_index);

  v_plan_locations := v_effect #> '{effect,payload,locationIds}';
  if v_candidates <> 1
    or v_effect->'playerId' is distinct from 'null'::jsonb
    or v_effect #> '{effect,type}' is distinct from '"world_location_state_change"'::jsonb
    or v_effect #> '{effect,payload,availability}' is distinct from to_jsonb(p_availability)
    or jsonb_typeof(v_plan_locations) is distinct from 'array'
  then
    return false;
  end if;

  v_location_count := jsonb_array_length(v_plan_locations);
  return v_location_count between 1 and 100
    and jsonb_array_length(p_location_ids) = v_location_count
    and v_plan_locations @> p_location_ids
    and v_plan_locations <@ p_location_ids
    and (select count(distinct location.value)
      from jsonb_array_elements(v_plan_locations) as location
      where jsonb_typeof(location.value) = 'string' and location.value #>> '{}' ~ '^loc_[a-z0-9_]+$'
    ) = v_location_count;
end;
$function$;

revoke all on function private.story_world_location_effect_matches_v1(jsonb, bigint, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function private.story_world_location_effect_matches_v1(jsonb, bigint, jsonb, text)
  to service_role;

create or replace function public.apply_world_location_state_v1(
  p_game_session_id uuid,
  p_expected_revision bigint,
  p_command_key text,
  p_public_location_ids jsonb,
  p_availability text,
  p_applied_at timestamptz
)
returns table (
  command_outcome text,
  revision bigint,
  affected_locations integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_runtime public.world_runtime_instances%rowtype;
  v_affected integer;
  v_locations jsonb;
  v_story_claim_id uuid;
  v_story_effect_index bigint;
begin
  if p_game_session_id is null
    or p_expected_revision is null or p_expected_revision < 0
    or p_command_key !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
    or jsonb_typeof(p_public_location_ids) <> 'array'
    or jsonb_array_length(p_public_location_ids) not between 1 and 100
    or p_availability not in ('normal', 'shortage', 'conflict', 'closed')
    or p_applied_at is null
  then
    raise exception 'WORLD_LOCATION_COMMAND_INVALID' using errcode = 'P0001';
  end if;

  select runtime_row.* into v_runtime
  from public.world_runtime_instances as runtime_row
  join public.game_sessions as game_row on game_row.id = runtime_row.game_session_id
  where runtime_row.game_session_id = p_game_session_id
    and game_row.status in ('active', 'paused')
  for update of runtime_row;
  if not found then
    raise exception 'WORLD_RUNTIME_NOT_MUTABLE' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.world_runtime_commands as command_row
    where command_row.game_session_id = p_game_session_id
      and command_row.command_key = p_command_key
  ) then
    return query select 'replayed'::text, v_runtime.revision, 0;
    return;
  end if;
  if v_runtime.revision <> p_expected_revision then
    raise exception 'WORLD_RUNTIME_REVISION_CONFLICT' using errcode = '40001';
  end if;

  -- A later replay or newly created claim cannot turn an unbound command into a Story receipt.
  if p_command_key ~ '^story_location:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}:(0|[1-9][0-9]{0,15})$'
    and isfinite(p_applied_at)
  then
    v_story_effect_index := split_part(p_command_key, ':', 3)::bigint;
    select claim.id into v_story_claim_id
    from public.story_event_execution_claims as claim
    where claim.game_session_id = p_game_session_id
      and claim.storyline_event_id = split_part(p_command_key, ':', 2)::uuid
      and claim.status = 'executing'
      and claim.effective_at = p_applied_at
      and private.story_world_location_effect_matches_v1(
        claim.execution_plan, v_story_effect_index, p_public_location_ids, p_availability
      )
    for share of claim;
    if not found then
      v_story_effect_index := null;
    end if;
  end if;

  with updated_locations as (
    update public.world_location_states as location_row
    set availability = p_availability,
        revision = location_row.revision + 1,
        updated_at = p_applied_at
    where location_row.game_session_id = p_game_session_id
      and location_row.public_location_id in (select jsonb_array_elements_text(p_public_location_ids))
    returning location_row.id, location_row.public_location_id, location_row.display_name,
      location_row.availability, location_row.revision, location_row.updated_at
  )
  select count(*), jsonb_agg(
    jsonb_build_object(
      'receiptId', 'wlc_' || replace(gen_random_uuid()::text, '-', ''),
      'locationStateId', updated.id,
      'publicLocationId', updated.public_location_id,
      'locationName', updated.display_name,
      'availability', updated.availability,
      'revision', updated.revision,
      'appliedAt', to_char(updated.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
    ) order by updated.public_location_id
  )
  into v_affected, v_locations
  from updated_locations as updated;

  if v_affected <> jsonb_array_length(p_public_location_ids) then
    raise exception 'WORLD_LOCATION_COMMAND_UNKNOWN_LOCATION' using errcode = 'P0001';
  end if;

  update public.world_runtime_instances as runtime_row
  set revision = runtime_row.revision + 1
  where runtime_row.game_session_id = p_game_session_id
  returning runtime_row.* into v_runtime;

  insert into public.world_runtime_commands (
    game_session_id, command_key, command_kind, applied_revision, applied_at, location_receipt
  ) values (
    p_game_session_id, p_command_key, 'location_state', v_runtime.revision, p_applied_at,
    jsonb_build_object(
      'version', 1, 'storyClaimId', v_story_claim_id,
      'storyEffectIndex', v_story_effect_index, 'locations', v_locations
    )
  );

  return query select 'applied'::text, v_runtime.revision, v_affected;
end;
$function$;

create function public.read_story_location_chronicle_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_delivery_ref text,
  p_limit integer,
  p_before_applied_at timestamptz,
  p_before_receipt_ref text
)
returns table (
  receipt_id text,
  public_location_id text,
  location_name text,
  applied_availability text,
  applied_at text,
  effect_state text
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
    or num_nonnulls(p_before_applied_at, p_before_receipt_ref) not in (0, 2)
    or (p_before_applied_at is not null and (
      not isfinite(p_before_applied_at) or p_before_receipt_ref !~ '^wlc_[a-f0-9]{32}$'
    ))
  then
    raise exception 'STORY_LOCATION_CHRONICLE_REQUEST_INVALID' using errcode = '22023';
  end if;

  return query
    with scoped_commands as (
      select command.game_session_id, command.applied_at, claim.execution_plan,
        to_char(command.applied_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as applied_at_text,
        case when jsonb_typeof(command.location_receipt->'storyEffectIndex') = 'number'
            and command.location_receipt->>'storyEffectIndex' ~ '^(0|[1-9][0-9]{0,15})$'
          then (command.location_receipt->>'storyEffectIndex')::bigint
        end as effect_index,
        case when jsonb_typeof(command.location_receipt->'locations') = 'array'
          then case when jsonb_array_length(command.location_receipt->'locations') between 1 and 100
            then command.location_receipt->'locations' else '[]'::jsonb end
          else '[]'::jsonb end as locations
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
        and jsonb_typeof(claim.execution_plan->'notificationPlayerIds') = 'array'
        and claim.execution_plan->'notificationPlayerIds' @> jsonb_build_array(delivery.player_id::text)
      join public.story_event_resolutions as resolution
        on resolution.id = claim.completed_resolution_id
        and resolution.game_session_id = claim.game_session_id
        and resolution.storyline_event_id = claim.storyline_event_id
        and resolution.status = 'resolved'
        and resolution.resolved_at = claim.effective_at
      join public.world_runtime_commands as command
        on command.game_session_id = claim.game_session_id
        and command.command_kind = 'location_state'
        and command.location_receipt is not null
        and command.location_receipt->'version' = '1'::jsonb
        and command.location_receipt->>'storyClaimId' = claim.id::text
        and command.command_key = 'story_location:' || claim.storyline_event_id::text || ':' ||
          (command.location_receipt->>'storyEffectIndex')
        and command.applied_at = claim.effective_at
        and isfinite(command.applied_at)
      where delivery.game_session_id = p_game_session_id
        and delivery.player_id = p_player_id
        and delivery.public_delivery_id = p_delivery_ref
        and notification.notification_type = 'story_cutscene'
        and notification.source_type = 'storyline_event'
    )
    select
      item.value->>'receiptId',
      item.value->>'publicLocationId',
      item.value->>'locationName',
      item.value->>'availability',
      command.applied_at_text,
      case
        when live.revision > revision.local_revision then 'superseded'
        when live.revision = revision.local_revision
          and live.availability = item.value->>'availability'
          and live.updated_at = command.applied_at
        then 'current'
        else 'unknown'
      end
    from scoped_commands as command
    cross join lateral (
      select jsonb_agg(stored.value->'publicLocationId') as location_ids,
        min(stored.value->>'availability') as availability,
        count(distinct stored.value->>'receiptId') = count(*)
          and count(distinct stored.value->>'locationStateId') = count(*)
          and min(stored.value->>'availability') = max(stored.value->>'availability')
          and bool_and((
            jsonb_typeof(stored.value->'receiptId') = 'string'
            and stored.value->>'receiptId' ~ '^wlc_[a-f0-9]{32}$'
            and jsonb_typeof(stored.value->'locationStateId') = 'string'
            and stored.value->>'locationStateId' ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
            and jsonb_typeof(stored.value->'locationName') in ('null','string')
            and jsonb_typeof(stored.value->'appliedAt') = 'string'
            and stored.value->>'appliedAt' = command.applied_at_text
            and jsonb_typeof(stored.value->'availability') = 'string'
            and case when jsonb_typeof(stored.value->'revision') = 'number'
              then stored.value->>'revision' ~ '^[1-9][0-9]{0,18}$'
                and (stored.value->'revision')::numeric <= 9223372036854775807
              else false end
          ) is true) as valid
      from jsonb_array_elements(command.locations) as stored(value)
    ) as snapshot
    cross join lateral jsonb_array_elements(command.locations) as item(value)
    cross join lateral (
      select case when jsonb_typeof(item.value->'revision') = 'number'
        then (item.value->'revision')::numeric end as local_revision
    ) as revision
    left join public.world_location_states as live
      on live.game_session_id = command.game_session_id
      and live.public_location_id = item.value->>'publicLocationId'
      and live.id::text = item.value->>'locationStateId'
    where snapshot.valid
      and private.story_world_location_effect_matches_v1(
        command.execution_plan, command.effect_index, snapshot.location_ids, snapshot.availability
      )
      and (
        p_before_applied_at is null
        or (command.applied_at, item.value->>'receiptId') < (p_before_applied_at, p_before_receipt_ref)
      )
    order by command.applied_at desc, item.value->>'receiptId' desc
    limit p_limit;
end;
$function$;

revoke all on function public.read_story_location_chronicle_v1(uuid, uuid, text, integer, timestamptz, text)
  from public, anon, authenticated, service_role;
grant execute on function public.read_story_location_chronicle_v1(uuid, uuid, text, integer, timestamptz, text)
  to service_role;

comment on function public.read_story_location_chronicle_v1(uuid, uuid, text, integer, timestamptz, text) is
  'Returns exact recorded class location terms and latest checked effect state for a scoped Story delivery.';

commit;
