import { isResourceUnavailable } from "../../api/resource-status.js";
import { canonicalMarketTradePrice } from "./market-values.js";

const CURRENCY = /^[A-Z]{3}$/u;
const STORED_DECIMAL = /^(0|[1-9][0-9]{0,19})(?:\.([0-9]{1,18}))?$/u;
const SHARE_SCALE = 4;
const PRODUCT_DIVISOR = 100_000_000n;
const GROSS_LIMIT = 10_000_000_000_000_000_000n;

export function decimalUnits(value, scale = SHARE_SCALE) {
  const match = typeof value === "string" ? STORED_DECIMAL.exec(value) : null;
  if (!match || match[0] !== value) return null;
  const fraction = (match[2] || "").replace(/0+$/u, "");
  if (fraction.length > scale) return null;
  return BigInt(match[1] + fraction.padEnd(scale, "0"));
}

export function decimalText(units, scale = SHARE_SCALE) {
  const digits = units.toString().padStart(scale + 1, "0");
  if (scale === 0) return digits;
  const fraction = digits.slice(-scale).replace(/0+$/u, "");
  return `${digits.slice(0, -scale)}${fraction ? `.${fraction}` : ""}`;
}

// Match the Stock settlement's single rounding step at the listing currency's precision.
export function tradeGrossDecimal(quantityUnits, priceUnits, minorUnit) {
  const product = quantityUnits * priceUnits * 10n ** BigInt(minorUnit);
  return decimalText((product + PRODUCT_DIVISOR / 2n) / PRODUCT_DIVISOR, minorUnit);
}

export function exactTradeTerms(data, asset, quantity, order) {
  if (!asset || !Object.hasOwn(asset, "currentPriceDecimal")) return undefined;
  const priceDecimal = canonicalMarketTradePrice(asset.currentPriceDecimal);
  if (priceDecimal === null) {
    return { issue: decimalUnits(asset.currentPriceDecimal) === null
      ? `We couldn’t verify the current share price. Refresh Market data before reviewing your ${order}.`
      : `The recorded share price is outside the supported ${order} range.` };
  }
  const currencyCode = asset.listingCurrencyCode;
  const currencies = data?.bankingFx?.currencies;
  const minorUnit = !isResourceUnavailable(data, "bankingFx") && Array.isArray(currencies)
    ? currencies.find((entry) => entry?.currencyCode === currencyCode)?.minorUnit : undefined;
  if (!CURRENCY.test(currencyCode) || !Number.isSafeInteger(minorUnit) || minorUnit < 0 || minorUnit > 18) {
    return { issue: `We couldn’t verify how to round payments in this currency. Refresh Market data and try again.` };
  }
  const quantityUnits = decimalUnits(String(quantity ?? ""));
  if (quantityUnits === null || quantityUnits <= 0n || quantityUnits >= 10_000_000_000n) {
    return { issue: "Enter a quantity from 0.0001 to 999,999.9999 shares, with up to four decimal places." };
  }
  const grossDecimal = tradeGrossDecimal(quantityUnits, decimalUnits(priceDecimal), minorUnit);
  const grossUnits = decimalUnits(grossDecimal);
  if (grossUnits === null || grossUnits <= 0n || grossUnits >= GROSS_LIMIT) {
    return { issue: "This total is outside the payment range or has too many decimal places. Try a different quantity." };
  }
  return { priceDecimal, currencyCode, minorUnit, quantityUnits, grossDecimal, grossUnits };
}

export function matchesExactTradeSettlement(value, payload, terms) {
  return value?.ticker === payload.ticker && value.listingCurrencyCode === terms.currencyCode
    && value.priceTickIndex === payload.expectedTickIndex
    && decimalUnits(value.quantityDecimal) === terms.quantityUnits && decimalUnits(value.grossValueDecimal) === terms.grossUnits
    && decimalUnits(value.executionPriceDecimal) === decimalUnits(terms.priceDecimal)
    && typeof value.filledAt === "string" && Number.isFinite(Date.parse(value.filledAt)) && typeof value.alreadyCompleted === "boolean"
    && decimalUnits(value.holdingQuantityAfterDecimal) !== null && decimalUnits(value.averageCostAfterDecimal) !== null;
}
