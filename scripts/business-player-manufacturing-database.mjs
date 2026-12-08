// Uses the permanent disposable Business fixture; every change is rolled back.
// The caller supplies the existing guarded local psql runner, never a new connection.
const lit = (value) => `'${String(value).replaceAll("'", "''")}'`;

function businessPlayerManufacturingSetupSql(game, inputQuantity, employeeCount = 1) {
  const g = lit(game.id), b = lit(game.businessId), p = lit(game.ownerId);
  const laborMinutes = employeeCount === 1 ? 60 : 600;
  return `begin;
    update public.game_sessions set lifecycle_state='active',status='active' where id=${g};
    insert into public.business_ownership_positions(game_session_id,business_id,player_id,ownership_kind,units,voting_units)
      values(${g},${b},${p},'membership_interest',10000,10000) on conflict do nothing;
    create temporary table manufacturing_loop_proof(job_id uuid, job_key text, product_key text, output_id uuid, input_id uuid, employee_id uuid, workforce_role uuid, warehouse_id uuid) on commit drop;
    do $fixture$
    declare pack uuid; recipe uuid; input_item uuid; output_item uuid; product text; role_id uuid; candidate uuid; employee uuid; warehouse uuid;
    begin
      insert into public.physical_economy_content_packs(pack_key,schema_version,content_version,content_digest,source_commit,status)
        values('loop_manufacturing_fixture','1.0','fixture',repeat('c',64),repeat('d',40),'active') returning id into pack;
      insert into public.physical_economy_recipe_definitions(pack_id,recipe_key,name,category,tier,workshop_tier,base_duration_seconds,difficulty_profile,status)
        values(pack,'recipe.loop_manufacturing_fixture','Loop Manufacturing','manufacturing',1,1,1,'standard','active') returning id into recipe;
      insert into public.physical_economy_recipe_inputs(recipe_id,line_key,item_key,base_quantity,scaling_class)
        values(recipe,'material','loop_manufacturing_material',3,'fixed');
      insert into public.physical_economy_recipe_outputs(recipe_id,line_key,item_key,quantity,output_kind)
        values(recipe,'output','loop_manufacturing_output',3,'stackable');
      insert into public.game_session_recipe_availability(game_session_id,recipe_id,enabled) values(${g},recipe,true);
      insert into public.business_recipe_access(game_session_id,business_id,recipe_id,source_type) values(${g},${b},recipe,'staff');
      insert into public.game_items(game_session_id,canonical_key,source_kind,name,item_class,subtype,stackable,serialized,transferable,status)
        values(${g},'loop_manufacturing_material','business_product','Loop Material','material','material',true,false,true,'active') returning id into input_item;
      insert into public.game_items(game_session_id,canonical_key,source_kind,name,item_class,subtype,stackable,serialized,transferable,status)
        values(${g},'loop_manufacturing_output','business_product','Loop Output','finished_good','widget',true,false,true,'active') returning id into output_item;
      insert into public.game_session_physical_economy_packs(game_session_id,pack_id,status) values(${g},pack,'active');
      insert into public.business_products(game_session_id,business_id,name,category,status,unit_price,reference_price,unit_input_cost,unit_labor_cost,product_kind,output_game_item_id)
        values(${g},${b},'Loop Manufactured Output','finished_goods','active',12,12,6,0,'physical_good',output_item) returning public_key into product;
      insert into public.business_inventory(game_session_id,business_id,item_key,inventory_kind,quantity,unit_cost,game_item_id)
        values(${g},${b},'loop_manufacturing_material','input',${inputQuantity},2,input_item);
      warehouse := economy_private.ensure_business_inventory_account_v2(${g},${b},'warehouse');
      update public.inventory_holdings set quantity_reserved=2 where game_session_id=${g} and inventory_account_id=warehouse and game_item_id=input_item;
      perform economy_private.ensure_business_inventory_account_v2(${g},${b},'work_in_progress');
      perform economy_private.ensure_business_inventory_account_v2(${g},${b},'finished_goods');
      insert into public.business_workforce_role_definitions(role_key,display_name,labor_class,default_labor_minutes_per_cycle,status)
        values('workforce.loop_manufacturing_fixture','Loop Operator','production',60,'active') returning id into role_id;
      insert into public.business_recipe_labor_requirements(recipe_definition_id,role_definition_id,labor_minutes_per_unit,minimum_headcount,status)
        values(recipe,role_id,5,1,'active');
      for worker_number in 1..${employeeCount} loop
        insert into public.business_workforce_candidates(game_session_id,role_definition_id,display_label,country_code,currency_code,wage_per_cycle,labor_minutes_per_cycle,skill_basis_points,source_type,source_key,request_hash,status)
          values(${g},role_id,'Loop Operator','TST','ECO',${laborMinutes},${laborMinutes},10000,'admin_seed','loop.manufacturing.fixture.' || worker_number,repeat('e',64),'hired') returning id into candidate;
        insert into public.business_employees(game_session_id,business_id,role_name,wage_per_cycle,workforce_candidate_id,workforce_role_definition_id,labor_minutes_per_cycle,skill_basis_points,workforce_source_type)
          values(${g},${b},'Loop Operator',${laborMinutes},candidate,role_id,${laborMinutes},10000,'candidate_v2') returning id into employee;
      end loop;
      insert into manufacturing_loop_proof values (null,null,product,output_item,input_item,employee,role_id,warehouse);
    end $fixture$;`;
}

