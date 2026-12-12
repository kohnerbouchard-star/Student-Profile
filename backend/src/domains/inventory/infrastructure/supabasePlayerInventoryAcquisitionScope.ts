const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
export const TRANSACTION_KEY = /^itx_[0-9a-f]{32}$/u;
export const TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u;
const HOLDING_SELECT = [
  "game_session_id,player_id,game_item_id,inventory_account_id,quantity_owned",
  "item:game_items!inventory_holdings_game_item_scope_fk!inner(id,game_session_id,canonical_key)",
  "account:inventory_accounts!inventory_holdings_account_scope_fk!inner(id,game_session_id,account_kind,location_key,party_id," +
    "party:economic_parties!inventory_accounts_party_scope_fk!inner(id,game_session_id,party_kind,player_id))",
].join(",");
export const LINE_SELECT = [
  "id,game_session_id,transaction_id,inventory_account_id,game_item_id,quantity_delta::text,reservation_delta::text",
  "credit:inventory_transactions!inventory_transaction_lines_transaction_scope_fk!inner(" +
    "id,game_session_id,public_key,transaction_type,source_domain,source_action,source_id,status,committed_at,idempotency_key,metadata)",
].join(",");

interface ReadResponse {
  readonly data: unknown;
  readonly error: unknown;
}

interface Filter extends PromiseLike<ReadResponse> {
  eq(column: string, value: string | number): Filter;
  gt(column: string, value: number): Filter;
  is(column: string, value: null): Filter;
  in(column: string, values: readonly string[]): Filter;
  order(column: string, options: { readonly ascending: boolean }): Filter;
  limit(count: number): Filter;
}

export interface InventoryAcquisitionReadClient<Tables extends string> {
  from(table: "inventory_holdings" | "inventory_transaction_lines" | Tables): { select(columns: string): Filter };
}

export interface InventoryAcquisitionScope {
  readonly gameId: string;
  readonly playerUuid: string;
  readonly canonicalItemKey: string;
}

export async function readOwnedAcquisitionHolding(
  client: InventoryAcquisitionReadClient<never>,
  scope: InventoryAcquisitionScope,
) {
  const { gameId, playerUuid, canonicalItemKey } = scope;
  const holdings = readRows(await client.from("inventory_holdings").select(HOLDING_SELECT)
    .eq("game_session_id", gameId).eq("player_id", playerUuid).gt("quantity_owned", 0)
    .eq("item.game_session_id", gameId).eq("item.canonical_key", canonicalItemKey)
    .eq("account.game_session_id", gameId).eq("account.account_kind", "personal").is("account.location_key", null)
    .eq("account.party.game_session_id", gameId).eq("account.party.party_kind", "player")
    .eq("account.party.player_id", playerUuid).limit(2));
  const [holding] = holdings;
  if (holdings.length !== 1 || !validHolding(holding, scope)) return null;
  return holding;
}

function validHolding(
  row: Record<string, unknown>,
  { gameId, playerUuid, canonicalItemKey }: InventoryAcquisitionScope,
): row is Record<string, unknown> & { game_item_id: string; inventory_account_id: string } {
  const item = record(row.item);
  const account = record(row.account);
  const party = record(account.party);
  return row.game_session_id === gameId && row.player_id === playerUuid && readPositiveQuantity(row.quantity_owned) !== null &&
    isUuid(row.game_item_id) && item.id === row.game_item_id && item.game_session_id === gameId &&
    item.canonical_key === canonicalItemKey && isUuid(row.inventory_account_id) && account.id === row.inventory_account_id &&
    account.game_session_id === gameId && account.account_kind === "personal" && account.location_key === null &&
    isUuid(account.party_id) && party.id === account.party_id && party.game_session_id === gameId &&
    party.party_kind === "player" && party.player_id === playerUuid;
}

export function readRows({ data, error }: ReadResponse): Record<string, unknown>[] {
  if (error || !Array.isArray(data) || data.some((row) => !row || typeof row !== "object" || Array.isArray(row))) {
    throw new Error("Inventory acquisition evidence is unavailable.");
  }
  return data;
}

export function readPositiveQuantity(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (!/^\d+(?:\.0+)?$/u.test(String(value))) return null;
  const result = Number(value);
  return Number.isInteger(result) && result > 0 && result <= 2_147_483_647 ? result : null;
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
