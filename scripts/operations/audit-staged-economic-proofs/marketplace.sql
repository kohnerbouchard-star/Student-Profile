-- AUDIT-20261208-06B, Marketplace PR #1113.
-- The protected controller binds clean staging before setting the transaction-local
-- econovaria.staging_project. This proof rolls back its own synthetic state.
create temporary table task06b_marketplace_scope (placeholder boolean) on commit drop;

create function pg_temp.task06b_marketplace_snapshot(p_game uuid)
returns jsonb
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $snapshot$
declare
  relation_name text;
  evidence jsonb := '{}'::jsonb;
  rows jsonb;
begin
  foreach relation_name in array array[
    'account_balances','bank_transactions','ledger_entries','purchase_funding_receipts',
    'marketplace_purchase_reservations','marketplace_listings','marketplace_orders',
    'marketplace_financial_postings','marketplace_audit_events','inventory_holdings',
    'inventory_reservations','inventory_transactions','inventory_transaction_lines','inventory_events'
  ] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),''[]''::jsonb)
      from public.%I t where game_session_id=$1', relation_name)
      into rows using p_game;
    evidence := evidence || jsonb_build_object(relation_name, rows);
  end loop;
  return evidence;
end;
$snapshot$;

create function pg_temp.task06b_marketplace_proof()
returns jsonb
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $proof$
declare
  fixture_game constant uuid := gen_random_uuid();
  fixture_staff constant uuid := gen_random_uuid();
  fixture_seller constant uuid := gen_random_uuid();
  fixture_buyer constant uuid := gen_random_uuid();
  fixture_item constant uuid := gen_random_uuid();
  fixture_store constant uuid := gen_random_uuid();
  item_key constant text := 'task06b_stage_material';
  quote_function constant text := 'public.create_marketplace_funding_quote_v1(uuid,uuid,text,integer,bigint,jsonb,text,timestamptz)';
  settle_function constant text := 'public.settle_marketplace_funding_v1(uuid,uuid,text,text,timestamptz)';
  fixture_at constant timestamptz := clock_timestamp();
  country public.country_profiles%rowtype;
  fixture_funding_player uuid;
  buyer_checking_key text;
  listing jsonb;
  active_listing jsonb;
  funding_quote jsonb;
  order_receipt jsonb;
  repeat_receipt jsonb;
  order_row public.marketplace_orders%rowtype;
  posting_row public.inventory_transactions%rowtype;
  seller_holding public.inventory_holdings%rowtype;
  buyer_holding public.inventory_holdings%rowtype;
  quoted jsonb;
  settled jsonb;
  expected jsonb;
  before_buyer numeric;
  before_seller numeric;
  result jsonb;
