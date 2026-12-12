import type { EdgeSupabaseClient } from "../../../platform/supabase/edgeStaffSession.ts";
import type { PlayerRequestApplicationContext } from "../../players/index.ts";
import { handlePlayerInventoryMarketplaceAcquisitionsRequest } from "./playerInventoryMarketplaceAcquisitionsHttpHandler.ts";
import { isPlayerInventoryMarketplaceAcquisitionsPath } from "./playerInventoryRoutePaths.ts";

declare const Deno: { test(name: string, run: () => void | Promise<void>): void };

const uuid = (n: number) => "15000100-0000-4000-8000-" + String(n).padStart(12, "0");
const publicKey = (prefix: string, n: number) => prefix + n.toString(16).padStart(32, "0");
const [gameId, playerUuid, accountId, itemId, partyId] = [1, 2, 3, 4, 5].map(uuid);
const canonicalItemKey = "workshop-material";
const receivedAt = "2026-12-11T02:15:00.123456+00:00";
const postedAt = "2026-12-11T02:15:00.099999+00:00";
const path = "/players/me/inventory/marketplace-acquisitions";
const unavailable = { ok: true, coverage: "unavailable", receipts: [] };

function sale(n: number) {
  const transactionId = uuid(100 + n);
  const orderId = uuid(200 + n);
  const orderKey = publicKey("ord_", n);
  const receiptRef = publicKey("itx_", n);
  const reservationId = uuid(300 + n);
  const reservationKey = publicKey("mpr_", n);
  const quantity = 19;
  return {
    line: {
      id: uuid(400 + n), game_session_id: gameId, transaction_id: transactionId, inventory_account_id: accountId,
      game_item_id: itemId, quantity_delta: "19.000", reservation_delta: "0.000",
      credit: {
        id: transactionId, game_session_id: gameId, public_key: receiptRef, transaction_type: "transfer",
        source_domain: "marketplace", source_action: "marketplace_funded_settlement", source_id: orderId,
        status: "committed", committed_at: postedAt, idempotency_key: "marketplace-funding:" + reservationKey,
        metadata: { orderKey, reservationKey },
      },
    },
    order: {
      id: orderId, game_session_id: gameId, buyer_player_id: playerUuid, game_item_id: itemId, public_id: orderKey, quantity,
      completed_at: receivedAt, status: "completed", funding_receipt_id: uuid(500 + n), reservation_id: reservationId,
      reservation: {
        id: reservationId, game_session_id: gameId, buyer_player_id: playerUuid, game_item_id: itemId,
        public_id: reservationKey, quantity,
      },
    },
    receipt: { receiptRef, orderKey, quantity, receivedAt },
  };
}

function rows(sales = [sale(1)]) {
  return {
    inventory_holdings: [{
      game_session_id: gameId, player_id: playerUuid, game_item_id: itemId,
      inventory_account_id: accountId, quantity_owned: 4,
      item: { id: itemId, game_session_id: gameId, canonical_key: canonicalItemKey },
      account: {
        id: accountId, game_session_id: gameId, account_kind: "personal", location_key: null, party_id: partyId,
        party: { id: partyId, game_session_id: gameId, party_kind: "player", player_id: playerUuid },
      },
    }],
    inventory_transaction_lines: sales.map(({ line }) => line),
    marketplace_orders: sales.map(({ order }) => order),
  };
}

type Table = keyof ReturnType<typeof rows>;

function harness(fixture = rows(), failedTable?: Table) {
  const calls: Array<{ table: Table; methods: unknown[][] }> = [];
  let serviceClients = 0;
  const client = {
    from(table: Table) {
      const methods: unknown[][] = [];
      calls.push({ table, methods });
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "gt", "is", "in", "order", "limit"]) {
        chain[method] = (...args: unknown[]) => {
          methods.push([method, ...args]);
          return chain;
        };
      }
      chain.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: fixture[table], error: table === failedTable ? new Error("Scope " + gameId) : null }).then(resolve);
      return chain;
    },
  };
  return {
    calls,
    serviceClients: () => serviceClients,
    async request(query = "?canonicalItemKey=" + canonicalItemKey, init?: RequestInit, withContext = true) {
      return await handlePlayerInventoryMarketplaceAcquisitionsRequest(
        new Request("https://terminal.invalid" + path + query, init),
        {
          createServiceClient: () => {
            serviceClients++;
            return client as unknown as EdgeSupabaseClient;
          },
          readSupabaseEnv: () => ({
            ok: true,
            value: { supabaseUrl: "https://fixture.invalid", supabaseAnonKey: "fixture", supabaseServiceRoleKey: "fixture" },
          }),
        },
        withContext ? { gameId, playerUuid } as PlayerRequestApplicationContext : undefined,
      );
    },
  };
}

