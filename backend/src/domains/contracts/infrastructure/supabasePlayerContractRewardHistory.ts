import { sha256Hex } from "../../../platform/supabase/edgeCrypto.ts";
import {
  isPublicContractRewardHistoryKey,
  PLAYER_CONTRACT_REWARD_HISTORY_LIMIT,
  type PlayerContractRewardHistoryScope,
  publicContractRewardHistoryTitle,
  type PublicPlayerContractRewardHistory,
  type PublicPlayerContractRewardReceipt,
} from "../contracts/playerContractRewardHistoryContracts.ts";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u;
const UNAVAILABLE: PublicPlayerContractRewardHistory = {
  ok: true,
  coverage: "unavailable",
  receipts: [],
};
const ISSUANCE_SELECT = [
  "id,game_session_id,player_id,contract_id,progress_id,issued_at,reward_result",
  "contract:game_session_contracts!contract_reward_issuances_contract_id_fkey!inner(id,game_session_id,contract_key,title,status,visibility,published_at,expires_at)",
  "progress:player_contract_progress!contract_reward_issuances_progress_id_fkey!inner(id,game_session_id,player_id,contract_id)",
].join(",");

interface ReadResponse {
  readonly data: unknown;
  readonly error: unknown;
}

interface Filter extends PromiseLike<ReadResponse> {
  eq(column: string, value: string): Filter;
  gt(column: string, value: number): Filter;
  contains(column: string, value: object): Filter;
  order(column: string, options: { readonly ascending: boolean }): Filter;
  limit(count: number): Filter;
}

export interface PlayerContractRewardHistoryReadClient {
  from(
    table: "store_items" | "inventory_holdings" | "contract_reward_issuances",
  ): { select(columns: string): Filter };
}

export async function readPlayerContractRewardHistory(
  client: PlayerContractRewardHistoryReadClient,
  scope: PlayerContractRewardHistoryScope,
  now: Date,
): Promise<PublicPlayerContractRewardHistory> {
  const { gameId, playerUuid, storeItemKey } = scope;
  const storeRows = readRows(
    await client.from("store_items")
      .select("id,game_session_id,game_item_id,item_key,visibility")
      .eq("game_session_id", gameId).eq("item_key", storeItemKey).eq(
        "visibility",
        "visible",
      ).limit(2),
  );
  const [store] = storeRows;
  if (
    storeRows.length !== 1 || store.game_session_id !== gameId ||
    store.item_key !== storeItemKey ||
    store.visibility !== "visible" || !isUuid(store.id) ||
    !isUuid(store.game_item_id)
  ) return UNAVAILABLE;

  const holdings = readRows(
    await client.from("inventory_holdings")
      .select(
        "game_session_id,player_id,game_item_id,store_item_id,quantity_owned",
      )
      .eq("game_session_id", gameId).eq("player_id", playerUuid)
      .eq("store_item_id", store.id).eq("game_item_id", store.game_item_id)
      .gt("quantity_owned", 0).limit(2),
  );
  const [holding] = holdings;
  if (
    holdings.length !== 1 || holding.game_session_id !== gameId ||
    holding.player_id !== playerUuid ||
    holding.store_item_id !== store.id ||
    holding.game_item_id !== store.game_item_id ||
    !["number", "string"].includes(typeof holding.quantity_owned) ||
    !(Number(holding.quantity_owned) > 0)
  ) return UNAVAILABLE;

  const rows = readRows(
    await client.from("contract_reward_issuances")
      .select(ISSUANCE_SELECT)
      .eq("game_session_id", gameId).eq("player_id", playerUuid)
      .eq("contract.game_session_id", gameId).eq(
        "progress.game_session_id",
        gameId,
      )
      .eq("progress.player_id", playerUuid)
      .contains("reward_result", {
        appliedRewards: [{ rewardType: "item", storeItemId: store.id }],
      })
      .order("issued_at", { ascending: false }).order("id", {
        ascending: false,
      })
      .limit(PLAYER_CONTRACT_REWARD_HISTORY_LIMIT + 1),
  );
  if (rows.length > PLAYER_CONTRACT_REWARD_HISTORY_LIMIT + 1) {
    return UNAVAILABLE;
  }

  const seen = new Set<string>();
  const receipts: PublicPlayerContractRewardReceipt[] = [];
  for (const row of rows) {
    if (!isUuid(row.id) || seen.has(row.id)) return UNAVAILABLE;
    seen.add(row.id);
    const receipt = await projectReceipt(row, scope, store.id, now.valueOf());
    if (!receipt) return UNAVAILABLE;
    if (receipts.length < PLAYER_CONTRACT_REWARD_HISTORY_LIMIT) {
      receipts.push(receipt);
    }
  }
  return {
    ok: true,
    coverage: rows.length > PLAYER_CONTRACT_REWARD_HISTORY_LIMIT
      ? "bounded"
      : "retained",
    receipts,
  };
}

