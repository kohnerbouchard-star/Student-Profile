import { PlayerApi } from "../../api/player-api.js";
import { isEndpointEnabled } from "../../api/capabilities.js";
import { resourceFreshnessMs } from "../../api/freshness.js";
import { DEFAULT_PLAYER_INVALIDATION_EVENT, normalizePlayerInvalidationEvent } from "../../realtime/player-invalidation-controller.js";

const DELIVERY_ID = /^ndl_[0-9a-f]{32}$/;
const NOTIFICATION_ID = /^ntf_[0-9a-f]{32}$/;
const ASSET_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/;
const DISPLAY_MODES = new Set(["modal_immediate", "modal_on_next_login"]);
const PRIORITIES = new Set(["critical", "major", "normal", "low"]);
const ACTIONS = new Set(["seen", "dismissed", "acknowledged"]);
const BLOCKING_DIALOG = '.player-terminal-modal[aria-modal="true"]:not(.player-story-cutscene-modal)';
const STORY_DECISION_FORM = '.player-terminal-story-decision[data-endpoint="contractSubmit"]';
const DELIVERY_LIMIT = 10;

function text(value, limit) {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function requiredIso(value) {
  const normalized = text(value, 80);
  return normalized && Number.isFinite(Date.parse(normalized)) ? normalized : "";
}

function optionalIso(value) {
  if (value === null || value === undefined || value === "") return "";
  return requiredIso(value);
}

function normalizeItem(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const deliveryId = text(item.deliveryId, 64).toLowerCase();
  const notificationId = text(item.notificationId, 64).toLowerCase();
  const content = item.content && typeof item.content === "object" && !Array.isArray(item.content) ? item.content : {};
  const videoAssetKey = text(content.videoAssetKey, 160).toLowerCase();
  const posterAssetKey = text(content.posterAssetKey, 160).toLowerCase();
  const displayMode = text(item.displayMode, 40).toLowerCase();
  const publishedAt = requiredIso(item.publishedAt);
  const deliveredAt = requiredIso(item.deliveredAt);
  if (
    !DELIVERY_ID.test(deliveryId) || !NOTIFICATION_ID.test(notificationId) ||
    !ASSET_KEY.test(videoAssetKey) || (posterAssetKey && !ASSET_KEY.test(posterAssetKey)) ||
    !DISPLAY_MODES.has(displayMode) || !publishedAt || !deliveredAt
  ) return null;
  const priority = text(item.priority, 32).toLowerCase();
  return Object.freeze({
    deliveryId,
    notificationId,
    category: "story",
    title: text(item.title, 180) || "Story briefing",
    summary: text(item.summary, 1200),
    priority: PRIORITIES.has(priority) ? priority : "normal",
    displayMode,
    publishedAt,
    deliveredAt,
    seenAt: optionalIso(item.seenAt),
    acknowledgedAt: optionalIso(item.acknowledgedAt),
    dismissedAt: optionalIso(item.dismissedAt),
    requiresAcknowledgement: item.requiresAcknowledgement === true,
    content: Object.freeze({
      videoAssetKey,
      posterAssetKey: posterAssetKey || null,
      tone: text(content.tone, 64).toLowerCase() || null,
      act: Number.isSafeInteger(content.act) && content.act >= 0 && content.act <= 1000 ? content.act : null,
      sequence: Number.isSafeInteger(content.sequence) && content.sequence >= 0 && content.sequence <= 100000 ? content.sequence : null,
    }),
  });
}

export function normalizeStoryDeliveryList(body) {
  if (!body || typeof body !== "object" || Array.isArray(body) || !Array.isArray(body.items)) {
    throw new TypeError("Story delivery response is invalid.");
  }
  return Object.freeze(body.items.map(normalizeItem).filter(Boolean).slice(0, DELIVERY_LIMIT));
}

function normalizeCommittedState(body, expectedDeliveryId, expectedAction) {
  const delivery = body?.delivery;
  const action = text(body?.action, 32).toLowerCase();
  const deliveryId = text(delivery?.deliveryId, 64).toLowerCase();
  if (!ACTIONS.has(action) || action !== expectedAction || deliveryId !== expectedDeliveryId) {
    throw new TypeError("Story delivery state response is invalid.");
  }
  return Object.freeze({
    seenAt: optionalIso(delivery.seenAt),
    dismissedAt: optionalIso(delivery.dismissedAt),
    acknowledgedAt: optionalIso(delivery.acknowledgedAt),
  });
}

function invalidSessionDetail(error) {
  return Object.freeze({
    reason: "invalid_player_session",
    terminal: "player",
    status: 401,
    code: String(error?.code || "SESSION_INVALID"),
    requestId: String(error?.requestId || ""),
  });
}

function errorCode(error) {
  return String(error?.code || error?.body?.error?.code || "").toLowerCase();
}

function cookieBoundSessionKey(config, state) {
  if (state?.status !== "ready") return "";
  const csrfToken = String(config.csrfToken || "");
  const expiresAt = String(config.sessionExpiresAt || state.data?.session?.expiresAt || "");
  const game = String(config.gameSessionId || state.data?.session?.gameSessionId || "");
  const player = String(state.data?.session?.playerId || "");
  if (config.authenticated !== true || !csrfToken || (!game && !player)) return "";
  return JSON.stringify([game, player, expiresAt, csrfToken]);
}

export function installStoryDeliveryFlow({ mount, terminal, config, api: suppliedApi = null, runtime = globalThis }) {
  if (!(mount instanceof HTMLElement) || config.usePreviewData === true) return { destroy() {} };
  const api = suppliedApi || new PlayerApi(config);
  const documentRef = runtime.document;
  const interval = Math.max(resourceFreshnessMs("storyDeliveries"), resourceFreshnessMs("storyDeliveries", config.resourceFreshnessMs));
  const invalidSessionEvent = String(config.sessionInvalidEvent || "econovaria:player-session-invalid");
  const logoutEvent = String(config.logoutRequestedEvent || "econovaria:player-logout-requested");
  const invalidationEvent = String(config.resourceInvalidationEvent || DEFAULT_PLAYER_INVALIDATION_EVENT);
  const retiredDeliveries = new Set();
  let queue = [];
  let current = null;
  let read = null;
  let timer = null;
  let overlayObserver = null;
  let nextReadAt = 0;
  let admittedInitialList = false;
  let reportedInitialError = false;
  let transitioning = false;
  let sessionKey = "";
  let retiredSession = "";
  let destroyed = false;
  let version = 0;
  let opener = null;
  let pendingDismissal = false;

  function enabled() {
    return isEndpointEnabled(terminal.getState()?.data?.capabilities, "storyDeliveries");
  }

  function activeStoryModal() {
    return terminal.getState()?.modal?.type === "storyCutscene";
  }

  function closeOwnedModal() {
    if (activeStoryModal()) terminal.closeModal();
  }

  function isPresent() {
    return documentRef?.visibilityState !== "hidden" && runtime.navigator?.onLine !== false;
  }

  function ownsSession() {
    return !destroyed && Boolean(sessionKey) && sessionKey !== retiredSession && enabled()
      && cookieBoundSessionKey(config, terminal.getState()) === sessionKey;
  }

  function stopTimer() {
    if (timer !== null) runtime.clearTimeout?.(timer);
    timer = null;
  }

  function retireRead() {
    stopTimer();
    const stale = read;
    read = null;
    stale?.abort();
  }

  function stopWatchingOverlays() {
    overlayObserver?.disconnect();
    overlayObserver = null;
  }

  function clearState() {
    retireRead();
    stopWatchingOverlays();
    version += 1;
    queue = [];
    current = null;
    opener = null;
    transitioning = false;
    pendingDismissal = false;
    closeOwnedModal();
  }

  function retireSession() {
    if (sessionKey) retiredSession = sessionKey;
    clearState();
  }

  function dispatchInvalidSession(error) {
    if (Number(error?.status) !== 401) return false;
    const detail = invalidSessionDetail(error);
    retireSession();
    try { config.onSessionInvalid?.(detail); } catch { /* Safe exit continues. */ }
    runtime.dispatchEvent?.(new runtime.CustomEvent(invalidSessionEvent, { detail }));
    return true;
  }

  function renderCurrent({ error = "", processing = false, rememberOpener = false } = {}) {
    current = queue[0] || null;
    if (!current) {
      closeOwnedModal();
      opener = null;
      return;
    }
    if (rememberOpener && !opener) {
      const candidate = documentRef?.activeElement;
      opener = candidate instanceof HTMLElement && candidate !== documentRef?.body && !candidate.closest?.(".player-terminal-modal")
        ? candidate
        : mount.querySelector?.("#player-main-content");
    }
    terminal.openModal(
      { type: "storyCutscene", delivery: current, error, processing },
      rememberOpener ? opener : null,
    );
  }

  function mergeQueue(incoming) {
    const pending = new Map(queue.map((item) => [item.deliveryId, item]));
    for (const item of incoming) {
      const previous = pending.get(item.deliveryId);
      if (retiredDeliveries.has(item.deliveryId) || (previous && previous.notificationId !== item.notificationId)) continue;
      if (Boolean(item.acknowledgedAt) !== Boolean(item.dismissedAt)) {
        pending.delete(item.deliveryId);
        retiredDeliveries.add(item.deliveryId);
      } else if (!item.acknowledgedAt && !item.dismissedAt
        && (!admittedInitialList || previous || item.displayMode === "modal_immediate")) {
        const sameDelivery = previous && !previous.seenAt && item.seenAt
          ? Object.freeze({ ...previous, seenAt: item.seenAt }) : previous;
        pending.set(item.deliveryId, sameDelivery || item);
      }
    }
    queue = [...pending.values()].slice(0, DELIVERY_LIMIT);
  }

  function openQueuedBriefing() {
    if (current || read || transitioning || !queue.length || !ownsSession() || !isPresent()) return;
    const state = terminal.getState();
    const decisionForm = mount.querySelector(STORY_DECISION_FORM);
    const active = documentRef?.activeElement;
    const decisionInUse = decisionForm && (decisionForm.contains(active)
      || decisionForm.querySelector('button[aria-busy="true"]'));
    if (state.modal || state.ui?.mobileMenuOpen || decisionInUse || mount.querySelector(BLOCKING_DIALOG)) {
      if (!overlayObserver && typeof runtime.MutationObserver === "function") {
        overlayObserver = new runtime.MutationObserver(openQueuedBriefing);
        overlayObserver.observe(mount, { childList: true, subtree: true });
      }
      return;
    }
    stopWatchingOverlays();
    renderCurrent({ rememberOpener: true });
    if (current && !current.seenAt) void updateState("seen", { keepOpen: true });
  }

  function scheduleRead() {
    stopTimer();
    if (!ownsSession() || !isPresent()) { retireRead(); return; }
    if (current || read || transitioning) return;
    const remaining = nextReadAt - Date.now();
    if (remaining <= 0) void load();
    else timer = runtime.setTimeout?.(scheduleRead, remaining) ?? null;
  }

  async function load() {
    if (read || current || transitioning || !ownsSession() || !isPresent()) return;
    const controller = new AbortController();
    const ownsRead = () => read === controller && ownsSession() && isPresent();
    read = controller;
    nextReadAt = Date.now() + interval;
    try {
      api.setSession?.(config);
      const body = await api.request("storyDeliveries", { force: true, signal: controller.signal });
      if (!ownsRead()) return;
      mergeQueue(normalizeStoryDeliveryList(body));
      admittedInitialList = true;
    } catch (error) {
      if (!ownsRead() || dispatchInvalidSession(error)) return;
      const retryAfter = Number(error?.retryAfterMs);
      if (Number.isFinite(retryAfter) && retryAfter > 0) nextReadAt = Math.max(nextReadAt, Date.now() + retryAfter);
      if (Number(error?.status) === 403) queue = [];
      if (!admittedInitialList && !reportedInitialError) {
        reportedInitialError = true;
        terminal.showToast("Story briefings are temporarily unavailable.", "amber");
      }
    } finally {
      if (read === controller) {
        read = null;
        openQueuedBriefing();
        scheduleRead();
      }
    }
  }

  function removeCurrentAndContinue(message = "") {
    pendingDismissal = false;
    if (current) retiredDeliveries.add(current.deliveryId);
    queue.shift();
    current = null;
    closeOwnedModal();
    if (message) terminal.showToast(message, "amber");
    if (!queue.length) opener = null;
    openQueuedBriefing();
    scheduleRead();
  }

  async function reconcileConflict() {
    pendingDismissal = false;
    transitioning = true;
    queue.shift();
    current = null;
    closeOwnedModal();
    transitioning = false;
    await load();
  }

  async function updateState(action, { keepOpen = false } = {}) {
    if (!ACTIONS.has(action) || !current || transitioning || !ownsSession()) return;
    const target = current;
    const transitionVersion = version;
    transitioning = true;
    renderCurrent({ processing: true });

    let operation;
    try {
      api.setSession?.(config);
      operation = await api.execute("storyDeliveryState", { action }, { deliveryId: target.deliveryId });
    } catch (error) {
      if (transitionVersion !== version || !ownsSession()) return;
      transitioning = false;
      pendingDismissal = false;
      if (dispatchInvalidSession(error)) return;
      const code = errorCode(error);
      if (Number(error?.status) === 404 || code === "player_story_delivery_not_found") {
        removeCurrentAndContinue("That story briefing is no longer available.");
        return;
      }
      if (Number(error?.status) === 409 || code === "player_story_delivery_conflict") {
        await reconcileConflict();
        return;
      }
      renderCurrent({
        error: keepOpen
          ? "This briefing remains open, but its seen status could not be synchronized."
          : "The story response could not be saved. Try again.",
      });
      return;
    }

    if (transitionVersion !== version || !ownsSession()) return;
    let committed;
    try {
      committed = normalizeCommittedState(operation?.result, target.deliveryId, action);
    } catch {
      transitioning = false;
      await reconcileConflict();
      return;
    }

    transitioning = false;
    if (action === "seen" && keepOpen) {
      current = Object.freeze({ ...target, ...committed });
      queue[0] = current;
      renderCurrent();
      if (pendingDismissal) {
        pendingDismissal = false;
        void updateState("dismissed");
      }
      return;
    }
    removeCurrentAndContinue();
  }

  function handleClick(event) {
    const button = event.target.closest?.("[data-player-story-action]");
    if (!button) return;
    event.preventDefault();
    void updateState(String(button.dataset.playerStoryAction || "").toLowerCase());
  }

  function handleCloseRequest(event) {
    if (!current || event.detail?.deliveryId !== current.deliveryId) return;
    if (current.requiresAcknowledgement) {
      renderCurrent({
        error: "Acknowledge this briefing before continuing.",
        processing: transitioning,
      });
      return;
    }
    if (transitioning) {
      pendingDismissal = true;
      return;
    }
    void updateState("dismissed");
  }

  function observe(state) {
    if (destroyed) return;
    const nextSessionKey = cookieBoundSessionKey(config, state);
    if (!nextSessionKey || !enabled()) {
      if (state.status === "error" || (nextSessionKey && !enabled())) clearState();
      else retireRead();
      return;
    }
    if (nextSessionKey === retiredSession) return;
    if (nextSessionKey !== sessionKey) {
      sessionKey = nextSessionKey;
      nextReadAt = 0;
      admittedInitialList = false;
      reportedInitialError = false;
      retiredDeliveries.clear();
      clearState();
    }
    resume();
  }

  function resume() {
    openQueuedBriefing();
    scheduleRead();
  }

  function onInvalidation(event) {
    const currentClass = config.gameSessionId || terminal.getState()?.data?.session?.gameSessionId;
    if (normalizePlayerInvalidationEvent(event.detail, currentClass).includes("storyDeliveries")) scheduleRead();
  }

  function onFocusOut() { queueMicrotask(openQueuedBriefing); }

  const unsubscribe = terminal.subscribe(observe);
  mount.addEventListener("click", handleClick);
  mount.addEventListener("focusout", onFocusOut);
  mount.addEventListener("econovaria:player-story-close-request", handleCloseRequest);
  runtime.addEventListener?.(invalidSessionEvent, retireSession);
  runtime.addEventListener?.(logoutEvent, retireSession);
  runtime.addEventListener?.(invalidationEvent, onInvalidation);
  runtime.addEventListener?.("online", resume);
  runtime.addEventListener?.("offline", retireRead);
  documentRef?.addEventListener?.("visibilitychange", resume);
  observe(terminal.getState());

  return {
    destroy() {
      destroyed = true;
      clearState();
      unsubscribe();
      mount.removeEventListener("click", handleClick);
      mount.removeEventListener("focusout", onFocusOut);
      mount.removeEventListener("econovaria:player-story-close-request", handleCloseRequest);
      runtime.removeEventListener?.(invalidSessionEvent, retireSession);
      runtime.removeEventListener?.(logoutEvent, retireSession);
      runtime.removeEventListener?.(invalidationEvent, onInvalidation);
      runtime.removeEventListener?.("online", resume);
      runtime.removeEventListener?.("offline", retireRead);
      documentRef?.removeEventListener?.("visibilitychange", resume);
    },
  };
}
