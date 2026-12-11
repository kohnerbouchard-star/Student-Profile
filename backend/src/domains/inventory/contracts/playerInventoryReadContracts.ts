import type { PlayerInventoryApplicationContext } from "./playerInventoryApplicationContext.ts";

export type PlayerInventoryRoute =
  | { readonly kind: "inventory" }
  | { readonly kind: "malformed" };

export interface PlayerInventoryReadInput {
  readonly applicationContext: PlayerInventoryApplicationContext;
  readonly effectiveAt: string;
}

export interface PlayerInventoryRecord {
  readonly internalHoldingUuid: string;
  readonly internalGameItemUuid: string;
  /** Optional acquisition provenance. Ownership does not depend on a Store offer. */
  readonly internalStoreItemUuid: string | null;
  readonly gameId: string;
  readonly playerUuid: string;
  /** Existing Store public key when provenance exists; otherwise the canonical game-item key. */
  readonly itemKey: string;
  /** Canonical game-item key used by recipe ingredients and outputs. */
  readonly canonicalItemKey: string;
  /** Public key of the class Store row recorded on this holding, when present. */
  readonly sourceStoreItemKey: string | null;
  readonly name: string;
  readonly description: string | null;
  readonly category: string;
  readonly unitValue: number;
  readonly currencyCode: string;
  readonly itemStatus: "active" | "disabled" | "archived";
  /** Store visibility is preserved for Store-acquired items; Store-less owned outputs remain visible. */
  readonly itemVisibility: "visible" | "hidden";
  /** True only when the canonical item definition exposes an enabled automatic effect. */
  readonly usable: boolean;
  /** Manual redemption is opt-in on the canonical game item and never inferred from ownership. */
  readonly redemptionMode?: "teacher_approval" | null;
  readonly quantityOwned: number;
  readonly quantityReserved: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PlayerInventoryRepositoryResult {
  readonly gameId: string;
  readonly playerUuid: string;
  readonly records: readonly PlayerInventoryRecord[];
}

export interface PlayerInventoryReadRepository {
  readInventory(input: {
    readonly applicationContext: PlayerInventoryApplicationContext;
    readonly limit: number;
  }): Promise<PlayerInventoryRepositoryResult>;
}

export interface PlayerInventoryItemDto {
  /** Existing Store public key when provenance exists; otherwise the canonical key. Internal UUIDs are never serialized. */
  readonly id: string;
  /** Compatibility alias retained for the Player Terminal read model and existing Store-key mutations. */
  readonly storeItemId: string;
  readonly itemKey: string;
  /** Canonical game-item key used by recipe ingredients and outputs. */
  readonly canonicalItemKey: string;
  /** Public key of the class Store row recorded on this holding, when present. */
  readonly sourceStoreItemKey: string | null;
  readonly name: string;
  readonly description: string | null;
  readonly category: string;
  readonly quantityOwned: number;
  readonly quantityReserved: number;
  readonly quantityAvailable: number;
  readonly unitValue: number;
  readonly totalOwnedValue: number;
  readonly currencyCode: string;
  readonly itemStatus: "active" | "disabled" | "archived";
  readonly itemVisibility: "player" | "hidden";
  readonly availableActions: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PlayerInventoryValueSummaryDto {
  readonly currencyCode: string;
  readonly totalOwnedValue: number;
}

export interface PlayerInventoryReadResponseBody {
  readonly ok: true;
  readonly generatedAt: string;
  readonly availability: "available";
  readonly capacity: null;
  readonly categories: readonly string[];
  readonly summary: {
    readonly itemTypes: number;
    readonly quantityOwned: number;
    readonly quantityReserved: number;
    readonly quantityAvailable: number;
    readonly values: readonly PlayerInventoryValueSummaryDto[];
  };
  readonly items: readonly PlayerInventoryItemDto[];
  readonly emptyState: {
    readonly reason: "inventory_empty";
  } | null;
}

export class PlayerInventoryReadError extends Error {
  constructor(
    readonly code:
      | "invalid_player_inventory_request"
      | "player_inventory_scope_violation"
      | "player_inventory_service_unavailable",
    message: string,
    readonly status: number,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "PlayerInventoryReadError";
  }
}

export class PlayerInventoryReadPersistenceError extends Error {
  constructor(
    readonly code:
      | "player_inventory_schema_not_applied"
      | "player_inventory_read_failed"
      | "player_inventory_metadata_missing",
    message: string,
  ) {
    super(message);
    this.name = "PlayerInventoryReadPersistenceError";
  }
}
