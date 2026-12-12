import { deepStrictEqual as assertEquals } from "node:assert/strict";
import { createAdminRequestApplicationContext } from "./adminRequestApplicationContext.ts";
import type { AdminPermission } from "./adminPermissions.ts";
import { handleGameRead } from "./gameRoutes.ts";
import { readStaffContractRewardPlans } from "../../../src/domains/contracts/infrastructure/supabaseStaffContractItemOptions.ts";

const CLASS = "00000000-0000-4000-8000-000000000101";
const OTHER_CLASS = "00000000-0000-4000-8000-000000000102";
const STAFF = "00000000-0000-4000-8000-000000000201";
const SUFFIX = "/contracts/item-options";
const KEY = `itm_${"a".repeat(32)}`;

function catalogFixture(data: readonly unknown[] | null = [], error: unknown = null) {
  const calls: unknown[][] = [];
  const builder = {
    select(columns: string) { calls.push(["select", columns]); return this; },
    eq(column: string, value: string) { calls.push(["eq", column, value]); return this; },
    gt(column: string, value: string) { calls.push(["gt", column, value]); return this; },
    in(column: string, values: string[]) { calls.push(["in", column, values]); return this; },
    ilike(column: string, value: string) { calls.push(["ilike", column, value]); return this; },
    order(column: string) { calls.push(["order", column]); return this; },
    limit(size: number) { calls.push(["limit", size]); return Promise.resolve({ data, error }); },
  };
  return { calls, from(table: string) { calls.push(["from", table]); return builder; } };
}

function route(service: ReturnType<typeof catalogFixture>, query = "", selectedClass = CLASS, permission: AdminPermission = "contracts.manage") {
  const url = new URL(`https://admin.test/games/${CLASS}${SUFFIX}${query}`);
  const context = createAdminRequestApplicationContext({
    ownedGame: { id: selectedClass },
    staffUserId: STAFF,
    security: { ok: true, assuranceLevel: "aal2", permissions: [permission], requiredPermission: permission },
    requestId: "contract-item-options-proof",
  });
  return handleGameRead(new Request(url), { service }, url, { id: CLASS }, CLASS, SUFFIX, context);
}

Deno.test("contract item options browse is scoped, bounded and returns the exact next catalog key", async () => {
  const data = Array.from({ length: 13 }, (_, index) => ({
    public_key: `itm_${(index + 1).toString(16).padStart(32, "0")}`,
    canonical_key: `meter-${String(index + 1).padStart(2, "0")}`,
    name: `Class meter ${index + 1}`,
    status: "active",
    private_id: STAFF,
  }));
  const service = catalogFixture(data);
  const response = (await route(service, "?q=Class%20meter%25&after=meter-00"))!;
  const body = await response.json();
  assertEquals(response.status, 200);
  assertEquals(body.data.items.length, 12);
  assertEquals(body.data.nextAfter, "meter-12");
  assertEquals(body.data.items[0], {
    itemKey: data[0].public_key,
    catalogKey: "meter-01",
    name: "Class meter 1",
    available: true,
  });
  assertEquals(service.calls, [
    ["from", "game_items"], ["select", "public_key,canonical_key,name,status"],
    ["eq", "game_session_id", CLASS], ["eq", "status", "active"],
    ["gt", "canonical_key", "meter-00"], ["ilike", "name", "%Class meter\\%%"],
    ["order", "canonical_key"], ["limit", 13],
  ]);
});

Deno.test("saved item labels can show retained inactive items using one class-scoped exact read", async () => {
  const service = catalogFixture([{ public_key: KEY, canonical_key: "old-meter", name: "Old meter", status: "retired" }]);
  const response = (await route(service, `?itemKey=${KEY}`))!;
  assertEquals(await response.json(), {
    data: { items: [{ itemKey: KEY, catalogKey: "old-meter", name: "Old meter", available: false }], nextAfter: null },
  });
  assertEquals(service.calls.slice(2), [
    ["eq", "game_session_id", CLASS], ["in", "public_key", [KEY]], ["order", "canonical_key"], ["limit", 1],
  ]);
});

Deno.test("item options deny mismatched scope and reject malformed query before service access", async () => {
  const service = catalogFixture();
  assertEquals((await route(service, "", OTHER_CLASS))?.status, 403);
  assertEquals((await route(service, "", CLASS, "game.read"))?.status, 403);
  for (const query of [
    "?itemKey=private-uuid",
    "?after=NoMatch",
    "?q=%00",
    `?q=x&itemKey=${KEY}`,
    `?itemKey=${KEY}&itemKey=${KEY}`,
    `?q=${"x".repeat(81)}`,
  ]) assertEquals((await route(service, query))?.status, 400);
  assertEquals(service.calls, []);
});

Deno.test("Contract catalog failure stays distinct from a successful empty result", async () => {
  const empty = (await route(catalogFixture()))!;
  assertEquals(await empty.json(), { data: { items: [], nextAfter: null } });
  const failed = (await route(catalogFixture(null, { message: "private diagnostic" })))!;
  assertEquals(failed.status, 503);
  assertEquals(await failed.json(), { code: "contract_item_options_unavailable", retryable: true });
});

