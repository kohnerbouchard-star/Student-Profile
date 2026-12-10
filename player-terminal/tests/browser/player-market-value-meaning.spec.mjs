import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const gameSession = { name: "Market test class", status: "active" };
const player = { playerIdentifier: "CARD-42", displayName: "Market test student", currencyCode: "ECO", status: "active" };
const expiresAt = "2099-08-28T03:00:00.000Z";
const stock = { sector: "Research", countryCode: "NORTHREACH", currentVolatility: 0.2, longRunVolatility: 0.4, changePct: 0, volume: 0 };
const assets = [
  {
    ...stock, assetId: "ARC", ticker: "ARC", companyName: "Arc Materials · 아크 소재 연구",
    listingCurrencyCode: "ECO", currentPrice: 0.0049, previousClose: 0.0049,
    openPrice: 0.0047, dayHigh: 0.0051, dayLow: 0.0041, marketCap: null,
  },
  {
    ...stock, assetId: "GROVE", ticker: "GROVE", companyName: "Grove Exchanges · 그로브 교실 거래소",
    countryCode: "ELDORAN", listingCurrencyCode: "ELD", currentPrice: 1.2345, previousClose: 1.2345,
    openPrice: 1.2345, dayHigh: 1.2501, dayLow: 1.2301, marketCap: 9_876_543_210.1234,
  },
];

test.use({ locale: "en-US" });

test("installed Market keeps a flat move, zero volume, and an unavailable capitalization distinct", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile")
    ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: "econovaria_player_session", value: "v1.market-value-fixture.http-only-envelope",
    url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
    csrfToken: "M".repeat(43), gameSession, player, storedAt: new Date().toISOString() });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_market_value_fixture",
    })};`,
  }));

  const requests = [];
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split("/proxy")[1];
    requests.push({ path, method: request.method() });
    if (path === "/players/me") return route.fulfill({ json: {
      ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [],
    } });
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "market-value-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, market: true }, actions: {} },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "market", operations: [{ method: "GET", pathTemplate: "/players/me/stocks/assets" }] },
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession, me: player, public: {} } });
    if (path === "/players/me/stocks/assets") {
      const headers = await request.allHeaders();
      expect(headers.authorization).toBeUndefined();
      expect(headers["x-player-session-token"]).toBeUndefined();
      expect(headers.cookie).toContain("econovaria_player_session=");
      return route.fulfill({ json: {
        ok: true, availability: "available", tickIndex: 42, assets, sectors: ["Research"],
        pagination: { limit: 100, offset: 0, returned: assets.length, hasMore: false, nextOffset: null },
      } });
    }
    return route.fulfill({ status: 404, json: {} });
  });

  await page.goto("/?api=1#market");
  const market = page.locator('[data-page="market"]');
  const quote = market.locator(".player-terminal-selected-price");
  const fact = (label) => market.getByText(label, { exact: true }).locator("..").locator("strong");
  await expect(quote.locator("strong")).toHaveText("ECO 0.0049");
  await expect(quote.locator(".player-terminal-market-change")).toHaveText("+0.00%");
  await expect(market.getByRole("button", { name: /Arc Materials/ }).locator(".player-terminal-asset-quote > strong")).toHaveText("ECO 0.0049");
  await expect(fact("VOLUME")).toHaveText("0");
  await expect(fact("MARKET CAP")).toHaveText("Unavailable");
  await expect(fact("OPEN")).toHaveText("ECO 0.0047");
  await expect(market.locator("[data-player-market-estimated-total]")).toHaveText("ECO 0.0049");
  await expect(market).toContainText("History unavailable");
  await fact("MARKET CAP").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("market-unavailable-capitalization.png") });

  await market.getByRole("button", { name: /Grove Exchanges/ }).click();
  await expect(quote.locator("strong")).toHaveText("ELD 1.2345");
  await expect(fact("DAY HIGH")).toHaveText("ELD 1.2501");
  await expect(fact("MARKET CAP")).toHaveText("ELD 9,876,543,210.1234");
  await fact("MARKET CAP").scrollIntoViewIfNeeded();
  expect(await fact("MARKET CAP").evaluate((value) => {
    const card = value.parentElement.getBoundingClientRect();
    const content = document.createRange();
    content.selectNodeContents(value);
    const lines = [...content.getClientRects()];
    return lines.length > 0 && lines.every(({ left, right }) => left >= card.left && right <= card.right);
  })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("market-reported-capitalization.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  expect(requests.some(({ path }) => path === "/players/me/stocks/assets")).toBe(true);
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
});
