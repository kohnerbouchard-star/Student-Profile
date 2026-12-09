import assert from "node:assert/strict";
import { FIXTURE, runSql, runJson, expectSqlError, snapshot, sqlLiteral as q } from "./business-phase10-atomic-settlement-database-support.mjs";
import { jsonService } from "./business-primary-ipo-fixture.mjs";

// This helper inherits the fixture's localhost-only connection guard. The R2
// completion and expired license are disposable test setup, not live actions.
export function verifyPrimaryIpoPurge(game, other, additionalTables = []) {
  const before = snapshot(other.id);
  const ids = {
    code: '71000000-0000-4000-8000-000000000014',
    entitlement: '72000000-0000-4000-8000-000000000014',
    request: '73000000-0000-4000-8000-000000000014',
    arm: '74000000-0000-4000-8000-000000000014',
  };
  // Populate retained legacy obligations so the new FK graph is exercised by deletion.
  runSql(`do $fixture$ declare b public.business_entities%rowtype; product uuid; application uuid;
    begin
      -- The Market acceptance deliberately closes its issuer before this helper.
      -- Give purge its own legacy borrower; do not reopen or mutate that issuer.
      insert into public.business_entities(game_session_id,owner_player_id,legal_name,country_code,currency_code,tax_classification)
        select game_session_id,${q(game.ownerId)},'Purge legacy borrower',country_code,currency_code,'disregarded'
        from public.business_entities where game_session_id=${q(game.id)} and id=${q(game.businessId)}
        returning * into strict b;
      perform public.ensure_business_bank_account_v2(b.game_session_id,b.id);
      insert into public.loan_products(game_session_id,name,borrower_type,currency_code,minimum_amount,
        maximum_amount,annual_rate,term_cycles,disclosure_text)
        values(b.game_session_id,'Purge obligation','business',b.currency_code,1,100,0,12,'Disposable purge obligation fixture.') returning id into product;
      insert into public.loan_applications(game_session_id,player_id,business_id,loan_product_id,amount,purpose,
        repayment_source,credit_score,projected_payment,affordability_ratio,idempotency_key,request_hash)
        values(b.game_session_id,b.owner_player_id,b.id,product,10,'Purge fixture',public.business_account_type_v1(b.public_key),
          650,1,0.1,'ref025-purge-obligation',repeat('b',64)) returning id into application;
      insert into public.player_loans(game_session_id,player_id,business_id,loan_product_id,application_id,currency_code,
        original_principal,principal_balance,annual_rate,scheduled_payment,next_due_at)
        values(b.game_session_id,b.owner_player_id,b.id,product,application,b.currency_code,10,10,0,1,now());
    end $fixture$;`);
  const tables = ['loan_applications','player_loans','business_management_mandates','business_governance_proposals','business_governance_voter_snapshots',
    'business_governance_votes','business_ownership_transactions','business_financial_statements',...additionalTables];
  const counts = Object.fromEntries(tables.map(table => [table, Number(runSql(
    `select count(*) from public.${table} where game_session_id=${q(game.id)};`).output)]));
  assert.ok(Object.values(counts).every(count => count > 0), 'purge must exercise actual IPO and financial evidence');
  jsonService("public.configure_game_data_purge_environment_v1('staging','phase14c-disposable-r2')");
  runSql(`begin;
    insert into public.purchase_codes(id,code_hash,status,max_redemptions,redeemed_count,license_duration_days)
      values(${q(ids.code)},repeat('e',64),'exhausted',1,1,null);
    insert into public.entitlements(id,purchase_code_id,staff_user_id,game_session_id,status,license_expires_at,expired_at)
      values(${q(ids.entitlement)},${q(ids.code)},${q(FIXTURE.staffId)},${q(game.id)},'expired','2000-01-01','2000-01-02');
    update private.game_data_purge_control set arm_id=${q(ids.arm)},armed_until=clock_timestamp()+interval '2 hours',
      armed_by_staff_user_id=${q(FIXTURE.staffId)},armed_at=clock_timestamp(),disarmed_at=null,updated_at=clock_timestamp() where singleton;
    insert into private.game_data_purge_requests(id,game_session_id,game_name_snapshot,entitlement_id,license_expires_at,status,
      confirmation_hash,confirmation_issued_at,confirmation_not_before,confirmation_expires_at,confirmed_by_staff_user_id,
      confirmed_at,purge_not_before,confirmed_arm_id,r2_prefix,r2_deleted_at)
      select ${q(ids.request)},id,name,${q(ids.entitlement)},'2000-01-01','r2_deleted',repeat('c',64),
        clock_timestamp()-interval '2 minutes',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '30 minutes',
        ${q(FIXTURE.staffId)},clock_timestamp()-interval '1 minute',clock_timestamp()-interval '1 day',${q(ids.arm)},
        ${q(`staging/game_session=${game.id}/`)},clock_timestamp()-interval '1 minute'
      from public.game_sessions where id=${q(game.id)};
    commit;`);
  const finalizeCursor = 208;
  const preflight = jsonService(`public.get_game_data_purge_preflight_v1(${q(ids.request)})`);
  assert.equal(preflight.registrySha256, '046cd887c46dfeed8717a91abfd9d206dda74e0a77cb2cf886123ef9bb1c0aeb');
  assert.equal(preflight.fkGraphSha256, '9c4643bb713a4a09191ad266eaef8004baebd8fc1e8fa3c5be0eb4f207557f9c');
  assert.equal(preflight.deleteOrderSha256, '26b15c9652af53373379caafbb8d0ebbaa46dfeb0a4f41312c9b0d57b2668748');
  assert.deepEqual([preflight.registryTableCount,preflight.fkGraphEdgeCount,preflight.deleteOrderTableCount], [208,462,207]);
  expectSqlError(`begin; update private.game_data_purge_requests set db_delete_cursor=${finalizeCursor} where id=${q(ids.request)};
    set local role service_role; select public.finalize_game_data_purge_v1(${q(ids.request)}); commit;`, /GAME_PURGE_DATABASE_ROWS_REMAIN/);
  for (const call of [`public.execute_game_data_purge_db_batch_v2(${q(ids.request)},20)`, `public.finalize_game_data_purge_v1(${q(ids.request)})`]) {
    expectSqlError(`begin; set local role service_role;
      do $claim$ declare claimed record; begin
        select * into strict claimed from public.claim_confirmed_game_data_purge_v1();
        if claimed.request_id <> ${q(ids.request)}::uuid or claimed.stage <> 'db' then
          raise exception 'REF025_EXPECTED_DATABASE_CLAIM';
        end if;
      end $claim$; reset role;
      alter table public.loan_applications add constraint ref025_unexpected_edge
      foreign key(game_session_id,player_id) references public.players(game_session_id,id);
      update private.game_data_purge_requests set db_delete_cursor=${finalizeCursor} where id=${q(ids.request)};
      set local role service_role; select ${call}; commit;`, /GAME_PURGE_FK_GRAPH_DRIFT/);
  }
  let cursor = 0;
  while (cursor < finalizeCursor) {
    const claims = runJson(`begin; set local role service_role;
      select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb)::text from public.claim_confirmed_game_data_purge_v1() c; commit;`);
    assert.equal(claims.length, 1); assert.equal(claims[0].request_id, ids.request); assert.equal(claims[0].stage, 'db');
    const next = jsonService(`public.execute_game_data_purge_db_batch_v2(${q(ids.request)},20)`);
    assert.ok(next.cursor > cursor && next.cursor - cursor <= 20);
    cursor = next.cursor;
  }
  assert.equal(cursor, finalizeCursor);
  const result = jsonService(`public.finalize_game_data_purge_v1(${q(ids.request)})`);
  assert.equal(result.status, 'completed'); assert.equal(result.leverDisarmed, true);
  assert.equal(runSql(`select count(*) from public.game_sessions where id=${q(game.id)};`).output, '0');
  const deleted = runJson(`select db_deleted_rows::text from private.game_data_purge_requests where id=${q(ids.request)};`);
  for (const table of tables) assert.equal(deleted[`public.${table}`], counts[table], table);
  assert.deepEqual(snapshot(other.id), before, 'canonical IPO purge must preserve the comparison game');
  console.log('Phase 14C populated IPO purge: 208 registry / 462 FK / 207 ordered / 208 final cursor; immutable evidence removed with other-game isolation.');
}
