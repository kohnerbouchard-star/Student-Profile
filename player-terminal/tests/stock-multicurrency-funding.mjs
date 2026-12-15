import assert from "node:assert/strict";
import test from "node:test";
import { resolvePlayerBackendRequest } from "../src/api/backend-routes.js";
import { normalizeWritePayload } from "../src/api/payload-normalizer.js";
import { resourcesForRoute, WRITE_INVALIDATIONS } from "../src/api/resource-plan.js";
import { createStudentProfileApiCall, createStudentProfileFetchRequest } from "../src/integrations/student-profile-api-call.js";
import { buyReviewIntent, exactBuyDraft, exactBuyTerms, requireExactBuyResult, requireNumericBuyResult } from "../src/features/market/market-buy-review.js";
import { PlayerApi } from "../src/api/player-api.js";

const XAL = "bac_11111111111111111111111111111111";
const NOR = "bac_22222222222222222222222222222222";
const DEST = "bac_33333333333333333333333333333333";
const QUOTE = "sbq_44444444444444444444444444444444";
const IDEMPOTENCY_KEY = "stock-exact-fixture-0001";

function backendOrder(payload) {
  return resolvePlayerBackendRequest({
    endpointKey: "marketOrder",
    method: "POST",
    path: "/market/orders",
    payload: { ...payload, idempotencyKey: IDEMPOTENCY_KEY }
  });
}

const exactBuy = {
  action: "create_buy_quote",
  ticker: "aura",
  quantity: "1.0000",
  expectedPriceDecimal: "999999999999.9997",
  expectedTickIndex: "42",
  allocations: [
    { sourceAccountKey: XAL, targetAmountDecimal: "999999999998.9997" },
    { sourceAccountKey: NOR, targetAmountDecimal: "1.0000" }
  ]
};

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

test("exact Stock review preserves adjacent prices and canonical funding at the public boundary", () => {
  const firstPrice = "999999999999.9997";
  const secondPrice = "999999999999.9998";
  assert.equal(Number(firstPrice), Number(secondPrice));

  const first = normalizeWritePayload("marketOrder", exactBuy);
  assert.deepEqual(first, {
    action: "create_buy_quote", ticker: "AURA", quantity: 1,
    expectedPriceDecimal: firstPrice, expectedTickIndex: 42,
    allocations: [
      { sourceAccountKey: XAL, targetAmountDecimal: "999999999998.9997" },
      { sourceAccountKey: NOR, targetAmountDecimal: "1" }
    ]
  });
  const second = {
    ...exactBuy, expectedPriceDecimal: secondPrice,
    allocations: [{ sourceAccountKey: XAL, targetAmountDecimal: secondPrice }]
  };
  const sale = {
    action: "settle_sell", ticker: "aura", quantity: "1",
    expectedPriceDecimal: secondPrice, expectedTickIndex: "43", destinationAccountKey: DEST
  };

  const wire = backendOrder(exactBuy);
  assert.equal(wire.method, "POST");
  assert.equal(wire.path, "/players/me/stocks/orders");
  assert.deepEqual(wire.payload, { ...first, idempotencyKey: IDEMPOTENCY_KEY });
  assert.deepEqual(backendOrder(first).payload, wire.payload);
  assert.deepEqual(backendOrder(second).payload, {
    ...first, expectedPriceDecimal: secondPrice, allocations: second.allocations, idempotencyKey: IDEMPOTENCY_KEY
  });
  assert.deepEqual(backendOrder(sale).payload, {
    ...sale, ticker: "AURA", quantity: 1, expectedTickIndex: 43, idempotencyKey: IDEMPOTENCY_KEY
  });
});

