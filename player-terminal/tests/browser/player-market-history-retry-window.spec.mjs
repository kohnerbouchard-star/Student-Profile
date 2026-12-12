import { expect, test } from "@playwright/test";
import { openChronicleFixture } from "../fixtures/chronicle-browser.mjs";

const arc = {
  assetId: "ARC", ticker: "ARC", companyName: "Arc Materials", sector: "Research",
  listingCurrencyCode: "ECO", currentPrice: 8.1251, currentPriceDecimal: "8.1251",
};
const bel = { ...arc, assetId: "BEL", ticker: "BEL", companyName: "Bel Foundry" };
const arcPath = "/players/me/stocks/assets/ARC";
const belPath = "/players/me/stocks/assets/BEL";
const at = Date.UTC(2026, 11, 11, 4);
const points = Array.from({ length: 26 }, (_, index) => (
  { tickIndex: index + 1, createdAt: new Date(at + index * 60_000).toISOString(), price: 8.1251, priceDecimal: "8.1251" }
));
const nextPoint = { tickIndex: 27, createdAt: new Date(at + 26 * 60_000).toISOString(), price: 8.2502, priceDecimal: "8.2502" };

async function mountMarketHistory(page, baseURL, testInfo, market) {
  await page.clock.install();
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  await page.addInitScript(() => {
    let online = true;
    let visibility = "visible";
    Object.defineProperty(navigator, "onLine", { get: () => online });
    Object.defineProperty(document, "visibilityState", { get: () => visibility });
    window.marketHistoryTestOnline = (next) => {
      online = next;
      window.dispatchEvent(new Event(next ? "online" : "offline"));
    };
    window.marketHistoryTestVisibility = (next) => {
      visibility = next;
      document.dispatchEvent(new Event("visibilitychange"));
    };
  });
  return openChronicleFixture(page, baseURL, { routeName: "market", noChronicle: true, market });
}

test("Player waits for the server while keeping selected history, then resumes exactly once", async ({ page, baseURL }, testInfo) => {
  let rateLimit = false;
  let history = points;
  const observed = await mountMarketHistory(page, baseURL, testInfo, {
    assets: [arc],
    respond(asset, url) {
      expect(url.searchParams.get("historyLimit")).toBe("200");
      return rateLimit ? { status: 429, headers: { "retry-after": "40" }, json: { code: "RATE_LIMITED" } }
        : { json: { ok: true, asset, history } };
    },
  });
  const selectedPrice = page.locator("[data-player-market-chart-latest]");
  const historyStatus = page.locator("[data-player-market-history-status]");
  const wait = page.getByText("Price history is temporarily busy. Try again later.", { exact: true });
  const recent = page.getByRole("button", { name: "Last 24 observations" });
  const refresh = page.getByRole("button", { name: "Refresh price history" });
  const readCount = () => observed.paths.filter((path) => path === arcPath).length;
  await expect(historyStatus).toHaveText("Loaded history only");
  await expect(selectedPrice).toHaveText("ECO 8.1251");
  await recent.click();
  const panel = await page.locator("[data-player-market-chart-history]").elementHandle();
  const before = readCount();

  rateLimit = true;
  await refresh.click();
  await expect(wait).toBeVisible();
  await expect(historyStatus).toHaveText("Last loaded history");
  await expect(selectedPrice).toHaveText("ECO 8.1251");
  expect(readCount()).toBe(before + 1);
  rateLimit = false;
  history = [...points, nextPoint];
  await refresh.focus();
  await refresh.press("Enter");
  await refresh.press("Enter");
  await wait.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("market-history-server-wait.png"), scale: "css" });
  await page.clock.fastForward(20_000);
  await page.evaluate(() => {
    window.marketHistoryTestOnline(false);
    window.marketHistoryTestOnline(true);
    window.marketHistoryTestVisibility("hidden");
  });
  expect(readCount()).toBe(before + 1);
  await page.clock.fastForward(24_000);
  expect(readCount()).toBe(before + 1);
  await page.evaluate(() => {
    window.marketHistoryTestVisibility("visible");
    window.marketHistoryTestOnline(true);
  });
  await expect(selectedPrice).toHaveText("ECO 8.2502");
  await expect(historyStatus).toHaveText("Loaded history only");
  await expect(recent).toHaveAttribute("aria-pressed", "true");
  await expect(refresh).toBeFocused();
  expect(await panel.evaluate((element) => element.isConnected)).toBe(true);
  expect(readCount()).toBe(before + 2);
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("a different ticker cannot bypass a selected-history retry window", async ({ page, baseURL }, testInfo) => {
  let blocked = false;
  const observed = await mountMarketHistory(page, baseURL, testInfo, {
    assets: [arc, bel],
    respond(asset) {
      if (blocked) return { status: 503, headers: { "retry-after": "30" }, json: { code: "SERVICE_UNAVAILABLE" } };
      return { json: { ok: true, asset, history: asset === arc ? points : [nextPoint] } };
    },
  });
  const selectedPrice = page.locator("[data-player-market-chart-latest]");
  const refresh = page.getByRole("button", { name: "Refresh price history" });
  const wait = page.getByText("Price history is temporarily busy. Try again later.", { exact: true });
  const detailPaths = () => observed.paths.filter((path) => path === arcPath || path === belPath);
  await expect(selectedPrice).toHaveText("ECO 8.1251");
  const before = detailPaths().length;
  blocked = true;
  await refresh.click();
  await expect(wait).toBeVisible();
  expect(detailPaths().slice(before)).toEqual([arcPath]);
  blocked = false;

  await page.locator('[data-player-market-select="BEL"]').click();
  await expect(page.locator('[data-player-market-select="BEL"]')).toHaveAttribute("aria-pressed", "true");
  await expect(wait).toBeVisible();
  await refresh.press("Enter");
  await page.clock.fastForward(20_000);
  expect(detailPaths().slice(before)).toEqual([arcPath]);
  await page.clock.fastForward(15_000);
  await expect(selectedPrice).toHaveText("ECO 8.2502");
  await expect(wait).toBeHidden();
  expect(detailPaths().slice(before)).toEqual([arcPath, belPath]);
});
