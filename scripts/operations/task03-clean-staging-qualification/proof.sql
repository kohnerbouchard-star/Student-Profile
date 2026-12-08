\set ON_ERROR_STOP on
-- The caller must bind and verify the TLS database endpoint before connecting.
-- Set task03_parent_transaction only when the approved apply transaction is open.
\if :{?task03_parent_transaction}
savepoint task03_stage_proof;
\else
begin isolation level repeatable read;
\endif
set local statement_timeout = '30s';
set local lock_timeout = '3s';
set local timezone = 'UTC';

select :'task03_project_ref' = 'hyagywlfurjjscsfxhkr' as task03_target_matches \gset
\if :task03_target_matches
\else
do $$ begin raise exception 'TASK03_CLEAN_STAGING_TARGET_REQUIRED'; end $$;
\endif

do $guard$
begin
  if current_user <> 'postgres' or not pg_has_role(current_user, 'service_role', 'SET')
    or exists (select 1 from public.game_sessions)
    or exists (select 1 from public.player_sessions where revoked_at is null and expires_at > clock_timestamp())
    or exists (select 1 from cron.job where active)
    or not exists (select 1 from cron.job where jobname='econovaria-autonomous-timed-services-v1'
      and schedule='* * * * *' and btrim(command)='select * from public.run_due_autonomous_timed_services_v1(clock_timestamp());')
    or (select count(*) from public.country_profiles where status='active') <> 10
    or (select count(*) from public.country_profiles where status='active' and country_code='NORTHREACH') <> 1
    then raise exception 'TASK03_STAGING_FIXTURE_FENCE_FAILED'; end if;
  if (select count(*) from supabase_migrations.schema_migrations
    where cardinality(statements)=1 and (version, encode(sha256(convert_to(statements[1],'UTF8')),'hex')) in (
      ('20261208004252','c2991b9cd1cf2f7ba272f6001062c4aac2946b3c2c4770a70c2b926d4fabeb05'),
      ('20261208032433','1cbd76e0abad43ccac20851422c58f024b393adbfeb2d66b7cb16a4bf6e1a781')))<>2
    or to_regprocedure('private.run_due_business_manufacturing_v1()') is null
    then raise exception 'TASK03_EXACT_MIGRATIONS_REQUIRED'; end if;
  if has_function_privilege('anon','public.run_due_autonomous_timed_services_v1(timestamptz)','EXECUTE')
    or has_function_privilege('authenticated','public.run_due_autonomous_timed_services_v1(timestamptz)','EXECUTE')
    or not has_function_privilege('service_role','public.run_due_autonomous_timed_services_v1(timestamptz)','EXECUTE')
    or has_function_privilege('service_role','private.run_due_business_manufacturing_v1()','EXECUTE')
    then raise exception 'TASK03_TIMER_AUTHORITY_INVALID'; end if;
end $guard$;

create temp table task03_fixture on commit drop as
select gen_random_uuid() as staff_id, gen_random_uuid() as auth_id, gen_random_uuid() as game_id,
  gen_random_uuid() as player_id, gen_random_uuid() as business_id, gen_random_uuid() as material_id,
  gen_random_uuid() as output_id, id as country_id, country_code, currency_code,
  replace(gen_random_uuid()::text,'-','') as tag,
  null::text as business_key, null::text as product_key, null::text as job_key, null::uuid as job_id,
  null::text as cancelled_key, null::uuid as cancelled_id
from public.country_profiles where status='active' and country_code='NORTHREACH';

