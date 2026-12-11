import type { EdgeSupabaseClient } from "../../../platform/supabase/edgeStaffSession.ts";
import type { GameSessionContractRecord } from "../contracts/contractRepositoryContracts.ts";
import type { PublicPlayerContractItemReferenceDto } from "../contracts/playerContractPublicListContracts.ts";

type Requirement = Extract<
  PublicPlayerContractItemReferenceDto,
  { relationship: "listed_requirement" }
>;

const LOOKUP_BATCH_SIZE = 100;
const MAX_DECLARATIONS = 1_000;
const MAX_CATALOG_KEYS = 1_000;
const MAX_REQUIREMENTS = 20;
const PUBLIC_KEY = /^itm_[0-9a-f]{32}$/u;
const CANONICAL_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/u;
const PRIVATE_ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/iu;

interface StoredItemRequirement {
  readonly itemKey: string;
  readonly quantity: number;
}

type CatalogItem = Omit<Requirement, "relationship" | "quantity">;

export interface PlayerContractRequirements {
  readonly references: readonly Requirement[];
  readonly complete: boolean;
}

export async function readPlayerContractRequirements(
  client: Pick<EdgeSupabaseClient, "from">,
  gameSessionId: string,
  contracts: readonly GameSessionContractRecord[],
): Promise<ReadonlyMap<string, PlayerContractRequirements>> {
  const scoped = new Map(
    contracts.filter((row) =>
      row.gameSessionId === gameSessionId &&
      row.completionMode === "manual_review"
    )
      .map((row) => [row.id, row.updatedAt]),
  );
  const declarationBatches = await Promise.all(
    lookupBatches(scoped.keys(), MAX_DECLARATIONS).map((ids) =>
      readDeclarations(client, gameSessionId, scoped, ids).catch(() =>
        new Map<string, readonly StoredItemRequirement[]>()
      )
    ),
  );
  const declarations = new Map(
    declarationBatches.flatMap((batch) => [...batch]),
  );
  // The route orders the visible Contracts newest first. Keep that priority
  // when the declaration or catalog fan-out reaches its bounded read budget.
  const itemKeys = new Set(
    [...scoped.keys()].flatMap((id) =>
      declarations.get(id)?.map(({ itemKey }) => itemKey) ?? []
    ),
  );
  const catalogBatches = await Promise.all(
    lookupBatches(itemKeys, MAX_CATALOG_KEYS).map((keys) =>
      readDeclaredCatalog(client, gameSessionId, keys).catch(() =>
        new Map<string, CatalogItem>()
      )
    ),
  );
  const catalog = new Map(catalogBatches.flatMap((batch) => [...batch]));
  return new Map([...declarations].map(([id, items]) => {
    const references: Requirement[] = items.map(({ itemKey, quantity }) => {
      const item = catalog.get(itemKey) ??
        { canonicalItemKey: null, itemName: null, availability: "unavailable" };
      return { relationship: "listed_requirement", quantity, ...item };
    });
    return [id, {
      references,
      complete: references.every(({ canonicalItemKey }) =>
        canonicalItemKey !== null
      ),
    }];
  }));
}

async function readDeclarations(
  client: Pick<EdgeSupabaseClient, "from">,
  gameSessionId: string,
  versions: ReadonlyMap<string, string>,
  ids: readonly string[],
): Promise<ReadonlyMap<string, readonly StoredItemRequirement[]>> {
  const response = await client.from("game_session_contracts")
    .select(
      "id,game_session_id,updated_at,completion_mode,manual_item_requirements",
    )
    .eq("game_session_id", gameSessionId).eq("completion_mode", "manual_review")
    .in("id", ids);
  if (response.error || !Array.isArray(response.data)) {
    throw new Error("Contract requirement declarations could not be read.");
  }
  const batch = new Set(ids);
  const declarations = new Map<string, readonly StoredItemRequirement[]>();
  const seen = new Set<string>();
  for (const value of response.data) {
    const row = object(value);
    const id = row.id;
    if (
      typeof id !== "string" || !batch.has(id) ||
      row.game_session_id !== gameSessionId
    ) continue;
    if (seen.has(id)) {
      declarations.delete(id);
      continue;
    }
    seen.add(id);
    if (
      row.completion_mode !== "manual_review" ||
      row.updated_at !== versions.get(id)
    ) continue;
    const items = readDeclaredItems(row.manual_item_requirements);
    if (items) declarations.set(id, items);
  }
  return declarations;
}

function lookupBatches(
  identifiers: Iterable<string>,
  maximum: number,
): readonly string[][] {
  const admitted = [...identifiers].slice(0, maximum);
  const batches: string[][] = [];
  for (let offset = 0; offset < admitted.length; offset += LOOKUP_BATCH_SIZE) {
    batches.push(admitted.slice(offset, offset + LOOKUP_BATCH_SIZE));
  }
  return batches;
}

async function readDeclaredCatalog(
  client: Pick<EdgeSupabaseClient, "from">,
  gameSessionId: string,
  keys: readonly string[],
): Promise<ReadonlyMap<string, CatalogItem>> {
  const catalog = new Map<string, CatalogItem>();
  const response = await client.from("game_items")
    .select("game_session_id,public_key,canonical_key,name,status")
    .eq("game_session_id", gameSessionId).in("public_key", keys);
  if (response.error || !Array.isArray(response.data)) {
    throw new Error("Declared Contract items could not be read.");
  }
  const batch = new Set(keys);
  const seen = new Set<string>();
  for (const value of response.data) {
    const row = object(value);
    const key = row.public_key;
    if (
      typeof key !== "string" || !batch.has(key) ||
      row.game_session_id !== gameSessionId
    ) continue;
    if (seen.has(key)) {
      catalog.delete(key);
      continue;
    }
    seen.add(key);
    if (
      row.status !== "active" && row.status !== "disabled" &&
      row.status !== "retired"
    ) continue;
    const canonicalKey = row.canonical_key;
    const name = typeof row.name === "string" ? row.name.trim() : "";
    if (
      typeof canonicalKey !== "string" || !CANONICAL_KEY.test(canonicalKey) ||
      PRIVATE_ID.test(canonicalKey) ||
      !name || Array.from(name).length > 160 || PRIVATE_ID.test(name)
    ) continue;
    catalog.set(key, {
      canonicalItemKey: canonicalKey,
      itemName: name,
      availability: row.status === "active" ? "active" : "unavailable",
    });
  }
  return catalog;
}

function readDeclaredItems(
  value: unknown,
): readonly StoredItemRequirement[] | null {
  if (!Array.isArray(value) || value.length > MAX_REQUIREMENTS) return null;
  const seen = new Set<string>();
  const result: StoredItemRequirement[] = [];
  for (const entry of value) {
    const { itemKey, quantity } = object(entry);
    if (
      typeof itemKey !== "string" || !PUBLIC_KEY.test(itemKey) ||
      seen.has(itemKey) ||
      typeof quantity !== "number" || !Number.isInteger(quantity) ||
      quantity < 1 || quantity > 2_147_483_647
    ) return null;
    seen.add(itemKey);
    result.push({ itemKey, quantity });
  }
  return result;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}
