import test from "node:test";
import assert from "node:assert/strict";
import { formatFxCurrency, formatFxDecimal } from "../src/features/banking/fx-decimal-display.js";
import { mergeTerminalRead } from "../src/api/read-model.js";
import { bankAvailabilityNumber } from "../src/api/banking-balance-values.js";
import { renderDashboardPage } from "../src/pages/dashboard-page.js";
import { renderMarketPage } from "../src/pages/market-page.js";
import { renderBankingPage } from "../src/pages/banking-page.js";
import { normalizeBankingFxBalance, normalizeBankingFxQuote } from "../src/features/banking/banking-fx-read-model.js";
import { precisionData } from "./fixtures/banking-fx-precision.mjs";
const money = (value, scale = 2) => formatFxCurrency(value, "ECO", scale, "en-US");

test("actual zero has currency scale; unavailable values never become zero", () => {
  assert.equal(money("0"), "ECO 0.00");
  assert.equal(money("0.000"), "ECO 0.00");
  for (const value of [null, undefined, "", " ", "bad", "NaN", "Infinity", "0x10", "1e-8", "-1", "1,000", true, false, 0, {}, []]) {
    assert.equal(money(value), "Unavailable", String(value));
    assert.equal(formatFxDecimal(value), "Unavailable", String(value));
  }
  for (const scale of [null, undefined, -1, 19, 1.5, "2"]) assert.equal(formatFxCurrency("1", "ECO", scale), "Unavailable");
});

test("currency scales and all meaningful supplied digits remain visible", () => {
  for (const [value, scale, expected] of [
    ["12", 0, "ECO 12"], ["12", 2, "ECO 12.00"], ["12.3", 3, "ECO 12.300"],
    ["0.00000001", 8, "ECO 0.00000001"], ["0.00000001", 2, "ECO 0.00000001"],
    ["0.000000000000000001", 18, "ECO 0.000000000000000001"],
    ["1.2000", 2, "ECO 1.20"],
  ]) assert.equal(money(value, scale), expected);
});

test("large and near-equal exact strings never pass through binary Number", () => {
  assert.equal(money("999999999999999.99"), "ECO 999,999,999,999,999.99");
  assert.equal(money("999999999999999.98"), "ECO 999,999,999,999,999.98");
  assert.equal(money("99999999999999999999.999999999999999999", 18), "ECO 99,999,999,999,999,999,999.999999999999999999");
  assert.notEqual(money("1.000000000000000001", 18), money("1.000000000000000000", 18));
});

test("rates and percent conversion preserve tiny nonzero values exactly", () => {
  assert.equal(formatFxDecimal("1.000000000000000001"), "1.000000000000000001");
  assert.equal(formatFxDecimal("0.000000000000000001", { percent: true, minimumFractionDigits: 2 }), "0.0000000000000001%");
  assert.equal(formatFxDecimal("0.005", { percent: true, minimumFractionDigits: 2 }), "0.50%");
  assert.equal(formatFxDecimal("0", { percent: true, minimumFractionDigits: 2 }), "0.00%");
  assert.equal(formatFxDecimal("12.345", { percent: true }), "1,234.5%");
});

test("locale grouping keeps exact fractional text and fictional currency code", () => {
  assert.equal(formatFxCurrency("1234567.890123", "ELD", 3, "de-DE"), "ELD 1.234.567,890123");
  assert.equal(formatFxCurrency("1", "bad", 2), "Unavailable");
});

test("actual quote rendering preserves values, scale, immutable key and capability gate", () => {
  const data = precisionData();
  const before = structuredClone(data);
  const html = renderBankingPage(data);
  const quote = html.match(/<section class="player-terminal-fx-quote"[\s\S]*?<\/section>/u)[0];
  for (const text of ["ECO 999,999,999,999,999.99", "ECO 0.00", "ELD 0.00000001", "1.000000000000000001", "0.0000000000000001%"])
    assert.ok(quote.includes(text), text);
  assert.ok(quote.includes(`name="quoteKey" value="${data.bankingFx.currentQuote.quoteKey}"`));
  assert.ok(!quote.includes('name="sourceAmount"'));
  assert.deepEqual(data, before);
  data.capabilities.actions.bankingFxInstant = false;
  assert.match(renderBankingPage(data), /type="submit" disabled>[^]*Convert instantly/u);
  data.bankingFx.currentQuote.feeAmount = null;
  assert.match(renderBankingPage(data), /Instant fee<\/dt><dd>Unavailable/u);
});

