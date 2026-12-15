import {
  ADMIN_API_BASE_PATH, DEFAULT_TIMEOUT_MS, AdminTransportDiagnostic, normalizeTimeout,
} from "./admin-api-diagnostics.js";
import {
  canonicalResponseCode, bodyErrorDiagnostic, invalidResponse, parseJsonResponse, linkAbortSignal,
  abortError, serializeJsonBody, requestAdminJson,
} from "./admin-api-request.js";

import { isAdminErrorEnvelope, normalizeAdminError } from "../core/error-envelope.js";
const ADMIN_OVERVIEW_RESOURCE_KEYS = Object.freeze([
  "dashboard",
  "games",
  "store",
]);
const ADMIN_MARKET_RESOURCE_KEYS = Object.freeze([
  "assets",
  "events",
  "trades",
]);
const ADMIN_MARKET_DETAIL_RESOURCE_KEYS = Object.freeze([
  "profile",
  "chart",
  "financials",
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OPAQUE_GAME_PATTERN = /^[a-z0-9][a-z0-9._~-]{15,127}$/i;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,159}$/;
const STORE_CREATE_FIELDS = Object.freeze([
  "itemKey",
  "name",
  "description",
  "category",
  "price",
  "currencyCode",
  "stockQuantity",
  "status",
  "visibility",
  "sortOrder",
]);
const STORE_UPDATE_FIELDS = Object.freeze(STORE_CREATE_FIELDS.filter((field) => field !== "itemKey"));
const PLAYER_CREATE_FIELDS = Object.freeze([
  "displayName",
  "rosterLabel",
  "playerIdentifier",
  "accessCode",
]);
const PLAYER_PROFILE_SETTING_FIELDS = Object.freeze([
  "displayName",
  "status",
  "countryAssignment",
  "adminNote",
]);
const PLAYER_CREDENTIAL_FIELDS = Object.freeze([
  "playerIdentifier",
  "accessCode",
]);

function requireGameToken(value) {
  const token = String(value || "").trim();
  if (!UUID_PATTERN.test(token) && !OPAQUE_GAME_PATTERN.test(token)) {
    throw new AdminTransportDiagnostic({ status: 400, code: "GAME_CONTEXT_REQUIRED" });
  }
  return encodeURIComponent(token);
}

function requireItemToken(value) {
  const token = String(value || "").trim();
  if (!UUID_PATTERN.test(token)) {
    throw new AdminTransportDiagnostic({ status: 400, code: "INVALID_REQUEST" });
  }
  return encodeURIComponent(token);
}

function requirePlayerToken(value) {
  const token = String(value || "").trim();
  if (!UUID_PATTERN.test(token)) {
    throw new AdminTransportDiagnostic({ status: 400, code: "INVALID_REQUEST" });
  }
  return encodeURIComponent(token);
}

function requireIdempotencyKey(value) {
  const key = String(value || "").trim();
  if (!IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw new AdminTransportDiagnostic({ status: 400, code: "INVALID_REQUEST" });
  }
  return key;
}

function storeCollectionPath(gameId, { includeReadProjection = false } = {}) {
  const path = `/games/${requireGameToken(gameId)}/store/items`;
  return includeReadProjection ? `${path}?include=stock,prices,purchaseStats` : path;
}

function storeItemPath(gameId, itemId) {
  return `${storeCollectionPath(gameId)}/${requireItemToken(itemId)}`;
}

function playersCollectionPath(gameId) {
  return `/games/${requireGameToken(gameId)}/players`;
}

function readStoryHistoryRef(value) {
  return typeof value === "string" && value.length === 68 && /^sch_[0-9a-f]{64}$/u.test(value) ? value : null;
}

function isStoryHistoryCursor(value) {
  return typeof value === "string" && value === value.trim() && /^[A-Za-z0-9._~-]{1,512}$/u.test(value);
}

function isStoryDeliveryRef(value) {
  return typeof value === "string" && value.length === 36 && /^ndl_[0-9a-f]{32}$/u.test(value);
}

export function isExactStoryTimestamp(value) {
  return typeof value === "string" && value.length === 27
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u.test(value) && Number.isFinite(Date.parse(value));
}

function playerStoryChroniclePath(gameId, playerRef, { section = "choices", filter = "all", delivery, cursor } = {}) {
  const deliveryDetail = ["cash", "routes", "linked", "fx", "locations", "bulletins"].includes(section);
  const bounded = section === "pending" || section === "linked";
  if (!readStoryHistoryRef(playerRef) || (cursor != null && (bounded || !isStoryHistoryCursor(cursor)))
    || (!deliveryDetail && !bounded && section !== "choices" && section !== "deliveries")
    || (deliveryDetail ? !isStoryDeliveryRef(delivery) : delivery != null)
    || (filter !== "all" && (section !== "deliveries" || filter !== "required"))) {
    throw new AdminTransportDiagnostic({ status: 400, code: "INVALID_REQUEST" });
  }
  const query = new URLSearchParams(bounded ? {} : { limit: "12" });
  if (section !== "choices") query.set("section", section);
  if (filter === "required") query.set("filter", filter);
  if (deliveryDetail) query.set("delivery", delivery);
  if (cursor != null) query.set("cursor", cursor);
  return `${playersCollectionPath(gameId)}/${playerRef}/story-chronicle?${query}`;
}

function playerPath(gameId, playerId) {
  return `${playersCollectionPath(gameId)}/${requirePlayerToken(playerId)}`;
}

function playerSettingsPath(gameId, playerId) {
  return `${playerPath(gameId, playerId)}/settings`;
}

function playerCredentialPath(gameId, playerId) {
  return `${playerPath(gameId, playerId)}/access-code/reset`;
}

function marketBasePath(gameId) {
  return `/games/${requireGameToken(gameId)}/market`;
}

function marketResourceSpecs(gameId) {
  return Object.freeze({
    assets: () => `${marketBasePath(gameId)}/assets?include=quotes`,
    events: () => `${marketBasePath(gameId)}/events?status=active,recent`,
    trades: () => `${marketBasePath(gameId)}/trades/recent?scope=all-players`,
  });
}

function marketDetailResourceSpecs(gameId, resourceId) {
  const assetPath = () => `${marketBasePath(gameId)}/assets/${requireItemToken(resourceId)}`;
  return Object.freeze({
    profile: () => `${assetPath()}/profile`,
    chart: () => `${assetPath()}/chart`,
    financials: () => `${assetPath()}/financials`,
  });
}

function overviewResourceSpecs(gameId) {
  return Object.freeze({
    dashboard: () => `/games/${requireGameToken(gameId)}/dashboard`,
    games: () => "/games",
    notifications: () => `/games/${requireGameToken(gameId)}/notifications`,
    store: () => storeCollectionPath(gameId, { includeReadProjection: true }),
  });
}

function storeMutationBody(value, allowedFields) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AdminTransportDiagnostic({ status: 422, code: "VALIDATION_FAILED" });
  }
  const body = {};
  allowedFields.forEach((field) => {
    if (Object.hasOwn(value, field) && value[field] !== undefined) {
      body[field] = value[field];
    }
  });
  if (Object.keys(body).length === 0) {
    throw new AdminTransportDiagnostic({ status: 422, code: "VALIDATION_FAILED" });
  }
  return body;
}

