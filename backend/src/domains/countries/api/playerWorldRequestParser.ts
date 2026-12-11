import {
  PlayerWorldReadError,
  type PlayerWorldNewsCursor,
  type PlayerWorldNewsCursorV2,
  type PlayerWorldParsedRequest,
  type PlayerWorldRoute,
} from "../contracts/playerWorldReadContracts.ts";
import { isMarketBulletinReference } from "../../../shared/marketBulletinReference.ts";

const DEFAULT_NEWS_LIMIT = 25;
export const MAX_PLAYER_WORLD_NEWS_LIMIT = 50;
const COUNTRY_CODE_PATTERN = /^[A-Z][A-Z0-9_]{2,31}$/;
const V1_SHOCK_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const GAME_QUERY_FIELDS = ["gameSessionId", "game_session_id", "gameId", "game_id"] as const;
const GAME_HEADERS = ["x-econovaria-game-session-id", "x-econovaria-game-id"] as const;
const NEWS_QUERY_FIELDS = new Set(["limit", "category", "cursor"]);
const NEWS_CATEGORIES = new Set([
  "geopolitical",
  "war_conflict",
  "natural_disaster",
  "supply_chain",
  "resource_shock",
  "policy",
  "macro",
  "sector",
  "country",
  "company",
  "technology",
  "infrastructure",
  "energy",
  "agriculture",
  "finance",
]);

export function parsePlayerWorldReadRequest(
  request: Request,
  route: PlayerWorldRoute,
): PlayerWorldParsedRequest {
  const url = new URL(request.url);
  rejectClientGameSelection(url.searchParams, request.headers);

  if (route.kind === "countries") {
    rejectUnexpectedQuery(url.searchParams, new Set());
    return { kind: "countries" };
  }

  if (route.kind === "country") {
    rejectUnexpectedQuery(url.searchParams, new Set());
    return {
      kind: "country",
      countryCode: normalizeCountryCode(route.countryIdentifier),
    };
  }

  if (url.searchParams.has("bulletinRef")) {
    const bulletinRef = url.searchParams.get("bulletinRef");
    if (url.searchParams.size !== 1 || !isMarketBulletinReference(bulletinRef)) {
      throw invalidRequest("bulletinRef is invalid.");
    }
    return { kind: "news", news: { bulletinRef } };
  }

  rejectUnexpectedQuery(url.searchParams, NEWS_QUERY_FIELDS);
  return {
    kind: "news",
    news: {
      limit: readLimit(url.searchParams),
      category: readCategory(url.searchParams),
      cursor: readCursor(url.searchParams),
    },
  };
}

export function encodePlayerWorldNewsCursor(cursor: PlayerWorldNewsCursorV2): string {
  return `v2.${cursor.createdTick}.${cursor.bulletinRef}`;
}

export function decodePlayerWorldNewsCursor(value: string): PlayerWorldNewsCursor {
  const match = /^v([12])\.(\d+)\.(.+)$/u.exec(value.trim());
  if (!match) throw invalidRequest("cursor is invalid.");

  const [, version, tick, reference] = match;
  const createdTick = Number(tick);
  if (!Number.isSafeInteger(createdTick) || createdTick < 0) throw invalidRequest("cursor is invalid.");
  if (version === "2") {
    if (!isMarketBulletinReference(reference)) throw invalidRequest("cursor is invalid.");
    const cursor = { version: 2, createdTick, bulletinRef: reference } as const;
    if (encodePlayerWorldNewsCursor(cursor) !== value) throw invalidRequest("cursor is invalid.");
    return cursor;
  }

  let shockId: string;
  try {
    shockId = decodeURIComponent(reference ?? "");
  } catch {
    throw invalidRequest("cursor is invalid.");
  }

  if (!V1_SHOCK_ID_PATTERN.test(shockId) || shockId !== shockId.trim()) throw invalidRequest("cursor is invalid.");
  return { version: 1, createdTick, shockId };
}

function rejectClientGameSelection(searchParams: URLSearchParams, headers: Headers): void {
  if (GAME_QUERY_FIELDS.some((field) => searchParams.has(field)) || GAME_HEADERS.some((header) => headers.has(header))) {
    throw invalidRequest("World reads derive game scope from x-player-session-token.");
  }
}

function rejectUnexpectedQuery(searchParams: URLSearchParams, allowed: ReadonlySet<string>): void {
  let unsupported = "";
  searchParams.forEach((_value, key) => {
    if (!unsupported && !allowed.has(key)) unsupported = key;
  });
  if (unsupported) throw invalidRequest(`Unsupported query parameter: ${unsupported}.`);
}

function normalizeCountryCode(value: string): string {
  const countryCode = value.trim().toUpperCase();
  if (!COUNTRY_CODE_PATTERN.test(countryCode)) {
    throw invalidRequest("countryId must be a public country code.");
  }
  return countryCode;
}

function readLimit(searchParams: URLSearchParams): number {
  const values = searchParams.getAll("limit");
  if (values.length > 1) throw invalidRequest("At most one limit is allowed.");
  if (values.length === 0) return DEFAULT_NEWS_LIMIT;

  const limit = Number(values[0]);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PLAYER_WORLD_NEWS_LIMIT) {
    throw invalidRequest(`limit must be an integer between 1 and ${MAX_PLAYER_WORLD_NEWS_LIMIT}.`);
  }
  return limit;
}

function readCategory(searchParams: URLSearchParams): string | null {
  const values = searchParams.getAll("category");
  if (values.length > 1) throw invalidRequest("At most one category is allowed.");
  if (values.length === 0) return null;

  const category = values[0]?.trim().toLowerCase() ?? "";
  if (!NEWS_CATEGORIES.has(category)) throw invalidRequest("category is not supported.");
  return category;
}

function readCursor(searchParams: URLSearchParams): PlayerWorldNewsCursor | null {
  const values = searchParams.getAll("cursor");
  if (values.length > 1) throw invalidRequest("At most one cursor is allowed.");
  if (values.length === 0) return null;
  return decodePlayerWorldNewsCursor(values[0] ?? "");
}

function invalidRequest(message: string): PlayerWorldReadError {
  return new PlayerWorldReadError(
    "invalid_player_world_request",
    message,
    400,
    false,
  );
}
