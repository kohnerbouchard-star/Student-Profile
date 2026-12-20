import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const styles = (readFileSync(new URL("../../index.html", import.meta.url), "utf8").match(/<link[^>]+rel="stylesheet"[^>]*>/g) || []).join("\n");
async function mount(page, { store = "ready", contracts = "ready", coreStatus = 200 } = {}) {
  const origin = new URL(test.info().project.use.baseURL).origin;
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort("blockedbyclient");
    if (url.pathname !== "/dashboard-isolation-fixture") return route.continue();
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">${styles}</head><body><div id="fixture"></div></body></html>` });
  });
  await page.goto("/dashboard-isolation-fixture#dashboard");
  await page.evaluate(async ({ store, contracts, coreStatus }) => {
    const { createPlayerTerminal } = await import("/src/app.js");
    const { buildPlayerTerminalConfig } = await import("/src/config/player-terminal.config.js");
    const { createStudentProfileApiCall } = await import("/src/integrations/student-profile-api-call.js");
    const apiCall = createStudentProfileApiCall({ request: async ({ endpointKey }) => {
      if (endpointKey === "session") return {
        gameSession: { id: "fixture-game", name: "Fixture", status: "active" },
        player: { id: "fixture-player", playerIdentifier: "CARD-FIXTURE", displayName: "Fixture Player", countryCurrencyCode: "ECO" },
        session: { status: "active", expiresAt: "2099-01-01T00:00:00Z" }, balances: [],
      };
      if (endpointKey === "capabilities") return {
        schemaVersion: 1, manifestVersion: "fixture", service: "classroom-api",
        capabilities: { routes: { dashboard: true, banking: true, contracts: true }, actions: {} },
        endpoints: [
          { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
          { key: "banking", operations: [{ method: "GET", pathTemplate: "/players/me/ledger" }] },
          { key: "contracts", operations: [{ method: "GET", pathTemplate: "/players/me/contracts" }] },
        ],
      };
      if (endpointKey === "dashboard") {
        if (coreStatus !== 200) throw Object.assign(new Error("Synthetic core denial"), { status: coreStatus, code: "CORE_READ_FAILED" });
        return {
          gameSession: { id: "fixture-game", name: "Fixture", marketStatus: "open" },
          optionalPanels: { store, contracts },
          me: { countryCode: "ECO", netWorth: 25, cash: { primaryCurrencyCode: "ECO", totalBalance: 25, balances: [] },
            stocks: { portfolio: { holdingsMarketValue: 0 }, holdings: [] },
            store: { listings: [], inventory: [], recentPurchases: [] },
            contracts: { available: [], progress: [] } },
          public: { market: { stocks: [], news: [] } },
        };
      }
      if (endpointKey === "contracts") {
        if (contracts === "unavailable") throw Object.assign(new Error("Synthetic Contracts outage"), { status: 503, code: "SERVICE_UNAVAILABLE" });
        return { contracts: [], progress: [] };
      }
      if (endpointKey === "banking") return {
        currentBalances: [{ accountKey: "bac_" + "a".repeat(32), accountKind: "checking", currencyCode: "ECO", postedAmount: 25, heldAmount: 0, availableAmount: 25 }],
        ledgerEntries: [], pagination: { hasMore: false },
      };
      throw new Error("Unexpected fixture request " + endpointKey);
    } });
    const config = buildPlayerTerminalConfig({ usePreviewData: false, authenticated: true,
      csrfToken: "B".repeat(43), gameSessionId: "fixture-game", publishableKey: "sb_publishable_fixture", apiCall });
    window.dashboardIsolation = createPlayerTerminal({ mount: document.querySelector("#fixture"), config });
  }, { store, contracts, coreStatus });
}
for (const [store, contracts] of [["unavailable", "ready"], ["ready", "unavailable"], ["unavailable", "unavailable"]]) {
  test(`optional Store=${store} Contracts=${contracts} permits real adapter/shell entry and Banking navigation`, async ({ page }) => {
    await mount(page, { store, contracts });
    await expect.poll(() => page.evaluate(() => window.dashboardIsolation.getState().status)).toBe("ready");
    await expect(page.locator('[data-page="dashboard"]')).toBeVisible();
    if (contracts === "unavailable") {
      await expect(page.getByText("Contract details unavailable", { exact: true })).toBeVisible();
      await expect(page.getByText("We couldn’t load your contracts. Open Contracts to check again.", { exact: true })).toBeVisible();
    }
    if (store === "unavailable") expect(await page.evaluate(() => window.dashboardIsolation.getState().data.dashboard.inventoryValue)).toBeNull();
    await page.evaluate(() => window.dashboardIsolation.navigate("banking"));
    await expect(page.locator('[data-page="banking"]')).toBeVisible();
  });
}
for (const coreStatus of [401, 503]) {
  test(`core Dashboard ${coreStatus} remains fail-closed at terminal entry`, async ({ page }) => {
    await mount(page, { coreStatus });
    await expect.poll(() => page.evaluate(() => window.dashboardIsolation.getState().status)).toBe(coreStatus === 401 ? "waiting" : "error");
    await expect(page.locator('.player-terminal-dashboard-page')).toHaveCount(0);
    expect(await page.evaluate(() => window.dashboardIsolation.getState().data)).toBeNull();
  });
}
