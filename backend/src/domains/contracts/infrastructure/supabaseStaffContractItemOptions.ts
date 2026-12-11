const ITEM_KEY = /^itm_[0-9a-f]{32}$/u;
const CATALOG_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/u;
const PAGE_SIZE = 12;

interface ItemOptionRow {
  readonly public_key: string;
  readonly canonical_key: string;
  readonly name: string;
  readonly status: string;
}

interface ItemOptionsFilter extends PromiseLike<{
  readonly data: readonly ItemOptionRow[] | null;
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
  readonly query: string;
  readonly after: string;
  readonly itemKeys: readonly string[];
}

export function parseStaffContractItemOptionsQuery(
  params: URLSearchParams,
): StaffContractItemOptionsQuery | null {
  const query = (params.get("q") ?? "").trim();
  const after = params.get("after") ?? "";
  const itemKeys = params.getAll("itemKey");
  if (query.length > 80 || /[\x00-\x1f\x7f]/u.test(query) ||
    (after && !CATALOG_KEY.test(after)) || itemKeys.length > 20 ||
    itemKeys.some((key) => !ITEM_KEY.test(key)) ||
    new Set(itemKeys).size !== itemKeys.length ||
    (itemKeys.length > 0 && (query || after))) return null;
  return { query, after, itemKeys };
}

export async function readStaffContractItemOptions(
  client: ItemOptionsClient,
  gameSessionId: string,
  { query, after, itemKeys }: StaffContractItemOptionsQuery,
) {
  const base = client.from("game_items")
    .select("public_key,canonical_key,name,status")
    .eq("game_session_id", gameSessionId);
  const exact = itemKeys.length > 0;
  let read = exact ? base.in("public_key", itemKeys) : base.eq("status", "active");
  if (after) read = read.gt("canonical_key", after);
  if (query) {
    // PostgREST aliases asterisks to SQL percent wildcards. Bound and escape
    // the other LIKE metacharacters for ordinary name searches.
    const pattern = query.replace(/[\\%_]/gu, "\\$&");
    read = read.ilike("name", `%${pattern}%`);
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
