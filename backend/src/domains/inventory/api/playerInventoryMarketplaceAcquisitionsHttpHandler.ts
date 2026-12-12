import type { PlayerRequestApplicationContext } from "../../players/index.ts";
import {
  readPlayerMarketplaceAcquisitions,
  type PlayerMarketplaceAcquisitionReadClient,
} from "../infrastructure/supabasePlayerMarketplaceAcquisitions.ts";
import {
  handlePlayerInventoryAcquisitionRead,
  type InventoryAcquisitionHttpDependencies,
} from "./playerInventoryAcquisitionReadHttp.ts";

export function handlePlayerInventoryMarketplaceAcquisitionsRequest(
  request: Request,
  dependencies: InventoryAcquisitionHttpDependencies,
  applicationContext?: PlayerRequestApplicationContext,
): Promise<Response> {
  return handlePlayerInventoryAcquisitionRead(request, dependencies, {
    invalidCode: "invalid_player_marketplace_acquisitions_request",
    invalidMessage: "Choose an owned Inventory item to load its recorded Marketplace purchases.",
    methodMessage: "Use GET to load recorded Marketplace purchases.",
    unavailableCode: "player_marketplace_acquisitions_unavailable",
    unavailableMessage: "Recorded Marketplace purchases could not be loaded.",
    readEvidence: (client, scope) => readPlayerMarketplaceAcquisitions(client as unknown as PlayerMarketplaceAcquisitionReadClient, scope),
  }, applicationContext);
}
