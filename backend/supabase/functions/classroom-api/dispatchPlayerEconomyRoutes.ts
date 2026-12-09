import { createServiceClient } from "./classroomClients.ts";
import { dispatchSharedPlayerEconomyRoutes } from "../_shared/dispatchPlayerEconomyRoutes.ts";

export function dispatchPlayerEconomyRoutes(
  request: Request,
  url: URL,
): Promise<Response | null> {
  return dispatchSharedPlayerEconomyRoutes(request, url, {
    createServiceClient,
    workforceCandidatesRateLimit: "businessWorkforce",
  });
}
