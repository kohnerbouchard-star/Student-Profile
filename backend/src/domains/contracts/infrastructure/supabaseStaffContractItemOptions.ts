import { isStaffContractRewardKey, readStoredStaffContractItemRewards } from "../contracts/adminContractItemRewards.ts";

const ITEM_KEY = /^itm_[0-9a-f]{32}$/u;
const CATALOG_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/u;
const PAGE_SIZE = 12;

interface ItemOptionsFilter extends PromiseLike<{
  readonly data: readonly Record<string, unknown>[] | null;
  readonly error: unknown;
}> {
  eq(column: string, value: string): ItemOptionsFilter;
  in(column: string, values: readonly string[]): ItemOptionsFilter;
  gt(column: string, value: string): ItemOptionsFilter;
  ilike(column: string, pattern: string): ItemOptionsFilter;
  order(column: string): ItemOptionsFilter;
  limit(count: number): ItemOptionsFilter;
}

interface ItemOptionsClient {
  from(table: string): { select(columns: string): ItemOptionsFilter };
}

export interface StaffContractItemOptionsQuery {
  readonly purpose?: "reward";
  readonly query: string;
  readonly after: string;
  readonly itemKeys: readonly string[];
}

export function parseStaffContractItemOptionsQuery(
  params: URLSearchParams,
): StaffContractItemOptionsQuery | null {
  const purposes = params.getAll("purpose");
  const reward = purposes[0] === "reward";
  if (purposes.length && (!reward || purposes.length !== 1 ||
    [...params.keys()].some((key) => !["purpose", "q", "after", "itemKey"].includes(key)) ||
    params.getAll("q").length > 1 || params.getAll("after").length > 1)) return null;
  const query = (params.get("q") ?? "").trim();
  const after = params.get("after") ?? "";
  const itemKeys = params.getAll("itemKey");
  if (query.length > 80 || /[\x00-\x1f\x7f]/u.test(query) ||
    (after && !(reward ? isStaffContractRewardKey(after) : CATALOG_KEY.test(after))) || itemKeys.length > 20 ||
    itemKeys.some((key) => !(reward ? isStaffContractRewardKey(key) : ITEM_KEY.test(key))) ||
    new Set(itemKeys).size !== itemKeys.length ||
    (itemKeys.length > 0 && (query || after))) return null;
  return { ...(reward ? { purpose: "reward" as const } : {}), query, after, itemKeys };
}

export async function readStaffContractItemOptions(
  client: ItemOptionsClient,
  gameSessionId: string,
  { purpose, query, after, itemKeys }: StaffContractItemOptionsQuery,
) {
  if (purpose === "reward") return readRewardOptions(client, gameSessionId, { query, after, itemKeys });
  const base = client.from("game_items")
    .select("public_key,canonical_key,name,status")
    .eq("game_session_id", gameSessionId);
  const exact = itemKeys.length > 0;
  let read = exact ? base.in("public_key", itemKeys) : base.eq("status", "active");
  if (after) read = read.gt("canonical_key", after);
  if (query) {
    // PostgREST aliases asterisks to SQL percent wildcards. Bound and escape
    // the other LIKE metacharacters for ordinary name searches.
    read = read.ilike("name", itemNamePattern(query));
  }
  const limit = exact ? itemKeys.length : PAGE_SIZE + 1;
  const { data, error } = await read.order("canonical_key").limit(limit);
  if (error || !Array.isArray(data)) throw new Error("CONTRACT_ITEM_OPTIONS_UNAVAILABLE");
  const page = exact ? data : data.slice(0, PAGE_SIZE);
  return {
    items: page.map((row) => ({
      itemKey: row.public_key,
      catalogKey: row.canonical_key,
      name: row.name,
      available: row.status === "active",
    })),
    nextAfter: !exact && data.length > PAGE_SIZE
      ? page.at(-1)?.canonical_key ?? null
      : null,
  };
}