function rewardOption({ key = "class-sensor", status = "active", visibility = "visible", countryScope = CLASS, canonicalScope = CLASS } = {}) {
  return { item_key: key, game_session_id: countryScope, name: "Class sensor", status, visibility,
    game_item: { game_session_id: canonicalScope, status: "active" }, private_id: STAFF };
}

Deno.test("reward options reuse Contract permission with exact class Store identity and pagination", async () => {
  const service = catalogFixture(Array.from({ length: 13 }, (_, index) => rewardOption({ key: `sensor-${index + 10}` })));
  const response = (await route(service, "?purpose=reward&q=Class%20sensor&after=sensor-09"))!;
  const { data } = await response.json();
  assertEquals(data.purpose, "reward");
  assertEquals(data.items.length, 12);
  assertEquals(data.items[0], { itemKey: "sensor-10", catalogKey: "sensor-10", name: "Class sensor", available: true });
  assertEquals(data.nextAfter, "sensor-21");
  assertEquals(service.calls[0], ["from", "store_items"]);
  assertEquals(service.calls.slice(2), [
    ["eq", "game_session_id", CLASS], ["eq", "visibility", "visible"], ["eq", "game_item.game_session_id", CLASS],
    ["eq", "status", "active"], ["eq", "game_item.status", "active"], ["gt", "item_key", "sensor-09"],
    ["ilike", "name", "%Class sensor%"], ["order", "item_key"], ["limit", 13],
  ]);
});

Deno.test("exact reward options keep only visible same-class retained labels", async () => {
  const service = catalogFixture([
    rewardOption({ key: "retired", status: "disabled" }), rewardOption({ key: "hidden", visibility: "hidden" }),
    rewardOption({ key: "foreign", countryScope: OTHER_CLASS }), rewardOption({ key: "foreign-item", canonicalScope: OTHER_CLASS }),
  ]);
  const response = (await route(service, "?purpose=reward&itemKey=retired&itemKey=hidden&itemKey=foreign&itemKey=foreign-item"))!;
  assertEquals(await response.json(), {
    data: { purpose: "reward", items: [{ itemKey: "retired", catalogKey: "retired", name: "Class sensor", available: false }], nextAfter: null },
  });
  assertEquals(service.calls.slice(2), [
    ["eq", "game_session_id", CLASS], ["eq", "visibility", "visible"], ["eq", "game_item.game_session_id", CLASS],
    ["in", "item_key", ["retired", "hidden", "foreign", "foreign-item"]], ["order", "item_key"], ["limit", 4],
  ]);
});

Deno.test("reward choice intent is strict and denied before querying service data", async () => {
  const service = catalogFixture();
  assertEquals((await route(service, "?purpose=reward", OTHER_CLASS))?.status, 403);
  assertEquals((await route(service, "?purpose=reward", CLASS, "game.read"))?.status, 403);
  for (const query of ["?purpose=invalid", "?purpose=reward&purpose=reward", `?purpose=reward&itemKey=${STAFF}`,
    `?purpose=reward&after=${STAFF}`, `?purpose=reward&gameId=${OTHER_CLASS}`, "?purpose=reward&itemKey=x&itemKey=x"]) {
    assertEquals((await route(service, query))?.status, 400);
  }
  assertEquals(service.calls, []);
});

Deno.test("saved reward plans project stable ordered Store keys, with zero inferred items after lookup failure", async () => {
  const first = "15000400-0000-4000-8000-000000000013";
  const second = "15000400-0000-4000-8000-000000000014";
  const outside = "15000400-0000-4000-8000-000000000015";
  const plans = [[{ storeItemId: second, quantity: 3 }, { storeItemId: first, quantity: 2 }], undefined,
    [{ storeItemId: outside, quantity: 1 }], [{ itemKey: "unsupported", quantity: 1 }]];
  const service = catalogFixture([{ ...rewardOption(), id: first },
    { ...rewardOption({ key: "retired-board", status: "disabled", visibility: "hidden" }), id: second },
    { ...rewardOption({ key: "foreign-board", canonicalScope: OTHER_CLASS }), id: outside }]);
  assertEquals(await readStaffContractRewardPlans(service as never, CLASS, plans), [
    [{ itemKey: "retired-board", quantity: 3 }, { itemKey: "class-sensor", quantity: 2 }], [], undefined, undefined,
  ]);
  assertEquals(service.calls.slice(2), [["eq", "game_session_id", CLASS], ["eq", "game_item.game_session_id", CLASS],
    ["in", "id", [second, first, outside]], ["order", "item_key"], ["limit", 3]]);
  assertEquals(await readStaffContractRewardPlans(catalogFixture(null, { code: "transient" }) as never, CLASS, plans),
    [undefined, [], undefined, undefined]);
});
