import { expect, test } from "@playwright/test";

const rate = "1.063723404255319149";
const changed = "1.063723404255319148";
const foreign = "bac_" + "a".repeat(32);

async function reviewSplit(page, missingRate) {
  const response = await page.request.get("/index.html");
  const links = (await response.text()).match(/<link[^>]+rel="stylesheet"[^>]*>/gu);
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(response.url()).origin) return route.abort();
    if (url.pathname !== "/market-fx-test") return route.continue();
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta name="viewport" content="width=device-width,initial-scale=1">${links.join("\n")}</head>
      <body><div id="playerTerminal" class="player-terminal"></div></body></html>` });
  });
  await page.goto("/market-fx-test#market");
  await page.evaluate(async ({ foreign, rate, changed, missingRate }) => {
    const [{ createPlayerTerminal }, { installMarketOrderFlow }, { PlayerApi }, fixture] = await Promise.all([
      import("/src/app.js"), import("/src/features/market/market-order-flow.js"),
      import("/src/api/player-api.js"), import("/tests/fixtures/business-market-fixture.mjs"),
    ]);
    const data = fixture.businessMarketData();
    Object.assign(data.market.assets[0], { currentPriceDecimal: "8.125", price: 8.125 });
    data.bankingFx.currencies = ["NRC", "ELD"].map((currencyCode) => ({ currencyCode, minorUnit: 2 }));
    data.bankingFx.balances.push({ accountKey: foreign, accountKind: "checking", currencyCode: "ELD", availableAmount: "46.30" });
    const probe = globalThis.fxReview = { writes: [], refreshes: 0 };
    PlayerApi.prototype.bootstrap = async function () {
      return this.freshness.track(structuredClone(data), this.freshness.capture([]));
    };
    PlayerApi.prototype.loadRoute = async function () {
      return this.freshness.track({ data: structuredClone(data), errors: {} }, this.freshness.capture(["market"]));
    };
    PlayerApi.prototype.refreshResources = async function (keys) {
      probe.refreshes++;
      const portfolio = structuredClone(data.portfolio);
      portfolio.holdings[0].quantity = 22;
      return this.freshness.track({ data: { portfolio, resourceStatus: { portfolio: { state: "ready" } } },
        errors: {} }, this.freshness.capture(keys));
    };
    const mount = document.getElementById("playerTerminal");
    const terminal = createPlayerTerminal({ mount, config: {
      usePreviewData: true, environment: "development", capabilities: data.capabilities,
    } });
    await new Promise(requestAnimationFrame);
    const config = {
      usePreviewData: false, authenticated: true, csrfToken: "a".repeat(43), writeCooldownMs: 0,
      requestTimeoutMs: 1000,
      apiCall: async ({ endpointKey, payload, idempotencyKey }) => {
        if (endpointKey === "marketAsset") return { ok: true, tickIndex: 1, history: [],
          asset: { ...fixture.listedBusiness(), currentPrice: 8.125, currentPriceDecimal: "8.125" } };
        if (endpointKey !== "marketOrder") throw new Error("Unexpected fixture request");
        probe.writes.push({ payload, key: idempotencyKey });
        const response = fixture.tradeResponse(payload.action, 2);
        const value = response.quote || response.settlement;
        Object.assign(value, { quantityDecimal: "2.0000", grossValue: 16.25, grossValueDecimal: "16.2500" });
        const exchange = { source_account_key: foreign, source_currency_code: "ELD", target_currency_code: "NRC",
          source_minor_unit: 2, target_minor_unit: 2, requires_fx: true, source_debit: "5.88", target_contribution: "6.25",
          spread_rate: "0.01000000", customer_rate: probe.writes.length === 2 ? changed : rate };
        if (missingRate) delete exchange.customer_rate;
        const same = { ...value.funding.lines[0], source_debit: "10", target_contribution: "10",
          source_minor_unit: 2, target_minor_unit: 2 };
        value.funding = { funding_context_kind: "stocks.immediate-buy", funding_context_key: value.quoteKey,
          target_currency_code: "NRC", target_amount: "16.25", target_minor_unit: 2,
          lines: response.quote ? [exchange, same] : [same, exchange] };
        if (response.quote) Object.assign(value, { quotedPrice: 8.125, quotedPriceDecimal: "8.1250" });
        else Object.assign(value, { executionPrice: 8.125, executionPriceDecimal: "8.1250",
          holdingQuantityAfterDecimal: "22.0000", averageCostAfter: 3.0114, averageCostAfterDecimal: "3.0114",
          alreadyCompleted: probe.writes.length === 3 });
        return response;
      },
    };
    installMarketOrderFlow({ mount, terminal, config });
  }, { foreign, rate, changed, missingRate });
  const form = page.locator('form[data-player-market-order-form="buy-quote"]');
  await form.locator('[name="quantity"]').fill("2");
  await form.locator('[name="targetAmount1"]').fill("10");
  await form.locator('[name="sourceAccountKey2"]').selectOption(foreign);
  await form.locator('[name="targetAmount2"]').fill("6.25");
  await form.getByRole("button", { name: "Get a buy quote" }).click();
}

test("Market blocks confirmation when a Checking conversion has no exchange rate", async ({ page }) => {
  await reviewSplit(page, true);
  await expect(page.getByText("We couldn’t verify this buy quote. Review the same terms again.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("[data-player-market-order-confirm]")).toHaveCount(0);
  expect(await page.evaluate(() => fxReview.writes.map(({ payload }) => payload.action))).toEqual(["create_buy_quote"]);
});

test("Market keeps the reviewed FX rate and the original key after a changed settlement", async ({ page }) => {
  await reviewSplit(page, false);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("ELD 5.88 → NRC 6.25");
  await expect(dialog).toContainText("Same currency");
  await expect(dialog).toContainText(`Exchange rate ${rate}`);
  await dialog.getByRole("button", { name: "Confirm purchase" }).click();
  await expect(dialog.getByText("Trade unconfirmed", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("alert")).toBeFocused();
  await expect(dialog.getByRole("alert")).toContainText("Check your holdings and checking activity");
  await expect(dialog).toContainText(`Exchange rate ${rate}`);
  await expect(dialog).not.toContainText(changed);
  await expect(dialog.getByRole("button", { name: "Confirm purchase" })).toHaveCount(0);
  expect(await page.evaluate(() => fxReview.refreshes)).toBe(0);
  await dialog.getByRole("button", { name: "Retry same order" }).click();
  await expect(dialog.getByText("Order already completed", { exact: true })).toBeVisible();
  await expect(dialog).toContainText("No second trade was placed.");
  await expect(dialog).toContainText(`Exchange rate ${rate}`);
  await expect(dialog.locator("[data-player-market-order-confirm]")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => fxReview.refreshes)).toBe(1);
  const calls = await page.evaluate(() => fxReview.writes);
  expect(calls.map(({ payload }) => payload.action)).toEqual(["create_buy_quote", "settle_buy_quote", "settle_buy_quote"]);
  expect(calls[1].payload).toEqual({ action: "settle_buy_quote", quoteKey: expect.stringMatching(/^sbq_[a-f0-9]{32}$/u) });
  expect(calls[1].key).toBeTruthy();
  expect(calls[2]).toEqual(calls[1]);
  const exact = "expectedPriceDecimal" in calls[0].payload;
  expect(calls[0].payload.allocations[1]).toEqual({ sourceAccountKey: foreign,
    ...(exact ? { targetAmountDecimal: "6.25" } : { targetAmount: 6.25 }) });
  console.log(`Validated ${exact ? "decimal" : "numeric"} split payment with original settlement key.`);
});
