import { projectBusinessStockListing } from "../services/businessStockListingProjection.ts";
import {
  PlayerStockAssetListPersistenceError,
  type PlayerStockAssetListRepository,
  type PlayerStockAssetListRepositoryResult,
  type PlayerStockAssetRecord,
  type PlayerStockLatestTickRecord,
} from "../contracts/playerStockAssetListContracts.ts";
import {
  readStockMarketAssetDecimals,
  STOCK_MARKET_ASSET_DECIMAL_SELECT,
} from "./supabaseStockMarketDecimalProjection.ts";

interface QueryError {
  readonly message: string;
  readonly code?: string;
}

interface QueryResponse<T> {
  readonly data: T | null;
  readonly error: QueryError | null;
}

interface FilterBuilder
  extends PromiseLike<QueryResponse<readonly Record<string, unknown>[]>> {
  eq(column: string, value: unknown): FilterBuilder;
  in(column: string, values: readonly unknown[]): FilterBuilder;
  order(
    column: string,
    options?: { readonly ascending?: boolean },
  ): FilterBuilder;
  range(from: number, to: number): FilterBuilder;
  limit(count: number): FilterBuilder;
}

interface QueryBuilder {
  select(columns: string): FilterBuilder;
}

interface PlayerStockAssetListClient {
  from(
    tableName: "game_session_stock_assets" | "player_stock_watchlist",
  ): QueryBuilder;
  rpc<T>(
    functionName: string,
    args?: unknown,
  ): PromiseLike<QueryResponse<T>>;
}

const ASSET_SELECT = [
  "id",
  "game_session_id",
  "ticker",
  "company_name",
  "sector_key",
  "country_code",
  "listing_currency_code",
  "business_public_key",
  "business_ipo_key",
  "business_financials",
  "business_market_policy",
  "description",
  "current_price",
  "previous_close",
  "open_price",
  "day_high",
  "day_low",
  "market_cap",
  STOCK_MARKET_ASSET_DECIMAL_SELECT,
  "current_volatility",
  "long_run_volatility",
  "is_active",
].join(",");
const WATCHLIST_SELECT = "game_session_id,player_id,stock_asset_id";

export class SupabasePlayerStockAssetListRepository
  implements PlayerStockAssetListRepository {
  constructor(private readonly client: PlayerStockAssetListClient) {}

  async listAssets(input: {
    readonly gameId: string;
    readonly playerUuid: string;
    readonly limit: number;
    readonly offset: number;
  }): Promise<PlayerStockAssetListRepositoryResult> {
    const [assetResponse, tickResponse] = await Promise.all([
      this.client
        .from("game_session_stock_assets")
        .select(ASSET_SELECT)
        .eq("game_session_id", input.gameId)
        .eq("is_active", true)
        .order("ticker", { ascending: true })
        .order("id", { ascending: true })
        .range(input.offset, input.offset + input.limit - 1),
      this.client.rpc<readonly Record<string, unknown>[]>(
        "read_latest_stock_market_ticks_for_game",
        {
          p_game_session_id: input.gameId,
          p_ticker: null,
        },
      ),
    ]);

    if (assetResponse.error) throw mapPersistenceError(assetResponse.error);
    if (tickResponse.error) throw mapPersistenceError(tickResponse.error);

    const assets = (assetResponse.data ?? []).map(toAssetRecord);
    const assetIds = assets.map((asset) => asset.internalAssetUuid);
    let watchlistedAssetUuids: string[] = [];

    if (assetIds.length > 0) {
      const watchlistResponse = await this.client
        .from("player_stock_watchlist")
        .select(WATCHLIST_SELECT)
        .eq("game_session_id", input.gameId)
        .eq("player_id", input.playerUuid)
        .in("stock_asset_id", assetIds)
        .limit(assetIds.length + 1);
      if (watchlistResponse.error) {
        throw mapPersistenceError(watchlistResponse.error);
      }

      const assetIdSet = new Set(assetIds);
      watchlistedAssetUuids = (watchlistResponse.data ?? []).map((row) => {
        if (
          requireUuid(row.game_session_id) !== input.gameId ||
          requireUuid(row.player_id) !== input.playerUuid
        ) {
          throw readFailed();
        }
        const assetUuid = requireUuid(row.stock_asset_id);
        if (!assetIdSet.has(assetUuid)) throw readFailed();
        return assetUuid;
      });
      if (
        new Set(watchlistedAssetUuids).size !== watchlistedAssetUuids.length
      ) {
        throw readFailed();
      }
    }

    return {
      gameId: input.gameId,
      playerUuid: input.playerUuid,
      assets,
      latestTicks: (tickResponse.data ?? []).map(toLatestTickRecord),
      watchlistedAssetUuids,
    };
  }
}

