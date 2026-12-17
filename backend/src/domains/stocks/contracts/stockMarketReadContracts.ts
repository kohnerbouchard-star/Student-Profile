export interface StockMarketReadRequestBody {
  readonly gameSessionId: string;
  readonly ticker?: string;
  readonly includeHistory?: boolean;
  readonly historyLimit?: number;
}

export interface StockMarketReadInput {
  readonly gameSessionId: string;
  readonly ticker?: string;
  readonly includeHistory: boolean;
  readonly historyLimit: number;
}

export interface StockMarketAssetDecimalFields {
  readonly currentPriceDecimal?: string | null;
  readonly previousCloseDecimal?: string | null;
  readonly dayOpenDecimal?: string | null;
  readonly dayHighDecimal?: string | null;
  readonly dayLowDecimal?: string | null;
  readonly marketCapDecimal?: string | null;
}

export interface StockMarketHistoryDecimalFields {
  readonly priceDecimal?: string | null;
  readonly previousPriceDecimal?: string | null;
  readonly openDecimal?: string | null;
  readonly highDecimal?: string | null;
  readonly lowDecimal?: string | null;
  readonly closeDecimal?: string | null;
}

export interface StockMarketBoardStockDto extends StockMarketAssetDecimalFields {
  readonly assetId: string;
  readonly ticker: string;
  readonly companyName: string;
  readonly sector: string;
  readonly countryCode: string;
  readonly listingCurrencyCode?: string;
  readonly currentPrice: number;
  readonly previousClose: number;
  readonly changePct: number;
  readonly openPrice: number;
  readonly dayHigh: number;
  readonly dayLow: number;
  readonly volume: number;
  readonly marketCap: number | null;
  readonly currentVolatility: number;
  readonly longRunVolatility: number;
  readonly description: string | null;
}

export interface StockMarketHistoryPointDto extends StockMarketHistoryDecimalFields {
  readonly tickIndex: number;
  readonly price: number;
  readonly previousPrice: number;
  readonly changePct: number;
  readonly volume: number;
  readonly createdAt: string;
}

export interface StockMarketEmptyStateDto {
  readonly reason: "stock_market_not_initialized";
  readonly recommendedAction: "run_stock_market_seed_copy";
}

export interface StockMarketReadResult {
  readonly gameSessionId: string;
  readonly tickIndex: number;
  readonly stocks: readonly StockMarketBoardStockDto[];
  readonly ticker?: string;
  readonly stock?: StockMarketBoardStockDto | null;
  readonly history?: readonly StockMarketHistoryPointDto[];
  readonly emptyState?: StockMarketEmptyStateDto;
}

export interface StockMarketReadSuccessBody extends StockMarketReadResult {
  readonly ok: true;
}

export interface StockMarketReadRepository {
  read(input: StockMarketReadInput): Promise<StockMarketReadResult>;
}

export type StockMarketReadErrorCode =
  | "invalid_stock_market_read_request"
  | "game_session_not_found"
  | "stock_market_schema_not_applied"
  | "stock_market_read_failed";

export class StockMarketReadError extends Error {
  readonly code: StockMarketReadErrorCode;
  readonly status: number;

  constructor(code: StockMarketReadErrorCode, message: string, status = 500) {
    super(message);
    this.name = "StockMarketReadError";
    this.code = code;
    this.status = status;
  }
}
