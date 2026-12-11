import { COUNTRY_PROFILE_SELECT, readVisibleCountryReference } from "./supabaseCountryReferenceReads.ts";
import { marketBulletinReference } from "../../../shared/marketBulletinReference.ts";
import {
  type PlayerWorldCountryCollectionRecord,
  type PlayerWorldCountryDetailRecord,
  type PlayerWorldCountryRecord,
  type PlayerWorldEconomicSnapshotRecord,
  type PlayerWorldNewsCollectionRecord,
  type PlayerWorldNewsCursor,
  type PlayerWorldNewsRecord,
  type PlayerWorldReadRepository,
  type PlayerWorldReadScope,
  PlayerWorldReadError,
  PlayerWorldReadPersistenceError,
} from "../contracts/playerWorldReadContracts.ts";

interface QueryError {
  readonly message: string;
  readonly code?: string;
}

interface QueryResponse<T> {
  readonly data: T | null;
  readonly error: QueryError | null;
}

interface FilterBuilder extends PromiseLike<QueryResponse<readonly Record<string, unknown>[]>> {
  eq(column: string, value: unknown): FilterBuilder;
  lte(column: string, value: unknown): FilterBuilder;
  or(filters: string): FilterBuilder;
  order(column: string, options?: { readonly ascending?: boolean; readonly referencedTable?: string }): FilterBuilder;
  limit(count: number, options?: { readonly referencedTable?: string }): FilterBuilder;
  maybeSingle(): PromiseLike<QueryResponse<Record<string, unknown>>>;
}

interface QueryBuilder {
  select(columns: string): FilterBuilder;
}

interface PlayerWorldReadClient {
  from(tableName: string): QueryBuilder;
  rpc(functionName: string, args: Readonly<Record<string, unknown>>): PromiseLike<QueryResponse<unknown>>;
}

const MAX_COUNTRIES = 50;

const SNAPSHOT_SELECT = [
  "game_session_id",
  "country_profile_id",
  "snapshot_sequence",
  "effective_at",
  "gdp_growth_rate",
  "inflation_rate",
  "unemployment_rate",
  "interest_rate",
  "consumer_confidence_index",
  "business_confidence_index",
  "exchange_rate_index",
  "market_risk_index",
  "political_stability_index",
].join(",");
const SNAPSHOT_RELATION = "latest_snapshot";

const ASSIGNMENT_SELECT = "game_session_id,player_id,country_profile_id,status,assigned_at";

const NEWS_SELECT = [
  "id",
  "game_session_id",
  "category",
  "sentiment",
  "source",
  "scope",
  "target_key",
  "headline",
  "explanation",
  "magnitude",
  "confidence",
  "volatility_impact",
  "volume_impact",
  "created_tick",
  "expires_tick",
  "created_at",
  "updated_at",
  "metadata",
].join(",");

export class SupabasePlayerWorldReadRepository implements PlayerWorldReadRepository {
  constructor(private readonly client: PlayerWorldReadClient) {}

  async readCountries(scope: PlayerWorldReadScope): Promise<PlayerWorldCountryCollectionRecord> {
    const [countries, playerCountryProfileUuid] = await Promise.all([
      this.readCountriesWithLatestSnapshot(scope.gameId, scope.effectiveAt),
      this.readPlayerCountryProfileUuid(scope.gameId, scope.playerUuid),
    ]);

    return {
      gameId: scope.gameId,
      playerUuid: scope.playerUuid,
      playerCountryProfileUuid,
      countries,
    };
  }

  async readCountry(
    input: PlayerWorldReadScope & { readonly countryCode: string },
  ): Promise<PlayerWorldCountryDetailRecord> {
    const [profile, playerCountryProfileUuid] = await Promise.all([
      this.readVisibleProfile(input.countryCode),
      this.readPlayerCountryProfileUuid(input.gameId, input.playerUuid),
    ]);

    if (!profile) {
      return {
        gameId: input.gameId,
        playerUuid: input.playerUuid,
        playerCountryProfileUuid,
        country: null,
      };
    }

    const snapshot = await this.readLatestSnapshot(
      input.gameId,
      profile.countryProfileUuid,
      input.effectiveAt,
    );

    return {
      gameId: input.gameId,
      playerUuid: input.playerUuid,
      playerCountryProfileUuid,
      country: snapshot ? { ...profile, snapshot } : null,
    };
  }