Deno.test("Inventory Marketplace history reads the exact buyer credit and the original settled order time", async () => {
  for (const prefix of ["", "/functions/v1/player-api", "/functions/v1/classroom-api"]) {
    equal(isPlayerInventoryMarketplaceAcquisitionsPath(prefix + path), true);
  }
  equal(isPlayerInventoryMarketplaceAcquisitionsPath(path + "/history"), false);
  const fixture = harness();
  const response = await fixture.request();
  equal(response.status, 200);
  equal(response.headers.get("cache-control"), "private, no-store");
  equal(response.headers.get("vary"), "authorization, x-player-session-token");
  equal(await response.json(), { ok: true, coverage: "retained", receipts: [sale(1).receipt] });
  equal(fixture.calls.map(({ table }) => table), ["inventory_holdings", "inventory_transaction_lines", "marketplace_orders"]);
  assertMethod(fixture.calls[0].methods, ["eq", "game_session_id", gameId]);
  assertMethod(fixture.calls[0].methods, ["eq", "player_id", playerUuid]);
  assertMethod(fixture.calls[0].methods, ["eq", "item.canonical_key", canonicalItemKey]);
  assertMethod(fixture.calls[0].methods, ["is", "account.location_key", null]);
  assertMethod(fixture.calls[1].methods, ["eq", "game_item_id", itemId]);
  assertMethod(fixture.calls[1].methods, ["eq", "inventory_account_id", accountId]);
  assertMethod(fixture.calls[1].methods, ["gt", "quantity_delta", 0]);
  assertMethod(fixture.calls[1].methods, ["eq", "credit.source_action", "marketplace_funded_settlement"]);
  assertMethod(fixture.calls[1].methods, ["order", "credit(committed_at)", { ascending: false }]);
  assertMethod(fixture.calls[1].methods, ["limit", 26]);
  assertMethod(fixture.calls[2].methods, ["in", "id", [sale(1).order.id]]);
  assertMethod(fixture.calls[2].methods, ["eq", "game_session_id", gameId]);
  assertMethod(fixture.calls[2].methods, ["eq", "buyer_player_id", playerUuid]);
  assertMethod(fixture.calls[2].methods, ["eq", "game_item_id", itemId]);
  assertMethod(fixture.calls[2].methods, ["eq", "reservation.game_session_id", gameId]);
  assertMethod(fixture.calls[2].methods, ["eq", "reservation.buyer_player_id", playerUuid]);
  assertMethod(fixture.calls[2].methods, ["eq", "reservation.game_item_id", itemId]);
});

Deno.test("Inventory Marketplace history keeps original receipts after a dispute or refund and bounds verified history", async () => {
  const sales = Array.from({ length: 26 }, (_, i) => sale(26 - i));
  sales[0].order.status = "disputed";
  sales[1].order.status = "refunded";
  const fixture = harness(rows(sales));
  equal(await (await fixture.request()).json(), {
    ok: true, coverage: "bounded", receipts: sales.slice(0, 25).map(({ receipt }) => receipt),
  });
  assertMethod(fixture.calls[2].methods, ["limit", 27]);
});

Deno.test("Inventory Marketplace history distinguishes no retained canonical credit from unavailable evidence", async () => {
  const noHistory = harness(rows([]));
  equal(await (await noHistory.request()).json(), { ok: true, coverage: "retained", receipts: [] });
  equal(noHistory.calls.length, 2);
  const noHolding = { ...rows(), inventory_holdings: [] };
  const missing = harness(noHolding);
  equal(await (await missing.request()).json(), unavailable);
  equal(missing.calls.length, 1);

  const failed = await harness(rows(), "marketplace_orders").request();
  equal(failed.status, 503);
  equal(await failed.json(), {
    ok: false,
    error: {
      code: "player_marketplace_acquisitions_unavailable",
      message: "Recorded Marketplace purchases could not be loaded.",
      retryable: true,
    },
  });
});

