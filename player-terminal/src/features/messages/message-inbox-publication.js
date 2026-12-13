const CREATE_PANEL = "[data-player-message-create-panel]";
const FRIENDS = "[data-player-friends]";
const FRIEND_CONTROLS = `${FRIENDS} button, ${CREATE_PANEL} [data-player-friends-load]`;
const SNAPSHOT_FIELDS = new Set(["data", "live"]);
const INBOX_FIELDS = new Set(["messages", "resourceStatus"]);
const INBOX_STATUS_FIELD = new Set(["messages"]);

function sameOutside(previous = {}, next = {}, fields) {
  const keys = new Set([...Reflect.ownKeys(previous), ...Reflect.ownKeys(next)]);
  return [...keys].every((key) => fields.has(key) ||
    (Object.hasOwn(previous, key) === Object.hasOwn(next, key) && Object.is(previous[key], next[key])));
}

function sameThreadAccess(before, after) {
  if (!Array.isArray(before?.threads) || !Array.isArray(after?.threads) || before.threads.length !== after.threads.length) return false;
  const threads = new Map(before.threads.map((thread) => [thread.id, thread]));
  return after.threads.every((thread) => {
    const previous = threads.get(thread.id);
    if (!previous || previous.rawStatus !== thread.rawStatus || previous.allowPlayerReplies !== thread.allowPlayerReplies ||
      previous.retentionUntil !== thread.retentionUntil ||
      !Array.isArray(previous.messages) || !Array.isArray(thread.messages)) return false;
    threads.delete(thread.id);
    const visible = new Set(previous.messages.filter((row) => !row.moderated).map((row) => row.id));
    return !thread.messages.some((row) => row.moderated && visible.has(row.id));
  });
}

function readyMessages(state) {
  return state.status === "ready" && state.route === "messages" && !state.modal &&
    !state.ui.mobileMenuOpen && !state.ui.notificationsOpen &&
    !state.routeLoading.messages && !state.routeErrors.messages;
}

function ordinaryInboxPublication(previous, state) {
  if (!readyMessages(previous) || !readyMessages(state) || !sameOutside(previous, state, SNAPSHOT_FIELDS)) return false;
  const before = previous.data;
  const after = state.data;
  return before && after && before.messages !== after.messages && after.resourceStatus?.messages?.state === "ready" &&
    sameOutside(before, after, INBOX_FIELDS) &&
    sameOutside(before?.resourceStatus, after.resourceStatus, INBOX_STATUS_FIELD) &&
    sameThreadAccess(before.messages, after.messages);
}

function pressedControl(target) {
  const button = target.closest?.(FRIEND_CONTROLS);
  if (button) return button.disabled || button.getAttribute("aria-disabled") === "true" ? null : button;
  const summary = target.closest?.("summary");
  const disclosure = summary?.parentElement;
  return disclosure?.matches("details") &&
    (disclosure.matches(CREATE_PANEL) || disclosure.querySelector(`:scope > ${FRIENDS}`)) ? summary : null;
}

export function createMessageInboxPublication({ mount, store, lifecycle, render, preview }) {
  const document = mount.ownerDocument;
  const win = document?.defaultView;
  let press = null;
  let timer = 0;

  function retire() {
    if (timer) win.clearTimeout(timer);
    timer = 0;
    press = null;
  }

  function finish() {
    const owner = press;
    retire();
    if (owner?.pending && lifecycle.current(owner.ticket) && readyMessages(store.getState())) render();
  }

  function begin(event) {
    if (preview || !event.isTrusted || !event.isPrimary || event.button !== 0 || !readyMessages(store.getState())) return;
    const control = pressedControl(event.target);
    if (!control || !mount.contains(control)) return;
    // A new gesture may start before the browser dispatches the previous pointer's click.
    const pending = press?.pending === true;
    retire();
    press = { id: event.pointerId, control, ticket: lifecycle.capture(), pending };
  }

  function finishAfterEvent(delay = 0) {
    if (timer) win.clearTimeout(timer);
    timer = win.setTimeout(finish, delay);
  }

  function release(event) {
    if (!press || !event.isTrusted || event.pointerId !== press.id) return;
    if (event.type === "pointercancel") return finish();
    // Leave the original node connected for the browser's subsequent click.
    finishAfterEvent(press.control.contains(event.target) && event.pointerType === "touch" ? 350 : 0);
  }

  function clicked(event) {
    if (event.isTrusted && press?.control.contains(event.target)) finishAfterEvent();
  }

  function visibilityChanged() {
    if (document.hidden) finish();
  }

  if (win) {
    mount.addEventListener("pointerdown", begin);
    mount.addEventListener("click", clicked, true);
    document.addEventListener("pointerup", release, true);
    document.addEventListener("pointercancel", release, true);
    document.addEventListener("visibilitychange", visibilityChanged);
    win.addEventListener("blur", finish);
  }
  return {
    defer(previous, state) {
      if (!press || !press.control.isConnected || !lifecycle.current(press.ticket) || !ordinaryInboxPublication(previous, state)) return false;
      press.pending = true;
      return true;
    },
    retire,
    destroy() {
      retire();
      if (!win) return;
      mount.removeEventListener("pointerdown", begin);
      mount.removeEventListener("click", clicked, true);
      document.removeEventListener("pointerup", release, true);
      document.removeEventListener("pointercancel", release, true);
      document.removeEventListener("visibilitychange", visibilityChanged);
      win.removeEventListener("blur", finish);
    },
  };
}
