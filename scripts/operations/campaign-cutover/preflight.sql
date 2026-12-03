\set ON_ERROR_STOP on
begin read only;
set local statement_timeout = '10s';
set local lock_timeout = '3s';
do $check$
begin
  if (select count(*) from cron.job where jobname = 'econovaria-campaign-runtime-scheduler-v1' and active and schedule = '* * * * *') <> 1 then
    raise exception 'Campaign scheduler does not match the pre-cutover baseline';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261009000000')
    or to_regprocedure('public.complete_campaign_effect_command_v2(text,timestamptz,integer)') is not null
    or to_regprocedure('public.fail_campaign_effect_command_v2(text,text,integer)') is not null
    or to_regprocedure('public.complete_campaign_effect_command_v1(text,timestamptz)') is null
    or to_regprocedure('public.fail_campaign_effect_command_v1(text,text)') is null then
    raise exception 'Campaign SQL state differs from the pre-cutover baseline';
  end if;
  if not has_function_privilege('service_role', 'public.complete_campaign_effect_command_v1(text,timestamptz)', 'execute')
    or not has_function_privilege('service_role', 'public.fail_campaign_effect_command_v1(text,text)', 'execute')
    or has_function_privilege('anon', 'public.complete_campaign_effect_command_v1(text,timestamptz)', 'execute')
    or has_function_privilege('authenticated', 'public.fail_campaign_effect_command_v1(text,text)', 'execute') then
    raise exception 'Campaign service-role grants do not match the pre-cutover baseline';
  end if;
  if encode(sha256(convert_to(pg_get_functiondef('public.complete_campaign_effect_command_v1(text,timestamptz)'::regprocedure),'UTF8')),'hex') <> '119c987714d1d3dd3a9f7cfac1f5d04ef7f5d2bf1701ed9c3634277995b33a9a'
    or encode(sha256(convert_to(pg_get_functiondef('public.fail_campaign_effect_command_v1(text,text)'::regprocedure),'UTF8')),'hex') <> '515807c53e796de46b21d994d7ee3983ed224d0a25a751b102d5aa7a9b1574d3' then
    raise exception 'Campaign v1 routine definitions differ from the pre-cutover baseline';
  end if;
end;
$check$;
select
  encode(sha256(convert_to(pg_get_functiondef('public.complete_campaign_effect_command_v1(text,timestamptz)'::regprocedure),'UTF8')),'hex') as complete_v1_sha256,
  encode(sha256(convert_to(pg_get_functiondef('public.fail_campaign_effect_command_v1(text,text)'::regprocedure),'UTF8')),'hex') as fail_v1_sha256,
  count(*) filter (where status='processing') as processing_at_sample
from public.campaign_effect_commands;
rollback;