Deno.test("Inventory Marketplace history rejects unrelated scope and unverifiable credits without partial receipts", async () => {
  for (const corrupt of [
    (data: ReturnType<typeof rows>) => { data.inventory_holdings[0].account.party.player_id = uuid(90); },
    (data: ReturnType<typeof rows>) => { data.inventory_holdings[0].item.game_session_id = uuid(90); },
    (data: ReturnType<typeof rows>) => { data.inventory_transaction_lines[1].game_item_id = uuid(90); },
    (data: ReturnType<typeof rows>) => { data.inventory_transaction_lines[1].inventory_account_id = uuid(90); },
    (data: ReturnType<typeof rows>) => { data.inventory_transaction_lines[1].quantity_delta = "-19.000"; },
    (data: ReturnType<typeof rows>) => { data.inventory_transaction_lines[1].quantity_delta = "19.001"; },
    (data: ReturnType<typeof rows>) => { data.inventory_transaction_lines[1].reservation_delta = "19.000"; },
    (data: ReturnType<typeof rows>) => { data.inventory_transaction_lines[1].credit.status = "pending"; },
    (data: ReturnType<typeof rows>) => { data.inventory_transaction_lines[1].credit.source_action = "marketplace_funded_refund"; },
    (data: ReturnType<typeof rows>) => { data.inventory_transaction_lines[1].credit.source_id = data.marketplace_orders[0].id; },
    (data: ReturnType<typeof rows>) => { data.inventory_transaction_lines[1].credit.metadata.orderKey = publicKey("ord_", 90); },
    (data: ReturnType<typeof rows>) => { data.marketplace_orders[1].game_session_id = uuid(90); },
    (data: ReturnType<typeof rows>) => { data.marketplace_orders[1].buyer_player_id = uuid(90); },
    (data: ReturnType<typeof rows>) => { data.marketplace_orders[1].game_item_id = uuid(90); },
    (data: ReturnType<typeof rows>) => { data.marketplace_orders[1].funding_receipt_id = ""; },
    (data: ReturnType<typeof rows>) => { data.marketplace_orders[1].completed_at = ""; },
    (data: ReturnType<typeof rows>) => { data.marketplace_orders[1].status = "settling"; },
    (data: ReturnType<typeof rows>) => { data.marketplace_orders[1].quantity = 4; },
    (data: ReturnType<typeof rows>) => { data.marketplace_orders[1].reservation.buyer_player_id = uuid(90); },
    (data: ReturnType<typeof rows>) => { data.marketplace_orders[1].reservation.game_item_id = uuid(90); },
    (data: ReturnType<typeof rows>) => { data.marketplace_orders[1].reservation.public_id = publicKey("mpr_", 90); },
    (data: ReturnType<typeof rows>) => { data.marketplace_orders.pop(); },
  ]) {
    const data = rows([sale(2), sale(1)]);
    corrupt(data);
    equal(await (await harness(data).request()).json(), unavailable);
  }
});

Deno.test("Inventory Marketplace history rejects raw IDs, duplicate or extra selectors, writes and unauthenticated access", async () => {
  const fixture = harness();
  for (const search of ["", "?canonicalItemKey=" + itemId, "?canonicalItemKey=test&canonicalItemKey=other", "?gameId=foreign"]) {
    equal((await fixture.request(search)).status, 400);
  }
  equal((await fixture.request(undefined, { method: "POST" })).status, 405);
  equal((await fixture.request(undefined, { headers: { "x-econovaria-game-id": gameId } })).status, 400);
  equal(fixture.serviceClients(), 0);
  equal((await fixture.request(undefined, undefined, false)).status, 401);
  equal(fixture.calls.length, 0);
});

function equal(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assertMethod(methods: unknown[][], expected: unknown[]): void {
  equal(methods.some((method) => JSON.stringify(method) === JSON.stringify(expected)), true);
}
