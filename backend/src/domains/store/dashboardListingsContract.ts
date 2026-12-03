import type { StoreItemDto } from "./contracts/storeCatalogContracts.ts";

export interface DashboardStoreListingsReadQuery {
  read(gameSessionId: string): Promise<readonly StoreItemDto[]>;
}

export class DashboardStoreListingsReadError extends Error {
  constructor() {
    super("Dashboard Store listings could not be loaded.");
    this.name = "DashboardStoreListingsReadError";
  }
}
