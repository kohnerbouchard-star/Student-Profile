import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  openPsqlSession, pollForDatabaseWait, runJson, runSql, sqlLiteral as lit,
} from "./business-phase10-atomic-settlement-database-support.mjs";

runSql(`do $guard$ begin
  if exists(select 1 from public.game_sessions) then raise exception 'REFUND_DISPOSABLE_FIXTURE_REQUIRES_EMPTY_GAMES'; end if;
  perform cron.alter_job(jobid,active=>false) from cron.job where active;
end $guard$;`);

function legacySettlementSql() {
  const source = readFileSync(new URL("../backend/supabase/migrations/20260827101000_multicurrency_marketplace_funding_settlement_v1.sql", import.meta.url), "utf8");
  const compatibility = readFileSync(new URL("../backend/supabase/migrations/20260827103500_multicurrency_marketplace_financial_posting_compatibility_v1.sql", import.meta.url), "utf8");
  const start = source.indexOf("create or replace function public.settle_marketplace_funding_v1(");
  const end = source.indexOf("$function$;", start) + "$function$;".length;
  const patchStart = compatibility.indexOf("do $migration$");
  const patchEnd = compatibility.indexOf("$migration$;", patchStart) + "$migration$;".length;
  assert.ok(start >= 0 && end > start && patchStart >= 0 && patchEnd > patchStart);
  return `${source.slice(start, end)}\n${compatibility.slice(patchStart, patchEnd)}`;
}

