import {
  type PlayerInventoryReadRepository,
  PlayerInventoryReadPersistenceError,
  type PlayerInventoryRecord,
} from "../contracts/playerInventoryReadContracts.ts";
import { PlayerInventoryReadService } from "./playerInventoryReadService.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const GAME = "00000000-0000-4000-8000-000000000001";
const PLAYER = "00000000-0000-4000-8000-000000000021";
const NOW = "2026-08-06T07:00:00.000Z";
const APPLICATION_CONTEXT = Object.freeze({
  gameSessionId: GAME,
  actor: Object.freeze({
    kind: "player" as const,
    playerUuid: PLAYER,
    playerSessionId: "00000000-0000-4000-8000-000000000011",
  }),
  role: "player" as const,
  permissions: Object.freeze(["own_player"] as const),
  requestId: "request-player-inventory-service-001",
});

Deno.test("inventory service returns deterministic canonical-item summaries without leaking UUIDs", async () => {
  const receivedContexts: unknown[] = [];
  const service = new PlayerInventoryReadService(repository([
    record({
      holdingUuid: "00000000-0000-4000-8000-000000000101",
      gameItemUuid: "00000000-0000-4000-8000-000000000151",
      storeItemUuid: "00000000-0000-4000-8000-000000000201",
      itemKey: "field-permit",
      canonicalItemKey: "field_permit",
      category: "authorization",
      owned: 2,
      reserved: 1,
      unitValue: 12.5,
      currencyCode: "NRC",
      usable: true,
    }),
    record({
      holdingUuid: "00000000-0000-4000-8000-000000000102",
      gameItemUuid: "00000000-0000-4000-8000-000000000152",
      storeItemUuid: null,
      itemKey: "data-chip",
      category: "material",
      owned: 3,
      reserved: 0,
      unitValue: 4,
      currencyCode: "ECO",
      usable: false,
    }),
  ], receivedContexts));

  const body = await service.readInventory({
    applicationContext: APPLICATION_CONTEXT,
    effectiveAt: NOW,
  });

  assertSame(receivedContexts[0], APPLICATION_CONTEXT);
  assertEquals(body.items.map((item) => item.id), ["field-permit", "data-chip"]);
  assertEquals(body.items[0]?.canonicalItemKey, "field_permit");
  assertEquals(body.items[0]?.sourceStoreItemKey, "field-permit");
  assertEquals(body.items[0].quantityAvailable, 1);
  assertEquals(body.items[0].storeItemId, "field-permit");
  assertEquals(body.items[0].availableActions, ["inventory.use"]);
  assertEquals(body.items[0].itemVisibility, "player");
  assertEquals(body.items[1].availableActions, []);
  assertEquals(body.summary, {
    itemTypes: 2,
    quantityOwned: 5,
    quantityReserved: 1,
    quantityAvailable: 4,
    values: [
      { currencyCode: "ECO", totalOwnedValue: 12 },
      { currencyCode: "NRC", totalOwnedValue: 25 },
    ],
  });
  assertEquals(body.categories, ["authorization", "material"]);
  assertEquals(body.emptyState, null);
  assertNoUuid(JSON.stringify(body));
});

Deno.test("inventory service shows owned crafted outputs independently of Store provenance", async () => {
  const body = await new PlayerInventoryReadService(repository([
    record({
      storeItemUuid: null,
      itemKey: "field-repair-kit",
      category: "consumable",
      owned: 1,
      usable: true,
    }),
  ])).readInventory({
    applicationContext: APPLICATION_CONTEXT,
    effectiveAt: NOW,
  });

  assertEquals(body.items[0]?.id, "field-repair-kit");
  assertEquals(body.items[0]?.storeItemId, "field-repair-kit");
  assertEquals(body.items[0]?.canonicalItemKey, "field-repair-kit");
  assertEquals(body.items[0]?.sourceStoreItemKey, null);
  assertEquals(body.items[0]?.availableActions, ["inventory.use"]);
});

Deno.test("inventory service distinguishes empty inventory from persistence unavailability", async () => {
  const empty = await new PlayerInventoryReadService(repository([])).readInventory({
    applicationContext: APPLICATION_CONTEXT,
    effectiveAt: NOW,
  });
  assertEquals(empty.items, []);
  assertEquals(empty.emptyState, { reason: "inventory_empty" });

  const unavailable = new PlayerInventoryReadService({
    readInventory: () => Promise.reject(
      new PlayerInventoryReadPersistenceError(
        "player_inventory_read_failed",
        "read failed",
      ),
    ),
  });
  await assertRejects(
    () => unavailable.readInventory({
      applicationContext: APPLICATION_CONTEXT,
      effectiveAt: NOW,
    }),
    "player_inventory_service_unavailable",
  );
});

