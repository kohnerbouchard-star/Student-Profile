import {
  ADMIN_DATA_STATES,
  beginAdminDataLoad,
  createAdminDataState,
  markAdminDataStale,
  rejectAdminDataLoad,
  resolveAdminDataLoad,
} from "../../core/data-state.js";
import {
  createAdminErrorEnvelope,
  isAdminErrorEnvelope,
  normalizeAdminError,
} from "../../core/error-envelope.js";
import { openDetail } from "./NewsEventsDetail.js";
import { createNewsEventsRecovery } from "./NewsEventsRecovery.js";
import { NewsEventsRoute } from "./NewsEventsRoute.js";

const UUID_IN_TEXT_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const EFFECT_ID_PATTERN = /^cec_[0-9a-f]{32}$/i;
const PUBLIC_TOKEN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/;
const PUBLIC_PHASES = new Set([
  "arrival",
  "opportunity",
  "rivalry",
  "shortage",
  "meridian_disruption",
  "open_conflict",
  "adaptation",
  "reconstruction",
  "continued_conflict",
]);
const EFFECT_STATUSES = new Set(["pending", "processing", "completed", "failed"]);
const CAMPAIGN_STATUSES = new Set(["active", "paused", "emergency_disabled", "completed"]);

function isRecord(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
}

function safeText(value, maximum = 1_000) {
  if (!["string", "number", "boolean"].includes(typeof value)) return "";
  const result = String(value ?? "").trim();
  if (!result || UUID_IN_TEXT_PATTERN.test(result)) return "";
  return result.slice(0, maximum);
}

function safeToken(value, maximum = 160) {
  const result = safeText(value, maximum);
  return PUBLIC_TOKEN_PATTERN.test(result) ? result : "";
}

function safeTimestamp(value) {
  const result = safeText(value, 100);
  return result && Number.isFinite(Date.parse(result)) ? result : "";
}

