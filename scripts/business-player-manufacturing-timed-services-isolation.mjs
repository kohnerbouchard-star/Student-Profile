import assert from "node:assert/strict";
import { marketplaceInventoryFixtureSql } from "../player-terminal/tools/marketplace-inventory-fixture.mjs";
import { businessPlayerManufacturingReadyGameSql } from "./business-player-manufacturing-database.mjs";
import {
  FIXTURE, openPsqlSession, runJson, runSql, sqlLiteral as lit,
} from "./business-phase10-atomic-settlement-database-support.mjs";

// Run after the existing separate-session manufacturing and lease proofs, in the same local disposable fixture.
export async function verifyTimedServicesFailureIsolation() {
  const { one, two } = FIXTURE.games;
  const early = lit(one.id), later = lit(two.id);
  runSql(`begin;
    update public.game_sessions set status='active', lifecycle_state='active' where id=${early};
    ${businessPlayerManufacturingReadyGameSql(one)}
    ${[one, two].map((game) => marketplaceInventoryFixtureSql({ gameId: game.id, sellerId: game.buyerOneId, itemId: game.storeItemId })).join("\n")}
    ${[one, two].map((game, index) => `select * from public.create_marketplace_listing_public_v2(
      ${lit(game.id)},${lit(game.buyerOneId)},${lit(`fixture_widget_${index === 0 ? "one" : "two"}`)},2,10,'ECO','Used',1,
      'timed-isolation-marketplace');`).join("\n")}
    do $loans$
    declare fixture record; product uuid; application text;
    begin
      for fixture in select * from (values (${early}::uuid,${lit(one.buyerTwoId)}::uuid),
        (${later}::uuid,${lit(two.buyerTwoId)}::uuid)) as games(game_id, player_id)
      loop
        insert into public.loan_products(game_session_id,name,currency_code,minimum_amount,maximum_amount,annual_rate,term_cycles,disclosure_text)
        values(fixture.game_id,'Disposable Timer Loan','ECO',1,1000,0.365,12,'Synthetic isolated timer qualification.') returning id into product;
        insert into public.loan_applications(game_session_id,player_id,loan_product_id,amount,purpose,repayment_source,
          credit_score,projected_payment,affordability_ratio,idempotency_key,request_hash)
        values(fixture.game_id,fixture.player_id,product,100,'Timer fixture','checking',650,10,0.1,'timed-isolation-loan',repeat('a',64))
        returning public_key into application;
        perform * from public.review_player_loan_application_v1(fixture.game_id,${lit(FIXTURE.staffId)},application,
          'approve','Disposable timer fixture','timed-isolation-approve');
      end loop;
    end $loans$;
    create function private.timed_services_fixture_fail_marketplace() returns trigger language plpgsql as $fixture$
    begin
      if old.game_session_id=${early} and old.seller_idempotency_key='timed-isolation-marketplace' and new.status='expired' then
        raise exception using errcode='P7744', message='Disposable timed services Marketplace fault';
      end if;
      return new;
    end $fixture$;
    create trigger timed_services_fixture_fail_marketplace before update on public.marketplace_listings
      for each row execute function private.timed_services_fixture_fail_marketplace();
    insert into public.business_products(game_session_id,business_id,name,category,status,unit_price,reference_price,
      unit_input_cost,unit_labor_cost,product_kind,output_game_item_id)
    select game_session_id,business_id,'Timed Isolation Output',category,status,unit_price,reference_price,
      unit_input_cost,unit_labor_cost,product_kind,output_game_item_id
    from public.business_products where game_session_id=${later} and name='Loop Manufactured Output';
    update private.autonomous_timed_services_cursor_v1 set after_id=null;
    commit;`);

  const jobKey = runJson(`select to_jsonb(public.start_player_business_manufacturing_job_v2(
    ${later},${lit(two.ownerId)},${lit(two.businessKey)},
    (select public_key from public.business_products where game_session_id=${later} and name='Timed Isolation Output'),
    1,'expedite','timed-isolation-manufacturing')->>'jobKey')::text;`);
  const job = lit(jobKey);
  runSql(`select * from public.start_queued_business_manufacturing_jobs_v2(${later},5);
    select pg_sleep(greatest(0,(select extract(epoch from completes_at-clock_timestamp()) from public.business_manufacturing_jobs
      where game_session_id=${later} and public_key=${job})) + 0.05);`);
  const asOf = lit(runJson("select to_jsonb(now() + interval '2 days')::text;"));
  const invoke = `select coalesce(jsonb_agg(to_jsonb(result)),'[]'::jsonb)::text
    from public.run_due_autonomous_timed_services_v1(${asOf}::timestamptz) result;`;
  const inspect = () => runJson(`select jsonb_build_object(
    'listings', (select jsonb_agg(jsonb_build_object('status',listing.status,'quantity',listing.quantity_available,'reserved',holding.quantity_reserved)
      order by listing.game_session_id) from public.marketplace_listings listing join public.inventory_holdings holding on holding.id=listing.inventory_holding_id
      where listing.game_session_id in (${early},${later}) and listing.seller_idempotency_key='timed-isolation-marketplace'),
    'accrued', (select jsonb_agg(loan.accrued_interest order by loan.game_session_id)
      from public.player_loans loan join public.loan_applications app on app.id=loan.application_id
      where loan.game_session_id in (${early},${later}) and app.idempotency_key='timed-isolation-loan'),
    'cursor', (select after_id from private.autonomous_timed_services_cursor_v1 where singleton),
    'marketplaceEvents', (select count(*) from public.marketplace_audit_events event join public.marketplace_listings listing on listing.id=event.listing_id
      where listing.game_session_id in (${early},${later}) and listing.seller_idempotency_key='timed-isolation-marketplace' and event.action='listing_expired'),
    'failures', (select jsonb_agg(jsonb_build_object('service', target_type, 'error', metadata ->> 'sqlstate', 'action', action) order by created_at)
      from public.audit_log where game_session_id=${early} and action in ('autonomous_timed_service_failed','autonomous_timed_service_recovered')),
    'receipts', (select count(*) from public.business_manufacturing_completion_receipts receipt
      join public.business_manufacturing_jobs manufacturing on manufacturing.id=receipt.job_id
      where manufacturing.game_session_id=${later} and manufacturing.public_key=${job}),
    'finishedUnits', (select sum(holding.quantity_owned) from public.inventory_holdings holding
      join public.inventory_accounts account on account.id=holding.inventory_account_id and account.game_session_id=holding.game_session_id
      join public.game_items item on item.id=holding.game_item_id and item.game_session_id=holding.game_session_id
      where holding.game_session_id=${later} and account.account_kind='finished_goods' and item.canonical_key='loop_manufacturing_output'),
    'ledgerRows', (select count(*) from public.ledger_entries where game_session_id in (${early},${later}))
  )::text;`);

  const before = inspect();
  assert.equal(before.receipts, 0);
  assert.deepEqual(before.accrued, [0, 0]);
  assert.ok(before.listings.every(({ status, quantity, reserved }) => ["active", "draft"].includes(status) && quantity === 2 && reserved === 2));
  const owner = openPsqlSession("timed_services_abandoned_owner");
  const replacement = openPsqlSession("timed_services_replacement");
  try {
    await Promise.all([owner.waitFor("SESSION_READY:"), replacement.waitFor("SESSION_READY:")]);
    const ownerPid = Number(owner.takeOutput().match(/SESSION_READY:(\d+)/u)?.[1]);
    const replacementPid = Number(replacement.takeOutput().match(/SESSION_READY:(\d+)/u)?.[1]);
    assert.ok(ownerPid > 0 && replacementPid > 0 && ownerPid !== replacementPid);
    owner.write(`begin; set local role service_role; ${invoke} select 'OWNER_PREPARED';`);
    await owner.waitFor("OWNER_PREPARED");
    const attempted = JSON.parse(owner.takeOutput().split("\n").find((line) => line.startsWith("[")));
    assert.deepEqual(attempted.map((row) => [row.game_session_id, row.marketplace_listings_expired, row.loans_accrued]), [
      [one.id, null, 1], [two.id, 1, 1],
    ]);
    replacement.write(`begin; set local role service_role; ${invoke} commit; select 'CONTENDER_RETURNED';`);
    await replacement.waitFor("CONTENDER_RETURNED");
    assert.equal(replacement.takeOutput().split("\n").find((line) => line.startsWith("[")), "[]");
    assert.deepEqual(inspect(), before, "uncommitted work, audit state and cursor must be invisible");
    assert.equal(runJson(`select to_jsonb(pg_terminate_backend(pid,5000))::text from pg_stat_activity
      where application_name='timed_services_abandoned_owner' and pid=${ownerPid};`), true);
    owner.close();
    replacement.write(`begin; set local role service_role; ${invoke} commit; select 'REPLACEMENT_COMMITTED';`);
    await replacement.waitFor("REPLACEMENT_COMMITTED");
    assert.equal(replacement.errors, "");
    replacement.takeOutput();
    const recovered = inspect();
    assert.deepEqual(recovered.listings, [before.listings[0], { status: "expired", quantity: 0, reserved: 0 }]);
    assert.deepEqual(recovered.accrued, [0.2, 0.2]);
    assert.equal(recovered.marketplaceEvents, 1);
    assert.equal(recovered.receipts, 1);
    assert.equal(recovered.finishedUnits, before.finishedUnits + 3);
    assert.equal(recovered.ledgerRows, before.ledgerRows);
    assert.deepEqual(recovered.failures, [{ service: "marketplace_expiry", error: "P7744", action: "autonomous_timed_service_failed" }]);
    runSql(`begin; set local role service_role; ${invoke} commit;`);
    assert.deepEqual(inspect(), recovered, "repeated failure reports once and successful economic work does not replay");
  } finally {
    owner.close();
    replacement.close();
    runSql(`drop trigger timed_services_fixture_fail_marketplace on public.marketplace_listings;
      drop function private.timed_services_fixture_fail_marketplace();`);
  }

  runSql(`begin; set local role service_role; ${invoke} commit;`);
  const final = inspect();
  assert.deepEqual(final.listings, Array.from({ length: 2 }, () => ({ status: "expired", quantity: 0, reserved: 0 })));
  assert.deepEqual(final.accrued, [0.2, 0.2]);
  assert.equal(final.marketplaceEvents, 2);
  assert.equal(final.receipts, 1);
  assert.deepEqual(final.failures, [
    { service: "marketplace_expiry", error: "P7744", action: "autonomous_timed_service_failed" },
    { service: "marketplace_expiry", error: null, action: "autonomous_timed_service_recovered" },
  ]);
  console.log("ok - early Marketplace failure rolls back its reservation release, later Marketplace and both loans progress, and a replacement timer commits finished goods once");
}

