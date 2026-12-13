import { isActionEnabled } from "../../api/capabilities.js";

const THREAD_ID = /^thr_[0-9a-f]{32}$/;
const CURSOR = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z\|thr_[0-9a-f]{32}$/;
const UNSAFE_QUERY = /[\u0000-\u001F\u007F]/;
const PAGE_SIZE = 20;
const SEARCH_INPUT = "player-message-search-input";
const MORE = "player-message-search-more";
const DETAIL_TITLE = "player-message-search-detail-title";
const OWN_WORKSPACE = "[data-player-message-search-workspace], [data-player-message-search-detail]";

function isThread(thread) {
  return THREAD_ID.test(thread?.id || "") && typeof thread?.title === "string" && thread.title.trim().length > 0;
}

function readPage(result, query, previousCursor) {
  const rows = result?.threads;
  const next = result?.nextCursor;
  if (result?.query !== query || !Array.isArray(rows) || rows.length > PAGE_SIZE || !rows.every(isThread) ||
    (next !== "" && next !== null && (typeof next !== "string" || !CURSOR.test(next) ||
      next === previousCursor || rows.at(-1)?.id !== next.split("|")[1]))) return null;
  return { rows, cursor: next || "" };
}

function readExactThread(result, id) {
  const thread = result?.thread;
  if (!isThread(thread) || thread.id !== id || !Array.isArray(thread.messages) || thread.messages.length > 100 ||
    !["active", "disabled", "closed"].includes(thread.rawStatus) || typeof thread.allowPlayerReplies !== "boolean") return null;
  return thread;
}

export function messageSearchResultId(threadId) {
  return `player-message-search-result-${threadId}`;
}

