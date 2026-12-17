-- Run after migration replay on a disposable PostgreSQL database.
begin;

do $test$
declare
  staff constant uuid := '7c070000-0000-4000-8000-000000000010';
  game constant uuid := '7c070000-0000-4000-8000-000000000011';
  other_game constant uuid := '7c070000-0000-4000-8000-000000000012';
  actor constant uuid := '7c070000-0000-4000-8000-000000000013';
  other_actor constant uuid := '7c070000-0000-4000-8000-000000000014';
  workshop constant text := 'skl_workshop_basics_v1';
  legacy_skill constant text := 'skl_market_literacy_v1';
  unsupported text;
  legacy_unlock text;
  legacy_command text;
  result record;
  catalog jsonb;
  legacy_license jsonb;
  before_earned integer;
  before_xp bigint;
begin
  insert into public.staff_users(id, supabase_auth_user_id, email, display_name)
  values (staff, '7c070000-0000-4000-8000-000000000015', 'skill-spend@example.test', 'Skill spend fixture');
  insert into public.game_sessions(id, owner_staff_user_id, name, status, lifecycle_state)
  values (game, staff, 'Skill spend fixture', 'active', 'active'),
    (other_game, staff, 'Other game fixture', 'active', 'active');
  insert into public.players(id, game_session_id, display_name, status)
  values (actor, game, 'Skill buyer', 'active'), (other_actor, other_game, 'Other Player', 'active');
  perform public.ensure_player_progression_profile_v1(game, actor);

  -- Simulate one historical unlock with the original public receipt and cost.
  update public.player_progression_profiles
  set level = 20, experience = public.progression_level_threshold_v1(20), earned_skill_points = 20, spent_skill_points = 1
  where game_session_id = game and player_id = actor
  returning earned_skill_points, experience into before_earned, before_xp;
  insert into public.player_progression_skills(game_session_id, player_id, public_skill_id)
  values (game, actor, legacy_skill)
  returning public_unlock_id into legacy_unlock;
  insert into public.progression_command_audit(game_session_id, player_id, actor_type, command_type, target_public_id, idempotency_key, outcome)
  values (game, actor, 'player', 'unlock_skill', legacy_skill, 'historical:unlock', 'applied')
  returning public_command_id into legacy_command;

  if (select count(*) from public.progression_skill_definitions where active) <> 12 then
    raise exception 'Expected all twelve published skill definitions';
  end if;
  catalog := public.read_player_progression_with_benefits_v1(game, actor);
  select item into strict legacy_license from jsonb_array_elements(catalog->'licenses') as license(item)
  where item->>'id' = legacy_unlock;
  if catalog->>'skillPoints' is distinct from '19'
    or jsonb_array_length(catalog->'skills') <> 12
    or (select array_agg(item->>'id') from jsonb_array_elements(catalog->'skills') as skill(item)
      where item->'benefitAvailable' = 'true'::jsonb) is distinct from array[workshop]
    or not exists (select from jsonb_array_elements(catalog->'skills') as skill(item)
      where item->>'id' = legacy_skill and item->>'unlockId' = legacy_unlock
        and item->'unlocked' = 'true'::jsonb and item->'benefitAvailable' = 'false'::jsonb)
    or legacy_license->>'status' is distinct from 'Benefit unavailable'
    or (public.read_player_progression_v1(game,actor)->'skills'->0) ? 'benefitAvailable'
    or public.has_player_workshop_basics_v1(game, actor)
  then raise exception 'Progression catalog hid an earned unlock, enabled an unsupported benefit, or changed the legacy read'; end if;

  select * into strict result from public.unlock_player_progression_skill_atomic_v1(game, actor, legacy_skill, 'historical:unlock');
  if result.unlock_outcome is distinct from 'replayed' or result.unlock_id is distinct from legacy_unlock
    or result.command_id is distinct from legacy_command or result.remaining_skill_points is distinct from 19
  then raise exception 'Existing unlock receipt failed to replay exactly'; end if;

  for unsupported in select public_skill_id from public.progression_skill_definitions
    where active and public_skill_id <> workshop
  loop
    begin
      perform public.unlock_player_progression_skill_atomic_v1(game, actor, unsupported, 'attempt:' || unsupported);
      raise exception 'An unsupported skill accepted a new spending attempt';
    exception when raise_exception then
      if sqlerrm <> 'PROGRESSION_SKILL_BENEFIT_UNAVAILABLE' then raise; end if;
    end;
  end loop;
  if (select count(*) from public.player_progression_skills where game_session_id = game and player_id = actor) <> 1
    or (select count(*) from public.progression_command_audit where game_session_id = game and player_id = actor) <> 1
    or not exists (select from public.player_progression_profiles where game_session_id = game and player_id = actor
      and spent_skill_points = 1 and experience = before_xp and earned_skill_points = before_earned)
    or exists (select from public.player_progression_counters where game_session_id = game and player_id = actor)
  then raise exception 'Rejected spending changed the Player budget, earned state, history, or counters'; end if;

  select * into strict result from public.unlock_player_progression_skill_atomic_v1(game, actor, workshop, 'workshop:unlock');
  if result.unlock_outcome is distinct from 'applied' or result.remaining_skill_points is distinct from 18
    or not public.has_player_workshop_basics_v1(game, actor)
    or public.has_player_workshop_basics_v1(other_game, actor)
    or public.has_player_workshop_basics_v1(other_game, other_actor)
  then raise exception 'Workshop Basics did not charge exactly once or was exposed in the wrong scope'; end if;
  select * into strict result from public.unlock_player_progression_skill_atomic_v1(game, actor, workshop, 'workshop:unlock');
  if result.unlock_outcome is distinct from 'replayed' or result.remaining_skill_points is distinct from 18
    or (select count(*) from public.player_progression_skills where game_session_id = game and player_id = actor) <> 2
  then raise exception 'Workshop Basics replay duplicated progression or spending'; end if;

  if has_function_privilege('anon', 'public.read_player_progression_with_benefits_v1(uuid,uuid)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.read_player_progression_with_benefits_v1(uuid,uuid)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.read_player_progression_with_benefits_v1(uuid,uuid)', 'EXECUTE')
  then raise exception 'Progression support read exceeded its service-role boundary'; end if;
end;
$test$;

rollback;
select 'PROGRESSION_SKILL_SPENDING_DATABASE_PASSED';
