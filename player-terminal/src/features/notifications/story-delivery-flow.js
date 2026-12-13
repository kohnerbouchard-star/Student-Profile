import { PlayerApi } from "../../api/player-api.js";
import { isEndpointEnabled } from "../../api/capabilities.js";
import { resourceFreshnessMs } from "../../api/freshness.js";
import { DEFAULT_PLAYER_INVALIDATION_EVENT, normalizePlayerInvalidationEvent } from "../../realtime/player-invalidation-controller.js";
import { ACTIONS, DELIVERY_LIMIT, normalizeCommittedState, normalizeStoryDeliveryList, recordedResponse } from "./story-delivery-records.js";

export { normalizeStoryDeliveryList } from "./story-delivery-records.js";

const BLOCKING_DIALOG = '.player-terminal-modal[aria-modal="true"]:not(.player-story-cutscene-modal)';
const STORY_DECISION_FORM = '.player-terminal-story-decision[data-endpoint="contractSubmit"]';
const RESPONSE_UNCONFIRMED = "We couldn’t confirm your response. Check its status before continuing.";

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
  let unconfirmed = null;
  let responseRead = null;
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
    responseRead?.abort();
    responseRead = null;
    stopWatchingOverlays();
    version += 1;
    queue = [];
    current = null;
    unconfirmed = null;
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
      { type: "storyCutscene", delivery: current, error, processing, checkResponse: Boolean(unconfirmed) },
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
    unconfirmed = null;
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

  function ownsResponse(target, transitionVersion) {
    const state = terminal.getState();
    return ownsSession() && transitionVersion === version && state.modal?.type === "storyCutscene"
      && state.modal.delivery?.deliveryId === target.deliveryId;
  }

  async function checkResponseStatus() {
    if (!unconfirmed || transitioning) return;
    const { target, transitionVersion } = unconfirmed;
    if (!ownsResponse(target, transitionVersion)) return;
    const controller = new AbortController();
    responseRead = controller;
    transitioning = true;
    renderCurrent({ processing: true });
    let resolved = "";
    try {
      api.setSession?.(config);
      if (terminal.getState().data?.capabilities?.endpointKeys?.notifications === true) {
        const body = await api.request("notificationsPage", { payload: { status: "all", limit: 50 }, force: true, signal: controller.signal });
        resolved = recordedResponse(body.items.filter((item) => item?.notificationType === "story_cutscene"), target);
      } else {
        const body = await api.request("storyDeliveries", { force: true, signal: controller.signal });
        resolved = recordedResponse(normalizeStoryDeliveryList(body), target);
      }
    } catch (error) {
      if (!ownsResponse(target, transitionVersion) || dispatchInvalidSession(error)) return;
    } finally {
      if (responseRead === controller) responseRead = null;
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
  }

  async function updateState(action, { keepOpen = false } = {}) {
    if (!ACTIONS.has(action) || !current || transitioning || unconfirmed || !ownsSession()) return;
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
