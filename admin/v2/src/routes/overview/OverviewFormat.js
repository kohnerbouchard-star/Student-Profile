export function present(value, fallback = "Not available") {
  return value === null || value === undefined || value === "" ? fallback : String(value);
}

export function displayNumber(value) {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric.toLocaleString("en-US") : "—";
}

export function displayAmount(value, currencyCode) {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "—";
  const suffix = String(currencyCode || "").trim();
  return `${numeric.toLocaleString("en-US", { maximumFractionDigits: 2 })}${suffix ? ` ${suffix}` : ""}`;
}

export function titleCase(value, fallback = "Not available") {
  const text = String(value || "").trim();
  if (!text) return fallback;
  return text.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function count(value, collection) {
  if (value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return Array.isArray(collection) ? collection.length : null;
}
