const DECIMAL = /^-?\d{1,20}(?:\.\d{1,18})?$/u;
const SCALE = 18;
// The legacy projection can round a valid 20-digit amount to 10^20.
const LEGACY_MAXIMUM = 10 ** 20;
const AMOUNT_OFFSET = 10n ** BigInt(21 + SCALE);
const legacyDecimalFormat = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: SCALE });
const POSTED_INSTANT = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/u;

export function normalizeBankingDecimal(value) {
  return typeof value === "string" && DECIMAL.test(value) ? value : null;
}

export function ledgerAmountUnits(entry) {
  let value = entry.amountDecimal;
  if (value === undefined && Number.isFinite(entry.amount) && Math.abs(entry.amount) <= LEGACY_MAXIMUM) {
    value = legacyDecimalFormat.format(entry.amount);
  }
  if (value == null) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole + fraction.padEnd(SCALE, "0"));
}

export function ledgerAmountSortValue(_amount, entry) {
  const units = ledgerAmountUnits(entry);
  // The table compares digit strings numerically. An offset keeps negative values in order.
  const amount = units === null ? "unavailable" : String(AMOUNT_OFFSET + units);
  return `${entry.currencyCode || "Unknown currency"} ${amount}`;
}

export function ledgerPostedAt(value) {
  const match = POSTED_INSTANT.exec(value);
  if (!match) return "";
  const [, date, clock, fraction = "", zone] = match;
  const timestamp = Date.parse(`${date}T${clock}${zone}`);
  if (!Number.isFinite(timestamp)) return "";
  return `${new Date(timestamp).toISOString().slice(0, 19)}.${fraction.padEnd(6, "0")}Z`;
}
