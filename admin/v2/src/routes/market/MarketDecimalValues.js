const MARKET_DECIMAL_PATTERN = /^(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,4})?$/u;

export function normalizeMarketDecimals(row, keys) {
  return Object.fromEntries(keys.filter((key) => Object.hasOwn(row, key)).map((key) => [
    key,
    typeof row[key] === "string" && MARKET_DECIMAL_PATTERN.test(row[key]) ? row[key] : null,
  ]));
}

export function marketListingCurrency(value) {
  const code = String(value ?? "").trim();
  return /^[A-Z][A-Z0-9_]{1,15}$/u.test(code) ? code : "";
}

export function marketPriceUnits(value) {
  if (typeof value === "string" && MARKET_DECIMAL_PATTERN.test(value)) {
    const [whole, fraction = ""] = value.split(".");
    return BigInt(whole + fraction.padEnd(4, "0"));
  }
  return null;
}

export function displayPriceUnits(units) {
  const absolute = units < 0n ? -units : units;
  const whole = (absolute / 10_000n).toLocaleString("en-US");
  const fraction = (absolute % 10_000n).toString().padStart(4, "0").replace(/0+$/u, "");
  return `${units < 0n ? "−" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}
