begin;

create index notification_deliveries_story_chronicle_idx
  on public.notification_deliveries (
    game_session_id, player_id, delivered_at desc, public_delivery_id desc
  );

create function public.read_story_delivery_chronicle_v1(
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

revoke all on function public.read_story_delivery_chronicle_v1(uuid, uuid, integer, timestamptz, text, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.read_story_delivery_chronicle_v1(uuid, uuid, integer, timestamptz, text, boolean)
  to service_role;

commit;
