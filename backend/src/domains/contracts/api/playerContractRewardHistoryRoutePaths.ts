import { readPlayerApiRouteSegments } from "../../../platform/supabase/playerApiRouteSegments.ts";

export function readPlayerContractRewardHistoryRoutePath(
  pathname: string,
): { readonly kind: "contractRewardHistory" } | null {
  const segments = readPlayerApiRouteSegments(pathname);
  return segments?.length === 4 && segments[0] === "players" &&
      segments[1] === "me" && segments[2] === "contracts" &&
      segments[3] === "item-rewards"
    ? { kind: "contractRewardHistory" }
    : null;
}