function seedOrder({ legacy = false } = {}) {
  return runJson(`begin;
    create temporary table refund_fixture_scope (saved_settlement text) on commit drop;
    create function pg_temp.make_funded_dispute() returns jsonb language plpgsql as $fixture$
    declare
      g constant uuid := gen_random_uuid(); staff constant uuid := gen_random_uuid(); wrong_staff constant uuid := gen_random_uuid();
      buyer constant uuid := gen_random_uuid(); seller constant uuid := gen_random_uuid();
      item constant uuid := gen_random_uuid(); store_item constant uuid := gen_random_uuid();
      at_time constant timestamptz := clock_timestamp(); country public.country_profiles%rowtype;
      party uuid; account_key text; funding_amount numeric; listing record; active_listing record; funding jsonb; orders jsonb; dispute record;
      starting_checking jsonb;
    begin
      select * into strict country from public.country_profiles where status='active' and country_code='NORTHREACH';
      insert into public.staff_users(id,supabase_auth_user_id,email,display_name,status,role)
      select actor,gen_random_uuid(),'task8-'||actor::text||'@example.invalid','Synthetic Marketplace Staff','active','game_admin'
      from unnest(array[staff,wrong_staff]) actor;
      insert into public.game_sessions(id,owner_staff_user_id,name,status,lifecycle_state,provisioning_status)
      values(g,staff,'Synthetic Funded Refund','active','active','pending');
      insert into public.game_settings(game_session_id,stock_market_window) values(g,'{"timezone":"UTC"}');
      insert into public.players(id,game_session_id,display_name,status,country_id)
      select actor,g,'Synthetic Marketplace Player','active',country.id from unnest(array[buyer,seller]) actor;
      insert into public.player_country_assignments(game_session_id,player_id,country_profile_id)
      select g,actor,country.id from unnest(array[buyer,seller]) actor;
      insert into public.marketplace_policies(game_session_id,moderation_required,fee_rate,tax_rate,disputes_enabled)
      values(g,false,0.05,0.025,true);
      insert into public.game_items(id,game_session_id,canonical_key,source_kind,name,item_class)
      values(item,g,'task8_fixture_material','admin_created','Synthetic Refund Material','material');
      insert into public.store_items(id,game_session_id,item_key,name,category,price,currency_code,stock_quantity,game_item_id)
      values(store_item,g,'task8_fixture_material','Synthetic Refund Material','goods',10,country.currency_code,0,item);
      foreach party in array array[buyer,seller] loop
        perform economy_private.post_inventory_transaction_v2(g,'grant','validation','task8_seed',null,'task8-stock:'||party::text,'{}',
          jsonb_build_array(jsonb_build_object('inventoryAccountId',economy_private.ensure_player_inventory_account_v2(g,party),
            'gameItemId',item,'playerId',party,'storeItemId',store_item,
            'quantityDelta',case when party=buyer then 1 else 2 end,'unitCost',case when party=buyer then 4 else 10 end,
            'currencyCode',country.currency_code,'eventType','ADJUSTED')));
        perform public.record_player_ledger_entry(g,party,'checking',100,country.currency_code,'credit','setup',
          'initial_balance_seed',party,'system',null,jsonb_build_object('bankTransactionIdempotencyKey',gen_random_uuid()));
      end loop;
      perform public.record_player_ledger_entry(g,seller,'cash',1,country.currency_code,'credit','setup','initial_balance_seed',
        seller,'system',null,jsonb_build_object('bankTransactionIdempotencyKey',gen_random_uuid()));
      insert into public.country_economic_snapshots(game_session_id,country_profile_id,snapshot_sequence,effective_at,
        snapshot_label,difficulty_policy_profile_id,difficulty_preset,metadata,created_at)
      select g,c.id,0,at_time-interval '2 minutes','Synthetic Task 8 FX input',d.id,d.preset_key,'{}',at_time-interval '3 minutes'
      from public.country_profiles c join public.difficulty_policy_profiles d on d.preset_key='standard' where c.status='active';
      if public.initialize_fx_authority_for_game_v1(g,at_time-interval '1 minute',true)->>'cutoverStatus' is distinct from 'ready'
      then raise exception 'TASK8_FX_FIXTURE_UNAVAILABLE'; end if;
      select account.public_key into strict account_key from public.bank_accounts account join public.economic_parties ep
        on (account.game_session_id,account.party_id)=(ep.game_session_id,ep.id)
        where account.game_session_id=g and ep.player_id=buyer and account.account_kind='checking' and account.currency_code=country.currency_code;
      select 20 + round(20 * 0.05,decimal_places) + round(20 * 0.025,decimal_places)
        into strict funding_amount from public.currencies where code=country.currency_code;
      set local role service_role;
      select * into strict listing from public.create_marketplace_listing_public_v2(g,seller,'task8_fixture_material',2,10,
        country.currency_code,'Used',24,'task8-listing');
      select * into strict active_listing from public.activate_marketplace_listing_public_v1(g,seller,listing.listing_key,listing.version,'task8-activate');
      -- The legacy cash credit above also lands in Checking. Capture both
      -- exact balances before funding rather than assuming both are 100.
      select jsonb_object_agg(balance.player_id::text, balance.balance) into starting_checking
        from public.account_balances balance
        where balance.game_session_id=g and balance.player_id in (buyer,seller)
          and balance.account_type='checking' and balance.currency_code=country.currency_code;
      funding := public.create_marketplace_funding_quote_v1(g,buyer,listing.listing_key,2,active_listing.version,
        jsonb_build_array(jsonb_build_object('sourceAccountKey',account_key,'targetAmount',funding_amount::text)),'task8-funding',clock_timestamp());
      orders := public.settle_marketplace_funding_v1(g,buyer,funding->>'reservationKey','task8-settle',null);
      select * into strict dispute from public.open_marketplace_dispute_public_v2(g,buyer,orders->>'orderKey','Synthetic refund verification','task8-dispute');
      reset role;
      return jsonb_build_object('game',g,'owner',staff,'outsider',wrong_staff,'buyer',buyer,'seller',seller,'item',item,'storeItem',store_item,
        'orderKey',orders->>'orderKey','disputeKey',dispute.dispute_key,'version',dispute.version,'currency',country.currency_code,
        'startingChecking',starting_checking);
    end $fixture$;
    ${legacy ? `insert into refund_fixture_scope select pg_get_functiondef(
      'public.settle_marketplace_funding_v1(uuid,uuid,text,text,timestamptz)'::regprocedure);
    ${legacySettlementSql()}` : ""}
    select pg_temp.make_funded_dispute()::text;
    ${legacy ? `do $restore$ begin execute (select saved_settlement from refund_fixture_scope); end $restore$;` : ""}
    commit;`);
}

function snapshot(fixture) {
  const relations = [
    "account_balances", "bank_transactions", "ledger_entries", "inventory_holdings", "inventory_transactions",
    "inventory_transaction_lines", "inventory_events", "inventory_reservations", "marketplace_disputes", "marketplace_orders",
    "marketplace_action_receipts", "marketplace_financial_postings", "marketplace_funding_refunds", "marketplace_audit_events",
    "purchase_funding_receipts", "store_items",
  ];
  return runJson(`select jsonb_build_object(${relations.map((relation) => `${lit(relation)}, (select coalesce(jsonb_agg(to_jsonb(row) order by id),'[]')
    from public.${relation} row where game_session_id=${lit(fixture.game)})`).join(",")})::text;`);
}

