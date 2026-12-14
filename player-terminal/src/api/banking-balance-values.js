// Player ledger "balance" is a posted amount. Availability is a separate field.
const DECIMAL = /^(-?)(\d{0,20})(?:\.(\d{1,18}))?$/u;
const BALANCE_SCALE = 10n ** 18n;
const LEGACY_SCALE = 100_000_000n;

function numericLiteral(value) {
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) return "";
  const literal = value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 18 });
  return Number(literal) === value ? literal : "";
}

export function bankingBalanceDecimal(value) {
  const raw = typeof value === "string" ? value.trim() : numericLiteral(value);
  const match = DECIMAL.exec(raw);
  if (!match) return null;
  const [, sign, integer, fraction = ""] = match;
  if (!integer && !fraction) return null;
  const whole = integer.replace(/^0+/u, "") || "0";
  const remainder = fraction.replace(/0+$/u, "");
  const negative = sign && (whole !== "0" || remainder) ? "-" : "";
  return `${negative}${whole}${remainder ? `.${remainder}` : ""}`;
}

export function bankingBalanceUnits(value) {
  const decimal = bankingBalanceDecimal(value);
  if (decimal === null) return null;
  const [whole, remainder = ""] = decimal.replace(/^-/, "").split(".");
  const units = BigInt(whole) * BALANCE_SCALE + BigInt(remainder.padEnd(18, "0"));
  return decimal.startsWith("-") ? -units : units;
}

export function sumBankingBalances(left, right) {
  const leftUnits = bankingBalanceUnits(left);
  const rightUnits = bankingBalanceUnits(right);
  if (leftUnits === null || rightUnits === null) return null;
  const sum = leftUnits + rightUnits;
  const magnitude = sum < 0n ? -sum : sum;
  return `${sum < 0n ? "-" : ""}${magnitude / BALANCE_SCALE}.${String(magnitude % BALANCE_SCALE).padStart(18, "0")}`;
}

function bankingAmount(value) {
  const decimal = bankingBalanceDecimal(value);
  if (decimal === null) return null;
  if (typeof value === "number") return value;
  const numeric = Number(decimal);
  return numericLiteral(numeric) === decimal ? numeric : decimal;
}

function reportedValue(row, canonical, alias) {
  return Object.hasOwn(row, canonical) ? row[canonical] : row[alias];
}

function legacyUnits(value) {
  // Legacy fallback rows omitted the available amount. For numbers, below 2^26
  // the distance between neighbouring Numbers is less than one legacy unit.
  if (typeof value === "number" && Math.abs(value) >= 2 ** 26) return null;
  const units = bankingBalanceUnits(value);
  const factor = BALANCE_SCALE / LEGACY_SCALE;
  return units !== null && units % factor === 0n ? units / factor : null;
}

function reconciledAvailability(posted, held) {
  const postedUnits = legacyUnits(posted);
  const heldUnits = legacyUnits(held);
  if (postedUnits === null || heldUnits === null || heldUnits < 0n || postedUnits < heldUnits) return null;
  const difference = postedUnits - heldUnits;
  return bankingAmount(`${difference / LEGACY_SCALE}.${String(difference % LEGACY_SCALE).padStart(8, "0")}`);
}

export function bankAvailability(account, expectedCurrency) {
  if (!account || account.configured === false ||
    (expectedCurrency && account.currencyCode && account.currencyCode !== expectedCurrency)) return null;
  return bankingAmount(reportedValue(account, "availableAmount", "available"));
}

export function bankAvailabilityNumber(account, expectedCurrency) {
  const value = bankAvailability(account, expectedCurrency);
  return typeof value === "number" ? value : null;
}

export function projectBankingBalanceAmounts(row, { deriveMissing = true } = {}) {
  const posted = reportedValue(row, "postedAmount", "balance");
  const rawHold = reportedValue(row, "heldAmount", "held");
  const postedAmount = bankingAmount(posted);
  const hold = bankingAmount(rawHold);
  const heldAmount = hold !== null && !String(hold).startsWith("-") ? hold : null;
  let availableAmount = bankAvailability(row);
  const explicitlyReported = Object.hasOwn(row, "availableAmount") || Object.hasOwn(row, "available");
  if (deriveMissing && !explicitlyReported && postedAmount !== null && heldAmount !== null) {
    availableAmount = reconciledAvailability(posted, rawHold);
  }
  return { postedAmount, heldAmount, availableAmount, balance: postedAmount, available: availableAmount };
}
