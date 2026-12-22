import { expect, test } from "@playwright/test";

test("the Market chart leaves unrecorded time blank when switching ranges", async ({ page }) => {
  await page.route("**/market-history-gap-fixture", (route) => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><main></main>",
  }));
  await page.goto("/market-history-gap-fixture");
  await page.evaluate(async () => {
    const { previewData } = await import("/src/data/preview-data.js");
    const { renderMarketPage } = await import("/src/pages/market-page.js");
    const { installLocalControlsFlow } = await import("/src/features/local-controls/local-controls-flow.js");
    const { installMarketObservationView } = await import("/src/features/market/market-observation-view.js");
    const start = Date.parse("2026-07-18T00:00:00.000Z");
    const history = Array.from({ length: 30 }, (_, index) => ({
      tickIndex: index + 1,
      price: index + 10,
      createdAt: new Date(start + (index < 2 ? index : index + 1) * 60_000).toISOString(),
    }));
    const asset = { ...previewData.market.assets[0], history };
    const mount = document.querySelector("main");
    mount.innerHTML = renderMarketPage({
      ...previewData,
      market: { ...previewData.market, assets: [asset] },
    }, { marketAssetId: asset.id });
    installMarketObservationView({ mount, terminal: {
      getState: () => ({ status: "ready", route: "market", data: {} }),
    } });
    installLocalControlsFlow({
      mount,
      terminal: { getState() { throw new Error("Chart controls must not read app state"); }, showToast() {} },
    });
  });

  const line = page.locator(".player-terminal-chart-line");
  const fill = page.locator(".player-terminal-chart-area");
  const coverage = page.locator("[data-player-market-chart-coverage]");
  const expectSegments = async (segments) => {
    for (const shape of [line, fill]) {
      await expect(shape).toHaveAttribute("d", segments === 2 ? /^M[^M]+ M[^M]+$/ : /^M[^M]+$/);
      expect(await shape.evaluate((path) => path.getTotalLength())).toBeGreaterThan(0);
    }
  };

  const times = page.locator("[data-player-market-chart-time-axis] time");
  await expect(times.first()).toHaveAttribute("datetime", "2026-07-18T00:00:00.000Z");
  await expect(times.last()).toHaveAttribute("datetime", "2026-07-18T00:30:00.000Z");
  await expectSegments(2);
  await expect(coverage).toHaveText(/30 recorded observations.*1 gap in loaded history/);
  const observations = page.locator("[data-player-market-observations]");
  await observations.locator("summary").press("Enter");
  const picker = observations.getByLabel("Inspect an observation");
  await picker.selectOption({ index: 1 });
  const selected = await picker.inputValue();
  const status = observations.locator("[data-player-market-observation-selection]");
  const originalStatus = await status.textContent();

  await page.getByRole("button", { name: "Last 24 observations" }).click();
  await expect(picker).toHaveValue("");
  await expect(status).toContainText("outside the loaded data");
  await expect(times.first()).toHaveAttribute("datetime", "2026-07-18T00:07:00.000Z");
  await expect(times.last()).toHaveAttribute("datetime", "2026-07-18T00:30:00.000Z");
  await expectSegments(1);
  await expect(coverage).toHaveText(/^24 recorded observations[^]* UTC$/);
  await page.getByRole("button", { name: "All observations" }).click();
  await expect(picker).toHaveValue(selected);
  await expect(status).toHaveText(originalStatus);
  await expect(times.first()).toHaveAttribute("datetime", "2026-07-18T00:00:00.000Z");
  await expectSegments(2);
  await expect(coverage).toHaveText(/1 gap in loaded history/);
});

test("the Market chart plots the archived cadence carried by the Player asset response", async ({ page }) => {
  await page.route("**/market-archive-fixture", (route) => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><main></main>",
  }));
  await page.goto("/market-archive-fixture");
  await page.evaluate(async () => {
    const { previewData } = await import("/src/data/preview-data.js");
    const { normalizeMarketAssetRead } = await import("/src/api/market-read-model.js");
    const { renderMarketPage } = await import("/src/pages/market-page.js");
    const asset = previewData.market.assets[0];
    const timed = [[0, "5m"], [5, "5m"], [10, "5m"], [20, "5m"], [25], [26], [28]];
    const history = timed.map(([minute, resolution], index) => ({
      tickIndex: index + 1,
      price: 10 + index,
      createdAt: new Date(Date.UTC(2026, 6, 18, 4, minute)).toISOString(),
      ...(resolution ? { resolution } : {}),
    }));
    const market = normalizeMarketAssetRead({
      asset: { assetId: asset.id, ticker: asset.symbol, companyName: asset.name, listingCurrencyCode: "ECO" },
      history,
    }, { ...previewData.market, assets: [asset] });
    document.querySelector("main").innerHTML = renderMarketPage({ ...previewData, market }, { marketAssetId: asset.id });
  });

  await expect(page.locator("[data-player-market-chart-coverage]")).toHaveText(/7 recorded observations.*2 gaps in loaded history/);
  await expect(page.locator(".player-terminal-chart-line")).toHaveAttribute("d", /^M[^M]+ M[^M]+$/);
  await expect(page.locator("[data-player-market-chart-isolated-dots]")).toHaveAttribute("d", /^M[^M]+$/);
});

test("Market chart updates loading, empty and cached-failure feedback in place", async ({ page }) => {
  await page.route("**/market-history-feedback-fixture", (route) => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><main></main>",
  }));
  await page.goto("/market-history-feedback-fixture");
  await page.evaluate(async () => {
    const { previewData } = await import("/src/data/preview-data.js");
    const { renderSelectedMarketHistory } = await import("/src/pages/market-page.js");
    const { prepareMarketHistoryPublication } = await import("/src/features/market/market-history-view.js");
    const asset = { ...previewData.market.assets[0], listingCurrencyCode: "ECO" };
    const data = { ...previewData, capabilities: { routes: { market: true }, endpointKeys: { marketAsset: true } } };
    const root = document.querySelector("main");
    const show = (historyRequest, history = []) => {
      const next = document.createElement("div");
      next.innerHTML = renderSelectedMarketHistory(data, {
        ...asset, history, historyRequest, historyStatus: history.length ? "last-loaded" : "unavailable",
      }, {});
      if (root.childElementCount) prepareMarketHistoryPublication(root, next)();
      else root.append(...next.childNodes);
    };
    show("loading");
    globalThis.publishMarketHistoryFixture = show;
  });

  const feedback = page.locator("[data-player-market-chart-feedback]");
  await expect(feedback).toHaveText("Loading price history…");
  await expect(page.getByText("History unavailable", { exact: true })).toHaveCount(0);
  const refresh = page.getByRole("button", { name: "Refresh price history" });
  await refresh.focus();
  await page.evaluate(() => globalThis.publishMarketHistoryFixture("empty"));
  await expect(page.getByText("No prices recorded", { exact: true })).toBeVisible();
  await expect(feedback).toBeHidden();
  await expect(refresh).toBeFocused();

  await page.evaluate(() => globalThis.publishMarketHistoryFixture("failed", [
    { tickIndex: 1, price: 2.75, createdAt: "2026-07-18T00:00:00.000Z" },
  ]));
  await expect(feedback).toHaveText("Couldn’t refresh price history. Showing the last loaded prices.");
  await expect(page.locator("[data-player-market-chart-plot]")).toBeVisible();
  await expect(refresh).toBeFocused();
});
