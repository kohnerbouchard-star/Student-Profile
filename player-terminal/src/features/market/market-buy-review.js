import { bankingBalanceDecimal, bankingBalanceUnits } from "../../api/banking-balance-values.js";
import { isEndpointEnabled } from "../../api/capabilities.js";
import { ApiRequestError } from "../../api/errors.js";
import { normalizeWritePayload } from "../../api/payload-normalizer.js";
import { formatBankingCurrency, formatFxCurrency } from "../banking/fx-decimal-display.js";
import { canonicalMarketFundingAmount } from "./market-values.js";
import { decimalText, decimalUnits, exactTradeTerms, matchesExactTradeSettlement } from "./market-trade-terms.js";
import { reportedMarketStatus } from "./reported-market-status.js";

const ACCOUNT_KEY = /^bac_[0-9a-f]{32}$/u;
const QUOTE_KEY = /^sbq_[0-9a-f]{32}$/u;
export function exactBuyTerms(data, asset, quantity = "1") {
  return exactTradeTerms(data, asset, quantity, "buy");
}

function buyRows(read) {
  return [1, 2, 3].map((index) => ({
    sourceAccountKey: String(read(`sourceAccountKey${index}`) || "").trim().toLowerCase(),
    amount: read(`targetAmount${index}`),
  })).filter((row) => row.sourceAccountKey || String(row.amount ?? "").trim());
}

function exactFunding(terms, rows) {
  if (terms.issue || !rows.length) return null;
  const allocations = [];
  const seen = new Set();
  let funded = 0n;
  for (const row of rows) {
    const targetAmountDecimal = canonicalMarketFundingAmount(row.amount);
    if (!ACCOUNT_KEY.test(row.sourceAccountKey) || seen.has(row.sourceAccountKey)
      || targetAmountDecimal === null || decimalUnits(targetAmountDecimal, terms.minorUnit) === null) return null;
    seen.add(row.sourceAccountKey);
    funded += decimalUnits(targetAmountDecimal);
    allocations.push({ sourceAccountKey: row.sourceAccountKey, targetAmountDecimal });
  }
  return { allocations, funded };
}

export function exactBuyDraft(terms, raw) {
  if (terms.issue) throw new Error(terms.issue);
  const funding = exactFunding(terms, buyRows((key) => raw[key]));
  if (funding?.funded !== terms.grossUnits) {
    throw new Error("Enter payments in the listing currency that add up to the trade total.");
  }
  return normalizeWritePayload("marketOrder", {
    action: raw.action, ticker: raw.ticker, quantity: raw.quantity,
    expectedPriceDecimal: terms.priceDecimal, expectedTickIndex: raw.expectedTickIndex,
    allocations: funding.allocations,
  });
}

export function roundStock(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10_000) / 10_000;
}

export function numericBuyIsFunded(payload) {
  const gross = roundStock(payload.quantity * payload.expectedPrice);
  const funded = roundStock(payload.allocations.reduce((sum, row) => sum + row.targetAmount, 0));
  return Math.abs(funded - gross) < 0.00001;
}

