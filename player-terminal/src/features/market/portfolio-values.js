import { bankingBalanceDecimal } from "../../api/banking-balance-values.js";
import { formatFxDecimal } from "../banking/fx-decimal-display.js";

const DISPLAY_OPTIONS = { maximumIntegerDigits: 48, maximumFractionDigits: 48 };
const DECIMAL = /^(-?)(0|[1-9]\d{0,47})(?:\.(\d{1,48}))?$/u;
const LISTING_CURRENCY = /^[A-Z][A-Z0-9_]{2,15}$/u;
const SCALE = 10n ** BigInt(DISPLAY_OPTIONS.maximumFractionDigits);
const NONNEGATIVE_FIELDS = [
  "quantityDecimal", "averageCostDecimal", "currentPriceDecimal", "marketValueDecimal", "costBasisDecimal",
];
const SIGNED_FIELDS = ["unrealizedPnlDecimal", "realizedPnlDecimal"];

export function portfolioListingCurrency(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return LISTING_CURRENCY.test(code) ? code : "UNKNOWN";
}

export function reportedPortfolioDecimals(holding) {
  const fields = {};
  for (const key of [...NONNEGATIVE_FIELDS, ...SIGNED_FIELDS]) {
    if (!Object.hasOwn(holding ?? {}, key)) continue;
    const value = holding[key];
    const match = typeof value === "string" ? DECIMAL.exec(value) : null;
    fields[key] = match && (!match[1] || SIGNED_FIELDS.includes(key)) ? value : null;
  }
  return fields;
}

export function portfolioAmount(holding, field) {
  const decimal = holding[`${field}Decimal`];
  return decimal === undefined ? bankingBalanceDecimal(holding[field]) : decimal;
}

function unitsFromDecimal(decimal) {
  const match = typeof decimal === "string" ? DECIMAL.exec(decimal) : null;
  if (!match) return null;
  const [, sign, whole, fraction = ""] = match;
  const units = BigInt(whole) * SCALE + BigInt(fraction.padEnd(DISPLAY_OPTIONS.maximumFractionDigits, "0"));
  return sign ? -units : units;
}

export function visiblePortfolioPosition(holding) {
  const quantity = unitsFromDecimal(portfolioAmount(holding, "quantity"));
  return quantity === null || quantity > 0n;
}

export function sumPortfolioAmounts(holdings, field) {
  let total = 0n;
  for (const holding of holdings) {
    const units = unitsFromDecimal(portfolioAmount(holding, field));
    if (units === null) return null;
    total += units;
  }
  const magnitude = total < 0n ? -total : total;
  return `${total < 0n ? "-" : ""}${magnitude / SCALE}.${String(magnitude % SCALE).padStart(DISPLAY_OPTIONS.maximumFractionDigits, "0")}`;
}

export function formatPortfolioAmount(decimal, currency) {
  const code = currency ? portfolioListingCurrency(currency) : "";
  if (code === "UNKNOWN") return "Currency unavailable";
  const units = unitsFromDecimal(decimal);
  if (units === null) return "Unavailable";
  const result = formatFxDecimal(decimal.replace(/^-/, ""), DISPLAY_OPTIONS);
  if (result === "Unavailable") return result;
  return `${code ? code + " " : ""}${units < 0n ? "-" : ""}${result}`;
}

export function portfolioReturn(holding) {
  let gain = unitsFromDecimal(portfolioAmount(holding, "unrealizedPnl"));
  if (gain === null) return "Return unavailable";
  let basis = unitsFromDecimal(portfolioAmount(holding, "costBasis"));
  if (holding.costBasis === undefined && holding.costBasisDecimal === undefined) {
    const quantity = unitsFromDecimal(portfolioAmount(holding, "quantity"));
    const averageCost = unitsFromDecimal(portfolioAmount(holding, "averageCost"));
    if (quantity === null || averageCost === null) return "Return unavailable";
    basis = quantity * averageCost;
    gain *= SCALE;
  }
  if (basis === null || basis <= 0n) return "Return unavailable";
  const magnitude = gain < 0n ? -gain : gain;
  // Round the ratio in hundredths of a percent before formatting it.
  const hundredths = (magnitude * 20_000n + basis) / (basis * 2n);
  if (hundredths === 0n && gain !== 0n) return gain > 0n ? "Gain under 0.01%" : "Loss under 0.01%";
  const decimal = `${hundredths / 100n}.${String(hundredths % 100n).padStart(2, "0")}`;
  const percent = formatFxDecimal(decimal, { ...DISPLAY_OPTIONS, minimumFractionDigits: 2 });
  return percent === "Unavailable" ? "Return unavailable" : `${gain < 0n ? "-" : "+"}${percent}%`;
}
