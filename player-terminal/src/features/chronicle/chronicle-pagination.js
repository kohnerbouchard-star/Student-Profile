import { isRouteEnabled } from "../../api/capabilities.js";
import { PlayerApi } from "../../api/player-api.js";
import { dispatchInvalidSession } from "../../core/dispatch-invalid-session.js";
import { setButtonProcessing } from "../../core/dom.js";
import { updateStoreFromSnapshot } from "../../core/store.js";
import { appendChroniclePage } from "./chronicle-read-model.js";

const LOAD_MORE = "[data-chronicle-load-more]";
const MESSAGE = "[data-chronicle-pagination-message]";
const RECORD = ".player-terminal-chronicle-record";

// Appending keeps the existing controls in the same positions inside their
// containers, even when the normal shell render replaces their DOM nodes.
function captureFocusPath(mount, target) {
  if (!target || !mount.contains(target)) return null;
  const positions = [];
  for (let node = target; node !== mount; node = node.parentElement) {
    positions.unshift(Array.prototype.indexOf.call(node.parentElement.children, node));
  }
  return { positions, tag: target.tagName };
}

export function installChroniclePagination({ mount, terminal, config }) {
  const ownerDocument = mount.ownerDocument;
  const freshness = terminal.freshness;
  const api = new PlayerApi(config, { freshness, deferFreshnessSettlement: true });
  let pending = null;

  function currentView(state, read) {
    return state?.route === "chronicle" && state.status === "ready" &&
      !state.routeLoading?.chronicle && !state.routeErrors?.chronicle &&
      isRouteEnabled(state.data?.capabilities, "chronicle") &&
      state.data.storyChronicle === read.model;
  }

  function current(read) {
    if (pending !== read || read.controller.signal.aborted || !currentView(terminal.getState(), read)) return false;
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
    if (pending && !pending.button.contains(event.target)) pending.focusMoved = true;
  }

  function ownsRecoveryFocus(read) {
    const active = ownerDocument.activeElement;
    return active === read.button ||
      (read.startedFocused && !read.focusMoved && active === ownerDocument.body);
  }

  async function onClick(event) {
    const button = event.target.closest?.(LOAD_MORE);
    const state = terminal.getState();
    const model = state?.data?.storyChronicle;
    if (!button || pending || !model?.nextCursor || !currentView(state, { model })) return;
    api.setSession(config);
    // WebKit can activate a button by pointer without moving focus to it.
    button.focus({ preventScroll: true });
    const read = {
      model, button, startedFocused: ownerDocument.activeElement === button, focusMoved: false,
      controller: new AbortController(), ticket: freshness?.capture(["storyChronicle"]),
      restore: setButtonProcessing(button, "Loading decisions"),
    };
    pending = read;
    showMessage("");
    try {
      const nextPage = await api.request("storyChronicle", {
        payload: { cursor: model.nextCursor }, force: true, signal: read.controller.signal,
      });
      if (!current(read)) return;
      const merged = appendChroniclePage(model, nextPage);
      const expanded = [...mount.querySelectorAll(`${RECORD} details`)].map((detail) => detail.open);
      const recoverFocus = ownsRecoveryFocus(read);
      const retainedFocus = recoverFocus ? null : captureFocusPath(mount, ownerDocument.activeElement);
      read.model = merged;
      const published = updateStoreFromSnapshot(terminal.getState(), (currentState) => ({
        ...currentState, data: { ...currentState.data, storyChronicle: merged },
      }));
      if (!published || !current(read)) return;
      const records = mount.querySelectorAll(RECORD);
      expanded.forEach((open, index) => {
        const detail = records[index]?.querySelector("details");
        if (detail) detail.open = open;
      });
      const firstNew = records[model.choices.length]?.querySelector("h3");
      if (recoverFocus) {
        const lastHeading = records[records.length - 1]?.querySelector("h3") ?? mount.querySelector('[data-page="chronicle"] h2');
        const target = firstNew ?? lastHeading;
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: "center", inline: "nearest" });
      } else if (retainedFocus && ownerDocument.activeElement === ownerDocument.body) {
        const replacement = retainedFocus.positions.reduce((parent, position) => parent?.children[position], mount);
        if (replacement?.tagName === retainedFocus.tag) replacement.focus?.({ preventScroll: true });
      }
      showMessage(firstNew ? "More decisions loaded." : "All saved decisions are shown.");
    } catch (error) {
      if (!current(read) || dispatchInvalidSession(error, config)) return;
      const message = Number(error?.status) === 429
        ? "Too many history requests. Try again shortly."
        : "More decisions could not be loaded. Try again.";
      showMessage(message);
      if (ownsRecoveryFocus(read)) {
        read.restore();
        mount.querySelector(LOAD_MORE)?.focus({ preventScroll: true });
      }
    } finally {
      if (pending === read) pending = null;
      read.restore();
    }
  }

  const unsubscribe = terminal.subscribe((state) => {
    if (pending && !currentView(state, pending)) retire();
  });
  mount.addEventListener("click", onClick);
  ownerDocument.addEventListener("focusin", noteFocusMoved);
  ownerDocument.addEventListener("pointerdown", noteFocusMoved);
  return {
    destroy() {
      mount.removeEventListener("click", onClick);
      ownerDocument.removeEventListener("focusin", noteFocusMoved);
      ownerDocument.removeEventListener("pointerdown", noteFocusMoved);
      unsubscribe();
      retire();
    },
  };
}
