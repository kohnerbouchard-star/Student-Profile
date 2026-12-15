import { formatBankingCurrency, formatFxDecimal } from "../banking/fx-decimal-display.js";
import { formatNumber } from "../../core/format.js";

const PRICE_DECIMAL = /^(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/u;
const CAP_DECIMAL = /^(?:0|[1-9]\d{0,15})(?:\.\d{1,4})?$/u;
const CURRENCY = /^[A-Z]{3}$/u;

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

export function marketInstrumentCountLabel(count, description = "") {
  const instrument = count === 1 ? "instrument" : "instruments";
  return description ? `${count} ${description} ${instrument}` : `${count} ${instrument}`;
}
