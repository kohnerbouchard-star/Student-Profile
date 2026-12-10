import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

import {
  ADMIN_V2_FIXTURE_GAME_ID,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const output = process.env.ADMIN_V2_EVIDENCE_DIR
  ? resolve(process.env.ADMIN_V2_EVIDENCE_DIR) : mkdtempSync(join(tmpdir(), "admin-store-usage-"));
const endpoint = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/store/items`;
const receipts = [
  { currencyCode: "CRD", amountDecimal: "1999999999999.97" },
  { currencyCode: "ELD", amountDecimal: "0.00" },
  { currencyCode: "SOL", amountDecimal: null },
];

function items(partial) {
  return [
    ["scoped-store-use", "Current catalog item", {
      purchaseCount: 5, unitsSold: 6, revenue: null,
      completedSystemUsage: { complete: !partial, currencyTotals: receipts, missingCurrencyCount: 1 },
    }],
    ["unused-store-item", "No purchase history", {
      purchaseCount: 0, unitsSold: 0, revenue: 0,
      completedSystemUsage: { complete: !partial, currencyTotals: [], missingCurrencyCount: 0 },
    }],
    ["legacy-store-item", "Legacy projection", { purchaseCount: 2, unitsSold: 2, revenue: 29.73 }],
  ].map(([itemKey, name, purchaseStats], index) => ({
    itemKey, name, purchaseStats, category: "components", price: 99, currencyCode: "ECO",
    stockQuantity: 8, status: "active", visibility: "visible", sourceType: "seeded", sortOrder: index,
  }));
}

mkdirSync(output, { recursive: true });
const fixture = await startAdminV2FixtureServer();
let browser;
try {
  browser = await chromium.launch();
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const label = `${viewport.width}x${viewport.height}`;
    const context = await browser.newContext({ viewport, locale: "en-US", colorScheme: "dark", reducedMotion: "reduce" });
    let partial = false;
    let reads = 0;
    try {
      await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
      await context.addInitScript((session) => {
        sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
        localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
      }, createAdminV2FixtureSession("ready"));
      const page = await context.newPage();
      page.setDefaultTimeout(8_000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route((url) => url.origin === fixture.origin && url.pathname === endpoint, async (route) => {
        assert.equal(route.request().method(), "GET");
        assert.equal(route.request().headers().authorization, undefined);
        reads += 1;
        await route.fulfill({ json: { data: { storeItems: items(partial) } } });
      });
      await page.goto(`${fixture.origin}/admin/v2.html?game=${ADMIN_V2_FIXTURE_GAME_ID}#store`);
      const cell = (key) => page.locator(`tr[data-row-key="${key}"] td[data-column="purchaseStats"]`);
      const usage = cell("scoped-store-use");
      await usage.getByText("5 completed System Store purchases", { exact: true }).waitFor();
      assert.match(await usage.innerText(), /6 units sold.*1,999,999,999,999\.97 CRD.*0\.00 ELD.*Amount unavailable SOL.*Currency unavailable for 1 purchase/su);
      assert.doesNotMatch(await usage.innerText(), /ECO|29\.73/u);
      assert.match(await cell("unused-store-item").innerText(), /No completed System Store purchases/u);
      assert.match(await cell("legacy-store-item").innerText(), /System Store usage unavailable/u);
      await usage.scrollIntoViewIfNeeded();
      const layout = await usage.evaluate((node) => {
        const box = node.getBoundingClientRect();
        return {
          left: box.left, right: box.right,
          widths: [node.clientWidth, node.scrollWidth],
          documentWidths: [document.documentElement.clientWidth, document.documentElement.scrollWidth],
        };
      });
      assert.ok(layout.left >= 0 && layout.right <= viewport.width, label);
      assert.ok(layout.widths[1] <= layout.widths[0] + 1, label);
      assert.deepEqual(layout.documentWidths, [viewport.width, viewport.width], label);
      await page.screenshot({ path: join(output, `admin-store-usage-${label}.png`) });

      partial = true;
      await page.reload();
      await usage.getByText("System Store totals unavailable", { exact: true }).waitFor();
      assert.match(await cell("unused-store-item").innerText(), /System Store totals unavailable/u);
      assert.doesNotMatch(await usage.innerText(), /0\.00 ELD|6 units sold|1,999,999/u);
      assert.deepEqual(errors, []);
      assert.equal(reads, 2, label);
      process.stdout.write(`${JSON.stringify({ label, layout, reads })}\n`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser?.close();
  await fixture.close();
}
