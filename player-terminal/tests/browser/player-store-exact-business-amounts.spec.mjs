import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const key = (prefix, digit) => prefix + "_" + digit.repeat(32);
const gameSession = { name: "Store amount fixture class", status: "active" };
const player = { playerIdentifier: "CARD-42", displayName: "Store test student", currencyCode: "NRC", status: "active" };
const expiresAt = "2099-08-25T01:03:00.000Z";
const completedAt = "2026-12-10T01:00:00.123Z";
const completedAtExact = "2026-12-10T01:00:00.123456Z";
const csrf = "C".repeat(43);
const sessionCookie = "econovaria_player_session";
const primary = key("bac", "a");
const secondary = key("bac", "b");
const quoteKey = key("quote", "1");
const receiptKey = key("spr", "2");
const offerKey = key("sof", "1");
const quotePath = "/players/me/store/offer-quotes";
const purchasePath = "/players/me/store/offer-purchases";
const receiptPath = "/players/me/store/receipts/" + receiptKey;
const businessProfile = "application/vnd.econovaria.store-business-exact-amounts+json, application/json";
const item = { catalogItemKey: key("itm", "1"), canonicalItemKey: "market_lens", storeItemKey: "market_lens" };
const seller = { offerKey, businessKey: key("biz", "1"), businessName: "Northstar Optics", sellerPartyKey: key("pty", "1"), sellerName: "Northstar Optics" };

test.use({ locale: "en-US" });

const endpoint = (key, pathTemplate, method = "GET") => ({ key, operations: [{ method, pathTemplate }] });

