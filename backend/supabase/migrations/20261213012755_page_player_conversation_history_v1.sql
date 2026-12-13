begin;

-- The shared projection retains reply policy, moderation placeholders, and Story senders.
create or replace function public.private_player_message_thread_payload_v2(
  p_game_session_id uuid,
  p_player_id uuid,
  p_thread_id uuid,
  p_joined_at timestamptz,
  p_last_read_at timestamptz,
  p_message_limit integer,
  p_before_created_at timestamptz,
  p_before_public_message_id text
)
returns jsonb
language sql
stable
set search_path = ''
as $function$
  select jsonb_build_object(
    'id', thread_row.public_thread_id,
    'type', thread_row.thread_type,
    'title', thread_row.title,
    'contractKey', thread_row.contract_key,
    'storyCharacterKey', thread_row.story_character_key,
    'storyCharacterName', thread_row.story_character_name,
    'status', thread_row.status,
    'allowPlayerReplies', thread_row.allow_player_replies and case
      when thread_row.thread_type = 'player' then participant_values.friendship_allows_reply
      else true
    end,
    'participantCount', participant_values.participant_count,
    'unreadCount', unread_values.unread_count,
    'updatedAt', thread_row.updated_at,
    'retentionUntil', thread_row.retention_until,
    'messages', message_values.messages,
    'nextMessageCursor', message_values.next_cursor
  )
  from public.message_threads as thread_row
  cross join lateral (
    select
      count(*)::integer as participant_count,
      count(*) filter (where participant_count_row.player_id <> p_player_id) > 0
        and bool_and(
          case
            when thread_row.thread_type <> 'player' or participant_count_row.player_id = p_player_id then true
            else exists (
              select 1
              from public.message_player_friendships as friendship
              where friendship.game_session_id = p_game_session_id
                and friendship.player_low = least(participant_count_row.player_id, p_player_id)
                and friendship.player_high = greatest(participant_count_row.player_id, p_player_id)
                and friendship.status = 'accepted'
            )
          end
        ) as friendship_allows_reply
    from public.message_thread_participants as participant_count_row
    where participant_count_row.game_session_id = p_game_session_id
      and participant_count_row.thread_id = p_thread_id
  ) as participant_values
  cross join lateral (
    select count(*)::integer as unread_count
    from public.messages as unread_message
    where unread_message.game_session_id = p_game_session_id
      and unread_message.thread_id = p_thread_id
      and unread_message.hidden_at is null
      and unread_message.sender_player_id is distinct from p_player_id
      and unread_message.created_at > coalesce(p_last_read_at, p_joined_at)
  ) as unread_values
  cross join lateral (
    select
      coalesce(jsonb_agg(
        message_payload.payload order by message_payload.created_at asc, message_payload.public_message_id asc
      ) filter (where message_payload.ordinal <= p_message_limit), '[]'::jsonb) as messages,
      case when count(*) > p_message_limit then
        thread_row.public_thread_id || '|' ||
        to_char(
          max(message_payload.created_at) filter (where message_payload.ordinal = p_message_limit)
            at time zone 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
        ) || '|' ||
        max(message_payload.public_message_id) filter (where message_payload.ordinal = p_message_limit)
      end as next_cursor
    from (
      select
        message_row.created_at,
        message_row.public_message_id,
        row_number() over (order by message_row.created_at desc, message_row.public_message_id desc) as ordinal,
        jsonb_build_object(
          'id', message_row.public_message_id,
          'senderType', message_row.sender_type,
          'senderName', case
            when message_row.sender_type = 'player' then coalesce(player_sender.display_name, 'Player')
            when message_row.sender_type = 'staff_user' then coalesce(staff_sender.display_name, 'Administrator')
            when thread_row.story_character_name is not null then thread_row.story_character_name
            else 'System'
          end,
          'senderReference', case
            when message_row.sender_type = 'player'
              and player_sender.player_identifier is not null
              and player_sender.player_identifier !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
              then player_sender.player_identifier
            when message_row.sender_type = 'system' and thread_row.story_character_key is not null
              then thread_row.story_character_key
            else null
          end,
          'body', case when message_row.hidden_at is null then message_row.body else 'Message removed by an administrator.' end,
          'moderated', message_row.hidden_at is not null,
          'self', message_row.sender_type = 'player' and message_row.sender_player_id = p_player_id,
          'createdAt', message_row.created_at
        ) as payload
      from (
        select saved.*
        from public.messages as saved
        where saved.game_session_id = p_game_session_id
          and saved.thread_id = p_thread_id
          and (
            p_before_created_at is null
            or (saved.created_at, saved.public_message_id) < (p_before_created_at, p_before_public_message_id)
          )
        order by saved.created_at desc, saved.public_message_id desc
        limit p_message_limit + 1
      ) as message_row
      left join public.players as player_sender
        on player_sender.game_session_id = message_row.game_session_id
        and player_sender.id = message_row.sender_player_id
      left join public.staff_users as staff_sender
        on staff_sender.id = message_row.sender_staff_user_id
    ) as message_payload
  ) as message_values
  where thread_row.game_session_id = p_game_session_id
    and thread_row.id = p_thread_id;