function toAssetRecord(row: Record<string, unknown>): PlayerStockAssetRecord {
  if (row.is_active !== true) throw readFailed();
  const decimals = readStockMarketAssetDecimals(row);

  return {
    internalAssetUuid: requireUuid(row.id),
    gameId: requireUuid(row.game_session_id),
    ticker: requireTicker(row.ticker),
    companyName: requireText(row.company_name),
    sector: requireText(row.sector_key),
    countryCode: requireCountryCode(row.country_code),
    listingCurrencyCode: requireCurrencyCode(row.listing_currency_code),
    description: optionalText(row.description),
    ...(row.business_public_key == null
      ? {}
      : { commonEquity: projectBusinessStockListing(row) }),
    currentPrice: requireFiniteNumber(row.current_price),
    previousClose: requireFiniteNumber(row.previous_close),
    openPrice: requireFiniteNumber(row.open_price),
    dayHigh: requireFiniteNumber(row.day_high),
    dayLow: requireFiniteNumber(row.day_low),
    marketCap: optionalFiniteNumber(row.market_cap),
    ...(decimals ? { decimals } : {}),
    currentVolatility: requireFiniteNumber(row.current_volatility),
    longRunVolatility: requireFiniteNumber(row.long_run_volatility),
  };
}

function toLatestTickRecord(
  row: Record<string, unknown>,
): PlayerStockLatestTickRecord {
  return {
    gameId: requireUuid(row.game_session_id),
    internalAssetUuid: requireUuid(row.stock_asset_id),
    tickIndex: requireNonNegativeInteger(row.tick_index),
    volume: requireNonNegativeInteger(row.volume),
  };
}

function mapPersistenceError(
  error: QueryError,
): PlayerStockAssetListPersistenceError {
  const message = error.message.toLowerCase();
  const schemaMissing = error.code === "42P01" ||
    error.code === "42703" ||
    message.includes("does not exist") ||
    message.includes("schema cache");

  return new PlayerStockAssetListPersistenceError(
    schemaMissing
      ? "player_stock_asset_schema_not_applied"
      : "player_stock_asset_read_failed",
    "Player stock assets could not be read.",
  );
}

function readFailed(): PlayerStockAssetListPersistenceError {
  return new PlayerStockAssetListPersistenceError(
    "player_stock_asset_read_failed",
    "Player stock assets could not be read.",
  );
}

function requireText(value: unknown): string {
  if (typeof value === "string" && value.trim()) return value.trim();
  throw readFailed();
}

function optionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function requireUuid(value: unknown): string {
  const text = requireText(value).toLowerCase();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
      .test(
        text,
      )
  ) {
    throw readFailed();
  }
  return text;
}

function requireTicker(value: unknown): string {
  const text = requireText(value).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(text)) throw readFailed();
  return text;
}

function requireCountryCode(value: unknown): string {
  const text = requireText(value).toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{2,31}$/.test(text)) throw readFailed();
  return text;
}

function requireCurrencyCode(value: unknown): string {
  const text = requireText(value).toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{1,15}$/.test(text)) throw readFailed();
  return text;
}

function requireFiniteNumber(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) throw readFailed();
  return number;
}

function optionalFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  return requireFiniteNumber(value);
}

function requireNonNegativeInteger(value: unknown): number {
  const number = requireFiniteNumber(value);
  if (!Number.isSafeInteger(number) || number < 0) throw readFailed();
  return number;
}
