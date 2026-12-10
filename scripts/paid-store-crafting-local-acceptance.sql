-- Run after the canonical seed and full-game activation in a disposable replay.
-- All additional classes, money and item activity are rolled back together.
begin;
set local time zone 'UTC';

do $acceptance$
declare
  staff_id constant uuid := '10000000-0000-4000-8000-000000000001';
  recipe_key constant text := 'recipe.t1.water-test-reagent-pack.v1';
  skill_key constant text := 'skl_workshop_basics_v1';
  stale_source_id constant text := 'item.fixture-historical-copy.v1';
  predecessor_id uuid;
  game_id uuid;
  control_id uuid;
  buyer_id uuid;
  control_player_id uuid;
  buyer_inventory_id uuid;
  control_stock_id uuid;
  control_item_id uuid;
  control_offer_key text;
  control_stock_before bigint;
  account_id uuid;
  account_key text;
  before_balance numeric;
  before_stock bigint;
  bill_total numeric;
  receipt_count integer;
  quote jsonb;
  quote_key text;
  purchase jsonb;
  retry jsonb;
  job_key text;
  started jsonb;
  claimed jsonb;
  award_count integer;
  item record;
begin
  select id into strict predecessor_id from public.game_sessions where name = 'Full Game E2E Story Control';
  -- Reproduce the broken historical input to a fresh class. Its authored
  -- release remains active and has a different, verified provenance record.
  update public.store_items set source_item_stable_id = stale_source_id
  where game_session_id = predecessor_id and item_key = 'beta-vale-ceramic-filter-media';
  if not found then raise exception 'Historical comparison offer is missing'; end if;

  game_id := (public.create_provisioned_game_v2(staff_id, 'Paid Store Crafting Test',
    '{"difficulty_preset":"easy","stock_market_window":{"timezone":"Asia/Seoul"}}',
    'paid-store-crafting-target-v1', 'econovaria.beta-seed-pack.v1')->>'gameSessionId')::uuid;
  control_id := (public.create_provisioned_game_v2(staff_id, 'Paid Store Crafting Control',
    '{"difficulty_preset":"easy","stock_market_window":{"timezone":"Asia/Seoul"}}',
    'paid-store-crafting-control-v1', 'econovaria.beta-seed-pack.v1')->>'gameSessionId')::uuid;
  if not exists (select from public.game_sessions
    where id = game_id and provisioning_source_game_session_id = predecessor_id and provisioning_status = 'ready')
    or not exists (select from public.game_sessions
      where id = control_id and provisioning_status = 'ready')
  then raise exception 'Paid Crafting test did not use the ordinary predecessor and second class'; end if;
  if (select source_item_stable_id from public.store_items where game_session_id = predecessor_id
      and item_key = 'beta-vale-ceramic-filter-media') is distinct from stale_source_id
  then raise exception 'Provisioning changed the historical source class'; end if;

  select player_id into strict buyer_id from public.create_player_with_balanced_country_assignment(
    game_id, 'Paid Crafting Buyer', 'PAID-CRAFT-BUYER', '{}');
  select player_id into strict control_player_id from public.create_player_with_balanced_country_assignment(
    control_id, 'Paid Crafting Comparison', 'PAID-CRAFT-CTRL', '{}');
  buyer_inventory_id := economy_private.ensure_player_inventory_account_v2(game_id, buyer_id);

  select offer.public_key, offer.inventory_account_id, offer.game_item_id, holding.quantity_owned
    into strict control_offer_key, control_stock_id, control_item_id, control_stock_before
  from public.store_seller_offers offer
  join public.store_items store_item on store_item.game_session_id = offer.game_session_id and store_item.id = offer.store_item_id
  join public.inventory_holdings holding on holding.game_session_id = offer.game_session_id
    and holding.inventory_account_id = offer.inventory_account_id and holding.game_item_id = offer.game_item_id
  where offer.game_session_id = control_id and offer.seller_kind = 'seeded'
    and store_item.item_key = 'beta-vale-ceramic-filter-media';

  if public.has_player_workshop_basics_v1(game_id, buyer_id) then
    raise exception 'Fresh buyer already has Workshop Basics';
  end if;

  -- Purchase the whole recipe twice at published positive prices. Each input
  -- comes from the actual class-scoped paid offer, including ceramic media.
  for item in
    select recipe_input.item_key, recipe_input.base_quantity, asset.id as asset_id,
           offer.public_key, offer.version, offer.inventory_account_id, offer.currency_code
    from public.physical_economy_recipe_definitions recipe
    join public.game_session_recipe_availability availability on availability.recipe_id = recipe.id
      and availability.game_session_id = game_id and availability.enabled and availability.unlocked_by_default
    join public.physical_economy_recipe_inputs recipe_input on recipe_input.recipe_id = recipe.id
    join public.game_items asset on asset.game_session_id = game_id and asset.canonical_key = recipe_input.item_key
    join public.store_items store_item on store_item.game_session_id = game_id and store_item.game_item_id = asset.id
      and store_item.source_item_stable_id = 'item.' || recipe_input.item_key || '.v1'
    join public.store_seller_offers offer on offer.game_session_id = game_id and offer.store_item_id = store_item.id
      and offer.game_item_id = asset.id and offer.seller_kind = 'seeded' and offer.unit_price > 0
    where recipe.recipe_key = 'recipe.t1.water-test-reagent-pack.v1'
    order by recipe_input.item_key
  loop
    perform public.record_player_ledger_entry(game_id, buyer_id, 'checking', 200, item.currency_code,
      'credit', 'setup', 'initial_balance_seed', buyer_id, 'system', null,
      jsonb_build_object('bankTransactionIdempotencyKey', 'paid-crafting-credit-' || item.item_key));
    select account.id, account.public_key, balance.balance into strict account_id, account_key, before_balance
    from public.bank_accounts account
    join public.economic_parties party on party.game_session_id = account.game_session_id and party.id = account.party_id
    join public.account_balances balance on balance.game_session_id = account.game_session_id and balance.bank_account_id = account.id
    where account.game_session_id = game_id and party.player_id = buyer_id and account.account_kind = 'checking'
      and account.currency_code = item.currency_code;
    select quantity_owned into strict before_stock from public.inventory_holdings
    where game_session_id = game_id and inventory_account_id = item.inventory_account_id and game_item_id = item.asset_id;

    quote := public.create_system_store_offer_funding_quote_v2(game_id, buyer_id, item.public_key,
      item.base_quantity * 2, item.version, jsonb_build_array(jsonb_build_object('sourceAccountKey', account_key, 'targetAmount', null)),
      'paid-crafting-quote-' || item.item_key);
    quote_key := quote->>'quoteKey';
    select final_total_price into strict bill_total from public.store_purchase_quotes
      where game_session_id = game_id and player_id = buyer_id and public_quote_key = quote_key;
    if bill_total <= 0 then raise exception 'Paid Store quote returned no bill'; end if;

    if item.item_key = 'ceramic-filter-media' then
      begin
        perform public.create_system_store_offer_funding_quote_v2(game_id, buyer_id, control_offer_key,
          item.base_quantity * 2, item.version, jsonb_build_array(jsonb_build_object('sourceAccountKey', account_key, 'targetAmount', null)),
          'paid-crafting-foreign-offer');
        raise exception 'Store accepted an offer from another class';
      exception when raise_exception then
        if sqlerrm <> 'STORE_SYSTEM_OFFER_FUNDED_QUOTE_OFFER_NOT_FOUND' then raise; end if;
      end;
      begin
        perform public.settle_system_store_offer_funding_v2(control_id, control_player_id, quote_key, 'paid-crafting-foreign-quote');
        raise exception 'Store settled another class quote';
      exception when raise_exception then
        if sqlerrm <> 'STORE_SYSTEM_OFFER_FUNDED_SETTLEMENT_QUOTE_NOT_FOUND' then raise; end if;
      end;
    end if;

    purchase := public.settle_system_store_offer_funding_v2(game_id, buyer_id, quote_key, 'paid-crafting-buy-' || item.item_key);
    retry := public.settle_system_store_offer_funding_v2(game_id, buyer_id, quote_key, 'paid-crafting-buy-' || item.item_key);
    if purchase->>'receiptKey' is null or retry->>'receiptKey' is distinct from purchase->>'receiptKey'
      or (select balance from public.account_balances where game_session_id = game_id and bank_account_id = account_id)
         is distinct from before_balance - bill_total
      or (select quantity_owned from public.inventory_holdings where game_session_id = game_id
          and inventory_account_id = item.inventory_account_id and game_item_id = item.asset_id)
         is distinct from before_stock - (item.base_quantity * 2)
      or (select quantity_owned from public.inventory_holdings where game_session_id = game_id
          and inventory_account_id = buyer_inventory_id and game_item_id = item.asset_id)
         is distinct from item.base_quantity * 2
    then raise exception 'Store did not conserve money and the exact paid recipe holding'; end if;
  end loop;

  select count(*) into receipt_count from public.store_purchases where game_session_id = game_id and player_id = buyer_id;
  if receipt_count <> 4 or (select count(*) from public.purchase_funding_receipts where game_session_id = game_id and player_id = buyer_id) <> 4
    or exists (
      select ledger.bank_transaction_id, ledger.currency_code
      from public.purchase_funding_receipts funding join public.ledger_entries ledger
        on ledger.game_session_id = funding.game_session_id and ledger.bank_transaction_id = funding.bank_transaction_id
      where funding.game_session_id = game_id and funding.player_id = buyer_id
      group by ledger.bank_transaction_id, ledger.currency_code
      having sum(case when ledger.entry_type = 'debit' then -abs(ledger.amount) else abs(ledger.amount) end) <> 0
    )
  then raise exception 'Store retries created additional purchases or unbalanced bank journal lines'; end if;

  -- Two genuine successful claims reach level two. Each independent paid craft
  -- produces exactly one award even when claims are retried with new keys.
  for attempt in 1..2 loop
    started := public.start_player_crafting_job_v1(game_id, buyer_id, recipe_key, 1, '{}', 'paid-craft-start-' || attempt);
    job_key := started->>'jobKey';
    if started->>'outcome' is distinct from 'created' then raise exception 'Crafting did not start after purchase: %', started->>'outcome'; end if;
    retry := public.start_player_crafting_job_v1(game_id, buyer_id, recipe_key, 1, '{}', 'paid-craft-start-' || attempt);
    if retry->>'jobKey' is distinct from job_key then raise exception 'Crafting start did not replay the same job'; end if;
    -- Advance only the disposable deadline. The actual start and claim commit
    -- reservations, Inventory output and Progression via the canonical commands.
    update public.crafting_jobs set completes_at = statement_timestamp() - interval '1 second'
    where game_session_id = game_id and player_id = buyer_id and public_id = job_key and status = 'in_progress';
    if not found then raise exception 'Crafting did not persist a scoped timed job'; end if;
    if attempt = 1 then
      begin
        perform public.claim_player_crafting_job_v1(control_id, control_player_id, job_key, 'paid-craft-foreign-claim');
        raise exception 'Crafting claimed another class job';
      exception when raise_exception then
        if sqlerrm <> 'CRAFTING_JOB_NOT_FOUND' then raise; end if;
      end;
    end if;
    claimed := public.claim_player_crafting_job_v1(game_id, buyer_id, job_key, 'paid-craft-claim-' || attempt);
    retry := public.claim_player_crafting_job_v1(game_id, buyer_id, job_key, 'paid-craft-claim-retry-' || attempt);
    select count(*) into award_count from public.progression_events
    where game_session_id = game_id and player_id = buyer_id and source_public_id = job_key
      and source_event_type = 'crafting.recipe.completed' and experience_delta = 80 and award_outcome = 'applied';
    if claimed->>'outcome' is distinct from 'claimed' or retry->>'outcome' is distinct from 'replayed' or award_count <> 1
      or (select experience from public.player_progression_profiles where game_session_id = game_id and player_id = buyer_id) <> 80 * attempt
    then raise exception 'Crafting claim did not produce one replay-safe Progression award'; end if;
  end loop;

  if exists (
    select from public.inventory_holdings holding join public.game_items asset
      on asset.game_session_id = holding.game_session_id and asset.id = holding.game_item_id
    join public.physical_economy_recipe_inputs recipe_input on recipe_input.item_key = asset.canonical_key
    join public.physical_economy_recipe_definitions recipe on recipe.id = recipe_input.recipe_id
    where holding.game_session_id = game_id and holding.inventory_account_id = buyer_inventory_id
      and recipe.recipe_key = 'recipe.t1.water-test-reagent-pack.v1'
      and (holding.quantity_owned <> 0 or holding.quantity_reserved <> 0)
  ) or not exists (
    select from public.inventory_holdings holding join public.game_items asset
      on asset.game_session_id = holding.game_session_id and asset.id = holding.game_item_id
    join public.physical_economy_recipe_outputs recipe_output on recipe_output.item_key = asset.canonical_key
    join public.physical_economy_recipe_definitions recipe on recipe.id = recipe_output.recipe_id
    where holding.game_session_id = game_id and holding.inventory_account_id = buyer_inventory_id
      and recipe.recipe_key = 'recipe.t1.water-test-reagent-pack.v1'
      and holding.quantity_owned = recipe_output.quantity * 2
      and holding.quantity_reserved = 0
  )
  then raise exception 'Crafting did not consume paid inputs or award the exact output once per claim'; end if;

  if (select unlock_outcome from public.unlock_player_progression_skill_atomic_v1(
    game_id, buyer_id, skill_key, 'paid-craft-unlock-workshop')) is distinct from 'applied'
  then raise exception 'Two paid Crafting awards did not unlock Workshop Basics'; end if;

  if public.has_player_workshop_basics_v1(game_id, buyer_id) is distinct from true
    or public.has_player_workshop_basics_v1(control_id, control_player_id) is distinct from false
  then raise exception 'Workshop entitlement did not become available to the correct Player'; end if;

  if (select quantity_owned from public.inventory_holdings where game_session_id = control_id
    and inventory_account_id = control_stock_id and game_item_id = control_item_id) is distinct from control_stock_before
    or exists (select from public.store_purchases where game_session_id = control_id)
    or exists (select from public.progression_events where game_session_id = control_id)
  then raise exception 'Paid Store or Crafting escaped the target class'; end if;

  raise notice 'Paid Store Crafting passed: four canonical paid inputs, balanced bank journals, two claims with one XP award each, Workshop entitlement and two-game isolation';
end;
$acceptance$;
rollback;
