import { deepStrictEqual as assertEquals } from "node:assert/strict";
import { createAdminRequestApplicationContext } from "./adminRequestApplicationContext.ts";
import type { AdminPermission } from "./adminPermissions.ts";
import { handleGameRead } from "./gameRoutes.ts";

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