const STORE_ITEM_JOIN = "game_item:game_items!store_items_game_item_scope_fk!inner(game_session_id,status)";
const STORE_ITEM_SELECT = `id,game_session_id,item_key,name,status,visibility,${STORE_ITEM_JOIN}`;

async function readRewardOptions(
  client: ItemOptionsClient,
  gameId: string,
  { query, after, itemKeys }: StaffContractItemOptionsQuery,
) {
  const exact = itemKeys.length > 0;
  const base = client.from("store_items").select(STORE_ITEM_SELECT)
    .eq("game_session_id", gameId).eq("visibility", "visible").eq("game_item.game_session_id", gameId);
  let read = exact ? base.in("item_key", itemKeys) : base.eq("status", "active").eq("game_item.status", "active");
  if (after) read = read.gt("item_key", after);
  if (query) read = read.ilike("name", itemNamePattern(query));
  const { data, error } = await read.order("item_key").limit(exact ? itemKeys.length : PAGE_SIZE + 1);
  if (error || !Array.isArray(data)) throw new Error("CONTRACT_ITEM_OPTIONS_UNAVAILABLE");
  const page = exact ? data : data.slice(0, PAGE_SIZE);
  const seen = new Set<string>();
  const items = page.flatMap((row) => {
    if (!storeRowInClass(row, gameId) || row.visibility !== "visible" ||
      !isStaffContractRewardKey(row.item_key) || seen.has(row.item_key) ||
      (exact && !itemKeys.includes(row.item_key)) || typeof row.name !== "string" || !row.name.trim()) return [];
    const available = row.status === "active" && (row.game_item as Record<string, unknown>).status === "active";
    if (!exact && !available) return [];
    seen.add(row.item_key);
    return [{ itemKey: row.item_key, catalogKey: row.item_key, name: row.name, available }];
  });
  const last = page.at(-1)?.item_key;
  if (!exact && data.length > PAGE_SIZE && !isStaffContractRewardKey(last)) throw new Error("CONTRACT_ITEM_OPTIONS_UNAVAILABLE");
  return { purpose: "reward", items, nextAfter: !exact && data.length > PAGE_SIZE ? last : null };
}

export async function readStaffContractRewardPlans(
  client: ItemOptionsClient,
  gameId: string,
  rewardItems: readonly unknown[],
) {
  const plans = rewardItems.map(readStoredStaffContractItemRewards);
  const ids = [...new Set(plans.flatMap((plan) => plan?.map((item) => item.storeItemId) ?? []))].slice(0, 500);
  const keysById = new Map<string, string>();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    try {
      const { data, error } = await client.from("store_items").select(STORE_ITEM_SELECT)
        .eq("game_session_id", gameId).eq("game_item.game_session_id", gameId)
        .in("id", batch).order("item_key").limit(batch.length);
      if (error || !Array.isArray(data)) continue;
      for (const row of data) {
        if (storeRowInClass(row, gameId) && typeof row.id === "string" && batch.includes(row.id) && isStaffContractRewardKey(row.item_key)) {
          keysById.set(row.id, row.item_key);
        }
      }
    } catch {
      // Omit an unresolved declaration rather than presenting it as empty.
      continue;
    }
  }
  return plans.map((plan) => {
    if (!plan) return undefined;
    const restored = plan.flatMap(({ storeItemId, quantity }) => {
      const itemKey = keysById.get(storeItemId);
      return itemKey ? [{ itemKey, quantity }] : [];
    });
    return restored.length === plan.length && new Set(restored.map(({ itemKey }) => itemKey)).size === restored.length
      ? restored : undefined;
  });
}

function storeRowInClass(row: Record<string, unknown>, gameId: string) {
  const item = row.game_item;
  return row.game_session_id === gameId && item && typeof item === "object" && !Array.isArray(item) &&
    (item as Record<string, unknown>).game_session_id === gameId;
}

function itemNamePattern(query: string) {
  return `%${query.replace(/[\\%_]/gu, "\\$&")}%`;
}
