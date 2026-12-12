import { handlePlayerInventoryCraftingAcquisitionsRequest } from "./playerInventoryCraftingAcquisitionsHttpHandler.ts";
import { isPlayerInventoryCraftingAcquisitionsPath } from "./playerInventoryRoutePaths.ts";
import type { PlayerRequestApplicationContext } from "../../players/index.ts";
import type { EdgeSupabaseClient } from "../../../platform/supabase/edgeStaffSession.ts";

declare const Deno: { test(name: string, run: () => void | Promise<void>): void };
const uuid = (n: number) => "15000100-0000-4000-8000-" + String(n).padStart(12, "0");
const [gameId, playerUuid, accountId, itemId, partyId, creditId, jobId, outputId, lineId] = Array.from(
  { length: 9 }, (_, n) => uuid(n + 1),
);
const canonicalItemKey = "workshop-material";
const timestamp = "2026-12-11T02:15:00.123456Z";
const receiptRef = "itx_" + "a".repeat(32), jobKey = "cft_" + "b".repeat(32);
const path = "/players/me/inventory/crafting-acquisitions";

function rows() {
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
    inventory_transaction_lines: [{
      id: lineId, game_session_id: gameId, transaction_id: creditId, inventory_account_id: accountId,
      game_item_id: itemId, quantity_delta: "19.000", reservation_delta: "0.000",
      credit: {
        id: creditId, game_session_id: gameId, public_key: receiptRef, transaction_type: "production",
        source_domain: "crafting", source_action: "output_granted", source_id: jobId,
        status: "committed", committed_at: timestamp, idempotency_key: "reviewed-claim:output:" + outputId,
        metadata: { jobKey, itemKey: canonicalItemKey, quantity: 19, outputKind: "stackable" },
      },
    }],
    crafting_jobs: [{
      id: jobId, game_session_id: gameId, player_id: playerUuid, public_id: jobKey,
      status: "claimed", claimed_at: timestamp, output_granted_at: timestamp,
    }],
    crafting_job_outputs: [{
      id: outputId, job_id: jobId, game_item_id: itemId, output_kind: "stackable", granted_quantity: 19, granted_at: timestamp,
    }],
  };
}

type Table = keyof ReturnType<typeof rows>;
function harness(fixture = rows(), errorIn?: Table) {
  const calls: Array<{ table: string; methods: unknown[][] }> = [];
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
        Promise.resolve({ data: fixture[table], error: table === errorIn ? new Error("Scope " + gameId) : null }).then(resolve);
      return chain;
    },
  };
  const context = { gameId, playerUuid } as PlayerRequestApplicationContext;
  return {
    calls,
    serviceClients: () => serviceClients,
    async request(query = "?canonicalItemKey=" + canonicalItemKey, init?: RequestInit, withContext = true) {
      return await handlePlayerInventoryCraftingAcquisitionsRequest(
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
        withContext ? context : undefined,
      );
    },
  };
}

Deno.test("Inventory Crafting history qualifies only the canonical read path and a committed claimed output", async () => {
  for (const prefix of ["", "/functions/v1/player-api", "/functions/v1/classroom-api"]) {
    equal(isPlayerInventoryCraftingAcquisitionsPath(prefix + path), true);
  }
  equal(isPlayerInventoryCraftingAcquisitionsPath(path + "/history"), false);
  const fixture = harness();
  const result = await fixture.request();
  equal(result.status, 200);
  equal(result.headers.get("cache-control"), "private, no-store");
  equal(await result.json(), { ok: true, coverage: "retained", receipts: [{ receiptRef, jobKey, quantity: 19, receivedAt: timestamp }] });
  equal(fixture.calls.map(({ table }) => table), [
    "inventory_holdings", "inventory_transaction_lines", "crafting_jobs", "crafting_job_outputs",
  ]);
  assertMethod(fixture.calls[0].methods, ["eq", "player_id", playerUuid]);
  assertMethod(fixture.calls[0].methods, ["eq", "item.canonical_key", canonicalItemKey]);
  assertMethod(fixture.calls[1].methods, ["eq", "game_item_id", itemId]);
  assertMethod(fixture.calls[1].methods, ["eq", "inventory_account_id", accountId]);
  assertMethod(fixture.calls[1].methods, ["order", "credit(committed_at)", { ascending: false }]);
  assertMethod(fixture.calls[1].methods, ["limit", 26]);
  assertMethod(fixture.calls[2].methods, ["in", "id", [jobId]]);
  assertMethod(fixture.calls[3].methods, ["in", "id", [outputId]]);
});

Deno.test("Inventory Crafting history separates empty, unproven, and transport failure", async () => {
  const noHistory = rows();
  noHistory.inventory_transaction_lines = [];
  equal(await (await harness(noHistory).request()).json(), { ok: true, coverage: "retained", receipts: [] });
  const unavailable = { ok: true, coverage: "unavailable", receipts: [] };
  const noHolding = rows();
  noHolding.inventory_holdings = [];
  const noHoldingHarness = harness(noHolding);
  equal(await (await noHoldingHarness.request()).json(), unavailable);
  equal(noHoldingHarness.calls.length, 1);
  for (const corrupt of [
    (data: ReturnType<typeof rows>) => { data.inventory_holdings[0].account.party.player_id = uuid(90); },
    (data: ReturnType<typeof rows>) => { data.inventory_transaction_lines[0].quantity_delta = "19.001"; },
    (data: ReturnType<typeof rows>) => { data.inventory_transaction_lines[0].credit.status = "pending"; },
    (data: ReturnType<typeof rows>) => { data.inventory_transaction_lines[0].credit.metadata.quantity = 4; },
    (data: ReturnType<typeof rows>) => { data.crafting_jobs[0].game_session_id = uuid(90); },
    (data: ReturnType<typeof rows>) => { data.crafting_job_outputs[0].job_id = uuid(90); },
    (data: ReturnType<typeof rows>) => { data.crafting_job_outputs[0].granted_at = "2026-12-11T02:15:00.123457Z"; },
    (data: ReturnType<typeof rows>) => { data.crafting_job_outputs = []; },
  ]) {
    const data = rows();
    corrupt(data);
    equal(await (await harness(data).request()).json(), unavailable);
  }

  const failed = await harness(rows(), "inventory_transaction_lines").request();
  equal(failed.status, 503);
  equal(await failed.json(), {
    ok: false,
    error: {
      code: "player_crafting_acquisitions_unavailable",
      message: "Recorded Crafting outputs could not be loaded.",
      retryable: true,
    },
  });
});

Deno.test("Inventory Crafting history rejects raw IDs, duplicate selectors, writes, and unauthenticated reads", async () => {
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
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function assertMethod(methods: unknown[][], expected: unknown[]): void {
  equal(methods.some((method) => JSON.stringify(method) === JSON.stringify(expected)), true);
}
