import type { InventoryAcquisitionCoverage } from "./playerInventoryAcquisitions.ts";

export { isInventoryAcquisitionItemKey as isCraftingAcquisitionItemKey } from "./playerInventoryAcquisitions.ts";

export const PLAYER_CRAFTING_ACQUISITIONS_LIMIT = 25;

export interface PlayerCraftingAcquisition {
  readonly receiptRef: string;
  readonly jobKey: string;
  readonly quantity: number;
  readonly receivedAt: string;
}

export interface PlayerInventoryCraftingAcquisitions {
  readonly ok: true;
  readonly coverage: InventoryAcquisitionCoverage;
  readonly receipts: readonly PlayerCraftingAcquisition[];
}
