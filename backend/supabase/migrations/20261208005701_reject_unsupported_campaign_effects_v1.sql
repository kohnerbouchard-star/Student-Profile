begin;

create function private.campaign_effect_is_unsupported_v1(p_kind text)
returns boolean
language sql immutable strict security invoker set search_path = ''
as $function$
  select p_kind in ('publish_cutscene', 'create_contract', 'apply_player_impact');
$function$;

create function private.campaign_program_unsupported_kind_v1(p_program jsonb)
returns text
language sql immutable strict security invoker set search_path = ''
as $function$
  select min(effect->>'kind')
  from (
    select jsonb_path_query(p_program, '$.eventsByPhase.*.effects[*]') as effect
    union all
    select jsonb_path_query(p_program, '$.terminalEvents.*.effects[*]') as effect
  ) as effects
  where private.campaign_effect_is_unsupported_v1(effect->>'kind');
$function$;

create function private.reject_unsupported_campaign_effect_kind_v1()
returns trigger
language plpgsql security definer set search_path = ''
as $function$
begin
  if private.campaign_effect_is_unsupported_v1(new.effect_kind) then
    raise exception using message = 'CAMPAIGN_EFFECT_UNSUPPORTED:' || new.effect_kind, errcode = 'P0001';
  end if;
  return new;
end;
$function$;

create function private.reject_unsupported_campaign_program_v1()
returns trigger
language plpgsql security definer set search_path = ''
as $function$
declare
  v_kind text;
begin
  v_kind := private.campaign_program_unsupported_kind_v1(new.program);
  if v_kind is not null then
    raise exception using message = 'CAMPAIGN_EFFECT_UNSUPPORTED:' || v_kind, errcode = 'P0001';
  end if;
  return new;
end;
$function$;

create function private.reject_unsupported_campaign_instance_v1()
returns trigger
language plpgsql security definer set search_path = ''
as $function$
declare
  v_kind text;
begin
  if tg_op = 'UPDATE' and
    (old.status, old.pack_id, old.pack_version, old.definition_id, old.definition_digest)
    is not distinct from
    (new.status, new.pack_id, new.pack_version, new.definition_id, new.definition_digest) then
    return new;
  end if;

  select private.campaign_program_unsupported_kind_v1(definition.program) into v_kind
  from public.campaign_program_definitions as definition
  where definition.pack_id = new.pack_id
    and definition.pack_version = new.pack_version
    and definition.definition_id = new.definition_id
    and definition.definition_digest = new.definition_digest;

  if v_kind is not null then
    raise exception using message = 'CAMPAIGN_EFFECT_UNSUPPORTED:' || v_kind, errcode = 'P0001';
  end if;
  return new;
end;
$function$;

revoke all on function private.campaign_effect_is_unsupported_v1(text),
  private.campaign_program_unsupported_kind_v1(jsonb),
  private.reject_unsupported_campaign_effect_kind_v1(),
  private.reject_unsupported_campaign_program_v1(),
  private.reject_unsupported_campaign_instance_v1()
  from public, anon, authenticated, service_role;

create trigger reject_unsupported_campaign_effect_definition_v1
before insert or update of status, effect_kind on public.campaign_effect_definitions
for each row when (new.status = 'active')
execute function private.reject_unsupported_campaign_effect_kind_v1();

create trigger reject_unsupported_campaign_program_v1
before insert or update of status, program on public.campaign_program_definitions
for each row when (new.status = 'active')
execute function private.reject_unsupported_campaign_program_v1();

create trigger reject_unsupported_campaign_instance_v1
before insert or update of status, pack_id, pack_version, definition_id, definition_digest on public.campaign_instances
for each row when (new.status = 'active')
execute function private.reject_unsupported_campaign_instance_v1();

-- Guard both new enqueue commands and operator recovery of existing commands.
create trigger reject_unsupported_campaign_enqueue_v1
before insert or update of status, effect_kind on public.campaign_effect_commands
for each row when (new.status = 'pending')
execute function private.reject_unsupported_campaign_effect_kind_v1();

create or replace function public.claim_campaign_effect_commands_v1(
  p_limit integer,
  p_claimed_at timestamptz
)
returns table (
  command_id text,
  game_session_id uuid,
  campaign_id text,
  idempotency_key text,
  effect_kind text,
  payload jsonb,
  attempt_count integer
)
language plpgsql security definer set search_path = ''
as $function$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 or p_claimed_at is null then
    raise exception 'CAMPAIGN_CLAIM_INVALID' using errcode = 'P0001';
  end if;

  return query
  with selected as (
    select command_row.id, capability.unsupported
    from public.campaign_effect_commands as command_row
    cross join lateral (
      select private.campaign_effect_is_unsupported_v1(command_row.effect_kind) as unsupported
    ) as capability
    where command_row.status = 'pending'
      or (
        command_row.status = 'failed'
        and (
          (capability.unsupported and command_row.last_error_code is distinct from 'campaign_effect_unsupported')
          or (not capability.unsupported and command_row.attempt_count < 25)
        )
      )
      or (
        command_row.status = 'processing'
        and command_row.claimed_at < p_claimed_at - interval '5 minutes'
        and (capability.unsupported or command_row.attempt_count < 25)
      )
    order by command_row.created_at, command_row.public_id
    limit p_limit
    for update of command_row skip locked
  ), updated as (
    update public.campaign_effect_commands as command_row
    set status = case when selected.unsupported then 'failed' else 'processing' end,
        attempt_count = command_row.attempt_count + case when selected.unsupported then 0 else 1 end,
        claimed_at = case when selected.unsupported then null else p_claimed_at end,
        last_error_code = case when selected.unsupported then 'campaign_effect_unsupported' else null end
    from selected
    where command_row.id = selected.id
    returning command_row.*
  )
  select updated.public_id, updated.game_session_id, campaign_row.public_id,
    updated.idempotency_key, updated.effect_kind, updated.payload, updated.attempt_count
  from updated
  join public.campaign_instances as campaign_row on campaign_row.id = updated.campaign_instance_id
  where updated.status = 'processing'
  order by updated.created_at, updated.public_id;
end;
$function$;

comment on function public.claim_campaign_effect_commands_v1(integer, timestamptz) is
  'Locks and handles at most the requested number of commands. Legacy unsupported commands are recorded as terminal failures without delivery or incrementing the attempt count. Unexpired processing leases remain owned by their workers.';

commit;