export function verifyTimedServicesRotation() {
  runSql(`begin;
    do $fixture$
    begin
      if has_table_privilege('service_role','private.autonomous_timed_services_cursor_v1','select')
        or has_function_privilege('service_role','private.record_autonomous_timed_service_outcome_v1(uuid,text,text)','execute')
        or has_function_privilege('authenticated','private.record_autonomous_timed_service_outcome_v1(uuid,text,text)','execute')
        or has_function_privilege('anon','private.record_autonomous_timed_service_outcome_v1(uuid,text,text)','execute')
        then raise exception 'TIMED_SERVICES_PRIVATE_AUTHORITY_EXPOSED'; end if;
    end $fixture$;
    create temporary table timed_rotation_games(id uuid primary key) on commit drop;
    insert into timed_rotation_games select ('48000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid from generate_series(1,11) n;
    insert into public.game_sessions(id,owner_staff_user_id,name,lifecycle_state,provisioning_status)
      select id,${lit(FIXTURE.staffId)},'Timed rotation fixture','draft','pending' from timed_rotation_games;
    insert into public.game_settings(game_session_id,stock_market_window)
      select id, '{"timezone":"UTC"}'::jsonb from timed_rotation_games;
    update public.country_profiles set status='disabled' where country_code='TST' and status='active';
    update public.game_sessions set status='active',lifecycle_state='active',provisioning_status='ready',
      provisioning_pack_id='econovaria.beta-seed-pack.v1',provisioning_pack_version='1.0.0-beta',provisioning_pack_sha256=repeat('a',64),
      provisioning_source_game_session_id=id,provisioned_at=clock_timestamp()
      where id in (select id from timed_rotation_games);
    update public.country_profiles set status='active' where country_code='TST';
    update public.game_sessions set status='disabled',lifecycle_state='paused' where id='48000000-0000-0000-0000-000000000001';
    update public.game_sessions set status='archived',lifecycle_state='archived' where id='48000000-0000-0000-0000-000000000002';
    update private.autonomous_timed_services_cursor_v1 set after_id=null;
    do $rotation$
    declare first_pass uuid[]; second_pass uuid[]; visited integer;
    begin
      select array_agg(game_session_id order by ordinality) into first_pass from public.run_due_autonomous_timed_services_v1(clock_timestamp()) with ordinality;
      select array_agg(game_session_id order by ordinality) into second_pass from public.run_due_autonomous_timed_services_v1(clock_timestamp()) with ordinality;
      select count(distinct id) into visited from unnest(first_pass || second_pass) id
      where id in (select id from timed_rotation_games);
      if cardinality(first_pass)<>8 or cardinality(second_pass)<>8 or visited<>9
        or second_pass[1] <= first_pass[8]
        or ('48000000-0000-0000-0000-000000000001'::uuid = any(first_pass || second_pass))
        or ('48000000-0000-0000-0000-000000000002'::uuid = any(first_pass || second_pass))
        then raise exception 'AUTONOMOUS_TIMER_ROTATION_OR_FENCE_INVALID'; end if;
    end $rotation$;
    rollback;`, { timeoutMs: 120_000 });
  console.log("ok - shared timer caps both sweeps at eight games, drains a larger ready backlog and excludes paused and archived games");
}
