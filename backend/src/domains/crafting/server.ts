import { dispatchRateLimitedReviewedPlayerRequest } from "../../security/playerRateLimitDispatch.ts";
import {
  handleCraftingBridgeRequest,
  type PlayerCraftingInventoryBridgeDependencies,
} from "./api/playerCraftingInventoryBridge.ts";
import { readPlayerCraftingRoutePath } from "./api/playerCraftingRoutePaths.ts";

export { handleCraftingBridgeRequest };
export type { PlayerCraftingInventoryBridgeDependencies };

export function dispatchPlayerCraftingRoute(
  request: Request,
  pathname: string,
  dependencies: PlayerCraftingInventoryBridgeDependencies,
): Promise<Response> | null {
  const route = readPlayerCraftingRoutePath(pathname);
  if (!route) return null;

  // The original Inventory mount accounts for GETs before Crafting and checks
  // browser response privacy for every method, including writes.
  return dispatchRateLimitedReviewedPlayerRequest(
    request,
    "inventory",
    () => handleCraftingBridgeRequest(request, route, dependencies),
    {
      createServiceClient: dependencies.createServiceClient,
      readEnvironment: dependencies.readSupabaseEnv,
    },
  );
}
