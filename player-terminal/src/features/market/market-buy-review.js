import { bankingBalanceDecimal, bankingBalanceUnits } from "../../api/banking-balance-values.js";
import { ApiRequestError } from "../../api/errors.js";

const QUOTE_KEY = /^sbq_[0-9a-f]{32}$/u;

export function roundStock(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10_000) / 10_000;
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
