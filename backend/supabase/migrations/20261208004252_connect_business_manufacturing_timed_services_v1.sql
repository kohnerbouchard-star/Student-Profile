begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

create function private.run_due_business_manufacturing_v1()
returns void
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '1s'
as $function$
declare
  v_now constant timestamptz := clock_timestamp();
  v_game_limit constant integer := 8;
  v_job_limit constant integer := 5;
  v_lease_seconds constant integer := 90;
  v_game_id uuid;
  v_claim record;
  v_completion_failure text;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('econovaria:business-manufacturing:v1', 0)) then
    return;
  end if;

  for v_game_id in
    select game_row.id
    from public.game_sessions as game_row
    join lateral (
      select min(candidate.due_at) as oldest_due_at
      from (
        (
          select job.queue_available_at as due_at
          from public.business_manufacturing_jobs as job
          where job.game_session_id = game_row.id
            and job.status = 'queued'
            and job.resource_state = 'reserved'
            and job.queue_available_at <= v_now
          order by job.queue_available_at, job.public_key
          limit 1
        )
        union all
        (
          select job.completes_at as due_at
          from public.business_manufacturing_jobs as job
          where job.game_session_id = game_row.id
            and job.status = 'in_progress'
            and job.resource_state = 'reserved'
            and job.completes_at <= v_now
            and (
              job.completion_next_attempt_at <= v_now
              or job.completion_attempt_count >= job.completion_max_attempts
            )
            and (
              job.completion_lease_token is null
              or job.completion_lease_expires_at <= v_now
            )
          order by job.completes_at, job.public_key
          limit 1
        )
      ) as candidate
    ) as pending on pending.oldest_due_at is not null
    where game_row.status = 'active'
      and game_row.lifecycle_state = 'active'
      and game_row.provisioning_status = 'ready'
    order by pending.oldest_due_at, game_row.id
    limit v_game_limit
    for share of game_row skip locked
  loop
    -- The shared lifecycle row lock fences every stage against pause/archive.
    begin
      perform public.start_queued_business_manufacturing_jobs_v2(v_game_id, v_job_limit);

      for v_claim in
        select claim.job_id, claim.lease_token
        from public.claim_due_business_manufacturing_jobs_v2(v_game_id, v_job_limit, v_lease_seconds) as claim
      loop
        begin
          perform public.complete_business_manufacturing_job_v2(v_game_id, v_claim.job_id, v_claim.lease_token);
        exception when others then
          v_completion_failure := lower(sqlstate);
          raise log 'Business manufacturing completion failed (SQLSTATE %)', v_completion_failure;
          begin
            perform public.release_business_manufacturing_completion_lease_v2(
              v_game_id, v_claim.job_id, v_claim.lease_token, v_lease_seconds,
              'manufacturing_completion_' || v_completion_failure
            );
          exception when others then
            -- Expiry makes a lease recoverable if release itself failed.
            raise log 'Business manufacturing lease release failed (SQLSTATE %)', sqlstate;
          end;
        end;
      end loop;

      begin
        perform public.fail_exhausted_business_manufacturing_jobs_v2(v_game_id, v_job_limit);
      exception when others then
        raise log 'Business manufacturing exhausted-job recovery failed (SQLSTATE %)', sqlstate;
      end;
    exception when others then
      -- Leave this game's work retryable and continue with other games.
      raise log 'Business manufacturing game batch failed (SQLSTATE %)', sqlstate;
    end;
  end loop;
end;
$function$;

revoke all on function private.run_due_business_manufacturing_v1() from public, anon, authenticated, service_role;

comment on function private.run_due_business_manufacturing_v1() is
  'Runs bounded manufacturing transitions through existing game-scoped authorities. Called only by the autonomous timed-services runner.';

-- Retain the current cron command, grants and result contract.
create or replace function public.run_due_autonomous_timed_services_v1(
  p_now timestamptz default clock_timestamp()
)
returns table(
  game_session_id uuid,
  marketplace_listings_expired integer,
  loans_accrued integer,
  loans_delinquent integer,
  loans_defaulted integer
)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_game record;
  v_marketplace_expired integer;
  v_loans_accrued integer;
  v_loans_delinquent integer;
  v_loans_defaulted integer;
begin
  if p_now is null then
    raise exception using errcode = '22023', message = 'current time is required';
  end if;

  for v_game in
    select gs.id
    from public.game_sessions gs
    where gs.status = 'active'
      and gs.lifecycle_state = 'active'
      and gs.provisioning_status = 'ready'
    order by gs.id
  loop
    v_marketplace_expired := public.expire_marketplace_listings_v1(
      v_game.id,
      p_now
    );

    select
      serviced.loans_accrued,
      serviced.loans_delinquent,
      serviced.loans_defaulted
    into
      v_loans_accrued,
      v_loans_delinquent,
      v_loans_defaulted
    from public.service_player_loan_status_v1(v_game.id, p_now) serviced;

    game_session_id := v_game.id;
    marketplace_listings_expired := coalesce(v_marketplace_expired, 0);
    loans_accrued := coalesce(v_loans_accrued, 0);
    loans_delinquent := coalesce(v_loans_delinquent, 0);
    loans_defaulted := coalesce(v_loans_defaulted, 0);
    return next;
  end loop;

  begin
    perform private.run_due_business_manufacturing_v1();
  exception when others then
    raise log 'Business manufacturing timed batch failed (SQLSTATE %)', sqlstate;
  end;
end;
$$;

comment on function public.run_due_autonomous_timed_services_v1(timestamptz) is
  'Runs time-driven maintenance for active ready games: Marketplace expiry, Player loan service, and bounded Business manufacturing.';

commit;
