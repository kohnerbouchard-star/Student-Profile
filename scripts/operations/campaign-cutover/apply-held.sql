begin;
set local lock_timeout='5s';
set local statement_timeout='45s';
select set_config('econovaria.campaign_verified_quiet_since', :'verified_quiet_since', true);
select pg_advisory_xact_lock(hashtextextended('econovaria-campaign-ack-v2-cutover',0));
do $campaign_release$
declare
  held_at timestamptz := current_setting('econovaria.campaign_verified_quiet_since')::timestamptz;
  job_id bigint;
begin
  if not isfinite(held_at)
    or held_at > clock_timestamp() - interval '430 seconds'
    or held_at < clock_timestamp() - interval '30 minutes' then
    raise exception 'Campaign quiet window is not qualified';
  end if;
  select jobid into strict job_id from cron.job
    where jobname='econovaria-campaign-runtime-scheduler-v1' and not active;
  if (select count(*) from cron.job where command ilike '%/functions/v1/campaign-orchestrator%')<>1 then
    raise exception 'Another Campaign dispatcher is present';
  end if;
  if exists (select 1 from cron.job_run_details r where r.jobid=job_id
      and (r.end_time is null or r.end_time > held_at))
    or exists (select 1 from net.http_request_queue r where
      split_part(r.url, '?', 1)='https://cgiukdjwicykrmtkhudh.supabase.co/functions/v1/campaign-orchestrator') then
    raise exception 'Campaign dispatcher has not drained';
  end if;
  lock table public.campaign_effect_commands in share row exclusive mode;
  if exists (select 1 from public.campaign_effect_commands where status='processing') then
    raise exception 'Campaign work is still processing';
  end if;
  if exists(select 1 from supabase_migrations.schema_migrations where version='20261009000000')
    or to_regprocedure('public.complete_campaign_effect_command_v2(text,timestamptz,integer)') is not null
    or to_regprocedure('public.fail_campaign_effect_command_v2(text,text,integer)') is not null then
    raise exception 'Unexpected Campaign v2 state; do not rerun';
  end if;
  if encode(sha256(convert_to(pg_get_functiondef(to_regprocedure('public.complete_campaign_effect_command_v1(text,timestamptz)')),'UTF8')),'hex') is distinct from '119c987714d1d3dd3a9f7cfac1f5d04ef7f5d2bf1701ed9c3634277995b33a9a' then
    raise exception 'Prior complete_campaign_effect_command_v1 definition differs';
  end if;
  if encode(sha256(convert_to(pg_get_functiondef(to_regprocedure('public.fail_campaign_effect_command_v1(text,text)')),'UTF8')),'hex') is distinct from '515807c53e796de46b21d994d7ee3983ed224d0a25a751b102d5aa7a9b1574d3' then
    raise exception 'Prior fail_campaign_effect_command_v1 definition differs';
  end if;
end;
$campaign_release$;
-- Attempt generations increase on every claim and survive operator recovery.
create function public.complete_campaign_effect_command_v2(
  p_command_public_id text, p_completed_at timestamptz, p_expected_attempt_count integer
)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
begin
  if p_command_public_id is null or p_command_public_id !~ '^cec_[0-9a-f]{32}$'
    or p_completed_at is null or p_expected_attempt_count is null
    or p_expected_attempt_count not between 1 and 25 then
    raise exception 'CAMPAIGN_COMMAND_COMPLETION_INVALID' using errcode = 'P0001';
  end if;
  update public.campaign_effect_commands
  set status = 'completed', completed_at = p_completed_at, last_error_code = null
  where public_id = p_command_public_id and attempt_count = p_expected_attempt_count
    and status = 'processing';
  if found then return true; end if;
  -- A repeated acknowledgement is read-only, preserving the first completion time.
  return exists (
    select 1 from public.campaign_effect_commands
    where public_id = p_command_public_id and attempt_count = p_expected_attempt_count
      and status = 'completed'
  );
end;
$function$;

create function public.fail_campaign_effect_command_v2(
  p_command_public_id text, p_error_code text, p_expected_attempt_count integer
)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
begin
  if p_command_public_id is null or p_command_public_id !~ '^cec_[0-9a-f]{32}$'
    or p_error_code is null or p_error_code !~ '^[a-z0-9][a-z0-9._:-]{0,127}$'
    or p_expected_attempt_count is null or p_expected_attempt_count not between 1 and 25 then
    raise exception 'CAMPAIGN_COMMAND_FAILURE_INVALID' using errcode = 'P0001';
  end if;
  update public.campaign_effect_commands
  set status = 'failed', last_error_code = p_error_code, claimed_at = null
  where public_id = p_command_public_id and attempt_count = p_expected_attempt_count
    and status = 'processing';
  return found;
end;
$function$;

-- Old workers cannot acknowledge without ownership. Retain names/signatures.
create or replace function public.complete_campaign_effect_command_v1(
  p_command_public_id text, p_completed_at timestamptz
)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
begin
  raise exception 'CAMPAIGN_CLAIM_OWNERSHIP_REQUIRED' using errcode = 'P0001';
end;
$function$;

create or replace function public.fail_campaign_effect_command_v1(
  p_command_public_id text, p_error_code text
)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
begin
  raise exception 'CAMPAIGN_CLAIM_OWNERSHIP_REQUIRED' using errcode = 'P0001';
end;
$function$;

revoke all on function public.complete_campaign_effect_command_v2(text, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.fail_campaign_effect_command_v2(text, text, integer) from public, anon, authenticated;
grant execute on function public.complete_campaign_effect_command_v2(text, timestamptz, integer) to service_role;
grant execute on function public.fail_campaign_effect_command_v2(text, text, integer) to service_role;
insert into supabase_migrations.schema_migrations(version,name,statements)
values ('20261009000000','fence_campaign_effect_acknowledgements_v2',array['backend/supabase/migrations/20261009000000_fence_campaign_effect_acknowledgements_v2.sql@d771acae081e6eca262cfe2e7491fc9ba3b9e382']);
notify pgrst, 'reload schema';
commit;
