import type { StockMarketCurrencyValueDecimals } from "../contracts/stockMarketPlayerReadContracts.ts";

const SCALE_DIGITS = 48;
const SCALE = 10n ** BigInt(SCALE_DIGITS);
const DECIMAL = /^(-?)(0|[1-9]\d{0,47})(?:\.(\d{1,48}))?$/u;
const CURRENCY_VALUES = [
  "marketValueDecimal",
  "costBasisDecimal",
  "unrealizedPnlDecimal",
  "realizedPnlDecimal",
] as const;

function units(
  value: unknown,
  wholePlaces = SCALE_DIGITS,
  places = SCALE_DIGITS,
  signed = true,
): bigint | null {
  const match = typeof value === "string" ? DECIMAL.exec(value) : null;
  if (!match) return null;
  const [, sign, whole, fraction = ""] = match;
  if (
    whole.length > wholePlaces || fraction.length > places || (!signed && sign)
  ) return null;
  return BigInt(sign + whole + fraction.padEnd(SCALE_DIGITS, "0"));
}

function decimal(value: bigint | null): string | null {
  if (value === null) return null;
  const magnitude = value < 0n ? -value : value;
  const whole = magnitude / SCALE;
  const fraction = (magnitude % SCALE).toString()
    .padStart(SCALE_DIGITS, "0").replace(/0+$/u, "");
  return `${value < 0n ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

function multiply(left: bigint | null, right: bigint | null) {
  if (left === null || right === null) return null;
  return left * right / SCALE;
}

export function portfolioHoldingDecimals(input: {
  readonly quantity: unknown;
  readonly averageCost: unknown;
  readonly currentPrice: unknown;
  readonly realizedPnl: unknown;
}) {
  const quantity = units(input.quantity, 19, 4, false);
  // The Business position RPC can divide historic consideration by share units.
  // Keep its returned fractional digits plus the holding's four quantity places.
  const averageCost = units(input.averageCost, 16, SCALE_DIGITS - 4, false);
  const currentPrice = units(input.currentPrice, 14, 4, false);
  const marketValue = multiply(quantity, currentPrice);
  const costBasis = multiply(quantity, averageCost);
  return {
    quantityDecimal: decimal(quantity),
    averageCostDecimal: decimal(averageCost),
    currentPriceDecimal: decimal(currentPrice),
    marketValueDecimal: decimal(marketValue),
    costBasisDecimal: decimal(costBasis),
    unrealizedPnlDecimal: decimal(
      marketValue === null || costBasis === null
        ? null
        : marketValue - costBasis,
    ),
    realizedPnlDecimal: decimal(units(input.realizedPnl, 16, 4)),
  };
}

export function portfolioCurrencyDecimals(
  currency: string,
  rows: readonly StockMarketCurrencyValueDecimals[],
): StockMarketCurrencyValueDecimals | undefined {
  if (!rows.some((row) => Object.hasOwn(row, "marketValueDecimal"))) {
    return undefined;
  }
  const result: Record<string, string | null> = {};
  for (const field of CURRENCY_VALUES) {
    let total = 0n;
    let available = currency !== "UNKNOWN";
    if (available) {
      for (const row of rows) {
        const amount = units(row[field]);
        if (amount === null) {
          available = false;
          break;
        }
        total += amount;
      }
    }
    result[field] = decimal(available ? total : null);
  }
  return result;
}
