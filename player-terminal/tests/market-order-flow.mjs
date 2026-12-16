import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { installMarketOrderFlow, renderMarketOrderDialog } from "../src/features/market/market-order-flow.js";
import { createIdempotencyKey, createRequestId } from "../src/api/request-context.js";
import { exactSellDraft, exactSellTerms, requireExactSellResult } from "../src/features/market/market-sell-review.js";
import { marketShareQuantityLabel } from "../src/features/market/market-values.js";

import { renderMarketPage } from "../src/pages/market-page.js";
import { reportedMarketStatus } from "../src/features/market/reported-market-status.js";
import { ACCOUNT, TICKER, businessMarketData } from "./fixtures/business-market-fixture.mjs";

const ASSET_UUID = "00000000-0000-4000-8000-000000000101";
const QUOTE = "sbq_11111111111111111111111111111111";
const SOURCE = "bac_22222222222222222222222222222222";
const DESTINATION = "bac_33333333333333333333333333333333";
const SETTLEMENT = "btx_44444444444444444444444444444444";

const cryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
try {
  let calls = 0;
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { getRandomValues: (bytes) => bytes.fill(++calls) },
  });
  assert.equal(createRequestId(), `ptr_${"01".repeat(16)}`);
  assert.equal(createIdempotencyKey("marketTrade"), `ptr_marketTrade_${"02".repeat(16)}`);
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: {} });
  assert.throws(() => createIdempotencyKey("marketTrade"), /Secure randomness is unavailable/);
} finally {
  if (cryptoDescriptor) Object.defineProperty(globalThis, "crypto", cryptoDescriptor);
  else delete globalThis.crypto;
}

const asset = {
  id: ASSET_UUID,
  symbol: "NOV",
  name: "Novaria Industries",
  price: 25,
  listingCurrencyCode: "XAL",
  owned: 12,
};
const funding = {
  quote_key: "pfq_55555555555555555555555555555555",
  lines: [{
    source_account_key: SOURCE,
    source_currency_code: "NOR",
    target_currency_code: "XAL",
    source_debit: "102.0049",
    target_contribution: 100,
    customer_rate: "0.980392123456789123",
    requires_fx: true,
  }],
};

const quote = renderMarketOrderDialog({
  stage: "buy-quote",
  side: "buy",
  asset,
  quantity: 4,
  expectedTickIndex: 42,
  currencyCode: "XAL",
  quote: {
    quoteKey: QUOTE,
    ticker: "NOV",
    listingCurrencyCode: "XAL",
    quantity: 4,
    quotedPrice: 25,
    priceTickIndex: 42,
    grossValue: 100,
    expiresAt: "2099-08-30T12:00:00.000Z",
    funding,
  },
  error: "",
});
assert.ok(quote.includes("Buy quote"));
assert.ok(quote.includes("Confirmation required"));
assert.ok(quote.includes(QUOTE));
assert.ok(quote.includes("FUNDED"));
assert.ok(quote.includes("REMAINING"));
assert.ok(quote.includes("EXPIRES"));
assert.ok(quote.includes("Confirm purchase"));
assert.ok(quote.includes("Payment breakdown"));
assert.ok(quote.includes(SOURCE));
assert.ok(quote.includes("NOR 102.0049 → XAL 100"));
assert.ok(quote.includes("Exchange rate 0.980392123456789123"));
assert.ok(!quote.includes(ASSET_UUID));

const visibleQuote = quote.split("<details")[0];
assert.ok(visibleQuote.includes("NOR Checking"));
assert.ok(visibleQuote.includes('datetime="2099-08-30T12:00:00.000Z"'));
assert.ok(!visibleQuote.includes(QUOTE) && !visibleQuote.includes(SOURCE) && !visibleQuote.includes("#42"));
assert.match(quote, /<dt>Quote reference<\/dt><dd>sbq_[a-f0-9]{32}<\/dd>/u);
assert.ok(quote.includes("<dt>Price tick</dt><dd>#42</dd>"));

