import { test, expect } from "@playwright/test";

async function install(page, settlementFailure = null, holdSettlement = false) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.route("**/favicon.ico", (route) => route.fulfill({ status: 204 }));
  await page.goto("/tests/fixtures/");
  await page.setContent('<base href="/"><main id="marketplace"></main>');
  await page.evaluate(async ({ settlementFailure, holdSettlement }) => {
    const { installMarketplaceFundingFlow } = await import("/src/features/marketplace/marketplace-funding-flow.js");
    const { renderMarketplacePage } = await import("/src/pages/marketplace-page.js");
    const fixtures = await import("/tests/fixtures/marketplace-funding.js");
    const { LISTING, ACCOUNT, quoteFixture, orderFixture } = fixtures;
    const mount = document.querySelector("main");
    const quote = structuredClone(quoteFixture);
    quote.reservation.expiresAt = quote.reservation.fundingQuote.expiresAt = new Date(Date.now() + 60000).toISOString();
    const state = { status: "ready", route: "marketplace", ui: { marketplaceListingId: LISTING }, data: {
      session: { gameSessionId: "game-a", currencyCode: "LUM" },
      capabilities: { routes: { marketplace: true }, actions: { marketplacePurchase: true } },
      marketplace: { listings: [{ id: LISTING, quantity: 4, unitPrice: 15, currencyCode: "LUM", version: 3,
        name: "Data Chip", description: "Fixture", condition: "New", category: "Equipment", country: "LUM", seller: "Seller", expiresAt: quote.reservation.expiresAt }], platformFeeRate: 2.5, taxRate: 1 },
      inventory: { items: [] }, bankingFx: { balances: [{ accountKey: ACCOUNT, accountKind: "checking", currencyCode: "LUM", availableAmount: 100 }] },
    } };
    const calls = [], toasts = [], subscribers = new Set();
    let resolveQuote, resolveSettlement, effects = 0, original = null;
    const refreshes = [];
    const config = { authenticated: true, gameSessionId: "game-a", csrfToken: "csrf-a", requestTimeoutMs: 10000, writeCooldownMs: 0,
      apiCall: async (context) => {
        calls.push({ endpoint: context.endpointKey, payload: structuredClone(context.payload), key: context.idempotencyKey });
        if (context.endpointKey === "marketplacePurchase") return new Promise((resolve) => { resolveQuote = resolve; });
        if (settlementFailure) throw settlementFailure;
        if (holdSettlement) return new Promise((resolve) => { resolveSettlement = resolve; });
        if (!original) {
          original = calls.at(-1); effects++;
          throw { code: "REQUEST_TIMEOUT", message: "Committed response lost" };
        }
        const retry = calls.at(-1);
        if (JSON.stringify(retry.payload) !== JSON.stringify(original.payload) || retry.key !== original.key) {
          throw { status: 409, code: "MARKETPLACE_FUNDED_SETTLEMENT_CONFLICT" };
        }
        return { ...orderFixture, order: { ...orderFixture.order, replayed: true } };
      } };
    function render() {
      if (state.route === "banking") {
        mount.innerHTML = `<section data-banking-view><button>Banking</button><output data-banking-balance>${state.data.banking?.available}</output><output data-fx-balance>${state.data.bankingFx.available}</output></section>`;
      } else mount.innerHTML = renderMarketplacePage(state.data, state.ui);
    }
    async function refreshResources(resources) {
      refreshes.push(resources);
      if (!holdSettlement) return;
      if (resources.includes("banking")) state.data.banking = { available: effects ? 84.47 : 100 };
      if (resources.includes("bankingFx")) state.data.bankingFx.available = effects ? 84.47 : 100;
      render();
    }
    const terminal = { getState: () => state, requestRender: render, showToast: (...args) => toasts.push(args), refreshResources,
      subscribe(fn) { subscribers.add(fn); return () => subscribers.delete(fn); } };
    render();
    const flow = installMarketplaceFundingFlow({ mount, terminal, config });
    window.marketplaceHarness = { state, calls, toasts, flow, quote, render, refreshes, refreshResources,
      commitSettlement() { effects++; resolveSettlement(orderFixture); },
      resolveQuote() { resolveQuote(quote); },
      effects: () => effects,
      notify() { render(); for (const fn of subscribers) fn(state); },
    };
  }, { settlementFailure, holdSettlement });
  return errors;
}

test("an edited quote cannot publish or focus settlement", async ({ page }) => {
  const errors = await install(page);
  await page.getByRole("button", { name: "Review exact funding quote" }).click();
  await expect.poll(() => page.evaluate(() => window.marketplaceHarness.calls.length)).toBe(1);
  await page.locator('[name="quantity"]').first().fill("2");
  await page.evaluate(() => window.marketplaceHarness.resolveQuote());
  await expect(page.locator('[data-player-marketplace-funding-form="settlement"]')).toHaveCount(0);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await page.evaluate(() => window.marketplaceHarness.toasts)).toEqual([]);
  expect(errors).toEqual([]);
});