async function projectReceipt(
  row: Record<string, unknown>,
  { gameId, playerUuid }: PlayerContractRewardHistoryScope,
  storeItemId: string,
  now: number,
): Promise<PublicPlayerContractRewardReceipt | null> {
  const contract = object(row.contract);
  const progress = object(row.progress);
  if (
    row.game_session_id !== gameId || row.player_id !== playerUuid ||
    !isUuid(row.contract_id) || !isUuid(row.progress_id) ||
    contract.id !== row.contract_id || contract.game_session_id !== gameId ||
    progress.id !== row.progress_id || progress.game_session_id !== gameId ||
    progress.contract_id !== row.contract_id ||
    progress.player_id !== playerUuid ||
    !isPublicContractRewardHistoryKey(contract.contract_key) ||
    !isTimestamp(row.issued_at)
  ) return null;

  const quantity = grantedQuantity(row.reward_result, storeItemId);
  if (quantity === 0) return null;
  const publicationAllowsTitle = contract.visibility === "public" &&
    (contract.status === "active" || contract.status === "scheduled") &&
    isTimestamp(contract.published_at) &&
    Date.parse(contract.published_at) <= now &&
    (contract.expires_at === null ||
      (isTimestamp(contract.expires_at) &&
        Date.parse(contract.expires_at) > now));
  const title = publicationAllowsTitle
    ? publicContractRewardHistoryTitle(contract.title)
    : undefined;
  const digest = await sha256Hex(
    `econovaria:contract-item-reward:v1:${gameId}:${playerUuid}:${row.id}:${storeItemId}`,
  );
  return {
    receiptRef: `cir_${digest.slice(0, 32)}`,
    contractKey: contract.contract_key,
    ...(title ? { contractTitle: title } : {}),
    quantity,
    issuedAt: row.issued_at,
  };
}

function grantedQuantity(value: unknown, storeItemId: string): number {
  const result = object(value);
  if (result.status !== "applied" || !Array.isArray(result.appliedRewards)) {
    return 0;
  }
  let total = 0;
  for (const entry of result.appliedRewards) {
    const reward = object(entry);
    if (reward.rewardType !== "item" || reward.storeItemId !== storeItemId) {
      continue;
    }
    const quantity = reward.quantity;
    if (
      typeof quantity !== "number" || !Number.isSafeInteger(quantity) ||
      quantity <= 0 || quantity > 2_147_483_647
    ) return 0;
    total += quantity;
    if (!Number.isSafeInteger(total)) return 0;
  }
  return total;
}

function readRows(
  response: { readonly data: unknown; readonly error: unknown },
): Record<string, unknown>[] {
  if (response.error || !Array.isArray(response.data)) {
    throw new Error("Contract reward history read failed.");
  }
  return response.data.map(object);
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && TIMESTAMP.test(value) &&
    Number.isFinite(Date.parse(value));
}
