import { isRouteEnabled } from "../../api/capabilities.js";
import { parsePlayerInstant } from "../../core/date-time.js";
import { isPublicInventoryItemId } from "./inventory-inspection.js";

const RECEIPT = /^receipt_[0-9a-f]{32}$/u;

export function canReadInventoryRecipes(data, item) {
  return isPublicInventoryItemId(item?.canonicalItemKey)
    && isRouteEnabled(data?.capabilities, "crafting") && data.capabilities?.endpointKeys?.crafting === true;
}

export function canReadStoreAcquisitions(data, item) {
  return isPublicInventoryItemId(item?.sourceStoreItemKey)
    && isRouteEnabled(data?.capabilities, "store") && data.capabilities?.endpointKeys?.storePurchase === true;
}

export function readRelatedRecipes(crafting, canonicalItemKey) {
  if (!Array.isArray(crafting?.recipes) || !isPublicInventoryItemId(canonicalItemKey)) return null;
  const recipeCounts = new Map();
  for (const recipe of crafting.recipes) {
    if (recipe?.recipeKey) recipeCounts.set(recipe.recipeKey, (recipeCounts.get(recipe.recipeKey) || 0) + 1);
  }
  return crafting.recipes.flatMap((recipe) => {
    if (!isPublicInventoryItemId(recipe?.recipeKey) || recipe.id !== recipe.recipeKey
      || recipeCounts.get(recipe.recipeKey) !== 1 || typeof recipe.name !== "string" || !recipe.name.trim()) return [];
    const input = Array.isArray(recipe.ingredients) && recipe.ingredients.some((line) => line?.itemKey === canonicalItemKey);
    const output = Array.isArray(recipe.outputs) && recipe.outputs.some((line) => line?.itemKey === canonicalItemKey);
    return input || output ? [{ recipeKey: recipe.recipeKey, name: recipe.name, input, output }] : [];
  });
}

export function readStoreAcquisitions(response, storeItemKey) {
  if (response?.ok !== true || !Array.isArray(response.purchases)
    || response.purchases.length > 25 || !isPublicInventoryItemId(storeItemKey)) return null;
  const receipts = response.purchases.filter((entry) => entry?.itemKey === storeItemKey && entry.status === "COMPLETED");
  const seen = new Set();
  for (const receipt of receipts) {
    if (typeof receipt.receiptKey !== "string" || receipt.receiptKey.length !== 40 || !RECEIPT.test(receipt.receiptKey)
      || seen.has(receipt.receiptKey) || !Number.isSafeInteger(receipt.quantity) || receipt.quantity < 1
      || !Number.isFinite(parsePlayerInstant(receipt.createdAt))) return null;
    seen.add(receipt.receiptKey);
  }
  return receipts.map(({ receiptKey, quantity, createdAt }) => ({ receiptKey, quantity, purchasedAt: createdAt }));
}

export function canReadInventoryStore(data, item) {
  return isPublicInventoryItemId(item?.sourceStoreItemKey) && isPublicInventoryItemId(item?.canonicalItemKey)
    && isRouteEnabled(data?.capabilities, "store") && data.capabilities?.endpointKeys?.store === true;
}

export function readStoreListing(directory, holding) {
  const { sourceStoreItemKey, canonicalItemKey } = holding;
  const coverage = directory?.listingCoverage;
  if (!Array.isArray(coverage?.ambiguousKeys) || !Array.isArray(directory.items) || !isPublicInventoryItemId(sourceStoreItemKey)
    || !isPublicInventoryItemId(canonicalItemKey) || coverage.ambiguousKeys.includes(sourceStoreItemKey)) {
    return { status: "unavailable" };
  }
  const matches = directory.items.filter((item) => item.storeItemKey === sourceStoreItemKey);
  if (matches.length === 0) return { status: coverage.partial ? "partial" : "missing" };
  const [item] = matches;
  if (matches.length !== 1 || (item.catalogItemKey && item.canonicalItemKey !== canonicalItemKey)) {
    return { status: "unavailable" };
  }
  return { status: "ready", item, catalogPartial: coverage.partial || !item.catalogItemKey };
}


export function canReadInventoryContracts(data, item) {
  return isPublicInventoryItemId(item?.canonicalItemKey)
    && isRouteEnabled(data?.capabilities, "contracts") && data.capabilities?.endpointKeys?.contracts === true;
}

export function readRelatedContracts(contracts, item) {
  if (!Array.isArray(contracts?.items) || !isPublicInventoryItemId(item.canonicalItemKey)) {
    return { status: "unavailable", items: [] };
  }
  const counts = new Map();
  for (const { id } of contracts.items) counts.set(id, (counts.get(id) || 0) + 1);
  const items = contracts.items.flatMap(({ id, title, itemReferences }) => {
    if (counts.get(id) !== 1 || !itemReferences?.some((entry) =>
      entry.relationship === "listed_reward" && entry.canonicalItemKey === item.canonicalItemKey)) return [];
    return [{ contractKey: id, title, relationship: "listed_reward" }];
  });
  const incomplete = contracts.itemReferenceCoverage !== true || [...counts.values()].some((count) => count !== 1);
  return { status: items.length || !incomplete ? "ready" : "unavailable", items, incomplete };
}