const duplicateFunding = {
  lines: [
    ...funding.lines,
    { ...funding.lines[0], source_account_key: DESTINATION },
    { ...funding.lines[0], source_account_key: "", source_currency_code: "" },
  ],
};
const distinctPaymentRows = renderMarketOrderDialog({
  stage: "buy-quote", side: "buy", asset, quantity: 4,
  quote: { quoteKey: QUOTE, listingCurrencyCode: "XAL", priceTickIndex: 0, grossValue: 100, funding: duplicateFunding },
});
assert.ok(distinctPaymentRows.includes("NOR Checking · payment 1"));
assert.ok(distinctPaymentRows.includes("NOR Checking · payment 2"));
assert.ok(distinctPaymentRows.includes("Checking payment 3"));
assert.ok(distinctPaymentRows.includes("Unavailable → XAL 100"));
assert.ok(distinctPaymentRows.includes("<dt>Price tick</dt><dd>#0</dd>"));
assert.ok(!distinctPaymentRows.includes("XAL 102.0049"));

const expired = renderMarketOrderDialog({
  stage: "buy-quote",
  side: "buy",
  asset,
  quantity: 4,
  currencyCode: "XAL",
  quote: {
    quoteKey: QUOTE,
    listingCurrencyCode: "XAL",
    quantity: 4,
    quotedPrice: 25,
    priceTickIndex: 42,
    grossValue: 100,
    expiresAt: "2000-01-01T00:00:00.000Z",
    funding,
  },
});
assert.ok(expired.includes("Quote expired"));
assert.match(expired, /data-player-market-order-confirm disabled/);
assert.match(expired, /This buy quote expired\. Close it to get a new quote\./);
assert.ok(!expired.includes("Confirm purchase") && !expired.includes("Confirmation required"));
const elapsed = { stage: "buy-quote", side: "buy", quantity: 4, asset, quote: { expiresAt: "2000-01-01T00:00:00Z", funding } };
const expiredRetry = renderMarketOrderDialog({ ...elapsed, confirmation: "unconfirmed", retrySameOrder: true });
assert.match(expiredRetry, /Trade unconfirmed/);
assert.match(expiredRetry, /This quote expired\. Check your holdings and checking activity/);
assert.match(expiredRetry, /data-player-market-order-confirm disabled>Retry unavailable/);
assert.doesNotMatch(expiredRetry, /Confirm purchase|Retry same order|Order declined|get a new quote/);
const declined = renderMarketOrderDialog({ ...elapsed, confirmation: "rejected", error: "The price changed." });
assert.match(declined, /Order declined/);
assert.match(declined, /The price changed\./);
assert.doesNotMatch(declined, /Quote expired|Trade unconfirmed/);

const sellReview = renderMarketOrderDialog({
  stage: "sell-review",
  side: "sell",
  asset,
  ticker: "NOV",
  quantity: 2,
  expectedPrice: 25,
  expectedTickIndex: 43,
  estimatedGross: 50,
  currencyCode: "XAL",
  destinationAccount: { accountKey: DESTINATION, currencyCode: "XAL" },
  payload: { destinationAccountKey: DESTINATION },
  error: "",
});
assert.ok(sellReview.includes("Sale review"));
assert.ok(sellReview.includes("Confirmation required"));
assert.ok(sellReview.includes("ESTIMATED PROCEEDS"));
assert.ok(sellReview.includes("<dt>DESTINATION</dt><dd>XAL Checking</dd>"));
assert.ok(sellReview.includes(`<dt>Account reference</dt><dd>${DESTINATION}</dd>`));
assert.ok(sellReview.includes("Sale proceeds go to your XAL checking account. This sale does not convert currencies."));
assert.ok(!sellReview.includes("Banking FX"));
assert.ok(!sellReview.includes(ASSET_UUID));

