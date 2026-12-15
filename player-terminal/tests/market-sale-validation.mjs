import assert from "node:assert/strict";
import test from "node:test";
import {
  numericSellGross, requireNumericSellResult, requireExactSellResult,
} from "../src/features/market/market-sell-review.js";
import { exactTradeTerms } from "../src/features/market/market-trade-terms.js";

const account = "bac_" + "a".repeat(32);
const payload = Object.freeze({
  action: "settle_sell", ticker: "ARC", quantity: 2, expectedTickIndex: 42,
  expectedPrice: 8.125, destinationAccountKey: account,
});
const review = { payload, currencyCode: "ELD", estimatedGross: 16.25 };
const sale = {
  ticker: "ARC", quantity: 2, listingCurrencyCode: "ELD", grossValue: 16.25, executionPrice: 8.125,
  priceTickIndex: 42, holdingQuantityAfter: 1, averageCostAfter: 7.5125, alreadyCompleted: false,
  destinationAccountKey: account, settlementTransactionKey: "btx_" + "c".repeat(32), filledAt: "2026-12-15T04:10:00Z",
};
const response = (fields = {}) => ({ ok: true, action: "settle_sell", settlement: { ...sale, ...fields } });
const unconfirmed = { name: "ApiRequestError", endpointKey: "marketOrder", status: 502, code: "STOCK_TRADE_EVIDENCE_UNCONFIRMED" };
const data = { bankingFx: { currencies: [{ currencyCode: "ELD", minorUnit: 2 }] } };

test("a matching numeric sale accepts both the first receipt and an original-order replay", () => {
  requireNumericSellResult(response(), review);
  requireNumericSellResult(response({
    alreadyCompleted: true, quantityDecimal: "2.0000", executionPriceDecimal: "8.1250",
    holdingQuantityAfterDecimal: "1.0000", averageCostAfterDecimal: "7.5125", grossValueDecimal: "16.2500",
  }), review);
});

test("numeric sale review rounds once at the listing currency precision when reported", () => {
  assert.equal(numericSellGross(data, "ELD", 1, 8.125), 8.13);
  assert.equal(numericSellGross(data, "ELD", 2, 8.125), 16.25);
  assert.equal(numericSellGross(data, "ELD", 100, 0.0049), 0.49);
  assert.equal(numericSellGross({}, "ELD", 1, 8.125), 8.125);
});

test("a missing or unrelated sale cannot become a confirmed receipt", () => {
  for (const result of [undefined, {}, { ...response(), settlement: null }]) {
    assert.throws(() => requireNumericSellResult(result, review), { code: "INVALID_RESPONSE", endpointKey: "marketOrder" });
  }
  for (const result of [{ ...response(), ok: false }, { ...response(), action: "settle_buy_quote" }]) {
    assert.throws(() => requireNumericSellResult(result, review), unconfirmed);
  }
  for (const [field, value] of Object.entries({
    ticker: "OTHER", quantity: 3, listingCurrencyCode: "NRC", grossValue: 16.26, executionPrice: 8.1251,
    priceTickIndex: 43, destinationAccountKey: "bac_" + "b".repeat(32), settlementTransactionKey: "",
    holdingQuantityAfter: -1, averageCostAfter: NaN, alreadyCompleted: "true", filledAt: null,
    executionPriceDecimal: "8.1251", grossValueDecimal: "16.2501", quantityDecimal: "2.0001",
    holdingQuantityAfterDecimal: "0", averageCostAfterDecimal: null,
  })) {
    assert.throws(() => requireNumericSellResult(response({ [field]: value }), review), unconfirmed, field);
  }
});

test("a different exact execution price cannot pass by sharing the same numeric value", () => {
  const price = "999999999999.9997";
  const adjacent = "999999999999.9998";
  assert.equal(Number(price), Number(adjacent));
  const terms = exactTradeTerms(data, { listingCurrencyCode: "ELD", currentPriceDecimal: price }, "0.0001", "sale");
  assert.equal(terms.grossDecimal, "100000000");
  const { expectedPrice, ...otherFields } = payload;
  const exact = { terms, payload: { ...otherFields, quantity: 0.0001, expectedPriceDecimal: price } };
  const matched = response({
    quantity: 0.0001, quantityDecimal: "0.0001", executionPrice: Number(price), executionPriceDecimal: price,
    grossValue: 100000000, grossValueDecimal: "100000000.00", holdingQuantityAfter: 0.0001,
    holdingQuantityAfterDecimal: "0.0001", averageCostAfter: Number(price), averageCostAfterDecimal: price,
  });
  requireExactSellResult(matched, exact);
  const mismatch = { ...matched, settlement: { ...matched.settlement, executionPriceDecimal: adjacent } };
  assert.throws(() => requireExactSellResult(mismatch, exact), unconfirmed);
  const numeric = { ...review, estimatedGross: 100000000,
    payload: { ...payload, quantity: 0.0001, expectedPrice: Number(adjacent) } };
  assert.throws(() => requireNumericSellResult(matched, numeric), unconfirmed);
});
