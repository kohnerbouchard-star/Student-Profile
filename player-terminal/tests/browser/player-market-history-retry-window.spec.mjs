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

test("Player distinguishes a stale price from revoked or missing history and can retry by keyboard", async ({ page, baseURL }, testInfo) => {
  let status = 200;
  let retry;
  const asset = { ...arc, currentPrice: 9.4212, currentPriceDecimal: "9.4212", changePct: 1 };
  const history = points.map((point) => ({ ...point, tickIndex: point.tickIndex + 17, price: 9.4212, priceDecimal: "9.4212" }));
  await page.clock.install();
  const observed = await openChronicleFixture(page, baseURL, { routeName: "market", noChronicle: true, market: {
    assets: [arc],
    async respond() {
      if (retry) await retry.promise;
      return status === 200 ? { json: { ok: true, asset, history, tickIndex: 43 } }
        : { status, json: { code: "PRIVATE_DIAGNOSTIC" } };
    },
  } });
  const reads = () => observed.paths.filter((path) => path === arcPath).length;
  const price = page.locator(".player-terminal-selected-price > strong");
  const refresh = page.getByRole("button", { name: "Refresh price history" });
  const source = page.locator("[data-player-market-price-source]");
  const frame = page.locator("[data-player-market-chart-history]");
  const rows = page.locator("[data-player-market-observation]");
  await expect(price).toHaveText("ECO 9.4212");
  await expect(rows).toHaveCount(26);
  await expect(source).toBeHidden();

  status = 503;
  await refresh.press("Enter");
  await expect(source).toHaveText("The last loaded price may have changed.");
  await expect(page.locator("[data-player-market-history-status]")).toHaveText("Last loaded history");
  await expect(price).toHaveText("ECO 9.4212");
  await expect(rows).toHaveCount(26);
  await page.getByRole("button", { name: "Last 24 observations" }).focus();
  status = 403;
  await page.clock.fastForward(21_000);
  await expect(frame).toContainText("You don’t have permission to view this asset’s price history.");
  await expect(refresh).toBeFocused();
  await expect(price).toHaveText("ECO 8.1251");
  await expect(source).toHaveText("Showing the last price from the asset directory.");
  await expect(rows).toHaveCount(0);
  await expect(frame).toHaveAttribute("data-player-market-chart-history", "[]");
  await expect(page.locator("[data-player-market-chart-latest]")).toHaveCount(0);
  await expect(page.locator("[data-player-market-chart-coverage]")).toBeEmpty();
  await expect(page.locator("[data-player-market-period-close]")).toBeHidden();
  await expect(page.locator("body")).not.toContainText(/PRIVATE_DIAGNOSTIC|9\.4212/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await expect(refresh).toBeInViewport({ ratio: 0.95 });
  expect(await refresh.evaluate((button) => {
    const { x, y, width, height } = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("access-403.png"), scale: "css" });
  const afterDenial = reads();
  await page.clock.fastForward(45_000);
  expect(reads()).toBe(afterDenial);

  status = 503;
  retry = Promise.withResolvers();
  await refresh.press("Enter");
  await expect(refresh).toHaveAttribute("aria-disabled", "true");
  await expect(source).toHaveText("Showing the last price from the asset directory.");
  await expect(price).toHaveText("ECO 8.1251");
  await expect(rows).toHaveCount(0);
  retry.resolve();
  await expect(page.locator("[data-player-market-chart-feedback]")).toHaveText("We couldn’t load price history. Try again.");
  await expect(source).toHaveText("Showing the last price from the asset directory.");
  await expect(price).toHaveText("ECO 8.1251");
  await expect(rows).toHaveCount(0);

  // The existing transport can retry transient failures, but never a 404.
  const afterTransientRetry = reads();
  expect(afterTransientRetry).toBeGreaterThan(afterDenial);
  status = 404;
  await refresh.press("Enter");
  await expect(frame).toContainText("Price history is no longer available for this asset.");
  await expect(price).toHaveText("ECO 8.1251");
  await expect(rows).toHaveCount(0);
  status = 200;
  await refresh.press("Enter");
  await expect(price).toHaveText("ECO 9.4212");
  await expect(source).toBeHidden();
  await expect(rows).toHaveCount(26);
  expect(reads()).toBe(afterTransientRetry + 2);
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("Player locks the terminal and clears the chart before redirecting on expired history access", async ({ page, baseURL }) => {
  let expired = false;
  await page.clock.install();
  await openChronicleFixture(page, baseURL, { routeName: "market", noChronicle: true, market: {
    assets: [arc],
    respond() {
      return expired ? { status: 401, json: { code: "SESSION_INVALID" } }
        : { json: { ok: true, asset: arc, history: points } };
    },
  } });
  const frame = page.locator("[data-player-market-chart-history]");
  await expect(page.locator("[data-player-market-observation]")).toHaveCount(26);
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  expired = true;
  await page.getByRole("button", { name: "Refresh price history" }).press("Enter");
  await expect(page.locator('[data-player-session-exiting="true"]')).toHaveJSProperty("inert", true);
  await expect(frame).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("Your player session is no longer active.");
});

async function clickHistoryControl(control) {
  // Keep the entire control in view and check where the pointer actually landed before the chart updates.
  await control.evaluate(button => button.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(control).toBeInViewport({ ratio: 1 });
  const delivery = await control.evaluateHandle(button => {
    const hits = [];
    document.addEventListener("click", event => {
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      hits.push(event.isTrusted && event.detail > 0 && button.contains(event.target) && button.contains(hit));
    }, { capture: true, once: true });
    return hits;
  });
  await control.click();
  expect(await delivery.jsonValue()).toEqual([true]);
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
  const wait = page.getByText(/^Price history is temporarily busy\. You can refresh.* at .*\(local time\)\.$/);
  const recent = page.getByRole("button", { name: "Last 24 observations" });
  const refresh = page.getByRole("button", { name: "Refresh price history" });
  const readCount = () => observed.paths.filter((path) => path === arcPath).length;
  await expect(historyStatus).toHaveText("Loaded history only");
  await expect(selectedPrice).toHaveText("ECO 8.1251");
  await clickHistoryControl(recent);
  await expect(recent).toHaveAttribute("aria-pressed", "true");
  const panel = await page.locator("[data-player-market-chart-history]").elementHandle();
  const before = readCount();

  rateLimit = true;
  const [response] = await Promise.all([
    page.waitForResponse(reply => new URL(reply.url()).pathname.endsWith(arcPath)),
    clickHistoryControl(refresh),
  ]);
  expect(response.request().method()).toBe("GET");
  expect(response.status()).toBe(429);
  expect(await response.headerValue("retry-after")).toBe("40");
  await expect(wait).toBeVisible();
  await expect(refresh).toBeDisabled();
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
  await expect(refresh).toBeEnabled();
  await expect(wait).toBeHidden();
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
  const wait = page.getByText(/^Price history is temporarily unavailable\. You can refresh.* at .*\(local time\)\.$/);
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
  await expect(refresh).toBeDisabled();
  await refresh.press("Enter");
  await page.clock.fastForward(20_000);
  expect(detailPaths().slice(before)).toEqual([arcPath]);
  await page.clock.fastForward(15_000);
  await expect(selectedPrice).toHaveText("ECO 8.2502");
  await expect(wait).toBeHidden();
  expect(detailPaths().slice(before)).toEqual([arcPath, belPath]);
});

test("the Player can retry immediately after a short wait without losing focus", async ({ page, baseURL }) => {
  let blocked = false;
  await page.clock.install();
  const observed = await openChronicleFixture(page, baseURL, { routeName: "market", noChronicle: true, market: {
    assets: [arc],
    respond(asset) {
      return blocked ? { status: 429, headers: { "retry-after": "5" }, json: { code: "RATE_LIMITED" } }
        : { json: { ok: true, asset, history: points } };
    },
  } });
  const reads = () => observed.paths.filter((path) => path === arcPath).length;
  const refresh = page.getByRole("button", { name: "Refresh price history" });
  const feedback = page.locator("[data-player-market-chart-feedback]");
  await expect(page.locator("[data-player-market-chart-latest]")).toHaveText("ECO 8.1251");
  const before = reads();
  blocked = true;
  await refresh.press("Enter");
  await expect(feedback).toContainText(/You can refresh.* at/);
  await expect(refresh).toBeDisabled();
  blocked = false;
  await refresh.press("Enter");
  await page.clock.fastForward(6_000);
  await expect(feedback).toHaveText("You can refresh price history now.");
  await expect(refresh).toBeEnabled();
  await expect(refresh).toBeFocused();
  expect(reads()).toBe(before + 1);
  await refresh.press("Enter");
  await expect(feedback).toBeHidden();
  await expect(refresh).toBeFocused();
  expect(reads()).toBe(before + 2);
});

for (const status of [429, 503]) {
  test(`Player keeps a ${status} wait across reopening Market and ignores the retired chart`, async ({ page, baseURL }, testInfo) => {
    let blocked = false;
    const held = Promise.withResolvers();
    const observedAt = new Date("2026-12-15T06:00:00Z");
    await page.clock.install({ time: observedAt });
    const observed = await openChronicleFixture(page, baseURL, { routeName: "market", noChronicle: true, market: {
      assets: [arc, bel],
      async respond(asset) {
        if (blocked) return { status, headers: { "retry-after": "60" },
          json: { code: status === 429 ? "RATE_LIMITED" : "SERVICE_UNAVAILABLE" } };
        if (asset === bel) await held.promise;
        return { json: { ok: true, asset, history: asset === arc ? points : [nextPoint] } };
      },
    } });
    const detail = () => observed.paths.filter((path) => path === arcPath || path === belPath);
    const refresh = page.getByRole("button", { name: "Refresh price history" });
    const feedback = page.locator("[data-player-market-chart-feedback]");
    const price = page.locator("[data-player-market-chart-latest]");
    await expect(price).toHaveText("ECO 8.1251");
    const before = detail().length;
    blocked = true;
    await refresh.press("Enter");
    await expect(feedback).toContainText(/You can refresh.* at .*\(local time\)/);
    const message = await feedback.textContent();
    blocked = false;
    await refresh.press("Enter");
    await page.locator('[data-player-market-select="BEL"]').click();
    await expect(feedback).toHaveText(message);
    await page.evaluate(() => window.Econovaria.playerTerminal.navigate("dashboard"));
    await expect(page.locator('[data-page="dashboard"]')).toBeVisible();
    await page.clock.fastForward(10_000);
    await page.evaluate(() => window.Econovaria.playerTerminal.navigate("market"));
    await expect(feedback).toHaveText(message);
    await page.clock.runFor(1500);
    await expect(refresh).toBeDisabled();
    await refresh.press("Enter");
    await expect(refresh).toBeFocused();
    await feedback.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await expect(feedback).toBeInViewport({ ratio: 0.99 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath(`wait-reopened-${status}.png`), scale: "css" });
    await page.clock.fastForward(30_000);
    await expect(feedback).toHaveText(message);
    expect(detail().slice(before)).toEqual([arcPath]);
    await page.clock.fastForward(23_000);
    await expect.poll(() => detail().slice(before)).toEqual([arcPath, belPath]);
    await expect(feedback).toHaveText("Loading price history…");
    await expect(refresh).toBeDisabled();
    await page.locator('[data-player-market-select="ARC"]').click();
    await expect(price).toHaveText("ECO 8.1251");
    held.resolve();
    await page.clock.runFor(500);
    await expect(feedback).toBeHidden();
    await expect(refresh).toBeEnabled();
    await expect(price).toHaveText("ECO 8.1251");
    expect(detail().slice(before)).toEqual([arcPath, belPath, arcPath]);
    expect(observed.methods.every((method) => method === "GET")).toBe(true);
  });
}
