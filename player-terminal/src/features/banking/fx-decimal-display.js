import { bankingBalanceDecimal } from "../../api/banking-balance-values.js";

// Presentation only: quotes/orders retain their original decimal strings for commands.
const DECIMAL = /^(?:0|[1-9][0-9]{0,47})(?:\.[0-9]{1,48})?$/u;
const UNAVAILABLE = "Unavailable";

export function formatFxDecimal(value, {
  minimumFractionDigits = 0,
  maximumFractionDigits = 18,
  maximumIntegerDigits = 20,
  percent = false,
  locale,
} = {}) {
  if (typeof value !== "string" || !DECIMAL.test(value) ||
    !Number.isSafeInteger(maximumFractionDigits) ||
    maximumFractionDigits < 0 || maximumFractionDigits > 48 ||
    !Number.isSafeInteger(minimumFractionDigits) ||
    minimumFractionDigits < 0 || minimumFractionDigits > maximumFractionDigits ||
    !Number.isSafeInteger(maximumIntegerDigits) ||
    maximumIntegerDigits < 1 || maximumIntegerDigits > 48) return UNAVAILABLE;
  const [whole, fraction = ""] = value.split(".");
  if (whole.length > maximumIntegerDigits || fraction.length > maximumFractionDigits) return UNAVAILABLE;
  const digits = whole + fraction;
  const boundary = whole.length + (percent ? 2 : 0);
  const integer = digits.slice(0, boundary).padEnd(boundary, "0");
  const remainder = digits.slice(boundary).replace(/0+$/u, "")
    .padEnd(minimumFractionDigits, "0");
  const options = { numberingSystem: "latn" };
  const grouped = new Intl.NumberFormat(locale, {
    ...options, maximumFractionDigits: 0,
  }).format(BigInt(integer));
  const separator = new Intl.NumberFormat(locale, options)
    .formatToParts(1.1).find((part) => part.type === "decimal").value;
  return `${grouped}${remainder ? separator + remainder : ""}${percent ? "%" : ""}`;
}

export function formatFxCurrency(value, currencyCode, minorUnit, locale) {
  if (typeof currencyCode !== "string" || !/^[A-Z]{3}$/u.test(currencyCode) ||
    !Number.isSafeInteger(minorUnit) || minorUnit < 0 || minorUnit > 18) {
    return UNAVAILABLE;
  }
  const amount = formatFxDecimal(value, { minimumFractionDigits: minorUnit, locale });
  return amount === UNAVAILABLE ? amount : `${currencyCode} ${amount}`;
}

export function formatBankingCurrency(value, currencyCode) {
  const decimal = bankingBalanceDecimal(value);
  if (decimal === null || typeof currencyCode !== "string" || !/^[A-Z]{3}$/u.test(currencyCode)) return UNAVAILABLE;
  const negative = decimal.startsWith("-");
  const amount = formatFxDecimal(negative ? decimal.slice(1) : decimal);
  return `${currencyCode} ${negative ? "-" : ""}${amount}`;
}
