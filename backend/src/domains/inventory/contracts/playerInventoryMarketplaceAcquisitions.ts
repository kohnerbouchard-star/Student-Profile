import type { InventoryAcquisitionCoverage } from "./playerInventoryAcquisitions.ts";

export const PLAYER_MARKETPLACE_ACQUISITIONS_LIMIT = 25;

export interface PlayerMarketplaceAcquisition {
  readonly receiptRef: string;
  readonly orderKey: string;
  readonly quantity: number;
  readonly receivedAt: string;
}

export interface PlayerInventoryMarketplaceAcquisitions {
  readonly ok: true;
  readonly coverage: InventoryAcquisitionCoverage;
  readonly receipts: readonly PlayerMarketplaceAcquisition[];
}
