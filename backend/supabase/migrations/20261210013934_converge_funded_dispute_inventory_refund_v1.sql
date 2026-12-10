begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- An order's sale and purchase events identify its original custody endpoints.
-- Older funded orders have those events without a canonical transaction link.
create function economy_private.prepare_marketplace_funded_refund_inventory_v1(
  p_order public.marketplace_orders,
  p_metadata jsonb
)
returns jsonb
language plpgsql
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_sale public.inventory_events%rowtype;
  v_purchase public.inventory_events%rowtype;
  v_buyer_holding public.inventory_holdings%rowtype;
  v_seller_holding public.inventory_holdings%rowtype;
  v_original_transaction_id uuid;
  v_game_item_id uuid;
begin
  select event_row.* into v_sale
  from public.inventory_events event_row
  where event_row.game_session_id = p_order.game_session_id and event_row.source_id = p_order.id
    and event_row.source_domain = 'marketplace' and event_row.source_action = 'marketplace_funded_sale';
  select event_row.* into v_purchase
  from public.inventory_events event_row
  where event_row.game_session_id = p_order.game_session_id and event_row.source_id = p_order.id
    and event_row.source_domain = 'marketplace' and event_row.source_action = 'marketplace_funded_purchase';

  if v_sale.id is null or v_purchase.id is null
    or v_sale.player_id is distinct from p_order.seller_player_id
    or v_purchase.player_id is distinct from p_order.buyer_player_id
    or v_sale.store_item_id is distinct from p_order.store_item_id
    or v_purchase.store_item_id is distinct from p_order.store_item_id
    or v_sale.event_type is distinct from 'MARKETPLACE_SOLD'
    or v_purchase.event_type is distinct from 'MARKETPLACE_PURCHASED'
    or v_sale.quantity_delta is distinct from -p_order.quantity
    or v_purchase.quantity_delta is distinct from p_order.quantity
    or v_sale.metadata->>'orderKey' is distinct from p_order.public_id
    or v_purchase.metadata->>'orderKey' is distinct from p_order.public_id
    or v_sale.game_item_id is distinct from v_purchase.game_item_id
    or v_sale.inventory_account_id = v_purchase.inventory_account_id
    or v_sale.inventory_transaction_id is distinct from v_purchase.inventory_transaction_id
    or (select count(*) from public.inventory_events event_row
      where event_row.game_session_id = p_order.game_session_id and event_row.source_id = p_order.id
        and event_row.source_domain = 'marketplace'
        and event_row.source_action in ('marketplace_funded_sale','marketplace_funded_purchase')) <> 2
  then
    raise exception 'MARKETPLACE_INVENTORY_PROVENANCE_CONFLICT' using errcode = 'P0001';
  end if;

  v_game_item_id := v_sale.game_item_id;
  v_original_transaction_id := v_sale.inventory_transaction_id;

  if (select count(*) from public.inventory_transactions transaction_row
    where transaction_row.game_session_id = p_order.game_session_id and transaction_row.source_id = p_order.id
      and transaction_row.source_domain = 'marketplace' and transaction_row.source_action = 'marketplace_funded_settlement')
        <> (case when v_original_transaction_id is null then 0 else 1 end)
    or (v_original_transaction_id is not null and not exists (
      select 1 from public.inventory_transactions transaction_row
      join public.inventory_transaction_lines line
        on line.game_session_id = transaction_row.game_session_id and line.transaction_id = transaction_row.id
      where transaction_row.game_session_id = p_order.game_session_id and transaction_row.id = v_original_transaction_id
        and transaction_row.source_id = p_order.id and transaction_row.source_domain = 'marketplace'
        and transaction_row.source_action = 'marketplace_funded_settlement'
        and transaction_row.status = 'committed' and transaction_row.transaction_type = 'transfer'
      group by transaction_row.id
      having count(*) = 2
        and count(*) filter (where line.inventory_account_id = v_sale.inventory_account_id
          and line.game_item_id = v_game_item_id and line.quantity_delta = -p_order.quantity
          and line.reservation_delta = -p_order.quantity) = 1
        and count(*) filter (where line.inventory_account_id = v_purchase.inventory_account_id
          and line.game_item_id = v_game_item_id and line.quantity_delta = p_order.quantity
          and line.reservation_delta = 0) = 1
    ))
  then
    raise exception 'MARKETPLACE_INVENTORY_PROVENANCE_CONFLICT' using errcode = 'P0001';
  end if;

  -- Acquire the forward settlement's item lock before locking either holding.
  perform pg_advisory_xact_lock(hashtextextended(concat_ws(':', 'marketplace_funded_inventory_v1',
    p_order.game_session_id::text, v_game_item_id::text), 0));

  perform 1 from public.store_items store_item
  where store_item.game_session_id = p_order.game_session_id and store_item.id = p_order.store_item_id
    and store_item.game_item_id = v_game_item_id
  for share;
  if not found then
    raise exception 'MARKETPLACE_INVENTORY_PROVENANCE_CONFLICT' using errcode = 'P0001';
  end if;

  if (select count(*) from public.inventory_accounts account_row
      join public.economic_parties party_row
        on party_row.game_session_id = account_row.game_session_id and party_row.id = account_row.party_id
      where account_row.game_session_id = p_order.game_session_id
        and account_row.account_kind = 'personal' and account_row.location_key is null
        and party_row.party_kind = 'player'
        and ((account_row.id, party_row.player_id) = (v_sale.inventory_account_id, p_order.seller_player_id)
          or (account_row.id, party_row.player_id) = (v_purchase.inventory_account_id, p_order.buyer_player_id))) <> 2
  then
    raise exception 'MARKETPLACE_INVENTORY_PROVENANCE_CONFLICT' using errcode = 'P0001';
  end if;

  select holding_row.* into v_buyer_holding
  from public.inventory_holdings holding_row
  where holding_row.game_session_id = p_order.game_session_id
    and holding_row.inventory_account_id = v_purchase.inventory_account_id and holding_row.game_item_id = v_game_item_id
  for update;
  if not found then
    raise exception 'MARKETPLACE_REFUND_ITEM_UNAVAILABLE' using errcode = 'P0001';
  end if;
  if v_buyer_holding.player_id is distinct from p_order.buyer_player_id
    or v_buyer_holding.store_item_id is distinct from p_order.store_item_id
  then
    raise exception 'MARKETPLACE_INVENTORY_PROVENANCE_CONFLICT' using errcode = 'P0001';
  end if;
  perform public.marketplace_assert_refund_inventory_available_v1(
    p_order.game_session_id, p_order.buyer_player_id, v_buyer_holding.id, p_order.quantity
  );

  select holding_row.* into v_seller_holding
  from public.inventory_holdings holding_row
  where holding_row.game_session_id = p_order.game_session_id
    and holding_row.inventory_account_id = v_sale.inventory_account_id and holding_row.game_item_id = v_game_item_id
  for update;
  if found then
    if v_seller_holding.player_id is distinct from p_order.seller_player_id
      or v_seller_holding.store_item_id is distinct from p_order.store_item_id
    then
      raise exception 'MARKETPLACE_INVENTORY_PROVENANCE_CONFLICT' using errcode = 'P0001';
    end if;
    perform public.marketplace_reconcile_inventory_projection_v1(
      p_order.game_session_id, p_order.seller_player_id, v_seller_holding.id, false
    );
  end if;

  -- Legacy funded trades transfer custody without repricing either holding.
  return jsonb_build_array(
    jsonb_build_object('inventoryAccountId', v_purchase.inventory_account_id, 'gameItemId', v_game_item_id,
      'playerId', p_order.buyer_player_id, 'storeItemId', p_order.store_item_id,
      'quantityDelta', -p_order.quantity, 'reservationDelta', 0,
      'eventType', 'MARKETPLACE_REFUNDED', 'eventMetadata', p_metadata),
    jsonb_build_object('inventoryAccountId', v_sale.inventory_account_id, 'gameItemId', v_game_item_id,
      'playerId', p_order.seller_player_id, 'storeItemId', p_order.store_item_id,
      'quantityDelta', p_order.quantity, 'reservationDelta', 0,
      'eventType', 'MARKETPLACE_RETURNED', 'eventMetadata', p_metadata)
  );
