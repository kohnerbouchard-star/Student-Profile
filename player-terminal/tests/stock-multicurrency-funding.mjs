import assert from "node:assert/strict";
import test from "node:test";
import { buyReviewIntent, requireNumericBuyResult } from "../src/features/market/market-buy-review.js";
import { PlayerApi } from "../src/api/player-api.js";
import { normalizeWritePayload } from "../src/api/payload-normalizer.js";
import { resourcesForRoute, WRITE_INVALIDATIONS } from "../src/api/resource-plan.js";

const XAL = "bac_11111111111111111111111111111111";
const NOR = "bac_22222222222222222222222222222222";
const DEST = "bac_33333333333333333333333333333333";
const QUOTE = "sbq_44444444444444444444444444444444";

const buyInput = {
  action: "create_buy_quote",
  ticker: "aura",
  quantity: "2",
  expectedPrice: "105.25",
  expectedTickIndex: "42",
  sourceAccountKey1: XAL,
  targetAmount1: "150.25",
  sourceAccountKey2: NOR,
  targetAmount2: "60.25",
  gameSessionId: "00000000-0000-4000-8000-000000000001",
  stockAssetId: "00000000-0000-4000-8000-000000000101"
};

test("C3E buy quote payload uses one-to-three public Checking allocations and strips client scope", () => {
  assert.deepEqual(normalizeWritePayload("marketOrder", buyInput), {
    action: "create_buy_quote",
    ticker: "AURA",
    quantity: 2,
    expectedPrice: 105.25,
    expectedTickIndex: 42,
    allocations: [
      { sourceAccountKey: XAL, targetAmount: 150.25 },
      { sourceAccountKey: NOR, targetAmount: 60.25 }
    ]
  });
});

test("C3E settlement accepts only the public immutable quote key", () => {
  assert.deepEqual(normalizeWritePayload("marketOrder", {
    action: "settle_buy_quote",
    quoteKey: QUOTE,
    playerId: "00000000-0000-4000-8000-000000000001"
  }), { action: "settle_buy_quote", quoteKey: QUOTE });
  assert.throws(() => normalizeWritePayload("marketOrder", {
    action: "settle_buy_quote",
    quoteKey: "00000000-0000-4000-8000-000000000001"
  }), /valid value|invalid/i);
});

test("C3E retained buy-now orchestration uses the same constrained funding payload", () => {
  assert.equal(normalizeWritePayload("marketOrder", { ...buyInput, action: "buy_now" }).action, "buy_now");
});

test("C3E sell payload selects exactly one public Checking destination", () => {
  assert.deepEqual(normalizeWritePayload("marketOrder", {
    action: "settle_sell",
    ticker: "aura",
    quantity: "1.5",
    expectedPrice: "105.25",
    expectedTickIndex: "42",
    destinationAccountKey: DEST,
    playerSessionId: "00000000-0000-4000-8000-000000000002"
  }), {
    action: "settle_sell",
    ticker: "AURA",
    quantity: 1.5,
    expectedPrice: 105.25,
    expectedTickIndex: 42,
    destinationAccountKey: DEST
  });
});

test("market route and writes include canonical Banking FX read refreshes", () => {
  const plan = resourcesForRoute("market");
  assert.equal(plan.optional.includes("bankingFx"), true);
  assert.equal(WRITE_INVALIDATIONS.marketOrder.includes("bankingFx"), true);
});

test("C3E funding rejects duplicate, partial, or over-bounded Checking allocations", () => {
  assert.throws(() => normalizeWritePayload("marketOrder", {
    ...buyInput,
    sourceAccountKey2: XAL
  }), /valid value|invalid/i);
  assert.throws(() => normalizeWritePayload("marketOrder", {
    ...buyInput,
    targetAmount2: ""
  }), /valid value|invalid/i);
  assert.throws(() => normalizeWritePayload("marketOrder", {
    action: "create_buy_quote",
    ticker: "AURA",
    quantity: 1,
    expectedPrice: 1,
    expectedTickIndex: 1,
    allocations: [1, 2, 3, 4].map((value) => ({
      sourceAccountKey: `bac_${String(value).repeat(32)}`,
      targetAmount: 0.25
    }))
  }), /valid value|invalid/i);
});

