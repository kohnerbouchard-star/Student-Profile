import { formatBankingCurrency, formatFxDecimal } from "../banking/fx-decimal-display.js";
import { formatNumber } from "../../core/format.js";

const PRICE_DECIMAL = /^(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/u;
const CAP_DECIMAL = /^(?:0|[1-9]\d{0,15})(?:\.\d{1,4})?$/u;
const CURRENCY = /^[A-Z]{3}$/u;

function canonicalTradeDecimal(value, pattern, exclusiveMaximum) {
  if (typeof value !== "string" || pattern.exec(value)?.[0] !== value) return null;
  const [whole, fraction = ""] = value.split(".");
  if (BigInt(whole) >= exclusiveMaximum) return null;
  const significantFraction = fraction.replace(/0+$/u, "");
  if (significantFraction) return `${whole}.${significantFraction}`;
  return whole === "0" ? null : whole;
}

export function canonicalMarketTradePrice(value) {
  return canonicalTradeDecimal(value, PRICE_DECIMAL, 1_000_000_000_000n);
}

export function canonicalMarketFundingAmount(value) {
  return canonicalTradeDecimal(value, CAP_DECIMAL, 999_999_999_999_999n);
}

export function reportedMarketDecimals(source, keys) {
  const values = {};
  for (const key of keys) {
    if (!Object.hasOwn(source, key)) continue;
    const value = source[key];
    const pattern = key === "marketCapDecimal" ? CAP_DECIMAL : PRICE_DECIMAL;
    values[key] = typeof value === "string" && pattern.test(value) ? value : null;
  }
  return values;
}

export function marketValueLabel(exactValue, numericValue, currency, listingCurrency = currency) {
  if (exactValue === undefined) {
    return currency ? formatBankingCurrency(numericValue, currency)
      : Number.isFinite(numericValue) ? formatNumber(numericValue, 4) : "Unavailable";
  }
  const amount = formatFxDecimal(exactValue);
  return amount !== "Unavailable" && CURRENCY.test(listingCurrency) ? `${listingCurrency} ${amount}` : amount;
}

export function marketShareQuantityLabel(quantity, display = formatNumber(quantity, 4)) {
  const isOne = quantity === 1 || (typeof quantity === "string" && /^1(?:\.0+)?$/u.test(quantity));
  return `${display} ${isOne ? "share" : "shares"}`;
}

export function marketInstrumentCountLabel(count, description = "") {
  const instrument = count === 1 ? "instrument" : "instruments";
  return description ? `${count} ${description} ${instrument}` : `${count} ${instrument}`;
}
