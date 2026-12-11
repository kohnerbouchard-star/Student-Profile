import { expect, test } from "@playwright/test";

const BUSINESS_OFFER_KEY = "sof_22222222222222222222222222222222";
const BUSINESS_QUOTE_KEY = "quote_22222222222222222222222222222222";
const BUSINESS_RECEIPT_KEY = "spr_22222222222222222222222222222222";
const BUSINESS_NAME = "Crescent Dynamics";
const NPC_OFFER_KEY = "sof_33333333333333333333333333333333";
const RECEIPT_COMPLETED_AT = "2026-11-01T05:30:00.123Z";
const RECEIPT_COMPLETED_AT_EXACT = "2026-11-01T05:30:00.123456Z";

test.use({ locale: "en-US", timezoneId: "America/Los_Angeles" });

async function configureWritablePreview(page) {
  await page.addInitScript(() => {
    const nativeSetTimeout = globalThis.setTimeout.bind(globalThis);
    globalThis.setTimeout = (callback, delay, ...args) => nativeSetTimeout(
      callback,
      Number(delay) === 180 ? 600 : Number(delay) === 80 ? 450 : delay,
      ...args,
    );
    globalThis.ECONOVARIA_PLAYER_TERMINAL_CONFIG = {
      usePreviewData: true,
      simulatePreviewWrites: true,
      preserveProductSurface: true,
    };
  });
}

async function openStore(page) {
  await page.goto("/?preview=1#store");
  await page.waitForFunction(() => {
    const terminal = globalThis.Econovaria?.playerTerminal;
    const state = terminal?.getState?.();
    return Boolean(
      state?.status === "ready" &&
      state?.route === "store" &&
      document.querySelector(
        '.player-terminal-store-page:not(.player-terminal-route-skeleton):not(.player-terminal-route-error)',
      ),
    );
  });
  await expect(page.getByRole("heading", { name: "Store", exact: true })).toBeVisible();
  await expect(page.locator(".player-terminal-route-skeleton")).toHaveCount(0);
  await expect(page.locator(".player-terminal-route-error")).toHaveCount(0);
}