async function mountStore(page, baseURL, testInfo, exact) {
  await page.setViewportSize(testInfo.project.name.includes("mobile")
    ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: sessionCookie, value: "v1.business-amount-fixture.http-only-envelope", url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
    csrfToken: csrf, gameSession, player, storedAt: new Date().toISOString() });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: "window.__ECONOVARIA_RUNTIME_CONFIG__ = " + JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_store_business_amount_fixture",
    }) + ";",
  }));

  const quantity = exact ? 3 : 2;
  const amountPerUnit = exact ? "33333333333333.33" : "48";
  const total = exact ? "99999999999999.99" : "96";
  const commercial = {
    ...item, ...seller, quantity, currencyCode: "NRC", contextDigest: "1".repeat(64), quoteKey,
    unitPrice: Number(amountPerUnit), totalPrice: Number(total),
    ...(exact ? { unitPriceExact: amountPerUnit + "00", totalPriceExact: total + "00" } : {}),
  };
  const funding = {
    fundingContextKind: "store.business-offer", fundingContextKey: quoteKey,
    targetCurrencyCode: "NRC", targetMinorUnit: 2, targetAmount: total,
  };
  const allocation = (lineNumber, sourceAccountKey, amount) => ({
    lineNumber, sourceAccountKey, sourceCurrencyCode: "NRC", sourceMinorUnit: 2,
    targetCurrencyCode: "NRC", targetMinorUnit: 2, targetContribution: amount, sourceDebit: amount,
    referenceRate: "1", customerRate: "1", effectiveRate: "1", spreadRate: "0", requiresFx: false,
  });
  const lines = exact ? [allocation(1, primary, amountPerUnit), allocation(2, secondary, "66666666666666.66")]
    : [allocation(1, primary, total)];
  const fundingKey = key("pfq", "1");
  const balance = (accountKey) => ({
    accountKey, accountKind: "checking", currencyCode: "NRC",
    postedAmount: "90000000000000", heldAmount: "0", availableAmount: "90000000000000",
  });
  const quote = {
    ...commercial, quoteStatus: "created", offerVersion: 3, availableQuantityAtQuote: 5,
    expiresAt, pricingVersion: "business-offer-fixed-price-v2", replayed: false,
    fundingQuote: {
      ...funding, quoteKey: fundingKey, fixingKey: key("fxf", "1"),
      policyVersion: "player-retail-funding-v1", requiresFx: false, expiresAt,
      lines: lines.map((line) => ({ ...line, postedAmount: "90000000000000", heldAmount: "0",
        availableAmount: "90000000000000", roundingDisclosure: "No currency conversion." })),
    },
  };
  const receipt = {
    ...commercial, receiptKey, inventoryTransactionKey: key("itx", "1"), sellerProceeds: Number(total),
    offerVersionBefore: 3, offerVersionAfter: 4, remainingListedQuantity: 5 - quantity, completedAt, alreadyCompleted: false,
    ...(exact ? { sellerProceedsExact: total + "00", completedAtExact } : {}),
    fundingReceipt: {
      ...funding, quoteKey: fundingKey, receiptKey: key("pfr", "2"), bankTransactionKey: key("btx", "2"),
      targetAccountKey: key("bac", "c"), targetReserveDrawAmount: "0", sourceDomain: "store",
      sourceAction: "business_offer_purchase_funding", createdAt: completedAt, lines,
    },
  };
  const calls = [];
  let purchases = 0;
  let receiptReads = 0;
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split("/proxy")[1];
    const method = request.method();
    if ([quotePath, purchasePath, receiptPath].includes(path)) {
      const headers = await request.allHeaders();
      expect(headers.accept).toBe(businessProfile);
      expect(headers.authorization).toBeUndefined();
      expect(headers["x-player-session-token"]).toBeUndefined();
      if (page.context().browser()?.browserType().name() !== "webkit" || headers.cookie) {
        expect(headers.cookie).toContain(sessionCookie + "=");
      }
      if (method === "POST") expect(headers["x-econovaria-csrf-token"]).toBe(csrf);
      calls.push({ path, method, body: request.postDataJSON() });
    }
    if (path === "/players/me") return route.fulfill({ json: {
      ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [],
    } });
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "business-amount-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, store: true, inventory: true }, actions: { storePurchase: true } },
      endpoints: [
        endpoint("bootstrap", "/players/me"), endpoint("dashboard", "/players/me/game/dashboard"),
        endpoint("store", "/players/me/store/items"), endpoint("inventory", "/players/me/inventory"),
        endpoint("banking", "/players/me/ledger"), endpoint("bankingFx", "/players/me/banking/fx"),
        endpoint("storeQuote", "/players/me/store/quotes", "POST"), endpoint("storePurchase", "/players/me/store/purchases", "POST"),
        endpoint("storeOfferQuote", quotePath, "POST"), endpoint("storeOfferPurchase", purchasePath, "POST"),
        endpoint("storeOfferReceipt", "/players/me/store/receipts/:receiptKey"),
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession, me: player, public: {} } });
    if (path === "/players/me/store/items") {
      const availableQuantity = purchases ? 5 - quantity : 5;
      return route.fulfill({ json: {
        ok: true, items: [], products: [{
          ...item, name: "Market Lens", description: "Market intelligence.", category: "equipment", currencyCode: "NRC",
          bestOfferKey: offerKey, bestUnitPrice: Number(amountPerUnit), totalAvailableQuantity: availableQuantity,
          sellerCount: 1, offerCount: 1, updatedAt: completedAt, offers: [{
            ...seller, sellerKind: "business", unitPrice: Number(amountPerUnit), currencyCode: "NRC", availableQuantity,
            status: "active", purchasability: "business_offer", purchasable: true, version: purchases ? 4 : 3,
          }],
        }],
      } });
    }
    if (path === quotePath) return route.fulfill({ json: { ok: true, quote } });
    if (path === purchasePath) {
      purchases += 1;
      return route.fulfill({ json: { ok: true, receipt, refreshRequired: true } });
    }
    if (path === receiptPath) {
      receiptReads += 1;
      if (exact && receiptReads === 1) return route.fulfill({ status: 404, json: { ok: false, code: "store_offer_receipt_not_found" } });
      const reread = { ...receipt, alreadyCompleted: true };
      if (exact && receiptReads === 2) reread.sellerProceedsExact = "99999999999999.9800";
      return route.fulfill({ json: { ok: true, receipt: reread } });
    }
    if (path === "/players/me/banking/fx") return route.fulfill({ json: {
      ok: true, balances: [balance(primary), balance(secondary)], currencies: [{ currencyCode: "NRC", minorUnit: 2 }],
    } });
    if (path === "/players/me/ledger") return route.fulfill({ json: { ok: true, currentBalances: [balance(primary), balance(secondary)], ledgerEntries: [] } });
    if (path === "/players/me/inventory") return route.fulfill({ json: { ok: true, items: [] } });
    return route.fulfill({ status: 404, json: {} });
  });
  return { calls, quantity };
}

function amountRow(dialog, label) {
  return dialog.getByText(label, { exact: true }).locator("..").locator("dd");
}