export function businessPlayerManufacturingSql(game) {
  const g = lit(game.id), b = lit(game.businessId), p = lit(game.ownerId), key = lit(game.businessKey);
  return `${businessPlayerManufacturingSetupSql(game, 9)}
    do $start$
    declare proof manufacturing_loop_proof%rowtype; job jsonb; replay jsonb; before_replay jsonb;
    begin
      select * into strict proof from manufacturing_loop_proof;
      begin
        perform public.start_player_business_manufacturing_job_v2(${g},${lit(game.buyerOneId)},${key},proof.product_key,1,'standard','loop-manufacturing-wrong-owner');
        raise exception 'EXPECTED_OWNER_REJECTION_MISSING';
      exception when others then if sqlerrm <> 'BUSINESS_NOT_FOUND' then raise; end if; end;
      begin
        update public.business_employees set labor_minutes_per_cycle=1 where id=proof.employee_id;
        perform public.start_player_business_manufacturing_job_v2(${g},${p},${key},proof.product_key,1,'standard','loop-manufacturing-no-labor');
        raise exception 'EXPECTED_LABOR_REJECTION_MISSING';
      exception when others then if sqlerrm <> 'BUSINESS_MANUFACTURING_LABOR_CAPACITY_UNAVAILABLE' then raise; end if; end;
      select public.start_player_business_manufacturing_job_v2(${g},${p},${key},proof.product_key,1,'standard','loop-manufacturing-start-001') into job;
      before_replay := jsonb_build_object('events',(select count(*) from public.inventory_events where game_session_id=${g}),'postings',(select count(*) from public.inventory_transactions where game_session_id=${g}),'ledger',(select count(*) from public.ledger_entries where game_session_id=${g}));
      select public.start_player_business_manufacturing_job_v2(${g},${p},${key},proof.product_key,1,'standard','loop-manufacturing-start-001') into replay;
      if before_replay is distinct from jsonb_build_object('events',(select count(*) from public.inventory_events where game_session_id=${g}),'postings',(select count(*) from public.inventory_transactions where game_session_id=${g}),'ledger',(select count(*) from public.ledger_entries where game_session_id=${g})) then raise exception 'LOOP_MANUFACTURING_START_REPLAY_WROTE_EVIDENCE'; end if;
      if (job->>'replayed')::boolean or not (replay->>'replayed')::boolean or job->>'jobKey' is distinct from replay->>'jobKey' then raise exception 'LOOP_MANUFACTURING_START_REPLAY_FAILED'; end if;
      begin
        perform public.start_player_business_manufacturing_job_v2(${g},${p},${key},proof.product_key,2,'standard','loop-manufacturing-start-001');
        raise exception 'EXPECTED_IDEMPOTENCY_REJECTION_MISSING';
      exception when others then if sqlerrm <> 'BUSINESS_MANUFACTURING_IDEMPOTENCY_CONFLICT' then raise; end if; end;
      update manufacturing_loop_proof set job_id=jobs.id, job_key=jobs.public_key
        from public.business_manufacturing_jobs jobs where jobs.public_key=job->>'jobKey';
      if not exists(select 1 from public.business_labor_reservations r join manufacturing_loop_proof target on target.job_id=r.manufacturing_job_id
        where r.game_session_id=${g} and r.business_id=${b} and r.employee_id=proof.employee_id and r.role_definition_id=proof.workforce_role and r.reserved_minutes=5
          and r.status='reserved' and r.reservation_kind='production_job' and r.source_reference_key like 'manufacturing:%')
        or (select count(*) from public.business_labor_reservations r join manufacturing_loop_proof target on target.job_id=r.manufacturing_job_id)<>1
        then raise exception 'LOOP_MANUFACTURING_LABOR_HOLD_INVALID'; end if;
      if not exists(select 1 from public.inventory_holdings h where h.game_session_id=${g} and h.inventory_account_id=proof.warehouse_id and h.game_item_id=proof.input_id and h.quantity_owned=6 and h.quantity_reserved=2)
        then raise exception 'LOOP_MANUFACTURING_MATERIAL_NOT_STAGED'; end if;
      perform * from public.start_queued_business_manufacturing_jobs_v2(${g},25);
      if exists(select 1 from public.claim_due_business_manufacturing_jobs_v2(${g},10,90)) then raise exception 'LOOP_MANUFACTURING_CLAIMED_BEFORE_DUE'; end if;
    end $start$;
    select pg_sleep(1.2);
    do $completion$
    declare claim record; result record; replay record; proof manufacturing_loop_proof%rowtype; draft jsonb; stocked jsonb; published jsonb; before_replay jsonb; quote jsonb; sale jsonb; sale_replay jsonb; buyer_before numeric; seller_before numeric; seller_account uuid;
    begin
      select * into proof from manufacturing_loop_proof;
      select * into claim from public.claim_due_business_manufacturing_jobs_v2(${g},10,90) where job_id=proof.job_id;
      if claim.job_id is null or claim.completion_attempt_count<>1 then raise exception 'LOOP_MANUFACTURING_CLAIM_MISSING'; end if;
      begin
        perform public.complete_business_manufacturing_job_v2(${g},claim.job_id,gen_random_uuid());
        raise exception 'EXPECTED_LEASE_REJECTION_MISSING';
      exception when others then if sqlerrm <> 'BUSINESS_MANUFACTURING_COMPLETION_LEASE_INVALID' then raise; end if; end;
      select * into result from public.complete_business_manufacturing_job_v2(${g},claim.job_id,claim.lease_token);
      before_replay := jsonb_build_object('events',(select count(*) from public.inventory_events where game_session_id=${g}),'postings',(select count(*) from public.inventory_transactions where game_session_id=${g}),'ledger',(select count(*) from public.ledger_entries where game_session_id=${g}));
      select * into replay from public.complete_business_manufacturing_job_v2(${g},claim.job_id,claim.lease_token);
      if before_replay is distinct from jsonb_build_object('events',(select count(*) from public.inventory_events where game_session_id=${g}),'postings',(select count(*) from public.inventory_transactions where game_session_id=${g}),'ledger',(select count(*) from public.ledger_entries where game_session_id=${g})) then raise exception 'LOOP_MANUFACTURING_COMPLETION_REPLAY_WROTE_EVIDENCE'; end if;
      if result.replayed or not replay.replayed or result.output_quantity<>3 or result.material_cost_basis<>6 or result.labor_cost_basis<>5
        or result.total_cost_basis<>11 or result.finished_unit_cost<>3.666667 or result.status<>'completed'
        then raise exception 'LOOP_MANUFACTURING_COMPLETION_COST_OR_REPLAY_INVALID'; end if;
      if not exists(select 1 from public.business_labor_reservations where manufacturing_job_id=proof.job_id and status='consumed' and reserved_minutes=5)
        or not exists(select 1 from public.business_manufacturing_job_materials where job_id=proof.job_id and status='consumed' and staged_quantity=3)
        or (select count(*) from public.business_manufacturing_completion_receipts where job_id=proof.job_id)<>1
        then raise exception 'LOOP_MANUFACTURING_RESOURCES_NOT_CONSUMED_ONCE'; end if;
      if not exists(select 1 from public.business_inventory i join public.inventory_holdings h on h.inventory_account_id=i.inventory_account_id and h.game_item_id=i.game_item_id and h.game_session_id=i.game_session_id
        where i.game_session_id=${g} and i.business_id=${b} and i.game_item_id=proof.output_id and i.quantity=3 and h.quantity_owned=3 and i.total_cost_basis=11.0001 and i.unit_cost=h.average_unit_cost and h.average_unit_cost=3.6667)
        then raise exception 'LOOP_MANUFACTURING_FINISHED_GOODS_NOT_PROJECTED'; end if;
      insert into public.store_items(game_session_id,item_key,name,category,price,currency_code,stock_quantity,status,visibility,game_item_id)
        values(${g},'loop_manufacturing_output','Loop Manufactured Output','goods',12,'ECO',0,'active','visible',proof.output_id);
      draft := public.create_owned_business_store_offer_draft_v1(${g},${p},${key},'loop_manufacturing_output',12,'loop-manufacturing-offer-001');
      stocked := public.stock_owned_business_store_offer_v1(${g},${p},${key},draft->>'offerKey',3,(draft->>'version')::bigint,'loop-manufacturing-stock-001');
      published := public.publish_owned_business_store_offer_v1(${g},${p},${key},draft->>'offerKey',(stocked->>'offerVersion')::bigint,'loop-manufacturing-publish-001');
      if published->>'status'<>'active' or not exists(select 1 from public.store_seller_offers o join public.inventory_holdings h on h.inventory_account_id=o.inventory_account_id and h.game_item_id=o.game_item_id and h.game_session_id=o.game_session_id
        where o.public_key=draft->>'offerKey' and h.quantity_owned=3 and h.average_unit_cost=3.6667)
        then raise exception 'LOOP_MANUFACTURING_OUTPUT_NOT_SALE_READY'; end if;
      select balance into buyer_before from public.account_balances where game_session_id=${g} and player_id=${lit(game.buyerOneId)} and business_id is null and account_type='checking' and currency_code='ECO';
      select balance,bank_account_id into seller_before,seller_account from public.account_balances where game_session_id=${g} and business_id=${b} and currency_code='ECO';
      if buyer_before is null or seller_before is null or not exists(select 1 from public.bank_accounts where id=seller_account and account_kind='checking' and status='active')
        then raise exception 'LOOP_MANUFACTURING_CHECKING_ACCOUNTS_MISSING'; end if;
      quote := public.create_business_store_offer_quote_v2(${g},${lit(game.buyerOneId)},draft->>'offerKey',1,(published->>'version')::bigint,'loop-manufacturing-quote-001');
      sale := public.settle_business_store_offer_v2(${g},${lit(game.buyerOneId)},draft->>'offerKey',quote->>'quoteKey',1,(published->>'version')::bigint,'loop-manufacturing-sale-001');
      if sale->>'replayed' is distinct from 'false' or (sale->>'quantity')::integer<>1
        or (sale->>'buyerDebit')::numeric<>12 or (sale->>'businessCredit')::numeric<>12
        or (sale->>'sourceUnitCost')::numeric<>3.6667 or (sale->>'costOfGoodsSold')::numeric<>3.6667
        or (sale->>'remainingListedQuantity')::integer<>2
        then raise exception 'LOOP_MANUFACTURING_SALE_RECEIPT_INVALID'; end if;
      if (select balance from public.account_balances where game_session_id=${g} and player_id=${lit(game.buyerOneId)} and business_id is null and account_type='checking' and currency_code='ECO') is distinct from buyer_before-12
        or (select balance from public.account_balances where game_session_id=${g} and bank_account_id=seller_account) is distinct from seller_before+12
        or not exists(select 1 from public.store_offer_purchase_receipts r join public.ledger_entries debit on debit.id=r.buyer_debit_ledger_entry_id
          join public.ledger_entries credit on credit.id=r.business_credit_ledger_entry_id
          join public.inventory_transactions posting on posting.id=r.inventory_transaction_id and posting.status='committed'
          where r.game_session_id=${g} and r.public_key=sale->>'receiptKey' and r.business_id=${b} and r.quantity=1 and r.cost_of_goods_sold=3.6667)
        then raise exception 'LOOP_MANUFACTURING_SALE_CASH_OR_COMMITTED_EVIDENCE_INVALID'; end if;
      before_replay := jsonb_build_object('events',(select count(*) from public.inventory_events where game_session_id=${g}),'postings',(select count(*) from public.inventory_transactions where game_session_id=${g}),'ledger',(select count(*) from public.ledger_entries where game_session_id=${g}),'receipts',(select count(*) from public.store_offer_purchase_receipts where game_session_id=${g}));
      sale_replay := public.settle_business_store_offer_v2(${g},${lit(game.buyerOneId)},draft->>'offerKey',quote->>'quoteKey',1,(published->>'version')::bigint,'loop-manufacturing-sale-001');
      if sale_replay->>'replayed' is distinct from 'true' or (sale_replay-'replayed') is distinct from (sale-'replayed')
        or before_replay is distinct from jsonb_build_object('events',(select count(*) from public.inventory_events where game_session_id=${g}),'postings',(select count(*) from public.inventory_transactions where game_session_id=${g}),'ledger',(select count(*) from public.ledger_entries where game_session_id=${g}),'receipts',(select count(*) from public.store_offer_purchase_receipts where game_session_id=${g}))
        then raise exception 'LOOP_MANUFACTURING_SALE_REPLAY_MUTATED_EVIDENCE'; end if;
      if not exists(select 1 from public.store_seller_offers o join public.inventory_holdings h on h.inventory_account_id=o.inventory_account_id and h.game_item_id=o.game_item_id and h.game_session_id=o.game_session_id
        where o.public_key=draft->>'offerKey' and h.quantity_owned=2 and h.average_unit_cost=3.6667)
        or (select balance from public.account_balances where game_session_id=${g} and player_id=${lit(game.buyerOneId)} and business_id is null and account_type='checking' and currency_code='ECO') is distinct from buyer_before-12
        or (select balance from public.account_balances where game_session_id=${g} and bank_account_id=seller_account) is distinct from seller_before+12
        then raise exception 'LOOP_MANUFACTURING_SALE_REPLAY_CHANGED_STOCK_OR_CASH'; end if;
    end $completion$;
    rollback;`;
}