function refund(fixture, { staff = fixture.owner, reason = "Return the disputed stock", key = "task8-refund" } = {}) {
  return `public.refund_marketplace_funding_v1(${lit(fixture.game)},${lit(staff)},${lit(fixture.disputeKey)},${lit(reason)},${fixture.version},${lit(key)})`;
}

function expectFailure(fixture, statement, message, setup = "") {
  const before = snapshot(fixture);
  const result = runSql(`begin; ${setup} set local role service_role; select ${statement}; rollback;`, { allowError: true });
  assert.notEqual(result.status, 0);
  assert.match(result.error, message);
  assert.deepEqual(snapshot(fixture), before, "rejected or aborted command changed durable state");
}

const fixture = seedOrder();
const invoke = refund(fixture);
const review = `select to_jsonb(route)::text from public.review_marketplace_admin_v2(
  ${lit(fixture.game)},${lit(fixture.owner)},${lit(fixture.disputeKey)},
  'refund_buyer','Return the disputed stock',${fixture.version},'task8-refund') route;`;
expectFailure(fixture, refund(fixture, { staff: fixture.outsider }), /MARKETPLACE_STAFF_NOT_FOUND/u);
expectFailure(fixture, invoke, /MARKETPLACE_STAFF_NOT_FOUND/u, `delete from public.staff_permission_grants
  where staff_user_id=${lit(fixture.owner)} and permission='marketplace.moderate';`);
expectFailure(fixture, invoke, /MARKETPLACE_REFUND_ITEM_UNAVAILABLE/u, `select economy_private.post_inventory_transaction_v2(
  ${lit(fixture.game)},'consumption','validation','task8-consume',null,'task8-consumed','{}',
  jsonb_build_array(jsonb_build_object('inventoryAccountId',economy_private.ensure_player_inventory_account_v2(${lit(fixture.game)},${lit(fixture.buyer)}),
    'gameItemId',${lit(fixture.item)},'playerId',${lit(fixture.buyer)},'storeItemId',${lit(fixture.storeItem)},'quantityDelta',-2,'eventType','ADJUSTED')));`);
expectFailure(fixture, invoke, /STORE_SELLER_OFFER_STORE_ITEM_IDENTITY_IMMUTABLE/u, `with substitute as (
  insert into public.game_items(game_session_id,canonical_key,source_kind,name,item_class)
  values(${lit(fixture.game)},'task8_fixture_substitute','admin_created','Synthetic substitute','material') returning id
) update public.store_items set game_item_id=(select id from substitute) where id=${lit(fixture.storeItem)};`);
// Check mismatched historical custody with an in-memory order value. Do not
// disable the live Store identity guard to manufacture invalid persisted state.
{
  const original = snapshot(fixture);
  const mismatched = runSql(`select economy_private.prepare_marketplace_funded_refund_inventory_v1(
    jsonb_populate_record(o, '{"store_item_id":null}'::jsonb), '{}'::jsonb)
    from public.marketplace_orders o
    where o.game_session_id=${lit(fixture.game)} and o.public_id=${lit(fixture.orderKey)};`, { allowError: true });
  assert.notEqual(mismatched.status, 0);
  assert.match(mismatched.error, /MARKETPLACE_INVENTORY_PROVENANCE_CONFLICT/u);
  assert.deepEqual(snapshot(fixture), original);
}
expectFailure(fixture, invoke, /TASK8_FORCED_RECEIPT_FAILURE/u, `create function private.task8_test_receipt_failure() returns trigger language plpgsql as $$
  begin raise exception 'TASK8_FORCED_RECEIPT_FAILURE'; end; $$;
  create trigger task8_test_receipt_failure before insert on public.marketplace_funding_refunds
    for each row execute function private.task8_test_receipt_failure();`);

