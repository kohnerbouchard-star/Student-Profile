import { PlayerApi } from "../api/player-api.js";
import { resolveCapabilities } from "../api/capabilities.js";
import { resourceFreshnessMs, validInvalidationResources } from "../api/freshness.js";
import { isResourceInvalidated, markResourceInvalidations } from "../api/invalidation-registry.js";
import { dependentResourcesForRoute, SHELL_OPTIONAL_RESOURCES, SHELL_REQUIRED_RESOURCES, resourcesForRoute } from "../api/resource-plan.js";
import { updateStoreFromSnapshot } from "../core/store.js";
import { mergeBankingFxOverview } from "../features/banking/banking-read-helpers.js";

export const DEFAULT_PLAYER_INVALIDATION_EVENT = "econovaria:player-resources-invalidated";
const DEFAULT_CHECK_INTERVAL_MS = 1000;
const DEFAULT_OPTIONAL_MULTIPLIER = 3;
const DEFAULT_SHELL_MULTIPLIER = 2;
const MAX_BATCH = 8;
const MIN_RETRY_MS = 1500;
const SPECIALIZED_RUNTIME_RESOURCES = new Set(["storyDeliveries"]);

export function normalizePlayerInvalidationEvent(detail, currentGameSessionId = "") {
  const body = detail && typeof detail === "object" && !Array.isArray(detail) ? detail : {};
  const target = body.gameSessionId;
  // An omitted or empty target refreshes this session. An explicit target
  // requires a known class, even while the session is still loading.
  if (target !== undefined && target !== "") {
    if (typeof target !== "string" || !target.trim() || typeof currentGameSessionId !== "string"
      || target.trim() !== currentGameSessionId.trim()) return [];
  }
  const requested = Array.isArray(body.resources) ? body.resources : body.resource ? [body.resource] : [];
  return validInvalidationResources(requested).slice(0, 20);
}

export function resourcesVisibleOnRoute(route, data) {
  const plan = resourcesForRoute(route);
  const dependent = data === undefined
    ? (Array.isArray(plan.dependent) ? plan.dependent : [])
    : dependentResourcesForRoute(route, data);
  return new Set([...SHELL_REQUIRED_RESOURCES, ...SHELL_OPTIONAL_RESOURCES, ...plan.required, ...plan.optional, ...dependent]);
}

export function shouldRefreshCurrentRoute(route, resources, data) {
  const visible = resourcesVisibleOnRoute(route, data);
  return validInvalidationResources(resources).some((resource) => visible.has(resource));
}

function isUnavailableResource(state, resource) {
  const status = state?.data?.resourceStatus?.[resource];
  return status?.state === "unavailable" && status?.code === "CAPABILITY_UNAVAILABLE";
}

function refreshableResources(resources, mount, terminalState, documentRef) {
  if (terminalState?.modal || mount?.querySelector?.("[data-player-market-order-dialog], .player-terminal-fx-panel[aria-busy='true']")) return [];
  if (mount?.querySelector?.("[data-player-live-refresh-pause][open], [data-player-live-refresh-active][open]:not([data-player-workforce-disclosure])")) return [];
  const active = documentRef?.activeElement;
  if (active && mount?.contains?.(active) && (
    active.matches?.("input, textarea, select, [contenteditable='true'], [contenteditable='']")
    || active.closest?.("[data-player-banking-fx-form]")
  )) return [];

  const workforce = mount?.querySelector?.("[data-player-workforce-disclosure][open]");
  if (!workforce?.querySelector("form[data-player-form]")) return resources;
  // Leave an actively selected hire control in place. An open candidate list
  // can otherwise consume fresh candidates while unrelated refreshes wait.
  if (active && workforce.contains(active) && !active.matches("summary")) return [];
  return resources.filter((resource) => resource === "businessWorkforce");
}

function routeCadenceMs(route, resource, config = {}) {
  const base = resourceFreshnessMs(resource, config.resourceFreshnessMs);
  if (!(base > 0)) return Infinity;
  const plan = resourcesForRoute(route);
  if (plan.required.includes(resource)) return base;
  if (plan.optional.includes(resource)) return base * Math.max(1, Number(config.playerLiveOptionalMultiplier) || DEFAULT_OPTIONAL_MULTIPLIER);
  if ((plan.dependent || []).includes(resource)) return base * Math.max(1, Number(config.playerLiveOptionalMultiplier) || DEFAULT_OPTIONAL_MULTIPLIER);
  if (SHELL_REQUIRED_RESOURCES.includes(resource)) {
    if (resource === "dashboard" && route === "dashboard") return base;
    return base * Math.max(1, Number(config.playerLiveShellMultiplier) || DEFAULT_SHELL_MULTIPLIER);
  }
  if (SHELL_OPTIONAL_RESOURCES.includes(resource)) return base * Math.max(1, Number(config.playerLiveShellMultiplier) || DEFAULT_SHELL_MULTIPLIER);
  return Infinity;
}

