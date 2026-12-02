import type { EdgeSupabaseClient } from "../../platform/supabase/edgeStaffSession.ts";
import type { DashboardStoreListingsReadQuery } from "./dashboardListingsContract.ts";
import { SupabaseDashboardStoreListingsReadQuery } from "./infrastructure/supabaseDashboardStoreListingsReadQuery.ts";

export type { StoreItemDto } from "./contracts/storeCatalogContracts.ts";
export { DashboardStoreListingsReadError } from "./dashboardListingsContract.ts";
export type { DashboardStoreListingsReadQuery } from "./dashboardListingsContract.ts";

export function createDashboardStoreListingsReadQuery(
  client: Pick<EdgeSupabaseClient, "from">,
): DashboardStoreListingsReadQuery {
  const query = new SupabaseDashboardStoreListingsReadQuery(client);
  return { read: (gameSessionId) => query.read(gameSessionId) };
}
