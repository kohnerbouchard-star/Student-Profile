import type { PlayerRequestApplicationContext } from "../../players/index.ts";
import {
  readPlayerCraftingAcquisitions,
  type PlayerCraftingAcquisitionReadClient,
} from "../infrastructure/supabasePlayerCraftingAcquisitions.ts";
import {
  handlePlayerInventoryAcquisitionRead,
  type InventoryAcquisitionHttpDependencies,
} from "./playerInventoryAcquisitionReadHttp.ts";

export function handlePlayerInventoryCraftingAcquisitionsRequest(
  request: Request,
  dependencies: InventoryAcquisitionHttpDependencies,
  applicationContext?: PlayerRequestApplicationContext,
): Promise<Response> {
  return handlePlayerInventoryAcquisitionRead(request, dependencies, {
    invalidCode: "invalid_player_crafting_acquisitions_request",
    invalidMessage: "Choose an owned Inventory item to load its recorded Crafting outputs.",
    methodMessage: "Use GET to load recorded Crafting outputs.",
    unavailableCode: "player_crafting_acquisitions_unavailable",
    unavailableMessage: "Recorded Crafting outputs could not be loaded.",
    readEvidence: (client, scope) => readPlayerCraftingAcquisitions(client as unknown as PlayerCraftingAcquisitionReadClient, scope),
  }, applicationContext);
}
