import { isRouteEnabled } from "../../api/capabilities.js";
import { PlayerApi } from "../../api/player-api.js";
import { dispatchInvalidSession } from "../../core/dispatch-invalid-session.js";
import { setButtonProcessing } from "../../core/dom.js";
import { updateStoreFromSnapshot } from "../../core/store.js";
import { STORY_DELIVERY_ELIGIBILITY_CONFIRMED, STORY_DELIVERY_RESPONSE_RECORDED } from "../notifications/story-delivery-flow.js";
import { installChronicleDeliveryEffects } from "./chronicle-delivery-effects-flow.js";
import {
  appendChroniclePage, applyChronicleDeliveryEligibility, canReadPendingStoryChoices, chronicleLaneKey,
  INITIAL_CHRONICLE_VIEW, readPendingStoryChoices, unavailableChronicleDeliveryReference,
} from "./chronicle-read-model.js";

const LOAD_MORE = "[data-chronicle-load-more]";
const REFRESH = "[data-chronicle-refresh]";
const RETRY = "[data-chronicle-retry]";
const MESSAGE = "[data-chronicle-pagination-message]";
const RECORD = ".player-terminal-chronicle-record";
const DELIVERY_CARD = "[data-chronicle-delivery-card]";
const CHOICE_DETAILS = `${RECORD} details:not([data-chronicle-effect])`;

// An append preserves existing card positions even when the shell replaces DOM nodes.
function captureFocusPath(mount, target) {
  if (!target || !mount.contains(target)) return null;
  const positions = [];
  for (let node = target; node !== mount; node = node.parentElement) {
    positions.unshift(Array.prototype.indexOf.call(node.parentElement.children, node));
  }
  return { positions, tag: target.tagName };
}

function viewOf(state) {
  return state?.data?.storyChronicleView ?? INITIAL_CHRONICLE_VIEW;
}

function laneOf(view) {
  return view.lanes[chronicleLaneKey(view)] ?? {};
}

function requestPage(view, cursor) {
  return {
    ...(view.section === "deliveries" ? { section: "deliveries" } : {}),
    ...(view.section === "deliveries" && view.filter === "required" ? { filter: "required" } : {}),
    ...(cursor ? { cursor } : {}),
  };
}

