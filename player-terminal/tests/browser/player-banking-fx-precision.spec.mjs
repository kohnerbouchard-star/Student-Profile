import { expect, test } from "@playwright/test";

async function mountQuote(page, overrides = {}, unavailable = false) {
  await page.route("**/*", (route) => new URL(route.request().url()).origin === new URL(test.info().project.use.baseURL).origin
    ? route.continue() : route.abort());
  await page.goto("/?preview=1#banking");
  await expect(page.locator("#player-main-content .player-terminal-page")).toBeVisible();
  return page.evaluate(async ({ overrides, unavailable }) => {
    const [{ renderBankingPage }, { precisionData }] = await Promise.all([
      import("/src/pages/banking-page.js"), import("/tests/fixtures/banking-fx-precision.mjs"),
    ]);
    const data = precisionData(overrides);
    if (unavailable) {
      data.bankingFx.currentQuote.feeAmount = null;
      data.bankingFx.currentQuote.referenceRate = "malformed";
      data.capabilities.actions.bankingFxInstant = false;
    }
    const before = JSON.stringify(data.bankingFx.currentQuote);
    document.querySelector("#playerTerminal")?.remove();
    const fixture = document.createElement("main");
    fixture.className = "player-terminal-overview player-terminal-page-host";
    fixture.setAttribute("data-testid", "precision-quote");
    fixture.innerHTML = renderBankingPage(data);
    document.body.append(fixture);
    return { unchanged: before === JSON.stringify(data.bankingFx.currentQuote), quoteKey: data.bankingFx.currentQuote.quoteKey };
  }, { overrides, unavailable });
}

function term(page, label) {
  return page.getByTestId("precision-quote").locator("[data-player-banking-fx-quote] dl > div")
    .filter({ has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) }).locator("dd");
}

test("mounted quote retains high, tiny and near-equal exact terms", async ({ page }) => {
  const result = await mountQuote(page);
  expect(result.unchanged).toBe(true);
  await expect(term(page, "Source debit")).toHaveText("ECO 999,999,999,999,999.99");
  await expect(term(page, "Expected credit")).toHaveText("ELD 0.00000001");
  await expect(term(page, "Reference rate")).toHaveText("1.000000000000000001");
  await expect(term(page, "Customer rate")).toHaveText("1");
  await expect(term(page, "Bank spread")).toHaveText("0.0000000000000001%");
  await expect(term(page, "Instant fee")).toHaveText("ECO 0.00 · 2.00% separate fee");
  const form = page.getByTestId("precision-quote").locator('[data-player-banking-fx-form="order"]');
  await expect(form.locator('input[name="quoteKey"]')).toHaveValue(result.quoteKey);
  await expect(form.locator("input")).toHaveCount(1);
  await expect(form.getByRole("button", { name: "Convert instantly" })).toBeEnabled();
  await expect(term(page, "Expected credit")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("mounted quote uses its own zero and eighteen digit currency scales", async ({ page }) => {
  await mountQuote(page, { sourceMinorUnit: 0, targetMinorUnit: 18, sourceAmount: "1000", targetAmount: "0.000000000000000001" });
  await expect(term(page, "Source debit")).toHaveText("ECO 1,000");
  await expect(term(page, "Expected credit")).toHaveText("ELD 0.000000000000000001");
});

test("mounted history keeps exact order amounts and shows an unreported fee", async ({ page }) => {
  await mountQuote(page);
  const orders = page.getByRole("region", { name: "Pending orders 2", exact: true })
    .locator("[data-player-banking-fx-order]");
  await expect(orders).toHaveCount(2);
  await expect(orders.first().getByText("ECO 999,999,999,999,999.99", { exact: true })).toBeVisible();
  await expect(orders.first().getByText("ELD 0.00000001", { exact: true })).toBeVisible();
  await expect(orders.first().getByText("ECO 0", { exact: true })).toBeVisible();
  await expect(orders.last().getByText("Unavailable", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("mounted missing or malformed terms remain unavailable and gates remain closed", async ({ page }) => {
  await mountQuote(page, {}, true);
  await expect(term(page, "Reference rate")).toHaveText("Unavailable");
  await expect(term(page, "Instant fee")).toHaveText("Unavailable · 2.00% separate fee");
  await expect(page.getByTestId("precision-quote").getByRole("button", { name: "Convert instantly" })).toBeDisabled();
});