export function updateBuySummary(state, form, config, asset, currencyCode) {
  const read = (key) => form.elements.namedItem(key)?.value;
  const terms = exactBuyTerms(state, asset, read("quantity"));
  const rows = buyRows(read);
  let values;
  let valid;
  if (terms) {
    const funding = exactFunding(terms, rows);
    const remaining = funding && terms.grossUnits > funding.funded ? terms.grossUnits - funding.funded : 0n;
    values = [terms.grossDecimal, funding && decimalText(funding.funded), funding && decimalText(remaining)]
      .map((value) => formatFxCurrency(value, terms.currencyCode, terms.minorUnit));
    valid = funding?.funded === terms.grossUnits && funding !== null;
    let guidance = terms.issue || "";
    if (!guidance && !funding && rows.length) guidance = "Check the account and amount for each payment.";
    if (!guidance && funding?.funded > terms.grossUnits) guidance = "Your payments add up to more than the trade total.";
    const issue = form.querySelector("[data-player-market-buy-issue]");
    if (issue) { issue.hidden = !guidance; issue.textContent = guidance; }
  } else {
    const estimate = roundStock(Math.max(0, Number(read("quantity")) || 0) * Number(asset.price || 0));
    const amounts = rows.map((row) => Number(row.amount));
    const funded = roundStock(amounts.reduce((sum, amount) => sum + (Number.isFinite(amount) ? amount : 0), 0));
    values = [estimate, funded, roundStock(Math.max(estimate - funded, 0))]
      .map((value) => formatBankingCurrency(value, currencyCode));
    valid = rows.length > 0 && rows.every((row, index) => ACCOUNT_KEY.test(row.sourceAccountKey)
      && Number.isFinite(amounts[index]) && amounts[index] > 0) && estimate > 0 && Math.abs(funded - estimate) < 0.00001;
  }
  ["estimated-total", "funded-total", "remaining-total"].forEach((id, index) => {
    form.querySelector(`[data-player-market-${id}]`)?.replaceChildren(document.createTextNode(values[index]));
  });
  const submit = form.querySelector('button[type="submit"]');
  if (submit && submit.getAttribute("aria-busy") !== "true") {
    submit.disabled = !(valid && isEndpointEnabled(state?.capabilities, "marketOrder") && reportedMarketStatus(state, config) === "OPEN");
  }
}

export function buyReviewIntent(payload, accounts, currencyCode, terms) {
  return Object.freeze({
    payload: Object.freeze(payload), currencyCode, terms: terms && Object.freeze(terms),
    allocations: Object.freeze(payload.allocations.map((row) => Object.freeze({
      ...row, currencyCode: accounts.get(row.sourceAccountKey).currencyCode,
    }))),
  });
}

// Funding rates are decimal text even for numeric Stock orders. Never reconstruct
// them from debit / contribution: a source debit is rounded to its own minor unit.
function fundingUnits(value, scale = 18) {
  if (!Number.isSafeInteger(scale) || scale < 0 || scale > 18 || typeof value !== "string"
    || !/^(?:0|[1-9][0-9]{0,19})(?:\.[0-9]{1,18})?$/u.test(value)) return null;
  const units = bankingBalanceUnits(value);
  return units !== null && units % 10n ** BigInt(18 - scale) === 0n ? units : null;
}

function ratesMatch(line, original, fx) {
  for (const field of ["customer_rate", "reference_rate", "effective_rate", "spread_rate"]) {
    const spread = field === "spread_rate";
    const raw = line[field];
    if (raw === undefined && original?.[field] === undefined && !(fx && field === "customer_rate")) continue;
    const units = fundingUnits(raw, spread ? 8 : 18);
    if (units === null || (spread ? units >= 10n ** 18n : units <= 0n)) return false;
    if (!fx && units !== (spread ? 0n : 10n ** 18n)) return false;
    if (original && units !== fundingUnits(original[field], spread ? 8 : 18)) return false;
  }
  return true;
}

function paymentsMatch(lines, allocations, currencyCode, minorUnit, originalLines, exact) {
  if (!Array.isArray(lines) || lines.length !== allocations.length) return false;
  const amount = (value, scale) => fundingUnits(!exact && typeof value === "number" ? bankingBalanceDecimal(value) : value, scale);
  return allocations.every((row) => {
    const line = lines.find((entry) => entry?.source_account_key === row.sourceAccountKey);
    const original = originalLines?.find((entry) => entry?.source_account_key === row.sourceAccountKey);
    const fx = row.currencyCode !== currencyCode;
    if (!line || !/^[A-Z]{3}$/u.test(row.currencyCode) || line.source_currency_code !== row.currencyCode
      || line.target_currency_code !== currencyCode || line.requires_fx !== fx
      || line.target_minor_unit !== minorUnit || (exact && line.source_minor_unit === undefined)) return false;
    const debit = amount(line.source_debit, line.source_minor_unit);
    const target = amount(line.target_contribution, minorUnit);
    const expected = bankingBalanceUnits(exact ? row.targetAmountDecimal : row.targetAmount);
    return debit !== null && debit > 0n && target !== null && target > 0n && target === expected
      && (fx || debit === target) && ratesMatch(line, original, fx)
      && (!originalLines || (original && line.source_minor_unit === original.source_minor_unit
        && debit === amount(original.source_debit, original.source_minor_unit)));
  });
}