function safeInteger(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function panel(result, key) {
  const value = result?.panels?.[key];
  return isRecord(value) ? value : null;
}

function panelData(result, key) {
  const value = panel(result, key);
  return value?.status === "fulfilled" && isRecord(value.value?.data) ? value.value.data : null;
}

function safeError(error) {
  return isAdminErrorEnvelope(error) ? error : normalizeAdminError(error);
}

function panelStatus(result, key, hasRows) {
  const value = panel(result, key);
  if (hasRows) return Object.freeze({ status: "ready", error: null });
  return Object.freeze({
    status: "failed",
    error: safeError(value?.reason || createAdminErrorEnvelope({ code: "INVALID_RESPONSE", retryable: true })),
  });
}

function enumValue(value, allowed, fallback = "unknown") {
  const result = safeText(value, 80).toLowerCase();
  return allowed.has(result) ? result : fallback;
}

function normalizeCampaign(row, index) {
  if (!isRecord(row)) return null;
  const status = enumValue(row.status, CAMPAIGN_STATUSES);
  const phase = enumValue(row.current_phase ?? row.currentPhase, PUBLIC_PHASES);
  const rawCheckpoint = Object.hasOwn(row, "scheduled_at") ? row.scheduled_at : row.scheduledAt;
  return Object.freeze({
    rowKey: `campaign-${index + 1}`,
    status,
    phase,
    eventSequence: safeInteger(row.event_sequence ?? row.eventSequence),
    scheduledAt: safeTimestamp(rawCheckpoint),
    checkpointMissing: rawCheckpoint === null,
    updatedAt: safeTimestamp(row.updated_at ?? row.updatedAt),
  });
}

function normalizeHistoryEvent(row, index) {
  if (!isRecord(row)) return null;
  const eventKey = safeToken(row.event_key ?? row.eventKey, 128);
  if (!eventKey) return null;
  const fromPhase = enumValue(row.from_phase ?? row.fromPhase, PUBLIC_PHASES);
  const toPhase = enumValue(row.to_phase ?? row.toPhase, PUBLIC_PHASES);
  return Object.freeze({
    rowKey: `world-event-${index + 1}`,
    kind: "event",
    eventKey,
    triggerKey: safeToken(row.trigger_key ?? row.triggerKey, 160),
    fromPhase,
    toPhase,
    sequence: safeInteger(row.sequence),
    actorType: safeText(row.actor_type ?? row.actorType, 80).toLowerCase() || "system",
    reason: safeText(row.reason, 1_000),
    occurredAt: safeTimestamp(row.occurred_at ?? row.occurredAt),
    createdAt: safeTimestamp(row.created_at ?? row.createdAt),
    lifecycle: "past",
  });
}

function publicationLifecycle(status) {
  if (status === "pending") return "upcoming";
  if (status === "processing") return "active";
  if (status === "completed") return "past";
  if (status === "failed") return "failed";
  return "unknown";
}

function normalizeNewsEffect(row, index) {
  if (!isRecord(row)) return null;
  if (safeText(row.effect_kind ?? row.effectKind, 80).toLowerCase() !== "publish_news") return null;
  const payload = isRecord(row.payload) ? row.payload : {};
  const newsDefinitionId = safeToken(payload.newsDefinitionId ?? payload.news_definition_id, 160);
  if (!newsDefinitionId) return null;
  const status = enumValue(row.status, EFFECT_STATUSES);
  const audience = safeText(payload.audience, 80).toLowerCase();
  const attemptCount = row.attempt_count ?? row.attemptCount;
  const recoveryAvailable = row.recovery_available ?? row.recoveryAvailable;
  return Object.freeze({
    rowKey: `news-publication-${index + 1}`,
    kind: "news",
    newsDefinitionId,
    audience: ["all_players", "affected_locations", "affected_players"].includes(audience)
      ? audience
      : "unknown",
    status,
    lifecycle: publicationLifecycle(status),
    attemptCount: Number.isSafeInteger(attemptCount) && attemptCount >= 0 ? attemptCount : null,
    recoveryAvailable: typeof recoveryAvailable === "boolean" ? recoveryAvailable : null,
    lastErrorCode: safeToken(row.last_error_code ?? row.lastErrorCode, 160),
    claimedAt: safeTimestamp(row.claimed_at ?? row.claimedAt),
    completedAt: safeTimestamp(row.completed_at ?? row.completedAt),
    createdAt: safeTimestamp(row.created_at ?? row.createdAt),
    updatedAt: safeTimestamp(row.updated_at ?? row.updatedAt),
  });
}

function effectResourceId(row) {
  const value = String(row?.public_id ?? row?.publicId ?? "").trim().toLowerCase();
  return EFFECT_ID_PATTERN.test(value) ? value : null;
}

function firstPanelFailure(result) {
  return ["history", "effects", "campaign"]
    .map((key) => panel(result, key)?.reason)
    .find(Boolean);
}

export function normalizeNewsEventsReadModel(result) {
  const campaignData = panelData(result, "campaign");
  const campaignRows = campaignData?.campaigns;
  const historyRows = panelData(result, "history")?.history;
  const effectRows = panelData(result, "effects")?.effects;
  const campaignAvailable = Array.isArray(campaignRows);
  const historyAvailable = Array.isArray(historyRows);
  const effectsAvailable = Array.isArray(effectRows);
  if (!campaignAvailable && !historyAvailable && !effectsAvailable) {
    throw safeError(firstPanelFailure(result) || createAdminErrorEnvelope({
      code: "INVALID_RESPONSE",
      retryable: true,
    }));
  }

  const campaigns = (campaignAvailable ? campaignRows : []).slice(0, 20)
    .map(normalizeCampaign).filter(Boolean);
  const events = (historyAvailable ? historyRows : []).slice(0, 250)
    .map(normalizeHistoryEvent).filter(Boolean);
  const resourceIds = new Map();
  const news = (effectsAvailable ? effectRows : []).slice(0, 250).map((row, index) => {
    const normalized = normalizeNewsEffect(row, index);
    const resourceId = effectResourceId(row);
    if (normalized && resourceId) resourceIds.set(normalized.rowKey, resourceId);
    return normalized;
  }).filter(Boolean);

  const categories = [...new Set(events.map((item) => item.toPhase).filter((value) => value !== "unknown"))]
    .sort((left, right) => left.localeCompare(right));
  const audiences = [...new Set(news.map((item) => item.audience).filter((value) => value !== "unknown"))]
    .sort((left, right) => left.localeCompare(right));
  const checkpoints = campaigns.filter((item) => item.status !== "unknown"
    && (item.scheduledAt || item.status === "active" || item.status === "paused"));
  // The endpoint counts only the returned campaigns using the server's read time.
  // Validate the count without using this browser's clock to assign it to rows.
  const reportedDue = campaignData?.scheduler?.due;
  const activeCheckpointCount = checkpoints.filter((item) => item.status === "active" && item.scheduledAt).length;
  const dueCount = campaignAvailable && Number.isSafeInteger(reportedDue) &&
      reportedDue >= 0 && reportedDue <= activeCheckpointCount
    ? reportedDue
    : null;
  const scheduleKnown = campaigns.length === campaignRows?.length && campaigns.every(({ status, scheduledAt, checkpointMissing }) =>
    status !== "unknown" && (status !== "active" || scheduledAt || checkpointMissing));
  const futureCount = dueCount != null && scheduleKnown ? activeCheckpointCount - dueCount : null;

  const model = deepFreeze({
    campaigns,
    checkpoints,
    dueCount,
    futureCount,
    events,
    news,
    categories,
    audiences,
    summary: {
      eventCount: historyAvailable ? events.length : null,
      newsPublicationCount: effectsAvailable ? news.length : null,
      activeCount: effectsAvailable ? news.filter((item) => item.lifecycle === "active").length : null,
      queuedPublicationCount: effectsAvailable ? news.filter((item) => item.status === "pending").length : null,
      failedCount: effectsAvailable ? news.filter((item) => item.lifecycle === "failed").length : null,
    },
    panels: {
      campaign: panelStatus(result, "campaign", campaignAvailable),
      history: panelStatus(result, "history", historyAvailable),
      effects: panelStatus(result, "effects", effectsAvailable),
    },
    isEmpty: campaignAvailable && historyAvailable && effectsAvailable &&
      events.length === 0 && news.length === 0 && checkpoints.length === 0,
  });
  return Object.freeze({ model, resourceIds });
}

export function createNewsEventsController({
  api,
  selectedGameId,
  recoveryJournal,
  hasPermission = () => false,
  onChange = () => {},
  notify = () => {},
} = {}) {
  for (const method of ["readNewsEvents", "readNewsPublication", "recoverNewsPublication"]) {
    if (typeof api?.[method] !== "function") throw new TypeError(`News & Events API ${method} is unavailable.`);
  }

  let state = createAdminDataState();
  let requestVersion = 0;
  let resourceIds = new Map();
  let filters = Object.freeze({ query: "", type: "all", status: "all", scope: "all" });
  let openDrawer = null;
  let drawerGeneration = 0;
  let destroyed = false;
  let active = true;
  let activation = 0;
  const recovery = createNewsEventsRecovery({
    canOperate: () => active && !destroyed && hasPermission("world.manage"),
    effectFor,
    refresh: refreshEffect,
    send: (terms) => api.recoverNewsPublication({ gameId: selectedGameId, ...terms }),
    readReceipt: recoveryJournal ? (terms) => api.readNewsRecoveryReceipt({ gameId: selectedGameId, ...terms }) : null,
    journal: recoveryJournal,
    notify,
    onSavedRequestsChange: publish,
  });

  function publish() {
    if (!destroyed) onChange(state);
  }

  async function load() {
    if (destroyed || !hasPermission("world.manage")) return state;
    api.cancelNewsEventsRequest?.();
    requestVersion += 1;
    const version = requestVersion;
    state = beginAdminDataLoad(state, { requestVersion: version });
    publish();
    try {
      const [settled] = await Promise.allSettled([api.readNewsEvents({ gameId: selectedGameId }), recovery.restore()]);
      if (settled.status === "rejected") throw settled.reason;
      const result = settled.value;
      if (destroyed || version !== requestVersion || result?.current === false) return state;
      const normalized = normalizeNewsEventsReadModel(result);
      resourceIds = normalized.resourceIds;
      state = resolveAdminDataLoad(state, normalized.model, {
        empty: normalized.model.isEmpty,
        requestVersion: version,
      });
    } catch (error) {
      if (destroyed || version !== requestVersion) return state;
      state = rejectAdminDataLoad(state, safeError(error), { requestVersion: version });
    }
    publish();
    return state;
  }

  function effectsAreCurrent() {
    return [ADMIN_DATA_STATES.READY, ADMIN_DATA_STATES.EMPTY].includes(state.status) && state.data?.panels?.effects?.status === "ready";
  }

  function effectFor(target) {
    if (!target || !effectsAreCurrent()) return null;
    return state.data.news.find((item) => resourceIds.get(item.rowKey) === target);
  }

  async function refreshEffect(target) {
    const version = requestVersion + 1;
    await load();
    if (!active || destroyed || requestVersion !== version || !effectsAreCurrent()) return null;
    return effectFor(target)?.status ?? "absent";
  }

  function recover(rowKey, reason, options) {
    const origin = activation;
    return recovery.submit(resourceIds.get(rowKey), reason, { ...options, originIsCurrent: () => activation === origin });
  }

  function savedRecoveries() {
    const loadedTargets = new Set(resourceIds.values());
    return recovery.targets().filter((target) => recovery.isUnconfirmed(target) || !loadedTargets.has(target));
  }

  function showDetail(row, trigger, reviewedResourceIds, savedTarget) {
    if (destroyed || !hasPermission("world.manage")) return;
    openDrawer?.close("news-scope-retired");
    const generation = ++drawerGeneration;
    const originIsCurrent = () => drawerGeneration === generation;
    const target = savedTarget || reviewedResourceIds.get(row.rowKey);
    const receiptController = new AbortController();
    const readPublication = row?.type === "news" && row.publicationStatus === "completed" && target
      ? (signal) => {
        if (!hasPermission("world.manage")) throw createAdminErrorEnvelope({ code: "PERMISSION_DENIED" });
        return api.readNewsPublication({ gameId: selectedGameId, effectId: target, signal });
      }
      : null;
    const canStartRecovery = row?.publicationStatus === "failed" && Number.isSafeInteger(row.attemptCount) && row.recoveryAvailable !== false;
    const recoveryActions = target && (!row || (row.type === "news" && (canStartRecovery || recovery.has(target)))) ? {
      state: () => recovery.state(target),
      subscribe: (listener) => recovery.subscribe(target, listener),
      submit: (reason) => recovery.submit(target, reason, { originIsCurrent }),
      resend: (reason) => recovery.submit(target, reason, { resend: true, originIsCurrent }),
      check: () => recovery.check(target, { signal: receiptController.signal, originIsCurrent }),
    } : null;
    openDrawer = openDetail(row || { rowKey: "saved-recovery" }, trigger, {
      readPublication,
      recovery: recoveryActions,
      recoveryOnly: !row,
      onClose(reason) {
        receiptController.abort();
        drawerGeneration += 1;
        openDrawer = null;
        if ((!readPublication && !recoveryActions) || reason === "news-scope-retired" || trigger.isConnected) return;
        const scope = trigger.ownerDocument.querySelector(".admin-news-events");
        const current = state.data?.news?.find((item) => resourceIds.get(item.rowKey) === target);
        const opener = current && scope?.querySelector(`[data-news-events-detail-opener="${current.rowKey}"]`);
        const savedIndex = savedRecoveries().indexOf(target);
        const savedOpener = savedIndex >= 0 && scope?.querySelector(`[data-news-recovery-opener="${savedIndex}"]`);
        (opener || savedOpener || scope?.querySelector('[name="news-events-search"]') || scope?.closest("main"))?.focus();
      },
    });
  }

  function setFilters(next = {}) {
    filters = Object.freeze({
      query: safeText(next.query, 160),
      type: ["all", "event", "news"].includes(next.type) ? next.type : "all",
      status: ["all", "active", "upcoming", "past", "failed"].includes(next.status) ? next.status : "all",
      scope: safeText(next.scope, 80).toLowerCase() || "all",
    });
    return filters;
  }

  return Object.freeze({
    load,
    recover,
    setFilters,
    getState: () => state,
    getFilters: () => filters,
    render() {
      active = true;
      // A drawer can outlast a refreshed timeline. Its row key belongs to this render.
      const reviewedResourceIds = resourceIds;
      return NewsEventsRoute({
        state,
        filters,
        savedRecoveries: savedRecoveries().map((target) => (trigger) => showDetail(null, trigger, reviewedResourceIds, target)),
        onFiltersChange: setFilters,
        onRefresh: load,
        onOpenDetail: (row, trigger) => showDetail(row, trigger, reviewedResourceIds),
      });
    },
    deactivate() {
      active = false;
      activation += 1;
      requestVersion += 1;
      api.cancelNewsEventsRequest?.();
      openDrawer?.close("news-scope-retired");
      if (state.status === ADMIN_DATA_STATES.INITIAL_LOADING) {
        // Re-arm the shell's first-load gate without reusing a request generation.
        state = createAdminDataState();
      } else if (state.status === ADMIN_DATA_STATES.REFRESHING) {
        state = markAdminDataStale(state, { requestVersion });
      }
    },
    destroy() {
      destroyed = true;
      api.cancelNewsEventsRequest?.();
      openDrawer?.close("news-scope-retired");
      resourceIds.clear();
    },
  });
}