$function$;

create or replace function public.read_player_message_thread_page_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_thread_public_id text,
  p_message_limit integer,
  p_before_created_at timestamptz,
  p_before_public_message_id text
)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $function$
declare
  v_thread_id uuid;
  v_joined_at timestamptz;
  v_last_read_at timestamptz;
  v_payload jsonb;
begin
  if p_game_session_id is null
    or p_player_id is null
    or p_thread_public_id is null
    or p_thread_public_id !~ '^thr_[0-9a-f]{32}$'
    or p_message_limit is null or p_message_limit not between 1 and 100
    or (p_before_created_at is null) <> (p_before_public_message_id is null)
    or (p_before_created_at is not null and not isfinite(p_before_created_at))
    or (p_before_public_message_id is not null and p_before_public_message_id !~ '^msg_[0-9a-f]{32}$')
  then
    raise exception 'PLAYER_MESSAGE_THREAD_READ_INVALID' using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from public.players as player_row
    where player_row.id = p_player_id
      and player_row.game_session_id = p_game_session_id
      and player_row.status = 'active'
  ) then
    raise exception 'PLAYER_MESSAGES_SCOPE_FORBIDDEN' using errcode = 'P0001';
  end if;

  select
    thread_row.id,
    participant_row.joined_at,
    participant_row.last_read_at
  into
    v_thread_id,
    v_joined_at,
    v_last_read_at
  from public.message_thread_participants as participant_row
  join public.message_threads as thread_row
    on thread_row.game_session_id = participant_row.game_session_id
    and thread_row.id = participant_row.thread_id
  where participant_row.game_session_id = p_game_session_id
    and participant_row.player_id = p_player_id
    and thread_row.public_thread_id = p_thread_public_id
    and thread_row.retention_until > now();

  if v_thread_id is null then
    raise exception 'PLAYER_MESSAGE_THREAD_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- A public boundary is usable only for the exact admitted conversation.
  if p_before_created_at is not null and not exists (
    select 1
    from public.messages as boundary
    where boundary.game_session_id = p_game_session_id
      and boundary.thread_id = v_thread_id
      and boundary.created_at = p_before_created_at
      and boundary.public_message_id = p_before_public_message_id
  ) then
    raise exception 'PLAYER_MESSAGE_THREAD_CURSOR_INVALID' using errcode = 'P0001';
  end if;

  v_payload := public.private_player_message_thread_payload_v2(
    p_game_session_id,
    p_player_id,
    v_thread_id,
    v_joined_at,
    v_last_read_at,
    p_message_limit,
    p_before_created_at,
    p_before_public_message_id
  );

  if v_payload is null then
    raise exception 'PLAYER_MESSAGE_THREAD_NOT_FOUND' using errcode = 'P0001';
  end if;

  return v_payload;
end;
$function$;

-- Inbox and Search still use this existing first-page projection.
create or replace function public.private_player_message_thread_payload_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_thread_id uuid,
  p_joined_at timestamptz,
  p_last_read_at timestamptz,
  p_message_limit integer
)
returns jsonb
language sql
stable
set search_path = ''
as $function$
  select public.private_player_message_thread_payload_v2(
    p_game_session_id, p_player_id, p_thread_id, p_joined_at, p_last_read_at, p_message_limit, null, null
  );
$function$;

-- Keep the original first-page RPC and default available to installed callers.
create or replace function public.read_player_message_thread_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_thread_public_id text,
  p_message_limit integer default 100
)
returns jsonb
language sql
security definer
stable
set search_path = ''
as $function$
  select public.read_player_message_thread_page_v1(
    p_game_session_id, p_player_id, p_thread_public_id, p_message_limit, null, null
  );
$function$;

revoke all on function public.private_player_message_thread_payload_v1(uuid, uuid, uuid, timestamptz, timestamptz, integer)
  from public, anon, authenticated, service_role;
revoke all on function public.private_player_message_thread_payload_v2(uuid, uuid, uuid, timestamptz, timestamptz, integer, timestamptz, text)
  from public, anon, authenticated, service_role;
revoke all on function public.read_player_message_thread_page_v1(uuid, uuid, text, integer, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.read_player_message_thread_page_v1(uuid, uuid, text, integer, timestamptz, text)
  to service_role;

comment on function public.read_player_message_thread_page_v1(uuid, uuid, text, integer, timestamptz, text) is
  'Reads a bounded exact history window for an active Player in a retained conversation, with the existing Player moderation projection.';

commit;
