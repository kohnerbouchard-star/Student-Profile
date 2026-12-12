import { ApiRequestError } from "./errors.js";

export function resolveInventoryCraftingAcquisitions({ params = {} }) {
  const { canonicalItemKey } = params;
  if (typeof canonicalItemKey !== "string" || !/^[a-z0-9][a-z0-9._-]{0,159}$/u.test(canonicalItemKey)) {
    throw new ApiRequestError("A valid Inventory item is required.", {
      body: { code: "inventory_item_key_invalid", endpointKey: "inventoryCraftingAcquisitions" },
    });
  }
  const query = new URLSearchParams({ canonicalItemKey });
  return { method: "GET", path: `/players/me/inventory/crafting-acquisitions?${query}` };
}