export function verifyBusinessPlayerManufacturing({ game, secondGame, runSql }) {
  runSql(businessPlayerManufacturingSql(game));
  console.log("ok - real timed manufacturing reserves material/labor, claims after due, completes once, conserves cost, stocks output and settles buyer/seller Checking exactly once");
  runSql(businessPlayerManufacturingTimedServicesSql(game, secondGame));
  console.log("ok - autonomous timed services bounds queue work, fences paused and archived games, recovers leases and settles inventory once");
}

export function businessPlayerManufacturingReadyGameSql(game) {
  return `insert into public.game_settings (game_session_id, stock_market_window)
    values(${lit(game.id)}, '{"timezone":"UTC"}'::jsonb)
    on conflict(game_session_id) do update
    set stock_market_window=coalesce(public.game_settings.stock_market_window,'{}'::jsonb)||excluded.stock_market_window;
    do $manufacturing_ready$
    declare fixture_country_id uuid;
    begin
      -- FX provisioning needs the ten canonical countries. The Business fixture
      -- adds TST for its cash and inventory checks, so exclude it during bootstrap.
      update public.country_profiles
      set status='disabled'
      where country_code='TST' and status='active' and id=(
        select country_id from public.players where game_session_id=${lit(game.id)} and id=${lit(game.ownerId)}
      )
      returning id into fixture_country_id;

      update public.game_sessions
      set provisioning_status='ready',provisioning_pack_id='econovaria.beta-seed-pack.v1',
          provisioning_pack_version='1.0.0-beta',provisioning_pack_sha256=repeat('a',64),
          provisioning_source_game_session_id=id,provisioned_at=clock_timestamp()
      where id=${lit(game.id)};

      update public.country_profiles set status='active' where id=fixture_country_id;
    end $manufacturing_ready$;`;
}