test("exact Stock terms reject mixed shapes and unsupported precision before building an order", () => {
  const badPrice = [null, 1, "0", "1e0", "01", " 1", "1\n", "+1", "1.00001", "1000000000000"];
  const badFunding = [null, 1, "0", "1e0", "1.00001", "999999999999999"];
  const invalid = [
    ...badPrice.map((expectedPriceDecimal) => ({ ...exactBuy, expectedPriceDecimal })),
    ...badFunding.map((targetAmountDecimal) => ({
      ...exactBuy, allocations: [{ sourceAccountKey: XAL, targetAmountDecimal }]
    })),
    { ...exactBuy, expectedPrice: 1 },
    { ...exactBuy, targetAmount1: "1" },
    { ...exactBuy, allocations: [{ sourceAccountKey: XAL, targetAmount: 1 }] },
    { ...exactBuy, allocations: [{ sourceAccountKey: XAL, targetAmountDecimal: "1", targetAmount: 1 }] },
    { ...exactBuy, allocations: [exactBuy.allocations[0], exactBuy.allocations[0]] },
    { ...exactBuy, allocations: [] },
    { ...exactBuy, allocations: Array(1) },
    { ...exactBuy, allocations: [...exactBuy.allocations, ...exactBuy.allocations] },
    { ...exactBuy, expectedTickIndex: null },
    { ...exactBuy, quantity: 1_000_000 },
    { ...exactBuy, action: "buy_now" },
    { action: "settle_buy_quote", quoteKey: QUOTE, expectedPriceDecimal: "1" },
    { ...buyInput, allocations: exactBuy.allocations }
  ];
  for (const input of invalid) {
    assert.throws(() => normalizeWritePayload("marketOrder", input), { code: "INVALID_REQUEST" });
    assert.throws(() => backendOrder(input), { code: "INVALID_REQUEST" });
  }
});

test("Stock numeric requests and quote-key settlement retain their public wire shapes", () => {
  const numeric = normalizeWritePayload("marketOrder", buyInput);
  assert.deepEqual(backendOrder(numeric).payload, {
    action: "create_buy_quote", ticker: "AURA", quantity: 2, expectedPrice: 105.25, expectedTickIndex: 42,
    allocations: [{ sourceAccountKey: XAL, targetAmount: 150.25 }, { sourceAccountKey: NOR, targetAmount: 60.25 }],
    idempotencyKey: IDEMPOTENCY_KEY
  });
  assert.deepEqual(backendOrder({ action: "settle_buy_quote", quoteKey: QUOTE }).payload, {
    action: "settle_buy_quote", quoteKey: QUOTE, idempotencyKey: IDEMPOTENCY_KEY
  });
});

test("the installed Student-Profile transport serializes exact Stock terms and the original idempotency key", async () => {
  const calls = [];
  const request = createStudentProfileFetchRequest({
    fetchImpl: async (url, options) => {
      calls.push({ url, ...options });
      return Response.json({ ok: true, action: "create_buy_quote" });
    }
  });
  const frontend = createStudentProfileApiCall({ request });
  const context = {
    endpointKey: "marketOrder", method: "POST", path: "/market/orders", params: {},
    idempotencyKey: IDEMPOTENCY_KEY, requestId: "stock-exact-request-0001",
    session: { authenticated: true, csrfToken: "C".repeat(43) },
    config: { deviceId: "123e4567-e89b-42d3-a456-426614174000" }
  };
  await frontend({ ...context, payload: exactBuy });
  await frontend({ ...context, payload: normalizeWritePayload("marketOrder", exactBuy) });
  await assert.rejects(frontend({ ...context, payload: { ...exactBuy, expectedPrice: 1 } }), { code: "INVALID_REQUEST" });

  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], calls[0]);
  const sent = calls[0];
  assert.equal(sent.url, "/api/player/players/me/stocks/orders");
  assert.equal(sent.method, "POST");
  assert.equal(sent.credentials, "include");
  assert.equal(sent.body, JSON.stringify(backendOrder(exactBuy).payload));
  assert.equal(sent.headers["idempotency-key"], IDEMPOTENCY_KEY);
  assert.equal(sent.headers["x-idempotency-key"], IDEMPOTENCY_KEY);
});

const exactPrice = "999999999999.9997";
const adjacentPrice = "999999999999.9998";
const detailAsset = { id: "AURA", symbol: "AURA", listingCurrencyCode: "XAL", currentPriceDecimal: exactPrice };
const bankData = (minorUnit) => ({ bankingFx: { currencies: [{ currencyCode: "XAL", minorUnit }] } });

