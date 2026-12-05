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
