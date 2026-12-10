function record(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}

function nonNegativeNumber(value) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(?:\.\d+)?$/u.test(value))) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function count(value) {
  const number = nonNegativeNumber(value);
  return Number.isSafeInteger(number) ? number : null;
}

export function normalizeStorePurchaseStats(value) {
  const source = record(value) ? value : {};
  const usage = source.completedSystemUsage;
  const complete = usage?.complete === true;
  const totals = complete && Array.isArray(usage.currencyTotals) ? usage.currencyTotals : [];
  const currencyTotals = Object.freeze(totals
    .filter((row) => record(row) && typeof row.currencyCode === "string" && /^[A-Z0-9_]{3,16}$/u.test(row.currencyCode))
    .map((row) => Object.freeze({
      currencyCode: row.currencyCode,
      amountDecimal: typeof row.amountDecimal === "string"
        && /^(?:0|[1-9]\d{0,19})\.\d{2}$/u.test(row.amountDecimal) ? row.amountDecimal : null,
    })));
  const completedSystemUsage = record(usage) ? Object.freeze({
    complete, currencyTotals, missingCurrencyCount: complete ? count(usage.missingCurrencyCount) : null,
  }) : null;
  const available = complete || !Object.hasOwn(source, "completedSystemUsage");
  return Object.freeze({
    purchaseCount: available ? count(source.purchaseCount) : null,
    unitsSold: available ? count(source.unitsSold) : null,
    revenue: available ? nonNegativeNumber(source.revenue) : null,
    completedSystemUsage,
  });
}
