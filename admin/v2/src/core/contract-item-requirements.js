export const MAX_CONTRACT_ITEM_REQUIREMENTS = 20;
export const MAX_CONTRACT_ITEM_QUANTITY = 2_147_483_647;
const ITEM_KEY = /^itm_[0-9a-f]{32}$/;
const CATALOG_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/;
const PRIVATE_ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;

export function isContractItemQuantity(value) {
  return Number.isInteger(value) && value >= 1 && value <= MAX_CONTRACT_ITEM_QUANTITY;
}

export function readContractItemRequirements(value) {
  if (!Array.isArray(value) || value.length > MAX_CONTRACT_ITEM_REQUIREMENTS) return null;
  const seen = new Set();
  const items = [];
  for (const entry of value) {
    if (typeof entry?.itemKey !== "string" || !ITEM_KEY.test(entry.itemKey) || !isContractItemQuantity(entry.quantity) ||
      seen.has(entry.itemKey)) return null;
    seen.add(entry.itemKey);
    items.push(Object.freeze({ itemKey: entry.itemKey, quantity: entry.quantity }));
  }
  return Object.freeze(items);
}

export function readContractItemOptions(value) {
  const { items, nextAfter } = value ?? {};
  if (!Array.isArray(items) || items.length > MAX_CONTRACT_ITEM_REQUIREMENTS ||
    (nextAfter !== null && (typeof nextAfter !== "string" || !CATALOG_KEY.test(nextAfter)))) return null;
  const seen = new Set();
  const options = [];
  for (const entry of items) {
    if (typeof entry?.itemKey !== "string" || !ITEM_KEY.test(entry.itemKey) ||
      typeof entry.catalogKey !== "string" || !CATALOG_KEY.test(entry.catalogKey) ||
      seen.has(entry.itemKey) || typeof entry.name !== "string" ||
      typeof entry.available !== "boolean") return null;
    seen.add(entry.itemKey);
    options.push({
      itemKey: entry.itemKey,
      catalogKey: entry.catalogKey,
      name: entry.name.replace(PRIVATE_ID, "").trim().slice(0, 160) || "Unnamed item",
      available: entry.available,
    });
  }
  return { items: options, nextAfter };
}
