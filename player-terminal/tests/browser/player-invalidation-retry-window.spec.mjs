import { expect, test } from "@playwright/test";
import { openChronicleFixture } from "../fixtures/chronicle-browser.mjs";

test("Market waits for the directory while dashboard and chart refresh independently", async ({ page, baseURL }, testInfo) => {
  await page.clock.install();
  const asset = {
    assetId: "ARC", ticker: "ARC", companyName: "Arc Materials", sector: "Research",
    listingCurrencyCode: "ECO", currentPrice: 8.1251, currentPriceDecimal: "8.1251",
  };
  const history = [{ tickIndex: 42, createdAt: "2026-12-10T00:42:00.000Z", price: 8.1251, priceDecimal: "8.1251" }];
  const observed = await openChronicleFixture(page, baseURL, {
    routeName: "market", noChronicle: true, market: { assets: [asset], history },
  });
  const chart = page.locator("[data-player-market-chart-latest]");
  const warning = page.locator("[data-player-market-quote-status]");
  const dashboardReads = () => observed.paths.filter((path) => path === "/players/me/game/dashboard").length;
  await expect(chart).toHaveText("ECO 8.1251");
  await expect(warning).toBeHidden();
  let directoryReads = 0;
  await page.route(url => url.pathname.endsWith("/proxy/players/me/stocks/assets"), route => {
    expect(route.request().method()).toBe("GET");
    directoryReads++;
    if (directoryReads === 1) {
      return route.fulfill({ status: 429, headers: { "retry-after": "40" }, json: { code: "RATE_LIMITED" } });
    }
    return route.fallback();
  });
  const signal = () => page.evaluate(() => {
    dispatchEvent(new CustomEvent("econovaria:player-resources-invalidated", {
      detail: { resources: ["market", "market", "dashboard"] },
    }));
  });
  const before = dashboardReads();
  await signal();
  await page.clock.runFor(400);
  await expect(warning).toBeVisible();
  expect(dashboardReads()).toBe(before + 1);
  expect(directoryReads).toBe(1);
  history.push({ tickIndex: 43, createdAt: "2026-12-10T00:43:00.000Z", price: 8.25, priceDecimal: "8.2500" });
  await signal();
  await page.clock.runFor(700);
  await expect.poll(dashboardReads).toBe(before + 2);
  await page.clock.fastForward(18_000);
  await expect(chart).toHaveText("ECO 8.25");
  await expect(warning).toHaveText("Showing the last loaded quotes. Refresh market data to try again.");
  await expect(page.locator(".player-terminal-topbar-status [data-player-live-status]")).toHaveAttribute("data-player-live-status", "reconnecting");
  expect(directoryReads).toBe(1);
  await warning.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("last-loaded-quotes.png"), scale: "css" });
  asset.currentPrice = 8.25;
  asset.currentPriceDecimal = "8.2500";
  await page.clock.fastForward(23_000);
  await expect(warning).toBeHidden();
  expect(directoryReads).toBe(2);
  await expect(page.locator(".player-terminal-selected-price > strong")).toHaveText("ECO 8.25");
  await expect(page.locator(".player-terminal-topbar-status [data-player-live-status]")).toHaveAttribute("data-player-live-status", "connected");
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});