const before = snapshot(fixture);
const first = openPsqlSession("task8_refund_first");
const second = openPsqlSession("task8_refund_second");
let replayed;
try {
  await Promise.all([first.waitFor("SESSION_READY:"), second.waitFor("SESSION_READY:")]);
  assert.notEqual(first.takeOutput(), second.takeOutput(), "use separate physical database sessions");
  first.write(`begin; set local role service_role; ${review} select 'REFUND_PREPARED';`);
  await first.waitFor("REFUND_PREPARED");
  const applied = JSON.parse(first.takeOutput().split("\n").find((line) => line.startsWith("{")));
  assert.equal(applied.outcome, "applied");
  assert.equal(applied.status, "resolved_buyer");
  second.write(`begin; set local role service_role; select ${invoke}::text; commit; select 'REFUND_REPLAY_COMMITTED';`);
  await pollForDatabaseWait("task8_refund_second");
  assert.deepEqual(snapshot(fixture), before);
  first.write("commit; select 'REFUND_COMMITTED';");
  await Promise.all([first.waitFor("REFUND_COMMITTED"), second.waitFor("REFUND_REPLAY_COMMITTED")]);
  assert.equal(first.errors, "");
  assert.equal(second.errors, "");
  replayed = JSON.parse(second.takeOutput().split("\n").find((line) => line.startsWith("{")));
  assert.equal(replayed.replayed, true);
} finally {
  first.close();
  second.close();
}

const after = snapshot(fixture);
assert.equal(after.marketplace_funding_refunds.length, 1);
assert.deepEqual(runJson(`begin; set local role service_role; ${review} commit;`).outcome, "replayed");
assert.equal(replayed.refundKey, after.marketplace_funding_refunds[0].public_key);
expectFailure(fixture, refund(fixture, { staff: fixture.outsider }), /MARKETPLACE_STAFF_NOT_FOUND/u);
expectFailure(fixture, refund(fixture, { reason: "Changed refund reason" }), /MARKETPLACE_FUNDED_REFUND_IDEMPOTENCY_CONFLICT/u);
assert.deepEqual(snapshot(fixture), after, "replay changed committed evidence");
const isRefundPartyHolding = (row) => row.game_item_id === fixture.item
  && [fixture.buyer, fixture.seller].includes(row.player_id);
const storeAccount = before.store_items.find((row) => row.id === fixture.storeItem)?.inventory_account_id;
assert.ok(storeAccount, "the fixture Store item has a stock account");
const storeHoldings = before.inventory_holdings.filter((row) => row.inventory_account_id === storeAccount
  && row.store_item_id === fixture.storeItem && row.game_item_id === fixture.item);
assert.deepEqual(storeHoldings.map((row) => [row.player_id, row.quantity_owned, row.quantity_reserved, row.average_unit_cost, row.cost_currency_code]),
  [[null, 0, 0, 10, fixture.currency]], "the Store insert already seeded its own stock projection");
assert.deepEqual(after.inventory_holdings.filter((row) => !isRefundPartyHolding(row)),
  before.inventory_holdings.filter((row) => !isRefundPartyHolding(row)), "refund changed Store or unrelated holdings");
assert.deepEqual(after.store_items, before.store_items, "refund changed Store stock or configuration");
assert.deepEqual(after.inventory_holdings.filter(isRefundPartyHolding)
  .map((row) => [row.player_id, row.quantity_owned, row.quantity_reserved, row.average_unit_cost, row.cost_currency_code]).sort(), [
  [fixture.buyer, 1, 0, 4, fixture.currency], [fixture.seller, 2, 0, 10, fixture.currency],
].sort());
assert.ok(before.inventory_holdings.some((row) => row.player_id === fixture.seller && row.quantity_owned === 0 && row.average_unit_cost === 10));
assert.equal(after.inventory_transactions.length - before.inventory_transactions.length, 1);
const transaction = after.inventory_transactions.find((row) => row.source_action === "marketplace_funded_refund");
assert.equal(transaction?.status, "committed");
assert.equal(transaction.transaction_type, "transfer");
assert.deepEqual(after.inventory_transaction_lines.filter((row) => row.transaction_id === transaction.id)
  .map((row) => [row.game_item_id, row.quantity_delta, row.reservation_delta]).sort(), [[fixture.item, -2, 0], [fixture.item, 2, 0]]);
