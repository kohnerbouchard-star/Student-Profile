-- Run with psql -X -qAt -v ON_ERROR_STOP=1 against the approved read-only target.
-- This snapshot observes durable work. A separate caller receipt establishes liveness.
begin transaction isolation level repeatable read read only;
set local lock_timeout = '2s';
set local statement_timeout = '15s';

with observation as (
  select now() as captured_at, interval '5 minutes' as overdue_after, interval '24 hours' as failure_window
), active_games as (
  select id, provisioning_status from public.game_sessions
  where status = 'active' and lifecycle_state = 'active'
), active_businesses as (
  select business.game_session_id, business.id
  from public.business_entities business join active_games game on game.id = business.game_session_id
  where business.status in ('active', 'restructuring', 'distressed')
), business_backlog as (
  select clock.next_due_at as due_at, claims.live_lease, claims.expired_lease, claims.retry, false as retry_wait
  from active_businesses business
  join public.business_payroll_clocks clock
    on (clock.game_session_id, clock.business_id) = (business.game_session_id, business.id)
  cross join observation as at
  cross join lateral (
    select
      coalesce(bool_or(claim.status = 'claimed' and claim.lease_expires_at > at.captured_at), false) as live_lease,
      coalesce(bool_or(claim.status = 'claimed' and claim.lease_expires_at <= at.captured_at), false) as expired_lease,
      coalesce(bool_or(claim.status in ('released', 'expired') or claim.claim_attempt > 1
        or (claim.status = 'claimed' and claim.lease_expires_at <= at.captured_at)), false) as retry
    from public.business_operating_period_claims claim
    where (claim.game_session_id, claim.business_id, claim.period_number) =
      (clock.game_session_id, clock.business_id, clock.current_period_number)
  ) claims
  where clock.next_due_at <= at.captured_at
), fx_backlog as (
  select orders.settles_at as due_at,
    runtime.status = 'claimed' and runtime.lease_expires_at > at.captured_at as live_lease,
    runtime.status = 'claimed' and runtime.lease_expires_at <= at.captured_at as expired_lease,
    (runtime.last_error_code is not null or
      (runtime.status = 'claimed' and runtime.lease_expires_at <= at.captured_at)) as retry,
    false as retry_wait
  from public.fx_orders orders
  join private.fx_order_runtime_state runtime
    on (runtime.game_session_id, runtime.order_id) = (orders.game_session_id, orders.id)
  join active_games game on game.id = orders.game_session_id
  cross join observation as at
  where orders.product = 'standard' and orders.settles_at <= at.captured_at
    and runtime.status in ('pending', 'claimed')
    and not exists (
      select 1 from public.fx_settlement_receipts receipt
      where (receipt.game_session_id, receipt.order_id) = (orders.game_session_id, orders.id)
    )
), manufacturing_backlog as (
  select case when job.status = 'queued' then job.queue_available_at else job.completes_at end as due_at,
    coalesce(job.completion_lease_expires_at > at.captured_at, false) as live_lease,
    coalesce(job.completion_lease_expires_at <= at.captured_at, false) as expired_lease,
    job.status = 'in_progress' and job.completion_attempt_count > 0 as retry,
    job.status = 'in_progress' and job.completion_next_attempt_at > at.captured_at
      and job.completion_attempt_count < job.completion_max_attempts as retry_wait
  from public.business_manufacturing_jobs job
  join active_games game on game.id = job.game_session_id and game.provisioning_status = 'ready'
  cross join observation as at
  where job.resource_state = 'reserved' and (
    (job.status = 'queued' and job.queue_available_at <= at.captured_at) or
    (job.status = 'in_progress' and job.completes_at <= at.captured_at)
  )
), backlog as (
  select 'businessOperatingPeriods' as responsibility, business_backlog.* from business_backlog
  union all select 'standardFxSettlement', fx_backlog.* from fx_backlog
  union all select 'manufacturing', manufacturing_backlog.* from manufacturing_backlog
), economic_outcomes as (
  select 'businessOperatingPeriods' as responsibility,
    (select max(completed_at) from public.business_operating_period_close_receipts where status = 'completed') as last_success,
    (select max(terminal_at) from public.business_operating_period_claims
      where status = 'released' and release_idempotency_key like 'business-period-release:%') as last_failure
  union all select 'standardFxSettlement',
    (select max(receipt.settled_at) from public.fx_settlement_receipts receipt join public.fx_orders orders
      on (orders.game_session_id, orders.id) = (receipt.game_session_id, receipt.order_id) where orders.product = 'standard'),
    (select max(runtime.terminal_at) from private.fx_order_runtime_state runtime join public.fx_orders orders
      on (orders.game_session_id, orders.id) = (runtime.game_session_id, runtime.order_id)
      where orders.product = 'standard' and runtime.status = 'failed')
  union all select 'manufacturing',
    (select max(completed_at) from public.business_manufacturing_jobs where status = 'completed' and resource_state = 'consumed'),
    (select max(failed_at) from public.business_manufacturing_jobs where status = 'failed')
), summary as (
  select economic_outcomes.*,
    min(backlog.due_at) as oldest_due,
    count(backlog.due_at) as due_count,
    count(*) filter (where backlog.live_lease) as active_leases,
    count(*) filter (where backlog.expired_lease) as expired_leases,
    count(*) filter (where backlog.retry and not backlog.live_lease and not backlog.retry_wait) as due_retry_count,
    count(*) filter (where backlog.retry_wait and not backlog.live_lease) as retry_wait_count
  from economic_outcomes left join backlog using (responsibility)
  group by responsibility, last_success, last_failure
)
select jsonb_build_object(
  'schemaVersion', 1,
  'capturedAt', at.captured_at,
  'overdueAfterSeconds', extract(epoch from at.overdue_after),
  'failureWindowSeconds', extract(epoch from at.failure_window),
  'workers', jsonb_object_agg(summary.responsibility, jsonb_build_object(
    'workState', case
      when oldest_due <= at.captured_at - at.overdue_after then 'overdue'
      when last_failure >= at.captured_at - at.failure_window
        and (last_success is null or last_failure > last_success) then 'recent_failure'
      when due_count > 0 then 'due'
      else 'idle_unverified'
    end,
    'lastSuccessfulOutcomeAt', last_success,
    'lastRecordedFailureAt', last_failure,
    'oldestDueAt', oldest_due,
    'dueCount', due_count,
    'activeLeases', active_leases,
    'expiredLeases', expired_leases,
    'dueRetryCount', due_retry_count,
    'retryWaitCount', retry_wait_count
  ))
)::text
from summary cross join observation as at
  group by at.captured_at, at.overdue_after, at.failure_window;

rollback;
