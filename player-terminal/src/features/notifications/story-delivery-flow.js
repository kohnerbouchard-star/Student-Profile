import { PlayerApi } from "../../api/player-api.js";
import { isEndpointEnabled } from "../../api/capabilities.js";
import { resourceFreshnessMs } from "../../api/freshness.js";
import { DEFAULT_PLAYER_INVALIDATION_EVENT, normalizePlayerInvalidationEvent } from "../../realtime/player-invalidation-controller.js";
import { STORY_DECISION_TRANSITION } from "../contracts/story-decision-flow.js";
import {
  mergeStoryDeliveryQueue, normalizeCommittedState, normalizeStoryDeliveryList, readExactStoryStatus, recordedResponse,
  STORY_DELIVERY_BATCH_LIMIT, storyResponseRestriction,
} from "./story-delivery-records.js";

export { normalizeStoryDeliveryList } from "./story-delivery-records.js";

export const STORY_DELIVERY_RESPONSE_RECORDED = "econovaria:player-story-delivery-response-recorded";
export const STORY_DELIVERY_ELIGIBILITY_CONFIRMED = "econovaria:player-story-delivery-eligibility-confirmed";

const ACTIONS = new Set(["seen", "dismissed", "acknowledged"]);
const BLOCKING_DIALOG = '.player-terminal-modal[aria-modal="true"]:not(.player-story-cutscene-modal)';
const STORY_FORM = '.player-terminal-story-decision[data-endpoint="contractSubmit"]:not([aria-disabled="true"])';
const RESPONSE_UNCONFIRMED = "We couldn’t confirm your response. Check its status before continuing.";
const SEEN_UNCONFIRMED = "We couldn’t confirm that this briefing was marked as seen.";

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
  const invalidationEvent = String(config.resourceInvalidationEvent || DEFAULT_PLAYER_INVALIDATION_EVENT);
  const invalidSessionEvent = String(config.sessionInvalidEvent || "econovaria:player-session-invalid");
  const logoutEvent = String(config.logoutRequestedEvent || "econovaria:player-logout-requested");
  const interval = Math.max(resourceFreshnessMs("storyDeliveries"), resourceFreshnessMs("storyDeliveries", config.resourceFreshnessMs));
  const retiredDeliveries = new Set();
  let queue = [];
  let current = null;
  let read = null;
  let timer = null;
  let nextReadAt = 0;
  let admittedInitialList = false;
  let fullAdmittedBatch = false;
  let reportedInitialError = false;
  let transitioning = false;
  let sessionKey = "";
  let retiredSession = "";
  let destroyed = false;
  let version = 0;
  let opener = null;
  let pendingDismissal = false;
  let unconfirmed = null;
  let restriction = "";
  let overlayObserver = null;

  function enabled() {
    return isEndpointEnabled(terminal.getState()?.data?.capabilities, "storyDeliveries");
  }

  function ownsSession() {
    return !destroyed && Boolean(sessionKey) && sessionKey !== retiredSession
      && cookieBoundSessionKey(config, terminal.getState()) === sessionKey && enabled();
  }

  function isPresent() {
    return documentRef?.visibilityState !== "hidden" && runtime.navigator?.onLine !== false;
  }

  function stopTimer() {
    if (timer !== null) runtime.clearTimeout?.(timer);
    timer = null;
  }

  function retireList() {
    stopTimer();
    const previous = read;
    read = null;
    previous?.abort();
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
    retireList();
    version += 1;
    queue = [];
    fullAdmittedBatch = false;
    current = null;
    opener = null;
    transitioning = false;
    pendingDismissal = false;
    unconfirmed = null;
    restriction = "";
    stopWatchingOverlays();
    closeOwnedModal();
  }

  function dispatchInvalidSession(error) {
    if (Number(error?.status) !== 401) return false;
    const detail = invalidSessionDetail(error);
    handleSessionExit();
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
      const candidate = runtime.document?.activeElement;
      opener = candidate instanceof HTMLElement && candidate !== runtime.document?.body
        && !candidate.closest?.(".player-terminal-modal")
        ? candidate
        : mount.querySelector?.("#player-main-content");
    }
    terminal.openModal(
      { type: "storyCutscene", delivery: current, error, processing, checkResponse: Boolean(unconfirmed), restriction },
      rememberOpener ? opener : null,
    );
  }

  function openQueuedBriefing() {
    const state = terminal.getState();
    if (current || read || transitioning || !queue.length || !ownsSession() || !isPresent()) return;
    const transactionHost = documentRef?.querySelector?.("[data-player-terminal-transaction-overlay-host]");
    const storyForm = mount.querySelector(STORY_FORM);
    const protectingDecision = storyForm && (storyForm.contains(documentRef?.activeElement)
      || (storyForm.querySelector("[data-player-story-decision-feedback]:not([hidden])")
        && storyForm.querySelector('button[type="submit"]:disabled')));
    if (state.modal || state.ui?.mobileMenuOpen || protectingDecision || mount.hasAttribute?.(STORY_DECISION_TRANSITION) || mount.querySelector(BLOCKING_DIALOG)
      || transactionHost?.querySelector(BLOCKING_DIALOG)) {
      if (!overlayObserver && typeof runtime.MutationObserver === "function") {
        overlayObserver = new runtime.MutationObserver(openQueuedBriefing);
        overlayObserver.observe(mount, { childList: true, attributes: true, attributeFilter: [STORY_DECISION_TRANSITION] });
        if (transactionHost) overlayObserver.observe(transactionHost, { childList: true });
      }
      return;
    }
    stopWatchingOverlays();
    renderCurrent({ rememberOpener: true });
    if (current && !current.seenAt) void updateState("seen", { keepOpen: true });
  }

  function scheduleRead() {
    stopTimer();
    if (!ownsSession() || !isPresent()) { retireList(); return; }
    if (read || transitioning || current) return;
    const remaining = nextReadAt - Date.now();
    if (remaining <= 0) void load();
    else timer = runtime.setTimeout?.(scheduleRead, remaining) ?? null;
  }

  async function load() {
    if (read || transitioning || current || !ownsSession() || !isPresent()) return;
    const controller = new AbortController();
    const ownsRead = () => read === controller && ownsSession() && isPresent();
    read = controller;
    nextReadAt = Date.now() + interval;
    fullAdmittedBatch = false;
    try {
      api.setSession?.(config);
      const body = await api.request("storyDeliveries", { force: true, signal: controller.signal });
      if (!ownsRead()) return;
      const incoming = normalizeStoryDeliveryList(body);
      const admittedForSession = body.ok === true && body.admission === "active_session";
      queue = mergeStoryDeliveryQueue(queue, incoming, retiredDeliveries, admittedForSession || !admittedInitialList);
      fullAdmittedBatch = admittedForSession && new Set(incoming.map(({ deliveryId }) => deliveryId)).size === STORY_DELIVERY_BATCH_LIMIT;
      admittedInitialList = true;
    } catch (error) {
      if (!ownsRead() || dispatchInvalidSession(error)) return;
      nextReadAt = Math.max(nextReadAt, Date.now() + (Number(error?.retryAfterMs) || 0));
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

  function removeCurrentAndContinue({ message = "", responseRecorded = false, retire = true } = {}) {
    pendingDismissal = false;
    unconfirmed = null;
    restriction = "";
    if (current && retire) retiredDeliveries.add(current.deliveryId);
    queue.shift();
    current = null;
    if (!queue.length && responseRecorded && fullAdmittedBatch) {
      // A full authorized batch can leave records undiscovered. Refill once after it drains.
      fullAdmittedBatch = false;
      nextReadAt = 0;
    }
    closeOwnedModal();
    if (message) terminal.showToast(message, "amber");
    if (!queue.length) opener = null;
    openQueuedBriefing();
    scheduleRead();
  }

  function notifyRecordedResponse() {
    runtime.dispatchEvent?.(new runtime.CustomEvent(STORY_DELIVERY_RESPONSE_RECORDED));
  }

  function setRestriction(eligibility, target) {
    const next = eligibility === "available" ? "" : eligibility;
    if (restriction === next) return;
    restriction = next;
    if (next) runtime.dispatchEvent?.(new runtime.CustomEvent(STORY_DELIVERY_ELIGIBILITY_CONFIRMED, {
      detail: Object.freeze({ deliveryId: target.deliveryId, eligibility: next }),
    }));
  }

  function ownsResponse(target, transitionVersion) {
    const state = terminal.getState();
    return ownsSession() && transitionVersion === version && state.modal?.type === "storyCutscene"
      && state.modal.delivery?.deliveryId === target.deliveryId;
  }

  async function readResponseStatus(target) {
    api.setSession?.(config);
    const endpoints = terminal.getState().data?.capabilities?.endpointKeys;
    if (endpoints?.storyDeliveryStatus === true) {
      const body = await api.request("storyDeliveryStatus", { params: { deliveryId: target.deliveryId }, force: true });
      return readExactStoryStatus(body, target);
    }
    if (endpoints?.notifications === true) {
      const body = await api.request("notificationsPage", { payload: { status: "all", limit: 50 }, force: true });
      return { response: recordedResponse(body.items.filter((item) => item?.notificationType === "story_cutscene"), target) };
    }
    const body = await api.request("storyDeliveries", { force: true });
    return { response: recordedResponse(normalizeStoryDeliveryList(body), target) };
  }

  async function reconcileStatus(target, transitionVersion, { seenOnly = false } = {}) {
    if (transitioning || !ownsResponse(target, transitionVersion)) return;
    transitioning = true;
    renderCurrent({ processing: true });
    let status = null;
    try {
      status = await readResponseStatus(target);
    } catch (error) {
      if (!ownsResponse(target, transitionVersion) || dispatchInvalidSession(error)) return;
    }
    if (!ownsResponse(target, transitionVersion)) return;
    transitioning = false;
    if (status?.response) {
      const message = status.response === "acknowledged" ? "This briefing was acknowledged." : "This briefing was dismissed.";
      removeCurrentAndContinue({ message, responseRecorded: true });
      notifyRecordedResponse();
      return;
    }
    if (status?.eligibility) setRestriction(status.eligibility, target);
    if (status?.seenAt && !target.seenAt) queue[0] = Object.freeze({ ...target, seenAt: status.seenAt });
    // A missing response never proves that a previous attempt did not commit.
    if (!seenOnly) {
      renderCurrent({ error: restriction ? "We couldn’t confirm your earlier response." : RESPONSE_UNCONFIRMED });
    } else {
      renderCurrent({ error: restriction || status?.seenAt ? "" : SEEN_UNCONFIRMED });
    }
  }

  function checkResponseStatus() {
    if (unconfirmed) return reconcileStatus(unconfirmed.target, unconfirmed.transitionVersion);
  }

  function continueWithoutResponse() {
    if (restriction && current && !transitioning && ownsSession()) {
      removeCurrentAndContinue({ retire: restriction === "expired" });
    }
  }

  async function updateState(action, { keepOpen = false } = {}) {
    if (!ACTIONS.has(action) || !current || read || transitioning || unconfirmed || restriction || !ownsSession()) return;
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
        removeCurrentAndContinue({ message: "That story briefing is no longer available." });
        return;
      }
      const rejected = storyResponseRestriction(status, code);
      if (rejected) {
        setRestriction(rejected, target);
        renderCurrent();
        return;
      }
      if (keepOpen) {
        if (status === 409) await reconcileStatus(target, transitionVersion, { seenOnly: true });
        else renderCurrent({ error: SEEN_UNCONFIRMED });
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
    removeCurrentAndContinue({ responseRecorded: action !== "seen" });
    if (action !== "seen") notifyRecordedResponse();
  }

  function handleClick(event) {
    if (event.target.closest?.("[data-player-story-continue]")) {
      event.preventDefault();
      continueWithoutResponse();
      return;
    }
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
    if (!current || event.detail?.deliveryId !== current.deliveryId) return;
    if (restriction) {
      continueWithoutResponse();
      return;
    }
    if (unconfirmed) return;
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

  function handleSessionExit() {
    if (sessionKey) retiredSession = sessionKey;
    clearState();
  }

  function observe(state) {
    if (destroyed) return;
    const nextSessionKey = cookieBoundSessionKey(config, state);
    if (!nextSessionKey || !enabled()) {
      if (state.status === "error" || (nextSessionKey && !enabled())) clearState();
      else retireList();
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
    openQueuedBriefing();
    scheduleRead();
  }

  function handleResume() {
    openQueuedBriefing();
    scheduleRead();
  }

  function handleInvalidation(event) {
    const game = config.gameSessionId || terminal.getState()?.data?.session?.gameSessionId;
    if (normalizePlayerInvalidationEvent(event.detail, game).includes("storyDeliveries")) scheduleRead();
  }

  function handleFocusOut() { queueMicrotask(openQueuedBriefing); }

  const unsubscribe = terminal.subscribe(observe);
  mount.addEventListener("click", handleClick);
  mount.addEventListener("focusout", handleFocusOut);
  mount.addEventListener("econovaria:player-story-close-request", handleCloseRequest);
  runtime.addEventListener?.(invalidSessionEvent, handleSessionExit);
  runtime.addEventListener?.(logoutEvent, handleSessionExit);
  runtime.addEventListener?.(invalidationEvent, handleInvalidation);
  runtime.addEventListener?.("online", handleResume);
  runtime.addEventListener?.("offline", retireList);
  documentRef?.addEventListener?.("visibilitychange", handleResume);
  observe(terminal.getState());

  return {
    destroy() {
      destroyed = true;
      clearState();
      unsubscribe();
      mount.removeEventListener("click", handleClick);
      mount.removeEventListener("focusout", handleFocusOut);
      mount.removeEventListener("econovaria:player-story-close-request", handleCloseRequest);
      runtime.removeEventListener?.(invalidSessionEvent, handleSessionExit);
      runtime.removeEventListener?.(logoutEvent, handleSessionExit);
      runtime.removeEventListener?.(invalidationEvent, handleInvalidation);
      runtime.removeEventListener?.("online", handleResume);
      runtime.removeEventListener?.("offline", retireList);
      documentRef?.removeEventListener?.("visibilitychange", handleResume);
    },
  };
}