do $seed$
declare f task03_fixture%rowtype; pack_id uuid; recipe_id uuid; role_id uuid; candidate_id uuid; staff_business_key text; product_ref text;
begin
  select * into strict f from task03_fixture;
  insert into public.staff_users(id,supabase_auth_user_id,email,display_name,status,role)
  values(f.staff_id,f.auth_id,'task03-'||f.tag||'@example.invalid','Synthetic Task 03','active','game_admin');
  insert into public.game_sessions(id,owner_staff_user_id,name,lifecycle_state,provisioning_status)
  values(f.game_id,f.staff_id,'Synthetic Task 03','draft','pending');
  insert into public.game_settings(game_session_id,stock_market_window)
  values(f.game_id,'{"timezone":"UTC"}'::jsonb)
  on conflict(game_session_id) do update set stock_market_window=
    coalesce(public.game_settings.stock_market_window,'{}'::jsonb)||excluded.stock_market_window;
  insert into public.players(id,game_session_id,display_name,status,country_id)
  values(f.player_id,f.game_id,'Synthetic Task 03 Player','active',f.country_id);
  insert into public.player_country_assignments(game_session_id,player_id,country_profile_id,status,assignment_reason)
  values(f.game_id,f.player_id,f.country_id,'active','staging_task03');
  update public.game_sessions set status='active',lifecycle_state='active',provisioning_status='ready',
    provisioning_pack_id='econovaria.beta-seed-pack.v1',provisioning_pack_version='1.0.0-beta',
    provisioning_pack_sha256=repeat('a',64),provisioning_source_game_session_id=id,provisioned_at=clock_timestamp()
  where id=f.game_id;
  if (select count(*) from public.game_sessions where status='active' and lifecycle_state='active' and provisioning_status='ready')<>1
    or not exists(select 1 from private.fx_runtime_state where game_session_id=f.game_id
      and cutover_status='ready' and current_fixing_id is not null)
    then raise exception 'TASK03_GAME_READINESS_FAILED'; end if;

  insert into public.business_entities(id,game_session_id,owner_player_id,legal_name,entity_type,industry_code,
    country_code,currency_code,status,capitalization,valuation,tax_classification,formation_state,ownership_model_version)
  values(f.business_id,f.game_id,f.player_id,'Synthetic Task 03 LLC','llc','manufacturing',f.country_code,f.currency_code,
    'active',100,100,'disregarded','operational',2) returning public_key into staff_business_key;
  insert into public.business_ownership_positions(game_session_id,business_id,player_id,ownership_kind,units,voting_units)
  values(f.game_id,f.business_id,f.player_id,'membership_interest',10000,10000) on conflict do nothing;
  insert into public.physical_economy_content_packs(pack_key,schema_version,content_version,content_digest,source_commit,status)
  values('task03.staging.'||f.tag,'1.0','fixture',encode(sha256(convert_to(f.tag,'UTF8')),'hex'),
    '8bc375f0128868d4fde3972244fbc997363f5080','active') returning id into pack_id;
  insert into public.physical_economy_recipe_definitions(pack_id,recipe_key,name,category,tier,workshop_tier,
    base_duration_seconds,difficulty_profile,status)
  values(pack_id,'recipe.task03.staging.'||f.tag,'Synthetic Task 03 Recipe','manufacturing',1,1,1,'standard','active') returning id into recipe_id;
  insert into public.physical_economy_recipe_inputs(recipe_id,line_key,item_key,base_quantity,scaling_class)
  values(recipe_id,'material','task03.material.'||f.tag,3,'fixed');
  insert into public.physical_economy_recipe_outputs(recipe_id,line_key,item_key,quantity,output_kind)
  values(recipe_id,'output','task03.output.'||f.tag,3,'stackable');
  insert into public.game_session_recipe_availability(game_session_id,recipe_id,enabled) values(f.game_id,recipe_id,true);
  insert into public.business_recipe_access(game_session_id,business_id,recipe_id,source_type) values(f.game_id,f.business_id,recipe_id,'staff');
  insert into public.game_items(id,game_session_id,canonical_key,source_kind,name,item_class,subtype,stackable,serialized,transferable,status)
  values(f.material_id,f.game_id,'task03.material.'||f.tag,'business_product','Synthetic Material','material','material',true,false,true,'active'),
    (f.output_id,f.game_id,'task03.output.'||f.tag,'business_product','Synthetic Output','finished_good','widget',true,false,true,'active');
  insert into public.game_session_physical_economy_packs(game_session_id,pack_id,status) values(f.game_id,pack_id,'active');
  insert into public.business_products(game_session_id,business_id,name,category,status,unit_price,reference_price,unit_input_cost,
    unit_labor_cost,product_kind,output_game_item_id)
  values(f.game_id,f.business_id,'Synthetic Task 03 Product','finished_goods','active',12,12,6,0,'physical_good',f.output_id)
  returning public_key into product_ref;
  insert into public.business_inventory(game_session_id,business_id,item_key,inventory_kind,quantity,unit_cost,game_item_id)
  values(f.game_id,f.business_id,'task03.material.'||f.tag,'input',15,2,f.material_id);
  perform economy_private.ensure_business_inventory_account_v2(f.game_id,f.business_id,'warehouse');
  perform economy_private.ensure_business_inventory_account_v2(f.game_id,f.business_id,'work_in_progress');
  perform economy_private.ensure_business_inventory_account_v2(f.game_id,f.business_id,'finished_goods');
  insert into public.business_workforce_role_definitions(role_key,display_name,labor_class,default_labor_minutes_per_cycle,status)
  values('workforce.task03.'||f.tag,'Synthetic Operator','production',60,'active') returning id into role_id;
  insert into public.business_recipe_labor_requirements(recipe_definition_id,role_definition_id,labor_minutes_per_unit,minimum_headcount,status)
  values(recipe_id,role_id,5,1,'active');
  insert into public.business_workforce_candidates(game_session_id,role_definition_id,display_label,country_code,currency_code,
    wage_per_cycle,labor_minutes_per_cycle,skill_basis_points,source_type,source_key,request_hash,status)
  values(f.game_id,role_id,'Synthetic Operator',f.country_code,f.currency_code,60,60,10000,'admin_seed',
    'task03.operator.'||f.tag,repeat('e',64),'hired') returning id into candidate_id;
  insert into public.business_employees(game_session_id,business_id,role_name,wage_per_cycle,workforce_candidate_id,
    workforce_role_definition_id,labor_minutes_per_cycle,skill_basis_points,workforce_source_type)
  values(f.game_id,f.business_id,'Synthetic Operator',60,candidate_id,role_id,60,10000,'candidate_v2');
  update task03_fixture set business_key=staff_business_key,product_key=product_ref;