const splitRate = "1.063723404255319149";
const adjacentRate = "1.063723404255319148";
const accounts = new Map([[XAL, { currencyCode: "XAL" }], [NOR, { currencyCode: "NOR" }]]);

test("numeric Stock accepts legacy same-currency amounts without a rate and keeps a missing receipt unconfirmed", async () => {
  const payload = normalizeWritePayload("marketOrder", { action: "create_buy_quote", ticker: "AURA", quantity: 100,
    expectedPrice: 0.0049, expectedTickIndex: 0, allocations: [{ sourceAccountKey: XAL, targetAmount: 0.49 }] });
  const intent = buyReviewIntent(payload, accounts, "XAL");
  const quote = { quoteKey: QUOTE, ticker: "AURA", listingCurrencyCode: "XAL", priceTickIndex: 0, quantity: 100,
    quotedPrice: 0.0049, grossValue: 0.49, expiresAt: "2099-12-01T00:00:00Z", funding: { lines: [{
      source_account_key: XAL, source_currency_code: "XAL", target_currency_code: "XAL",
      source_debit: "0.49", target_contribution: 0.49, requires_fx: false,
    }] } };
  requireNumericBuyResult({ ok: true, action: "create_buy_quote", quote }, intent);
  const api = new PlayerApi({ authenticated: true, writeCooldownMs: 0, apiCall: async () => ({ ok: true }) });
  const command = { action: "settle_buy_quote", quoteKey: QUOTE };
  await assert.rejects(api.execute("marketOrder", command, {}, {
    validateResult: (result) => requireNumericBuyResult(result, intent, quote),
  }), { code: "INVALID_RESPONSE" });
  assert.equal(api.retainedWriteState("marketOrder", command), "none");
});

function splitBuy() {
  const payload = normalizeWritePayload("marketOrder", {
    action: "create_buy_quote", ticker: "AURA", quantity: 2, expectedTickIndex: 42,
    expectedPrice: 8.125, allocations: [
      { sourceAccountKey: XAL, targetAmount: 10 }, { sourceAccountKey: NOR, targetAmount: 6.25 },
    ],
  });
  const intent = buyReviewIntent(payload, accounts, "XAL");
  const common = { quoteKey: QUOTE, ticker: "AURA", listingCurrencyCode: "XAL", priceTickIndex: 42,
    quantity: 2, quantityDecimal: "2.0000", grossValue: 16.25, grossValueDecimal: "16.2500",
    funding: { funding_context_kind: "stocks.immediate-buy", funding_context_key: QUOTE, target_currency_code: "XAL",
      target_minor_unit: 2, target_amount: "16.25", quote_key: "pfq_" + "a".repeat(32),
      lines: [
        { source_account_key: NOR, source_currency_code: "NOR", target_currency_code: "XAL", requires_fx: true,
          source_minor_unit: 2, target_minor_unit: 2, source_debit: "5.88", target_contribution: "6.25",
          customer_rate: splitRate, reference_rate: "1.074468085106382979", effective_rate: "1.062925170068027211", spread_rate: "0.01000000" },
        { source_account_key: XAL, source_currency_code: "XAL", target_currency_code: "XAL", requires_fx: false,
          source_minor_unit: 2, target_minor_unit: 2, source_debit: "10", target_contribution: "10",
          customer_rate: "1.000000000000000000", spread_rate: "0.00000000" },
      ] },
  };
  const quote = { ...common, quotedPrice: 8.125, quotedPriceDecimal: "8.1250", expiresAt: "2099-12-01T00:00:00Z" };
  const settlement = { ...structuredClone(common), executionPrice: 8.125, executionPriceDecimal: "8.1250",
    holdingQuantityAfter: 2, holdingQuantityAfterDecimal: "2.0000", averageCostAfter: 8.125,
    averageCostAfterDecimal: "8.1250", filledAt: "2026-12-13T00:00:00Z", alreadyCompleted: false };
  return { intent, quote, settlement };
}