Deno.test("inventory service rejects cross-scope, duplicate canonical public IDs, and invalid reservations", async () => {
  const otherGame = "00000000-0000-4000-8000-000000000002";
  await assertRejects(
    () => new PlayerInventoryReadService({
      readInventory: () => Promise.resolve({
        gameId: otherGame,
        playerUuid: PLAYER,
        records: [],
      }),
    }).readInventory({
      applicationContext: APPLICATION_CONTEXT,
      effectiveAt: NOW,
    }),
    "player_inventory_scope_violation",
  );

  const duplicate = record({
    holdingUuid: "00000000-0000-4000-8000-000000000103",
    gameItemUuid: "00000000-0000-4000-8000-000000000153",
    storeItemUuid: null,
    itemKey: "data-chip",
  });
  await assertRejects(
    () => new PlayerInventoryReadService(repository([
      record({ itemKey: "data-chip" }),
      duplicate,
    ])).readInventory({
      applicationContext: APPLICATION_CONTEXT,
      effectiveAt: NOW,
    }),
    "player_inventory_scope_violation",
  );

  await assertRejects(
    () => new PlayerInventoryReadService(repository([
      record({ owned: 1, reserved: 2 }),
    ])).readInventory({
      applicationContext: APPLICATION_CONTEXT,
      effectiveAt: NOW,
    }),
    "player_inventory_scope_violation",
  );
});

Deno.test("inventory service fails closed above the 200-holding maximum", async () => {
  const records = Array.from({ length: 201 }, (_value, index) => record({
    holdingUuid: scopedUuid(index + 1000),
    gameItemUuid: scopedUuid(index + 2000),
    storeItemUuid: null,
    itemKey: `item-${index}`,
  }));

  await assertRejects(
    () => new PlayerInventoryReadService(repository(records)).readInventory({
      applicationContext: APPLICATION_CONTEXT,
      effectiveAt: NOW,
    }),
    "player_inventory_scope_violation",
  );
});

function repository(
  records: readonly PlayerInventoryRecord[],
  receivedContexts: unknown[] = [],
): PlayerInventoryReadRepository {
  return {
    readInventory: (input) => {
      receivedContexts.push(input.applicationContext);
      return Promise.resolve({
        gameId: input.applicationContext.gameSessionId,
        playerUuid: input.applicationContext.actor.playerUuid,
        records,
      });
    },
  };
}

function record(options: {
  readonly holdingUuid?: string;
  readonly gameItemUuid?: string;
  readonly storeItemUuid?: string | null;
  readonly itemKey?: string;
  readonly canonicalItemKey?: string;
  readonly category?: string;
  readonly owned?: number;
  readonly reserved?: number;
  readonly unitValue?: number;
  readonly currencyCode?: string;
  readonly usable?: boolean;
} = {}): PlayerInventoryRecord {
  return {
    internalHoldingUuid: options.holdingUuid ?? "00000000-0000-4000-8000-000000000100",
    internalGameItemUuid: options.gameItemUuid ?? "00000000-0000-4000-8000-000000000150",
    internalStoreItemUuid: options.storeItemUuid === undefined
      ? "00000000-0000-4000-8000-000000000200"
      : options.storeItemUuid,
    gameId: GAME,
    playerUuid: PLAYER,
    itemKey: options.itemKey ?? "energy-cell-pack",
    canonicalItemKey: options.canonicalItemKey ?? options.itemKey ?? "energy-cell-pack",
    sourceStoreItemKey: options.storeItemUuid === null ? null : options.itemKey ?? "energy-cell-pack",
    name: "Energy Cell Pack",
    description: "Inventory item",
    category: options.category ?? "consumable",
    unitValue: options.unitValue ?? 5,
    currencyCode: options.currencyCode ?? "ECO",
    itemStatus: "active",
    itemVisibility: "visible",
    usable: options.usable ?? false,
    quantityOwned: options.owned ?? 2,
    quantityReserved: options.reserved ?? 0,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function scopedUuid(value: number): string {
  return `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
}

async function assertRejects(
  run: () => Promise<unknown>,
  code: string,
): Promise<void> {
  try {
    await run();
  } catch (error) {
    if ((error as { code?: string }).code === code) return;
    throw error;
  }
  throw new Error(`Expected ${code}.`);
}

function assertNoUuid(value: string): void {
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(value)) {
    throw new Error(`UUID leaked into browser response: ${value}`);
  }
}

function assertSame(actual: unknown, expected: unknown): void {
  if (actual !== expected) throw new Error("Expected the same object reference.");
}

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Assertion failed. Actual: ${JSON.stringify(actual)} Expected: ${JSON.stringify(expected)}`,
    );
  }
}