const buyReceipt = renderMarketOrderDialog({
  stage: "receipt",
  side: "buy",
  asset,
  quantity: 4,
  currencyCode: "XAL",
  quote: { quoteKey: QUOTE, funding },
  settlement: {
    quoteKey: QUOTE,
    ticker: "NOV",
    listingCurrencyCode: "XAL",
    quantity: 4,
    executionPrice: 25,
    priceTickIndex: 42,
    grossValue: 100,
    holdingQuantityAfter: 16,
    averageCostAfter: 0.0049,
    filledAt: "2026-08-30T12:00:00.000Z",
    alreadyCompleted: true,
    funding,
  },
  refreshWarning: "",
});
assert.ok(buyReceipt.includes("Trade receipt"));
assert.ok(buyReceipt.includes("Order already completed"));
assert.ok(buyReceipt.includes(QUOTE));
assert.ok(buyReceipt.includes("16 shares"));
assert.ok(buyReceipt.includes("<dt>AVERAGE COST</dt><dd>XAL 0.0049</dd>"));
assert.ok(buyReceipt.includes("Payment breakdown"));
assert.ok(buyReceipt.includes('datetime="2026-08-30T12:00:00.000Z"'));
assert.ok(!buyReceipt.split("<details")[0].includes(QUOTE));
assert.ok(!buyReceipt.split("<details")[0].includes(SOURCE));
assert.ok(!buyReceipt.split("<details")[0].includes("#42"));
assert.ok(!buyReceipt.includes(ASSET_UUID));

const sellReceipt = renderMarketOrderDialog({
  stage: "receipt",
  side: "sell",
  asset,
  quantity: 2,
  currencyCode: "XAL",
  settlement: {
    ticker: "NOV",
    listingCurrencyCode: "XAL",
    quantity: 2,
    executionPrice: 25,
    priceTickIndex: 43,
    grossValue: 50,
    holdingQuantityAfter: 10,
    averageCostAfter: 24,
    filledAt: "2026-08-30T12:01:00.000Z",
    destinationAccountKey: DESTINATION,
    settlementTransactionKey: SETTLEMENT,
    alreadyCompleted: false,
  },
  refreshWarning: "The trade completed, but balances, holdings, and market data could not be refreshed.",
});
assert.ok(sellReceipt.includes("Trade complete"));
assert.ok(sellReceipt.includes("<dt>DESTINATION</dt><dd>XAL Checking</dd>"));
assert.ok(sellReceipt.includes(`<dt>Account reference</dt><dd>${DESTINATION}</dd>`));
assert.ok(sellReceipt.includes(`<dt>Settlement reference</dt><dd>${SETTLEMENT}</dd>`));
assert.ok(!sellReceipt.includes(ASSET_UUID));

const preciseAsset = { ...asset, currentPriceDecimal: "999999999999.9997" };
const exactSellTermsForAsset = exactSellTerms({ bankingFx: { currencies: [{ currencyCode: "XAL", minorUnit: 2 }] } }, preciseAsset, "0.0001");
assert.equal(exactSellTermsForAsset.grossDecimal, "100000000");
const exactSalePayload = exactSellDraft(exactSellTermsForAsset, {
  ticker: "NOV", quantity: "0.0001", expectedTickIndex: "42", destinationAccountKey: DESTINATION,
});
assert.equal(exactSalePayload.expectedPriceDecimal, "999999999999.9997");
assert.ok(!Object.hasOwn(exactSalePayload, "expectedPrice"));
const exactSell = { terms: exactSellTermsForAsset, payload: exactSalePayload };
const exactSaleReview = renderMarketOrderDialog({
  stage: "sell-review", side: "sell", asset: preciseAsset, quantity: exactSalePayload.quantity,
  currencyCode: "XAL", destinationAccount: { accountKey: DESTINATION, currencyCode: "XAL" }, exactSell,
});
assert.ok(exactSaleReview.includes("Sell 0.0001 NOV"));
assert.ok(exactSaleReview.includes("XAL 999,999,999,999.9997"));
assert.ok(exactSaleReview.includes("XAL 100,000,000.00"));
assert.deepEqual([...exactSaleReview.matchAll(/<dt>([^<]+)<\/dt>/g)].slice(0, 4).map(match => match[1]),
  ["EXPECTED PRICE PER SHARE", "ESTIMATED PROCEEDS", "DESTINATION", "QUANTITY"]);
