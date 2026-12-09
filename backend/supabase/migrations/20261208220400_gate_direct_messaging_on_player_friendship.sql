begin;

create table public.message_player_friendships (
  game_session_id uuid not null references public.game_sessions(id) on delete cascade,
  player_low uuid not null,
  player_high uuid not null,
  requested_by uuid not null,
  status text not null check (status in ('pending', 'accepted', 'removed')),
  revision bigint not null check (revision between 1 and 9007199254740991),
  primary key (game_session_id, player_low, player_high),
  check (player_low < player_high and requested_by in (player_low, player_high)),
  foreign key (game_session_id, player_low) references public.players(game_session_id, id) on delete cascade,
  foreign key (game_session_id, player_high) references public.players(game_session_id, id) on delete cascade
);
create index message_player_friendships_reverse_idx
  on public.message_player_friendships (game_session_id, player_high, player_low);
alter table public.message_player_friendships enable row level security;
revoke all on public.message_player_friendships from public, anon, authenticated;

create function public.read_player_message_friends_v1(p_game uuid, p_actor uuid, p_prefix text)
returns jsonb language plpgsql security definer stable set search_path = '' as $$
declare
  v_prefix text := nullif(btrim(p_prefix), '');
  v_enabled boolean;
  v_active boolean;
  v_rows jsonb;
begin
  if not exists(select 1 from public.players where game_session_id=p_game and id=p_actor and status='active') then
    raise exception 'PLAYER_MESSAGES_SCOPE_FORBIDDEN';
  end if;
  select status='active' into v_active from public.game_sessions where id=p_game;
  v_enabled := coalesce((select player_threads_enabled from public.message_game_policies where game_session_id=p_game),true);
  if v_prefix is not null and (length(v_prefix) not between 2 and 60 or v_prefix ~ '[[:cntrl:]]') then
    raise exception 'PLAYER_MESSAGE_FRIEND_INVALID';
  end if;
  if v_prefix is null or (v_enabled and v_active) then
    select coalesce(jsonb_agg(jsonb_build_object('playerId',q.player_identifier,'name',q.display_name,
      'relationship',q.relationship,'revision',q.revision) order by q.display_name,q.player_identifier),'[]'::jsonb)
    into v_rows
    from (
      select p.player_identifier,coalesce(nullif(btrim(p.display_name),''),'Player') as display_name,
        case when f.status='accepted' then 'friend'
             when f.status='pending' and f.requested_by=p_actor then 'outgoing'
             when f.status='pending' then 'incoming' else 'none' end as relationship,
        coalesce(f.revision,0) as revision
      from public.players p
      left join public.message_player_friendships f on f.game_session_id=p_game
        and f.player_low=least(p.id,p_actor) and f.player_high=greatest(p.id,p_actor)
      where p.game_session_id=p_game and p.id<>p_actor and p.status='active'
        and p.player_identifier ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$'
        and p.player_identifier !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and ((v_prefix is null and f.status in ('accepted','pending'))
          or (v_prefix is not null and starts_with(lower(coalesce(p.display_name,'')),lower(v_prefix))))
      order by coalesce(nullif(btrim(p.display_name),''),'Player'),p.player_identifier
      limit (case when v_prefix is null then 200 else 8 end)
    ) q;
  end if;
  return jsonb_build_object('canRequest',coalesce(v_active and v_enabled,false),'people',coalesce(v_rows,'[]'::jsonb));
end;
$$;

create function public.change_player_message_friend_v1(
  p_game uuid,p_actor uuid,p_peer text,p_action text,p_revision bigint
) returns void language plpgsql security definer volatile set search_path = '' as $$
declare
  v_peer uuid;
  v_low uuid;
  v_high uuid;
  v_row public.message_player_friendships%rowtype;
