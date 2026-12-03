import { equal, ok, setup } from "./dashboardRepositoryCharacterizationFixture.ts";
import { DashboardStoreListingsReadError } from "../../store/dashboardReadModel.ts";
declare const Deno: { test(name: string, run: () => void | Promise<void>): void };

for (const panel of ["store", "contracts"] as const) {
  for (const typed of [false, true]) {
    Deno.test(`dashboard isolates ${panel} optional failure (typed=${typed}) without changing core financial evidence`, async () => {
      const baseline = await setup().read();
      const s = setup();
      const dependency = panel === "store" ? s.dependencies.storeListingsReadQuery : s.dependencies.playerContractsReadQuery;
      dependency.read = async () => { throw typed && panel === "store" ? new DashboardStoreListingsReadError() : new Error("private database or service detail"); };
      const result = await s.read();
      equal(result.optionalPanels, { store: panel === "store" ? "unavailable" : "ready", contracts: panel === "contracts" ? "unavailable" : "ready" });
      equal(result.gameSession, baseline.gameSession);
      equal(result.me.cash, baseline.me.cash);
      equal(result.me.stocks, baseline.me.stocks);
      equal(result.me.netWorth, baseline.me.netWorth);
      equal(result.public.market, baseline.public.market);
      ok(!JSON.stringify(result).includes("private database"), "Optional failure details must not escape");
      if (panel === "store") {
        equal(result.me.store.listings, []);
        equal(result.public.storeListings, []);
        equal(result.me.contracts, baseline.me.contracts);
      } else {
        equal(result.me.contracts, { available: [], progress: [] });
        equal(result.public.contracts, []);
        equal(result.me.store, baseline.me.store);
      }
    });
  }
}
Deno.test("both optional failures still return a core dashboard with explicit unavailable panels", async () => {
  const s = setup();
  for (const dependency of [s.dependencies.storeListingsReadQuery, s.dependencies.playerContractsReadQuery]) {
    dependency.read = async () => { throw new Error("private upstream"); };
  }
  const result = await s.read();
  equal(result.optionalPanels, { store: "unavailable", contracts: "unavailable" });
  equal(result.gameSession.id, "game");
});
Deno.test("successful empty optional reads remain ready, distinct from failures", async () => {
  const result = await setup().read();
  equal(result.optionalPanels, undefined);
  equal(result.me.store.listings, []);
  equal(result.me.contracts, { available: [], progress: [] });
});

for (const panel of ["storeListingsReadQuery", "playerContractsReadQuery"] as const) {
  for (const status of [401, 403]) {
    Deno.test(`dashboard optional ${panel} authorization ${status} stays fail-closed`, async () => {
      const s = setup();
      const original = Object.assign(new Error("authorization denied"), { status });
      s.dependencies[panel].read = async () => { throw original; };
      let caught: unknown;
      try { await s.read(); } catch (error) { caught = error; }
      ok(caught === original, "Authorization rejection must retain identity");
    });
  }
}
