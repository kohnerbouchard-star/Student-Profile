// Both stored Business quote and receipt amounts use numeric(18,4).
export function businessStoreMoneyUnits(
  value: unknown,
  signed = false,
): bigint | null {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string") return null;
  const parts = /^(-?)(0|[1-9][0-9]{0,13})(?:\.([0-9]{1,4}))?$/u.exec(text);
  if (!parts || parts[0] !== text || (parts[1] && !signed)) return null;
  const [, sign, whole, fraction = ""] = parts;
  return BigInt(`${sign}${whole}${fraction.padEnd(4, "0")}`);
}
