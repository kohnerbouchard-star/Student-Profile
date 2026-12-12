begin;

alter table public.campaign_effect_recovery_audit
  add column reviewed_attempt_count integer
  check (reviewed_attempt_count between 0 and 24);

create function private.recover_campaign_effect_command(
  p_game_session_id uuid,
  p_command_public_id text,
  p_actor_staff_user_id uuid,
  p_reason text,
  p_idempotency_key text,
  p_recovered_at timestamptz,
  p_expected_attempt_count integer
)
returns table (
  recovery_outcome text,
  command_id text,
  command_status text,
  attempt_count integer,
  recovered_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_command public.campaign_effect_commands%rowtype;
  v_existing public.campaign_effect_recovery_audit%rowtype;
  v_reason text := btrim(p_reason);
begin
  if p_game_session_id is null
    or coalesce(p_command_public_id, '') !~ '^cec_[0-9a-f]{32}$'
    or p_actor_staff_user_id is null
    or length(coalesce(v_reason, '')) not between 12 and 1000
    or coalesce(p_idempotency_key, '') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,159}$'
    or p_recovered_at is null
    or p_expected_attempt_count < 0
  then
    raise exception 'CAMPAIGN_EFFECT_RECOVERY_INVALID' using errcode = 'P0001';
  end if;

  perform 1
  from public.game_sessions as game_row
  where game_row.id = p_game_session_id
    and game_row.status in ('active', 'paused')
  for share;
  if not found then
    raise exception 'CAMPAIGN_EFFECT_GAME_NOT_MUTABLE' using errcode = 'P0001';
  end if;

  perform 1 from public.staff_users where id = p_actor_staff_user_id;
  if not found then
    raise exception 'CAMPAIGN_EFFECT_ACTOR_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- Worker claims use this same row lock. Check a committed replay before
  -- comparing the current generation, since the worker may have advanced it.
  select command_row.* into v_command
  from public.campaign_effect_commands as command_row
  where command_row.game_session_id = p_game_session_id
    and command_row.public_id = p_command_public_id
  for update;
  if not found then
    raise exception 'CAMPAIGN_EFFECT_COMMAND_NOT_FOUND' using errcode = 'P0001';
  end if;

  select audit_row.* into v_existing
  from public.campaign_effect_recovery_audit as audit_row
  where audit_row.game_session_id = p_game_session_id
    and audit_row.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.command_id <> v_command.id
      or v_existing.campaign_instance_id <> v_command.campaign_instance_id
      or v_existing.actor_staff_user_id <> p_actor_staff_user_id
      or v_existing.reason <> v_reason
      or v_existing.reviewed_attempt_count is distinct from p_expected_attempt_count
    then
      raise exception 'CAMPAIGN_EFFECT_RECOVERY_KEY_CONFLICT' using errcode = 'PT409';
    end if;
    return query select
      'replayed'::text, v_command.public_id, v_command.status, v_command.attempt_count,
      v_existing.occurred_at;
    return;
  end if;

  if p_expected_attempt_count is not null
    and v_command.attempt_count <> p_expected_attempt_count
  then
    raise exception 'CAMPAIGN_EFFECT_ATTEMPT_CHANGED' using errcode = 'PT409';
  end if;
  if v_command.status <> 'failed' then
    raise exception 'CAMPAIGN_EFFECT_RECOVERY_STATE_INVALID' using errcode = 'P0001';
  end if;
  if v_command.attempt_count >= 25 then
    raise exception 'CAMPAIGN_EFFECT_RETRY_EXHAUSTED' using errcode = 'P0001';
  end if;

  -- Claim the class-scoped audit key before changing the command. A concurrent
  -- request holding a different command lock may be using the same key.
  insert into public.campaign_effect_recovery_audit (
    game_session_id, campaign_instance_id, command_id, actor_staff_user_id,
    reason, idempotency_key, occurred_at, reviewed_attempt_count
  ) values (
    p_game_session_id, v_command.campaign_instance_id, v_command.id, p_actor_staff_user_id,
    v_reason, p_idempotency_key, p_recovered_at, p_expected_attempt_count
  )
  on conflict on constraint campaign_effect_recovery_audit_idempotency_unique do nothing;
  if not found then
    raise exception 'CAMPAIGN_EFFECT_RECOVERY_KEY_CONFLICT' using errcode = 'PT409';
  end if;

  update public.campaign_effect_commands as command_row
  set status = 'pending',
      claimed_at = null,
      completed_at = null,
      last_error_code = null,
      updated_at = p_recovered_at
  where command_row.id = v_command.id
  returning * into v_command;

  return query select
    'recovered'::text, v_command.public_id, v_command.status, v_command.attempt_count,
    p_recovered_at;
