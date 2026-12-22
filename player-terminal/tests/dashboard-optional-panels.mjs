import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeTerminalBootstrap, mergeTerminalRead } from "../src/api/read-model.js";
import { dashboardResourceLabel } from "../src/pages/dashboard-readiness.js";
import { renderDashboardPage } from "../src/pages/dashboard-page.js";

const session = { playerId: "player", gameSessionId: "game", currencyCode: "ECO" };
const snapshot = (optionalPanels) => ({
  gameSession: { id: "game", marketStatus: "open" },
  me: { countryCode: "US", netWorth: 25, cash: { primaryCurrencyCode: "ECO", totalBalance: 25, balances: [] },
    stocks: { portfolio: { holdingsMarketValue: 0 }, holdings: [] },
    store: { listings: [], inventory: [], recentPurchases: [] },
    contracts: { available: [], progress: [] } },
  public: { market: { stocks: [], news: [] } },
  optionalPanels,
});
test("partial optional data preserves core dashboard and unknown inventory/count values", () => {
  const data = normalizeTerminalBootstrap(session, snapshot({ store: "unavailable", contracts: "unavailable" }));
  assert.equal(data.dashboard.netWorth, 25);
  assert.equal(data.dashboard.marketStatus, "OPEN");
  assert.equal(data.dashboard.inventoryValue, null);
  assert.equal(data.dashboard.contractsActive, null);
  assert.equal(data.dashboard.contractsDueSoon, null);
  assert.equal(dashboardResourceLabel(data, "contracts"), "Unavailable");
  const html = renderDashboardPage({ ...data, capabilities: { routes: { contracts: true } } });
  assert.match(html, /Contract details unavailable/);
  assert.doesNotMatch(html, /Review available contracts/);
  assert.match(html, /data-route="banking"/);
});
test("real empty optional reads remain distinguishable from unavailable", () => {
  const data = normalizeTerminalBootstrap(session, snapshot({ store: "ready", contracts: "ready" }));
  assert.equal(data.dashboard.inventoryValue, 0);
  assert.equal(data.dashboard.contractsActive, 0);
});
test("a failed dashboard convenience read does not replace previously loaded route data", () => {
  const before = normalizeTerminalBootstrap(session, null);
  before.store = { categories: ["All"], items: [{ id: "real-item", name: "Loaded item" }] };
  before.inventory = { items: [{ id: "real-inventory" }] };
  before.contracts = { items: [{ id: "real-contract", status: "Active" }] };
  const next = mergeTerminalRead(before, "dashboard", snapshot({ store: "unavailable", contracts: "unavailable" }));
  assert.strictEqual(next.store, before.store);
  assert.strictEqual(next.inventory, before.inventory);
  assert.strictEqual(next.contracts, before.contracts);
  assert.equal(next.dashboard.contractsActive, null);
});
test("dedicated Contracts ready/loading/unsupported state retains authority over Dashboard failure", () => {
  const data = normalizeTerminalBootstrap(session, snapshot({ store: "ready", contracts: "unavailable" }));
  for (const [status, expected] of [
    [{ state: "ready" }, ""], [{ state: "loading" }, "Loading"],
    [{ state: "unavailable", code: "CAPABILITY_UNAVAILABLE" }, "Not supported"],
  ]) {
    data.resourceStatus = { contracts: status };
    assert.equal(dashboardResourceLabel(data, "contracts"), expected);
  }
});
test("legacy healthy dashboard response clears old partial status", () => {
  const before = normalizeTerminalBootstrap(session, snapshot({ store: "unavailable", contracts: "unavailable" }));
  const next = mergeTerminalRead(before, "dashboard", snapshot(undefined));
  assert.equal(next.dashboard.optionalPanels, undefined);
  assert.equal(next.dashboard.inventoryValue, 0);
});
