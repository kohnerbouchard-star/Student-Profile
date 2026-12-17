import type {
  StockMarketAssetDecimalFields,
  StockMarketHistoryDecimalFields,
} from "../contracts/stockMarketReadContracts.ts";

const ASSET_COLUMNS = {
  currentPriceDecimal: "current_price",
  previousCloseDecimal: "previous_close",
  dayOpenDecimal: "open_price",
  dayHighDecimal: "day_high",
  dayLowDecimal: "day_low",
  marketCapDecimal: "market_cap",
} as const;
const HISTORY_COLUMNS = {
  priceDecimal: "price",
  previousPriceDecimal: "previous_price",
  openDecimal: "open",
  highDecimal: "high",
  lowDecimal: "low",
  closeDecimal: "close",
} as const;

const PRICE = /^(?:0|[1-9][0-9]{0,13})(?:\.[0-9]{1,4})?$/u;
const CAPITALIZATION = /^(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,4})?$/u;

export const STOCK_MARKET_ASSET_DECIMAL_SELECT = decimalSelect(ASSET_COLUMNS);
const HISTORY_SELECT = `*,${decimalSelect(HISTORY_COLUMNS)}`;

function decimalSelect(columns: Record<string, string>): string {
  return Object.values(columns).map((column) =>
    `${column}_decimal:${column}::text`
  ).join(",");
}

function readDecimalFields(row: object, columns: Record<string, string>) {
  const raw = row as Record<string, unknown>;
  const fields: Record<string, string | null> = {};
  for (const [field, column] of Object.entries(columns)) {
    const alias = `${column}_decimal`;
    if (!Object.hasOwn(raw, alias)) continue;
    const value = raw[alias];
    const pattern = column === "market_cap" ? CAPITALIZATION : PRICE;
    fields[field] = typeof value === "string" && pattern.test(value)
      ? value
      : null;
  }
  return Object.keys(fields).length ? fields : undefined;
}

export function readStockMarketAssetDecimals(
  row: object,
): StockMarketAssetDecimalFields | undefined {
  return readDecimalFields(row, ASSET_COLUMNS);
}

export function readStockMarketHistoryDecimals(
  row: object,
): StockMarketHistoryDecimalFields | undefined {
  return readDecimalFields(row, HISTORY_COLUMNS);
}

/** Project the table-valued history result before the SDK parses its JSON. */
export function selectStockMarketHistoryDecimals<T>(
  query: PromiseLike<
    {
      readonly data: T | null;
      readonly error: { readonly message: string } | null;
    }
  >,
): PromiseLike<
  {
    readonly data: T | null;
    readonly error: { readonly message: string } | null;
  }
> {
  if ("select" in query && typeof query.select === "function") {
    return query.select(HISTORY_SELECT);
  }
  return Promise.resolve({
    data: null,
    error: { message: "Market history projection is unavailable." },
  });
}
