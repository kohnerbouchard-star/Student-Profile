begin;
set local lock_timeout = '5s';

alter table public.campaign_admin_audit add column scheduled_at timestamptz;

alter table public.campaign_admin_audit
  drop constraint campaign_admin_audit_action_valid,
  add constraint campaign_admin_audit_action_valid check (action in (
    'create', 'execute_event', 'pause', 'resume', 'emergency_disable',
    'correct_phase', 'set_checkpoint'
  )),
  add constraint campaign_admin_audit_checkpoint_time_valid check (
    case when action = 'set_checkpoint' then
      scheduled_at is not null and pg_catalog.isfinite(scheduled_at)
      and scheduled_at > occurred_at
      and actor_type = 'staff_user' and reason is not null
      and from_status = 'paused' and to_status = 'paused' and from_phase = to_phase
    else scheduled_at is null end
  );

create function public.set_campaign_checkpoint_atomic_v1(
  p_game_session_id uuid,
  p_campaign_public_id text,
  p_expected_revision bigint,
  p_scheduled_at timestamptz,
  p_actor_staff_user_id uuid,
  p_reason text
)
returns table (
  campaign_id text,
  status text,
  revision bigint,
  scheduled_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_game_status text;
  v_campaign public.campaign_instances%rowtype;
  v_reviewed_at timestamptz;
begin
  if p_game_session_id is null
    or p_campaign_public_id is null or p_campaign_public_id !~ '^cmp_[0-9a-f]{32}$'
    or p_expected_revision is null or p_expected_revision < 0
    or p_scheduled_at is null or not pg_catalog.isfinite(p_scheduled_at)
    or p_actor_staff_user_id is null
    or length(btrim(coalesce(p_reason, ''))) not between 12 and 1000
  then
    raise exception 'CAMPAIGN_CHECKPOINT_INVALID' using errcode = 'PT400';
  end if;

  select game_row.status into v_game_status
  from public.game_sessions as game_row
  where game_row.id = p_game_session_id
  for share;
  if not found then
    raise exception 'CAMPAIGN_GAME_NOT_FOUND' using errcode = 'PT404';
  end if;
  if v_game_status is distinct from 'active' then
    raise exception 'CAMPAIGN_GAME_NOT_MUTABLE' using errcode = 'PT409';
  end if;

  perform 1 from public.staff_users as staff_row
  where staff_row.id = p_actor_staff_user_id;
  if not found then
    raise exception 'CAMPAIGN_ACTOR_NOT_FOUND' using errcode = 'PT404';
  end if;

  select campaign_row.* into v_campaign
  from public.campaign_instances as campaign_row
  where campaign_row.game_session_id = p_game_session_id
    and campaign_row.public_id = p_campaign_public_id
  for update;
  if not found then
    raise exception 'CAMPAIGN_NOT_FOUND' using errcode = 'PT404';
  end if;
  if v_campaign.revision <> p_expected_revision then
    raise exception 'CAMPAIGN_REVISION_CONFLICT' using errcode = 'PT409';
  end if;
  if v_campaign.status <> 'paused' or v_campaign.scheduled_at is not null then
    raise exception 'CAMPAIGN_CHECKPOINT_STATE_INVALID' using errcode = 'PT409';
  end if;

  -- Decide future eligibility after both scope locks, including any lock wait.
  v_reviewed_at := pg_catalog.clock_timestamp();
  if p_scheduled_at <= v_reviewed_at then
    raise exception 'CAMPAIGN_CHECKPOINT_FUTURE_REQUIRED' using errcode = 'PT400';
  end if;

  update public.campaign_instances as campaign_row
  set scheduled_at = p_scheduled_at,
      revision = campaign_row.revision + 1
  where campaign_row.id = v_campaign.id
  returning campaign_row.* into v_campaign;

  insert into public.campaign_admin_audit (
    game_session_id, campaign_instance_id, actor_type, actor_staff_user_id,
    action, from_status, to_status, from_phase, to_phase, reason, occurred_at,
    scheduled_at
  ) values (
    v_campaign.game_session_id, v_campaign.id, 'staff_user', p_actor_staff_user_id,
    'set_checkpoint', v_campaign.status, v_campaign.status, v_campaign.current_phase,
    v_campaign.current_phase, btrim(p_reason), v_reviewed_at, v_campaign.scheduled_at
  );

  return query select v_campaign.public_id, v_campaign.status,
    v_campaign.revision, v_campaign.scheduled_at;
end;
$function$;

revoke all on function public.set_campaign_checkpoint_atomic_v1(
  uuid, text, bigint, timestamptz, uuid, text
) from public, anon, authenticated;
grant execute on function public.set_campaign_checkpoint_atomic_v1(
  uuid, text, bigint, timestamptz, uuid, text
) to service_role;

commit;
