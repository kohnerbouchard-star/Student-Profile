import { ApiRequestError } from "./errors.js";

function resolveInventoryAcquisitions({ params = {} }, endpointKey, historyPath) {
  const { canonicalItemKey } = params;
  if (typeof canonicalItemKey !== "string" || !/^[a-z0-9][a-z0-9._-]{0,159}$/u.test(canonicalItemKey)) {
    throw new ApiRequestError("A valid Inventory item is required.", {
      body: { code: "inventory_item_key_invalid", endpointKey },
    });
  }
  const query = new URLSearchParams({ canonicalItemKey });
  return { method: "GET", path: `/players/me/inventory/${historyPath}?${query}` };
}

export const INVENTORY_ACQUISITION_ROUTE_BUILDERS = {
  inventoryCraftingAcquisitions: (request) => resolveInventoryAcquisitions(request, "inventoryCraftingAcquisitions", "crafting-acquisitions"),
  inventoryMarketplaceAcquisitions: (request) => resolveInventoryAcquisitions(request, "inventoryMarketplaceAcquisitions", "marketplace-acquisitions"),
};
