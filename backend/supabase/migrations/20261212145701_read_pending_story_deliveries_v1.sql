begin;

set local lock_timeout = '5s';

create index notification_deliveries_pending_story_scope_idx
  on public.notification_deliveries (game_session_id, player_id)
  where dismissed_at is null and acknowledged_at is null;

create function public.read_pending_story_deliveries_v1(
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

revoke all on function public.read_pending_story_deliveries_v1(uuid, uuid, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.read_pending_story_deliveries_v1(uuid, uuid, uuid, integer)
  to service_role;

commit;