begin
  if current_setting('econovaria.staging_project', true) is distinct from 'hyagywlfurjjscsfxhkr'
    or current_user <> 'postgres' or not pg_has_role(current_user, 'service_role', 'SET')
  then raise exception 'TASK06B_CLEAN_STAGING_REQUIRED'; end if;
  if not exists (select from supabase_migrations.schema_migrations
    where version='20261208010231' and name='converge_marketplace_funded_inventory_posting_v1'
      and cardinality(statements)=1
      and encode(sha256(convert_to(statements[1],'UTF8')),'hex')='a65198eb30277aa5f3bfc3304a95568b97853970995b6e01753309664a080fce')
  then raise exception 'TASK06B_EXACT_MARKETPLACE_MIGRATION_REQUIRED'; end if;
  if exists (select from unnest(array[quote_function,settle_function]) f
      where has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE')
        or not has_function_privilege('service_role',f,'EXECUTE'))
  then raise exception 'TASK06B_MARKETPLACE_AUTHORITY_INVALID'; end if;
  lock table public.game_sessions in share row exclusive mode;
  if exists (select from public.game_sessions)
    or exists (select from public.player_sessions where revoked_at is null and expires_at > clock_timestamp())
    or exists (select from cron.job where active)
    or (select count(*) from public.country_profiles where status='active') <> 10
  then raise exception 'TASK06B_SYNTHETIC_FIXTURE_FENCE_FAILED'; end if;

  begin
    select * into strict country from public.country_profiles where status='active' and country_code='NORTHREACH';
    insert into public.staff_users(id,supabase_auth_user_id,email,display_name,status,role)
    values (fixture_staff,gen_random_uuid(),'task06b-'||fixture_staff::text||'@example.invalid','Synthetic Task 06B','active','game_admin');
    insert into public.game_sessions(id,owner_staff_user_id,name,status,lifecycle_state,provisioning_status)
    values (fixture_game,fixture_staff,'Synthetic Task 06B Marketplace','active','active','pending');
    insert into public.game_settings(game_session_id,stock_market_window)
    values (fixture_game,'{"timezone":"UTC"}') on conflict do nothing;
    insert into public.players(id,game_session_id,display_name,status,country_id)
    select p,fixture_game,'Synthetic Marketplace Player','active',country.id from unnest(array[fixture_seller,fixture_buyer]) p;
    insert into public.player_country_assignments(game_session_id,player_id,country_profile_id)
    select fixture_game,p,country.id from unnest(array[fixture_seller,fixture_buyer]) p;
    insert into public.marketplace_policies(game_session_id,moderation_required,fee_rate,tax_rate)
    values (fixture_game,false,0,0);
    insert into public.game_items(id,game_session_id,canonical_key,source_kind,name,item_class)
    values (fixture_item,fixture_game,item_key,'admin_created','Synthetic Marketplace Material','material');
    insert into public.store_items(id,game_session_id,item_key,name,category,price,currency_code,stock_quantity,game_item_id)
    values (fixture_store,fixture_game,item_key,'Synthetic Marketplace Material','goods',10,country.currency_code,0,fixture_item);
    perform economy_private.post_inventory_transaction_v2(fixture_game,'grant','validation','task06b_seed',null,'task06b-stock','{}',
      jsonb_build_array(jsonb_build_object('inventoryAccountId',economy_private.ensure_player_inventory_account_v2(fixture_game,fixture_seller),
        'gameItemId',fixture_item,'playerId',fixture_seller,'storeItemId',fixture_store,'quantityDelta',2,
        'reservationDelta',0,'unitCost',10,'currencyCode',country.currency_code,'eventType','ADJUSTED','legacyEventQuantityDelta',2)));
    foreach fixture_funding_player in array array[fixture_seller,fixture_buyer] loop
      perform public.record_player_ledger_entry(fixture_game,fixture_funding_player,'checking',100,country.currency_code,
        'credit','setup','initial_balance_seed',fixture_funding_player,'system',null,
        jsonb_build_object('bankTransactionIdempotencyKey',gen_random_uuid()));
    end loop;
    perform public.record_player_ledger_entry(fixture_game,fixture_seller,'cash',1,country.currency_code,
      'credit','setup','initial_balance_seed',fixture_seller,'system',null,
      jsonb_build_object('bankTransactionIdempotencyKey',gen_random_uuid()));
    insert into public.country_economic_snapshots(game_session_id,country_profile_id,snapshot_sequence,effective_at,
      snapshot_label,difficulty_policy_profile_id,difficulty_preset,metadata,created_at)
    select fixture_game,c.id,0,fixture_at-interval '2 minutes','Synthetic Task 06B FX input',d.id,d.preset_key,
      '{"source":"task06b-staging"}',fixture_at-interval '3 minutes'
    from public.country_profiles c join public.difficulty_policy_profiles d on d.preset_key='standard' where c.status='active';
    if public.initialize_fx_authority_for_game_v1(fixture_game,fixture_at-interval '1 minute',true)->>'cutoverStatus' is distinct from 'ready'
    then raise exception 'TASK06B_FIXTURE_FX_NOT_READY'; end if;
    select a.public_key into strict buyer_checking_key from public.bank_accounts a join public.economic_parties p
      on p.id=a.party_id and p.game_session_id=a.game_session_id
    where a.game_session_id=fixture_game and p.player_id=fixture_buyer and a.account_kind='checking'
      and a.currency_code=country.currency_code;

    set local role service_role;
    select to_jsonb(r) into strict listing from public.create_marketplace_listing_public_v2(
      fixture_game,fixture_seller,item_key,2,10,country.currency_code,'Used',24,'task06b-listing') r;
    select to_jsonb(r) into strict active_listing from public.activate_marketplace_listing_public_v1(
      fixture_game,fixture_seller,listing->>'listing_key',(listing->>'version')::bigint,'task06b-activate') r;
    if active_listing->>'status' is distinct from 'active' then raise exception 'TASK06B_LISTING_NOT_ACTIVE'; end if;
    select to_jsonb(r) into strict funding_quote from public.create_marketplace_funding_quote_v1(
      fixture_game,fixture_buyer,listing->>'listing_key',1,(active_listing->>'version')::bigint,
      jsonb_build_array(jsonb_build_object('sourceAccountKey',buyer_checking_key,'targetAmount','10')),
      'task06b-quote',clock_timestamp()) r;
    if funding_quote->>'reservationKey' is null then raise exception 'TASK06B_FUNDED_RESERVATION_MISSING'; end if;
    reset role;

    quoted := pg_temp.task06b_marketplace_snapshot(fixture_game);
    select a.balance into strict before_buyer from public.account_balances a
      where a.game_session_id=fixture_game and a.player_id=fixture_buyer and a.account_type='checking' and a.currency_code=country.currency_code;
    select a.balance into strict before_seller from public.account_balances a
      where a.game_session_id=fixture_game and a.player_id=fixture_seller and a.account_type='checking' and a.currency_code=country.currency_code;
    set local role service_role;
    begin
      perform public.settle_marketplace_funding_v1(fixture_game,fixture_seller,funding_quote->>'reservationKey','task06b-unowned',null);
      raise exception 'TASK06B_WRONG_OWNER_ACCEPTED';
    exception when raise_exception then
      if sqlerrm <> 'MARKETPLACE_RESERVATION_NOT_FOUND' then raise; end if;
    end;
    reset role;
    if pg_temp.task06b_marketplace_snapshot(fixture_game) is distinct from quoted
    then raise exception 'TASK06B_REJECTED_COMMAND_LEFT_EVIDENCE'; end if;

    set local role service_role;
    select to_jsonb(r) into strict order_receipt from public.settle_marketplace_funding_v1(
      fixture_game,fixture_buyer,funding_quote->>'reservationKey','task06b-settlement',null) r;
    reset role;
    settled := pg_temp.task06b_marketplace_snapshot(fixture_game);
    if order_receipt->>'replayed' is distinct from 'false' then raise exception 'TASK06B_FIRST_SETTLEMENT_REPLAYED'; end if;
    if exists (
      select from (values
        ('marketplace_orders',1),('purchase_funding_receipts',1),('bank_transactions',2),('ledger_entries',4),
        ('inventory_events',2),('inventory_transactions',1),('inventory_transaction_lines',2),
        ('marketplace_financial_postings',2),('marketplace_audit_events',1)
      ) as evidence(relation_name,delta)
      where jsonb_array_length(settled->evidence.relation_name)-jsonb_array_length(quoted->evidence.relation_name) <> evidence.delta
    ) then raise exception 'TASK06B_FUNDED_SETTLEMENT_RECEIPT_COUNTS_INVALID'; end if;
    select * into strict order_row from public.marketplace_orders where game_session_id=fixture_game;
    select * into strict posting_row from public.inventory_transactions where game_session_id=fixture_game and source_id=order_row.id;
    select h.* into strict seller_holding from public.inventory_holdings h where h.game_session_id=fixture_game
      and h.game_item_id=fixture_item and h.player_id=fixture_seller;
    select h.* into strict buyer_holding from public.inventory_holdings h where h.game_session_id=fixture_game
      and h.game_item_id=fixture_item and h.player_id=fixture_buyer;

    if order_row.status <> 'completed' or order_row.funding_receipt_id is null
      or (posting_row.transaction_type,posting_row.source_domain,posting_row.source_action,posting_row.status)
        is distinct from ('transfer','marketplace','marketplace_funded_settlement','committed')
      or (seller_holding.quantity_owned,seller_holding.quantity_reserved,seller_holding.average_unit_cost,seller_holding.cost_currency_code)
        is distinct from (1,1,10::numeric,country.currency_code)
      or (buyer_holding.quantity_owned,buyer_holding.quantity_reserved,buyer_holding.average_unit_cost,buyer_holding.cost_currency_code)
        is distinct from (1,0,0::numeric,null::text)
      or seller_holding.store_item_id is distinct from fixture_store or buyer_holding.store_item_id is distinct from fixture_store
      or (select count(*) from public.inventory_reservations where game_session_id=fixture_game and status='active' and quantity=1) <> 1
      or (select count(*) from public.marketplace_purchase_reservations where game_session_id=fixture_game and status='settled') <> 1
    then raise exception 'TASK06B_PARTIAL_TRANSFER_OR_RESERVATION_INVALID'; end if;

    expected := jsonb_build_array(
      jsonb_build_array(seller_holding.inventory_account_id,fixture_item,-1,-1),
      jsonb_build_array(buyer_holding.inventory_account_id,fixture_item,1,0));
    if (select jsonb_agg(jsonb_build_array(l.inventory_account_id,l.game_item_id,l.quantity_delta,l.reservation_delta)
          order by l.quantity_delta) from public.inventory_transaction_lines l
        where l.game_session_id=fixture_game and l.transaction_id=posting_row.id) is distinct from expected
    then raise exception 'TASK06B_CANONICAL_TRANSFER_LINES_INVALID'; end if;
    expected := jsonb_build_array(
      jsonb_build_array('marketplace_funded_sale','MARKETPLACE_SOLD',fixture_seller,fixture_store,fixture_item,-1),
      jsonb_build_array('marketplace_funded_purchase','MARKETPLACE_PURCHASED',fixture_buyer,fixture_store,fixture_item,1));
    if (select jsonb_agg(jsonb_build_array(e.source_action,e.event_type,e.player_id,e.store_item_id,e.game_item_id,e.quantity_delta)
          order by e.quantity_delta) from public.inventory_events e
        where e.game_session_id=fixture_game and e.inventory_transaction_id=posting_row.id) is distinct from expected
      or exists (select from public.inventory_events e where e.game_session_id=fixture_game and e.inventory_transaction_id=posting_row.id
        and e.metadata is distinct from jsonb_build_object('listingKey',listing->>'listing_key',
          'orderKey',order_row.public_id,'reservationKey',funding_quote->>'reservationKey'))
    then raise exception 'TASK06B_COMPATIBILITY_EVENTS_INVALID'; end if;
    if (select a.balance from public.account_balances a where a.game_session_id=fixture_game and a.player_id=fixture_buyer
        and a.account_type='checking' and a.currency_code=country.currency_code) is distinct from before_buyer-10
      or (select a.balance from public.account_balances a where a.game_session_id=fixture_game and a.player_id=fixture_seller
        and a.account_type='checking' and a.currency_code=country.currency_code) is distinct from before_seller+10
      or (select jsonb_agg(jsonb_build_array(f.posting_type,f.amount,f.currency_code) order by f.posting_type)
        from public.marketplace_financial_postings f where f.game_session_id=fixture_game) is distinct from jsonb_build_array(
          jsonb_build_array('buyer_commercial_debit',-10,country.currency_code),
          jsonb_build_array('seller_credit',10,country.currency_code))
    then raise exception 'TASK06B_CASH_OR_FINANCIAL_EVIDENCE_INVALID'; end if;

    set local role service_role;
    select to_jsonb(r) into strict repeat_receipt from public.settle_marketplace_funding_v1(
      fixture_game,fixture_buyer,funding_quote->>'reservationKey','task06b-settlement',null) r;
    reset role;
    if repeat_receipt is distinct from (order_receipt || '{"replayed":true}'::jsonb)
      or pg_temp.task06b_marketplace_snapshot(fixture_game) is distinct from settled
    then raise exception 'TASK06B_REPLAY_CHANGED_COMMITTED_EVIDENCE'; end if;

    result := jsonb_build_object(
      'case','task06b-staging-funded-marketplace','sourceCommit','3e51b6cb82f24483730084c4a53d81671f4191cd',
      'stagingTarget','hyagywlfurjjscsfxhkr','fundedOrders',1,'fundingReceipts',1,'canonicalTransfers',1,
      'transferLines',2,'compatibilityEvents',2,'remainingSellerReservation',1,'sellerCheckingDelta',10,
      'buyerCheckingDelta',-10,'immutableOnReplay',true,'wrongOwnerDenied',true);
    raise sqlstate 'ZX601';
  exception when sqlstate 'ZX601' then
    if result is null then raise; end if;
  end;

  if current_user <> 'postgres'
    or exists (select from public.game_sessions where id=fixture_game)
    or exists (select from public.staff_users where id=fixture_staff)
    or exists (select from public.players where game_session_id=fixture_game)
    or exists (select from public.fx_fixings where game_session_id=fixture_game)
    or exists (select from public.purchase_funding_receipts where game_session_id=fixture_game)
    or exists (select from public.inventory_transactions where game_session_id=fixture_game)
    or exists (select from public.ledger_entries where game_session_id=fixture_game)
  then raise exception 'TASK06B_SYNTHETIC_ROLLBACK_FAILED'; end if;
  return result || jsonb_build_object('fixtureRolledBack',true);
end;
$proof$;

select pg_temp.task06b_marketplace_proof() as task06b_marketplace_receipt;
