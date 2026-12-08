-- After replaying a fresh disposable stack, load crafting-progression-fixture.sql
-- and this file in the same psql session with ON_ERROR_STOP=1.
begin;
set local time zone 'UTC';
select pg_temp.seed_crafting_progression_fixture();

do $crafting_progression$
declare
  game_id constant uuid := '7b010000-0000-4000-8000-000000000010';
  other_game_id constant uuid := '7b010000-0000-4000-8000-000000000011';
  fixture_player_id constant uuid := '7b010000-0000-4000-8000-000000000020';
  other_player_id constant uuid := '7b010000-0000-4000-8000-000000000021';
  recipe_key constant text := 'recipe.audit-workshop-progression.v1';
  skill_key constant text := 'skl_workshop_basics_v1';
  account_id uuid;
  ingredient_id uuid;
  result_item_id uuid;
  job_key text;
  claim_key text;
  ledger_count bigint;
  response jsonb;
  award public.progression_events%rowtype;
  failed_game_state text;
  failed_start_key text;
  invalid_time timestamptz;
begin
  select id into strict ingredient_id from public.game_items
  where game_session_id = game_id and canonical_key = 'audit-crafting-ingredient';
  select id into strict result_item_id from public.game_items
  where game_session_id = game_id and canonical_key = 'audit-crafting-result';
  account_id := economy_private.ensure_player_inventory_account_v2(game_id, fixture_player_id);
  select count(*) into ledger_count from public.ledger_entries as entry where entry.game_session_id = game_id;

  if public.has_player_workshop_basics_v1(game_id, fixture_player_id) is distinct from false then
    raise exception 'Workshop guidance was available before progression';
  end if;

  with cancelled_job as (
    select public.start_player_crafting_job_v1(game_id, fixture_player_id, recipe_key, 1, '{}', 'craft-cancel-start') as started
  ) select public.cancel_player_crafting_job_v1(game_id, fixture_player_id, cancelled_job.started->>'jobKey', 'craft-cancel')
    into response from cancelled_job;
  if response->>'status' is distinct from 'cancelled' then
    raise exception 'Fixture cancellation did not use the normal command';
  end if;

  update public.game_settings set difficulty_preset = 'hard' where game_session_id = game_id;
  select 'craft-failed-' || attempt into strict failed_start_key
  from generate_series(1, 1000) as candidates(attempt)
  where public.crafting_deterministic_basis_points_v1(
    game_id || ':' || fixture_player_id || ':craft-failed-' || attempt || ':failure'
  ) < 250
  order by attempt limit 1;
  response := public.start_player_crafting_job_v1(game_id, fixture_player_id, recipe_key, 1, '{}', failed_start_key);
  job_key := response->>'jobKey';
  update public.crafting_jobs as job set completes_at = statement_timestamp() - interval '1 second'
  where job.game_session_id = game_id and job.player_id = fixture_player_id and job.public_id = job_key and job.status = 'in_progress';
  response := public.claim_player_crafting_job_v1(game_id, fixture_player_id, job_key, 'craft-failed-claim');
  if response->>'outcome' is distinct from 'failed'
    or exists (select from public.progression_events as event where event.game_session_id = game_id)
  then raise exception 'A failed or cancelled job granted Crafting progression'; end if;
  update public.game_settings set difficulty_preset = 'easy' where game_session_id = game_id;

  for claim_number in 1..13 loop
    response := public.start_player_crafting_job_v1(game_id, fixture_player_id, recipe_key, 1, '{}', 'craft-start-' || claim_number);
    job_key := response->>'jobKey';
    claim_key := 'craft-claim-' || claim_number;
    if response->>'outcome' is distinct from 'created' then
      raise exception 'Fixture recipe did not start: %', response;
    end if;

    if claim_number = 1 then
      begin
        perform public.claim_player_crafting_job_v1(game_id, fixture_player_id, job_key, claim_key);
        raise exception 'Crafting claim accepted a job before the deadline';
      exception when raise_exception then
        if sqlerrm <> 'CRAFTING_JOB_NOT_READY' then raise; end if;
      end;
    end if;

    -- Same disposable deadline adjustment as the connected Crafting runner.
    update public.crafting_jobs as job set completes_at = statement_timestamp() - interval '1 second'
    where job.game_session_id = game_id and job.player_id = fixture_player_id and job.public_id = job_key and job.status = 'in_progress';
    if not found then raise exception 'Fixture deadline update lost its scoped job'; end if;

    if claim_number = 1 then
      begin
        perform public.claim_player_crafting_job_v1(game_id, other_player_id, job_key, claim_key);
        raise exception 'Crafting claim accepted a different Player';
      exception when raise_exception then
        if sqlerrm <> 'CRAFTING_JOB_NOT_FOUND' then raise; end if;
      end;
      begin
        perform public.claim_player_crafting_job_v1(other_game_id, fixture_player_id, job_key, claim_key);
        raise exception 'Crafting claim accepted a different game';
      exception when raise_exception then
        if sqlerrm <> 'CRAFTING_JOB_NOT_FOUND' then raise; end if;
      end;

      foreach failed_game_state in array array['paused', 'archived'] loop
        begin
          update public.game_sessions set lifecycle_state = failed_game_state,
            status = case when failed_game_state = 'paused' then 'disabled' else 'archived' end
          where id = game_id;
          perform public.claim_player_crafting_job_v1(game_id, fixture_player_id, job_key, claim_key);
          raise exception 'Crafting claim accepted lifecycle state %', failed_game_state;
        exception when raise_exception then
          if sqlerrm <> 'CRAFTING_PLAYER_SCOPE_INACTIVE' then raise; end if;
        end;
      end loop;

      begin
        response := public.claim_player_crafting_job_v1(game_id, fixture_player_id, job_key, claim_key);
        if response->>'outcome' is distinct from 'claimed' or not exists (
          select from public.progression_events as event where event.game_session_id = game_id
            and event.source_public_id = job_key and event.experience_delta = 80
        ) then
          raise exception 'Award and successful claim were not visible in the same transaction';
        end if;
        raise exception using errcode = 'PZ001', message = 'Fixture interruption before commit';
      exception when sqlstate 'PZ001' then
        null;
      end;

      if exists (select from public.progression_events as event where event.game_session_id = game_id)
        or exists (select from public.inventory_holdings as holding where holding.inventory_account_id = account_id and holding.game_item_id = result_item_id)
        or not exists (
          select from public.crafting_jobs as job
          where job.game_session_id = game_id and job.public_id = job_key and job.status = 'in_progress'
        ) then
        raise exception 'Interrupted claim left a committed award, output, or claimed job';
      end if;
    end if;

    response := public.claim_player_crafting_job_v1(game_id, fixture_player_id, job_key, claim_key);
    if response->>'outcome' is distinct from 'claimed' then raise exception 'Crafting claim failed: %', response; end if;
    select event.* into strict award from public.progression_events as event
    where event.game_session_id = game_id and event.player_id = fixture_player_id and event.source_public_id = job_key;
    if award.source_domain <> 'crafting' or award.source_event_type <> 'crafting.recipe.completed'
      or award.idempotency_key <> 'crafting-claim:' || job_key
      or award.occurred_at is distinct from (response->>'claimedAt')::timestamptz
      or award.experience_delta <> (case when claim_number < 13 then 80 else 0 end)
      or award.award_outcome <> (case when claim_number < 13 then 'applied' else 'capped' end)
    then raise exception 'Incorrect claim award or daily cap'; end if;

    if claim_number = 1 then
      response := public.claim_player_crafting_job_v1(game_id, fixture_player_id, job_key, 'craft-retry-different-client-key');
      if response->>'outcome' is distinct from 'replayed' then raise exception 'Claim retry did not replay'; end if;
      if (select event_outcome from public.record_progression_integration_event_v1(
        game_id, fixture_player_id, 'crafting', 'crafting.recipe.completed', job_key, 'duplicate-delivery', award.occurred_at
      )) is distinct from 'replayed' then raise exception 'Duplicate source event did not replay'; end if;

      foreach invalid_time in array array[now() - interval '31 days', now() + interval '6 minutes'] loop
        begin
          perform public.record_progression_integration_event_v1(
            game_id, fixture_player_id, 'crafting', 'crafting.recipe.completed', job_key, 'rejected-event-time', invalid_time
          );
          raise exception 'Event age boundary was bypassed';
        exception when raise_exception then
          if sqlerrm <> 'PROGRESSION_EVENT_INVALID' then raise; end if;
        end;
      end loop;

      begin
        perform public.unlock_player_progression_skill_atomic_v1(game_id, fixture_player_id, skill_key, 'premature-skill');
        raise exception 'Workshop Basics unlocked after just 80 XP';
      exception when raise_exception then
        if sqlerrm <> 'PROGRESSION_SKILL_LEVEL_REQUIRED' then raise; end if;
      end;
    elsif claim_number = 2 then
      if public.has_player_workshop_basics_v1(game_id, fixture_player_id) is distinct from false
        or not exists (
          select from public.player_progression_profiles as profile
          where profile.game_session_id = game_id and profile.player_id = fixture_player_id
            and profile.experience = 160 and profile.level = 2 and profile.earned_skill_points = 1
        ) then raise exception 'Two claims did not earn the required level and workshop point'; end if;

      if (select unlock_outcome from public.unlock_player_progression_skill_atomic_v1(
        game_id, fixture_player_id, skill_key, 'unlock-workshop-basics'
      )) is distinct from 'applied' then
        raise exception 'Workshop Basics did not unlock';
      end if;
      if public.has_player_workshop_basics_v1(game_id, fixture_player_id) is distinct from true
        or public.has_player_workshop_basics_v1(game_id, other_player_id) is distinct from false
        or public.has_player_workshop_basics_v1(other_game_id, fixture_player_id) is distinct from false
      then raise exception 'Workshop entitlement did not follow the actual scoped skill unlock'; end if;
    end if;
  end loop;

  if (select count(*) from public.progression_events as event where event.game_session_id = game_id) <> 13
    or (select sum(experience_delta) from public.progression_events as event where event.game_session_id = game_id) <> 960
    or (select count(*) from public.progression_events as event where event.game_session_id = other_game_id) <> 0
    or (select count(*) from public.progression_events as event where event.player_id = other_player_id) <> 0
    or (select count(*) from public.crafting_job_transitions as transition
      where transition.game_session_id = game_id and transition.action = 'crafting.job_claimed') <> 13
  then raise exception 'Progression did not retain exactly one award receipt per successful Crafting claim'; end if;

  if not exists (
    select from public.inventory_holdings as holding
    where holding.inventory_account_id = account_id and holding.game_item_id = ingredient_id
      and holding.quantity_owned = 4 and holding.quantity_reserved = 0 and holding.average_unit_cost = 5
  ) or not exists (
    select from public.inventory_holdings as holding
    where holding.inventory_account_id = account_id and holding.game_item_id = result_item_id
      and holding.quantity_owned = 39 and holding.quantity_reserved = 0
  ) or (select count(*) from public.ledger_entries as entry where entry.game_session_id = game_id) <> ledger_count
  then raise exception 'Crafting quantities, unit cost, or money journal changed beyond the existing claim contract'; end if;
end;
$crafting_progression$;

do $rpc_grants$
declare
  entitlement constant regprocedure := 'public.has_player_workshop_basics_v1(uuid,uuid)';
  trigger_helper constant regprocedure := 'economy_private.record_crafting_claim_progression_v1()';
begin
  if has_function_privilege('anon', entitlement, 'EXECUTE')
    or has_function_privilege('authenticated', entitlement, 'EXECUTE')
    or not has_function_privilege('service_role', entitlement, 'EXECUTE')
    or has_function_privilege('anon', trigger_helper, 'EXECUTE')
    or has_function_privilege('authenticated', trigger_helper, 'EXECUTE')
    or has_function_privilege('service_role', trigger_helper, 'EXECUTE')
  then raise exception 'Unexpected Crafting progression function privileges'; end if;
end;
$rpc_grants$;

rollback;
select 'CRAFTING_PROGRESSION_DATABASE_PASSED';
