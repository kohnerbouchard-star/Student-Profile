begin;

create function public.read_staff_message_history_v1(
  p_game_session_id uuid,
  p_staff_user_id uuid,
  p_thread_public_id text,
  p_before_public_message_id text,
  p_limit integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_thread_id uuid;
  v_before_created_at timestamptz;
  v_messages jsonb;
begin
  if p_game_session_id is null
    or p_staff_user_id is null
    or p_thread_public_id is null or p_thread_public_id !~ '^thr_[0-9a-f]{32}$'
    or p_before_public_message_id is null or p_before_public_message_id !~ '^msg_[0-9a-f]{32}$'
    or p_limit is null or p_limit not between 1 and 51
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

  select thread_row.id
  into v_thread_id
  from public.message_threads as thread_row
  where thread_row.game_session_id = p_game_session_id
    and thread_row.public_thread_id = p_thread_public_id;

  if not found then
    raise exception 'ADMIN_MESSAGE_THREAD_NOT_FOUND' using errcode = 'P0001';
  end if;

  select message_row.created_at
  into v_before_created_at
  from public.messages as message_row
  where message_row.game_session_id = p_game_session_id
    and message_row.thread_id = v_thread_id
    and message_row.public_message_id = p_before_public_message_id;

  if not found then
    raise exception 'ADMIN_MESSAGE_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- Resolve cursor time from storage even when the rendered timestamp has fewer decimal places.
  with page as materialized (
    select message_row.*
    from public.messages as message_row
    where message_row.game_session_id = p_game_session_id
      and message_row.thread_id = v_thread_id
      and (message_row.created_at, message_row.public_message_id)
        < (v_before_created_at, p_before_public_message_id)
    order by message_row.created_at desc, message_row.public_message_id desc
    limit p_limit
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', message_row.public_message_id,
        'senderType', message_row.sender_type,
        'senderName', case message_row.sender_type
          when 'player' then coalesce(player_sender.display_name, 'Player')
          when 'staff_user' then coalesce(staff_sender.display_name, 'Administrator')
          else 'System'
        end,
        'body', message_row.body,
        'hidden', message_row.hidden_at is not null,
        'hiddenReason', message_row.hidden_reason,
        'createdAt', message_row.created_at
      )
      order by message_row.created_at desc, message_row.public_message_id desc
    ),
    '[]'::jsonb
  )
  into v_messages
  from page as message_row
  left join public.players as player_sender
    on player_sender.id = message_row.sender_player_id
    and player_sender.game_session_id = message_row.game_session_id
  left join public.staff_users as staff_sender
    on staff_sender.id = message_row.sender_staff_user_id;

  return jsonb_build_object('threadId', p_thread_public_id, 'messages', v_messages);
end;
$function$;

revoke all on function public.read_staff_message_history_v1(uuid, uuid, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.read_staff_message_history_v1(uuid, uuid, text, text, integer)
  to service_role;

notify pgrst, 'reload schema';

commit;
