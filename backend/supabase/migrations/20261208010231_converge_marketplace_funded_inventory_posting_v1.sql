begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- Change only the funded Marketplace compatibility seams of the shared poster.
-- Both legacy event actions and a depleted seller's existing unit cost survive
-- the move to one committed custody transfer.
do $migration$
declare
  v_definition text := pg_get_functiondef(
    'economy_private.post_inventory_transaction_v2(uuid,text,text,text,uuid,text,jsonb,jsonb)'::regprocedure
  );
  v_patch record;
  v_position integer;
begin
  for v_patch in
    select * from (values
      (
$old$  v_event_quantity integer;
$old$,
$new$  v_event_quantity integer;
  v_funded_marketplace_transfer boolean := p_transaction_type = 'transfer'
    and p_source_domain = 'marketplace' and p_source_action = 'marketplace_funded_settlement';
$new$
      ),
      (
$old$    v_new_quantity := v_holding.quantity_owned + v_quantity_delta;
$old$,
$new$    if v_funded_marketplace_transfer and (
      v_account.account_kind <> 'personal' or v_store_item_id is null
      or v_holding.store_item_id is distinct from v_store_item_id
      or v_holding.player_id is distinct from v_player_id
    ) then
      raise exception 'MARKETPLACE_INVENTORY_PROVENANCE_CONFLICT' using errcode = 'P0001';
    end if;

    v_new_quantity := v_holding.quantity_owned + v_quantity_delta;
$new$
      ),
      (
$old$    elsif v_new_quantity = 0 then
      v_new_average_cost := 0;
$old$,
$new$    elsif v_new_quantity = 0
      and not (v_funded_marketplace_transfer and v_event_type is not distinct from 'MARKETPLACE_SOLD')
    then
      v_new_average_cost := 0;
$new$
      ),
      (
$old$        v_event_type,
        btrim(p_source_domain),
        btrim(p_source_action),
$old$,
$new$        v_event_type,
        btrim(p_source_domain),
        case
          when v_funded_marketplace_transfer and v_event_type = 'MARKETPLACE_SOLD' then 'marketplace_funded_sale'
          when v_funded_marketplace_transfer and v_event_type = 'MARKETPLACE_PURCHASED' then 'marketplace_funded_purchase'
          else btrim(p_source_action)
        end,
$new$
      )
    ) as patches(previous, replacement)
  loop
    v_position := strpos(v_definition, v_patch.previous);
    if v_position = 0
      or strpos(substr(v_definition, v_position + length(v_patch.previous)), v_patch.previous) > 0
    then
      raise exception 'MARKETPLACE_FUNDED_CANONICAL_POSTER_SOURCE_MISMATCH' using errcode = 'P0001';
    end if;
    v_definition := overlay(v_definition placing v_patch.replacement from v_position for length(v_patch.previous));
  end loop;
  execute v_definition;
end;
$migration$;

-- Keep the exact funded command, financial posting patch and replay branches.
-- Replace its legacy inventory writes as a single guarded section.
do $migration$
declare
  v_definition text := pg_get_functiondef(
    'public.settle_marketplace_funding_v1(uuid,uuid,text,text,timestamp with time zone)'::regprocedure
  );
  v_start integer := strpos(v_definition, '  perform public.marketplace_transition_listing_reservation_v1(');
  v_stop integer := strpos(v_definition, '  insert into public.marketplace_financial_postings(');
  v_hold constant text := $hold$  select holding_row.*
  into v_seller_holding