test("exact buy budgets use the class currency scale and available settlement precision", () => {
  const terms = exactBuyTerms(bankData(4), detailAsset, "1");
  assert.equal(terms.grossDecimal, exactPrice);
  assert.equal(exactBuyTerms(bankData(4), { ...detailAsset, currentPriceDecimal: adjacentPrice }).grossDecimal, adjacentPrice);
  for (const [price, scale, expected] of [["1.005", 2, "1.01"], ["1.5", 0, "2"], ["1.0005", 4, "1.0005"]]) {
    assert.equal(exactBuyTerms(bankData(scale), { ...detailAsset, currentPriceDecimal: price }).grossDecimal, expected);
  }
  assert.equal(exactBuyTerms(bankData(18), { ...detailAsset, currentPriceDecimal: "1.125" }).grossDecimal, "1.125");
  assert.match(exactBuyTerms(bankData(18), { ...detailAsset, currentPriceDecimal: "0.0001" }, "0.0001").issue, /too many decimal places/);
  assert.match(exactBuyTerms(bankData(4), detailAsset, "1001").issue, /range/);
  assert.match(exactBuyTerms(bankData(4), { ...detailAsset, currentPriceDecimal: null }).issue, /verify the current share price/);
  assert.match(exactBuyTerms({}, detailAsset).issue, /how to round payments/);
  assert.equal(exactBuyTerms({}, { price: 1, listingCurrencyCode: "XAL" }), undefined);
  assert.throws(() => exactBuyDraft(terms, {
    action: "create_buy_quote", ticker: "AURA", quantity: "1", expectedTickIndex: "0",
    sourceAccountKey1: XAL, targetAmount1: adjacentPrice,
  }), /add up to the trade total/);
});

test("exact trade-review detail never inherits the installed directory's tick", async () => {
  const detail = { assetId: "AURA", ticker: "AURA", listingCurrencyCode: "XAL", currentPriceDecimal: exactPrice };
  const requests = [];
  const client = createStudentProfileApiCall({ request: async (request) => {
    requests.push(request.path);
    return request.endpointKey === "market" ? { assets: [detail], tickIndex: 91 } : { asset: detail };
  } });
  const context = { method: "GET", path: "/market/assets", payload: {}, config: {}, session: { authenticated: true } };
  await client({ ...context, endpointKey: "market" });
  const normal = await client({ ...context, endpointKey: "marketAsset", params: { assetId: "AURA" } });
  assert.equal(normal.tickIndex, 91);
  const review = await client({ ...context, endpointKey: "marketAsset", params: { assetId: "AURA", projection: "trade-review" } });
  assert.equal(review.tickIndex, undefined);
  assert.equal(review.asset.currentPriceDecimal, exactPrice);
  assert.equal(requests[1], requests[2]);
  assert.equal(requests[2].split("?")[0], "/players/me/stocks/assets/AURA");
});