function playerMutationBody(value, allowedFields) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AdminTransportDiagnostic({ status: 422, code: "VALIDATION_FAILED" });
  }
  const body = {};
  allowedFields.forEach((field) => {
    if (Object.hasOwn(value, field) && value[field] !== undefined) {
      body[field] = value[field];
    }
  });
  if (Object.keys(body).length === 0) {
    throw new AdminTransportDiagnostic({ status: 422, code: "VALIDATION_FAILED" });
  }
  return body;
}

function validateStoreRead(payload, response) {
  const data = payload?.data;
  if (
    !data
    || typeof data !== "object"
    || Array.isArray(data)
    || (!Array.isArray(data.storeItems) && !Array.isArray(data.items))
  ) {
    throw invalidResponse(response);
  }
  return payload;
}

function validateStoreMutation(payload, response) {
  if (
    payload?.ok !== true
    || !payload.item
    || typeof payload.item !== "object"
    || Array.isArray(payload.item)
  ) {
    throw invalidResponse(response);
  }
  return payload;
}

function isRecord(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function validatePlayersRead(payload, response) {
  const data = payload?.data;
  if (!isRecord(data) || (!Array.isArray(data.players) && !Array.isArray(data.roster))) {
    throw invalidResponse(response);
  }
  return payload;
}

function isLinkedStoryChoice(record) {
  if (typeof record.storyContractRef !== "string" || record.storyContractRef.length !== 68
    || !/^scl_[0-9a-f]{64}$/u.test(record.storyContractRef) || typeof record.contractKey !== "string") return false;
  if (record.state === "pending") return record.choice === null;
  return record.state === "saved" && isRecord(record.choice) && record.choice.contractKey === record.contractKey;
}

function isStoryFxReceipt(record) {
  const { receiptId, authorizedAt, eligibleAt, currencyCodes, fixing } = record;
  if (typeof receiptId !== "string" || receiptId.length !== 36 || !/^fxs_[0-9a-f]{32}$/u.test(receiptId)
    || !isExactStoryTimestamp(authorizedAt) || !isExactStoryTimestamp(eligibleAt)
    || !Array.isArray(currencyCodes) || !currencyCodes.length || currencyCodes.length > 10
    || !currencyCodes.every((code, index) => typeof code === "string" && code.length === 3 && /^[A-Z]{3}$/u.test(code) && code !== "ECO"
      && (index === 0 || currencyCodes[index - 1] < code))) return false;
  return fixing === null || (isRecord(fixing)
    && typeof fixing.publicId === "string" && fixing.publicId.length === 36 && /^fxf_[0-9a-f]{32}$/u.test(fixing.publicId)
    && isExactStoryTimestamp(fixing.effectiveAt)
    && typeof fixing.localDate === "string" && fixing.localDate.length === 10 && /^\d{4}-\d{2}-\d{2}$/u.test(fixing.localDate)
    && typeof fixing.timeZone === "string" && fixing.timeZone === fixing.timeZone.trim()
    && /^[A-Za-z_][A-Za-z0-9_+/-]{0,63}$/u.test(fixing.timeZone));
}

function isStoryLocationReceipt({ receiptId, locationId, locationName, appliedAvailability, appliedAt, effectState }) {
  return typeof receiptId === "string" && receiptId.length === 36 && /^wlc_[0-9a-f]{32}$/u.test(receiptId)
    && typeof locationId === "string" && /^loc_[a-z0-9_]+$/u.test(locationId) && locationId === locationId.trim()
    && (locationName === null || typeof locationName === "string")
    && ["normal", "shortage", "conflict", "closed"].includes(appliedAvailability)
    && isExactStoryTimestamp(appliedAt)
    && ["current", "superseded", "unknown"].includes(effectState);
}

function isStoryMarketBulletin({ receiptId, headline, explanation, postedAt }) {
  return typeof receiptId === "string" && /^mnb_[0-9a-f]{64}$/u.test(receiptId)
    && isExactStoryTimestamp(postedAt)
    && [headline, explanation].every((text) => typeof text === "string" && text.trim()
      && !/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/iu.test(text));
}

function validatePlayerStoryChronicle(payload, response, section = "choices") {
  const data = payload?.data;
  const records = data?.[section];
  const bounded = section === "pending" || section === "linked";
  if (data?.ok !== true || !Array.isArray(records) || records.length > (bounded ? 2 : 12)
    || records.some((record) => !isRecord(record))
    || (section === "linked" && records.some((record) => !isLinkedStoryChoice(record)))
    || (section === "fx" && records.some((record) => !isStoryFxReceipt(record)))
    || (section === "locations" && records.some((record) => !isStoryLocationReceipt(record)))
    || (section === "bulletins" && records.some((record) => !isStoryMarketBulletin(record)))
    || (data.nextCursor !== null && (bounded || !isStoryHistoryCursor(data.nextCursor)))) {
    throw invalidResponse(response);
  }
  return data;
}

function validatePlayerCreate(payload, response) {
  if (payload?.ok !== true || !isRecord(payload.player) || !isRecord(payload.accessCode)) {
    throw invalidResponse(response);
  }
  return payload;
}

function validatePlayerSettings(payload, response) {
  if (!isRecord(payload?.data) || payload.data.saved !== true || !isRecord(payload.data.settings)) {
    throw invalidResponse(response);
  }
  return payload;
}

function validatePlayerCredentials(payload, response) {
  if (payload?.ok !== true || !isRecord(payload.player) || !isRecord(payload.accessCode)) {
    throw invalidResponse(response);
  }
  return payload;
}

function validateMarketArray(payload, response, keys) {
  const data = payload?.data;
  if (!isRecord(data) || !keys.some((key) => Array.isArray(data[key]))) {
    throw invalidResponse(response);
  }
  return payload;
}

function validateMarketObject(payload, response, keys) {
  const data = payload?.data;
  if (!isRecord(data) || !keys.some((key) => isRecord(data[key]))) {
    throw invalidResponse(response);
  }
  return payload;
}

const MARKET_PANEL_VALIDATORS = Object.freeze({
  assets: (payload, response) => validateMarketArray(
    payload,
    response,
    ["assets", "marketplaceSecurities"],
  ),
  events: (payload, response) => validateMarketArray(
    payload,
    response,
    ["events", "marketEvents", "news"],
  ),
  trades: (payload, response) => validateMarketArray(
    payload,
    response,
    ["trades", "marketplaceTrades"],
  ),
});

const MARKET_DETAIL_VALIDATORS = Object.freeze({
  profile: (payload, response) => validateMarketObject(payload, response, ["asset", "profile"]),
  chart: (payload, response) => validateMarketArray(payload, response, ["candles", "chart"]),
  financials: (payload, response) => validateMarketObject(
    payload,
    response,
    ["financials", "fundamentals"],
  ),
});

function asSafeRejection(error) {
  return Promise.reject(
    error && typeof error === "object" && "userMessage" in error
      ? error
      : normalizeAdminError(error, { fieldErrors: error?.fieldErrors }),
  );
}

async function settlePanel(fetchImpl, pathFactory, options) {
  try {
    const path = pathFactory();
    const read = (signal = options.signal) => requestAdminJson(fetchImpl, path, { ...options, signal });
    const value = options.readSnapshot
      ? await options.readSnapshot({ read, signal: options.signal })
      : await read();
    return Object.freeze({ status: "fulfilled", value });
  } catch (error) {
    const reason = isAdminErrorEnvelope(error) ? error : normalizeAdminError(error);
    return Object.freeze({ status: "rejected", reason });
  }
}

// Chart waits survive ticker changes and drawer closure within the same class.
function createMarketChartReader(fetchImpl, readSnapshot) {
  const waits = new Map();
  return async (gameId, pathFactory, options) => {
    const scope = String(gameId).trim();
    function remember(error) {
      const until = Date.now() + error.retryAfterSeconds * 1000;
      if (until > (waits.get(scope)?.until || 0)) waits.set(scope, { until, error });
    }

    function waiting() {
      const wait = waits.get(scope);
      if (!wait) return null;
      const remaining = Math.ceil((wait.until - Date.now()) / 1000);
      if (remaining > 0) return normalizeAdminError({ ...wait.error, retryAfterSeconds: remaining });
      waits.delete(scope);
      return null;
    }

    const blocked = waiting();
    let headerWait = false;
    const panel = await settlePanel(async (url, init) => {
      const response = await fetchImpl(url, init);
      // Closing the drawer can abort response.text() after the header arrived.
      if (!init.signal.aborted && [429, 503].includes(response.status)) {
        const { status, requestId, retryAfterSeconds } = bodyErrorDiagnostic(null, response);
        if (retryAfterSeconds) {
          headerWait = true;
          remember(normalizeAdminError({ status, requestId, retryAfterSeconds }));
        }
      }
      return response;
    }, () => {
      const path = pathFactory();
      if (options.signal.aborted) throw abortError();
      if (blocked) throw blocked;
      return path;
    }, { ...options, readSnapshot });

    const error = panel.reason;
    if (!error?.retryable || blocked || options.signal.aborted) return panel;
    // An opening or closing checkpoint can also ask the chart to wait.
    if (!headerWait && error.retryAfterSeconds && ["RATE_LIMITED", "SERVICE_UNAVAILABLE"].includes(error.code)) remember(error);
    if (!headerWait) return panel;
    const wait = waiting();
    const reason = normalizeAdminError({ ...error, code: wait?.code || error.code,
      requestId: error.requestId || wait?.requestId, retryAfterSeconds: wait?.retryAfterSeconds });
    return Object.freeze({ status: "rejected", reason });
  };
}

export {
  createMarketChartReader,
  isStoryDeliveryRef,
  readStoryHistoryRef,
  playerStoryChroniclePath,
  validatePlayerStoryChronicle,
  ADMIN_API_BASE_PATH,
  ADMIN_OVERVIEW_RESOURCE_KEYS,
  ADMIN_MARKET_RESOURCE_KEYS,
  ADMIN_MARKET_DETAIL_RESOURCE_KEYS,
  DEFAULT_TIMEOUT_MS,
  UUID_PATTERN,
  OPAQUE_GAME_PATTERN,
  IDEMPOTENCY_KEY_PATTERN,
  STORE_CREATE_FIELDS,
  STORE_UPDATE_FIELDS,
  PLAYER_CREATE_FIELDS,
  PLAYER_PROFILE_SETTING_FIELDS,
  PLAYER_CREDENTIAL_FIELDS,
  AdminTransportDiagnostic,
  normalizeTimeout,
  requireGameToken,
  requireItemToken,
  requirePlayerToken,
  requireIdempotencyKey,
  storeCollectionPath,
  storeItemPath,
  playersCollectionPath,
  playerPath,
  playerSettingsPath,
  playerCredentialPath,
  marketBasePath,
  marketResourceSpecs,
  marketDetailResourceSpecs,
  overviewResourceSpecs,
  canonicalResponseCode,
  bodyErrorDiagnostic,
  invalidResponse,
  parseJsonResponse,
  linkAbortSignal,
  abortError,
  serializeJsonBody,
  requestAdminJson,
  storeMutationBody,
  playerMutationBody,
  validateStoreRead,
  validateStoreMutation,
  isRecord,
  validatePlayersRead,
  validatePlayerCreate,
  validatePlayerSettings,
  validatePlayerCredentials,
  validateMarketArray,
  validateMarketObject,
  MARKET_PANEL_VALIDATORS,
  MARKET_DETAIL_VALIDATORS,
  asSafeRejection,
  settlePanel,
};
