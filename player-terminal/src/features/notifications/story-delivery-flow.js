import { PlayerApi } from "../../api/player-api.js";
import { isEndpointEnabled } from "../../api/capabilities.js";

export const STORY_DELIVERY_RESPONSE_RECORDED = "econovaria:player-story-delivery-response-recorded";

const DELIVERY_ID = /^ndl_[0-9a-f]{32}$/;
const NOTIFICATION_ID = /^ntf_[0-9a-f]{32}$/;
const ASSET_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/;
const DISPLAY_MODES = new Set(["modal_immediate", "modal_on_next_login"]);
const PRIORITIES = new Set(["critical", "major", "normal", "low"]);
const ACTIONS = new Set(["seen", "dismissed", "acknowledged"]);
const BLOCKING_DIALOG = '.player-terminal-modal[aria-modal="true"]:not(.player-story-cutscene-modal)';
const RESPONSE_UNCONFIRMED = "We couldn’t confirm your response. Check its status before continuing.";
const ACTION_TIMES = Object.freeze({ seen: "seenAt", dismissed: "dismissedAt", acknowledged: "acknowledgedAt" });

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
  return Object.freeze(body.items.map(normalizeItem).filter(Boolean).slice(0, 10));
}

function normalizeCommittedState(body, target, expectedAction) {
  const delivery = body?.delivery;
  const action = text(body?.action, 32).toLowerCase();
  const deliveryId = text(delivery?.deliveryId, 64).toLowerCase();
  if (body?.ok !== true || action !== expectedAction || deliveryId !== target.deliveryId
    || delivery.notificationId !== target.notificationId) {
    throw new TypeError("Story delivery state response is invalid.");
  }
  const state = {
    seenAt: optionalIso(delivery.seenAt),
    dismissedAt: optionalIso(delivery.dismissedAt),
    acknowledgedAt: optionalIso(delivery.acknowledgedAt),
  };
  if (!state[ACTION_TIMES[action]] || (state.dismissedAt && state.acknowledgedAt)) {
    throw new TypeError("Story delivery response does not confirm the requested action.");
  }
  return Object.freeze(state);
}

function recordedResponse(items, target) {
  const matches = items.filter((item) => item?.deliveryId === target.deliveryId && item.notificationId === target.notificationId);
  if (matches.length !== 1) return "";
  const acknowledged = Boolean(optionalIso(matches[0].acknowledgedAt));
  const dismissed = Boolean(optionalIso(matches[0].dismissedAt));
  if (acknowledged === dismissed) return "";
  return acknowledged ? "acknowledged" : "dismissed";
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
  return `${game || player}:${expiresAt}:${csrfToken}`;
}