const exactSaleReceipt = {
  ticker: "NOV", listingCurrencyCode: "XAL", quantityDecimal: "0.0001", executionPriceDecimal: "999999999999.9997",
  priceTickIndex: 42, grossValueDecimal: "100000000.0000", holdingQuantityAfterDecimal: "0.0000",
  averageCostAfterDecimal: "999999999999.9997", filledAt: "2026-08-30T12:01:00.000Z",
  destinationAccountKey: DESTINATION, settlementTransactionKey: SETTLEMENT, alreadyCompleted: true,
};
const exactSaleResult = { ok: true, action: "settle_sell", settlement: exactSaleReceipt };
assert.doesNotThrow(() => requireExactSellResult(exactSaleResult, exactSell));
for (const side of ["buy", "sell"]) {
  for (const [holding, expected] of [["0.0000", "0 shares"], ["1.0000", "1 share"], ["1.0001", "1.0001 shares"], ["2.0000", "2 shares"]]) {
    const receipt = renderMarketOrderDialog({
      stage: "receipt", side, asset: preciseAsset, currencyCode: "XAL",
      [side === "buy" ? "exactBuy" : "exactSell"]: exactSell,
      settlement: { ...exactSaleReceipt, holdingQuantityAfterDecimal: holding },
    });
    assert.ok(receipt.includes(`<dt>RESULTING HOLDING</dt><dd>${expected}</dd>`));
    assert.ok(receipt.includes("XAL 999,999,999,999.9997"));
  }
}
assert.equal(marketShareQuantityLabel(1), "1 share");
assert.equal(marketShareQuantityLabel(0.9999), "0.9999 shares");
for (const mismatch of [
  { executionPriceDecimal: "999999999999.9998" }, { destinationAccountKey: SOURCE }, { priceTickIndex: 43 },
  { grossValueDecimal: "99999999.9999" }, { settlementTransactionKey: "" }, { quantityDecimal: undefined },
]) {
  assert.throws(() => requireExactSellResult({ ...exactSaleResult, settlement: { ...exactSaleReceipt, ...mismatch } }, exactSell),
    { code: "STOCK_TRADE_EVIDENCE_UNCONFIRMED" });
}

for (const [side, stage] of [["buy", "buy-quote"], ["sell", "sell-review"]]) {
  const review = { side, stage, asset, quantity: 4, currencyCode: "XAL" };
  assert.ok(renderMarketOrderDialog(review).includes("data-player-market-order-close>Cancel</button>"));
  for (const confirmation of ["rejected", "unconfirmed"]) {
    const result = renderMarketOrderDialog({ ...review, confirmation });
    assert.ok(result.includes("data-player-market-order-close>Close review</button>"));
    assert.ok(!result.includes(">Cancel</button>"));
    assert.ok(result.includes("data-player-market-order-confirm disabled"));
  }
}