end;
$function$;

revoke all on function economy_private.prepare_marketplace_funded_refund_inventory_v1(public.marketplace_orders,jsonb)
  from public, anon, authenticated, service_role;

-- Extend only the already-reviewed funded personal-custody seams of the canonical poster.
do $migration$
declare
  v_definition text := pg_get_functiondef(
    'economy_private.post_inventory_transaction_v2(uuid,text,text,text,uuid,text,jsonb,jsonb)'::regprocedure
  );
begin
  if encode(sha256(convert_to(v_definition,'UTF8')),'hex')
    <> '3f65589c9efa34d0be61770f2adb6d71a5f4c8a3ce6045b8b9967ad7a511f9d4'
  then
    raise exception 'MARKETPLACE_REFUND_CANONICAL_POSTER_SOURCE_MISMATCH' using errcode = 'P0001';
  end if;

  v_definition := replace(v_definition, $old$and p_source_domain = 'marketplace' and p_source_action = 'marketplace_funded_settlement';$old$,
    $new$and p_source_domain = 'marketplace' and p_source_action = 'marketplace_funded_settlement';
  v_funded_marketplace_refund boolean := p_transaction_type = 'transfer'
    and p_source_domain = 'marketplace' and p_source_action = 'marketplace_funded_refund';$new$);
  v_definition := replace(v_definition,
    'if v_funded_marketplace_transfer and (',
    'if (v_funded_marketplace_transfer or v_funded_marketplace_refund) and (');
  v_definition := replace(v_definition,
    'and not (v_funded_marketplace_transfer and v_event_type is not distinct from ''MARKETPLACE_SOLD'')',
    $cost$and not (v_funded_marketplace_transfer and v_event_type is not distinct from 'MARKETPLACE_SOLD')
      and not (v_funded_marketplace_refund and v_event_type is not distinct from 'MARKETPLACE_REFUNDED')$cost$);
  execute v_definition;
