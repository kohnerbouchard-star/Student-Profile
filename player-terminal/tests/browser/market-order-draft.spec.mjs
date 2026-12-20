import { expect, test } from "@playwright/test";

test("a Market quantity edit settles and reselecting its stock restores only that ticket", async ({ page }) => {
  // Boot the installed Player application with its local synthetic preview data.
  await page.route("**/market-draft-fixture?preview=1", route => route.fulfill({
    contentType: "text/html", body: '<!doctype html><div id="playerTerminal"></div>',
  }));
  await page.goto("/market-draft-fixture?preview=1#market");
  await page.evaluate(() => import("/src/main.js"));
  const buy = page.locator('form[data-player-market-order-form="buy-quote"]');
  const sell = page.locator('form[data-player-market-order-form="sell-review"] input[name="quantity"]');
  const quantity = buy.locator('input[name="quantity"]');
  const estimate = buy.locator("[data-player-market-estimated-total]");
  await expect(quantity).toHaveValue("1");
  const openingEstimate = await estimate.textContent();
  const openingSell = await sell.inputValue();
  const selectedStock = page.locator(".is-selected[data-player-market-select]");
  const stockId = await selectedStock.getAttribute("data-player-market-select");

  await page.evaluate(() => {
    const root = document.querySelector("#playerTerminal");
    const probe = { edits: 0, restores: 0, batches: 0 };
    document.addEventListener("input", event => {
      if (event.target.matches('[data-player-market-order-form]')) {
        probe.restores++;
        // Bound a broken implementation so a regression fails without starving the browser.
        if (probe.restores > 4) event.stopImmediatePropagation();
      } else if (event.target.matches('input[name="quantity"]')) {
        probe.edits++;
      }
    }, true);
    const summaries = "[data-player-market-estimated-total], [data-player-market-funded-total], " +
      "[data-player-market-remaining-total], [data-player-market-sell-proceeds]";
    new MutationObserver(records => {
      if (records.some(record => record.target.matches?.(summaries))) probe.batches++;
    }).observe(root, { childList: true, subtree: true });
    window.marketDraftProbe = probe;
  });
  const afterPaint = () => page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { ...window.marketDraftProbe };
  });

  await quantity.fill("2");
  await expect(estimate).not.toHaveText(openingEstimate);
  const editedEstimate = await estimate.textContent();
  const edited = await afterPaint();
  expect(edited).toMatchObject({ edits: 1, restores: 0 });
  expect(edited.batches).toBeGreaterThan(0);
  expect(await afterPaint()).toEqual(edited);

  const original = await buy.elementHandle();
  await page.locator("[data-player-market-select]:not(.is-selected)").first().click();
  await expect(quantity).toHaveValue("1");
  expect(await original.evaluate(form => form.isConnected)).toBe(false);
  await page.locator(`[data-player-market-select="${stockId}"]`).click();
  await expect(quantity).toHaveValue("2");
  await expect(estimate).toHaveText(editedEstimate);
  await expect(sell).toHaveValue(openingSell);
  const restored = await afterPaint();
  expect(restored).toMatchObject({ edits: 1, restores: 1 });
  expect(await afterPaint()).toEqual(restored);
});

test("Market funding exposes the full selected balance and shows validation at the field", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/?preview=1#market");
  const buy = page.locator('form[data-player-market-order-form="buy-quote"]');
  const account = buy.locator('[name="sourceAccountKey1"]');
  const other = account.locator('option[value]:not([value=""])').last();
  const optionText = await other.textContent();
  await account.selectOption(await other.getAttribute("value"));
  await expect(buy.locator("#market-sourceAccountKey1-balance")).toHaveText(`Available: ${optionText}`);
  const sell = page.locator('form[data-player-market-order-form="sell-review"]');
  const quantity = sell.locator('[name="quantity"]');
  await quantity.fill("0");
  await sell.getByRole("button", { name: "Review sale" }).press("Enter");
  await expect(quantity).toBeFocused();
  await expect(quantity).toHaveAttribute("aria-invalid", "true");
  await expect(sell.locator('label:has([name="quantity"]) + [data-player-form-error]')).toBeVisible();
  await quantity.fill("1");
  await expect(sell.locator("[data-player-form-error]")).toHaveCount(0);
});
