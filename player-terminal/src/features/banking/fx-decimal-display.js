import { bankingBalanceDecimal } from "../../api/banking-balance-values.js";

// Presentation only: quotes/orders retain their original decimal strings for commands.
const DECIMAL = /^(?:0|[1-9][0-9]{0,19})(?:\.[0-9]{1,18})?$/u;
const UNAVAILABLE = "Unavailable";

export function formatFxDecimal(value, {
  minimumFractionDigits = 0,
  percent = false,
  locale,
} = {}) {
  if (typeof value !== "string" || !DECIMAL.test(value) ||
    !Number.isSafeInteger(minimumFractionDigits) ||
    minimumFractionDigits < 0 || minimumFractionDigits > 18) return UNAVAILABLE;
  const [whole, fraction = ""] = value.split(".");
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

// Ordinary display only. Keep exact prices, funding and order values on their
// existing formatters and data paths. Round decimal strings without Number loss.
export function formatMoneyToTwoDecimals(value, currencyCode) {
  const decimal = bankingBalanceDecimal(value);
  if (decimal === null) return UNAVAILABLE;
  const negative = decimal.startsWith("-");
  const [whole, fraction = ""] = decimal.replace(/^-/, "").split(".");
  let cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
  if (fraction.length > 2 && fraction[2] >= "5") cents += 1n;
  if (typeof currencyCode !== "string" || !/^[A-Z]{3}$/u.test(currencyCode)) return UNAVAILABLE;
  const amount = `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
  const formatted = formatFxDecimal(amount, { minimumFractionDigits: 2 });
  return formatted === UNAVAILABLE ? formatted : `${currencyCode} ${negative && cents !== 0n ? "-" : ""}${formatted}`;
}
