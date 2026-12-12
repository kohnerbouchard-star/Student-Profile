begin;

set local lock_timeout = '5s';

alter table public.notifications
  add column story_response_expires_at timestamptz,
  add column story_response_prior_events uuid[] not null default '{}';

create function private.capture_story_response_policy_v1()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_policy jsonb := new.payload -> 'storyResponsePolicy';
  v_keys text[];
begin
  if tg_op = 'UPDATE' then
    if new.story_response_expires_at is distinct from old.story_response_expires_at
        or new.story_response_prior_events is distinct from old.story_response_prior_events
        or v_policy is not null then
      raise exception 'STORY_RESPONSE_POLICY_IMMUTABLE' using errcode = '22023';
    end if;
    if (old.story_response_expires_at is not null or cardinality(old.story_response_prior_events) > 0)
        and (new.source_type, new.source_id, new.game_session_id, new.notification_type,
          new.display_mode, new.published_at, new.payload -> 'requiresAcknowledgement') is distinct from
          (old.source_type, old.source_id, old.game_session_id, old.notification_type,
          old.display_mode, old.published_at, old.payload -> 'requiresAcknowledgement') then
      raise exception 'STORY_RESPONSE_POLICY_IMMUTABLE' using errcode = '22023';
    end if;
    return new;
  end if;

  if new.story_response_expires_at is not null or cardinality(new.story_response_prior_events) <> 0 then
    raise exception 'STORY_RESPONSE_POLICY_MUST_BE_AUTHORED' using errcode = '22023';
  end if;
  if v_policy is null then return new; end if;

  if new.source_type <> 'storyline_event' or new.notification_type <> 'story_cutscene'
      or new.display_mode not in ('modal_immediate', 'modal_on_next_login')
      or coalesce(new.source_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or jsonb_typeof(v_policy) <> 'object'
      or (v_policy -> 'version') is distinct from '1'::jsonb
      or jsonb_typeof(v_policy -> 'afterAcknowledging') is distinct from 'array' then
    raise exception 'STORY_RESPONSE_POLICY_INVALID' using errcode = '22023';
  end if;

  if jsonb_array_length(v_policy -> 'afterAcknowledging') > 8 or exists (
    select 1 from jsonb_array_elements(v_policy -> 'afterAcknowledging') as key(value)
    where jsonb_typeof(value) <> 'string' or length(btrim(value #>> '{}')) not between 1 and 256
  ) then
    raise exception 'STORY_RESPONSE_POLICY_INVALID' using errcode = '22023';
  end if;
  v_keys := array(select jsonb_array_elements_text(v_policy -> 'afterAcknowledging'));

  if v_policy ->> 'expiresAt' is not null then
    if (v_policy ->> 'expiresAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' then
      raise exception 'STORY_RESPONSE_POLICY_INVALID' using errcode = '22023';
    end if;
    new.story_response_expires_at := (v_policy ->> 'expiresAt')::timestamptz;
    if new.story_response_expires_at <= new.published_at then
      raise exception 'STORY_RESPONSE_POLICY_INVALID' using errcode = '22023';
    end if;
  elsif cardinality(v_keys) = 0 then
    raise exception 'STORY_RESPONSE_POLICY_INVALID' using errcode = '22023';
  end if;

  -- Store immutable predecessor identities and keep authoring keys out of published content.
  new.story_response_prior_events := array(
    select prior.id
    from public.storyline_events as current_event
    join public.storyline_events as prior
      on prior.storyline_id = current_event.storyline_id
      and (prior.act, prior.sequence) < (current_event.act, current_event.sequence)
    where current_event.id = new.source_id::uuid
      and prior.event_key = any(v_keys)
      and prior.reveal_payload ->> 'notificationType' = 'story_cutscene'
      and coalesce(prior.reveal_payload ->> 'displayMode', 'modal_on_next_login')
        in ('modal_immediate', 'modal_on_next_login')
      and (prior.reveal_payload -> 'requiresAcknowledgement') = 'true'::jsonb
    order by prior.act, prior.sequence, prior.id
  );
  if cardinality(new.story_response_prior_events) <> cardinality(v_keys) then
    raise exception 'STORY_RESPONSE_PRIOR_EVENT_INVALID' using errcode = '22023';
  end if;

  new.payload := new.payload - 'storyResponsePolicy';
  return new;
end;
$function$;

revoke all on function private.capture_story_response_policy_v1() from public, anon, authenticated;
create trigger capture_story_response_policy_v1
  before insert or update on public.notifications
  for each row execute function private.capture_story_response_policy_v1();

create function private.story_response_eligibility_v1(
  p_notice public.notifications,
  p_player_id uuid,
  p_effective_at timestamptz
)
returns text
language sql
stable
set search_path = ''
as $function$
  select case
    when p_notice.story_response_expires_at <= p_effective_at then 'expired'
    when exists (
      select 1 from unnest(p_notice.story_response_prior_events) as prior(event_id)
      where not exists (
        select 1 from public.notifications as earlier
        join public.notification_deliveries as receipt
          on receipt.game_session_id = earlier.game_session_id
          and receipt.notification_id = earlier.id
        where earlier.game_session_id = p_notice.game_session_id
          and earlier.source_type = 'storyline_event'
          and earlier.source_id = prior.event_id::text
          and earlier.notification_type = 'story_cutscene'
          and receipt.player_id = p_player_id
          and receipt.acknowledged_at <= p_effective_at
      )
    ) then 'prerequisite_pending'
    else 'available'
  end
$function$;

revoke all on function private.story_response_eligibility_v1(public.notifications, uuid, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function private.story_response_eligibility_v1(public.notifications, uuid, timestamptz)
  to service_role;

create function private.guard_authored_story_response_v1()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_notice public.notifications;
  v_eligibility text;
begin
  if not ((old.acknowledged_at is null and new.acknowledged_at is not null)
      or (old.dismissed_at is null and new.dismissed_at is not null)) then
    return new;
  end if;

  select notice.* into v_notice from public.notifications as notice
  where notice.id = new.notification_id and notice.game_session_id = new.game_session_id
    and notice.notification_type = 'story_cutscene'
    and (notice.story_response_expires_at is not null or cardinality(notice.story_response_prior_events) > 0);
  if not found then return new; end if;

  v_eligibility := private.story_response_eligibility_v1(v_notice, new.player_id, clock_timestamp());
  if v_eligibility = 'expired' then
    raise exception 'PLAYER_STORY_DELIVERY_EXPIRED' using errcode = 'P0001';
  elsif v_eligibility = 'prerequisite_pending' then
    raise exception 'PLAYER_STORY_DELIVERY_PREREQUISITE_PENDING' using errcode = 'P0001';
  end if;
  if old.dismissed_at is null and new.dismissed_at is not null
      and (v_notice.payload -> 'requiresAcknowledgement') = 'true'::jsonb then
    raise exception 'PLAYER_STORY_DELIVERY_ACKNOWLEDGEMENT_REQUIRED' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

revoke all on function private.guard_authored_story_response_v1() from public, anon, authenticated;
create trigger guard_authored_story_response_v1
  before update of acknowledged_at, dismissed_at on public.notification_deliveries
  for each row execute function private.guard_authored_story_response_v1();

create function public.read_story_briefing_state_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_delivery_ref text
)
returns table (
  public_delivery_id text,
  public_notification_id text,
  game_session_id uuid,
  player_id uuid,
  delivered_at timestamptz,
  seen_at timestamptz,
  dismissed_at timestamptz,
  acknowledged_at timestamptz,
  requires_acknowledgement boolean,
  respond_by timestamptz,
  eligibility text
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select owed.public_delivery_id, notice.public_notification_id, owed.game_session_id,
    owed.player_id, owed.delivered_at, owed.seen_at, owed.dismissed_at, owed.acknowledged_at,
    coalesce((notice.payload -> 'requiresAcknowledgement') = 'true'::jsonb, false),
    notice.story_response_expires_at,
    private.story_response_eligibility_v1(notice, owed.player_id, statement_timestamp())
  from public.notification_deliveries as owed
  join public.notifications as notice
    on notice.game_session_id = owed.game_session_id and notice.id = owed.notification_id
  where owed.game_session_id = p_game_session_id and owed.player_id = p_player_id
    and owed.public_delivery_id = p_delivery_ref
    and notice.notification_type = 'story_cutscene'
    and notice.display_mode in ('modal_immediate', 'modal_on_next_login')
$function$;

revoke all on function public.read_story_briefing_state_v1(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.read_story_briefing_state_v1(uuid, uuid, text) to service_role;


create or replace function public.read_pending_story_deliveries_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_player_session_id uuid,
  p_limit integer
)
returns table (delivery jsonb, notification jsonb)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  v_session_started_at timestamptz;
begin
  if p_game_session_id is null or p_player_id is null or p_player_session_id is null
      or p_limit is null or p_limit not between 1 and 10 then
    raise exception 'STORY_DELIVERY_QUEUE_REQUEST_INVALID' using errcode = '22023';
  end if;

  select session.created_at
    into v_session_started_at
  from public.player_sessions as session
  join public.game_sessions as game on game.id = session.game_session_id
  join public.players as player
    on player.game_session_id = session.game_session_id
    and player.id = session.player_id
  where session.id = p_player_session_id
    and session.game_session_id = p_game_session_id
    and session.player_id = p_player_id
    and session.status = 'active' and session.revoked_at is null
    and session.expires_at > statement_timestamp()
    and game.status = 'active' and player.status = 'active';

  if v_session_started_at is null then
    raise exception 'STORY_DELIVERY_QUEUE_SESSION_INVALID' using errcode = '42501';
  end if;

  return query
    select
      jsonb_build_object(
        'id', owed.id,
        'notification_id', owed.notification_id,
        'public_delivery_id', owed.public_delivery_id,
        'game_session_id', owed.game_session_id,
        'player_id', owed.player_id,
        'delivered_at', owed.delivered_at,
        'seen_at', owed.seen_at,
        'dismissed_at', owed.dismissed_at,
        'acknowledged_at', owed.acknowledged_at
      ),
      jsonb_build_object(
        'id', notice.id,
        'public_notification_id', notice.public_notification_id,
        'game_session_id', notice.game_session_id,
        'title', notice.title,
        'summary', notice.summary,
        'priority', notice.priority,
        'display_mode', notice.display_mode,
        'published_at', notice.published_at,
        'respond_by', notice.story_response_expires_at,
        'payload', notice.payload
      )
    from public.notification_deliveries as owed
    join public.notifications as notice
      on notice.game_session_id = owed.game_session_id
      and notice.id = owed.notification_id
    cross join lateral (
      select
        case when (notice.payload ->> 'act') ~ '^[0-9]{1,4}$'
          then (notice.payload ->> 'act')::integer end as act,
        case when (notice.payload ->> 'sequence') ~ '^[0-9]{1,6}$'
          then (notice.payload ->> 'sequence')::integer end as sequence
    ) as authored
    where owed.game_session_id = p_game_session_id
      and owed.player_id = p_player_id
      and owed.dismissed_at is null and owed.acknowledged_at is null
      and notice.notification_type = 'story_cutscene'
      and notice.published_at <= statement_timestamp()
      and owed.delivered_at <= statement_timestamp()
      and private.story_response_eligibility_v1(notice, owed.player_id, statement_timestamp()) = 'available'
      and (
        notice.display_mode = 'modal_immediate'
        or (
          notice.display_mode = 'modal_on_next_login'
          and notice.published_at <= v_session_started_at
          and owed.delivered_at <= v_session_started_at
        )
      )
    order by
      case when authored.act between 0 and 1000 and authored.sequence between 0 and 100000
        then authored.act end asc nulls last,
      case when authored.act between 0 and 1000 and authored.sequence between 0 and 100000
        then authored.sequence end asc nulls last,
      notice.published_at asc, owed.delivered_at asc, owed.public_delivery_id asc
    limit p_limit;
end;
$function$;

create or replace function public.read_story_delivery_chronicle_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_limit integer,
  p_before_delivered_at timestamptz,
  p_before_delivery_ref text,
  p_required_only boolean
)
returns table (
  delivery_ref text,
  title text,
  summary text,
  delivered_at text,
  seen_at text,
  acknowledged_at text,
  dismissed_at text,
  requires_acknowledgement boolean,
  awaiting_acknowledgement boolean
)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
begin
  if p_game_session_id is null or p_player_id is null
      or p_limit is null or p_limit not between 1 and 51
      or p_required_only is null
      or num_nonnulls(p_before_delivered_at, p_before_delivery_ref) not in (0, 2)
      or (p_before_delivered_at is not null and (
        not isfinite(p_before_delivered_at)
        or p_before_delivery_ref !~ '^ndl_[a-f0-9]{32}$'
      )) then
    raise exception 'STORY_DELIVERY_CHRONICLE_REQUEST_INVALID' using errcode = '22023';
  end if;

  return query
    select
      delivery.public_delivery_id,
      left(btrim(notification.title), 180),
      left(btrim(notification.summary), 1200),
      to_char(delivery.delivered_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      to_char(delivery.seen_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      to_char(delivery.acknowledged_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      to_char(delivery.dismissed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      authored.requires_acknowledgement,
      state.awaiting_acknowledgement
    from public.notification_deliveries as delivery
    join public.notifications as notification
      on notification.game_session_id = delivery.game_session_id
      and notification.id = delivery.notification_id
    cross join lateral (
      select coalesce((notification.payload -> 'requiresAcknowledgement') = 'true'::jsonb, false)
        as requires_acknowledgement
    ) as authored
    cross join lateral (
      select authored.requires_acknowledgement
        and notification.display_mode in ('modal_immediate', 'modal_on_next_login')
        and delivery.acknowledged_at is null
        and delivery.dismissed_at is null
        and private.story_response_eligibility_v1(notification, delivery.player_id, statement_timestamp()) = 'available'
        as awaiting_acknowledgement
    ) as state
    where delivery.game_session_id = p_game_session_id
      and delivery.player_id = p_player_id
      and notification.notification_type = 'story_cutscene'
      and (not p_required_only or state.awaiting_acknowledgement)
      and (
        p_before_delivered_at is null
        or (delivery.delivered_at, delivery.public_delivery_id) < (p_before_delivered_at, p_before_delivery_ref)
      )
    order by delivery.delivered_at desc, delivery.public_delivery_id desc
    limit p_limit;
end;
$function$;

commit;