export function requireNumericBuyResult(result, intent, quote) {
  const { payload, currencyCode, allocations } = intent;
  const value = quote ? result?.settlement : result?.quote;
  const funding = value?.funding;
  // Keep a completely missing receipt on the existing check-holdings path.
  if (quote && !value) throw new ApiRequestError("We couldn’t verify the receipt for this trade.", {
    code: "INVALID_RESPONSE", endpointKey: "marketOrder",
  });
  if (result?.ok === true && result.action === (quote ? "settle_buy_quote" : "create_buy_quote")
    && typeof value?.quoteKey === "string" && QUOTE_KEY.test(value.quoteKey)
    && value.ticker === payload.ticker && value.listingCurrencyCode === currencyCode
    && value.priceTickIndex === payload.expectedTickIndex && value.quantity === payload.quantity
    && value.grossValue === roundStock(payload.expectedPrice * payload.quantity)
    && (quote ? value.quoteKey === quote.quoteKey && Array.isArray(quote.funding?.lines) && value.executionPrice === payload.expectedPrice
      && funding?.quote_key === quote.funding.quote_key && funding?.target_minor_unit === quote.funding.target_minor_unit
      : value.quotedPrice === payload.expectedPrice && Number.isFinite(Date.parse(value.expiresAt)))
    && funding && (funding.funding_context_kind === undefined || funding.funding_context_kind === "stocks.immediate-buy")
    && (funding.funding_context_key === undefined || funding.funding_context_key === value.quoteKey)
    && (funding.target_currency_code === undefined || funding.target_currency_code === currencyCode)
    && (funding.target_amount === undefined || bankingBalanceUnits(funding.target_amount) === bankingBalanceUnits(value.grossValue))
    && paymentsMatch(funding.lines, allocations, currencyCode, funding.target_minor_unit, quote?.funding.lines, false)) return;
  throw new ApiRequestError(quote ? "We couldn’t verify the receipt for this trade." : "We couldn’t verify this buy quote. Review the same terms again.", {
    status: 502, code: "STOCK_TRADE_EVIDENCE_UNCONFIRMED", endpointKey: "marketOrder",
  });
}

function fundingMatches(funding, quoteKey, terms, allocations, original) {
  return funding?.funding_context_kind === "stocks.immediate-buy" && funding.funding_context_key === quoteKey
    && funding.target_currency_code === terms.currencyCode && funding.target_minor_unit === terms.minorUnit
    && (!original || funding.quote_key === original.quote_key) && decimalUnits(funding.target_amount) === terms.grossUnits
    && paymentsMatch(funding.lines, allocations, terms.currencyCode, terms.minorUnit, original?.lines, true);
}

export function requireExactBuyResult(result, intent, quote) {
  const action = quote ? "settle_buy_quote" : "create_buy_quote";
  const value = quote ? result?.settlement : result?.quote;
  const { payload, terms, allocations } = intent;
  if (result?.ok === true && result.action === action && typeof value?.quoteKey === "string" && QUOTE_KEY.test(value.quoteKey)
    && (quote
      ? quote.quoteKey === value.quoteKey && Array.isArray(quote.funding?.lines) && matchesExactTradeSettlement(value, payload, terms)
      : value.ticker === payload.ticker && value.listingCurrencyCode === terms.currencyCode
        && value.priceTickIndex === payload.expectedTickIndex && decimalUnits(value.quantityDecimal) === terms.quantityUnits
        && decimalUnits(value.grossValueDecimal) === terms.grossUnits
        && decimalUnits(value.quotedPriceDecimal) === decimalUnits(terms.priceDecimal)
        && Number.isFinite(Date.parse(value.expiresAt)))
    && fundingMatches(value.funding, value.quoteKey, terms, allocations, quote?.funding)) return;
  throw new ApiRequestError(quote ? "We couldn’t verify the receipt for this trade." : "We couldn’t verify this buy quote. Review the same terms again.", {
    status: 502, code: "STOCK_TRADE_EVIDENCE_UNCONFIRMED", endpointKey: "marketOrder",
  });
}