end $seed$;

grant select, update on task03_fixture to service_role;
set local role service_role;
update task03_fixture f set job_key=public.start_player_business_manufacturing_job_v2(
  f.game_id,f.player_id,f.business_key,f.product_key,2,'standard','task03-start-'||f.tag)->>'jobKey';
do $queued$
begin
  if not exists(select 1 from task03_fixture f cross join lateral jsonb_array_elements(
      public.list_player_business_manufacturing_jobs_v2(f.game_id,f.player_id,f.business_key,10)) j
    where j->>'jobKey'=f.job_key and j->>'status'='queued') then raise exception 'TASK03_PLAYER_QUEUE_MISSING'; end if;
end $queued$;
select count(*) as task03_start_tick from public.run_due_autonomous_timed_services_v1(clock_timestamp()) \gset
do $player_running$
begin
  if not exists(select 1 from task03_fixture f cross join lateral jsonb_array_elements(
      public.list_player_business_manufacturing_jobs_v2(f.game_id,f.player_id,f.business_key,10)) j
    where j->>'jobKey'=f.job_key and j->>'status'='in_progress' and j->>'completesAt' is not null)
    then raise exception 'TASK03_PLAYER_START_MISSING'; end if;
end $player_running$;
reset role;
update task03_fixture f set job_id=j.id from public.business_manufacturing_jobs j
where j.game_session_id=f.game_id and j.business_id=f.business_id and j.public_key=f.job_key;
do $running$
begin
  if not exists(select 1 from task03_fixture f join public.business_manufacturing_jobs j on j.id=f.job_id
    where j.status='in_progress' and j.completes_at is not null and j.completion_attempt_count=0)
    then raise exception 'TASK03_TIMER_START_MISSING'; end if;
end $running$;
select pg_sleep(greatest(0,extract(epoch from j.completes_at-clock_timestamp()))+0.05) as task03_due_wait
from task03_fixture f join public.business_manufacturing_jobs j on j.id=f.job_id \gset
set local role service_role;
select count(*) as task03_finish_tick from public.run_due_autonomous_timed_services_v1(clock_timestamp()) \gset
select count(*) as task03_repeat_tick from public.run_due_autonomous_timed_services_v1(clock_timestamp()) \gset
do $completed$
begin
  if not exists(select 1 from task03_fixture f cross join lateral jsonb_array_elements(
      public.list_player_business_manufacturing_jobs_v2(f.game_id,f.player_id,f.business_key,10)) j
    where j->>'jobKey'=f.job_key and j->>'status'='completed' and (j->>'completedOutputQuantity')::numeric=6)
    then raise exception 'TASK03_PLAYER_COMPLETION_MISSING'; end if;
end $completed$;

update task03_fixture f set cancelled_key=public.start_player_business_manufacturing_job_v2(
  f.game_id,f.player_id,f.business_key,f.product_key,1,'expedite','task03-cancel-start-'||f.tag)->>'jobKey';
