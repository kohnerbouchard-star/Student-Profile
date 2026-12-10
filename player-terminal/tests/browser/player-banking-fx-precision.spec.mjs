import { expect, test } from "@playwright/test";

async function mountBanking(page, { overrides = {}, unavailable = false, balanceRows } = {}) {
  await page.route("**/*", (route) => new URL(route.request().url()).origin === new URL(test.info().project.use.baseURL).origin
    ? route.continue() : route.abort());
  await page.goto("/?preview=1#banking");
  await expect(page.locator("#player-main-content .player-terminal-page")).toBeVisible();
  return page.evaluate(async ({ overrides, unavailable, balanceRows }) => {
    const [{ renderBankingPage }, { precisionData }, { mergeTerminalRead }] = await Promise.all([
      import("/src/pages/banking-page.js"), import("/tests/fixtures/banking-fx-precision.mjs"),
      import("/src/api/read-model.js"),
    ]);
    let data = precisionData(overrides);
    if (balanceRows) {
      data = mergeTerminalRead(data, "banking", {
        currentBalances: balanceRows.map((row, index) => ({ ...data.bankingFx.balances[index], ...row })),
      });
    }
    if (unavailable) {
      data.bankingFx.currentQuote.feeAmount = null;
      data.bankingFx.currentQuote.referenceRate = "malformed";
      data.capabilities.actions.bankingFxInstant = false;
    }
    const before = JSON.stringify(data.bankingFx.currentQuote);
    const terminal = document.querySelector("#playerTerminal");
    const fixture = terminal.cloneNode(true);
    const pageHost = fixture.querySelector(".player-terminal-page-host");
    pageHost.setAttribute("data-testid", "precision-quote");
    pageHost.innerHTML = renderBankingPage(data);
    terminal.replaceWith(fixture);
    return { unchanged: before === JSON.stringify(data.bankingFx.currentQuote), quoteKey: data.bankingFx.currentQuote.quoteKey };
  }, { overrides, unavailable, balanceRows });
}

function term(page, label) {
  return page.getByTestId("precision-quote").locator("[data-player-banking-fx-quote] dl > div")
    .filter({ has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) }).locator("dd");
}

test("mounted quote retains high, tiny and near-equal exact terms", async ({ page }) => {
  const result = await mountBanking(page);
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
  await mountBanking(page, { overrides: { sourceMinorUnit: 0, targetMinorUnit: 18, sourceAmount: "1000", targetAmount: "0.000000000000000001" } });
  await expect(term(page, "Source debit")).toHaveText("ECO 1,000");
  await expect(term(page, "Expected credit")).toHaveText("ELD 0.000000000000000001");
});

test("mounted history keeps exact order amounts and shows an unreported fee", async ({ page }) => {
  await mountBanking(page);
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
  await mountBanking(page, { unavailable: true });
  await expect(term(page, "Reference rate")).toHaveText("Unavailable");
  await expect(term(page, "Instant fee")).toHaveText("Unavailable · 2.00% separate fee");
  await expect(page.getByTestId("precision-quote").getByRole("button", { name: "Convert instantly" })).toBeDisabled();
});

test("mounted accounts keep exact posted, held and available values distinct", async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 390, height: 844 });
  await mountBanking(page, {
    balanceRows: [
      {
        postedAmount: "999999999999999.012345678901234568",
        heldAmount: "999999999999999.012345678901234567",
        availableAmount: "0.000000000000000001",
      },
      { postedAmount: 0, heldAmount: 0, availableAmount: 0 },
      { postedAmount: 24, heldAmount: null, availableAmount: null },
    ],
  });
  const accounts = page.getByTestId("precision-quote").locator(".player-terminal-bank-card.is-checking");
  const balance = (currency, label) => accounts.filter({ has: page.getByText(currency, { exact: true }) })
    .locator(".player-terminal-bank-balance-breakdown > div")
    .filter({ has: page.getByText(label, { exact: true }) }).locator("dd");
  await expect(balance("ECO", "Posted")).toHaveText("ECO 999,999,999,999,999.012345678901234568");
  await expect(balance("ECO", "Held")).toHaveText("ECO 999,999,999,999,999.012345678901234567");
  await expect(balance("ECO", "Available")).toHaveText("ECO 0.000000000000000001");
  await expect(balance("ELD", "Available")).toHaveText("ELD 0");
  await expect(balance("LUM", "Posted")).toHaveText("LUM 24");
  await expect(balance("LUM", "Held")).toHaveText("Unavailable");
  await expect(balance("LUM", "Available")).toHaveText("Unavailable");
  const exactAccount = accounts.filter({ has: page.getByText("ECO", { exact: true }) });
  expect(await exactAccount.locator("h3, dd").evaluateAll((terms) => terms.every((term) => {
    const text = document.createRange();
    text.selectNodeContents(term);
    return text.getBoundingClientRect().right <= term.getBoundingClientRect().right + 1;
  }))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
