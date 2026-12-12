import type { StockMarketPreviousListingPeriod } from "../contracts/stockPreviousListingPeriodContracts.ts";

export type { StockMarketPreviousListingPeriod } from "../contracts/stockPreviousListingPeriodContracts.ts";

interface PreviousListingPeriodClient {
  rpc(
    functionName: string,
    args: {
      readonly p_game_session_id: string;
      readonly p_stock_asset_id: string;
    },
  ): PromiseLike<{ readonly data: unknown; readonly error: unknown }>;
}

const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/u;
const INSTANT =
  /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/u;
const PRICE = /^(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/u;
const CURRENCY = /^[A-Z][A-Z0-9_]{1,15}$/u;
const UNAVAILABLE: StockMarketPreviousListingPeriod = { status: "unavailable" };

export async function readStockMarketPreviousListingPeriod(
  client: PreviousListingPeriodClient,
  gameId: string,
  assetId: string,
  expectedCurrencyCode?: string,
): Promise<StockMarketPreviousListingPeriod> {
  try {
    const result = await client.rpc(
      "read_stock_market_previous_listing_period_v1",
      {
        p_game_session_id: gameId,
        p_stock_asset_id: assetId,
      },
    );
    if (result.error) return UNAVAILABLE;
    if (result.data === null) return { status: "no_receipt" };
    return projectPeriod(result.data, expectedCurrencyCode);
  } catch {
    return UNAVAILABLE;
  }
}

function projectPeriod(
  value: unknown,
  expectedCurrencyCode?: string,
): StockMarketPreviousListingPeriod {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return UNAVAILABLE;
  }
  const {
    status,
    tradingDay,
    timezone,
    opensAt,
    closesAt,
    finalizedAt,
    observedAt,
    priceDecimal,
    listingCurrencyCode,
  } = value as Record<string, unknown>;
  if (
    typeof tradingDay !== "string" || !isLocalDate(tradingDay) ||
    !isTimeZone(timezone) ||
    typeof opensAt !== "string" || typeof closesAt !== "string" ||
    typeof finalizedAt !== "string"
  ) return UNAVAILABLE;

  const opened = exactInstant(opensAt);
  const closed = exactInstant(closesAt);
  const finalized = exactInstant(finalizedAt);
  if (
    opened === null || closed === null || finalized === null ||
    opened >= closed || closed > finalized
  ) return UNAVAILABLE;

  const bounds = { tradingDay, timezone, opensAt, closesAt, finalizedAt };
  if (status === "empty" || status === "incomplete") {
    return observedAt === null && priceDecimal === null &&
        listingCurrencyCode === null
      ? { status, ...bounds }
      : UNAVAILABLE;
  }
  if (
    status !== "verified_close" || typeof observedAt !== "string" ||
    typeof priceDecimal !== "string" ||
    !PRICE.test(priceDecimal) || /^0(?:\.0+)?$/u.test(priceDecimal) ||
    typeof listingCurrencyCode !== "string" ||
    !CURRENCY.test(listingCurrencyCode) ||
    (expectedCurrencyCode !== undefined &&
      expectedCurrencyCode !== listingCurrencyCode)
  ) return UNAVAILABLE;

  const observed = exactInstant(observedAt);
  return observed !== null && opened <= observed && observed < closed
    ? { status, ...bounds, observedAt, priceDecimal, listingCurrencyCode }
    : UNAVAILABLE;
}

function exactInstant(value: string): bigint | null {
  const match = INSTANT.exec(value);
  if (!match || !isLocalDate(match[1])) return null;
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) return null;
  const tail = (match[2] || "").padEnd(6, "0").slice(3);
  return BigInt(milliseconds) * 1000n + BigInt(tail);
}

function isLocalDate(value: string): boolean {
  if (!LOCAL_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

function isTimeZone(value: unknown): value is string {
  if (
    typeof value !== "string" || !/^[A-Za-z][A-Za-z0-9_+/-]{0,79}$/u.test(value)
  ) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