test("mismatched exact settlement cannot retire the existing key or replace a verified quote", async () => {
  const terms = exactBuyTerms(bankData(4), detailAsset);
  const payload = exactBuyDraft(terms, { action: "create_buy_quote", ticker: "AURA", quantity: "1",
    expectedTickIndex: "0", sourceAccountKey1: XAL, targetAmount1: exactPrice });
  const intent = { terms, payload, allocations: [{ ...payload.allocations[0], currencyCode: "XAL" }] };
  const funding = { funding_context_kind: "stocks.immediate-buy", funding_context_key: QUOTE,
    target_currency_code: "XAL", target_minor_unit: 4, target_amount: exactPrice,
    lines: [{ source_account_key: XAL, source_currency_code: "XAL", target_currency_code: "XAL",
      source_minor_unit: 4, target_minor_unit: 4, source_debit: exactPrice, target_contribution: exactPrice, requires_fx: false }] };
  const recorded = { quoteKey: QUOTE, ticker: "AURA", listingCurrencyCode: "XAL", priceTickIndex: 0,
    quantityDecimal: "1.0000", grossValueDecimal: `${exactPrice}00000000000000`, funding };
  const quote = { ...recorded, quotedPriceDecimal: exactPrice, expiresAt: "2099-12-01T00:00:00Z" };
  assert.doesNotThrow(() => requireExactBuyResult({ ok: true, action: "create_buy_quote", quote }, intent));
  assert.throws(() => requireExactBuyResult({ ok: true, action: "create_buy_quote", quote: { ...quote, priceTickIndex: null } }, intent), /verify this buy quote/);
  const commands = [];
  const api = new PlayerApi({ authenticated: true, writeCooldownMs: 0, apiCall: async (request) => {
    commands.push({ body: request.payload, key: request.idempotencyKey });
    return { ok: true, action: "settle_buy_quote", settlement: {
      ...recorded, executionPriceDecimal: commands.length === 1 ? adjacentPrice : exactPrice,
      holdingQuantityAfterDecimal: "1.0000", averageCostAfterDecimal: exactPrice,
      filledAt: "2026-12-13T00:00:00Z", alreadyCompleted: commands.length > 1,
    } };
  } });
  const settlementRequest = { action: "settle_buy_quote", quoteKey: QUOTE };
  const options = { validateResult: (result) => requireExactBuyResult(result, intent, quote) };
  await assert.rejects(api.execute("marketOrder", settlementRequest, {}, options), { code: "STOCK_TRADE_EVIDENCE_UNCONFIRMED" });
  assert.equal(api.retainedWriteState("marketOrder", settlementRequest), "retryable");
  const replay = await api.execute("marketOrder", settlementRequest, {}, options);
  assert.equal(replay.result.settlement.executionPriceDecimal, exactPrice);
  assert.equal(replay.result.settlement.alreadyCompleted, true);
  assert.equal(api.retainedWriteState("marketOrder", settlementRequest), "none");
  assert.deepEqual(commands[0], commands[1]);
  assert.ok(commands[0].key);
  assert.deepEqual(commands[0].body, settlementRequest);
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

function splitBuy(exact) {
  const payload = normalizeWritePayload("marketOrder", {
    action: "create_buy_quote", ticker: "AURA", quantity: 2, expectedTickIndex: 42,
    ...(exact ? { expectedPriceDecimal: "8.125", allocations: [
      { sourceAccountKey: XAL, targetAmountDecimal: "10" }, { sourceAccountKey: NOR, targetAmountDecimal: "6.25" },
    ] } : { expectedPrice: 8.125, allocations: [
      { sourceAccountKey: XAL, targetAmount: 10 }, { sourceAccountKey: NOR, targetAmount: 6.25 },
    ] }),
  });
  const terms = exact && exactBuyTerms(bankData(2), { ...detailAsset, currentPriceDecimal: "8.125" }, "2");
  const intent = buyReviewIntent(payload, accounts, "XAL", terms);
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

for (const [name, verify] of [["numeric", requireNumericBuyResult], ["exact", requireExactBuyResult]]) {
  test(`${name} split quote binds each Checking amount, FX rate and precision to its source`, () => {
    const { intent, quote, settlement } = splitBuy(name === "exact");
    const check = (value) => verify({ ok: true, action: "create_buy_quote", quote: value }, intent);
    const checkReceipt = (value) => verify({ ok: true, action: "settle_buy_quote", settlement: value }, intent, quote);
    check(quote);
    const numericDebit = structuredClone(quote);
    numericDebit.funding.lines[0].source_debit = 5.88;
    if (name === "exact") assert.throws(() => check(numericDebit), /verify this buy quote/);
    else check(numericDebit);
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

  test(`${name} changed 18th FX decimal leaves only the original settlement key available for recovery`, async () => {
    assert.equal(Number(splitRate), Number(adjacentRate));
    const { intent, quote, settlement } = splitBuy(name === "exact");
    const calls = [];
    const api = new PlayerApi({ authenticated: true, writeCooldownMs: 0, apiCall: async (request) => {
      calls.push({ key: request.idempotencyKey, body: request.payload });
      const receipt = structuredClone(settlement);
      if (calls.length === 1) receipt.funding.lines[0].customer_rate = adjacentRate;
      else receipt.alreadyCompleted = true;
      return { ok: true, action: "settle_buy_quote", settlement: receipt };
    } });
    const command = { action: "settle_buy_quote", quoteKey: QUOTE };
    const submit = () => api.execute("marketOrder", command, {}, { validateResult: (result) => verify(result, intent, quote) });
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
}
