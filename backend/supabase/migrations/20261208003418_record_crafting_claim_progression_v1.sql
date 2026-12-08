begin;

create function economy_private.record_crafting_claim_progression_v1()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_job public.crafting_jobs%rowtype;
begin
  select job.* into v_job
  from public.crafting_jobs as job
  where job.id = new.job_id
    and job.game_session_id = new.game_session_id
    and job.player_id = new.actor_id
    and job.status = 'claimed'
    and job.claimed_at is not null
    and job.output_granted_at = job.claimed_at;

  if not found
    or new.from_status is distinct from 'in_progress'
    or new.to_status is distinct from 'claimed'
    or new.actor_type is distinct from 'player'
    or new.outcome -> 'outputGranted' is distinct from 'true'::jsonb
  then
    raise exception 'CRAFTING_PROGRESSION_SOURCE_INVALID' using errcode = 'P0001';
  end if;

  -- A claim replay never inserts a transition. The same source identity and
  -- occurrence time also make the canonical event ingress safe to redeliver.
  perform public.record_progression_integration_event_v1(
    v_job.game_session_id,
    v_job.player_id,
    'crafting',
    'crafting.recipe.completed',
    v_job.public_id,
    'crafting-claim:' || v_job.public_id,
    v_job.claimed_at
  );
  return new;
end;
$function$;

revoke all on function economy_private.record_crafting_claim_progression_v1()
  from public, anon, authenticated, service_role;

-- The existing claim command inserts this transition after posting the
-- inventory outputs. An award error rolls back the surrounding claim as well.
create trigger record_crafting_claim_progression_v1
after insert on public.crafting_job_transitions
for each row
when (new.action = 'crafting.job_claimed')
execute function economy_private.record_crafting_claim_progression_v1();

create function public.has_player_workshop_basics_v1(
  p_game_session_id uuid,
  p_player_id uuid
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select exists (
    select 1
    from public.player_progression_skills as unlocked
    join public.progression_skill_definitions as definition
      on definition.public_skill_id = unlocked.public_skill_id
    where unlocked.game_session_id = p_game_session_id
      and unlocked.player_id = p_player_id
      and definition.access_capability = 'progression.production.basics'
      and definition.active
  );
$function$;

revoke all on function public.has_player_workshop_basics_v1(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.has_player_workshop_basics_v1(uuid, uuid)
  to service_role;

comment on function public.has_player_workshop_basics_v1(uuid, uuid) is
  'Backend Crafting read entitlement for the authenticated game and Player.';

commit;