do $cancel$
declare f task03_fixture%rowtype; first_cancel jsonb; repeat_cancel jsonb;
begin
  select * into strict f from task03_fixture;
  first_cancel:=public.cancel_player_business_manufacturing_job_v2(f.game_id,f.player_id,f.business_key,f.cancelled_key,'task03-cancel-'||f.tag);
  repeat_cancel:=public.cancel_player_business_manufacturing_job_v2(f.game_id,f.player_id,f.business_key,f.cancelled_key,'task03-cancel-'||f.tag);
  if first_cancel->>'status' is distinct from 'cancelled' or repeat_cancel->>'replayed' is distinct from 'true'
    then raise exception 'TASK03_CANCELLATION_MISSING'; end if;
end $cancel$;
reset role;
update task03_fixture f set cancelled_id=j.id from public.business_manufacturing_jobs j
where j.game_session_id=f.game_id and j.business_id=f.business_id and j.public_key=f.cancelled_key;

do $receipts$
declare f task03_fixture%rowtype;
begin
  select * into strict f from task03_fixture;
  if (select count(*) from public.business_manufacturing_completion_receipts r
    join public.inventory_transactions t on t.game_session_id=r.game_session_id and t.id=r.inventory_transaction_id
    where r.game_session_id=f.game_id and r.job_id=f.job_id and r.completed_output_quantity=6
      and t.source_action='job_completed' and t.status='committed')<>1
    or (select count(*) from public.inventory_transactions where game_session_id=f.game_id and source_id=f.job_id and source_action='job_completed')<>1
    or (select completion_attempt_count from public.business_manufacturing_jobs where id=f.job_id)<>1
    or not exists(select 1 from public.inventory_holdings h join public.inventory_accounts a
      on a.id=h.inventory_account_id and a.game_session_id=h.game_session_id
      where h.game_session_id=f.game_id and h.game_item_id=f.output_id and a.account_kind='finished_goods'
      and h.quantity_owned=6 and h.quantity_reserved=0)
    then raise exception 'TASK03_FINISHED_RECEIPT_INVALID'; end if;
  if (select count(*) from public.inventory_transactions where game_session_id=f.game_id and source_id=f.cancelled_id
      and source_domain='business' and source_action='manufacturing_resources_released' and status='committed')<>1
    or (select count(*) from public.inventory_events where game_session_id=f.game_id and source_id=f.cancelled_id
      and source_action='manufacturing_resources_released')<>2
    or (select array_agg(e.quantity_delta order by e.quantity_delta) from public.inventory_events e
      join public.inventory_transactions t on t.id=e.inventory_transaction_id and t.game_session_id=e.game_session_id
      where e.game_session_id=f.game_id and e.source_id=f.cancelled_id and e.event_type='ADJUSTED'
      and e.source_action='manufacturing_resources_released' and t.status='committed') is distinct from array[-3,3]
    or not exists(select 1 from public.inventory_holdings h join public.inventory_accounts a
      on a.id=h.inventory_account_id and a.game_session_id=h.game_session_id
      where h.game_session_id=f.game_id and h.game_item_id=f.material_id and a.account_kind='warehouse'
      and h.quantity_owned=9 and h.quantity_reserved=0)
    or exists(select 1 from public.business_manufacturing_completion_receipts where game_session_id=f.game_id and job_id=f.cancelled_id)
    then raise exception 'TASK03_RELEASE_RECEIPT_INVALID'; end if;
end $receipts$;

select json_build_object('case','task03-staging-synthetic-timer','sourceCommit','8bc375f0128868d4fde3972244fbc997363f5080',
  'stagingTarget','hyagywlfurjjscsfxhkr','playerStates',json_build_array('queued','in_progress','completed'),
  'finishedUnits',6,'completionReceipts',1,'duplicateCompletionReceipts',0,'cancelReleaseTransactions',1,'cancelReleaseEventDeltas',json_build_array(-3,3),
  'timerRows',json_build_array(:'task03_start_tick'::int,:'task03_finish_tick'::int,:'task03_repeat_tick'::int),
  'fixtureWillRollback',true) as task03_proof;

\if :{?task03_parent_transaction}
rollback to savepoint task03_stage_proof;
release savepoint task03_stage_proof;
\else
rollback;
\endif
do $cleanup$
begin
  if to_regclass('pg_temp.task03_fixture') is not null or exists(select 1 from public.game_sessions)
    then raise exception 'TASK03_SYNTHETIC_ROLLBACK_FAILED'; end if;
end $cleanup$;