const source = await readFile(new URL("../src/features/market/market-order-flow.js", import.meta.url), "utf8");
const dialogView = await readFile(new URL("../src/features/market/market-order-dialog-view.js", import.meta.url), "utf8");
// Preserve the reviewed quote, sale, and receipt markup, including their focusable detail regions.
const rendererBody = dialogView.slice(dialogView.indexOf("export function renderMarketOrderDialogView")).trimEnd() + "\n";
assert.equal(createHash("sha256").update(rendererBody).digest("hex"), "c9f53ab5304611af8b366f716f3ba9c8d858d55df337546567450f44a779a5b0");
assert.ok(source.includes("return renderMarketOrderDialogView(transaction, {"));
const marketPage = await readFile(new URL("../src/pages/market-page.js", import.meta.url), "utf8");
const routeCore = await readFile(new URL("../src/api/backend-routes-core.js", import.meta.url), "utf8");
const main = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
assert.ok(main.includes("installMarketOrderFlow"));
assert.ok(source.includes('[data-player-market-order-form]'));
assert.ok(source.includes('addEventListener("submit", handleSubmit, true)'));
assert.ok(source.includes('action: "settle_buy_quote"'));
assert.equal(source.match(/api\.execute\("marketOrder", payload, \{\}, \{/gu)?.length, 2);
assert.ok(source.includes("validateResult: (result) => validateBuy(result, buyReview)"));
assert.ok(source.includes("requireNumericBuyResult(result, buyReview, quote)"));
assert.ok(source.includes('api.request("marketAsset", {'));
assert.ok(source.includes('params: { assetId: ticker, ...(exact ? { projection: "trade-review" } : {}) }'));
assert.ok(source.includes('force: true'));
const invalidateIndex = source.indexOf('api.invalidateResources(["marketAsset"]);');
const authoritativeRequestIndex = source.indexOf('const detail = await api.request("marketAsset", {');
assert.ok(invalidateIndex >= 0, "Authoritative review must invalidate stale marketAsset reads.");
assert.ok(authoritativeRequestIndex >= 0, "Authoritative review must request current marketAsset detail.");
assert.ok(invalidateIndex < authoritativeRequestIndex, "marketAsset invalidation must precede the authoritative detail request.");
assert.ok(source.includes('setReviewValue(form, "expectedPrice", expectedPrice)'));
assert.ok(source.includes('setReviewValue(form, "expectedTickIndex", expectedTickIndex)'));
assert.ok(source.includes("expectedTickIndex < 0"));
assert.ok(!source.includes("expectedTickIndex <= 0"));
assert.ok(source.includes("function refreshSingleLineBuyFunding(payload, reviewedPrice, fresh)"));
assert.ok(source.includes("payload.allocations.length !== 1"));
assert.ok(source.includes('mount.querySelectorAll(\'form[data-player-market-order-form="buy-quote"]\')'));
assert.ok(!source.includes(':visible'));
assert.ok(source.includes('setReviewValue(refreshedForm, "targetAmount1", roundStock(payload.quantity * reviewedPrice))'));
assert.ok(source.includes('refreshedForm.dispatchEvent(new Event("input", { bubbles: true }))'));
assert.ok(source.includes("The share price changed. Check the latest price and your payments before requesting another quote."));
assert.ok(source.includes('"stale_stock_tick", "stale_stock_price"'));
assert.ok(source.includes('else if (form.dataset.playerMarketOrderForm === "sell-review") void prepareSell(form)'));
assert.ok(source.includes("asset?.listingCurrencyCode || country?.currencyCode || state?.session?.currencyCode"));
assert.ok(source.includes("const listingCurrencyCode = listingCurrencyForAsset(state.data, asset);"));
assert.ok(source.includes('terminal.refreshResources(["dashboard", "market", "portfolio", "banking", "bankingFx"])'));
assert.ok(source.includes("normalizeWritePayload"));
assert.ok(source.includes("marketPositionForAsset"));
assert.ok(source.includes('if (!marketOpenForReview(state.data)) return;'));
assert.ok(source.includes('String(destinationAccount.currencyCode || "").toUpperCase() !== listingCurrencyCode'));
assert.ok(dialogView.includes("This sale does not convert currencies."));
assert.ok(!(source + dialogView).includes("any required Banking FX conversion"));
assert.ok(marketPage.includes("listingCurrencyCheckingAccounts"));
assert.ok(marketPage.includes("sellAccountOptions"));
assert.ok(marketPage.includes("This sale does not convert currencies."));
assert.ok(marketPage.includes("To sell these shares, you need a checking account in ${escapeHtml(listingCurrencyCode)}."));
assert.ok(!source.includes('orderType: "market"'));
assert.ok(!(source + dialogView).includes("BACKEND INTEGRATION PENDING"));
assert.ok(!(source + dialogView).includes("playerUuid") && !(source + dialogView).includes("recipientPlayerUuid"));
assert.ok(routeCore.includes('action === "create_buy_quote"'));
assert.ok(routeCore.includes('action === "settle_buy_quote"'));
assert.ok(routeCore.includes('action === "settle_sell"'));
assert.ok(routeCore.includes("destinationAccountKey"));
assert.ok(!routeCore.includes("stockAssetId:"));

console.log("C3E Market flow passed: asset-scoped price/tick review including valid zero-tick assets, single-line funding refresh with valid DOM selection and explicit re-submit, immutable buy quote review, expiry, exact funding evidence, listing-currency-only sell destination review, public-key receipts, stale-review fail-closed behavior, and bounded refresh are wired to the connected route.");

const config = {
  usePreviewData: false, authenticated: true, csrfToken: "C".repeat(43), gameSessionId: "fixture-market",
  requestTimeoutMs: 1000, writeCooldownMs: 0,
};
{
  const failed = businessMarketData();
  failed.resourceStatus.portfolio = { state: "unavailable", code: "SERVICE_UNAVAILABLE" };
  const stale = renderMarketPage(failed, {}, config);
  assert.match(stale, /LAST LOADED POSITIONS<\/small><strong>1<\/strong>/);
  assert.match(stale, /LAST LOADED POSITION<\/small><strong>20 shares/);
  assert.match(stale, /OWNED · LAST LOADED<\/small><strong>20 shares/);
  assert.match(stale, /POSITION VALUE<\/small><strong>—/);
  assert.match(stale, /data-player-market-sell-proceeds>—/);
  assert.match(stale, /We couldn’t load your current holdings. Refresh Market data before selling\./);
  assert.match(stale, /type="submit" disabled[^>]*>[^\n]*Review sale/);
  assert.doesNotMatch(stale, /type="submit" disabled[^>]*>[^\n]*Get a buy quote/);

  failed.resourceStatus.portfolio.code = "CAPABILITY_UNAVAILABLE";
  const unsupported = renderMarketPage(failed, {}, config);
  assert.match(unsupported, /Holdings aren’t available for this class/);
  assert.doesNotMatch(unsupported, /20 shares|LAST LOADED POSITIONS|Refresh Market data before selling/);

  failed.resourceStatus.portfolio.code = "SERVICE_UNAVAILABLE";
  failed.portfolio.holdings = [];
  const unknown = renderMarketPage(failed, {}, config);
  assert.match(unknown, /YOUR POSITIONS<\/small><strong>Unavailable/);
  assert.match(unknown, /OWNED<\/small><strong>Unavailable/);
  assert.doesNotMatch(unknown, /<strong>0 shares/);
  failed.resourceStatus.portfolio = { state: "ready" };
  const empty = renderMarketPage(failed, {}, config);
  assert.match(empty, /OWNED<\/small><strong>0 shares/);
  assert.doesNotMatch(empty, /Refresh Market data before selling/);
}

{
  const otherCurrency = businessMarketData();
  otherCurrency.bankingFx.balances[0].currencyCode = "ECO";
  const page = renderMarketPage(otherCurrency, {}, config);
  assert.ok(page.includes("Sale proceeds go to a checking account in NRC. This sale does not convert currencies."));
  assert.ok(page.includes("To sell these shares, you need a checking account in NRC."));
  assert.match(page, /type="submit" disabled[^>]*>[^\n]*Review sale/);
  assert.doesNotMatch(page, /type="submit" disabled[^>]*>[^\n]*Get a buy quote/);
}

const marketState = businessMarketData();
const handlers = new Map(), reviewReads = [], toasts = [];
const names = ["HTMLElement", "HTMLButtonElement", "FormData"];
const globals = new Map(names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
class FormMount {
  addEventListener(name, fn) { handlers.set(name, fn); }
  removeEventListener(name) { handlers.delete(name); }
  querySelector() { return null; }
}
globalThis.HTMLElement = FormMount;
globalThis.HTMLButtonElement = class {};
globalThis.FormData = class {
  constructor(form) { this.form = form; }
  entries() { return Object.entries(this.form.values)[Symbol.iterator](); }
};
const flow = installMarketOrderFlow({
  mount: new FormMount(),
  terminal: { getState: () => ({ status: "ready", route: "market", data: marketState }), showToast: (...message) => toasts.push(message) },
  config: {
    ...config,
    apiCall: async (request) => {
      reviewReads.push(request);
      throw Object.assign(new Error("End of fixture review"), { status: 429 });
    },
  },
});
const submit = (name, values) => {
  const common = { ticker: TICKER, quantity: "1", expectedPrice: "2.5", expectedTickIndex: "1", ...values };
  const button = { disabled: true, getAttribute: () => null };
  const form = {
    values: common,
    dataset: { playerMarketOrderForm: name },
    elements: { namedItem: (key) => common[key] === undefined ? null : { value: common[key] } },
    querySelector: (key) => key === 'button[type="submit"]' ? button : null,
  };
  return { event: { target: { closest: () => form }, preventDefault() {}, stopImmediatePropagation() {} }, button };
};
try {
  const buy = submit("buy-quote", { action: "create_buy_quote", sourceAccountKey1: ACCOUNT, targetAmount1: "2.5" });
  const sell = submit("sell-review", { action: "settle_sell", destinationAccountKey: ACCOUNT });
  marketState.resourceStatus.portfolio.state = "unavailable";
  handlers.get("submit")(sell.event);
  await new Promise(setImmediate);
  assert.equal(reviewReads.length, 0, "Disabled sale reviews must also reject direct submission with stale holdings.");
  marketState.resourceStatus.portfolio.state = "ready";
  marketState.market.status = "OPEN";
  for (const dashboard of ["CLOSED", null]) {
    marketState.dashboard.reportedMarketStatus = dashboard ?? "OPEN";
    marketState.resourceStatus.dashboard.state = dashboard === null ? "unavailable" : "ready";
    const html = renderMarketPage(marketState, {}, config);
    assert.match(html, /type="submit" disabled[^>]*>[^\n]*Get a buy quote/);
    assert.match(html, /type="submit" disabled[^>]*>[^\n]*Review sale/);
    handlers.get("input")(buy.event);
    assert.equal(buy.button.disabled, true);
    handlers.get("submit")(buy.event);
    handlers.get("submit")(sell.event);
    assert.equal(reviewReads.length, 0);
    assert.match(toasts.at(-1)[0], dashboard === "CLOSED" ? /market is closed/ : /Market status unavailable/);
  }

  marketState.market.status = "CLOSED";
  marketState.resourceStatus.dashboard.state = "ready";
  marketState.dashboard.reportedMarketStatus = "OPEN";
  marketState.capabilities.endpointKeys.marketOrder = false;
  handlers.get("input")(buy.event);
  assert.equal(buy.button.disabled, true);
  marketState.capabilities.endpointKeys.marketOrder = true;
  handlers.get("input")(buy.event);
  assert.equal(buy.button.disabled, false);
  const html = renderMarketPage(marketState, {}, config);
  assert.doesNotMatch(html, /type="submit" disabled[^>]*>[^\n]*(Get a buy quote|Review sale)/);
  for (const { event } of [buy, sell]) {
    handlers.get("submit")(event);
    await new Promise(setImmediate);
  }
  assert.deepEqual(reviewReads.map(({ endpointKey, method }) => [endpointKey, method]), [
    ["marketAsset", "GET"], ["marketAsset", "GET"],
  ]);

  assert.equal(reportedMarketStatus({ market: { status: "OPEN" } }, { usePreviewData: true }), "OPEN");
  assert.equal(reportedMarketStatus({ market: { status: "OPEN" } }, config), null);
  assert.equal(reportedMarketStatus({ market: { status: "OPEN" }, resourceStatus: { dashboard: { state: "ready" } } }, config), null);
} finally {
  flow.destroy();
  for (const [name, descriptor] of globals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  }
}
