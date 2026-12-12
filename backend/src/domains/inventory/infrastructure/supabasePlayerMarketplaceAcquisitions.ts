import {
  MARKETPLACE_ORDER_KEY_PATTERN,
  MARKETPLACE_RESERVATION_KEY_PATTERN,
} from "../../marketplace/contracts/playerMarketplaceContracts.ts";
import {
  PLAYER_MARKETPLACE_ACQUISITIONS_LIMIT,
  type PlayerInventoryMarketplaceAcquisitions,
  type PlayerMarketplaceAcquisition,
} from "../contracts/playerInventoryMarketplaceAcquisitions.ts";
import {
  type InventoryAcquisitionReadClient,
  type InventoryAcquisitionScope,
  isUuid,
  LINE_SELECT,
  readOwnedAcquisitionHolding,
  readPositiveQuantity,
  readRows,
  record,
  TIMESTAMP,
  TRANSACTION_KEY,
} from "./supabasePlayerInventoryAcquisitionScope.ts";

export type PlayerMarketplaceAcquisitionReadClient = InventoryAcquisitionReadClient<"marketplace_orders">;

const UNAVAILABLE: PlayerInventoryMarketplaceAcquisitions = { ok: true, coverage: "unavailable", receipts: [] };
const SETTLEMENT_ACTION = "marketplace_funded_settlement";
const ORDER_SELECT = [
  "id,game_session_id,buyer_player_id,game_item_id,public_id,reservation_id,quantity,completed_at,funding_receipt_id,status",
  "reservation:marketplace_purchase_reservations!marketplace_orders_reservation_scope_fk!inner(" +
    "id,game_session_id,buyer_player_id,game_item_id,public_id,quantity)",
].join(",");

export async function readPlayerMarketplaceAcquisitions(
  client: PlayerMarketplaceAcquisitionReadClient,
  scope: InventoryAcquisitionScope,
): Promise<PlayerInventoryMarketplaceAcquisitions> {
  const { gameId, playerUuid } = scope;
  const holding = await readOwnedAcquisitionHolding(client, scope);
  if (!holding) return UNAVAILABLE;
  const { game_item_id: itemId, inventory_account_id: accountId } = holding;

  const lines = readRows(await client.from("inventory_transaction_lines").select(LINE_SELECT)
    .eq("game_session_id", gameId).eq("game_item_id", itemId).eq("inventory_account_id", accountId)
    .gt("quantity_delta", 0).eq("reservation_delta", 0)
    .eq("credit.game_session_id", gameId).eq("credit.transaction_type", "transfer").eq("credit.status", "committed")
    .eq("credit.source_domain", "marketplace").eq("credit.source_action", SETTLEMENT_ACTION)
    .order("credit(committed_at)", { ascending: false }).order("id", { ascending: false })
    .limit(PLAYER_MARKETPLACE_ACQUISITIONS_LIMIT + 1));
  if (lines.length > PLAYER_MARKETPLACE_ACQUISITIONS_LIMIT + 1) return UNAVAILABLE;
  if (lines.length === 0) return { ok: true, coverage: "retained", receipts: [] };

  const proof = [];
  const receiptRefs = new Set<string>();
  const orderIds = new Set<string>();
  for (const line of lines) {
    const credit = record(line.credit);
    const metadata = record(credit.metadata);
    const quantity = readPositiveQuantity(line.quantity_delta);
    const { orderKey, reservationKey } = metadata;
    const receiptRef = credit.public_key;
    const orderId = credit.source_id;
    if (
      line.game_session_id !== gameId || line.game_item_id !== itemId || line.inventory_account_id !== accountId ||
      credit.game_session_id !== gameId || !isUuid(credit.id) || line.transaction_id !== credit.id ||
      credit.status !== "committed" || credit.transaction_type !== "transfer" ||
      credit.source_domain !== "marketplace" || credit.source_action !== SETTLEMENT_ACTION ||
      !isTimestamp(credit.committed_at) || quantity === null || !/^0(?:\.0+)?$/u.test(String(line.reservation_delta)) ||
      !isUuid(orderId) || orderIds.has(orderId) || typeof receiptRef !== "string" ||
      !TRANSACTION_KEY.test(receiptRef) || receiptRefs.has(receiptRef) ||
      typeof orderKey !== "string" || !MARKETPLACE_ORDER_KEY_PATTERN.test(orderKey) ||
      typeof reservationKey !== "string" || !MARKETPLACE_RESERVATION_KEY_PATTERN.test(reservationKey) ||
      credit.idempotency_key !== "marketplace-funding:" + reservationKey
    ) return UNAVAILABLE;
    orderIds.add(orderId);
    receiptRefs.add(receiptRef);
    proof.push({ receiptRef, orderId, orderKey, reservationKey, quantity });
  }

  const orders = readRows(await client.from("marketplace_orders").select(ORDER_SELECT)
    .eq("game_session_id", gameId).eq("buyer_player_id", playerUuid).eq("game_item_id", itemId)
    .eq("reservation.game_session_id", gameId).eq("reservation.buyer_player_id", playerUuid)
    .eq("reservation.game_item_id", itemId)
    .in("id", [...orderIds]).limit(orderIds.size + 1));
  if (orders.length !== orderIds.size) return UNAVAILABLE;
  const orderById = new Map(orders.map((row) => [row.id, row]));
  const receipts: PlayerMarketplaceAcquisition[] = [];
  for (const { receiptRef, orderId, orderKey, reservationKey, quantity } of proof) {
    const order = orderById.get(orderId);
    const reservation = record(order?.reservation);
    if (
      !order || order.game_session_id !== gameId || order.buyer_player_id !== playerUuid ||
      order.game_item_id !== itemId || order.public_id !== orderKey ||
      (order.status !== "completed" && order.status !== "disputed" && order.status !== "refunded") ||
      !isUuid(order.funding_receipt_id) || !isTimestamp(order.completed_at) || order.quantity !== quantity ||
      !isUuid(order.reservation_id) || reservation.id !== order.reservation_id || reservation.game_session_id !== gameId ||
      reservation.buyer_player_id !== playerUuid || reservation.game_item_id !== itemId ||
      reservation.public_id !== reservationKey || reservation.quantity !== quantity
    ) return UNAVAILABLE;
    if (receipts.length < PLAYER_MARKETPLACE_ACQUISITIONS_LIMIT) {
      receipts.push({ receiptRef, orderKey, quantity, receivedAt: order.completed_at });
    }
  }
  return {
    ok: true,
    coverage: proof.length > PLAYER_MARKETPLACE_ACQUISITIONS_LIMIT ? "bounded" : "retained",
    receipts,
  };
}

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && TIMESTAMP.test(value) && Number.isFinite(Date.parse(value));
}
