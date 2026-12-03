begin;
set local lock_timeout='3s';
set local statement_timeout='10s';
select pg_advisory_xact_lock(hashtextextended('econovaria-campaign-ack-v2-cutover',0));
do $pause$
declare target bigint;
begin
  select jobid into strict target from cron.job
    where jobname='econovaria-campaign-runtime-scheduler-v1' and active and schedule='* * * * *';
  if (select count(*) from cron.job where command ilike '%/functions/v1/campaign-orchestrator%')<>1
      or exists(select 1 from supabase_migrations.schema_migrations where version='20261009000000')
      or to_regprocedure('public.complete_campaign_effect_command_v2(text,timestamptz,integer)') is not null then
    raise exception 'Unexpected live Campaign baseline; scheduler not changed';
  end if;
  perform cron.alter_job(target,active:=false);
  if not exists(select 1 from cron.job where jobid=target and not active) then
    raise exception 'Campaign scheduler pause was not visible';
  end if;
end;
$pause$;
commit;