function mergeResourceData(currentData, patch, config) {
  const data = { ...currentData, ...patch };
  if (patch?.bankingFx && currentData.bankingFx) {
    data.bankingFx = mergeBankingFxOverview(currentData.bankingFx, patch.bankingFx);
  }
  if (patch?.resourceStatus) data.resourceStatus = { ...(currentData?.resourceStatus || {}), ...patch.resourceStatus };
  if (patch?.session || patch?.dashboard) data.capabilities = resolveCapabilities({ config, session: data.session, dashboard: data.dashboard });
  return data;
}

export function installPlayerInvalidationController({ terminal, config, marketHistory, mount = globalThis.document?.getElementById?.("playerTerminal") || null, eventTarget = globalThis, documentRef = globalThis.document, debounceMs = 120, checkIntervalMs = DEFAULT_CHECK_INTERVAL_MS }) {
  if (!terminal || typeof terminal.getState !== "function" || typeof terminal.navigate !== "function") throw new TypeError("Realtime invalidation requires an active player terminal.");

  const freshness = terminal.freshness;
  const api = new PlayerApi(config, { freshness, deferFreshnessSettlement: true });
  const eventName = String(config?.resourceInvalidationEvent || DEFAULT_PLAYER_INVALIDATION_EVENT);
  const pending = new Set();
  const observedAt = new Map();
  const observedReference = new Map();
  const retryUntil = new Map();
  let observedMarketStatus;
  let timer = 0;
  let pollTimer = 0;
  let refreshInFlight = false;
  let destroyed = false;
  let lastRoute = "";
  let lifecycle = freshness?.capture();
  const current = (ticket) => !freshness || (!destroyed && freshness.isCurrent(ticket));
  function markPending(resources) {
    // Chronicle owns its route-entry, explicit refresh and continuation reads.
    // An ambient first-page refresh would discard the pages already opened.
    const targets = resources.filter((resource) => resource !== "storyChronicle");
    if (freshness) freshness.invalidate(targets);
    else targets.forEach((resource) => pending.add(resource));
  }

  function syncLifecycle() {
    if (!freshness || current(lifecycle)) return;
    lifecycle = freshness.capture();
    globalThis.clearTimeout(timer);
    timer = 0;
    refreshInFlight = false;
    pending.clear();
    retryUntil.clear();
    // Keep the last status identity so a previous class cannot restart its wait.
    observedAt.clear();
    observedReference.clear();
    lastRoute = "";
  }

  function setLiveState(patch) {
    if (freshness && destroyed) return false;
    const snapshot = terminal.getState();
    const current = snapshot?.live || {};
    const entries = Object.entries(patch || {});
    if (!entries.length || entries.every(([key, value]) => Object.is(current[key], value))) return false;
    return updateStoreFromSnapshot(snapshot, (state) => ({ ...state, live: { ...(state.live || {}), ...patch } }));
  }

  function canRefreshNow() {
    if (documentRef?.visibilityState === "hidden") return false;
    if (globalThis.navigator && globalThis.navigator.onLine === false) return false;
    return true;
  }

  function observeState(state = terminal.getState()) {
    syncLifecycle();
    if (state?.status !== "ready") return;
    const now = Date.now();
    // A failed explicit price read leaves its invalidation pending. Apply the same
    // backoff once per response so the next poll cannot race the retry control.
    const market = state.data?.resourceStatus?.market;
    if (market !== observedMarketStatus) {
      observedMarketStatus = market;
      if (market?.state === "unavailable" && freshness?.isPending("market")) {
        const wait = Math.max(MIN_RETRY_MS, Number(market.retryAfterMs) || 0);
        retryUntil.set("market", Math.max(retryUntil.get("market") || 0, now + wait));
      }
    }
    const visible = resourcesVisibleOnRoute(state.route, state.data);
    for (const resource of visible) {
      const reference = state.data?.[resource];
      if (reference !== undefined && observedReference.get(resource) !== reference) {
        // An independent route or post-write read can recover before the next poll.
        if (state.data.resourceStatus?.[resource]?.state === "ready") retryUntil.delete(resource);
        observedReference.set(resource, reference);
        observedAt.set(resource, now);
      }
    }
    if (state.route !== lastRoute) {
      lastRoute = state.route;
      const plan = resourcesForRoute(state.route);
      const dependent = dependentResourcesForRoute(state.route, state.data);
      for (const resource of [...plan.required, ...plan.optional, ...dependent]) if (!observedAt.has(resource)) observedAt.set(resource, now);
    }
  }

  function waitingForRetry(state) {
    if (!retryUntil.size) return false;
    const visible = resourcesVisibleOnRoute(state.route, state.data);
    return [...retryUntil.keys()].some((key) => visible.has(key) && !isUnavailableResource(state, key));
  }

  function dueResources(state, now = Date.now()) {
    const result = [];
    const routeReads = terminal.hasForcedRouteRead?.(state.route) ? resourcesForRoute(state.route).required : [];
    for (const resource of resourcesVisibleOnRoute(state.route, state.data)) {
      if (routeReads.includes(resource) || (resource === "market" && terminal.hasMarketRefresh?.())) continue;
      if (SPECIALIZED_RUNTIME_RESOURCES.has(resource) || resource === "storyChronicle") continue;
      if (!validInvalidationResources([resource]).length || isUnavailableResource(state, resource)) continue;
      if (retryUntil.has(resource)) {
        if (now >= retryUntil.get(resource)) result.push(resource);
        continue;
      }
      if (freshness ? freshness.isPending(resource) : pending.has(resource) || isResourceInvalidated(resource)) { result.push(resource); continue; }
      const cadence = routeCadenceMs(state.route, resource, config);
      if (!Number.isFinite(cadence)) continue;
      const last = Number(observedAt.get(resource) || 0);
      if (last > 0 && now - last >= cadence) result.push(resource);
    }
    return result.slice(0, MAX_BATCH);
  }

  function schedule(delay = debounceMs) {
    if (destroyed || timer) return;
    const ticket = freshness?.capture();
    timer = globalThis.setTimeout(() => {
      timer = 0;
      if (current(ticket)) flush();
    }, Math.max(0, Number(delay) || 0));
  }

  async function refreshResources(resources) {
    const targets = [...new Set(resources)].filter(Boolean);
    if (!targets.length) return;
    const operation = {};
    refreshInFlight = freshness ? operation : true;
    setLiveState({ status: "updating" });
    try {
      api.setSession(config);
      const reading = freshness ? api.loadResources(targets, { force: true }) : api.refreshResources(targets);
      operation.ticket = freshness?.capture(targets);
      operation.resourceTickets = new Map(targets.map((resource) => [resource, freshness?.capture([resource])]));
      const result = await reading;
      if (!current(operation.ticket) || (freshness && !current(freshness.ticketFor(result)))) return;
      const invalidSession = Object.values(result.errors || {}).find((error) => Number(error?.status) === 401);
      if (invalidSession) { await terminal.refresh?.(); return; }
      const snapshot = terminal.getState();
      if (snapshot?.status !== "ready") return;
      // A wait belongs to the failed read, even if another resource succeeded or
      // a review opened while this batch was in flight. Keep the shared poll free.
      const receivedData = Object.keys(result.data || {}).some((key) => key !== "resourceStatus");
      const now = Date.now();
      for (const [resource, error] of Object.entries(result.errors || {})) {
        const wait = Number(error.retryAfterMs);
        const delay = Number.isFinite(wait) && wait > 0 ? wait : 0;
        if (delay || Number(error.status) === 429 || Number(error.status) >= 500 || !receivedData) {
          retryUntil.set(resource, now + Math.max(MIN_RETRY_MS, delay));
        }
      }
      if (refreshableResources(targets, mount, snapshot, documentRef).length !== targets.length) {
        markPending(targets);
        schedule(900);
        return;
      }
      const data = mergeResourceData(snapshot.data, result.data || {}, config);
      const published = updateStoreFromSnapshot(snapshot, (state) => ({ ...state, data }));
      if (!current(operation.ticket) || (freshness && !published)) return;
      const firstError = Object.values(result.errors || {})[0];
      if (firstError && !receivedData) {
        setLiveState({ status: canRefreshNow() ? "reconnecting" : "offline", error: firstError.code || "refresh_failed" });
        return;
      }
      for (const resource of targets) {
        if (result.errors?.[resource]) continue;
        retryUntil.delete(resource);
        freshness?.settle(operation.resourceTickets.get(resource), resource);
        pending.delete(resource);
        observedAt.set(resource, now);
      }
      observeState();
      const partial = firstError || waitingForRetry(terminal.getState());
      setLiveState({ status: partial ? "reconnecting" : "connected", updatedAt: now, error: partial ? "partial_refresh" : "" });
    } catch (error) {
      if (!current(operation.ticket) || (freshness && ["REQUEST_ABORTED", "REQUEST_SUPERSEDED"].includes(error?.code))) return;
      const offline = globalThis.navigator && globalThis.navigator.onLine === false;
      setLiveState({ status: offline ? "offline" : "reconnecting", error: String(error?.code || error?.message || "refresh_failed") });
      if (!offline) schedule(Math.max(MIN_RETRY_MS, Number(error?.retryAfterMs) || 0));
    } finally {
      if (!freshness || refreshInFlight === operation) refreshInFlight = false;
    }
  }

  function flush() {
    timer = 0;
    if (destroyed || (refreshInFlight && (!freshness || current(refreshInFlight.ticket)))) return;
    const state = terminal.getState();
    observeState(state);
    if (state?.status !== "ready") return;
    if (!canRefreshNow()) { setLiveState({ status: "offline" }); return; }
    const resources = dueResources(state);
    if (!resources.length) { setLiveState({ status: waitingForRetry(state) ? "reconnecting" : "connected" }); return; }
    const targets = refreshableResources(resources, mount, state, documentRef);
    if (!targets.length) { schedule(900); return; }
    void refreshResources(targets);
  }

  function handleInvalidation(event) {
    const resources = normalizePlayerInvalidationEvent(event?.detail, config?.gameSessionId).filter((resource) => !SPECIALIZED_RUNTIME_RESOURCES.has(resource));
    if (!resources.length) return;
    if (!freshness) markResourceInvalidations(resources);
    markPending(resources);
    schedule();
  }

  function handleOnline() {
    setLiveState({ status: "reconnecting" });
    const state = terminal.getState();
    if (state?.status === "ready") {
      // A reconnect must not supersede a pending price retry. A real invalidation still can.
      const required = resourcesForRoute(state.route).required;
      markPending(required.filter(key => key !== "market" || !terminal.hasMarketRefresh?.()));
    }
    schedule(50);
  }
  function handleOffline() { setLiveState({ status: "offline" }); }
  function handleResume(event) {
    if (documentRef?.visibilityState !== "visible") return;
    const state = terminal.getState();
    // A forced navigation read starts during the same hash event and already owns freshness.
    if (event?.type === "hashchange" && terminal.hasForcedRouteRead?.(state?.route)) return;
    setLiveState({ status: "reconnecting" });
    if (state?.status === "ready") markPending(resourcesForRoute(state.route).required);
    schedule(50);
  }

  const MutationObserverCtor = globalThis.MutationObserver;
  const disclosureObserver = mount && typeof MutationObserverCtor === "function"
    ? new MutationObserverCtor((records) => {
      for (const record of records) {
        const details = record?.target;
        if (!details?.matches?.("details") || !details.querySelector?.("form[data-player-form]")) continue;
        details.toggleAttribute?.("data-player-live-refresh-active", details.open === true);
      }
    })
    : null;
  disclosureObserver?.observe?.(mount, { subtree: true, attributes: true, attributeFilter: ["open"] });

  const unsubscribe = terminal.subscribe?.((state) => { const previousRoute = lastRoute; observeState(state); if (state?.status === "ready" && previousRoute && state.route !== previousRoute) schedule(50); }) || (() => {});
  eventTarget.addEventListener(eventName, handleInvalidation);
  eventTarget.addEventListener("online", handleOnline);
  eventTarget.addEventListener("offline", handleOffline);
  eventTarget.addEventListener("hashchange", handleResume);
  documentRef?.addEventListener?.("visibilitychange", handleResume);
  pollTimer = globalThis.setInterval(() => {
    marketHistory?.refreshWhenDue();
    schedule(0);
  }, Math.max(500, Number(checkIntervalMs) || DEFAULT_CHECK_INTERVAL_MS));
  setLiveState({ status: canRefreshNow() ? "connected" : "offline", updatedAt: Date.now(), error: "" });

  return {
    eventName,
    refreshNow(resources = null) {
      const state = terminal.getState();
      if (destroyed || state?.status !== "ready") return;
      const targets = resources ? validInvalidationResources(resources) : [...resourcesForRoute(state.route).required];
      markPending(targets);
      schedule(0);
    },
    destroy() {
      destroyed = true;
      globalThis.clearTimeout(timer);
      globalThis.clearInterval(pollTimer);
      timer = 0;
      pollTimer = 0;
      disclosureObserver?.disconnect?.();
      eventTarget.removeEventListener(eventName, handleInvalidation);
      eventTarget.removeEventListener("online", handleOnline);
      eventTarget.removeEventListener("offline", handleOffline);
      eventTarget.removeEventListener("hashchange", handleResume);
      documentRef?.removeEventListener?.("visibilitychange", handleResume);
      unsubscribe();
      pending.clear();
      retryUntil.clear();
      observedMarketStatus = undefined;
      observedAt.clear();
      observedReference.clear();
    },
  };
}