test(`numeric split quote binds each Checking amount, FX rate and precision to its source`, () => {
  const { intent, quote, settlement } = splitBuy();
  const check = (value) => requireNumericBuyResult({ ok: true, action: "create_buy_quote", quote: value }, intent);
  const checkReceipt = (value) => requireNumericBuyResult({ ok: true, action: "settle_buy_quote", settlement: value }, intent, quote);
  check(quote);
  const numericDebit = structuredClone(quote);
  numericDebit.funding.lines[0].source_debit = 5.88;
  check(numericDebit);
  const reordered = structuredClone(settlement);
  reordered.funding.lines.reverse();
  Object.assign(reordered.funding.lines[0], { customer_rate: "1", spread_rate: "0", source_debit: "10.00" });
  checkReceipt(reordered);
  for (const customer_rate of [undefined, null, "", "0", "-1", "1e0", "1.0000000000000000001", Number(splitRate)]) {
    const invalid = structuredClone(quote);
    invalid.funding.lines[0].customer_rate = customer_rate;
    assert.throws(() => check(invalid), { code: "STOCK_TRADE_EVIDENCE_UNCONFIRMED" });
  }
  for (const [index, changes] of [
    [0, { source_debit: "5.881" }], [0, { source_minor_unit: 19 }], [0, { requires_fx: false }],
    [0, { target_contribution: "6.26" }], [0, { source_account_key: XAL }],
    [1, { source_debit: "9.99" }], [1, { customer_rate: "1.000000000000000001" }], [1, { spread_rate: "0.01" }],
  ]) {
    const invalid = structuredClone(quote);
    Object.assign(invalid.funding.lines[index], changes);
    assert.throws(() => check(invalid), /verify this buy quote/);
  }
  for (const changes of [
    { customer_rate: undefined }, { customer_rate: adjacentRate }, { spread_rate: "0.01000001" },
    { reference_rate: "1.074468085106382978" }, { effective_rate: "1.062925170068027210" },
    { source_debit: "5.87" }, { source_minor_unit: 3 }, { target_minor_unit: 3 },
  ]) {
    const invalid = structuredClone(settlement);
    Object.assign(invalid.funding.lines[0], changes);
    assert.throws(() => checkReceipt(invalid), /verify the receipt/);
  }
});

test(`numeric changed 18th FX decimal leaves only the original settlement key available for recovery`, async () => {
  assert.equal(Number(splitRate), Number(adjacentRate));
  const { intent, quote, settlement } = splitBuy();
  const calls = [];
  const api = new PlayerApi({ authenticated: true, writeCooldownMs: 0, apiCall: async (request) => {
    calls.push({ key: request.idempotencyKey, body: request.payload });
    const receipt = structuredClone(settlement);
    if (calls.length === 1) receipt.funding.lines[0].customer_rate = adjacentRate;
    else receipt.alreadyCompleted = true;
    return { ok: true, action: "settle_buy_quote", settlement: receipt };
  } });
  const command = { action: "settle_buy_quote", quoteKey: QUOTE };
  const submit = () => api.execute("marketOrder", command, {}, { validateResult: (result) => requireNumericBuyResult(result, intent, quote) });
  await assert.rejects(submit(), { code: "STOCK_TRADE_EVIDENCE_UNCONFIRMED" });
  assert.equal(api.retainedWriteState("marketOrder", command), "retryable");
  assert.equal(quote.funding.lines[0].customer_rate, splitRate);
  const replay = await submit();
  assert.equal(calls.length, 2);
  assert.ok(calls[0].key);
  assert.deepEqual(calls[0], calls[1]);
  assert.deepEqual(calls[0].body, command);
  assert.equal(replay.result.settlement.alreadyCompleted, true);
  assert.equal(api.retainedWriteState("marketOrder", command), "none");
});
