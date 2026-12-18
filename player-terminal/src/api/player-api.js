import { PLAYER_ENDPOINTS, resolveEndpoint } from "./endpoints.js";
import { PreviewTransport } from "./preview-transport.js";
import { HttpTransport } from "./http-transport.js";
import { AdapterTransport } from "./adapter-transport.js";
import { ApiRequestError, normalizeApiError } from "./errors.js";
import { resourceFreshnessMs } from "./freshness.js";
import {
  clearAllResourceInvalidations,
  clearResourceInvalidation,
  isResourceInvalidated
} from "./invalidation-registry.js";
import { createIdempotencyKey, createRequestId, stableOperationKey, stableRequestKey } from "./request-context.js";
import { normalizeApiResponse } from "./response-normalizer.js";
import { resolveCapabilities } from "./capabilities.js";
import { createResourceSupport, isResourceSupported } from "./resource-support.js";
import { unsupportedReadModel } from "./unsupported-read-models.js";
import {
  IDEMPOTENT_WRITE_ENDPOINTS,
  SHELL_OPTIONAL_RESOURCES,
  WRITE_INVALIDATIONS,
  deferredWriteInvalidations,
  dependentResourcesForRoute,
  resourcesForRoute
} from "./resource-plan.js";

const PLAYER_APIS_BY_CONFIG = new WeakMap();

function resolvedPath(endpointKey, params) {
  const endpoint = PLAYER_ENDPOINTS[endpointKey];
  if (!endpoint) throw new ApiRequestError("The requested player resource is not registered.", { code: "UNKNOWN_ENDPOINT", endpointKey });
  const path = resolveEndpoint(endpoint, params);
  if (/:[A-Za-z][A-Za-z0-9_]*/.test(path)) {
    throw new ApiRequestError("The request is missing a required resource identifier.", { code: "INVALID_REQUEST", endpointKey, path });
  }
  return { endpoint, path };
}

function actionPathParams(endpointKey, payload, params = {}) {
  const endpoint = PLAYER_ENDPOINTS[endpointKey];
  if (!endpoint || typeof endpoint.path !== "string") return { ...params };
  const resolved = { ...params };
  const source = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
  for (const match of endpoint.path.matchAll(/:([A-Za-z][A-Za-z0-9_]*)/g)) {
    const key = match[1];
    if (resolved[key] !== undefined && resolved[key] !== null && String(resolved[key]).trim()) continue;
    const value = source[key];
    if (value === undefined || value === null || !String(value).trim()) continue;
    resolved[key] = value;
  }
  return resolved;
}

function sessionFingerprint(config) {
  return [config.authenticated === true ? "authenticated" : "anonymous", config.csrfToken, config.gameSessionId, config.sessionExpiresAt]
    .map((value) => String(value || ""))
    .join("|");
}

