const THREAD = /^thr_[0-9a-f]{32}$/u;
const MESSAGE = /^msg_[0-9a-f]{32}$/u;
const CURSOR_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u;
const PAGE_SIZE = 50;
const LOAD_BUTTON = "player-message-history-more";

function checkedCursor(value, thread) {
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const parts = value.split("|");
  const [id, time, message] = parts;
  if (parts.length !== 3 || id !== thread.id || time.length !== 27 || !CURSOR_TIME.test(time) || !MESSAGE.test(message) ||
    message !== thread.messages[0]?.id) return undefined;
  return value;
}

export function messageHistoryRowId(id) {
  return MESSAGE.test(id) ? `player-message-history-${id}` : "";
}

function moreStatus(owner) {
  if (owner.status === "loading") return "Loading earlier messages…";
  if (owner.status === "error") return "Couldn’t load earlier messages. Try again.";
  if (owner.status === "unavailable") return "This conversation is no longer available.";
  if (owner.status === "ready") return owner.cursor
    ? "Earlier messages loaded." : "You’ve reached the earliest available messages.";
  return "";
}

export function createMessageHistory({ mount, api, lifecycle, store, render, preview }) {
  let scope = null;
  let focus = null;
  let scroll = null;
  const active = (owner) => scope === owner && lifecycle.current(owner.ticket) && store.getState().route === "messages";

  function reset() {
    scope?.attempt?.abort();
    scope = null;
    focus = null;
    scroll = null;
  }

  function beforeRender(state, supported, search) {
    const detail = search?.detail;
    const threads = state.data?.messages?.threads || [];
    const thread = detail ? detail.thread : threads.find(({ id }) => id === state.ui.messageThreadId) || threads[0];
    const kind = detail ? "search" : "inbox";
    const admitted = supported && !preview && state.data.capabilities?.endpointKeys?.messageThread === true &&
      THREAD.test(thread?.id || "") && Array.isArray(thread?.messages);
    const cursor = admitted ? checkedCursor(thread.nextMessageCursor, thread) : undefined;
    const sameConversation = scope && active(scope) && scope.base.id === thread?.id && scope.kind === kind;
    const replaced = scope && (!sameConversation || scope.base !== thread);
    if (cursor === undefined || replaced) reset();
    if (cursor === undefined || (cursor === null && !scope)) return null;
    if (!scope) scope = {
      ticket: lifecycle.capture(), base: thread, kind, cursor, status: "idle", older: [],
    };
    scope.mayRead = !detail || detail.status === "ready";
    if (!scope.mayRead && scope.attempt) {
      scope.attempt.abort();
      scope.attempt = null;
      scope.status = "idle";
    }
    const document = mount.ownerDocument;
    const log = mount.querySelector("[data-player-message-history-log]");
    if ((!replaced || sameConversation) && log?.dataset.playerMessageHistoryLog === thread.id) {
      scroll = { owner: scope, top: log.scrollTop, height: log.scrollHeight, samePage: !replaced };
    }
    const node = document?.activeElement;
    if (!focus && !replaced && node?.id && node.closest("[data-player-message-history]")) focus = { owner: scope, id: node.id };
    return {
      base: thread, messages: scope.status === "unavailable" ? [] : [...scope.older, ...thread.messages],
      status: scope.status, notice: moreStatus(scope), canLoad: Boolean(scope.cursor && scope.mayRead),
    };
  }

  function afterRender() {
    const saved = focus;
    const savedScroll = scroll;
    focus = null;
    scroll = null;
    if (savedScroll && active(savedScroll.owner)) {
      const log = mount.querySelector("[data-player-message-history-log]");
      if (log) log.scrollTop = savedScroll.top +
        (savedScroll.samePage ? Math.max(0, log.scrollHeight - savedScroll.height) : 0);
    }
    const state = store.getState();
    if (!saved || !active(saved.owner) || state.modal || state.ui.mobileMenuOpen || state.ui.notificationsOpen ||
      mount.ownerDocument.activeElement !== mount.ownerDocument.body) return;
    const target = mount.querySelector(`#${CSS.escape(saved.id)}`);
    target?.focus({ preventScroll: true });
    if (saved.reveal) target?.scrollIntoView({ block: "center", behavior: "instant" });
  }

  async function load(owner, trigger) {
    if (!active(owner) || !owner.mayRead || !owner.cursor || owner.attempt) return;
    trigger.focus({ preventScroll: true });
    const cursor = owner.cursor;
    const controller = new AbortController();
    owner.attempt = controller;
    owner.status = "loading";
    render();
    const current = () => active(owner) && owner.attempt === controller && !controller.signal.aborted;
    try {
      const response = await api.request("messageThread", {
        params: { threadId: owner.base.id }, payload: { cursor, messageLimit: PAGE_SIZE },
        force: true, signal: controller.signal,
      });
      if (!current()) return;
      const thread = response?.thread;
      const rows = thread?.messages;
      if (thread?.id !== owner.base.id || !Array.isArray(rows) || rows.length > PAGE_SIZE) throw new Error("invalid history page");
      const next = checkedCursor(thread.nextMessageCursor, thread);
      const seen = new Set([...owner.older, ...owner.base.messages].map(({ id }) => id));
      if (next === undefined || next === cursor) throw new Error("invalid history cursor");
      for (const row of rows) {
        if (!MESSAGE.test(row?.id || "") || typeof row.body !== "string" || seen.has(row.id)) throw new Error("invalid history message");
        seen.add(row.id);
      }
      owner.older = [...rows, ...owner.older];
      owner.cursor = next;
      owner.status = "ready";
      if (mount.ownerDocument.activeElement?.id === LOAD_BUTTON && (rows.length || !next)) {
        const id = rows.length ? messageHistoryRowId(rows.at(-1).id) : "player-message-history-status";
        focus = { owner, id, reveal: true };
      }
    } catch (error) {
      if (!current()) return;
      const status = Number(error?.status);
      if (status === 401) return lifecycle.handleInvalidSession(error);
      owner.status = status === 404 ? "unavailable" : "error";
      if (status === 404) {
        owner.cursor = null;
        owner.older = [];
        if (mount.ownerDocument.activeElement?.id === LOAD_BUTTON) {
          focus = { owner, id: "player-message-history-status", reveal: true };
        }
      }
    } finally {
      if (current()) {
        owner.attempt = null;
        render();
      }
    }
  }

  function handleClick(event) {
    const button = event.target.closest?.("[data-player-message-history-more]");
    if (!scope || !button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    void load(scope, button);
  }

  mount.addEventListener("click", handleClick);
  return { beforeRender, afterRender, destroy() {
    reset();
    mount.removeEventListener("click", handleClick);
  } };
}
