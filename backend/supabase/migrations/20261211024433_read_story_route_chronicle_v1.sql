begin;

create table private.world_route_state_receipts (
  receipt_id text primary key default ('wrc_' || replace(gen_random_uuid()::text, '-', '')),
  receipt_version integer not null default 1 check (receipt_version = 1),
  game_session_id uuid not null,
  command_key text not null,
  route_state_id uuid not null,
  public_route_id text not null,
  from_location_id text not null,
  from_location_name text,
  to_location_id text not null,
  to_location_name text,
  route_revision bigint not null,
  applied_status text not null,
  reason text not null,
  cost_multiplier_basis_points integer not null,
  duration_multiplier_basis_points integer not null,
  applied_at timestamptz not null,
  story_claim_id uuid,
  story_effect_index bigint,
  constraint world_route_state_receipts_ref_check check (receipt_id ~ '^wrc_[a-f0-9]{32}$'),
  constraint world_route_state_receipts_story_binding_check
    check (num_nonnulls(story_claim_id, story_effect_index) in (0, 2)),
  constraint world_route_state_receipts_command_route_unique
    unique (game_session_id, command_key, public_route_id),
  constraint world_route_state_receipts_command_fk
    foreign key (game_session_id, command_key)
    references public.world_runtime_commands (game_session_id, command_key) on delete cascade
);

create index world_route_state_receipts_story_idx
  on private.world_route_state_receipts (game_session_id, story_claim_id, applied_at desc, receipt_id desc)
  where story_claim_id is not null;

alter table private.world_route_state_receipts enable row level security;

revoke all on table private.world_route_state_receipts from public, anon, authenticated, service_role;
grant select on table private.world_route_state_receipts to service_role;

comment on table private.world_route_state_receipts is
  'Versioned append-only route snapshots created by apply_world_route_state_v1. Legacy commands have no receipt.';

create function private.story_world_route_effect_matches_v1(
  p_plan jsonb,
  p_effect_index bigint,
  p_route_ids jsonb,
  p_status text,
  p_reason text,
  p_cost_basis_points integer,
  p_duration_basis_points integer
)
returns boolean
language plpgsql
immutable
security invoker
set search_path = ''
as $function$
declare
  v_effect jsonb;
  v_payload jsonb;
  v_candidates integer;
  v_route_count integer;
begin
  if p_plan->'version' is distinct from '1'::jsonb
    or jsonb_typeof(p_plan->'effects') is distinct from 'array'
    or p_effect_index is null or p_effect_index not between 0 and 9007199254740991
    or p_effect_index % 2 <> 0
    or jsonb_typeof(p_route_ids) is distinct from 'array'
  then
    return false;
  end if;
  if jsonb_array_length(p_plan->'effects') not between 1 and 5000 then
    return false;
  end if;

  select count(*), (jsonb_agg(item.value)->0)
  into v_candidates, v_effect
  from jsonb_array_elements(p_plan->'effects') as item
  where item.value->'effectIndex' = to_jsonb(p_effect_index);
  v_payload := v_effect->'effect'->'payload';
  if v_candidates <> 1
    or v_effect->'playerId' is distinct from 'null'::jsonb
    or v_effect->'effect'->'type' is distinct from '"world_route_state_change"'::jsonb
    or jsonb_typeof(v_payload->'routeIds') is distinct from 'array'
    or p_status is null or p_reason is null
    or p_cost_basis_points is null or p_duration_basis_points is null
    or v_payload->'status' is distinct from to_jsonb(p_status)
    or v_payload->'reason' is distinct from to_jsonb(p_reason)
    or v_payload->'costMultiplierBasisPoints' is distinct from to_jsonb(p_cost_basis_points)
    or v_payload->'durationMultiplierBasisPoints' is distinct from to_jsonb(p_duration_basis_points)
  then
    return false;
  end if;

  v_route_count := jsonb_array_length(v_payload->'routeIds');
  return v_route_count between 1 and 100
    and jsonb_array_length(p_route_ids) = v_route_count
    and v_payload->'routeIds' @> p_route_ids
    and v_payload->'routeIds' <@ p_route_ids
    and (select count(distinct route.value)
      from jsonb_array_elements(v_payload->'routeIds') as route
      where jsonb_typeof(route.value) = 'string' and route.value #>> '{}' ~ '^rte_[a-z0-9_]+$'
    ) = v_route_count;