  async readNews(input: {
    readonly gameId: string;
    readonly limit: number;
    readonly category: string | null;
    readonly cursor: PlayerWorldNewsCursor | null;
  }): Promise<PlayerWorldNewsCollectionRecord> {
    const anchor = input.cursor && {
      createdTick: input.cursor.createdTick,
      shockId: await this.resolveNewsAnchor(input.gameId, input.cursor),
    };
    let query = this.publicNewsQuery(input.gameId, NEWS_SELECT);
    if (input.category) query = query.eq("category", input.category);
    if (anchor) {
      const { createdTick, shockId } = anchor;
      // Keep the stored key literal inside PostgREST's nested logic filter.
      const escapedShockId = shockId.replace(/["\\]/gu, "\\$&");
      query = query.or(
        `created_tick.lt.${createdTick},and(created_tick.eq.${createdTick},shock_id.lt."${escapedShockId}")`,
      );
    }

    const response = await query
      .order("created_tick", { ascending: false })
      .order("shock_id", { ascending: false })
      .limit(input.limit);
    if (response.error) throw mapPersistenceError(response.error);

    return {
      gameId: input.gameId,
      news: await Promise.all((response.data ?? []).map(toNewsRecord)),
    };
  }

  async readNewsBulletin({ gameId, bulletinRef }: { gameId: string; bulletinRef: string }): Promise<PlayerWorldNewsRecord | null> {
    const resolved = await this.client.rpc("resolve_public_market_bulletin_v1", {
      p_game_session_id: gameId,
      p_bulletin_ref: bulletinRef,
    });
    if (resolved.error) throw mapPersistenceError(resolved.error);
    const id = resolved.data;
    if (id === null) return null;
    if (await readNewsReference(gameId, id) !== bulletinRef) throw readFailed();

    const { data: row, error } = await this.publicNewsQuery(gameId, `${NEWS_SELECT},visibility,is_active`)
      .eq("id", id)
      .maybeSingle();
    if (error) throw mapPersistenceError(error);
    if (row === null) return null;
    if (!isRecord(row) || row.id !== id || row.game_session_id !== gameId || row.visibility !== "public" || row.is_active !== true) {
      throw readFailed();
    }
    return toNewsRecord(row);
  }

  private publicNewsQuery(gameId: string, columns: string): FilterBuilder {
    return this.client.from("stock_market_events").select(columns)
      .eq("game_session_id", gameId)
      .eq("visibility", "public")
      .eq("is_active", true);
  }

  private async resolveNewsAnchor(gameId: string, cursor: PlayerWorldNewsCursor): Promise<string> {
    if (cursor.version === 1) return cursor.shockId;

    const result = await this.client.rpc("read_public_market_bulletin_cursor_v1", {
      p_game_session_id: gameId,
      p_bulletin_ref: cursor.bulletinRef,
      p_created_tick: cursor.createdTick,
    });
    if (result.error) throw mapPersistenceError(result.error);
    if (result.data === null) throw new PlayerWorldReadError("invalid_player_world_request", "cursor is invalid.", 400, false);
    if (typeof result.data !== "string" || !result.data.trim()) throw readFailed();
    return result.data;
  }

  private async readCountriesWithLatestSnapshot(
    gameId: string,
    effectiveAt: string,
  ): Promise<readonly PlayerWorldCountryRecord[]> {
    // The inner embed removes profiles without an eligible snapshot before the
    // outer limit. The embedded limit applies independently to each profile.
    const response = await this.client
      .from("country_profiles")
      .select(`${COUNTRY_PROFILE_SELECT},${SNAPSHOT_RELATION}:country_economic_snapshots!inner(${SNAPSHOT_SELECT})`)
      .eq("status", "active")
      .eq(`${SNAPSHOT_RELATION}.game_session_id`, gameId)
      .lte(`${SNAPSHOT_RELATION}.effective_at`, effectiveAt)
      .order("effective_at", { ascending: false, referencedTable: SNAPSHOT_RELATION })
      .order("snapshot_sequence", { ascending: false, referencedTable: SNAPSHOT_RELATION })
      .limit(1, { referencedTable: SNAPSHOT_RELATION })
      .order("country_name", { ascending: true })
      .limit(MAX_COUNTRIES + 1);
    if (response.error) throw mapPersistenceError(response.error);

    const rows = response.data ?? [];
    if (rows.length > MAX_COUNTRIES) throw readFailed();
    const cutoff = Date.parse(effectiveAt);
    const seen = new Set<string>();
    return rows.map((row) => {
      const profile = toCountryProfileRecord(row);
      const latest = row[SNAPSHOT_RELATION];
      if (!Array.isArray(latest) || latest.length !== 1 || !isRecord(latest[0])) throw readFailed();
      const snapshot = toSnapshotRecord(latest[0]);
      if (
        snapshot.gameId !== gameId || snapshot.countryProfileUuid !== profile.countryProfileUuid ||
        Date.parse(snapshot.effectiveAt) > cutoff || seen.has(profile.countryProfileUuid)
      ) throw readFailed();
      seen.add(profile.countryProfileUuid);
      return { ...profile, snapshot };
    });
  }

  private async readLatestSnapshot(
    gameId: string,
    countryProfileUuid: string,
    effectiveAt: string,
  ): Promise<PlayerWorldEconomicSnapshotRecord | null> {
    const response = await this.client
      .from("country_economic_snapshots")
      .select(SNAPSHOT_SELECT)
      .eq("game_session_id", gameId)
      .eq("country_profile_id", countryProfileUuid)
      .lte("effective_at", effectiveAt)
      .order("effective_at", { ascending: false })
      .order("snapshot_sequence", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (response.error) throw mapPersistenceError(response.error);
    if (!response.data) return null;

    const snapshot = toSnapshotRecord(response.data);
    if (snapshot.gameId !== gameId || snapshot.countryProfileUuid !== countryProfileUuid) {
      throw readFailed();
    }
    return snapshot;
  }

  private async readVisibleProfile(
    countryCode: string,
  ): Promise<Omit<PlayerWorldCountryRecord, "snapshot"> | null> {
    const response = await readVisibleCountryReference(this.client, countryCode);
    if (response.error) throw mapPersistenceError(response.error);
    return response.data ? toCountryProfileRecord(response.data) : null;
  }

  private async readPlayerCountryProfileUuid(
    gameId: string,
    playerUuid: string,
  ): Promise<string | null> {
    const response = await this.client
      .from("player_country_assignments")
      .select(ASSIGNMENT_SELECT)
      .eq("game_session_id", gameId)
      .eq("player_id", playerUuid)
      .eq("status", "active")
      .order("assigned_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (response.error) throw mapPersistenceError(response.error);
    if (!response.data) return null;

    if (
      requireText(response.data.game_session_id) !== gameId ||
      requireText(response.data.player_id) !== playerUuid
    ) {
      throw readFailed();
    }
    return requireText(response.data.country_profile_id);
  }
}

function toCountryProfileRecord(
  row: Record<string, unknown>,
): Omit<PlayerWorldCountryRecord, "snapshot"> {
  const metadata = isRecord(row.metadata) ? row.metadata : {};
  return {
    countryProfileUuid: requireUuid(row.id),
    countryCode: requireCountryCode(row.country_code),
    countryName: requireText(row.country_name),
    capitalName: requireText(row.capital_name),
    currencyCode: requireCurrencyCode(row.currency_code),
    status: "active",
    flagUrl: safeMediaUrl(metadata.flagUrl ?? metadata.flag_url),
    mapRegion: optionalText(metadata.mapRegion ?? metadata.map_region),
    mapColor: safeColor(metadata.mapColor ?? metadata.map_color),
  };
}

function toSnapshotRecord(row: Record<string, unknown>): PlayerWorldEconomicSnapshotRecord {
  return {
    gameId: requireUuid(row.game_session_id),
    countryProfileUuid: requireUuid(row.country_profile_id),
    sequence: requireNonNegativeInteger(row.snapshot_sequence),
    effectiveAt: requireTimestamp(row.effective_at),
    gdpGrowthRate: requireFiniteNumber(row.gdp_growth_rate),
    inflationRate: requireFiniteNumber(row.inflation_rate),
    unemploymentRate: requireFiniteNumber(row.unemployment_rate),
    interestRate: requireFiniteNumber(row.interest_rate),
    consumerConfidenceIndex: requireFiniteNumber(row.consumer_confidence_index),
    businessConfidenceIndex: requireFiniteNumber(row.business_confidence_index),
    exchangeRateIndex: requireFiniteNumber(row.exchange_rate_index),
    marketRiskIndex: requireFiniteNumber(row.market_risk_index),
    politicalStabilityIndex: requireFiniteNumber(row.political_stability_index),
  };
}

async function toNewsRecord(row: Record<string, unknown>): Promise<PlayerWorldNewsRecord> {
  const metadata = isRecord(row.metadata) ? row.metadata : {};
  const gameId = requireUuid(row.game_session_id);
  return {
    gameId,
    publicId: await readNewsReference(gameId, row.id),
    category: requireText(row.category),
    sentiment: requireText(row.sentiment),
    source: requireText(row.source),
    scope: requireText(row.scope),
    targetKey: optionalText(row.target_key),
    headline: requireText(row.headline),
    explanation: requireText(row.explanation),
    magnitude: requireFiniteNumber(row.magnitude),
    confidence: requireFiniteNumber(row.confidence),
    volatilityImpact: optionalFiniteNumber(row.volatility_impact),
    volumeImpact: optionalFiniteNumber(row.volume_impact),
    createdTick: requireNonNegativeInteger(row.created_tick),
    expiresTick: optionalNonNegativeInteger(row.expires_tick),
    publishedAt: requireTimestamp(row.created_at),
    updatedAt: requireTimestamp(row.updated_at),
    imageUrl: safeMediaUrl(metadata.imageUrl ?? metadata.image_url),
  };
}

async function readNewsReference(gameId: string, eventId: unknown): Promise<string> {
  if (typeof eventId !== "string") throw readFailed();
  return marketBulletinReference(gameId, eventId).catch(() => { throw readFailed(); });
}

function mapPersistenceError(error: QueryError): PlayerWorldReadPersistenceError {
  return new PlayerWorldReadPersistenceError(
    error.code === "42P01" ? "player_world_schema_not_applied" : "player_world_read_failed",
    "Player world data could not be read.",
  );
}

function readFailed(): PlayerWorldReadPersistenceError {
  return new PlayerWorldReadPersistenceError(
    "player_world_read_failed",
    "Player world data could not be read.",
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
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(text)) {
    throw readFailed();
  }
  return text;
}

function requireCountryCode(value: unknown): string {
  const text = requireText(value).toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{2,31}$/.test(text)) throw readFailed();
  return text;
}

function requireCurrencyCode(value: unknown): string {
  const text = requireText(value).toUpperCase();
  if (!/^[A-Z]{3,8}$/.test(text)) throw readFailed();
  return text;
}

function requireTimestamp(value: unknown): string {
  const text = requireText(value);
  if (!Number.isFinite(Date.parse(text))) throw readFailed();
  return text;
}

function requireFiniteNumber(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) throw readFailed();
  return number;
}

function optionalFiniteNumber(value: unknown): number | null {
  return value === null || value === undefined ? null : requireFiniteNumber(value);
}

function requireNonNegativeInteger(value: unknown): number {
  const number = requireFiniteNumber(value);
  if (!Number.isSafeInteger(number) || number < 0) throw readFailed();
  return number;
}

function optionalNonNegativeInteger(value: unknown): number | null {
  return value === null || value === undefined ? null : requireNonNegativeInteger(value);
}

function safeMediaUrl(value: unknown): string | null {
  const text = optionalText(value);
  if (!text) return null;
  if (text.startsWith("/")) return text.slice(0, 500);
  try {
    const url = new URL(text);
    return url.protocol === "https:" ? url.toString().slice(0, 500) : null;
  } catch {
    return null;
  }
}

function safeColor(value: unknown): string | null {
  const text = optionalText(value);
  return text && /^#[0-9a-f]{6}$/i.test(text) ? text.toUpperCase() : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