end;
$migration$;

-- Keep the exact commercial and Banking reversals, action receipt and Admin response.
do $migration$
declare
  v_definition text := pg_get_functiondef(
    'public.refund_marketplace_funding_v1(uuid,uuid,text,text,bigint,text)'::regprocedure
  );
  v_start integer;
  v_stop integer;
begin
  if encode(sha256(convert_to(v_definition,'UTF8')),'hex')
    <> '4520417381a5d5180a8f37e557205f693e796a07efd73b1494cdd2e4c3f2be3c'
  then
    raise exception 'MARKETPLACE_FUNDED_REFUND_SOURCE_MISMATCH' using errcode = 'P0001';
  end if;

  v_start := strpos(v_definition, '  select holding_row.*');
  v_stop := strpos(v_definition, '  select balance_row.balance');
  v_definition := overlay(v_definition placing $prepare$  v_inventory_metadata := jsonb_build_object('orderKey', v_order.public_id, 'disputeKey', v_dispute.public_id);
  v_inventory_lines := economy_private.prepare_marketplace_funded_refund_inventory_v1(v_order, v_inventory_metadata);

$prepare$ from v_start for v_stop - v_start);

  v_start := strpos(v_definition, '  update public.inventory_holdings');
  v_stop := strpos(v_definition, '  insert into public.marketplace_financial_postings(');
  v_definition := overlay(v_definition placing $inventory$  v_inventory_post := economy_private.post_inventory_transaction_v2(
    p_game_session_id, 'transfer', 'marketplace', 'marketplace_funded_refund', v_order.id,
    'marketplace-funded-refund:' || v_order.public_id, v_inventory_metadata, v_inventory_lines
  );
  if v_inventory_post->>'status' is distinct from 'committed'
    or v_inventory_post->>'replayed' is distinct from 'false'
  then
    raise exception 'MARKETPLACE_FUNDED_REFUND_INVENTORY_CONFLICT' using errcode = 'P0001';
  end if;

$inventory$ from v_start for v_stop - v_start);

  v_definition := replace(v_definition, $old$  v_buyer_holding public.inventory_holdings%rowtype;
  v_seller_holding public.inventory_holdings%rowtype;$old$, $new$  v_inventory_lines jsonb;
  v_inventory_metadata jsonb;
  v_inventory_post jsonb;$new$);

  -- Match the existing Admin route's game-owner, active staff and permission gates,
  -- including before returning a durable replay.
  v_definition := replace(v_definition, $old$  from public.staff_users as staff_row
  where staff_row.id = p_staff_user_id;$old$, $new$  from public.staff_users as staff_row
  join public.game_sessions as game_row on game_row.owner_staff_user_id = staff_row.id
  join public.staff_permission_grants as grant_row on grant_row.staff_user_id = staff_row.id
  where staff_row.id = p_staff_user_id and staff_row.status = 'active' and staff_row.role = 'game_admin'
    and game_row.id = p_game_session_id and grant_row.permission = 'marketplace.moderate';$new$);

  -- Durable receipt keys are game-wide. Serialize conflicting dispute intents on that same scope.
  v_definition := replace(v_definition, $old$    v_dispute_key,
    v_idempotency_key$old$, '    v_idempotency_key');

  v_definition := replace(v_definition, $old$    'fundingReceiptId', v_order.funding_receipt_id,
    'distributionReversalTransactionKey',$old$, $new$    'fundingReceiptId', v_order.funding_receipt_id,
    'inventoryTransactionKey', v_inventory_post->>'transactionKey',
    'distributionReversalTransactionKey',$new$);
  v_definition := replace(v_definition, $old$      'refundKey', v_refund.public_key,
      'distributionReversalBankTransactionKey',$old$, $new$      'refundKey', v_refund.public_key,
      'inventoryTransactionKey', v_inventory_post->>'transactionKey',
      'distributionReversalBankTransactionKey',$new$);
  execute v_definition;
end;
$migration$;

commit;