test("lost committed response remains explicitly retryable after expiry and fresh empty reads", async ({ page }) => {
  const errors = await install(page);
  await page.getByRole("button", { name: "Review exact funding quote" }).click();
  await expect.poll(() => page.evaluate(() => window.marketplaceHarness.calls.length)).toBe(1);
  await page.evaluate(() => window.marketplaceHarness.resolveQuote());
  const confirm = page.getByRole("button", { name: "Confirm quoted purchase" });
  await expect(confirm).toBeFocused();
  const review = page.locator("[data-player-marketplace-funding-quote]");
  await expect(review.getByText("1.9126", { exact: true })).toBeVisible();
  await expect(review.getByText("1.98", { exact: true })).toBeVisible();
  await expect(review.getByText("ECO 8.12", { exact: true })).toBeVisible();
  await expect(review.getByText("1%", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const h = window.marketplaceHarness;
    h.state.data.bankingFx.balances = h.state.data.bankingFx.balances.map((account) => ({ ...account, availableAmount: 95 }));
    h.notify();
  });
  await expect(review.getByText("ECO 8.12", { exact: true })).toBeVisible();
  await expect(review.getByText("1.9126", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.marketplaceHarness.calls.length)).toBe(1);
  await confirm.click();
  const retry = page.getByRole("button", { name: "Retry confirmed purchase" });
  await expect(retry).toBeEnabled();
  await page.evaluate(() => {
    const h = window.marketplaceHarness;
    // Fresh reads replace the UI resource after the reservation expires.
    h.state.data.marketplace = { ...h.state.data.marketplace, listings: [], currentFundingQuote: null };
    h.state.data.bankingFx = { balances: [] };
    h.notify();
    h.state.data.marketplace.currentFundingQuote = { ...h.state.data.marketplace.currentFundingQuote, expiresAt: "2000-01-01T00:00:00Z" };
    h.render();
  });
  await expect(retry).toBeEnabled();
  expect(await page.evaluate(() => window.marketplaceHarness.calls.length)).toBe(2);
  await retry.click();
  await expect.poll(() => page.evaluate(() => window.marketplaceHarness.state.data.marketplace.lastFundingOrder?.replayed)).toBe(true);
  expect(await page.evaluate(() => window.marketplaceHarness.effects())).toBe(1);
  expect(await page.evaluate(() => window.marketplaceHarness.calls.length)).toBe(3);
  expect(errors).toEqual([]);
});

for (const code of ["MARKETPLACE_QUOTE_EXPIRED", "MARKETPLACE_INSUFFICIENT_FUNDS"]) {
  test(`authoritative ${code} allows new account selection and exact quote`, async ({ page }) => {
    const errors = await install(page, { status: 409, code });
    await page.evaluate(() => {
      const h = window.marketplaceHarness;
      h.state.data.bankingFx.balances.push({ accountKey: "bac_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", accountKind: "checking", currencyCode: "LUM", availableAmount: 100 });
      h.notify();
    });
    await page.getByRole("button", { name: "Review exact funding quote" }).click();
    await expect.poll(() => page.evaluate(() => window.marketplaceHarness.calls.length)).toBe(1);
    await page.evaluate(() => window.marketplaceHarness.resolveQuote());
    await page.getByRole("button", { name: "Confirm quoted purchase" }).click();
    await expect(page.locator("[data-player-marketplace-funding-error]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry confirmed purchase" })).toHaveCount(0);
    const quoteForm = page.locator('[data-player-marketplace-funding-form="quote"]');
    await expect(quoteForm).toBeVisible();
    await quoteForm.locator('[name="sourceAccountKey"]').first().selectOption("bac_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    await quoteForm.locator('[name="targetAmount"]').first().fill("15.53");
    await page.getByRole("button", { name: "Review exact funding quote" }).click();
    await expect.poll(() => page.evaluate(() => window.marketplaceHarness.calls.length)).toBe(3);
    expect(await page.evaluate(() => window.marketplaceHarness.calls[2].endpoint)).toBe("marketplacePurchase");
    expect(await page.evaluate(() => window.marketplaceHarness.calls[2].payload.allocations[0].sourceAccountKey)).toBe("bac_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    await page.evaluate(() => {
      const h = window.marketplaceHarness;
      h.quote.reservation.fundingQuote.lines[0].sourceAccountKey = "bac_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
      h.resolveQuote();
    });
    await expect(page.getByRole("button", { name: "Confirm quoted purchase" })).toBeEnabled();
    await expect(page.locator("[data-player-marketplace-funding-error]")).toBeHidden();
    expect(errors).toEqual([]);
  });
}

test("held settlement refreshes Banking and FX after navigation without Marketplace publication", async ({ page }) => {
  const errors = await install(page, null, true);
  await page.getByRole("button", { name: "Review exact funding quote" }).click();
  await expect.poll(() => page.evaluate(() => window.marketplaceHarness.calls.length)).toBe(1);
  await page.evaluate(() => window.marketplaceHarness.resolveQuote());
  await page.getByRole("button", { name: "Confirm quoted purchase" }).click();
  await expect.poll(() => page.evaluate(() => window.marketplaceHarness.calls.length)).toBe(2);
  await page.evaluate(async () => {
    const h = window.marketplaceHarness;
    h.state.route = "banking"; h.notify();
    h.toasts.length = 0;
    await h.refreshResources(["banking", "bankingFx"]);
  });
  await expect(page.locator("[data-banking-balance]")).toHaveText("100");
  await expect(page.locator("[data-fx-balance]")).toHaveText("100");
  await page.evaluate(() => window.marketplaceHarness.commitSettlement());
  await expect(page.locator("[data-banking-balance]")).toHaveText("84.47");
  await expect(page.locator("[data-fx-balance]")).toHaveText("84.47");
  expect(await page.evaluate(() => window.marketplaceHarness.refreshes[1])).toEqual(["dashboard", "marketplace", "inventory", "banking", "bankingFx"]);
  expect(await page.evaluate(() => window.marketplaceHarness.toasts)).toEqual([]);
  expect(await page.evaluate(() => window.marketplaceHarness.state.data.marketplace.lastFundingOrder ?? null)).toBeNull();
  await expect(page.locator("[data-player-marketplace-funding-quote]")).toHaveCount(0);
  await expect(page.locator("[data-banking-view]")).toBeVisible();
  expect(errors).toEqual([]);
});