begin
  if p_action is null or p_action not in ('request','accept','remove') or p_revision is null or p_revision<0
    or p_peer is null or p_peer !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$'
    or p_peer ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'PLAYER_MESSAGE_FRIEND_INVALID';
  end if;
  if not exists(select 1 from public.players where game_session_id=p_game and id=p_actor and status='active') then
    raise exception 'PLAYER_MESSAGES_SCOPE_FORBIDDEN';
  end if;
  if p_action<>'remove' then
    if not exists(select 1 from public.game_sessions where id=p_game and status='active') then
      raise exception 'PLAYER_MESSAGE_GAME_NOT_ACTIVE';
    end if;
    if not coalesce((select player_threads_enabled from public.message_game_policies where game_session_id=p_game),true) then
      raise exception 'PLAYER_MESSAGE_THREADS_DISABLED';
    end if;
  end if;
  select id into v_peer from public.players where game_session_id=p_game and player_identifier=p_peer
    and (status='active' or p_action='remove') and id<>p_actor;
  if v_peer is null then raise exception 'PLAYER_MESSAGE_RECIPIENT_NOT_FOUND'; end if;
  v_low:=least(p_actor,v_peer);
  v_high:=greatest(p_actor,v_peer);

  if p_action='request' and p_revision=0 then
    insert into public.message_player_friendships(game_session_id,player_low,player_high,requested_by,status,revision)
    values(p_game,v_low,v_high,p_actor,'pending',1)
    on conflict do nothing;
    if found then return; end if;
  end if;
  select * into v_row from public.message_player_friendships
    where game_session_id=p_game and player_low=v_low and player_high=v_high for update;
  if not found or v_row.revision<>p_revision then raise exception 'PLAYER_MESSAGE_FRIEND_STALE'; end if;
  if p_action='request' and v_row.status='removed' then
    update public.message_player_friendships set status='pending',requested_by=p_actor,revision=revision+1
      where game_session_id=p_game and player_low=v_low and player_high=v_high;
  elsif p_action='accept' and v_row.status='pending' and v_row.requested_by<>p_actor then
    update public.message_player_friendships set status='accepted',revision=revision+1
      where game_session_id=p_game and player_low=v_low and player_high=v_high;
  elsif p_action='remove' and v_row.status in ('accepted','pending') then
    update public.message_player_friendships set status='removed',revision=revision+1
      where game_session_id=p_game and player_low=v_low and player_high=v_high;
  else
    raise exception 'PLAYER_MESSAGE_FRIEND_STALE';
  end if;
end;
$$;

-- Both first messages and replies use this boundary. Removal uses the same row
-- locks, so accepted delivery and removal serialize; old receipts stay readable.
create function public.require_player_message_friendship_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_other uuid; v_found boolean := false;
begin
  if new.sender_type<>'player' or not exists (
    select 1 from public.message_threads where id=new.thread_id
      and game_session_id=new.game_session_id and thread_type='player'
  ) then return new; end if;
  for v_other in select player_id from public.message_thread_participants
    where thread_id=new.thread_id and game_session_id=new.game_session_id
      and player_id<>new.sender_player_id order by player_id
  loop
    v_found:=true;
    perform 1 from public.message_player_friendships f
    where f.game_session_id=new.game_session_id
      and f.player_low=least(v_other,new.sender_player_id)
      and f.player_high=greatest(v_other,new.sender_player_id)
      and f.status='accepted'
    for share;
    if not found then raise exception 'PLAYER_MESSAGE_FRIENDSHIP_REQUIRED'; end if;
  end loop;
  if not v_found then raise exception 'PLAYER_MESSAGE_FRIENDSHIP_REQUIRED'; end if;
  return new;
end;
$$;
create trigger require_player_message_friendship_before_insert
before insert on public.messages for each row
execute function public.require_player_message_friendship_v1();

revoke all on function public.read_player_message_friends_v1(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.change_player_message_friend_v1(uuid,uuid,text,text,bigint) from public,anon,authenticated;
revoke all on function public.require_player_message_friendship_v1() from public,anon,authenticated;
grant execute on function public.read_player_message_friends_v1(uuid,uuid,text) to service_role;
grant execute on function public.change_player_message_friend_v1(uuid,uuid,text,text,bigint) to service_role;

commit;
