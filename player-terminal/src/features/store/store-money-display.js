import { formatFxDecimal } from "../banking/fx-decimal-display.js";

export function formatStoreMoney(value, currencyCode) {
  if (typeof currencyCode !== "string" || !/^[A-Z0-9_]{3,16}$/u.test(currencyCode)) return "Currency unavailable";
  const decimal = typeof value === "number" && Number.isFinite(value) ? String(value) : value;
  const amount = formatFxDecimal(decimal);
  return amount === "Unavailable" ? "Amount unavailable" : `${currencyCode} ${amount}`;
}
