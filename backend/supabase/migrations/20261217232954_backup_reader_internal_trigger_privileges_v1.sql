-- RP-07: complete backup readers need schema USAGE through pg_read_all_data.
-- These internal SECURITY DEFINER trigger functions inherited PUBLIC EXECUTE.
-- Together with PUBLIC TEMP, that permits rebinding them to caller-owned temp
-- tables and supplying forged NEW/OLD rows. A read-only session default is not
-- a permission boundary because the login can turn it off.
--
-- Existing triggers keep their definition and runtime behavior. PostgreSQL
-- checks trigger-function EXECUTE when a trigger is created, not when it fires.
-- Retain the migration owner and intended service role; remove only the PUBLIC
-- default. No function body, table grant, RLS rule or managed extension changes.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

revoke execute on function
  economy_private.guard_business_equipment_installation_v2(),
  economy_private.guard_business_equipment_reservation_v2(),
  economy_private.guard_business_manufacturing_completion_receipt_v2(),
  economy_private.guard_business_manufacturing_job_v2(),
  economy_private.guard_business_manufacturing_material_v2(),
  economy_private.guard_business_manufacturing_transition_v2(),
  economy_private.guard_business_store_listing_account_v2(),
  economy_private.guard_manufacturing_reservation_binding_v2(),
  economy_private.guard_store_offer_purchase_quote_v2(),
  economy_private.guard_store_offer_withdrawal_request_v2(),
  economy_private.guard_store_seller_offer_v2(),
  economy_private.sync_active_physical_pack_game_items_v2(),
  economy_private.sync_seeded_store_seller_offer_v2(),
  economy_private.sync_store_stock_projection_v2(),
  economy_private.validate_business_manufacturing_resources_v2()
from public;

grant execute on function
  economy_private.guard_business_equipment_installation_v2(),
  economy_private.guard_business_equipment_reservation_v2(),
  economy_private.guard_business_manufacturing_completion_receipt_v2(),
  economy_private.guard_business_manufacturing_job_v2(),
  economy_private.guard_business_manufacturing_material_v2(),
  economy_private.guard_business_manufacturing_transition_v2(),
  economy_private.guard_business_store_listing_account_v2(),
  economy_private.guard_manufacturing_reservation_binding_v2(),
  economy_private.guard_store_offer_purchase_quote_v2(),
  economy_private.guard_store_offer_withdrawal_request_v2(),
  economy_private.guard_store_seller_offer_v2(),
  economy_private.sync_active_physical_pack_game_items_v2(),
  economy_private.sync_seeded_store_seller_offer_v2(),
  economy_private.sync_store_stock_projection_v2(),
  economy_private.validate_business_manufacturing_resources_v2()
to service_role;

commit;