assert.deepEqual(after.inventory_events.filter((row) => row.inventory_transaction_id === transaction.id)
  .map((row) => [row.source_action, row.event_type, row.player_id, row.store_item_id, row.quantity_delta]).sort(), [
  ["marketplace_funded_refund", "MARKETPLACE_REFUNDED", fixture.buyer, fixture.storeItem, -2],
  ["marketplace_funded_refund", "MARKETPLACE_RETURNED", fixture.seller, fixture.storeItem, 2],
]);
assert.equal(after.bank_transactions.length - before.bank_transactions.length, 2);
assert.equal(after.ledger_entries.length - before.ledger_entries.length, 6);
const businessRefund = after.marketplace_funding_refunds[0];
const originalFunding = before.purchase_funding_receipts.find((receipt) => receipt.id === businessRefund.funding_receipt_id);
const originalDistribution = before.marketplace_orders[0].distribution_bank_transaction_id;
const lines = (entries, transactionId, sign) => entries.filter((entry) => entry.bank_transaction_id === transactionId)
  .map((entry) => [entry.bank_account_id, entry.currency_code, sign * Number(entry.amount)]).sort();
assert.deepEqual(lines(after.ledger_entries, businessRefund.funding_reversal_transaction_id, 1),
  lines(before.ledger_entries, originalFunding.bank_transaction_id, -1));
assert.deepEqual(lines(after.ledger_entries, businessRefund.distribution_reversal_transaction_id, 1),
  lines(before.ledger_entries, originalDistribution, -1));
const checking = after.account_balances.filter((row) => row.account_type === "checking"
  && [fixture.buyer, fixture.seller].includes(row.player_id) && row.currency_code === fixture.currency);
assert.equal(checking.length, 2);
assert.deepEqual(fixture.startingChecking, { [fixture.buyer]: 100, [fixture.seller]: 101 });
assert.deepEqual(Object.fromEntries(checking.map((row) => [row.player_id, Number(row.balance)])),
  fixture.startingChecking, "refund must restore the actual pre-trade Checking balances");
assert.equal(after.marketplace_orders[0].status, "refunded");
assert.equal(after.marketplace_disputes[0].status, "resolved_buyer");
const postingAmounts = after.marketplace_financial_postings.filter((row) => row.posting_group === "funded_refund").map((row) => Number(row.amount));
assert.equal(postingAmounts.length, 4);
assert.ok(Math.abs(postingAmounts.reduce((total, value) => total + value, 0)) < 1e-9);
assert.equal(after.marketplace_action_receipts.length - before.marketplace_action_receipts.length, 1);
assert.equal(after.marketplace_audit_events.find((row) => row.action === "funded_dispute_refund_buyer")?.metadata.inventoryTransactionKey,
  transaction.public_key);
console.log("ok - funded refund preserves both cost bases, reverses money, transfers Inventory once, and survives rejection, forced rollback and concurrent replay");

const legacy = seedOrder({ legacy: true });
const legacyOrder = snapshot(legacy);
const legacyEvents = legacyOrder.inventory_events.filter((event) => ["marketplace_funded_sale", "marketplace_funded_purchase"].includes(event.source_action));
assert.equal(legacyEvents.length, 2);
assert.ok(legacyEvents.every((event) => event.inventory_transaction_id === null));
runSql(`select economy_private.post_inventory_transaction_v2(${lit(legacy.game)},'consumption','validation','task8-legacy-consume',null,
  'task8-legacy-consumer','{}',jsonb_build_array(jsonb_build_object(
    'inventoryAccountId',economy_private.ensure_player_inventory_account_v2(${lit(legacy.game)},${lit(legacy.buyer)}),
    'gameItemId',${lit(legacy.item)},'playerId',${lit(legacy.buyer)},'storeItemId',${lit(legacy.storeItem)},
    'quantityDelta',-1,'eventType','ADJUSTED')));`);
assert.equal(runJson(`begin; set local role service_role; select ${refund(legacy)}::text; commit;`).replayed, false);
const legacyRefund = snapshot(legacy);
const legacyBuyer = legacyRefund.inventory_holdings.find((holding) => holding.player_id === legacy.buyer);
assert.deepEqual([legacyBuyer.quantity_owned, legacyBuyer.average_unit_cost, legacyBuyer.cost_currency_code], [0, 4, legacy.currency]);
assert.equal(legacyRefund.inventory_transactions.filter((row) => row.source_action === "marketplace_funded_refund").length, 1);
assert.equal(legacyRefund.marketplace_funding_refunds.length, 1);
console.log("ok - the original pre-canonical funded settlement's compatibility events qualify one canonical refund, retaining a depleted buyer's cost basis");