export function installStoryDeliveryFlow({ mount, terminal, config, api: suppliedApi = null, runtime = globalThis }) {
  if (!(mount instanceof HTMLElement) || config.usePreviewData === true) return { destroy() {} };
  const api = suppliedApi || new PlayerApi(config);
  let queue = [];
  let current = null;
  let loadingList = false;
  let transitioning = false;
  let sessionKey = "";
  let destroyed = false;
  let version = 0;
  let opener = null;
  let pendingDismissal = false;
  let unconfirmed = null;
  let overlayObserver = null;

  function enabled() {
    return isEndpointEnabled(terminal.getState()?.data?.capabilities, "storyDeliveries");
  }

  function activeStoryModal() {
    return terminal.getState()?.modal?.type === "storyCutscene";
  }

  function closeOwnedModal() {
    if (activeStoryModal()) terminal.closeModal();
  }

  function stopWatchingOverlays() {
    overlayObserver?.disconnect();
    overlayObserver = null;
  }

  function clearState() {
    version += 1;
    queue = [];
    current = null;
    opener = null;
    loadingList = false;
    transitioning = false;
    pendingDismissal = false;
    unconfirmed = null;
    stopWatchingOverlays();
    closeOwnedModal();
  }

  function dispatchInvalidSession(error) {
    if (Number(error?.status) !== 401) return false;
    const detail = invalidSessionDetail(error);
    clearState();
    try { config.onSessionInvalid?.(detail); } catch { /* Safe exit continues. */ }
    runtime.dispatchEvent?.(new runtime.CustomEvent(
      String(config.sessionInvalidEvent || "econovaria:player-session-invalid"),
      { detail },
    ));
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
      const candidate = runtime.document?.activeElement;
      opener = candidate instanceof HTMLElement && candidate !== runtime.document?.body
        && !candidate.closest?.(".player-terminal-modal")
        ? candidate
        : mount.querySelector?.("#player-main-content");
    }
    terminal.openModal(
      { type: "storyCutscene", delivery: current, error, processing, checkResponse: Boolean(unconfirmed) },
      rememberOpener ? opener : null,
    );
  }

  function openQueuedBriefing() {
    const state = terminal.getState();
    if (destroyed || current || !queue.length || state.status !== "ready" || !enabled()) return;
    const transactionHost = runtime.document?.querySelector?.("[data-player-terminal-transaction-overlay-host]");
    if (state.modal || state.ui?.mobileMenuOpen || mount.querySelector(BLOCKING_DIALOG)
      || transactionHost?.querySelector(BLOCKING_DIALOG)) {
      if (!overlayObserver && typeof runtime.MutationObserver === "function") {
        overlayObserver = new runtime.MutationObserver(openQueuedBriefing);
        overlayObserver.observe(mount, { childList: true });
        if (transactionHost) overlayObserver.observe(transactionHost, { childList: true });
      }
      return;
    }
    stopWatchingOverlays();
    renderCurrent({ rememberOpener: true });
    if (current && !current.seenAt) void updateState("seen", { keepOpen: true });
  }

  async function load({ force = true } = {}) {
    if (destroyed || loadingList || transitioning || !enabled()) return;
    const loadVersion = ++version;
    loadingList = true;
    try {
      api.setSession?.(config);
      const body = await api.request("storyDeliveries", { force });
      if (destroyed || loadVersion !== version) return;
      queue = [...normalizeStoryDeliveryList(body)];
    } catch (error) {
      if (destroyed || loadVersion !== version) return;
      if (!dispatchInvalidSession(error)) {
        terminal.showToast("Story briefings are temporarily unavailable.", "amber");
      }
      return;
    } finally {
      if (loadVersion === version) loadingList = false;
    }
    if (destroyed || loadVersion !== version) return;
    openQueuedBriefing();
  }

  function removeCurrentAndContinue(message = "") {
    pendingDismissal = false;
    unconfirmed = null;
    queue.shift();
    current = null;
    closeOwnedModal();
    if (message) terminal.showToast(message, "amber");
    if (!queue.length) opener = null;
    openQueuedBriefing();
  }

  function notifyRecordedResponse() {
    runtime.dispatchEvent?.(new runtime.CustomEvent(STORY_DELIVERY_RESPONSE_RECORDED));
  }

  async function reconcileConflict() {
    pendingDismissal = false;
    queue = [];
    current = null;
    closeOwnedModal();
    transitioning = false;
    await load({ force: true });
  }

  function ownsResponse(target, transitionVersion) {
    const state = terminal.getState();
    return !destroyed && transitionVersion === version && state.modal?.type === "storyCutscene"
      && state.modal.delivery?.deliveryId === target.deliveryId && sessionKey === cookieBoundSessionKey(config, state);
  }

  async function checkResponseStatus() {
    if (!unconfirmed || transitioning) return;
    const { target, transitionVersion } = unconfirmed;
    if (!ownsResponse(target, transitionVersion)) return;
    transitioning = true;
    renderCurrent({ processing: true });
    let resolved = "";
    try {
      api.setSession?.(config);
      if (terminal.getState().data?.capabilities?.endpointKeys?.notifications === true) {
        const body = await api.request("notificationsPage", { payload: { status: "all", limit: 50 }, force: true });
        resolved = recordedResponse(body.items.filter((item) => item?.notificationType === "story_cutscene"), target);
      } else {
        const body = await api.request("storyDeliveries", { force: true });
        resolved = recordedResponse(normalizeStoryDeliveryList(body), target);
      }
    } catch (error) {
      if (!ownsResponse(target, transitionVersion) || dispatchInvalidSession(error)) return;
    }
    if (!ownsResponse(target, transitionVersion)) return;
    transitioning = false;
    // A bounded page can omit this delivery. Only a matched timestamp resolves the response.
    if (!resolved) {
      renderCurrent({ error: RESPONSE_UNCONFIRMED });
      return;
    }
    const message = resolved === "acknowledged" ? "This briefing was acknowledged." : "This briefing was dismissed.";
    removeCurrentAndContinue(message);
    notifyRecordedResponse();
  }

  async function updateState(action, { keepOpen = false } = {}) {
    if (!ACTIONS.has(action) || !current || loadingList || transitioning || unconfirmed || destroyed) return;
    const target = current;
    const transitionVersion = version;
    transitioning = true;
    renderCurrent({ processing: true });

    let committed;
    try {
      api.setSession?.(config);
      const operation = await api.execute("storyDeliveryState", { action }, { deliveryId: target.deliveryId });
      committed = normalizeCommittedState(operation?.result, target, action);
    } catch (error) {
      if (!ownsResponse(target, transitionVersion)) return;
      transitioning = false;
      pendingDismissal = false;
      if (dispatchInvalidSession(error)) return;
      const code = errorCode(error);
      const status = Number(error?.status);
      if (code === "player_story_delivery_not_found") {
        removeCurrentAndContinue("That story briefing is no longer available.");
        return;
      }
      if (keepOpen) {
        if (status === 409) await reconcileConflict();
        else renderCurrent({ error: "We couldn’t confirm that this briefing was marked as seen." });
        return;
      }
      if (action === "dismissed" && code === "player_story_delivery_acknowledgement_required") {
        queue[0] = Object.freeze({ ...target, requiresAcknowledgement: true });
        renderCurrent({ error: "Acknowledge this briefing before continuing." });
      } else if (status >= 400 && status < 500 && status !== 408 && status !== 409) {
        renderCurrent({ error: status === 403
          ? "You don’t have permission to respond to this briefing."
          : "Your response wasn’t accepted." });
      } else {
        unconfirmed = { target, transitionVersion };
        await checkResponseStatus();
      }
      return;
    }

    if (!ownsResponse(target, transitionVersion)) return;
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
    if (action !== "seen") notifyRecordedResponse();
  }

  function handleClick(event) {
    if (event.target.closest?.("[data-player-story-check-response]")) {
      event.preventDefault();
      void checkResponseStatus();
      return;
    }
    const button = event.target.closest?.("[data-player-story-action]");
    if (!button) return;
    event.preventDefault();
    void updateState(String(button.dataset.playerStoryAction || "").toLowerCase());
  }

  function handleCloseRequest(event) {
    if (!current || unconfirmed || event.detail?.deliveryId !== current.deliveryId) return;
    if (current.requiresAcknowledgement) {
      if (transitioning) return;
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

  function handleSessionInvalid() {
    clearState();
  }

  const unsubscribe = terminal.subscribe((state) => {
    if (destroyed) return;
    if (state.status !== "ready") {
      if (state.status === "error") clearState();
      return;
    }
    const nextSessionKey = cookieBoundSessionKey(config, state);
    if (!nextSessionKey || nextSessionKey === sessionKey) return;
    clearState();
    sessionKey = nextSessionKey;
    void load();
  });
  mount.addEventListener("click", handleClick);
  mount.addEventListener("econovaria:player-story-close-request", handleCloseRequest);
  runtime.addEventListener?.(String(config.sessionInvalidEvent || "econovaria:player-session-invalid"), handleSessionInvalid);
  const initial = terminal.getState();
  const initialSessionKey = cookieBoundSessionKey(config, initial);
  if (initialSessionKey) {
    sessionKey = initialSessionKey;
    void load();
  }

  return {
    destroy() {
      destroyed = true;
      clearState();
      unsubscribe();
      mount.removeEventListener("click", handleClick);
      mount.removeEventListener("econovaria:player-story-close-request", handleCloseRequest);
      runtime.removeEventListener?.(String(config.sessionInvalidEvent || "econovaria:player-session-invalid"), handleSessionInvalid);
    },
  };
}
