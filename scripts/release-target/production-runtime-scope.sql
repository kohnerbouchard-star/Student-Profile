begin transaction isolation level repeatable read read only;

select
  to_regclass('cron.job') is not null and to_regclass('cron.job_run_details') is not null as cron_present,
  to_regclass('public.business_manufacturing_jobs') is not null as manufacturing_present,
  to_regclass('public.business_operating_period_claims') is not null as business_present,
  to_regclass('private.fx_order_runtime_state') is not null as fx_present,
  to_regclass('private.game_data_purge_requests') is not null as purge_present
\gset

\set cron 'null'
\if :cron_present
with known_jobs as (
  select jobid, active, schedule, case
    when jobname = 'econovaria-autonomous-timed-services-v1'
      or command like '%run_due_autonomous_timed_services_v1%' then 'autonomousTimedServices'
    when jobname = 'econovaria-game-data-purge-scheduler-v1' then 'purger'
    when command like '%business-operations-worker%' then 'businessWorker'
    when command like '%banking-fx-orchestrator%' then 'standardFxWorker'
    else 'other'
  end as category
  from cron.job
), counts as (
  select category, count(*) as scheduled, count(*) filter (where active) as active,
    count(*) filter (where active and schedule = '* * * * *') as active_each_minute,
    count(*) filter (where active and schedule = '*/5 * * * *') as active_every_five_minutes
  from known_jobs group by category
), runs as (
  select known_jobs.category,
    count(*) filter (where details.status not in ('succeeded', 'failed')) as nonterminal,
    count(*) filter (where details.status = 'failed' and details.start_time >= now() - interval '24 hours') as failed_last_day
  from cron.job_run_details details join known_jobs using (jobid)
  where details.end_time is null or details.start_time >= now() - interval '24 hours'
  group by known_jobs.category
)
select coalesce(jsonb_object_agg(counts.category, jsonb_build_object(
  'scheduled', counts.scheduled, 'active', counts.active,
  'activeEachMinute', counts.active_each_minute, 'activeEveryFiveMinutes', counts.active_every_five_minutes,
  'nonterminalRuns', coalesce(runs.nonterminal, 0), 'failedLastDay', coalesce(runs.failed_last_day, 0)
)), '{}'::jsonb) as cron
from counts left join runs using (category)
\gset
\endif

\set manufacturing 'null'
\if :manufacturing_present
select jsonb_build_object(
  'queued', count(*) filter (where status = 'queued'),
  'inProgress', count(*) filter (where status = 'in_progress'),
  'leased', count(*) filter (where completion_lease_expires_at > now()),
  'expired', count(*) filter (where completion_lease_expires_at <= now())
) as manufacturing
from public.business_manufacturing_jobs
where status in ('queued', 'in_progress')
\gset
\endif

\set business 'null'
\if :business_present
select jsonb_build_object(
  'leased', count(*) filter (where lease_expires_at > now()),
  'expired', count(*) filter (where lease_expires_at <= now())
) as business
from public.business_operating_period_claims where status = 'claimed'
\gset
\endif

\set fx 'null'
\if :fx_present
select jsonb_build_object(
  'pending', count(*) filter (where status = 'pending'),
  'leased', count(*) filter (where status = 'claimed' and lease_expires_at > now()),
  'expired', count(*) filter (where status = 'claimed' and lease_expires_at <= now())
) as fx
from private.fx_order_runtime_state where status in ('pending', 'claimed')
\gset
\endif

\set purge 'null'
\if :purge_present
select jsonb_build_object(
  'confirmed', count(*) filter (where status = 'confirmed'),
  'inProgress', count(*) filter (where status in ('r2_deleting', 'r2_deleted', 'db_deleting')),
  'failed', count(*) filter (where status = 'failed'),
  'friendshipCleanupBlocking', count(*) filter (
    where status not in ('completed','cancelled','failed')
      and (status = 'db_deleting' or db_delete_cursor <> 0)
  )
) as purge
from private.game_data_purge_requests
\gset
\endif

select jsonb_build_object(
  'capturedAt', now(),
  'cron', :'cron'::jsonb,
  'leases', jsonb_build_object(
    'manufacturing', :'manufacturing'::jsonb,
    'business', :'business'::jsonb,
    'standardFx', :'fx'::jsonb,
    'purger', :'purge'::jsonb
  ),
  'authScope', jsonb_build_object(
    'users', to_regclass('auth.users') is not null,
    'identities', to_regclass('auth.identities') is not null,
    'sessions', to_regclass('auth.sessions') is not null,
    'mfaFactors', to_regclass('auth.mfa_factors') is not null
  ),
  'storageScope', jsonb_build_object(
    'buckets', to_regclass('storage.buckets') is not null,
    'objects', to_regclass('storage.objects') is not null
  )
)::text;
rollback;
