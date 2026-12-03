begin;
set local lock_timeout='3s';
set local statement_timeout='10s';
select pg_advisory_xact_lock(hashtextextended('econovaria-campaign-ack-v2-cutover',0));
do $resume$
declare target bigint;
begin
  select jobid into strict target from cron.job
    where jobname='econovaria-campaign-runtime-scheduler-v1' and not active and schedule='* * * * *';
  if (select count(*) from cron.job where command ilike '%/functions/v1/campaign-orchestrator%')<>1 then
    raise exception 'Another Campaign dispatcher is present';
  end if;
  if not exists(select 1 from supabase_migrations.schema_migrations
      where version='20261009000000' and name='fence_campaign_effect_acknowledgements_v2'
        and statements=array['backend/supabase/migrations/20261009000000_fence_campaign_effect_acknowledgements_v2.sql@d771acae081e6eca262cfe2e7491fc9ba3b9e382']::text[])
    or coalesce(has_function_privilege('service_role',to_regprocedure('public.complete_campaign_effect_command_v2(text,timestamptz,integer)'),'execute'),false) is not true
    or coalesce(has_function_privilege('service_role',to_regprocedure('public.fail_campaign_effect_command_v2(text,text,integer)'),'execute'),false) is not true
    or has_function_privilege('anon','public.complete_campaign_effect_command_v2(text,timestamptz,integer)','execute')
    or has_function_privilege('authenticated','public.complete_campaign_effect_command_v2(text,timestamptz,integer)','execute')
    or has_function_privilege('anon','public.fail_campaign_effect_command_v2(text,text,integer)','execute')
    or has_function_privilege('authenticated','public.fail_campaign_effect_command_v2(text,text,integer)','execute') then
    raise exception 'Campaign ledger or v2 permissions do not match; scheduler remains held';
  end if;
  perform cron.alter_job(target,active:=true);
end;
$resume$;
commit;
select to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