end;
$function$;

revoke all on function private.story_world_route_effect_matches_v1(jsonb, bigint, jsonb, text, text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function private.story_world_route_effect_matches_v1(jsonb, bigint, jsonb, text, text, integer, integer)
  to service_role;

create or replace function public.apply_world_route_state_v1(
  p_game_session_id uuid,
  p_expected_revision bigint,
  p_command_key text,
  p_public_route_ids jsonb,
  p_status text,
  p_reason text,
  p_cost_multiplier_basis_points integer,
  p_duration_multiplier_basis_points integer,
  p_applied_at timestamptz
)
returns table (
  command_outcome text,
  revision bigint,
  affected_routes integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_runtime public.world_runtime_instances%rowtype;
  v_affected integer;
  v_story_claim_id uuid;
  v_story_effect_index bigint;
begin
  if p_game_session_id is null
    or p_expected_revision is null or p_expected_revision < 0
    or p_command_key !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
    or jsonb_typeof(p_public_route_ids) <> 'array'
    or jsonb_array_length(p_public_route_ids) not between 1 and 100
    or p_status not in ('open', 'restricted', 'closed')
    or p_reason not in ('normal', 'shortage', 'meridian_disruption', 'war', 'recovery')
    or p_cost_multiplier_basis_points not between 1000 and 50000
    or p_duration_multiplier_basis_points not between 1000 and 50000
    or p_applied_at is null
  then
    raise exception 'WORLD_ROUTE_COMMAND_INVALID' using errcode = 'P0001';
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

  -- Only Story's reserved command key and its frozen, executing authority can bind provenance.
  if p_command_key ~ '^story_route:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}:(0|[1-9][0-9]{0,15})$'
    and isfinite(p_applied_at)
  then
    v_story_effect_index := split_part(p_command_key, ':', 3)::bigint;
    select claim.id into v_story_claim_id
    from public.story_event_execution_claims as claim
    where claim.game_session_id = p_game_session_id
      and claim.storyline_event_id = split_part(p_command_key, ':', 2)::uuid
      and claim.status = 'executing'
      and claim.effective_at = p_applied_at
      and private.story_world_route_effect_matches_v1(
        claim.execution_plan, v_story_effect_index, p_public_route_ids, p_status, p_reason,
        p_cost_multiplier_basis_points, p_duration_multiplier_basis_points
      )
    for share of claim;
    if not found then
      v_story_effect_index := null;
    end if;
  end if;

  update public.world_runtime_instances as runtime_row
  set revision = runtime_row.revision + 1
  where runtime_row.game_session_id = p_game_session_id
  returning runtime_row.* into v_runtime;

  insert into public.world_runtime_commands (
    game_session_id, command_key, command_kind, applied_revision, applied_at
  ) values (
    p_game_session_id, p_command_key, 'route_state', v_runtime.revision, p_applied_at
  );

  with updated_routes as (
    update public.world_route_states as route_row
    set status = p_status,
        reason = p_reason,
        cost_multiplier_basis_points = p_cost_multiplier_basis_points,
        duration_multiplier_basis_points = p_duration_multiplier_basis_points,
        revision = route_row.revision + 1,
        updated_at = p_applied_at
    where route_row.game_session_id = p_game_session_id
      and route_row.public_route_id in (select jsonb_array_elements_text(p_public_route_ids))
    returning route_row.*
  )
  insert into private.world_route_state_receipts (
    game_session_id, command_key, route_state_id, public_route_id,
    from_location_id, from_location_name, to_location_id, to_location_name, route_revision,
    applied_status, reason, cost_multiplier_basis_points, duration_multiplier_basis_points,
    applied_at, story_claim_id, story_effect_index
  )
  select r.game_session_id, p_command_key, r.id, r.public_route_id,
    r.from_location_id, origin.display_name, r.to_location_id, destination.display_name, r.revision,
    r.status, r.reason, r.cost_multiplier_basis_points, r.duration_multiplier_basis_points,
    r.updated_at, v_story_claim_id, v_story_effect_index
  from updated_routes as r
  left join public.world_location_states as origin
    on origin.game_session_id = r.game_session_id and origin.public_location_id = r.from_location_id
  left join public.world_location_states as destination
    on destination.game_session_id = r.game_session_id and destination.public_location_id = r.to_location_id;
  get diagnostics v_affected = row_count;

  if v_affected <> jsonb_array_length(p_public_route_ids) then
    raise exception 'WORLD_ROUTE_COMMAND_UNKNOWN_ROUTE' using errcode = 'P0001';
  end if;

  return query select 'applied'::text, v_runtime.revision, v_affected;
end;
$function$;

create function public.read_story_route_chronicle_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_delivery_ref text,
  p_limit integer,
  p_before_applied_at timestamptz,
  p_before_receipt_ref text
)
returns table (
  receipt_id text,
  public_route_id text,
  from_location_id text,
  from_location_name text,
  to_location_id text,
  to_location_name text,
  applied_status text,
  reason text,
  cost_multiplier_basis_points integer,
  duration_multiplier_basis_points integer,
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
      not isfinite(p_before_applied_at) or p_before_receipt_ref !~ '^wrc_[a-f0-9]{32}$'
    ))
  then
    raise exception 'STORY_ROUTE_CHRONICLE_REQUEST_INVALID' using errcode = '22023';
  end if;

  return query
    select
      r.receipt_id, r.public_route_id, r.from_location_id, r.from_location_name,
      r.to_location_id, r.to_location_name, r.applied_status, r.reason,
      r.cost_multiplier_basis_points, r.duration_multiplier_basis_points,
      to_char(r.applied_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      case
        when current_route.revision > r.route_revision then 'superseded'
        when current_route.revision = r.route_revision
          and current_route.from_location_id = r.from_location_id
          and current_route.to_location_id = r.to_location_id
          and current_route.status = r.applied_status
          and current_route.reason = r.reason
          and current_route.cost_multiplier_basis_points = r.cost_multiplier_basis_points
          and current_route.duration_multiplier_basis_points = r.duration_multiplier_basis_points
          and current_route.updated_at = r.applied_at
        then 'current'
        else 'unknown'
      end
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
    join private.world_route_state_receipts as r
      on r.game_session_id = claim.game_session_id
      and r.story_claim_id = claim.id
      and r.receipt_version = 1
      and r.applied_at = claim.effective_at
      and r.command_key = 'story_route:' || claim.storyline_event_id::text || ':' || r.story_effect_index::text
    join public.world_runtime_commands as command
      on command.game_session_id = r.game_session_id
      and command.command_key = r.command_key
      and command.command_kind = 'route_state'
      and command.applied_at = r.applied_at
    left join public.world_route_states as current_route
      on current_route.game_session_id = r.game_session_id
      and current_route.public_route_id = r.public_route_id
      and current_route.id = r.route_state_id
    where delivery.game_session_id = p_game_session_id
      and delivery.player_id = p_player_id
      and delivery.public_delivery_id = p_delivery_ref
      and notification.notification_type = 'story_cutscene'
      and notification.source_type = 'storyline_event'
      and (
        p_before_applied_at is null or (r.applied_at, r.receipt_id) < (p_before_applied_at, p_before_receipt_ref)
      )
      and private.story_world_route_effect_matches_v1(
        claim.execution_plan,
        r.story_effect_index,
        (select jsonb_agg(applied.public_route_id)
          from private.world_route_state_receipts as applied
          where applied.game_session_id = r.game_session_id
            and applied.command_key = r.command_key),
        r.applied_status, r.reason, r.cost_multiplier_basis_points, r.duration_multiplier_basis_points
      )
    order by r.applied_at desc, r.receipt_id desc
    limit p_limit;
end;
$function$;

revoke all on function public.read_story_route_chronicle_v1(uuid, uuid, text, integer, timestamptz, text)
  from public, anon, authenticated, service_role;
grant execute on function public.read_story_route_chronicle_v1(uuid, uuid, text, integer, timestamptz, text)
  to service_role;

comment on function public.read_story_route_chronicle_v1(uuid, uuid, text, integer, timestamptz, text) is
  'Reads recorded World route effects of the completed Story execution delivered to the scoped player.';

commit;