export function createMessageSearch({ mount, api, store, lifecycle, render, preview }) {
  let scope = null;
  let focus = null;
  const active = (owner) => scope === owner && lifecycle.current(owner.ticket) && store.getState().route === "messages";

  function retireDetail(owner) {
    owner.detail?.controller?.abort();
    owner.detail = null;
  }

  function reset() {
    scope?.attempt?.abort();
    if (scope) retireDetail(scope);
    scope = null;
    focus = null;
  }

  function beforeRender(state, allowed) {
    const capabilities = state.data?.capabilities;
    const admitted = allowed && !preview && isActionEnabled(capabilities, "messageSearch") &&
      capabilities?.endpointKeys?.messageSearch === true;
    if (!admitted || (scope && !lifecycle.current(scope.ticket))) reset();
    if (!admitted) return null;
    if (!scope) scope = {
      ticket: lifecycle.capture(), input: "", query: "", status: "idle", rows: [], cursor: "", detail: null,
    };
    const canOpen = capabilities.endpointKeys.messageThread === true;
    if (!canOpen) retireDetail(scope);

    const node = mount.ownerDocument?.activeElement;
    if (!focus && node?.id && node.closest(OWN_WORKSPACE) && !node.closest("[data-player-message-history]")) {
      const selection = node.id === SEARCH_INPUT ? [node.selectionStart, node.selectionEnd] : null;
      focus = { owner: scope, id: node.id, selection };
    }
    return {
      ...scope,
      canOpen,
    };
  }

  function afterRender() {
    const saved = focus;
    focus = null;
    if (!saved || !active(saved.owner) || store.getState().modal || store.getState().ui.mobileMenuOpen ||
      store.getState().ui.notificationsOpen || mount.ownerDocument.activeElement !== mount.ownerDocument.body) return;
    const target = mount.querySelector(`#${CSS.escape(saved.id)}`) ||
      (saved.id.startsWith("player-message-search-result-") ? mount.querySelector(`#${SEARCH_INPUT}`) : null);
    target?.focus({ preventScroll: true });
    if (saved.selection && target?.setSelectionRange) target.setSelectionRange(...saved.selection);
    if (saved.reveal) target?.scrollIntoView?.({ block: saved.reveal, behavior: "instant" });
  }

  function focusIfOwned(owner, trigger, id, reveal = null) {
    const document = mount.ownerDocument;
    if (trigger && (document.activeElement === trigger || document.activeElement === document.body)) {
      focus = { owner, id, reveal };
    }
  }

  async function loadSearch(owner, more = false) {
    if (!active(owner) || (more && (!owner.cursor || owner.attempt))) return;
    owner.attempt?.abort();
    const input = owner.input.trim();
    if (!more && (!input || input.length > 100 || UNSAFE_QUERY.test(input))) {
      owner.attempt = null;
      owner.status = "invalid";
      owner.rows = [];
      owner.cursor = "";
      retireDetail(owner);
      render();
      return;
    }
    if (!more) {
      owner.query = input;
      owner.rows = [];
      owner.cursor = "";
      retireDetail(owner);
    }
    const query = owner.query;
    const cursor = owner.cursor;
    const controller = new AbortController();
    owner.attempt = controller;
    owner.status = more ? "paging" : "loading";
    render();
    const current = () => active(owner) && owner.attempt === controller && !controller.signal.aborted;
    try {
      const result = await api.request("messageSearch", {
        payload: { query, threadLimit: PAGE_SIZE, messageLimit: 1, ...(more ? { cursor } : {}) },
        force: true, signal: controller.signal,
      });
      if (!current()) return;
      const page = readPage(result, query, cursor);
      if (!page) throw new Error("invalid search page");
      const existing = new Set(owner.rows.map(({ id }) => id));
      const appended = page.rows.filter(({ id }) => {
        if (existing.has(id)) return false;
        existing.add(id);
        return true;
      });
      owner.rows = [...owner.rows, ...appended];
      owner.cursor = page.cursor;
      owner.status = "ready";
      if (more && mount.ownerDocument.activeElement?.id === MORE && !page.cursor) {
        focus = { owner, id: appended.length ? messageSearchResultId(appended[0].id) : SEARCH_INPUT };
      }
    } catch (error) {
      if (!current()) return;
      if (Number(error?.status) === 401) return lifecycle.handleInvalidSession(error);
      owner.status = more ? "page-error" : "error";
    } finally {
      if (current()) {
        owner.attempt = null;
        render();
      }
    }
  }

  async function openThread(owner, id, { trigger = null, onReady } = {}) {
    if (!active(owner) || !owner.rows.some((item) => item.id === id) ||
      store.getState().data.capabilities?.endpointKeys?.messageThread !== true) return;
    const old = owner.detail;
    old?.controller?.abort();
    const controller = new AbortController();
    const detail = { id, controller, status: "loading", thread: old?.id === id ? old.thread : null };
    owner.detail = detail;
    focusIfOwned(owner, trigger, DETAIL_TITLE, "start");
    render();
    const current = () => active(owner) && owner.detail === detail && !controller.signal.aborted;
    try {
      const result = await api.request("messageThread", {
        params: { threadId: id }, force: true, signal: controller.signal,
      });
      if (!current()) return;
      const thread = readExactThread(result, id);
      if (!thread) throw new Error("invalid selected conversation");
      detail.thread = thread;
      detail.status = "ready";
      onReady?.(thread);
    } catch (error) {
      if (!current()) return;
      if (Number(error?.status) === 401) return lifecycle.handleInvalidSession(error);
      if (Number(error?.status) === 404) {
        detail.status = "missing";
        detail.thread = null;
      } else detail.status = "error";
    } finally {
      if (current()) {
        detail.controller = null;
        render();
      }
    }
  }

  function handleInput(event) {
    if (scope && event.target.id === SEARCH_INPUT) scope.input = event.target.value;
  }

  function handleSubmit(event) {
    if (!scope || !event.target.matches?.("[data-player-message-search-form]")) return;
    event.preventDefault();
    scope.input = event.target.elements.namedItem("q").value;
    void loadSearch(scope);
  }

  function handleClick(event) {
    const owner = scope;
    if (!owner) return;
    if (event.target.closest?.("[data-player-message-thread]")) {
      retireDetail(owner);
      return;
    }
    const target = event.target.closest?.("[data-player-message-search-action], [data-player-message-search-thread]");
    if (!target) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // WebKit pointer activation need not focus a button before replacing its view.
    target.focus({ preventScroll: true });
    const id = target.dataset.playerMessageSearchThread;
    if (id) {
      void openThread(owner, id, { trigger: target });
      return;
    }
    switch (target.dataset.playerMessageSearchAction) {
      case "more": void loadSearch(owner, true); break;
      case "retry": void loadSearch(owner); break;
      case "retry-thread": if (owner.detail) void openThread(owner, owner.detail.id, { trigger: target }); break;
      case "back":
        if (!owner.detail) break;
        focusIfOwned(owner, target, messageSearchResultId(owner.detail.id), "center");
        retireDetail(owner);
        render();
        break;
      case "clear":
        owner.attempt?.abort();
        Object.assign(owner, { attempt: null, input: "", query: "", status: "idle", rows: [], cursor: "" });
        retireDetail(owner);
        focusIfOwned(owner, target, SEARCH_INPUT);
        render();
        break;
    }
  }

  mount.addEventListener("input", handleInput);
  mount.addEventListener("submit", handleSubmit);
  mount.addEventListener("click", handleClick);
  return {
    beforeRender,
    afterRender,
    reloadSelected(id, options) { if (scope && id && scope.detail?.id === id) return openThread(scope, id, options); },
    destroy() {
      reset();
      mount.removeEventListener("input", handleInput);
      mount.removeEventListener("submit", handleSubmit);
      mount.removeEventListener("click", handleClick);
    },
  };
}
