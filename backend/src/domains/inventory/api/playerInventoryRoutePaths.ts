import { readPlayerApiRouteSegments } from "../../../platform/supabase/playerApiRouteSegments.ts";
import type { PlayerInventoryRoute } from "../contracts/playerInventoryReadContracts.ts";

export function readPlayerInventoryRoutePath(
  pathname: string,
): PlayerInventoryRoute | null {
  const routeSegments = readPlayerApiRouteSegments(pathname);

  if (!routeSegments) {
    return null;
  }

  if (
    routeSegments.length === 3 &&
    routeSegments[0] === "players" &&
    routeSegments[1] === "me" &&
    routeSegments[2] === "inventory"
  ) {
    return { kind: "inventory" };
  }

  if (
    routeSegments.length > 3 &&
    routeSegments[0] === "players" &&
    routeSegments[1] === "me" &&
    routeSegments[2] === "inventory"
  ) {
    return { kind: "malformed" };
  }

  return null;
}

export function isPlayerInventoryCraftingAcquisitionsPath(pathname: string): boolean {
  return matchesInventoryRead(pathname, "crafting-acquisitions");
}

export function isPlayerInventoryMarketplaceAcquisitionsPath(pathname: string): boolean {
  return matchesInventoryRead(pathname, "marketplace-acquisitions");
}

function matchesInventoryRead(pathname: string, child: string): boolean {
  const segments = readPlayerApiRouteSegments(pathname);
  return segments?.length === 4 && segments[0] === "players" && segments[1] === "me" &&
    segments[2] === "inventory" && segments[3] === child;
}
