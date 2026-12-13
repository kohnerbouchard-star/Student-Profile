begin;

create or replace function public.read_admin_message_threads_v2(
  p_game_session_id uuid,
  p_staff_user_id uuid,
  p_status text,
  p_limit integer,
  p_offset integer,
  p_query text
)
returns jsonb
language plpgsql
security definer
stable
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_status text := nullif(lower(btrim(coalesce(p_status, ''))), '');
  v_query text := nullif(lower(btrim(p_query)), '');
  v_private_reference constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
  v_message_limit constant integer := 100;
  v_result jsonb;
begin
  if p_game_session_id is null
    or p_staff_user_id is null
    or (
      v_status is not null
      and v_status not in ('active', 'disabled', 'closed')
    )
    or p_limit is null or p_limit not between 1 and 51
    or p_offset is null or p_offset not between 0 and 10000
    or (p_query is not null and (v_query is null or char_length(v_query) > 100))
  then
    raise exception 'ADMIN_MESSAGES_READ_INVALID' using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from public.game_sessions as game_row
    where game_row.id = p_game_session_id
      and game_row.owner_staff_user_id = p_staff_user_id
  ) then
    raise exception 'ADMIN_MESSAGES_SCOPE_FORBIDDEN' using errcode = 'P0001';
  end if;

  -- Select the thread page after filtering; one retained body match can point to its review page.
  with selected_threads as materialized (
    select thread_row.*, body_match.public_message_id as match_message_id, body_match.created_at as match_created_at
    from public.message_threads as thread_row
    left join lateral (
      select message_row.public_message_id, message_row.created_at
      from public.messages as message_row
      where v_query is not null
        and message_row.game_session_id = p_game_session_id
        and message_row.thread_id = thread_row.id
        and strpos(lower(btrim(message_row.body)), v_query) > 0
      order by message_row.created_at desc, message_row.public_message_id desc
      limit 1
    ) as body_match on true
    where thread_row.game_session_id = p_game_session_id
      and (v_status is null or thread_row.status = v_status)
      and (
        v_query is null
        or strpos(lower(btrim(thread_row.title)), v_query) > 0
        or strpos(lower(btrim(thread_row.contract_key)), v_query) > 0
        or strpos(lower(thread_row.thread_type), v_query) > 0
        or body_match.public_message_id is not null
        or exists (
          select 1
          from (
            select player_row.player_identifier, player_row.display_name, player_row.roster_label
            from public.message_thread_participants as participant_row
            join public.players as player_row
              on player_row.game_session_id = participant_row.game_session_id
              and player_row.id = participant_row.player_id
            where participant_row.game_session_id = p_game_session_id
              and participant_row.thread_id = thread_row.id
            order by player_row.display_name, player_row.player_identifier
            limit 500
          ) as participant
          where strpos(lower(btrim(participant.display_name)), v_query) > 0
            or strpos(lower(btrim(participant.roster_label)), v_query) > 0
            or (
              participant.player_identifier !~* v_private_reference
              and strpos(lower(btrim(participant.player_identifier)), v_query) > 0
            )
        )
        or exists (
          select 1
          from (
            select case message_row.sender_type
              when 'player' then coalesce(player_sender.display_name, 'Player')
              when 'staff_user' then coalesce(staff_sender.display_name, 'Administrator')
              else 'System'
            end as sender_name
            from public.messages as message_row
            left join public.players as player_sender
              on player_sender.id = message_row.sender_player_id
              and player_sender.game_session_id = message_row.game_session_id
            left join public.staff_users as staff_sender
              on staff_sender.id = message_row.sender_staff_user_id
            where message_row.game_session_id = p_game_session_id
              and message_row.thread_id = thread_row.id
            order by message_row.created_at desc, message_row.public_message_id desc
            limit v_message_limit
          ) as message
          where strpos(lower(btrim(message.sender_name)), v_query) > 0
        )
      )
    order by thread_row.updated_at desc, thread_row.public_thread_id desc
    limit p_limit
    offset p_offset
  )
  select jsonb_build_object(
    'threads', coalesce(
      jsonb_agg(
        thread_payload.payload
        order by thread_payload.updated_at desc, thread_payload.public_thread_id desc
      ),
      '[]'::jsonb
    ),
    'returned', count(*)::integer
  )
  into v_result
  from (
    select
      thread_row.updated_at,
      thread_row.public_thread_id,
      jsonb_build_object(
        'id', thread_row.public_thread_id,
        'type', thread_row.thread_type,
        'title', thread_row.title,
        'contractKey', thread_row.contract_key,
        'allowPlayerReplies', thread_row.allow_player_replies,
        'status', thread_row.status,
        'moderationReason', thread_row.moderation_reason,
        'retentionUntil', thread_row.retention_until,
        'createdAt', thread_row.created_at,
        'updatedAt', thread_row.updated_at,
        'participants', participant_values.participants,
        'messages', message_values.messages
      ) || case
        when thread_row.match_message_id is not null
          and (message_values.contains_match or match_context.before_message_id is not null)
        then jsonb_build_object('messageMatch', jsonb_build_object(
          'messageId', thread_row.match_message_id,
          'before', match_context.before_message_id
        ))
        else '{}'::jsonb
      end as payload
    from selected_threads as thread_row
    cross join lateral (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'reference', case
              when player_row.player_identifier ~* v_private_reference
                then null
              else player_row.player_identifier
            end,
            'displayName', player_row.display_name,
            'rosterLabel', player_row.roster_label,
            'lastReadAt', participant_row.last_read_at
          )
          order by player_row.display_name, player_row.player_identifier
        ),
        '[]'::jsonb
      ) as participants
      from public.message_thread_participants as participant_row
      join public.players as player_row
        on player_row.game_session_id = participant_row.game_session_id
        and player_row.id = participant_row.player_id
      where participant_row.game_session_id = p_game_session_id
        and participant_row.thread_id = thread_row.id
    ) as participant_values
    cross join lateral (
      select coalesce(
        jsonb_agg(
          message_payload.payload
          order by message_payload.created_at asc, message_payload.public_message_id asc
        ),
        '[]'::jsonb
      ) as messages,
      coalesce(bool_or(message_payload.public_message_id = thread_row.match_message_id), false) as contains_match
      from (
        select
          message_row.created_at,
          message_row.public_message_id,
          jsonb_build_object(
            'id', message_row.public_message_id,
            'senderType', message_row.sender_type,
            'senderName', case
              when message_row.sender_type = 'player' then coalesce(player_sender.display_name, 'Player')
              when message_row.sender_type = 'staff_user' then coalesce(staff_sender.display_name, 'Administrator')
              else 'System'
            end,
            'body', message_row.body,
            'hidden', message_row.hidden_at is not null,
            'hiddenReason', message_row.hidden_reason,
            'createdAt', message_row.created_at
          ) as payload
        from public.messages as message_row
        left join public.players as player_sender
          on player_sender.id = message_row.sender_player_id
          and player_sender.game_session_id = message_row.game_session_id
        left join public.staff_users as staff_sender
          on staff_sender.id = message_row.sender_staff_user_id
        where message_row.game_session_id = p_game_session_id
          and message_row.thread_id = thread_row.id
        order by message_row.created_at desc, message_row.public_message_id desc
        limit v_message_limit
      ) as message_payload
    ) as message_values
    left join lateral (
      -- The older page uses a strict before cursor, so use the immediate newer row.
      select newer.public_message_id as before_message_id
      from public.messages as newer
      where thread_row.match_message_id is not null
        and not message_values.contains_match
        and newer.game_session_id = p_game_session_id
        and newer.thread_id = thread_row.id
        and (newer.created_at, newer.public_message_id) > (thread_row.match_created_at, thread_row.match_message_id)
      order by newer.created_at asc, newer.public_message_id asc
      limit 1
    ) as match_context on true
  ) as thread_payload;

  return coalesce(
    v_result,
    jsonb_build_object('threads', '[]'::jsonb, 'returned', 0)
  );
end;
$function$;

notify pgrst, 'reload schema';

commit;
