import type { EdgeSupabaseClient } from "../../../platform/supabase/edgeStaffSession.ts";
import type { GameSessionContractRecord } from "../contracts/contractRepositoryContracts.ts";
import type { PublicPlayerContractItemReferenceDto } from "../contracts/playerContractPublicListContracts.ts";
import { readPlayerContractRequirements } from "./supabasePlayerContractRequirements.ts";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const PRIVATE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const STORE_KEY = /^[a-z0-9_-]{1,64}$/u;
const ITEM_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/u;
const MAX_LOOKUP_ITEMS = 100;
const REWARD_STORE_ID_FIELDS = ["storeItemId", "itemUuid", "id"] as const;

export async function readPlayerContractItemReferences(
  client: Pick<EdgeSupabaseClient, "from">,
  gameSessionId: string,
  contracts: readonly GameSessionContractRecord[],
) {
  const [rewards, requirements] = await Promise.all([
    readPlayerContractRewards(client, gameSessionId, contracts),
    readPlayerContractRequirements(client, gameSessionId, contracts).catch(() => null),
  ]);
  return new Map(contracts.filter((contract) => contract.gameSessionId === gameSessionId).map((contract) => {
    const declared = requirements?.get(contract.id);
    return [contract.id, {
      references: [...(rewards.get(contract.id)?.references ?? []), ...(declared?.references ?? [])],
      listedRewardNames: rewards.get(contract.id)?.names,
      requirementCoverage: contract.completionMode !== "manual_review" || declared?.complete ? "available" as const : "unavailable" as const,
    }];
  }));
}

async function readPlayerContractRewards(
  client: Pick<EdgeSupabaseClient, "from">,
  gameSessionId: string,
  contracts: readonly GameSessionContractRecord[],
) {
  const candidates = new Map<string, (string | null)[]>();
  const ids = new Set<string>();
  for (const contract of contracts) {
    if (contract.gameSessionId !== gameSessionId) continue;
    const items = Array.isArray(contract.rewardPayload.items)
      ? contract.rewardPayload.items.map(listedRewardStoreId)
      : [];
    for (const id of items) {
      if (!id) continue;
      ids.add(id);
      if (ids.size > MAX_LOOKUP_ITEMS) throw new Error("Contract item reference read exceeds the supported limit.");
    }
    candidates.set(contract.id, items);
  }

  const references = new Map<string, {
    readonly reference: PublicPlayerContractItemReferenceDto;
    readonly name: string;
  }>();
  if (ids.size) {
    const response = await client.from("store_items")
      .select(
        "id,game_session_id,game_item_id,item_key,name,status,visibility,game_item:game_items!store_items_game_item_scope_fk!inner(id,game_session_id,canonical_key,status)",
      )
      .eq("game_session_id", gameSessionId)
      .eq("status", "active")
      .eq("visibility", "visible")
      .eq("game_item.game_session_id", gameSessionId)
      .eq("game_item.status", "active")
      .in("id", [...ids]);
    if (response.error || !Array.isArray(response.data)) {
      throw new Error("Contract item references could not be read.");
    }
    const seen = new Set<string>();
    for (const value of response.data) {
      const row = record(value);
      const item = record(row.game_item);
      const id = row.id;
      if (
        row.game_session_id !== gameSessionId || typeof id !== "string" ||
        !ids.has(id)
      ) continue;
      if (seen.has(id)) {
        throw new Error("Contract item reference is ambiguous.");
      }
      seen.add(id);
      if (
        row.status !== "active" || row.visibility !== "visible" ||
        item.status !== "active" ||
        item.game_session_id !== gameSessionId ||
        typeof row.game_item_id !== "string" ||
        item.id !== row.game_item_id || !UUID.test(row.game_item_id)
      ) continue;
      if (
        !publicKey(row.item_key, STORE_KEY) ||
        !publicKey(item.canonical_key, ITEM_KEY)
      ) continue;
      const name = typeof row.name === "string" ? row.name.trim() : "";
      references.set(id, {
        reference: { relationship: "listed_reward", canonicalItemKey: item.canonical_key, storeItemKey: row.item_key },
        name: name && Array.from(name).length <= 160 && !PRIVATE_ID.test(name) ? name : "",
      });
    }
  }

  return new Map([...candidates].map(([contractId, storeIds]) => {
    const names = new Map<number, string>();
    const unique = new Map<string, PublicPlayerContractItemReferenceDto>();
    storeIds.forEach((id, index) => {
      if (!id) return;
      const approved = references.get(id);
      if (!approved) return;
      unique.set(id, approved.reference);
      if (approved.name) names.set(index, approved.name);
    });
    return [contractId, { names, references: [...unique.values()] }];
  }));
}

function listedRewardStoreId(value: unknown): string | null {
  const item = record(value);
  const quantity = item.quantity;
  if (
    (typeof quantity !== "number" && typeof quantity !== "string") ||
    !/^\d+$/u.test(String(quantity)) || Number(quantity) < 1 ||
    Number(quantity) > 2_147_483_647
  ) return null;
  const ids = REWARD_STORE_ID_FIELDS.map((field) => item[field]).filter((id) =>
    id !== undefined && id !== null && id !== ""
  );
  const [id] = ids;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (
    ids.some((candidate) =>
      typeof candidate !== "string" ||
      candidate.toLowerCase() !== id.toLowerCase()
    )
  ) return null;
  return id.toLowerCase();
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function publicKey(value: unknown, pattern: RegExp): value is string {
  return typeof value === "string" && pattern.test(value) &&
    !PRIVATE_ID.test(value);
}