$hold$;
  v_inventory constant text := $inventory$  select account_row.id
  into v_buyer_inventory_account_id
  from public.inventory_accounts as account_row
  join public.economic_parties as party_row
    on party_row.game_session_id = account_row.game_session_id and party_row.id = account_row.party_id
  where account_row.game_session_id = p_game_session_id
    and account_row.account_kind = 'personal' and account_row.location_key is null
    and party_row.party_kind = 'player' and party_row.player_id = p_buyer_player_id;
  if not found then
    v_buyer_inventory_account_id := economy_private.ensure_player_inventory_account_v2(p_game_session_id, p_buyer_player_id);
  end if;

  v_inventory_metadata := jsonb_build_object(
    'listingKey', v_listing.public_id, 'orderKey', v_order.public_id, 'reservationKey', v_reservation.public_id
  );
  v_inventory_post := economy_private.post_inventory_transaction_v2(
    p_game_session_id,
    'transfer',
    'marketplace',
    'marketplace_funded_settlement',
    v_order.id,
    'marketplace-funding:' || v_reservation.public_id,
    v_inventory_metadata,
    jsonb_build_array(
      jsonb_build_object(
        'inventoryAccountId', v_seller_holding.inventory_account_id,
        'gameItemId', v_game_item_id,
        'playerId', v_reservation.seller_player_id,
        'storeItemId', v_listing.store_item_id,
        'quantityDelta', -v_reservation.quantity,
        'reservationDelta', -v_reservation.quantity,
        'eventType', 'MARKETPLACE_SOLD',
        'eventMetadata', v_inventory_metadata
      ),
      jsonb_build_object(
        'inventoryAccountId', v_buyer_inventory_account_id,
        'gameItemId', v_game_item_id,
        'playerId', p_buyer_player_id,
        'storeItemId', v_listing.store_item_id,
        'quantityDelta', v_reservation.quantity,
        'reservationDelta', 0,
        'eventType', 'MARKETPLACE_PURCHASED',
        'eventMetadata', v_inventory_metadata
      )
    )
  );
  if v_inventory_post->>'status' is distinct from 'committed'
    or v_inventory_post->>'replayed' is distinct from 'false'
  then
    raise exception 'MARKETPLACE_FUNDED_INVENTORY_POST_FAILED' using errcode = 'P0001';
  end if;

  -- The seller's reservation projection has already moved in the poster.
  perform public.marketplace_transition_listing_reservation_v1(
    p_game_session_id,
    v_reservation.seller_player_id,
    v_listing.id,
    v_listing.inventory_holding_id,
    v_reservation.quantity,
    'consume',
    false
  );

$inventory$;
begin
  if v_start = 0 or v_stop <= v_start
    or encode(sha256(convert_to(substr(v_definition, v_start, v_stop - v_start), 'UTF8')), 'hex')
      <> '3cc9f64edbb929920aa2066f48c5fe958e2c2ed1e9ff548a5da35b81fb4c8343'
    or strpos(v_definition, 'where optional_posting.posting_amount > 0') = 0
    or strpos(v_definition, '  v_buyer_holding public.inventory_holdings%rowtype;') = 0
    or strpos(v_definition, v_hold) = 0
  then
    raise exception 'MARKETPLACE_FUNDED_SETTLEMENT_SOURCE_MISMATCH' using errcode = 'P0001';
  end if;

  v_definition := overlay(v_definition placing v_inventory from v_start for v_stop - v_start);
  v_definition := replace(v_definition, '  v_buyer_holding public.inventory_holdings%rowtype;', $variables$  v_game_item_id uuid;
  v_buyer_inventory_account_id uuid;
  v_inventory_post jsonb;
  v_inventory_metadata jsonb;$variables$);
  v_definition := replace(v_definition, v_hold, $lock$  select store_item.game_item_id
  into v_game_item_id
  from public.store_items as store_item
  where store_item.game_session_id = p_game_session_id and store_item.id = v_listing.store_item_id;
  if v_game_item_id is null then
    raise exception 'MARKETPLACE_INVENTORY_PROVENANCE_CONFLICT' using errcode = 'P0001';
  end if;

  -- Reciprocal funded orders for one canonical item cannot lock opposing
  -- seller holdings before attempting to credit their respective buyers.
  perform pg_advisory_xact_lock(hashtextextended(concat_ws(
    ':', 'marketplace_funded_inventory_v1', p_game_session_id::text, v_game_item_id::text
  ), 0));

  select holding_row.*
  into v_seller_holding
$lock$);

  execute v_definition;
end;
$migration$;

commit;