function mergeAbortSignals(...signals) {
  const activeSignals = signals.filter((signal) => signal && typeof signal.addEventListener === "function");
  if (!activeSignals.length) return { signal: null, cleanup: () => {} };
  if (activeSignals.length === 1) return { signal: activeSignals[0], cleanup: () => {} };

  const controller = new AbortController();
  const abort = () => controller.abort();
  for (const signal of activeSignals) {
    if (signal.aborted) {
      controller.abort();
      break;
    }
    signal.addEventListener("abort", abort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => activeSignals.forEach((signal) => signal.removeEventListener("abort", abort))
  };
}

function shouldReuseIdempotencyKey(error) {
  const status = Number(error?.status || 0);
  return ["NETWORK_ERROR", "OFFLINE", "REQUEST_ABORTED", "REQUEST_TIMEOUT"].includes(error?.code) || status >= 500;
}

function readyResourceStatus() {
  return Object.freeze({ state: "ready", status: 200, code: "", retryAfterMs: 0 });
}

function unavailableResourceStatus(error) {
  const normalized = normalizeApiError(error);
  return Object.freeze({
    state: "unavailable",
    status: Number(normalized.status || 0),
    code: String(normalized.code || "REQUEST_FAILED"),
    retryAfterMs: Number(normalized.retryAfterMs || 0)
  });
}

function unsupportedResourceStatus() {
  return Object.freeze({
    state: "unavailable",
    status: 0,
    code: "CAPABILITY_UNAVAILABLE",
    retryAfterMs: 0
  });
}

function prerequisitePendingResourceStatus() {
  return Object.freeze({
    state: "empty",
    status: 0,
    code: "RESOURCE_PREREQUISITE_NOT_MET",
    retryAfterMs: 0
  });
}

function mergeResourceResults(primary, dependent) {
  const resourceStatus = Object.freeze({
    ...(primary.resourceStatus || {}),
    ...(dependent.resourceStatus || {})
  });
  return {
    data: { ...(primary.data || {}), ...(dependent.data || {}), resourceStatus },
    errors: { ...(primary.errors || {}), ...(dependent.errors || {}) },
    resourceStatus
  };
}

export function abortPlayerApiSessionRequests(config) {
  if (!config || typeof config !== "object") return false;
  const apis = PLAYER_APIS_BY_CONFIG.get(config);
  if (!apis?.size) return false;
  for (const api of apis) api.abortSessionRequests();
  return true;
}

export class PlayerApi {
  constructor(config, { freshness = null, deferFreshnessSettlement = false } = {}) {
    this.freshness = freshness;
    this.deferFreshnessSettlement = deferFreshnessSettlement;
    this.readCacheTickets = new Map();
    this.config = config;
    this.transport = config.usePreviewData
      ? new PreviewTransport({ simulateWrites: config.simulatePreviewWrites })
      : config.apiCall || config.adapter
        ? new AdapterTransport(config.apiCall || config.adapter, config)
        : new HttpTransport(config);
    this.readCache = new Map();
    this.readCacheUpdatedAt = new Map();
    this.readGenerations = new Map();
    this.inFlightReads = new Map();
    this.inFlightWrites = new Map();
    this.writeCompletedAt = new Map();
    this.retryIdempotencyKeys = new Map();
    this.sessionVersion = 0;
    this.sessionFingerprint = sessionFingerprint(config);
    this.freshness?.setSession(this.sessionFingerprint);
    this.sessionController = new AbortController();
    this.resourceSupport = createResourceSupport({ preview: config.usePreviewData === true });
    const apis = PLAYER_APIS_BY_CONFIG.get(config) || new Set();
    apis.add(this);
    PLAYER_APIS_BY_CONFIG.set(config, apis);
  }

  abortSessionRequests(resetFreshness = true) {
    if (resetFreshness) this.freshness?.reset();
    this.readCacheTickets.clear();
    this.sessionController.abort();
    this.sessionController = new AbortController();
    this.sessionVersion += 1;
    this.readCache.clear();
    this.readCacheUpdatedAt.clear();
    this.readGenerations.clear();
    this.inFlightReads.clear();
    this.inFlightWrites.clear();
    this.writeCompletedAt.clear();
    this.retryIdempotencyKeys.clear();
    this.resourceSupport = createResourceSupport({ preview: this.config.usePreviewData === true });
    if (!this.freshness) clearAllResourceInvalidations();
  }

  setSession(session) {
    if (!session || typeof session !== "object") return;
    if (session.authenticated === true) this.config.authenticated = true;
    if (session.csrfToken) this.config.csrfToken = session.csrfToken;
    if (session.expiresAt) this.config.sessionExpiresAt = session.expiresAt;
    if (session.gameSessionId) this.config.gameSessionId = session.gameSessionId;
    delete this.config.playerSessionToken;
    delete this.config.playerSessionId;
    delete this.config.accessToken;
    const nextFingerprint = sessionFingerprint(this.config);
    if (nextFingerprint !== this.sessionFingerprint) {
      this.abortSessionRequests(false);
      this.freshness?.setSession(nextFingerprint);
      this.sessionFingerprint = nextFingerprint;
    }
  }

  syncFreshnessSession() {
    if (!this.freshness) return;
    if (sessionFingerprint(this.config) !== this.sessionFingerprint) this.setSession(this.config);
    this.freshness.assertSession(this.sessionFingerprint);
  }

  currentReadGeneration(endpointKey) {
    return Number(this.readGenerations.get(endpointKey) || 0);
  }

  isCachedReadFresh(endpointKey, key, now = Date.now()) {
    if (this.freshness ? !this.freshness.isCurrent(this.readCacheTickets.get(key)) || this.freshness.isPending(endpointKey) : isResourceInvalidated(endpointKey)) return false;
    if (!this.readCache.has(key)) return false;
    const updatedAt = Number(this.readCacheUpdatedAt.get(key) || 0);
    const freshnessMs = resourceFreshnessMs(endpointKey, this.config.resourceFreshnessMs);
    return freshnessMs > 0 && updatedAt > 0 && now - updatedAt <= freshnessMs;
  }

  async request(endpointKey, { params = {}, payload, force = false, signal = null } = {}) {
    this.syncFreshnessSession();
    const resolvedParams = actionPathParams(endpointKey, payload, params);
    const { endpoint, path } = resolvedPath(endpointKey, resolvedParams);
    const requestId = createRequestId();
    const mergedSignal = mergeAbortSignals(signal, this.sessionController.signal);
    const context = { endpointKey, method: endpoint.method, path, payload, params: resolvedParams, requestId, signal: mergedSignal.signal };
    const key = stableRequestKey(context);
    const sessionVersion = this.sessionVersion;
    const ticket = this.freshness?.capture(endpoint.method === "GET" ? [endpointKey] : []);
    const readGeneration = endpoint.method === "GET" ? this.currentReadGeneration(endpointKey) : 0;

    if (endpoint.method === "GET" && !force && this.isCachedReadFresh(endpointKey, key)) {
      mergedSignal.cleanup();
      return this.readCache.get(key);
    }
    if (!this.freshness && endpoint.method === "GET" && this.inFlightReads.has(key)) {
      mergedSignal.cleanup();
      return this.inFlightReads.get(key);
    }

    // Config identity keeps adapters/credentials/normalization isolated; explicit
    // abort signals retain independent transport ownership instead of coalescing.
    const transportRead = this.freshness && endpoint.method === "GET" && !signal
      ? this.freshness.coalesce(this.config, key, ticket, () => this.transport.request(context))
      : this.transport.request(context);
    const operation = transportRead
      .then((raw) => normalizeApiResponse(endpointKey, raw, { config: this.config, path, requestId, intent: payload }))
      .then((value) => {
        this.freshness?.assertCurrent(ticket);
        if (sessionVersion !== this.sessionVersion) {
          throw new ApiRequestError("The request was cancelled.", { code: "REQUEST_ABORTED", endpointKey, path, requestId });
        }
        if (endpoint.method === "GET" && readGeneration !== this.currentReadGeneration(endpointKey)) {
          throw new ApiRequestError("The read was superseded by newer player state.", {
            code: "REQUEST_SUPERSEDED",
            endpointKey,
            path,
            requestId
          });
        }
        if (endpoint.method === "GET") {
          this.readCache.set(key, value);
          this.readCacheUpdatedAt.set(key, Date.now());
          this.readCacheTickets.set(key, ticket);
          if (this.freshness && !this.deferFreshnessSettlement) this.freshness.settle(ticket, endpointKey);
          else if (!this.freshness) clearResourceInvalidation(endpointKey);
        }
        return value;
      })
      .catch((error) => { this.freshness?.assertCurrent(ticket); throw normalizeApiError(error, context); })
      .finally(() => {
        mergedSignal.cleanup();
        if (endpoint.method === "GET" && this.inFlightReads.get(key) === operation) this.inFlightReads.delete(key);
      });

    if (endpoint.method === "GET") this.inFlightReads.set(key, operation);
    return operation;
  }

  async bootstrap({ force = false } = {}) {
    const ticket = this.freshness?.capture(["session", "dashboard", ...SHELL_OPTIONAL_RESOURCES]);
    try {
      const session = await this.request("session", { force });
      this.freshness?.assertCurrent(ticket);
      const resourceSupport = createResourceSupport({
        preview: this.config.usePreviewData === true,
        session
      });

      if (!this.freshness) this.resourceSupport = resourceSupport;
      const data = { session };
      const resourceStatus = { session: readyResourceStatus() };

      if (isResourceSupported(resourceSupport, "dashboard")) {
        data.dashboard = await this.request("dashboard", { force });
        resourceStatus.dashboard = readyResourceStatus();
      } else {
        data.dashboard = unsupportedReadModel("dashboard");
        resourceStatus.dashboard = unsupportedResourceStatus();
      }

      const optional = SHELL_OPTIONAL_RESOURCES.map(async (key) => {
        if (!isResourceSupported(resourceSupport, key)) {
          return { key, supported: false, value: unsupportedReadModel(key) };
        }
        try {
          return { key, supported: true, value: await this.request(key, { force }) };
        } catch (error) {
          return { key, supported: true, error };
        }
      });

      for (const result of await Promise.all(optional)) {
        if (!result.supported) {
          data[result.key] = result.value;
          resourceStatus[result.key] = unsupportedResourceStatus();
        } else if (result.error) {
          data[result.key] = unsupportedReadModel(result.key);
          resourceStatus[result.key] = unavailableResourceStatus(result.error);
        } else {
          data[result.key] = result.value;
          resourceStatus[result.key] = readyResourceStatus();
        }
      }

      this.freshness?.assertCurrent(ticket);
      if (this.freshness) this.resourceSupport = resourceSupport;
      data.capabilities = resolveCapabilities({ config: this.config, session, dashboard: data.dashboard });
      data.resourceStatus = Object.freeze(resourceStatus);
      return this.freshness ? this.freshness.track(data, ticket) : data;
    } catch (error) { this.freshness?.assertCurrent(ticket); throw error; }
  }

  async loadResources(keys, { force = false, session } = {}) {
    this.syncFreshnessSession();
    const resourceSupport = session
      ? createResourceSupport({ preview: this.config.usePreviewData === true, session })
      : this.resourceSupport;
    const uniqueKeys = [...new Set(keys)];
    const ticket = this.freshness?.capture(uniqueKeys);
    const supportedKeys = uniqueKeys.filter((key) => isResourceSupported(resourceSupport, key));
    const settled = await Promise.allSettled(supportedKeys.map((key) => this.request(key, { force })));
    this.freshness?.assertCurrent(ticket);
    const data = {};
    const errors = {};
    const resourceStatus = {};

    uniqueKeys.forEach((key) => {
      if (isResourceSupported(resourceSupport, key)) return;
      data[key] = unsupportedReadModel(key);
      resourceStatus[key] = unsupportedResourceStatus();
    });

    settled.forEach((result, index) => {
      const key = supportedKeys[index];
      if (result.status === "fulfilled") {
        data[key] = result.value;
        resourceStatus[key] = readyResourceStatus();
      } else {
        const error = normalizeApiError(result.reason, { endpointKey: key });
        errors[key] = error;
        resourceStatus[key] = unavailableResourceStatus(error);
      }
    });
    data.resourceStatus = Object.freeze(resourceStatus);
    const result = { data, errors, resourceStatus: data.resourceStatus };
    return this.freshness ? this.freshness.track(result, ticket) : result;
  }

  async loadRoute(route, { force = false } = {}) {
    const plan = resourcesForRoute(route);
    const keys = [...plan.required, ...plan.optional];
    const ticket = this.freshness?.capture([...keys, ...(plan.dependent || [])]);
    try {
      let result = await this.loadResources(keys, { force });
      this.freshness?.assertCurrent(ticket);
      const sessionError = Object.values(result.errors).find((error) => Number(error?.status) === 401);
      if (sessionError) throw sessionError;
      const missingRequired = plan.required.find((key) => result.errors[key]);
      if (missingRequired) {
        throw new ApiRequestError("This section could not be loaded. Other terminal sections remain available.", {
          code: "ROUTE_DATA_UNAVAILABLE",
          endpointKey: missingRequired,
          cause: result.errors[missingRequired]
        });
      }

      const plannedDependent = Array.isArray(plan.dependent) ? plan.dependent : [];
      const dependentKeys = dependentResourcesForRoute(route, result.data);
      if (dependentKeys.length) {
        result = mergeResourceResults(
          result,
          await this.loadResources(dependentKeys, { force })
        );
        const dependentSessionError = Object.values(result.errors)
          .find((error) => Number(error?.status) === 401);
        if (dependentSessionError) throw dependentSessionError;
      } else if (plannedDependent.length) {
        const skipped = Object.fromEntries(plannedDependent.map((key) => [key, null]));
        const resourceStatus = Object.fromEntries(
          plannedDependent.map((key) => [key, prerequisitePendingResourceStatus()])
        );
        result = mergeResourceResults(result, {
          data: { ...skipped, resourceStatus },
          errors: {},
          resourceStatus
        });
      }
      return this.freshness ? this.freshness.track(result, ticket) : result;
    } catch (error) { this.freshness?.assertCurrent(ticket); throw error; }
  }

  invalidateResources(keys) {
    const targets = new Set(keys);
    this.freshness?.invalidate(targets);
    for (const endpointKey of targets) {
      this.readGenerations.set(endpointKey, this.currentReadGeneration(endpointKey) + 1);
    }
    for (const key of this.inFlightReads.keys()) {
      const endpointKey = key.split(":")[1];
      if (targets.has(endpointKey)) this.inFlightReads.delete(key);
    }
    for (const key of this.readCache.keys()) {
      const endpointKey = key.split(":")[1];
      if (!targets.has(endpointKey)) continue;
      this.readCache.delete(key);
      this.readCacheUpdatedAt.delete(key);
      this.readCacheTickets.delete(key);
    }
  }

  refreshResources(keys, { session } = {}) {
    this.invalidateResources(keys);
    return this.loadResources(keys, { force: true, session });
  }

  // Read-only introspection: callers may recover an existing intent, never choose its key.
  retainedWriteState(endpointKey, payload, params = {}) {
    const resolvedParams = actionPathParams(endpointKey, payload, params);
    const { endpoint, path } = resolvedPath(endpointKey, resolvedParams);
    const key = stableOperationKey({ endpointKey, method: endpoint.method, path, payload });
    return this.inFlightWrites.has(key) ? "pending" : this.retryIdempotencyKeys.has(key) ? "retryable" : "none";
  }

  execute(endpointKey, payload, params = {}, { signal = null } = {}) {
    this.syncFreshnessSession();
    const resolvedParams = actionPathParams(endpointKey, payload, params);
    const { endpoint, path } = resolvedPath(endpointKey, resolvedParams);
    if (endpoint.method === "GET") {
      throw new ApiRequestError("A read endpoint cannot be submitted as an action.", { code: "INVALID_REQUEST", endpointKey, path });
    }

    const writeKey = stableOperationKey({ endpointKey, method: endpoint.method, path, payload });
    if (this.inFlightWrites.has(writeKey)) return this.inFlightWrites.get(writeKey);
    const completedAt = this.writeCompletedAt.get(writeKey) || 0;
    if (Date.now() - completedAt < this.config.writeCooldownMs) {
      return Promise.reject(new ApiRequestError("That action was just submitted. Wait a moment before trying again.", {
        code: "ACTION_COOLDOWN",
        endpointKey,
        path
      }));
    }

    const requestId = createRequestId();
    const idempotencyKey = IDEMPOTENT_WRITE_ENDPOINTS.has(endpointKey)
      ? this.retryIdempotencyKeys.get(writeKey) || createIdempotencyKey(endpointKey)
      : "";
    const mergedSignal = mergeAbortSignals(signal, this.sessionController.signal);
    const context = { endpointKey, method: endpoint.method, path, payload, params: resolvedParams, requestId, idempotencyKey, signal: mergedSignal.signal };
    const invalidatedResources = WRITE_INVALIDATIONS[endpointKey] || [];
    const sessionVersion = this.sessionVersion;
    const ticket = this.freshness?.capture();

    const operation = this.transport.request(context)
      .then((raw) => normalizeApiResponse(endpointKey, raw, { config: this.config, path, requestId, intent: payload }))
      .then((result) => {
        this.freshness?.assertCurrent(ticket);
        if (sessionVersion !== this.sessionVersion) {
          throw new ApiRequestError("The request was cancelled.", { code: "REQUEST_ABORTED", endpointKey, path, requestId });
        }
        this.retryIdempotencyKeys.delete(writeKey);
        this.writeCompletedAt.set(writeKey, Date.now());
        this.invalidateResources([...invalidatedResources, ...deferredWriteInvalidations(endpointKey)]);
        return { result, invalidatedResources: [...invalidatedResources], requestId, idempotencyKey };
      })
      .catch((error) => {
        this.freshness?.assertCurrent(ticket);
        const normalized = normalizeApiError(error, context);
        if (sessionVersion === this.sessionVersion && idempotencyKey) {
          if (shouldReuseIdempotencyKey(normalized) || (endpointKey === "arrivalClass" && normalized.code === "INVALID_RESPONSE")) {
            this.retryIdempotencyKeys.set(writeKey, idempotencyKey);
          }
          else this.retryIdempotencyKeys.delete(writeKey);
        }
        throw normalized;
      })
      .finally(() => {
        mergedSignal.cleanup();
        if (this.inFlightWrites.get(writeKey) === operation) this.inFlightWrites.delete(writeKey);
      });

    this.inFlightWrites.set(writeKey, operation);
    return operation;
  }
}
