begin;

create function private.progression_skill_benefit_available_v1(p_public_skill_id text, p_capability text)
returns boolean
language sql immutable security invoker set search_path = ''
as $function$
  select (p_public_skill_id, p_capability) is not distinct from
    ('skl_workshop_basics_v1'::text, 'progression.production.basics'::text);
$function$;

revoke all on function private.progression_skill_benefit_available_v1(text, text)
  from public, anon, authenticated, service_role;

create or replace function public.unlock_player_progression_skill_atomic_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_public_skill_id text,
  p_idempotency_key text
)
returns table (
  unlock_outcome text,
  command_id text,
  unlock_id text,
  skill_id text,
  remaining_skill_points integer,
  unlocked_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_existing public.progression_command_audit%rowtype;
  v_profile public.player_progression_profiles%rowtype;
  v_skill public.progression_skill_definitions%rowtype;
  v_unlock public.player_progression_skills%rowtype;
  v_command public.progression_command_audit%rowtype;
  v_available integer;
  v_tracks integer;
begin
  if p_public_skill_id is null or p_public_skill_id !~ '^skl_[a-z0-9_]{3,64}_v1$'
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$' then
    raise exception 'PROGRESSION_SKILL_UNLOCK_INVALID' using errcode = 'P0001';
  end if;
  perform public.ensure_player_progression_profile_v1(p_game_session_id, p_player_id);
  select * into v_existing from public.progression_command_audit
  where game_session_id = p_game_session_id and player_id = p_player_id
    and actor_type = 'player' and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.command_type <> 'unlock_skill' or v_existing.target_public_id <> p_public_skill_id then
      raise exception 'PROGRESSION_IDEMPOTENCY_CONFLICT' using errcode = 'P0001';
    end if;
    select * into v_unlock from public.player_progression_skills
    where game_session_id = p_game_session_id and player_id = p_player_id and public_skill_id = p_public_skill_id;
    select * into v_profile from public.player_progression_profiles
    where game_session_id = p_game_session_id and player_id = p_player_id;
    return query select 'replayed'::text, v_existing.public_command_id, v_unlock.public_unlock_id,
      p_public_skill_id, (v_profile.earned_skill_points + v_profile.bonus_skill_points - v_profile.spent_skill_points), v_unlock.unlocked_at;
    return;
  end if;
  select * into v_profile from public.player_progression_profiles
  where game_session_id = p_game_session_id and player_id = p_player_id for update;
  select * into v_skill from public.progression_skill_definitions
  where public_skill_id = p_public_skill_id and active = true;
  if not found then raise exception 'PROGRESSION_SKILL_NOT_FOUND' using errcode = 'P0001'; end if;
  if not private.progression_skill_benefit_available_v1(v_skill.public_skill_id, v_skill.access_capability) then
    raise exception 'PROGRESSION_SKILL_BENEFIT_UNAVAILABLE' using errcode = 'P0001';
  end if;
  if v_profile.level < v_skill.minimum_level then raise exception 'PROGRESSION_SKILL_LEVEL_REQUIRED' using errcode = 'P0001'; end if;
  if v_skill.prerequisite_skill_id is not null and not exists (
    select 1 from public.player_progression_skills
    where game_session_id = p_game_session_id and player_id = p_player_id
      and public_skill_id = v_skill.prerequisite_skill_id
  ) then raise exception 'PROGRESSION_SKILL_PREREQUISITE_REQUIRED' using errcode = 'P0001'; end if;
  if exists (
    select 1 from public.player_progression_skills
    where game_session_id = p_game_session_id and player_id = p_player_id and public_skill_id = p_public_skill_id
  ) then raise exception 'PROGRESSION_SKILL_ALREADY_UNLOCKED' using errcode = 'P0001'; end if;
  v_available := v_profile.earned_skill_points + v_profile.bonus_skill_points - v_profile.spent_skill_points;
  if v_available < v_skill.cost then raise exception 'PROGRESSION_SKILL_POINTS_INSUFFICIENT' using errcode = 'P0001'; end if;
  insert into public.player_progression_skills (game_session_id, player_id, public_skill_id)
  values (p_game_session_id, p_player_id, p_public_skill_id) returning * into v_unlock;
  update public.player_progression_profiles
  set spent_skill_points = spent_skill_points + v_skill.cost, updated_at = now()
  where game_session_id = p_game_session_id and player_id = p_player_id
  returning * into v_profile;
  insert into public.progression_command_audit (
    game_session_id, player_id, actor_type, command_type,
    target_public_id, idempotency_key, outcome
  ) values (
    p_game_session_id, p_player_id, 'player', 'unlock_skill',
    p_public_skill_id, p_idempotency_key, 'applied'
  ) returning * into v_command;
  perform public.increment_player_progression_counter_v1(p_game_session_id,p_player_id,'skills.unlocked',1);
  select count(distinct definition.track)::integer into v_tracks
  from public.player_progression_skills as unlocked
  join public.progression_skill_definitions as definition
    on definition.public_skill_id = unlocked.public_skill_id
  where unlocked.game_session_id = p_game_session_id and unlocked.player_id = p_player_id;
  perform public.increment_player_progression_counter_v1(p_game_session_id,p_player_id,'specialization.tracks',0);
  update public.player_progression_counters
  set counter_value = v_tracks, updated_at = now()
  where game_session_id = p_game_session_id and player_id = p_player_id and counter_key = 'specialization.tracks';
  perform public.evaluate_player_progression_achievements_v1(p_game_session_id,p_player_id);
  return query select 'applied'::text, v_command.public_command_id, v_unlock.public_unlock_id,
    p_public_skill_id, (v_profile.earned_skill_points + v_profile.bonus_skill_points - v_profile.spent_skill_points), v_unlock.unlocked_at;
end;
$function$;

create function public.read_player_progression_with_benefits_v1(p_game_session_id uuid, p_player_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $function$
declare
  v_progression jsonb;
  v_skills jsonb;
  v_licenses jsonb;
begin
  v_progression := public.read_player_progression_v1(p_game_session_id, p_player_id);
  select coalesce(jsonb_agg(
    case when support.available
      then skill.item || '{"benefitAvailable":true}'::jsonb
      else skill.item || '{"benefitAvailable":false,"description":"Gameplay benefit unavailable."}'::jsonb
    end order by skill.position
  ), '[]'::jsonb)
  into v_skills
  from jsonb_array_elements(v_progression->'skills') with ordinality as skill(item, position)
  cross join lateral (
    select private.progression_skill_benefit_available_v1(skill.item->>'id', skill.item->>'capability') as available
  ) as support;

  select coalesce(jsonb_agg(
    case when exists (
      select 1 from jsonb_array_elements(v_skills) as skill(item)
      where skill.item->>'unlockId' = license.item->>'id'
        and skill.item->'benefitAvailable' = 'true'::jsonb
    ) then license.item
    else license.item || '{"status":"Benefit unavailable","description":"Previously unlocked. Gameplay benefit unavailable."}'::jsonb
    end order by license.position
  ), '[]'::jsonb)
  into v_licenses
  from jsonb_array_elements(v_progression->'licenses') with ordinality as license(item, position);

  return v_progression || jsonb_build_object('skills', v_skills, 'licenses', v_licenses);
end;
$function$;

revoke all on function public.read_player_progression_with_benefits_v1(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.read_player_progression_with_benefits_v1(uuid, uuid) to service_role;

comment on function public.read_player_progression_with_benefits_v1(uuid, uuid) is
  'Scoped Progression read with authoritative skill benefit availability. Existing unlocks and their receipts remain recorded, including skills without a live benefit.';

commit;