test("order history retains decimal amounts and distinguishes an unreported fee", () => {
  const data = precisionData();
  assert.equal(data.bankingFx.pendingOrders[0].feeAmount, "0");
  assert.equal(data.bankingFx.pendingOrders[1].feeAmount, null);
  const html = renderBankingPage(data);
  assert.match(html, /Debit<\/dt><dd>ECO 999,999,999,999,999\.99/u);
  assert.match(html, /Credit<\/dt><dd>ELD 0\.00000001/u);
  assert.match(html, /Fee<\/dt><dd>ECO 0<\/dd>/u);
  assert.match(html, /Fee<\/dt><dd>Unavailable<\/dd>/u);
});

test("required quote fee/spread fields reject missing data instead of inventing zero", () => {
  const quote = precisionData().bankingFx.currentQuote;
  for (const field of ["feeAmount", "spreadRate"]) {
    for (const value of [null, undefined, "", "malformed"]) {
      assert.throws(() => normalizeBankingFxQuote({ ...quote, [field]: value }),
        (error) => error.code === "INVALID_RESPONSE" && error.endpointKey === "bankingFxQuote");
    }
    assert.equal(normalizeBankingFxQuote({ ...quote, [field]: "0" })[field], "0");
  }
});

test("a hold changes the exact spendable amount in Banking and Market Buy", () => {
  const data = precisionData();
  data.session.currencyCode = "ECO";
  data.resourceStatus.banking = { state: "ready" };
  const original = data.bankingFx.balances[0];
  const postedAmount = "999999999999999.012345678901234568";
  const heldAmount = "999999999999999.012345678901234567";
  const availableAmount = "0.000000000000000001";
  const active = { ...original, postedAmount, heldAmount, availableAmount };
  const released = { ...original, postedAmount, heldAmount: 0, availableAmount: postedAmount };
  const fullyHeld = { ...active, heldAmount: postedAmount, availableAmount: 0 };
  for (const [balance, display] of [
    [active, "ECO 0.000000000000000001"],
    [fullyHeld, "ECO 0"],
    [released, "ECO 999,999,999,999,999.012345678901234568"],
  ]) {
    const ledger = mergeTerminalRead(data, "banking", { currentBalances: [balance] });
    ledger.bankingFx.balances = [normalizeBankingFxBalance(balance), ...data.bankingFx.balances.slice(1)];
    const banking = renderBankingPage(ledger);
    assert.ok(banking.includes(`<dt>Available</dt><dd>${display}</dd>`));
    assert.ok(banking.includes(`ECO · ${display} available`));
    assert.ok(banking.includes("ECO 999,999,999,999,999.012345678901234568"));
    assert.ok(renderDashboardPage(ledger, {}, { usePreviewData: true }).includes(`<strong>${display}</strong>`));
    const market = renderMarketPage(ledger, {});
    const buyAccounts = market.match(/<select[^>]+name="sourceAccountKey1"[^>]*>(.*?)<\/select>/s)?.[1];
    assert.ok(buyAccounts?.includes(`<option value="${balance.accountKey}" selected>${display}</option>`)
      || buyAccounts?.includes(`<option value="${balance.accountKey}">${display}</option>`));
    assert.ok(market.includes("Each shows the amount available to spend."));
    if (balance === active) {
      assert.ok(banking.includes("<dt>Held</dt><dd>ECO 999,999,999,999,999.012345678901234567</dd>"));
    }
    if (balance === released) {
      assert.equal(bankAvailabilityNumber(ledger.banking.checking, "ECO"), null);
    }
  }
  assert.throws(() => normalizeBankingFxBalance({ ...active, availableAmount: 0 }), { code: "INVALID_RESPONSE" });
  assert.throws(() => normalizeBankingFxBalance({ ...active, heldAmount: null }), { code: "INVALID_RESPONSE" });
});

test("Banking order history renders exact debit, fee and credit decimal strings", () => {
  const data = precisionData();
  const order = {
    orderKey: "fxo_11111111111111111111111111111111",
    product: "instant",
    status: "settled",
    sourceCurrencyCode: "ECO",
    targetCurrencyCode: "ELD",
    sourceAmount: "999999999999999.01",
    feeAmount: "0.000000000000000001",
    targetAmount: "0.000000000000000009",
  };
  data.bankingFx.completedOrders = [order];
  const html = renderBankingPage(data);
  assert.ok(html.includes("<dt>Debit</dt><dd>ECO 999,999,999,999,999.01</dd>"));
  assert.ok(html.includes("<dt>Fee</dt><dd>ECO 0.000000000000000001</dd>"));
  assert.ok(html.includes("<dt>Credit</dt><dd>ELD 0.000000000000000009</dd>"));
});