end;
$function$;

revoke all on function private.recover_campaign_effect_command(
  uuid, text, uuid, text, text, timestamptz, integer
) from public, anon, authenticated, service_role;

-- Keep the six-argument command available for the existing World caller.
create or replace function public.recover_campaign_effect_command_v1(
  p_game_session_id uuid,
  p_command_public_id text,
  p_actor_staff_user_id uuid,
  p_reason text,
  p_idempotency_key text,
  p_recovered_at timestamptz
)
returns table (
  recovery_outcome text,
  command_id text,
  command_status text,
  attempt_count integer,
  recovered_at timestamptz
)
language sql
security definer
set search_path = ''
as $function$
  select * from private.recover_campaign_effect_command(
    p_game_session_id, p_command_public_id, p_actor_staff_user_id, p_reason,
    p_idempotency_key, p_recovered_at, null
  );
$function$;

create function public.recover_campaign_effect_command_v2(
  p_game_session_id uuid,
  p_command_public_id text,
  p_actor_staff_user_id uuid,
  p_reason text,
  p_idempotency_key text,
  p_recovered_at timestamptz,
  p_expected_attempt_count integer
)
returns table (
  recovery_outcome text,
  command_id text,
  command_status text,
  attempt_count integer,
  recovered_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_expected_attempt_count is null then
    raise exception 'CAMPAIGN_EFFECT_RECOVERY_INVALID' using errcode = 'P0001';
  end if;
  return query select * from private.recover_campaign_effect_command(
    p_game_session_id, p_command_public_id, p_actor_staff_user_id, p_reason,
    p_idempotency_key, p_recovered_at, p_expected_attempt_count
  );
end;
$function$;

create function public.read_campaign_effect_recovery_receipt_v1(
  p_game_session_id uuid,
  p_command_public_id text,
  p_actor_staff_user_id uuid,
  p_idempotency_key text
)
returns table (
  command_id text,
  command_status text,
  attempt_count integer,
  recovered_at timestamptz,
  recovered_attempt_count integer
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select command_row.public_id, command_row.status, command_row.attempt_count,
    audit_row.occurred_at, audit_row.reviewed_attempt_count
  from public.campaign_effect_recovery_audit as audit_row
  join public.campaign_effect_commands as command_row
    on command_row.id = audit_row.command_id
    and command_row.game_session_id = audit_row.game_session_id
    and command_row.campaign_instance_id = audit_row.campaign_instance_id
  where audit_row.game_session_id = p_game_session_id
    and audit_row.actor_staff_user_id = p_actor_staff_user_id
    and audit_row.idempotency_key = p_idempotency_key
    and command_row.public_id = p_command_public_id;
$function$;

revoke all on function public.recover_campaign_effect_command_v2(
  uuid, text, uuid, text, text, timestamptz, integer
) from public, anon, authenticated;
revoke all on function public.read_campaign_effect_recovery_receipt_v1(
  uuid, text, uuid, text
) from public, anon, authenticated;
grant execute on function public.recover_campaign_effect_command_v2(
  uuid, text, uuid, text, text, timestamptz, integer
) to service_role;
grant execute on function public.read_campaign_effect_recovery_receipt_v1(
  uuid, text, uuid, text
) to service_role;

commit;
