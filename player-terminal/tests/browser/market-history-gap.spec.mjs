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

  await expectSegments(2);
  await expect(coverage).toHaveText(/30 recorded observations.*1 gap in loaded history/);
  await page.getByRole("button", { name: "Last 24 observations" }).click();
  await expectSegments(1);
  await expect(coverage).toHaveText(/^24 recorded observations[^]* UTC$/);
  await page.getByRole("button", { name: "All observations" }).click();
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

test("the selected Market history renderer preserves adjacent full-range decimal observations across both ranges", async ({ page }) => {
  await page.route("**/market-exact-history-fixture", (route) => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><main></main>",
  }));
  await page.goto("/market-exact-history-fixture");
  await page.evaluate(async () => {
    const { previewData } = await import("/src/data/preview-data.js");
    const { normalizeMarketAssetRead } = await import("/src/api/market-read-model.js");
    const { renderMarketPage } = await import("/src/pages/market-page.js");
    const { installLocalControlsFlow } = await import("/src/features/local-controls/local-controls-flow.js");
    const asset = previewData.market.assets[0];
    const history = Array.from({ length: 26 }, (_, index) => ({
      tickIndex: index + 1,
      price: 100_000_000_000_000,
      priceDecimal: index % 2 ? "99999999999999.9999" : "99999999999999.9998",
      createdAt: new Date(Date.UTC(2026, 6, 18, 4, index === 0 ? 0 : index + 4)).toISOString(),
      ...(index === 0 ? { resolution: "5m" } : {}),
    }));
    const market = normalizeMarketAssetRead({
      asset: { assetId: asset.id, ticker: asset.symbol, companyName: asset.name, listingCurrencyCode: "ECO" },
      history,
    }, { ...previewData.market, assets: [asset] });
    const mount = document.querySelector("main");
    mount.innerHTML = renderMarketPage({ ...previewData, market }, { marketAssetId: asset.id });
    installLocalControlsFlow({
      mount,
      terminal: {
        getState() { throw new Error("Chart controls must not read app state"); },
        showToast() {},
      },
    });
  });

  const line = page.locator(".player-terminal-chart-line");
  const latest = page.locator("[data-player-market-chart-latest]");
  const coverage = page.locator("[data-player-market-chart-coverage]");
  const rises = /^M18\.00,242\.00 L\d+\.\d{2},18\.00/;
  await expect(line).toHaveAttribute("d", rises);
  await expect(latest).toHaveText("ECO 99,999,999,999,999.9999");
  await expect(coverage).toHaveText(/26 recorded observations/);
  await page.getByRole("button", { name: "Last 24 observations" }).click();
  await expect(line).toHaveAttribute("d", rises);
  await expect(latest).toHaveText("ECO 99,999,999,999,999.9999");
  await expect(coverage).toHaveText(/24 recorded observations/);
});