export function businessPlayerManufacturingTimedServicesSql(game, secondGame) {
  const g = lit(game.id), p = lit(game.ownerId), key = lit(game.businessKey);
  const foreignGame = secondGame ? `${lit(secondGame.id)}::uuid` : "gen_random_uuid()";
  const warehouseStock = 70;
  return `${businessPlayerManufacturingSetupSql(game, warehouseStock, 6)}
    create temporary table timed_manufacturing_jobs(slot bigint, job_id uuid, job_key text) on commit drop;

    do $enqueue$
    declare product text; job jsonb; slot integer;
    begin
      if has_function_privilege('anon','public.run_due_autonomous_timed_services_v1(timestamptz)','execute')
        or has_function_privilege('authenticated','public.run_due_autonomous_timed_services_v1(timestamptz)','execute')
        or not has_function_privilege('service_role','public.run_due_autonomous_timed_services_v1(timestamptz)','execute')
        or has_function_privilege('service_role','private.run_due_business_manufacturing_v1()','execute')
        then raise exception 'TIMED_MANUFACTURING_AUTHORITY_INVALID'; end if;
      select product_key into strict product from manufacturing_loop_proof;
      for slot in 1..6 loop
        job := public.start_player_business_manufacturing_job_v2(${g},${p},${key},product,slot,'standard','timed-manufacturing-start-' || slot);
        if job->>'status' is distinct from 'queued' or job->>'resourceState' is distinct from 'reserved'
          then raise exception 'TIMED_MANUFACTURING_NOT_QUEUED'; end if;
      end loop;
      insert into timed_manufacturing_jobs
        select row_number() over (order by queue_available_at,public_key),id,public_key
        from public.business_manufacturing_jobs where game_session_id=${g} and idempotency_key like 'timed-manufacturing-start-%';
      perform * from public.run_due_autonomous_timed_services_v1(clock_timestamp());
      if (select count(*) from public.business_manufacturing_jobs j join timed_manufacturing_jobs t on t.job_id=j.id where j.status='queued')<>6
        then raise exception 'TIMED_MANUFACTURING_UNREADY_GAME_ADVANCED'; end if;
    end $enqueue$;

    ${businessPlayerManufacturingReadyGameSql(game)}

    set local role service_role;
    select * from public.run_due_autonomous_timed_services_v1(clock_timestamp());
    reset role;

    do $first_tick$
    declare first_read jsonb;
    begin
      first_read := public.list_player_business_manufacturing_jobs_v2(${g},${p},${key},100);
      if (select count(*) from jsonb_array_elements(first_read) j where j->>'status'='in_progress' and j->>'startedAt' is not null and j->>'completesAt' is not null)<>5
        or (select count(*) from jsonb_array_elements(first_read) j where j->>'status'='queued')<>1
        or exists(select 1 from public.business_manufacturing_jobs j join timed_manufacturing_jobs t on t.job_id=j.id
          where j.completion_attempt_count<>0 or j.status<>case when t.slot=6 then 'queued' else 'in_progress' end)
        then raise exception 'TIMED_MANUFACTURING_FIRST_TICK_INVALID'; end if;
      -- Assign recovery scenarios in the completion worker's order, which depends on each job's duration.
      with due_order as (
        select j.id, row_number() over (order by j.completes_at,j.public_key) as slot
        from public.business_manufacturing_jobs j join timed_manufacturing_jobs t on t.job_id=j.id
        where t.slot<6
      )
      update timed_manufacturing_jobs t set slot=due_order.slot from due_order where t.job_id=due_order.id;
    end $first_tick$;

    select pg_sleep(greatest(0,(select extract(epoch from max(j.completes_at)-clock_timestamp())
      from public.business_manufacturing_jobs j join timed_manufacturing_jobs t on t.job_id=j.id)) + 0.05);

    do $recovery$
    declare live_claim record; job_state public.business_manufacturing_jobs%rowtype; job_key text; cancelled jsonb;
    begin
      -- Model a lease committed by an earlier invocation that then crashed.
      select * into strict live_claim from public.claim_due_business_manufacturing_jobs_v2(${g},1,90);
      if live_claim.job_id is distinct from (select job_id from timed_manufacturing_jobs where slot=1)
        then raise exception 'TIMED_MANUFACTURING_UNEXPECTED_LEASE'; end if;
      begin
        perform public.complete_business_manufacturing_job_v2(${foreignGame},live_claim.job_id,live_claim.lease_token);
        raise exception 'TIMED_MANUFACTURING_CROSS_GAME_LEASE_ACCEPTED';
      exception when others then
        if sqlerrm<>'BUSINESS_MANUFACTURING_JOB_NOT_FOUND' then raise; end if;
      end;
      update public.business_manufacturing_jobs j set completion_attempt_count=j.completion_max_attempts
        from timed_manufacturing_jobs t where j.id=t.job_id and t.slot=2;
      select t.job_key into strict job_key from timed_manufacturing_jobs t where t.slot=3;
      cancelled := public.cancel_player_business_manufacturing_job_v2(${g},${p},${key},job_key,'timed-manufacturing-cancel-3');
      if cancelled->>'status' is distinct from 'cancelled' then raise exception 'TIMED_MANUFACTURING_CANCEL_FAILED'; end if;

      update public.game_sessions set lifecycle_state='paused',status='disabled' where id=${g};
      perform * from public.run_due_autonomous_timed_services_v1(clock_timestamp());
      if exists(select 1 from public.business_manufacturing_jobs j join timed_manufacturing_jobs t on t.job_id=j.id
        where j.status in ('completed','failed') or (t.slot=6 and j.status<>'queued'))
        then raise exception 'TIMED_MANUFACTURING_PAUSED_GAME_ADVANCED'; end if;
      begin
        update public.game_sessions set lifecycle_state='archived',status='archived' where id=${g};
        perform * from public.run_due_autonomous_timed_services_v1(clock_timestamp());
        if exists(select 1 from public.business_manufacturing_jobs j join timed_manufacturing_jobs t on t.job_id=j.id
          where j.status in ('completed','failed') or (t.slot=6 and j.status<>'queued'))
          then raise exception 'TIMED_MANUFACTURING_ARCHIVED_GAME_ADVANCED'; end if;
        raise sqlstate 'ZX001';
      exception when sqlstate 'ZX001' then
        -- Roll back only the fixture's archived test state.
        null;
      end;

      update public.game_sessions set lifecycle_state='active',status='active' where id=${g};
      perform * from public.run_due_autonomous_timed_services_v1(clock_timestamp());
      select * into strict job_state from public.business_manufacturing_jobs where id=live_claim.job_id;
      if job_state.status<>'in_progress' or job_state.completion_lease_token is distinct from live_claim.lease_token
        or job_state.completion_attempt_count<>1
        then raise exception 'TIMED_MANUFACTURING_LIVE_LEASE_STOLEN'; end if;
      if exists(select 1 from public.business_manufacturing_jobs j join timed_manufacturing_jobs t on t.job_id=j.id
        where (t.slot=2 and j.status<>'failed') or (t.slot=3 and j.status<>'cancelled') or (t.slot in (4,5) and j.status<>'completed'))
        then raise exception 'TIMED_MANUFACTURING_TERMINAL_TRANSITIONS_INVALID'; end if;
      update public.business_manufacturing_jobs set completion_lease_expires_at=clock_timestamp()-interval '1 second' where id=live_claim.job_id;
      begin
        perform public.complete_business_manufacturing_job_v2(${g},live_claim.job_id,live_claim.lease_token);
        raise exception 'TIMED_MANUFACTURING_EXPIRED_LEASE_ACCEPTED';
      exception when others then
        if sqlerrm<>'BUSINESS_MANUFACTURING_COMPLETION_LEASE_INVALID' then raise; end if;
      end;
    end $recovery$;

    select pg_sleep(greatest(0,(select extract(epoch from max(j.completes_at)-clock_timestamp())
      from public.business_manufacturing_jobs j join timed_manufacturing_jobs t on t.job_id=j.id)) + 0.05);
    select * from public.run_due_autonomous_timed_services_v1(clock_timestamp());

    do $settled$
    declare proof manufacturing_loop_proof%rowtype; refreshed jsonb; transaction_count integer; event_count integer; expected_output numeric;
    begin
      select * into strict proof from manufacturing_loop_proof;
      refreshed := public.list_player_business_manufacturing_jobs_v2(${g},${p},${key},100);
      select sum(j.quantity * 3) into expected_output from public.business_manufacturing_jobs j
        join timed_manufacturing_jobs t on t.job_id=j.id where t.slot in (1,4,5,6);
      if (select count(*) from jsonb_array_elements(refreshed) j where j->>'status'='completed' and (j->>'completedOutputQuantity')::numeric=(j->>'quantity')::numeric*3)<>4
        or not exists (select 1 from public.business_manufacturing_jobs j join timed_manufacturing_jobs t on t.job_id=j.id where t.slot=1 and j.completion_attempt_count=2 and j.status='completed')
        then raise exception 'TIMED_MANUFACTURING_RECOVERED_OUTPUT_NOT_VISIBLE'; end if;
      if (select count(*) from public.business_manufacturing_completion_receipts r join timed_manufacturing_jobs t on t.job_id=r.job_id
        join public.inventory_transactions i on i.id=r.inventory_transaction_id and i.game_session_id=${g}
        join public.business_manufacturing_jobs j on j.id=t.job_id
        where r.game_session_id=${g} and r.completed_output_quantity=j.quantity*3 and i.source_action='job_completed' and i.status='committed')<>4
        then raise exception 'TIMED_MANUFACTURING_RECEIPTS_NOT_CONSERVED'; end if;
      if (select count(*) from public.business_labor_reservations r join timed_manufacturing_jobs t on t.job_id=r.manufacturing_job_id where r.status='consumed')<>4
        or (select count(*) from public.business_labor_reservations r join timed_manufacturing_jobs t on t.job_id=r.manufacturing_job_id where r.status='released')<>2
        or not exists (select 1 from public.inventory_holdings h where h.game_session_id=${g} and h.inventory_account_id=proof.warehouse_id
          and h.game_item_id=proof.input_id and h.quantity_owned=${warehouseStock}-expected_output and h.quantity_reserved=2)
        or not exists (select 1 from public.inventory_holdings h join public.inventory_accounts a on a.id=h.inventory_account_id and a.game_session_id=h.game_session_id
          where h.game_session_id=${g} and a.account_kind='finished_goods' and h.game_item_id=proof.output_id and h.quantity_owned=expected_output and h.quantity_reserved=0)
        then raise exception 'TIMED_MANUFACTURING_INVENTORY_NOT_CONSERVED'; end if;
      if (select count(*) from public.inventory_transactions i join timed_manufacturing_jobs t on t.job_id=i.source_id
        where i.game_session_id=${g} and i.source_domain='business' and i.source_action='manufacturing_resources_released')<>2
        or exists (
          select 1 from timed_manufacturing_jobs t join public.business_manufacturing_jobs j on j.id=t.job_id
          where t.slot in (2,3) and (
            select count(*) from public.inventory_transactions i
            join public.inventory_events e on e.inventory_transaction_id=i.id and e.game_session_id=i.game_session_id
            where i.game_session_id=${g} and i.source_id=j.id and i.source_domain='business'
              and i.source_action='manufacturing_resources_released' and i.transaction_type='transfer' and i.status='committed'
              and e.event_type='ADJUSTED'
              and e.metadata->>'reasonCode'=case when t.slot=2 then 'completion_attempts_exhausted' else 'player_cancelled' end
              and ((e.metadata->>'location'='work_in_progress' and e.quantity_delta=-j.quantity*3)
                or (e.metadata->>'location'='warehouse' and e.quantity_delta=j.quantity*3))
          )<>2
        ) then raise exception 'TIMED_MANUFACTURING_RELEASE_EVENTS_NOT_BALANCED'; end if;
      select count(*) into transaction_count from public.inventory_transactions i join timed_manufacturing_jobs t on t.job_id=i.source_id;
      select count(*) into event_count from public.inventory_events e join timed_manufacturing_jobs t on t.job_id=e.source_id;
      perform * from public.run_due_autonomous_timed_services_v1(clock_timestamp());
      if transaction_count<>(select count(*) from public.inventory_transactions i join timed_manufacturing_jobs t on t.job_id=i.source_id)
        or event_count<>(select count(*) from public.inventory_events e join timed_manufacturing_jobs t on t.job_id=e.source_id)
        then raise exception 'TIMED_MANUFACTURING_REPLAY_POSTED_AGAIN'; end if;
    end $settled$;
    rollback;`;
}

// Cross-session races need a committed setup, unlike the serial rollback proof.
// Reuse exactly its canonical setup but omit every command and assertion.
export function businessPlayerManufacturingRaceFixtureSql(game) {
  return `${businessPlayerManufacturingSetupSql(game, 30)}\n    commit;`;
}