async function tabTo(page, locator, maximumTabs = 120) {
  for (let index = 0; index < maximumTabs; index += 1) {
    if (await locator.evaluate((element) => document.activeElement === element)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Keyboard focus did not reach ${await locator.getAttribute("aria-label") || "the requested control"}.`);
}

async function expectFocused(locator) {
  await expect.poll(() => locator.evaluate((element) => document.activeElement === element)).toBe(true);
}

async function verifyStoreSupport(dialog, references) {
  const support = dialog.locator("[data-player-store-support-details]");
  const summary = support.locator("summary");
  await expect(support).toHaveCount(1);
  await expect(summary).toHaveText("Support details");
  await expect(support).not.toHaveAttribute("open", "");
  for (const value of references) {
    await expect(dialog.getByText(value, { exact: true })).not.toBeVisible();
  }
  await summary.press("Enter");
  await expect(support).toHaveAttribute("open", "");
  for (const value of references) {
    await expect(support.getByText(value, { exact: true })).toBeVisible();
  }
  await summary.press("Enter");
  await expect(support).not.toHaveAttribute("open", "");
}

async function expectVisibleKeyboardFocus(locator) {
  const indicator = await locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      outlineStyle: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth),
      boxShadow: style.boxShadow,
    };
  });
  expect(indicator.outlineStyle).not.toBe("none");
  expect(indicator.outlineWidth).toBeGreaterThanOrEqual(2);
  expect(indicator.boxShadow).not.toBe("none");
}

async function expectContained(page, selector, { vertical = false } = {}) {
  const geometry = await page.locator(selector).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
      viewportWidth: document.documentElement.clientWidth,
      viewportHeight: document.documentElement.clientHeight,
      documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bodyOverflow: document.body.scrollWidth - document.body.clientWidth,
    };
  });

  expect(geometry.width).toBeGreaterThan(0);
  expect(geometry.height).toBeGreaterThan(0);
  expect(geometry.left).toBeGreaterThanOrEqual(-1);
  expect(geometry.right).toBeLessThanOrEqual(geometry.viewportWidth + 1);
  if (vertical) {
    expect(geometry.top).toBeGreaterThanOrEqual(-1);
    expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewportHeight + 1);
  }
  expect(geometry.documentOverflow).toBeLessThanOrEqual(1);
  expect(geometry.bodyOverflow).toBeLessThanOrEqual(1);
}

async function mountRenderedStoreState(page, fixture) {
  await page.evaluate(async (stateFixture) => {
    const [
      { createEmptyReadModels },
      { previewData },
      { renderRouteSkeleton },
      { renderStorePage },
      { renderModal },
      { resolveStorePurchaseFailure },
    ] = await Promise.all([
      import("/src/data/empty-read-models.js"),
      import("/src/data/preview-data.js"),
      import("/src/components/route-skeletons.js"),
      import("/src/pages/store-page.js"),
      import("/src/components/modal.js"),
      import("/src/features/store/store-purchase-flow.js"),
    ]);

    const host = document.querySelector(".player-terminal-page-host");
    if (!(host instanceof HTMLElement)) throw new Error("The Player route host is unavailable.");

    const item = structuredClone(previewData.store.items[0]);
    const offer = item.offers.find((candidate) => candidate.offerKey === stateFixture.offerKey);
    if (!offer) throw new Error("The Business fixture offer is unavailable.");

    const quote = {
      quoteKey: stateFixture.quoteKey,
      quoteStatus: "created",
      offerKey: offer.offerKey,
      offerVersion: offer.version,
      businessKey: offer.businessKey,
      businessName: offer.businessName,
      sellerPartyKey: offer.sellerPartyKey,
      sellerName: offer.sellerName,
      catalogItemKey: item.catalogItemKey,
      canonicalItemKey: item.canonicalItemKey,
      storeItemKey: item.storeItemKey,
      itemName: item.name,
      quantity: 2,
      availableQuantityAtQuote: offer.availableQuantity,
      unitPrice: offer.unitPrice,
      totalPrice: offer.unitPrice * 2,
      currencyCode: offer.currencyCode,
      expiresAt: "2099-08-25T01:02:00.000Z",
      pricingVersion: "business-offer-fixed-price-v2",
      replayed: false,
      contextDigest: "2".repeat(64),
    };
    const sourceAccount = previewData.bankingFx.balances[0];
    quote.fundingQuote = {
      quoteKey: `pfq_${"2".repeat(32)}`, fundingContextKind: "store.business-offer",
      fundingContextKey: quote.quoteKey, targetCurrencyCode: quote.currencyCode, targetMinorUnit: 2,
      targetAmount: String(quote.totalPrice), fixingKey: `fxf_${"2".repeat(32)}`,
      policyVersion: "player-retail-funding-v1", requiresFx: true, expiresAt: quote.expiresAt,
      lines: [{
        lineNumber: 1, sourceAccountKey: sourceAccount.accountKey,
        sourceCurrencyCode: sourceAccount.currencyCode, sourceMinorUnit: 2,
        targetCurrencyCode: quote.currencyCode, targetMinorUnit: 2,
        postedAmount: String(sourceAccount.postedAmount), heldAmount: String(sourceAccount.heldAmount),
        availableAmount: String(sourceAccount.availableAmount), targetContribution: String(quote.totalPrice),
        sourceDebit: String(quote.totalPrice), referenceRate: "1", customerRate: "0.99",
        effectiveRate: "0.99", spreadRate: "0.01", requiresFx: true,
        roundingDisclosure: "Source debit rounds up; target contribution is exact.",
      }],
    };
    const receipt = {
      receiptKey: stateFixture.receiptKey,
      quoteKey: quote.quoteKey,
      offerKey: quote.offerKey,
      businessKey: quote.businessKey,
      businessName: quote.businessName,
      sellerPartyKey: quote.sellerPartyKey,
      sellerName: quote.sellerName,
      catalogItemKey: quote.catalogItemKey,
      canonicalItemKey: quote.canonicalItemKey,
      storeItemKey: quote.storeItemKey,
      inventoryTransactionKey: `itx_${"2".repeat(32)}`,
      quantity: quote.quantity,
      unitPrice: quote.unitPrice,
      totalPrice: quote.totalPrice,
      sellerProceeds: quote.totalPrice,
      currencyCode: quote.currencyCode,
      offerVersionBefore: quote.offerVersion,
      offerVersionAfter: quote.offerVersion + 1,
      remainingListedQuantity: 1,
      completedAt: "2026-08-25T01:00:30.000Z",
      alreadyCompleted: stateFixture.kind === "replayed",
      contextDigest: quote.contextDigest,
    };
    receipt.fundingReceipt = {
      receiptKey: `pfr_${"4".repeat(32)}`, quoteKey: quote.fundingQuote.quoteKey,
      bankTransactionKey: `btx_${"4".repeat(32)}`, targetAccountKey: `bac_${"9".repeat(32)}`,
      fundingContextKind: quote.fundingQuote.fundingContextKind,
      fundingContextKey: quote.fundingQuote.fundingContextKey,
      targetCurrencyCode: quote.fundingQuote.targetCurrencyCode,
      targetMinorUnit: quote.fundingQuote.targetMinorUnit, targetAmount: quote.fundingQuote.targetAmount,
      targetReserveDrawAmount: "0", sourceDomain: "store",
      sourceAction: "business_offer_purchase_funding", createdAt: receipt.completedAt,
      lines: quote.fundingQuote.lines.map(({ postedAmount, heldAmount, availableAmount, roundingDisclosure, ...line }) => line),
    };
    const data = {
      ...createEmptyReadModels(),
      session: { currencyCode: "ELD" },
      store: structuredClone(previewData.store),
      inventory: { items: [] },
      banking: {
        balances: [{ accountType: "checking", currencyCode: "ELD", balance: 20_000 }],
        checking: { currencyCode: "ELD", available: 20_000 },
      },
      bankingFx: structuredClone(previewData.bankingFx),
      resourceStatus: { bankingFx: { state: "ready" } },
    };

    if (stateFixture.kind === "loading") {
      host.innerHTML = renderRouteSkeleton("store");
      return;
    }
    if (stateFixture.kind === "empty") {
      data.store = { categories: ["All"], items: [] };
      host.innerHTML = renderStorePage(data, { storeCategory: "All" });
      return;
    }
    if (stateFixture.kind === "catalog") {
      host.innerHTML = renderStorePage(data, { storeCategory: "All" });
      return;
    }
    if (stateFixture.kind === "unavailable" || stateFixture.kind === "sold-out") {
      const stateItem = structuredClone(item);
      const stateOffer = stateItem.offers.find((candidate) => candidate.offerKey === stateFixture.offerKey);
      stateOffer.purchasable = false;
      stateOffer.status = stateFixture.kind === "sold-out" ? "active" : "paused";
      stateOffer.availableQuantity = stateFixture.kind === "sold-out" ? 0 : 3;
      stateItem.offers = [stateOffer];
      stateItem.totalAvailableQuantity = 0;
      stateItem.stock = 0;
      stateItem.bestUnitPrice = null;
      stateItem.sellerCount = 0;
      stateItem.offerCount = 1;
      data.store = { categories: ["All", "Equipment"], items: [stateItem] };
      host.innerHTML = renderStorePage(data, { storeCategory: "All" });
      return;
    }
    if (stateFixture.kind === "error") {
      const failure = resolveStorePurchaseFailure({ code: stateFixture.code, status: 409 });
      host.innerHTML = renderModal({
        type: "storePurchase",
        stage: stateFixture.stage,
        item,
        offer,
        purchaseMode: "business_offer",
        quantity: 2,
        quote: stateFixture.stage === "review" ? quote : null,
        receipt: null,
        error: failure.message,
        processing: false,
        currencyCode: offer.currencyCode,
      });
      return;
    }

    host.innerHTML = renderModal({
      type: "storePurchase",
      stage: "receipt",
      item,
      offer,
      purchaseMode: "business_offer",
      quantity: 2,
      quote,
      receipt,
      refreshState: stateFixture.kind === "refresh-pending" ? "pending" : "complete",
      refreshWarning: stateFixture.kind === "refresh-pending"
        ? "Some of your balances, Store stock, or inventory may still be out of date."
        : "",
      processing: false,
      currencyCode: offer.currencyCode,
    });
  }, {
    ...fixture,
    offerKey: BUSINESS_OFFER_KEY,
    quoteKey: BUSINESS_QUOTE_KEY,
    receiptKey: BUSINESS_RECEIPT_KEY,
  });
}

test.beforeEach(async ({ page }) => {
  await configureWritablePreview(page);
});

test("explicit Business offer completes once with keyboard-only modal operation", async ({ page }) => {
  await openStore(page);
  await page.evaluate(async () => {
    const { PreviewTransport } = await import("/src/api/preview-transport.js");
    const request = PreviewTransport.prototype.request;
    const settlementGate = new Promise((release) => {
      globalThis.releaseStoreKeyboardSettlement = release;
    });
    PreviewTransport.prototype.request = async function controlledSettlement(context) {
      if (context.endpointKey === "storeOfferPurchase") await settlementGate;
      return request.call(this, context);
    };
  });

  const product = page.locator(".player-terminal-store-card", { hasText: "Market Lens" });
  await expect(product).toHaveCount(1);
  await expect(product).toContainText("TOTAL STOCK 13 · 3 SELLERS");
  await expect(product.getByRole("list", { name: "Offers for Market Lens" })).toBeVisible();

  const businessRow = product.locator(`[data-player-store-offer-row="${BUSINESS_OFFER_KEY}"]`);
  const businessPurchase = businessRow.locator(`[data-player-store-offer="${BUSINESS_OFFER_KEY}"]`);
  await expect(businessRow).toContainText("BUSINESS");
  await expect(businessRow).toContainText(BUSINESS_NAME);
  await expect(businessRow).toContainText("3 available");
  await expect(businessPurchase).toBeEnabled();
  await expect(businessPurchase).toHaveAttribute(
    "aria-label",
    "Purchase Market Lens from Crescent Dynamics at ELD 2,280 per unit",
  );
  const npcPurchase = product.locator('[data-player-store-offer-row="sof_33333333333333333333333333333333"] [data-player-store-purchase-mode="system_offer"]');
  await expect(npcPurchase).toBeEnabled();

  await tabTo(page, businessPurchase);
  await expectFocused(businessPurchase);
  await expectVisibleKeyboardFocus(businessPurchase);
  await page.keyboard.press("Enter");

  let dialog = page.getByRole("dialog", { name: "Market Lens" });
  const quantity = dialog.locator("[data-player-store-quantity]");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(dialog).toHaveAttribute("aria-describedby", "storePurchaseModalSummary");
  await expect(dialog.locator(".player-terminal-connector-status")).toHaveAttribute("aria-live", "polite");
  await expect(dialog).toContainText("GET A QUOTE");
  await expect(dialog).toContainText("Crescent Dynamics · Business seller");
  await expect(dialog).toContainText("Checking accounts");
  await expect(dialog.locator("[data-player-store-funding-row]")).toHaveCount(3);
  await expect(dialog.locator("[data-player-store-funding-account]").first()).toHaveValue(`bac_${"1".repeat(32)}`);
  await expect(dialog).toContainText("Covers the rest in ELD");
  await expectFocused(quantity);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expectFocused(businessPurchase);

  await page.keyboard.press("Enter");
  dialog = page.getByRole("dialog", { name: "Market Lens" });
  await expectFocused(dialog.locator("[data-player-store-quantity]"));
  await page.keyboard.press("Shift+Tab");
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await expectFocused(close);
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expectFocused(businessPurchase);

  await page.keyboard.press("Enter");
  dialog = page.getByRole("dialog", { name: "Market Lens" });
  const review = dialog.locator("[data-player-store-review]");
  await expectFocused(dialog.locator("[data-player-store-quantity]"));
  await page.keyboard.press("Shift+Tab");
  await expectFocused(dialog.getByRole("button", { name: "Close", exact: true }));
  await page.keyboard.press("Shift+Tab");
  await expectFocused(review);
  await page.keyboard.press("Tab");
  await expectFocused(dialog.getByRole("button", { name: "Close", exact: true }));
  await page.keyboard.press("Tab");
  await expectFocused(dialog.locator("[data-player-store-quantity]"));
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("2");
  await tabTo(page, review, 8);
  await expectFocused(review);
  await page.keyboard.press("Enter");

  dialog = page.getByRole("dialog", { name: "Review Market Lens" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("QUOTE READY");
  await expect(dialog).toContainText("You haven’t been charged.");
  await expect(dialog).toContainText("ITEMMarket Lens");
  await expect(dialog).toContainText("SELLERCrescent Dynamics · Business seller");
  await expect(dialog).toContainText("QUANTITY2");
  await expect(dialog).toContainText("SELLER STOCK AT QUOTE3");
  await expect(dialog).toContainText("UNIT PRICEELD 2,280");
  await expect(dialog).toContainText("FINAL TOTALELD 4,560");
  await expect(dialog).toContainText("PAYMENT QUOTE");
  await expect(dialog).toContainText("CURRENCY EXCHANGE");
  await expect(dialog).toContainText("ELD 4560");
  await expect(dialog).toContainText("Source debit rounds up; target contribution is exact.");

  const reviewClose = dialog.getByRole("button", { name: "Close", exact: true });
  const confirm = dialog.locator("[data-player-store-confirm]");
  await expectFocused(reviewClose);
  await page.keyboard.press("Shift+Tab");
  await expectFocused(confirm);
  await page.keyboard.press("Tab");
  await expectFocused(reviewClose);
  await tabTo(page, dialog.locator("[data-player-store-support-details] summary"), 4);
  await verifyStoreSupport(dialog, [BUSINESS_QUOTE_KEY, "OFFER VERSION", "player-retail-funding-v1"]);
  await tabTo(page, confirm, 4);
  await expectFocused(confirm);
  await page.keyboard.press("Enter");

  await expect(dialog).toHaveAttribute("aria-busy", "true");
  await expect(dialog).toContainText("CHECKING PURCHASE");
  await expect(dialog.locator("[data-player-store-support-details]")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeDisabled();
  await expect(dialog.locator("[data-player-store-edit]")).toBeDisabled();
  await expect(dialog.locator("[data-player-store-confirm]")).toBeDisabled();
  await expectFocused(dialog);
  await page.keyboard.press("Tab");
  await expectFocused(dialog);
  await page.keyboard.press("Shift+Tab");
  await expectFocused(dialog);

  await page.evaluate(() => globalThis.releaseStoreKeyboardSettlement());
  dialog = page.getByRole("dialog", { name: "Market Lens" });
  await expect(dialog).toContainText("PURCHASE RECEIPT");
  await expect(dialog).toContainText("PURCHASE COMPLETE");
  await expect(dialog).toContainText(BUSINESS_NAME);
  await expect(dialog).toContainText("QUANTITY2");
  await expect(dialog).toContainText("TOTAL PAIDELD 4,560");
  await expect(dialog.locator("time")).toHaveAttribute("datetime", /\.\d{3}Z$/u);
  await expect(dialog).toContainText("SELLER STOCK LEFT1");
  await expect(dialog).toContainText("PAYMENT DETAILS");
  await expect(dialog).toContainText("RESERVE DRAWELD 0");
  await expect(dialog.locator("[data-player-store-refresh-retry]")).toHaveCount(0);
  await expect(dialog).toHaveAttribute("aria-busy", "false");

  const receiptClose = dialog.getByRole("button", { name: "Close receipt" });
  await expectFocused(dialog.getByRole("button", { name: "Close", exact: true }));
  await tabTo(page, dialog.locator("[data-player-store-support-details] summary"), 4);
  await verifyStoreSupport(dialog, [BUSINESS_RECEIPT_KEY, BUSINESS_QUOTE_KEY, BUSINESS_OFFER_KEY, `pfr_${"3".repeat(32)}`]);
  await tabTo(page, receiptClose, 6);
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expectFocused(businessPurchase);
  await expect(businessRow).toContainText("1 available");
  await expect(product).toContainText("TOTAL STOCK 11 · 3 SELLERS");

  // A superseded background read can publish its live status after dismissal.
  // Drive that ordering directly, without sleeps or relaxing keyboard checks.
  await page.evaluate(async (offerKey) => {
    const { installLiveStatusPresenter } = await import("/src/realtime/live-status-presenter.js");
    globalThis.storeLiveFocusProbe = {
      opener: document.querySelector(`[data-player-store-offer="${offerKey}"]`),
      presenter: installLiveStatusPresenter({
        mount: document.getElementById("playerTerminal"),
        terminal: globalThis.Econovaria.playerTerminal,
        config: { usePreviewData: false },
      }),
    };
  }, BUSINESS_OFFER_KEY);
  const liveIndicator = page.locator(".player-terminal-topbar-status [data-player-live-status]");
  for (const status of ["updating", "offline", "reconnecting", "connected"]) {
    const presented = await page.evaluate(async (status) => {
      const { updateStoreFromSnapshot } = await import("/src/core/store.js");
      const terminal = globalThis.Econovaria.playerTerminal;
      updateStoreFromSnapshot(terminal.getState(), { live: { status, updatedAt: Date.now(), error: "" } });
      await Promise.resolve(); // The existing presenter publishes in a microtask.
      const indicator = document.querySelector(".player-terminal-topbar-status [data-player-live-status]");
      return { status: indicator?.dataset.playerLiveStatus, live: indicator?.getAttribute("aria-live") };
    }, status);
    expect(presented).toEqual({ status, live: "polite" });
    await expectFocused(businessPurchase);
    await expectVisibleKeyboardFocus(businessPurchase);
    expect(await businessPurchase.evaluate((element) => element === globalThis.storeLiveFocusProbe.opener)).toBe(true);
  }
  await page.evaluate(() => globalThis.Econovaria.playerTerminal.refreshResources(["store"]));
  expect(await businessPurchase.evaluate((element) => element === globalThis.storeLiveFocusProbe.opener)).toBe(false);
  await expect(businessRow).toContainText("1 available");
  await expect(liveIndicator).toHaveAttribute("data-player-live-status", "connected");
  await page.evaluate(() => globalThis.storeLiveFocusProbe.presenter.destroy());
});

test("NPC seller uses the same offer-bound funded Store checkout", async ({ page }) => {
  await openStore(page);
  await page.evaluate(async ({ completedAt, completedAtExact }) => {
    const { PreviewTransport } = await import("/src/api/preview-transport.js");
    const request = PreviewTransport.prototype.request;
    globalThis.__npcStoreFundingAudit = [];
    PreviewTransport.prototype.request = async function auditedNpcStoreRequest(context) {
      if (context.endpointKey === "storeQuote" || context.endpointKey === "storePurchase") {
        globalThis.__npcStoreFundingAudit.push({
          endpointKey: context.endpointKey,
          payload: structuredClone(context.payload),
        });
      }
      const result = await request.call(this, context);
      if (context.endpointKey === "storePurchase") Object.assign(result.receipt, { completedAt, completedAtExact });
      return result;
    };
  }, { completedAt: RECEIPT_COMPLETED_AT, completedAtExact: RECEIPT_COMPLETED_AT_EXACT });

  const product = page.locator(".player-terminal-store-card", { hasText: "Market Lens" });
  const npcRow = product.locator(`[data-player-store-offer-row="${NPC_OFFER_KEY}"]`);
  const npcPurchase = npcRow.locator(`[data-player-store-offer="${NPC_OFFER_KEY}"]`);
  await expect(npcRow).toContainText("NPC");
  await expect(npcRow).toContainText("Crescent Exchange");
  await expect(npcPurchase).toHaveAttribute("data-player-store-purchase-mode", "system_offer");
  await expect(npcPurchase).toBeEnabled();
  await npcPurchase.click();

  let dialog = page.getByRole("dialog", { name: "Market Lens" });
  await expect(dialog).toContainText("Crescent Exchange · NPC seller");
  await dialog.locator("[data-player-store-review]").click();

  dialog = page.getByRole("dialog", { name: "Review Market Lens" });
  await expect(dialog).toContainText("SELLERCrescent Exchange · NPC seller");
  await verifyStoreSupport(dialog, ["OFFER VERSION", NPC_OFFER_KEY]);
  await expect(dialog).toContainText("PAYMENT QUOTE");
  const quoteRequest = await page.evaluate(() => globalThis.__npcStoreFundingAudit
    .find((entry) => entry.endpointKey === "storeQuote"));
  expect(quoteRequest).toMatchObject({
    endpointKey: "storeQuote",
    payload: {
      offerKey: NPC_OFFER_KEY,
      expectedVersion: 2,
      quantity: 1,
    },
  });
  expect(quoteRequest.payload.allocations).toHaveLength(1);
  expect(quoteRequest.payload.allocations[0].sourceAccountKey).toMatch(/^bac_[0-9a-f]{32}$/u);
  await dialog.locator("[data-player-store-confirm]").click();

  dialog = page.getByRole("dialog", { name: "Market Lens" });
  await expect(dialog).toContainText("PURCHASE RECEIPT");
  await expect(dialog).toContainText("Crescent Exchange");
  await expect(dialog).toContainText("UNIT PRICEELD 2,200");
  await expect(dialog.locator("time")).toHaveAttribute("datetime", RECEIPT_COMPLETED_AT_EXACT);
  await expect(dialog.locator("time")).toHaveAttribute("title", RECEIPT_COMPLETED_AT_EXACT);
  await expect(dialog).toContainText("SELLER STOCK LEFT1");
  await expect(dialog).toContainText(NPC_OFFER_KEY);
  await expect(dialog).toContainText(`itx_${"1".repeat(32)}`);
  const purchaseRequest = await page.evaluate(() => globalThis.__npcStoreFundingAudit
    .find((entry) => entry.endpointKey === "storePurchase"));
  expect(purchaseRequest).toEqual({
    endpointKey: "storePurchase",
    payload: { quoteKey: `quote_${"1".repeat(32)}` },
  });
  await expect(npcRow).toContainText("1 available");
});

test("Store preserves the quoted fractional unit, settled currency and exact completion time", async ({ page, isMobile }, testInfo) => {
  const viewport = isMobile ? { width: 320, height: 568 } : { width: 1024, height: 540 };
  await page.setViewportSize(viewport);
  await openStore(page);
  await page.evaluate(async ({ offerKey, completedAt, completedAtExact }) => {
    const { PreviewTransport } = await import("/src/api/preview-transport.js");
    const request = PreviewTransport.prototype.request;
    let fixtureApplied = false;
    globalThis.storeReceiptCalls = [];
    PreviewTransport.prototype.request = async function receiptFixture(context) {
      if (context.endpointKey === "store" && !fixtureApplied) {
        const item = this.storeData.items.find((row) => row.offers.some((offer) => offer.offerKey === offerKey));
        const offer = item.offers.find((row) => row.offerKey === offerKey);
        Object.assign(offer, { unitPrice: 0.0025, availableQuantity: 6 });
        Object.assign(item, { bestUnitPrice: 0.0025, bestOfferKey: offerKey, stock: 16, totalAvailableQuantity: 16 });
        fixtureApplied = true;
      }
      const result = await request.call(this, context);
      if (["storeOfferQuote", "storeOfferPurchase", "storeOfferReceipt"].includes(context.endpointKey)) {
        globalThis.storeReceiptCalls.push({ endpoint: context.endpointKey, payload: context.payload });
      }
      if (context.endpointKey === "storeOfferPurchase" || context.endpointKey === "storeOfferReceipt") {
        Object.assign(result.receipt, { completedAt, completedAtExact });
      }
      return result;
    };
    await globalThis.Econovaria.playerTerminal.refreshResources(["store"]);
  }, { offerKey: BUSINESS_OFFER_KEY, completedAt: RECEIPT_COMPLETED_AT, completedAtExact: RECEIPT_COMPLETED_AT_EXACT });

  const offer = page.locator(`[data-player-store-offer="${BUSINESS_OFFER_KEY}"]`);
  await expect(offer).toHaveAccessibleName(/ELD 0\.0025 per unit/u);
  await offer.click();
  await page.locator("[data-player-store-quantity]").fill("4");
  await page.locator("[data-player-store-funding-account]").first().selectOption(`bac_${"2".repeat(32)}`);
  await page.locator("[data-player-store-review]").click();

  const review = page.getByRole("dialog", { name: "Review Market Lens" });
  await expect(review).toContainText("UNIT PRICEELD 0.0025");
  await expect(review).toContainText("FINAL TOTALELD 0.01");
  await review.getByRole("button", { name: "Confirm purchase" }).click();

  const receipt = page.getByRole("dialog", { name: "Market Lens" });
  const completed = receipt.locator("time");
  await expect(receipt).toContainText("UNIT PRICEELD 0.0025");
  await expect(receipt).toContainText("TOTAL PAIDELD 0.01");
  await expect(completed).toHaveText(/05:30:00.*UTC$/u);
  await expect(completed).toHaveAttribute("datetime", RECEIPT_COMPLETED_AT_EXACT);
  await expect(completed).toHaveAttribute("title", RECEIPT_COMPLETED_AT_EXACT);
  await expect(receipt).toHaveAttribute("aria-busy", "false");
  await expect(receipt.locator("[data-player-store-refresh-retry]")).toHaveCount(0);
  await expectContained(page, '[aria-labelledby="storePurchaseModalTitle"]', { vertical: true });
  await completed.scrollIntoViewIfNeeded();
  const capture = testInfo.outputPath("store-receipt-prices-and-completion.png");
  await page.screenshot({ path: capture });
  await testInfo.attach("Store receipt prices and completion", { path: capture, contentType: "image/png" });
  const calls = await page.evaluate(() => globalThis.storeReceiptCalls);
  expect(calls.map(({ endpoint }) => endpoint)).toEqual(["storeOfferQuote", "storeOfferPurchase", "storeOfferReceipt"]);
  expect(calls[0].payload.quantity).toBe(4);
  expect(calls[1].payload).toEqual({ quoteKey: BUSINESS_QUOTE_KEY });
});

test("committed refresh retries stay read-only across invalid receipt and resource timeout", async ({ page }) => {
  await openStore(page);
  await page.evaluate(async () => {
    const { PreviewTransport } = await import("/src/api/preview-transport.js");
    const terminal = globalThis.Econovaria?.playerTerminal;
    if (!terminal || typeof terminal.refreshResources !== "function") {
      throw new Error("The Player terminal refresh contract is unavailable.");
    }
    const request = PreviewTransport.prototype.request;
    const refreshResources = terminal.refreshResources;
    const audit = {
      settlementCalls: 0,
      receiptReads: 0,
      resourceRefreshes: 0,
    };
    globalThis.__phase10A4CommittedRetryRegression = audit;
    PreviewTransport.prototype.request = async function instrumentedPreviewRequest(context) {
      if (context.endpointKey === "storeOfferPurchase") audit.settlementCalls += 1;
      if (context.endpointKey === "storeOfferReceipt") audit.receiptReads += 1;
      const result = await request.call(this, context);
      if (context.endpointKey === "storeOfferReceipt" && audit.receiptReads === 1) {
        return { ok: true, data: {} };
      }
      return result;
    };
    terminal.refreshResources = async function instrumentedCommittedRefresh(resources) {
      const result = await refreshResources.call(this, resources);
      audit.resourceRefreshes += 1;
      if (audit.resourceRefreshes === 2) {
        return {
          ...result,
          errors: {
            ...(result?.errors || {}),
            dashboard: { code: "REQUEST_TIMEOUT", status: 504 },
          },
        };
      }
      return result;
    };
  });

  const businessPurchase = page.locator(`[data-player-store-offer="${BUSINESS_OFFER_KEY}"]`);
  await businessPurchase.click();
  let dialog = page.getByRole("dialog", { name: "Market Lens" });
  await dialog.locator("[data-player-store-quantity]").fill("2");
  await dialog.locator("[data-player-store-review]").click();
  dialog = page.getByRole("dialog", { name: "Review Market Lens" });
  await dialog.locator("[data-player-store-confirm]").click();

  dialog = page.getByRole("dialog", { name: "Market Lens" });
  await expect(dialog).toContainText("PURCHASE COMPLETE");
  await expect(dialog.locator('[data-player-store-refresh-status="pending"]')).toBeVisible();
  let refreshRetry = dialog.locator("[data-player-store-refresh-retry]");
  await expect(refreshRetry).toBeEnabled();
  await expect.poll(() => page.evaluate(() => globalThis.__phase10A4CommittedRetryRegression)).toEqual({
    settlementCalls: 1,
    receiptReads: 1,
    resourceRefreshes: 1,
  });

  await refreshRetry.click();
  await expect(dialog).toHaveAttribute("aria-busy", "true");
  await expect(dialog).toContainText("PURCHASE COMPLETE");
  await expect(dialog.locator('[data-player-store-refresh-status="pending"]')).toBeVisible();
  refreshRetry = dialog.locator("[data-player-store-refresh-retry]");
  await expect(refreshRetry).toBeEnabled();
  await expect.poll(() => page.evaluate(() => globalThis.__phase10A4CommittedRetryRegression)).toEqual({
    settlementCalls: 1,
    receiptReads: 2,
    resourceRefreshes: 2,
  });

  await refreshRetry.click();
  await expect(dialog).toHaveAttribute("aria-busy", "true");
  await expect(dialog).toContainText("PURCHASE RECEIPT");
  await expect(dialog).toContainText("PURCHASE COMPLETE");
  await expect(dialog.locator("[data-player-store-refresh-status]")).toHaveCount(0);
  await expect(dialog.locator("[data-player-store-refresh-retry]")).toHaveCount(0);
  await expect(dialog).toHaveAttribute("aria-busy", "false");
  await expect.poll(() => page.evaluate(() => globalThis.__phase10A4CommittedRetryRegression)).toEqual({
    settlementCalls: 1,
    receiptReads: 3,
    resourceRefreshes: 3,
  });
});

test("committed receipt navigation does not cancel authoritative convergence", async ({ page }) => {
  await openStore(page);
  const documentMarker = await page.evaluate(async () => {
    const { PreviewTransport } = await import("/src/api/preview-transport.js");
    const request = PreviewTransport.prototype.request;
    globalThis.__phase10A4SettlementCalls = 0;
    PreviewTransport.prototype.request = function instrumentedPreviewRequest(context) {
      if (context.endpointKey === "storeOfferPurchase") globalThis.__phase10A4SettlementCalls += 1;
      return request.call(this, context);
    };
    globalThis.__phase10A4ConvergenceMarker = crypto.randomUUID();
    return globalThis.__phase10A4ConvergenceMarker;
  });
  const businessPurchase = page.locator(`[data-player-store-offer="${BUSINESS_OFFER_KEY}"]`);
  await businessPurchase.click();
  let dialog = page.getByRole("dialog", { name: "Market Lens" });
  await dialog.locator("[data-player-store-quantity]").fill("2");
  await dialog.locator("[data-player-store-review]").click();
  dialog = page.getByRole("dialog", { name: "Review Market Lens" });
  await dialog.locator("[data-player-store-confirm]").click();
  dialog = page.getByRole("dialog", { name: "Market Lens" });
  await expect(dialog).toContainText("PURCHASE RECEIPT");
  await expect(dialog).toHaveAttribute("aria-busy", "true");
  await dialog.getByRole("button", { name: "Open inventory" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-page="inventory"]')).toBeVisible();
  await expect.poll(() => page.evaluate((offerKey) => {
    const items = globalThis.Econovaria?.playerTerminal?.getState?.()?.data?.store?.items || [];
    return items.flatMap((item) => item.offers || [])
      .find((offer) => offer.offerKey === offerKey)?.availableQuantity;
  }, BUSINESS_OFFER_KEY)).toBe(1);
  expect(await page.evaluate(() => globalThis.__phase10A4SettlementCalls)).toBe(1);
  expect(await page.evaluate(() => globalThis.__phase10A4ConvergenceMarker)).toBe(documentMarker);
});

test("rendered Store states remain distinct, safe, and screen-reader legible", async ({ page }) => {
  await openStore(page);

  await mountRenderedStoreState(page, { kind: "loading" });
  const loading = page.locator('[data-skeleton-route="store"]');
  await expect(loading).toBeVisible();
  await expect(loading).toHaveAttribute("role", "status");
  await expect(loading).toHaveAttribute("aria-live", "polite");
  await expect(loading).toHaveAttribute("aria-label", "Loading store inventory");
  await expect(loading.locator('[aria-busy="true"]')).not.toHaveCount(0);
  await expect(loading.locator("button, input, select, textarea")).toHaveCount(0);

  await mountRenderedStoreState(page, { kind: "empty" });
  await expect(page.getByText("No store items available", { exact: true })).toBeVisible();
  await expect(page.locator(".player-terminal-store-card")).toHaveCount(0);

  await mountRenderedStoreState(page, { kind: "unavailable" });
  let businessAction = page.locator(`[data-player-store-offer="${BUSINESS_OFFER_KEY}"]`);
  await expect(businessAction).toBeDisabled();
  await expect(businessAction).toHaveAccessibleName(/Unavailable Market Lens from Crescent Dynamics/);
  await expect(page.locator(`[data-player-store-offer-row="${BUSINESS_OFFER_KEY}"]`)).toContainText("3 available");

  await mountRenderedStoreState(page, { kind: "sold-out" });
  businessAction = page.locator(`[data-player-store-offer="${BUSINESS_OFFER_KEY}"]`);
  await expect(businessAction).toBeDisabled();
  await expect(businessAction).toHaveAccessibleName(/Sold out Market Lens from Crescent Dynamics/);
  await expect(page.locator(".player-terminal-store-card")).toHaveClass(/is-sold-out/);

  const failures = [
    {
      name: "unavailable",
      code: "STORE_OFFER_NOT_AVAILABLE",
      stage: "select",
      message: "This seller offer is no longer available. Refresh the Store and choose another offer.",
    },
    {
      name: "stale",
      code: "STORE_OFFER_VERSION_CONFLICT",
      stage: "select",
      message: "This seller offer changed. Refresh the Store before requesting a new quote.",
    },
    {
      name: "expired",
      code: "STORE_OFFER_SETTLEMENT_QUOTE_EXPIRED",
      stage: "select",
      message: "This Business offer quote expired. Request a new authoritative quote.",
    },
    {
      name: "conflict",
      code: "STORE_OFFER_SETTLEMENT_IDEMPOTENCY_CONFLICT",
      stage: "review",
      message: "This purchase request conflicts with an earlier Store request. Review the receipt or selected offer before retrying.",
    },
    {
      name: "insufficient funds",
      code: "STORE_OFFER_SETTLEMENT_INSUFFICIENT_FUNDS",
      stage: "review",
      message: "You do not have enough available checking funds for this Business offer purchase.",
    },
  ];

  for (const failure of failures) {
    await mountRenderedStoreState(page, { kind: "error", code: failure.code, stage: failure.stage });
    const alert = page.getByRole("alert");
    await expect(alert, failure.name).toBeVisible();
    await expect(alert, failure.name).toHaveText(failure.message);
    await expect(page.getByRole("dialog"), failure.name).toHaveAttribute("aria-describedby", "storePurchaseModalSummary");
  }

  await mountRenderedStoreState(page, { kind: "committed" });
  let receiptDialog = page.getByRole("dialog", { name: "Market Lens" });
  await expect(receiptDialog).toContainText("PURCHASE COMPLETE");
  await verifyStoreSupport(receiptDialog, [BUSINESS_RECEIPT_KEY]);
  await expect(receiptDialog.locator("[data-player-store-refresh-retry]")).toHaveCount(0);

  await mountRenderedStoreState(page, { kind: "replayed" });
  receiptDialog = page.getByRole("dialog", { name: "Market Lens" });
  await expect(receiptDialog).toContainText("ALREADY COMPLETED");
  await expect(receiptDialog).toContainText("This purchase was already completed. You weren’t charged again.");
  await verifyStoreSupport(receiptDialog, [BUSINESS_RECEIPT_KEY]);

  await mountRenderedStoreState(page, { kind: "refresh-pending" });
  receiptDialog = page.getByRole("dialog", { name: "Market Lens" });
  await expect(receiptDialog).toContainText("PURCHASE COMPLETE");
  await expect(receiptDialog.locator('[data-player-store-refresh-status="pending"]')).toBeVisible();
  await expect(receiptDialog).toContainText("Some of your balances, Store stock, or inventory may still be out of date.");
  await expect(receiptDialog.locator("[data-player-store-refresh-retry]")).toBeEnabled();
  await expect(receiptDialog.locator(".player-terminal-connector-status")).toHaveAttribute("aria-live", "polite");
});

for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
  test(`Store recovery follows the retained purchase at ${viewport.width}×${viewport.height}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.includes("mobile"), "The explicit compact viewport matrix runs once in Chromium.");
    await page.setViewportSize(viewport);
    await openStore(page);
    await page.evaluate(async () => {
      const [{ PreviewTransport }, { ApiRequestError }] = await Promise.all([
        import("/src/api/preview-transport.js"),
        import("/src/api/errors.js"),
      ]);
      const request = PreviewTransport.prototype.request;
      const audit = { purchases: [], receiptReads: 0 };
      globalThis.storeRecoveryAudit = audit;
      PreviewTransport.prototype.request = async function loseFirstResponse(context) {
        if (context.endpointKey === "storeOfferPurchase") {
          audit.purchases.push({ key: context.idempotencyKey, quoteKey: context.payload.quoteKey });
          const result = await request.call(this, context);
          if (audit.purchases.length === 1) throw new ApiRequestError("", { code: "REQUEST_TIMEOUT", status: 504 });
          return result;
        }
        if (context.endpointKey === "storeOfferReceipt" && ++audit.receiptReads === 1) return { ok: true, data: {} };
        return request.call(this, context);
      };
    });

    await page.locator(`[data-player-store-offer="${BUSINESS_OFFER_KEY}"]`).click();
    await page.getByRole("button", { name: "Get quote", exact: true }).click();
    const review = page.getByRole("dialog", { name: "Review Market Lens" });
    await expect(review.getByText("QUOTE READY", { exact: true })).toBeVisible();
    await expect(review).toContainText("You haven’t been charged.");
    await review.getByRole("button", { name: "Confirm purchase", exact: true }).click();

    const retry = review.getByRole("button", { name: "Retry same purchase", exact: true });
    await expect(review.getByText("PURCHASE NOT CONFIRMED", { exact: true })).toBeVisible();
    await expect(review).toContainText("Retry the same purchase before placing another order.");
    await expect(review.getByRole("button", { name: "Change quantity" })).toBeDisabled();
    await expect(review.getByText("PURCHASE RECEIPT", { exact: true })).toHaveCount(0);
    await expect(retry).toBeEnabled();
    await expectContained(page, '[aria-labelledby="storePurchaseModalTitle"]', { vertical: true });
    await page.screenshot({ path: testInfo.outputPath("store-purchase-unconfirmed.png") });

    await retry.click();
    const receipt = page.getByRole("dialog", { name: "Market Lens", exact: true });
    await expect(receipt.getByText("ALREADY COMPLETED", { exact: true })).toBeVisible();
    await expect(receipt).toContainText("This purchase was already completed. You weren’t charged again.");
    const refresh = receipt.getByRole("button", { name: "Refresh purchase details", exact: true });
    await expect(receipt.locator('[data-player-store-refresh-status="pending"]')).toHaveText("We couldn’t reload your receipt.");
    await expect(refresh).toBeEnabled();
    await expectContained(page, '[aria-labelledby="storePurchaseModalTitle"]', { vertical: true });
    await page.screenshot({ path: testInfo.outputPath("store-replayed-receipt.png") });

    await refresh.click();
    await expect(refresh).toHaveCount(0);
    await expect(receipt.getByText("ALREADY COMPLETED", { exact: true })).toBeVisible();
    await expect(receipt).toContainText("SELLER STOCK LEFT2");
    const audit = await page.evaluate(() => globalThis.storeRecoveryAudit);
    expect(audit.receiptReads).toBe(2);
    expect(audit.purchases).toHaveLength(2);
    expect(audit.purchases[0].key).toBeTruthy();
    expect(audit.purchases[0].quoteKey).toBe(BUSINESS_QUOTE_KEY);
    expect(audit.purchases[1]).toEqual(audit.purchases[0]);
  });

  test(`Store separates an unreadable receipt from a decline at ${viewport.width}×${viewport.height}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.includes("mobile"), "The explicit compact viewport matrix runs once in Chromium.");
    await page.setViewportSize(viewport);
    await openStore(page);
    await page.evaluate(async () => {
      const [{ PreviewTransport }, { ApiRequestError }] = await Promise.all([
        import("/src/api/preview-transport.js"),
        import("/src/api/errors.js"),
      ]);
      const request = PreviewTransport.prototype.request;
      globalThis.storeConfirmationCalls = 0;
      PreviewTransport.prototype.request = async function checkReceiptBoundary(context) {
        if (context.endpointKey !== "storeOfferPurchase") return request.call(this, context);
        globalThis.storeConfirmationCalls += 1;
        if (globalThis.storeConfirmationCalls === 1) {
          throw new ApiRequestError("", { code: "STORE_OFFER_SETTLEMENT_INSUFFICIENT_FUNDS", status: 409 });
        }
        const result = await request.call(this, context);
        return { ...result, receipt: { ...result.receipt, sellerName: "Wrong seller" } };
      };
    });

    await page.locator(`[data-player-store-offer="${BUSINESS_OFFER_KEY}"]`).click();
    await page.getByRole("button", { name: "Get quote", exact: true }).click();
    const review = page.getByRole("dialog", { name: "Review Market Lens" });
    const confirm = review.getByRole("button", { name: "Confirm purchase", exact: true });
    await confirm.click();
    await expect(review.getByText("PURCHASE DECLINED", { exact: true })).toBeVisible();
    await expect(review).toContainText("You do not have enough available checking funds for this Business offer purchase.");
    await expect(review.getByRole("button", { name: "Change quantity" })).toBeEnabled();
    await expect(review.getByRole("button", { name: "Retry same purchase" })).toHaveCount(0);

    await confirm.click();
    await expect(review.getByText("PURCHASE NOT CONFIRMED", { exact: true })).toBeVisible();
    await expect(review).toContainText("Check your balances and inventory before buying again.");
    await expect(review.locator("[data-player-store-confirm]")).toHaveCount(0);
    await expect(review.getByRole("button", { name: "Change quantity" })).toBeDisabled();
    await expect(review.getByText("PURCHASE RECEIPT", { exact: true })).toHaveCount(0);
    await expectContained(page, '[aria-labelledby="storePurchaseModalTitle"]', { vertical: true });
    await page.screenshot({ path: testInfo.outputPath("store-receipt-unavailable.png") });
    await page.keyboard.press("Escape");
    await expect(review).toHaveCount(0);
    expect(await page.evaluate(() => globalThis.storeConfirmationCalls)).toBe(2);
  });
}

test("Business offer and modal reflow at desktop, tablet, and Pixel-class bounds", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "The explicit viewport matrix runs once in Chromium; the keyboard journey still runs in the Pixel 7 project.");

  const viewports = [
    { name: "desktop", width: 1440, height: 900, columns: 3 },
    { name: "tablet", width: 1024, height: 768, columns: 2 },
    { name: "Pixel 7 class", width: 412, height: 915, columns: 1 },
  ];

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await openStore(page);

    const gridColumns = await page.locator(".player-terminal-catalog-grid").evaluate((element) =>
      getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean).length
    );
    expect(gridColumns, viewport.name).toBe(viewport.columns);

    const businessButton = page.locator(`[data-player-store-offer="${BUSINESS_OFFER_KEY}"]`);
    await expect(businessButton, viewport.name).toBeVisible();
    await expect(businessButton, viewport.name).toBeEnabled();
    await expectContained(page, ".player-terminal-store-page");

    const buttonHeight = await businessButton.evaluate((element) => element.getBoundingClientRect().height);
    expect(buttonHeight, viewport.name).toBeGreaterThanOrEqual(viewport.width <= 412 ? 44 : 40);

    await businessButton.click();
    await expect(page.getByRole("dialog", { name: "Market Lens" })).toBeVisible();
    await expectContained(page, '[aria-labelledby="storePurchaseModalTitle"]', { vertical: true });
    await page.keyboard.press("Escape");
  }
});

test("Store purchase reveals initial keyboard focus within the dialog on short screens", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "The explicit short viewport matrix runs once in Chromium.");

  for (const viewport of [{ width: 1024, height: 540 }, { width: 320, height: 568 }]) {
    await page.setViewportSize(viewport);
    await openStore(page);
    const offer = page.locator(`[data-player-store-offer="${BUSINESS_OFFER_KEY}"]`);
    await offer.scrollIntoViewIfNeeded();
    await offer.focus();
    const before = await page.evaluate(() => window.scrollY);

    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Market Lens", exact: true });
    const quantity = dialog.locator("[data-player-store-quantity]");
    await expectFocused(quantity);
    const geometry = await quantity.evaluate((input) => {
      const body = input.closest(".player-terminal-modal-body");
      const backdrop = input.closest(".player-terminal-modal-backdrop");
      const field = input.getBoundingClientRect();
      const bodyBounds = body.getBoundingClientRect();
      return {
        fieldVisible: field.top >= bodyBounds.top && field.bottom <= bodyBounds.bottom &&
          field.left >= bodyBounds.left && field.right <= bodyBounds.right &&
          document.elementFromPoint(field.x + field.width / 2, field.y + field.height / 2) === input,
        focusVisible: input.matches(":focus-visible"),
        localScroll: body.scrollTop > 0 && body.scrollHeight > body.clientHeight,
        horizontalOverflow: Math.max(body.scrollWidth - body.clientWidth, backdrop.scrollWidth - backdrop.clientWidth),
      };
    });
    expect(geometry.fieldVisible).toBe(true);
    expect(geometry.focusVisible).toBe(true);
    expect(geometry.localScroll).toBe(true);
    expect(geometry.horizontalOverflow).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expectFocused(offer);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
  }
});

test("200 percent zoom-equivalent reflow and reduced motion preserve the Business action", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "Zoom-equivalent reflow runs once from the desktop Chromium baseline.");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 720, height: 900 });
  await openStore(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
    document.documentElement.dataset.playerZoomAcceptance = "200-percent";
  });

  await expect(page.locator("html")).toHaveAttribute("data-player-zoom-acceptance", "200-percent");
  await expect(page.locator(".player-terminal-mobile-nav")).toBeVisible();
  await expect(page.locator(`[data-player-store-offer="${BUSINESS_OFFER_KEY}"]`)).toBeVisible();
  await expectContained(page, ".player-terminal-store-page");

  await mountRenderedStoreState(page, { kind: "loading" });
  const animationName = await page.locator(".player-terminal-skeleton-shape").first().evaluate((element) =>
    getComputedStyle(element).animationName
  );
  expect(animationName).toBe("none");

  await mountRenderedStoreState(page, { kind: "catalog" });
  await page.locator(`[data-player-store-offer="${BUSINESS_OFFER_KEY}"]`).click();
  await expect(page.getByRole("dialog", { name: "Market Lens" })).toBeVisible();
  await expectContained(page, '[aria-labelledby="storePurchaseModalTitle"]', { vertical: true });
});