async function verifyAmountLayout(dialog, label) {
  const layout = await amountRow(dialog, label).evaluate((amount) => {
    const range = document.createRange();
    range.selectNodeContents(amount);
    const box = amount.getBoundingClientRect();
    const body = amount.closest(".player-terminal-modal-body");
    return {
      viewport: [innerWidth, innerHeight],
      amountText: amount.textContent,
      textFits: [...range.getClientRects()].every((line) => line.left >= box.left - 1 && line.right <= box.right + 1),
      bodyOverflow: body.scrollWidth - body.clientWidth,
      documentOverflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
  expect(layout.textFits).toBe(true);
  expect(layout.bodyOverflow).toBeLessThanOrEqual(1);
  expect(layout.documentOverflow).toBeLessThanOrEqual(1);
  return layout;
}

for (const exact of [true, false]) {
  test(`installed Business Store ${exact ? "binds adjacent exact amounts and preserves the receipt" : "accepts an older amount response"}`, async ({ page, baseURL }, testInfo) => {
    const { calls, quantity } = await mountStore(page, baseURL, testInfo, exact);
    await page.goto("/?api=1#store");
    await expect(page.getByRole("heading", { name: "Store", exact: true })).toBeVisible();
    const offer = page.locator(`[data-player-store-offer="${offerKey}"]`);
    await expect(offer).toBeEnabled();
    await offer.click();
    const dialog = page.locator('[role="dialog"][aria-labelledby="storePurchaseModalTitle"]');
    await dialog.locator("[data-player-store-quantity]").fill(String(quantity));
    if (exact) {
      await dialog.locator("[data-player-store-funding-account]").nth(1).selectOption(secondary);
      await dialog.locator("[data-player-store-funding-amount]").first().fill("33333333333333.33");
      await expect(dialog.getByText("Covers the rest in NRC", { exact: true })).toBeVisible();
    }
    await dialog.getByRole("button", { name: "Get quote", exact: true }).click();
    await expect(dialog.getByText("QUOTE READY", { exact: true })).toBeVisible();
    await expect(amountRow(dialog, "UNIT PRICE")).toHaveText(exact ? "NRC 33,333,333,333,333.33" : "NRC 48");
    const formattedTotal = exact ? "NRC 99,999,999,999,999.99" : "NRC 96";
    const quotedTotal = amountRow(dialog, "FINAL TOTAL");
    await expect(quotedTotal).toHaveText(formattedTotal);
    const quoteLayout = await verifyAmountLayout(dialog, "FINAL TOTAL");
    const support = dialog.locator("[data-player-store-support-details]");
    const summary = support.locator("summary");
    await expect(support).toHaveCount(1);
    await expect(summary).toHaveText("Support details");
    await expect(support).not.toHaveAttribute("open", "");
    await expect(dialog.getByText(quoteKey, { exact: true })).not.toBeVisible();
    if (exact) {
      await quotedTotal.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath("business-exact-quote.png"), scale: "css" });
    }
    await summary.click();
    await expect(support.getByText(quoteKey, { exact: true })).toBeVisible();
    await expect(support.getByText(primary, { exact: true })).toBeVisible();
    if (exact) await expect(support.getByText(secondary, { exact: true })).toBeVisible();
    await summary.click();
    await expect(support).not.toHaveAttribute("open", "");

    await dialog.getByRole("button", { name: "Confirm purchase", exact: true }).click();
    await expect(dialog.getByText("PURCHASE COMPLETE", { exact: true })).toBeVisible();
    const totalPaid = amountRow(dialog, "TOTAL PAID");
    await expect(totalPaid).toHaveText(formattedTotal);
    await expect(dialog.locator("time")).toHaveAttribute("datetime", exact ? completedAtExact : completedAt);
    const receiptLayout = await verifyAmountLayout(dialog, "TOTAL PAID");
    await testInfo.attach("store-amount-geometry", { body: JSON.stringify({ quoteLayout, receiptLayout }), contentType: "application/json" });

    const refresh = dialog.getByRole("button", { name: "Refresh purchase details", exact: true });
    if (exact) {
      await expect(refresh).toBeEnabled();
      await expect(dialog.getByText("We couldn’t reload your receipt.", { exact: true })).toBeVisible();
      await totalPaid.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath("business-exact-receipt.png"), scale: "css" });
      await refresh.click();
      await expect(refresh).toBeEnabled();
      await expect(totalPaid).toHaveText(formattedTotal);
      await expect(dialog.getByText("PURCHASE COMPLETE", { exact: true })).toBeVisible();
      await refresh.click();
    }
    await expect(dialog).toHaveAttribute("aria-busy", "false");
    await expect(refresh).toHaveCount(0);
    await expect(totalPaid).toHaveText(formattedTotal);
    await expect(support).not.toHaveAttribute("open", "");
    await expect(dialog.getByText(receiptKey, { exact: true })).not.toBeVisible();
    await summary.click();
    await expect(support.getByText(receiptKey, { exact: true })).toBeVisible();
    await expect(support.getByText(key("itx", "1"), { exact: true })).toBeVisible();
    await expect(support.getByText(key("btx", "2"), { exact: true })).toBeVisible();
    if (exact) {
      await support.getByText(receiptKey, { exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath("business-receipt-support-details.png"), scale: "css" });
    }
    expect(calls.map(({ method, path }) => [method, path])).toEqual([
      ["POST", quotePath], ["POST", purchasePath], ["GET", receiptPath],
      ...(exact ? [["GET", receiptPath], ["GET", receiptPath]] : []),
    ]);
    expect(calls[0].body).toEqual({
      offerKey, quantity, expectedVersion: 3, idempotencyKey: expect.stringMatching(/^ptr_storeOfferQuote_/u),
      allocations: exact ? [{ sourceAccountKey: primary, targetAmount: "33333333333333.33" }, { sourceAccountKey: secondary, targetAmount: null }]
        : [{ sourceAccountKey: primary, targetAmount: null }],
    });
    expect(calls[1].body).toEqual({ quoteKey, idempotencyKey: expect.stringMatching(/^ptr_storeOfferPurchase_/u) });
  });
}