export function installChroniclePagination({ mount, terminal, config }) {
  const ownerDocument = mount.ownerDocument;
  const ownerWindow = ownerDocument.defaultView;
  const freshness = terminal.freshness;
  const api = new PlayerApi(config, { freshness, deferFreshnessSettlement: true });
  const staleDeliveryLanes = new Set();
  const ineligibleDeliveries = new Set();
  let eligibilityFrame = null;
  let pending = null;
  let entered = false;
  let scheduled = false;
  let destroyed = false;
  let refreshAfterResponse = false;

  function allowed(state) {
    return !destroyed && state?.route === "chronicle" && state.status === "ready" &&
      isRouteEnabled(state.data?.capabilities, "chronicle");
  }

  function ownsRead(read) {
    const state = terminal.getState();
    if (!allowed(state) || pending !== read || read.controller.signal.aborted || viewOf(state) !== read.view) return false;
    if (read.view.section === "pending" && !canReadPendingStoryChoices(state.data?.capabilities)) return false;
    return true;
  }

  function current(read) {
    if (!ownsRead(read)) return false;
    try { api.syncFreshnessSession(); } catch { return false; }
    return !freshness || freshness.isCurrent(read.ticket);
  }

  function retire() {
    if (!pending) return;
    const read = pending;
    pending = null;
    read.controller.abort();
    read.restore();
  }

  function showMessage(message) {
    const status = mount.querySelector(MESSAGE);
    if (status) status.textContent = message;
  }

  function noteFocusMoved(event) {
    if (event.type === "focusin" && event.target === ownerDocument.body) return;
    if (pending?.button && !pending.button.contains(event.target)) pending.focusMoved = true;
  }

  function ownsRecoveryFocus(read) {
    const active = ownerDocument.activeElement;
    return Boolean(read.button && (active === read.button ||
      (read.startedFocused && !read.focusMoved && active === ownerDocument.body)));
  }

  function publish(view, { preserveFocus = true, beforeFocus } = {}) {
    const focused = preserveFocus ? captureFocusPath(mount, ownerDocument.activeElement) : null;
    const published = updateStoreFromSnapshot(terminal.getState(), (state) => ({
      ...state, data: { ...state.data, storyChronicleView: view },
    }));
    if (!published) return false;
    beforeFocus?.();
    if (focused && ownerDocument.activeElement === ownerDocument.body) {
      const replacement = focused.positions.reduce((parent, position) => parent?.children[position], mount);
      if (replacement?.tagName === focused.tag) replacement.focus?.({ preventScroll: true });
    }
    return true;
  }

  function publishLane(read, lane, options) {
    const key = chronicleLaneKey(read.view);
    read.view = { ...read.view, lanes: { ...read.view.lanes, [key]: lane } };
    return publish(read.view, options);
  }

  function publishAppend(read, previousPage, page) {
    const merged = applyChronicleDeliveryEligibility(appendChroniclePage(previousPage, page), read.view.filter, read.unavailable);
    const earlierCount = (previousPage.choices ?? previousPage.deliveries).length;
    const expanded = [...mount.querySelectorAll(CHOICE_DETAILS)].map((detail) => detail.open);
    const recoverFocus = ownsRecoveryFocus(read);
    const published = publishLane(read, { page: merged }, {
      preserveFocus: !recoverFocus,
      beforeFocus() {
        mount.querySelectorAll(CHOICE_DETAILS).forEach((detail, index) => {
          detail.open = expanded[index] === true;
        });
      },
    });
    if (!published || !current(read)) return;
    const records = mount.querySelectorAll(RECORD);
    const firstNew = records[earlierCount]?.querySelector("h3");
    if (recoverFocus) {
      const last = records[records.length - 1]?.querySelector("h3");
      const target = firstNew ?? last ?? mount.querySelector('[data-page="chronicle"] h2');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center", inline: "nearest" });
    }
    const kind = read.view.section === "deliveries" ? "deliveries" : "decisions";
    showMessage(firstNew ? `More ${kind} loaded.` : `All saved ${kind} are shown.`);
  }

  async function readPage(view, { button = null, append = false, afterResponse = false } = {}) {
    if (pending || !allowed(terminal.getState()) || viewOf(terminal.getState()) !== view) return;
    const pendingChoices = view.section === "pending";
    if (pendingChoices && !canReadPendingStoryChoices(terminal.getState().data?.capabilities)) return;
    const previousPage = pendingChoices ? undefined : laneOf(view).page;
    const cursor = append ? previousPage?.nextCursor : null;
    if (append && !cursor) return;
    const endpoint = pendingChoices ? "contracts" : "storyChronicle";
    api.setSession(config);
    // WebKit can activate a button by pointer without moving focus to it.
    button?.focus({ preventScroll: true });
    const read = {
      view, button, startedFocused: ownerDocument.activeElement === button, focusMoved: false,
      previousPage, unavailable: new Set(ineligibleDeliveries),
      controller: new AbortController(), ticket: freshness?.capture([endpoint]),
      sessionTicket: pendingChoices ? freshness?.capture() : null,
      restore: append ? setButtonProcessing(button, "Loading more") : () => {},
    };
    pending = read;

    try {
      if (append) showMessage("");
      else if (!publishLane(read, { page: previousPage, loading: true })) return;
      const result = await api.request(endpoint, {
        ...(pendingChoices ? {} : { payload: requestPage(read.view, cursor) }), force: true, signal: read.controller.signal,
      });
      if (!current(read)) return;
      const page = pendingChoices ? readPendingStoryChoices(result) : result;
      if (afterResponse && terminal.getState().modal) {
        refreshAfterResponse = true;
        return;
      }
      if (append) publishAppend(read, read.previousPage, page);
      else {
        const recoverFocus = ownsRecoveryFocus(read);
        const eligiblePage = applyChronicleDeliveryEligibility(page, read.view.filter, read.unavailable);
        if (publishLane(read, { page: eligiblePage }, { preserveFocus: !recoverFocus })) {
          staleDeliveryLanes.delete(chronicleLaneKey(read.view));
        }
        if (recoverFocus) mount.querySelector(REFRESH)?.focus({ preventScroll: true });
      }
    } catch (error) {
      if (!current(read) || dispatchInvalidSession(error, config)) return;
      if (afterResponse && terminal.getState().modal) {
        refreshAfterResponse = true;
        return;
      }
      const kind = read.view.section === "deliveries" ? "deliveries" : "decisions";
      const message = pendingChoices ? "Pending Story choices could not be loaded. Try again."
        : Number(error?.status) === 429
        ? "Too many history requests. Try again shortly."
        : `${append ? "More " : "Story "}${kind} could not be loaded. Try again.`;
      const recoverFocus = ownsRecoveryFocus(read);
      if (append) {
        showMessage(message);
        if (recoverFocus) {
          read.restore();
          mount.querySelector(LOAD_MORE)?.focus({ preventScroll: true });
        }
      } else {
        publishLane(read, { page: read.previousPage, error: message }, { preserveFocus: !recoverFocus });
        if (recoverFocus) (mount.querySelector(RETRY) ?? mount.querySelector(REFRESH))?.focus({ preventScroll: true });
      }
    } finally {
      if (pendingChoices && freshness && ownsRead(read) && freshness.isCurrent(read.sessionTicket) && !freshness.isCurrent(read.ticket)) {
        publishLane(read, { error: "Pending Story choices have changed. Check again." });
      }
      if (pending === read) pending = null;
      read.restore();
    }
  }

  function selectView(view, patch, button) {
    const next = { ...view, ...patch };
    if (chronicleLaneKey(next) === chronicleLaneKey(view)) return;
    if (next.section === "pending" && !canReadPendingStoryChoices(terminal.getState().data?.capabilities)) return;
    retire();
    const previousLane = laneOf(view);
    if (view.section === "pending") {
      next.lanes = { ...view.lanes, pending: {} };
    } else if (previousLane.loading) {
      next.lanes = { ...view.lanes, [chronicleLaneKey(view)]: { page: previousLane.page } };
    }
    button.focus({ preventScroll: true });
    const lane = laneOf(next);
    if (publish(next) && (staleDeliveryLanes.has(chronicleLaneKey(next)) || (!lane.page && !lane.error))) void readPage(next);
  }

  function invalidateDeliveryLanes() {
    staleDeliveryLanes.add("all");
    staleDeliveryLanes.add("required");
  }

  function recordingConfirmed() {
    const state = terminal.getState();
    if (!allowed(state)) return;
    invalidateDeliveryLanes();
    if (viewOf(state).section === "deliveries") {
      retire();
      refreshAfterResponse = true;
      observe(state);
    }
  }

  function publishDeliveryEligibility(view, next) {
    const active = ownerDocument.activeElement;
    const card = active?.closest(DELIVERY_CARD);
    if (!card || laneOf(view) === laneOf(next)) return publish(next);
    const focusedId = active.id;
    const cardId = card.dataset.chronicleDeliveryCard;
    return publish(next, {
      preserveFocus: false,
      beforeFocus() {
        const replacement = (focusedId && ownerDocument.getElementById(focusedId))
          || mount.querySelector(`[data-chronicle-delivery-card="${cardId}"] h3`);
        if (replacement) {
          replacement.focus({ preventScroll: true });
          replacement.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
          return;
        }
        const filter = mount.querySelector('[data-chronicle-filter][aria-pressed="true"]');
        filter?.focus({ preventScroll: true });
        filter?.scrollIntoView({ block: "nearest", behavior: "instant" });
      },
    });
  }

  function scheduleDeliveryEligibility(state) {
    if (!ineligibleDeliveries.size || state.modal || eligibilityFrame !== null) return;
    // Let the shell return focus from the Story overlay before changing its previous card.
    eligibilityFrame = ownerWindow.requestAnimationFrame(() => {
      eligibilityFrame = null;
      const state = terminal.getState();
      if (!allowed(state) || state.modal) return;
      const view = viewOf(state);
      const lanes = { ...view.lanes };
      let changed = false;
      for (const key of ["all", "required"]) {
        const lane = lanes[key];
        const page = applyChronicleDeliveryEligibility(lane?.page, key, ineligibleDeliveries);
        if (page !== lane?.page) {
          lanes[key] = { ...lane, page };
          changed = true;
        }
      }
      ineligibleDeliveries.clear();
      if (!changed) return;
      const next = { ...view, lanes };
      if (pending?.view === view) {
        pending.view = next;
        pending.previousPage = applyChronicleDeliveryEligibility(pending.previousPage, view.filter, pending.unavailable);
      }
      publishDeliveryEligibility(view, next);
    });
  }

  function deliveryEligibilityConfirmed(event) {
    const state = terminal.getState();
    const deliveryId = unavailableChronicleDeliveryReference(event.detail);
    if (!allowed(state) || !deliveryId) return;
    ineligibleDeliveries.add(deliveryId);
    pending?.unavailable.add(deliveryId);
    scheduleDeliveryEligibility(state);
  }

  function onClick(event) {
    const state = terminal.getState();
    if (!allowed(state)) return;
    const view = viewOf(state);
    const section = event.target.closest?.("[data-chronicle-section]");
    const filter = event.target.closest?.("[data-chronicle-filter]");
    const loadMore = event.target.closest?.(LOAD_MORE);
    const refresh = event.target.closest?.(`${REFRESH}, ${RETRY}`);
    if (section) selectView(view, { section: section.dataset.chronicleSection }, section);
    else if (filter) selectView(view, { filter: filter.dataset.chronicleFilter }, filter);
    else if (loadMore) void readPage(view, { button: loadMore, append: true });
    else if (refresh) {
      retire();
      if (view.section === "deliveries" && refresh.matches(REFRESH)) invalidateDeliveryLanes();
      void readPage(view, { button: refresh });
    }
  }

  function observe(state) {
    if (!allowed(state)) {
      entered = false;
      refreshAfterResponse = false;
      staleDeliveryLanes.clear();
      ineligibleDeliveries.clear();
      if (eligibilityFrame !== null) ownerWindow.cancelAnimationFrame(eligibilityFrame);
      eligibilityFrame = null;
      retire();
      return;
    }
    if (pending && pending.view !== viewOf(state)) retire();
    scheduleDeliveryEligibility(state);
    if (scheduled || (entered && (!refreshAfterResponse || state.modal))) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      const currentState = terminal.getState();
      if (!allowed(currentState) || currentState.routeLoading?.chronicle) return;
      if (!entered) {
        entered = true;
        const view = { ...INITIAL_CHRONICLE_VIEW };
        if (publish(view)) void readPage(view);
      } else if (refreshAfterResponse && !currentState.modal) {
        refreshAfterResponse = false;
        const view = viewOf(currentState);
        if (view.section === "deliveries" && !pending) void readPage(view, { afterResponse: true });
      }
    });
  }

  const deliveryEffects = installChronicleDeliveryEffects({ mount, terminal, config, api, allowed });
  const unsubscribe = terminal.subscribe(observe);
  observe(terminal.getState());
  mount.addEventListener("click", onClick);
  globalThis.addEventListener(STORY_DELIVERY_RESPONSE_RECORDED, recordingConfirmed);
  globalThis.addEventListener(STORY_DELIVERY_ELIGIBILITY_CONFIRMED, deliveryEligibilityConfirmed);
  ownerDocument.addEventListener("focusin", noteFocusMoved);
  ownerDocument.addEventListener("pointerdown", noteFocusMoved);
  return {
    destroy() {
      destroyed = true;
      mount.removeEventListener("click", onClick);
      globalThis.removeEventListener(STORY_DELIVERY_RESPONSE_RECORDED, recordingConfirmed);
      globalThis.removeEventListener(STORY_DELIVERY_ELIGIBILITY_CONFIRMED, deliveryEligibilityConfirmed);
      if (eligibilityFrame !== null) ownerWindow.cancelAnimationFrame(eligibilityFrame);
      ownerDocument.removeEventListener("focusin", noteFocusMoved);
      ownerDocument.removeEventListener("pointerdown", noteFocusMoved);
      unsubscribe();
      deliveryEffects.destroy();
      retire();
    },
  };
}
