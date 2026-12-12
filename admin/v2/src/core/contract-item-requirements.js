export const MAX_CONTRACT_ITEM_REQUIREMENTS = 20;
export const MAX_CONTRACT_ITEM_QUANTITY = 2_147_483_647;
const ITEM_KEY = /^itm_[0-9a-f]{32}$/;
const CATALOG_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/;
const STORE_KEY = /^[a-z0-9_-]{1,64}$/;
const PRIVATE_ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;
const PRIVATE_KEY = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function isContractItemQuantity(value) {
  return Number.isInteger(value) && value >= 1 && value <= MAX_CONTRACT_ITEM_QUANTITY;
}

function itemDeclarations(value, validItemKey) {
  if (!Array.isArray(value) || value.length > MAX_CONTRACT_ITEM_REQUIREMENTS) return null;
  const seen = new Set();
  const items = [];
  for (const entry of value) {
    if (typeof entry?.itemKey !== "string" || !validItemKey(entry.itemKey) || !isContractItemQuantity(entry.quantity) ||
      seen.has(entry.itemKey)) return null;
    seen.add(entry.itemKey);
    items.push(Object.freeze({ itemKey: entry.itemKey, quantity: entry.quantity }));
  }
  return Object.freeze(items);
}

function validStoreKey(value) {
  return STORE_KEY.test(value) && !PRIVATE_KEY.test(value);
}

export function readContractItemRequirements(value) {
  return itemDeclarations(value, (key) => ITEM_KEY.test(key));
}

export function readContractRewardItems(value) {
  return itemDeclarations(value, validStoreKey);
}

export function matchesContractRewardItems(expected, value) {
  const items = readContractRewardItems(value);
  return Array.isArray(expected) && items?.length === expected.length && items.every(({ itemKey, quantity }, index) =>
    expected[index]?.itemKey === itemKey && expected[index]?.quantity === quantity);
}

export function readContractItemOptions(value, purpose) {
  const { items, nextAfter } = value ?? {};
  const reward = purpose === "reward";
  const validCursor = (key) => reward ? validStoreKey(key) : CATALOG_KEY.test(key);
  if (!Array.isArray(items) || items.length > MAX_CONTRACT_ITEM_REQUIREMENTS ||
    (nextAfter !== null && (typeof nextAfter !== "string" || !validCursor(nextAfter)))) return null;
  const seen = new Set();
  const options = [];
  for (const entry of items) {
    if (typeof entry?.itemKey !== "string" || (reward ? !validStoreKey(entry.itemKey) : !ITEM_KEY.test(entry.itemKey)) ||
      typeof entry.catalogKey !== "string" || !validCursor(entry.catalogKey) || (reward && entry.catalogKey !== entry.itemKey) ||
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
