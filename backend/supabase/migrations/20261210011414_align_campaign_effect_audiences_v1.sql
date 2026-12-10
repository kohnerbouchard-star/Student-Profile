begin;

create function private.campaign_effect_audience_unsupported_v1(p_kind text, p_audience text)
returns boolean
language sql immutable security invoker set search_path = ''
as $function$
  select coalesce(p_kind in ('publish_news', 'notify_players'), false)
    and p_audience is distinct from 'all_players';
$function$;

create function private.campaign_program_audience_unsupported_v1(p_program jsonb)
returns boolean
language sql immutable strict security invoker set search_path = ''
as $function$
  select exists (
    select 1
    from (
      select jsonb_path_query(p_program, '$.eventsByPhase.*.effects[*]') as effect
      union all
      select jsonb_path_query(p_program, '$.terminalEvents.*.effects[*]') as effect
    ) as effects
    where private.campaign_effect_audience_unsupported_v1(effect->>'kind', effect->>'audience')
  );
$function$;

create or replace function private.reject_unsupported_campaign_program_v1()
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
  if private.campaign_program_audience_unsupported_v1(new.program) then
    raise exception 'CAMPAIGN_EFFECT_AUDIENCE_UNSUPPORTED' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

create or replace function private.reject_unsupported_campaign_instance_v1()
returns trigger
language plpgsql security definer set search_path = ''
as $function$
declare
  v_program jsonb;
  v_kind text;
begin
  if tg_op = 'UPDATE' and
    (old.status, old.pack_id, old.pack_version, old.definition_id, old.definition_digest)
    is not distinct from
    (new.status, new.pack_id, new.pack_version, new.definition_id, new.definition_digest) then
    return new;
  end if;

  select definition.program into v_program
  from public.campaign_program_definitions as definition
  where definition.pack_id = new.pack_id
    and definition.pack_version = new.pack_version
    and definition.definition_id = new.definition_id
    and definition.definition_digest = new.definition_digest;

  v_kind := private.campaign_program_unsupported_kind_v1(v_program);
  if v_kind is not null then
    raise exception using message = 'CAMPAIGN_EFFECT_UNSUPPORTED:' || v_kind, errcode = 'P0001';
  end if;
  if private.campaign_program_audience_unsupported_v1(v_program) then
    raise exception 'CAMPAIGN_EFFECT_AUDIENCE_UNSUPPORTED' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

create function private.reject_unsupported_campaign_event_audience_v1()
returns trigger
language plpgsql security definer set search_path = ''
as $function$
begin
  if exists (
    select 1
    from public.campaign_instances as instance
    join public.campaign_program_definitions as definition
      using (pack_id, pack_version, definition_id, definition_digest)
    where instance.id = new.campaign_instance_id
      and instance.game_session_id = new.game_session_id
      and private.campaign_program_audience_unsupported_v1(definition.program)
  ) then
    raise exception 'CAMPAIGN_EFFECT_AUDIENCE_UNSUPPORTED' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

create function private.reject_unsupported_campaign_enqueue_audience_v1()
returns trigger
language plpgsql security definer set search_path = ''
as $function$
begin
  if private.campaign_effect_audience_unsupported_v1(new.effect_kind, new.payload->>'audience') then
    raise exception 'CAMPAIGN_EFFECT_AUDIENCE_UNSUPPORTED' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

revoke all on function private.campaign_effect_audience_unsupported_v1(text, text),
  private.campaign_program_audience_unsupported_v1(jsonb),
  private.reject_unsupported_campaign_event_audience_v1(),
  private.reject_unsupported_campaign_enqueue_audience_v1()
  from public, anon, authenticated, service_role;

create trigger reject_unsupported_campaign_event_audience_v1
before insert on public.campaign_event_executions
for each row execute function private.reject_unsupported_campaign_event_audience_v1();

create trigger reject_unsupported_campaign_enqueue_audience_v1
before insert or update of status, effect_kind, payload on public.campaign_effect_commands
for each row when (new.status = 'pending')
execute function private.reject_unsupported_campaign_enqueue_audience_v1();

-- Leave historical pins intact. Withhold unsupported active programs before
-- the scheduler limit so they cannot block later supported due Campaigns.
create function public.list_campaigns_due_with_supported_audience_v1(p_due_at timestamptz, p_limit integer)
returns setof public.campaign_instances
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 or p_due_at is null then
    raise exception 'CAMPAIGN_DUE_READ_INVALID' using errcode = 'P0001';
  end if;
  return query
  select instance.*
  from public.campaign_instances as instance
  where instance.status = 'active' and instance.scheduled_at <= p_due_at
    and not exists (
      select 1
      from public.campaign_program_definitions as definition
      where definition.pack_id = instance.pack_id
        and definition.pack_version = instance.pack_version
        and definition.definition_id = instance.definition_id
        and definition.definition_digest = instance.definition_digest
        and private.campaign_program_audience_unsupported_v1(definition.program)
    )
  order by instance.scheduled_at, instance.public_id
  limit p_limit;
end;
$function$;

revoke all on function public.list_campaigns_due_with_supported_audience_v1(timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.list_campaigns_due_with_supported_audience_v1(timestamptz, integer)
  to service_role;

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
    select command_row.id, capability.error_code
    from public.campaign_effect_commands as command_row
    cross join lateral (
      select case
        when private.campaign_effect_is_unsupported_v1(command_row.effect_kind)
          then 'campaign_effect_unsupported'
        when private.campaign_effect_audience_unsupported_v1(command_row.effect_kind, command_row.payload->>'audience')
          then 'campaign_effect_audience_unsupported'
      end as error_code
    ) as capability
    where command_row.status = 'pending'
      or (
        command_row.status = 'failed'
        and (
          (capability.error_code is not null and command_row.last_error_code is distinct from capability.error_code)
          or (capability.error_code is null and command_row.attempt_count < 25)
        )
      )
      or (
        command_row.status = 'processing'
        and command_row.claimed_at < p_claimed_at - interval '5 minutes'
        and (capability.error_code is not null or command_row.attempt_count < 25)
      )
    order by command_row.created_at, command_row.public_id
    limit p_limit
    for update of command_row skip locked
  ), updated as (
    update public.campaign_effect_commands as command_row
    set status = case when selected.error_code is not null then 'failed' else 'processing' end,
        attempt_count = command_row.attempt_count + case when selected.error_code is not null then 0 else 1 end,
        claimed_at = case when selected.error_code is not null then null else p_claimed_at end,
        last_error_code = selected.error_code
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

commit;
