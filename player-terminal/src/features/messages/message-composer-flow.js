import { isEndpointEnabled, isRouteEnabled } from "../../api/capabilities.js";
import { createMessageFriendControls } from "./message-friend-controls.js";
import { createMessageSearch } from "./message-search-flow.js";
import { createMessageHistory } from "./message-history-flow.js";
import { createMessageInboxPublication } from "./message-inbox-publication.js";

const CREATE = "messageThreadCreate";
const REPLY = "messageSend";
const POLICY = "messagePolicy";
const POLICY_REFRESH = "[data-player-message-policy-refresh]";
const POLICY_STATUS = "[data-player-message-policy-status]";
const REPLY_REFRESH = "[data-player-message-reply-refresh]";
const THREAD_ID = /^thr_[0-9a-f]{32}$/;

export function createMessageControls({ mount, api, lifecycle, store, render, preview }) {
  let scope = null;
  let restore = null;
  const search = createMessageSearch({ mount, api, lifecycle, store, render, preview });
  const history = createMessageHistory({ mount, api, lifecycle, store, render, preview });
  const inboxPublication = createMessageInboxPublication({ mount, store, lifecycle, render, preview });
  const friends = createMessageFriendControls({
    mount, api, capture: lifecycle.capture, current: lifecycle.current,
    onRelationshipChanged: () => { if (scope) void refreshReplies(scope, true); },
  });

  const active = (owner) => scope === owner && lifecycle.current(owner.ticket) && store.getState().route === "messages";

  function reset() {
    scope?.policyRead?.abort();
    scope = null;
    restore = null;
  }

  function beforeRender(state) {
    inboxPublication.retire();
    const capabilities = state.data?.capabilities;
    const allowed = state.status === "ready" && state.route === "messages"
      && !state.routeErrors.messages && isRouteEnabled(capabilities, "messages");
    const searchView = search.beforeRender(state, allowed);
    const historyView = history.beforeRender(state, allowed, searchView);
    if (!allowed || (scope && !lifecycle.current(scope.ticket))) reset();
    const canCreate = isEndpointEnabled(capabilities, CREATE);
    const hasPolicy = canCreate && !preview && capabilities?.endpointKeys?.[POLICY] === true;
    const continuing = allowed && Boolean(scope);
    const policyAllowsNew = hasPolicy ? scope?.policy === "enabled" : scope?.notice !== "policy";
    friends.beforeRender(continuing, canCreate && policyAllowsNew, policyAllowsNew);
    if (!allowed) return null;

    if (!scope) {
      const owner = { ticket: lifecycle.capture(), policy: null, notice: "", replies: new Map(), drafts: new Map() };
      scope = owner;
    }
    if (hasPolicy && !scope.policy) {
      const owner = scope;
      owner.policy = "checking";
      queueMicrotask(() => { if (active(owner)) void checkPolicy(owner); });
    }
    if (!hasPolicy) {
      scope.policyRead?.abort();
      scope.policyRead = null;
      if (scope.notice !== "policy") scope.policy = null;
    }

    const focused = mount.ownerDocument?.activeElement;
    const policyPanel = focused?.closest("[data-player-message-create-panel]");
    if (!restore?.reveal && continuing && policyPanel && mount.contains(policyPanel)) {
      const selector = focused.matches(POLICY_REFRESH) ? POLICY_REFRESH : focused.name
        ? `[name="${CSS.escape(focused.name)}"]` : focused.matches("summary") ? "summary" : null;
      if (selector) restore = { owner: scope, selector };
    }
    const currentDraft = continuing ? mount.querySelector('form[data-endpoint="messageSend"]') : null;
    const threadId = currentDraft?.dataset.threadId;
    const saved = currentDraft?.elements.namedItem("body")?.value;
    if (THREAD_ID.test(threadId || "")) {
      if (/\bCompleted\b/i.test(currentDraft.querySelector('[type="submit"]')?.textContent || "")) scope.drafts.delete(threadId);
      else if (saved?.trim()) scope.drafts.set(threadId, saved);
    }
    for (const thread of state.data.messages?.threads || []) {
      if (thread.allowPlayerReplies === false) scope.replies.delete(thread.id);
    }
    return {
      create: !canCreate ? "unsupported" : scope.policy || "enabled",
      hasPolicy,
      notice: scope.notice,
      deniedReplies: scope.replies,
      replyDrafts: scope.drafts,
      search: searchView,
      history: historyView,
    };
  }

  function afterRender() {
    friends.afterRender();
    search.afterRender();
    history.afterRender();
    const pending = restore;
    restore = null;
    if (!pending || !active(pending.owner) || store.getState().modal || store.getState().ui.mobileMenuOpen) return;
    const document = mount.ownerDocument;
    if (document.activeElement !== document.body) return;
    const panel = mount.querySelector("[data-player-message-create-panel]");
    const replacement = panel?.querySelector(pending.selector);
    const target = replacement && !replacement.disabled ? replacement : panel?.querySelector("summary");
    target?.focus({ preventScroll: true });
    if (pending.reveal) target?.scrollIntoView?.({ block: "center", behavior: "instant" });
  }

  async function checkPolicy(owner, control = null) {
    if (!active(owner) || owner.policyRead || store.getState().data?.capabilities?.endpointKeys?.[POLICY] !== true) return;
    const document = mount.ownerDocument;
    const focused = Boolean(control && document?.activeElement === control);
    const paint = () => {
      const current = document?.activeElement;
      if (focused && (current === document?.body || current?.matches(POLICY_REFRESH))) {
        restore = { owner, selector: POLICY_REFRESH };
      }
      render();
    };
    owner.policy = "checking";
    const attempt = new AbortController();
    owner.policyRead = attempt;
    paint();
    const current = () => active(owner) && owner.policyRead === attempt && !attempt.signal.aborted;
    try {
      const result = await api.request(POLICY, { force: true, signal: attempt.signal });
      if (!current()) return;
      const enabled = result?.policy?.playerThreadsEnabled;
      owner.policy = typeof enabled === "boolean" ? (enabled ? "enabled" : "disabled") : "unavailable";
      if (owner.policy === "enabled" && owner.notice === "policy") owner.notice = "";
    } catch (error) {
      if (!current()) return;
      if (Number(error?.status) === 401) {
        lifecycle.handleInvalidSession(error);
        return;
      }
      owner.policy = "unavailable";
    } finally {
      if (current()) {
        owner.policyRead = null;
        paint();
      }
    }
  }

  async function refreshReplies(owner, readmitsReplies = false) {
    if (!active(owner)) return;
    try {
      const result = await lifecycle.refreshResources(["messages"]);
      if (!active(owner) || !readmitsReplies || result?.errors?.messages || !result?.data?.messages) return;
      for (const thread of result.data.messages.threads || []) {
        if (thread.rawStatus === "active" && thread.allowPlayerReplies === true) owner.replies.delete(thread.id);
      }
      render();
    } catch { /* The current scope retains its own history and reply guard. */ }
  }

  function onRejected(owner, endpoint, payload, params, error, failureFocus) {
    if (!active(owner)) return false;
    const code = String(error?.code || "").toUpperCase();
    if (endpoint === CREATE && code === "PLAYER_MESSAGE_THREADS_DISABLED") {
      owner.policyRead?.abort();
      owner.policyRead = null;
      owner.policy = "disabled";
      owner.notice = "policy";
    } else if (endpoint === CREATE && code === "PLAYER_MESSAGE_FRIENDSHIP_REQUIRED") {
      owner.notice = "friend";
      friends.retireRecipient(payload.recipientPlayerId);
    } else if (endpoint === REPLY && THREAD_ID.test(params.threadId || "") &&
      ["PLAYER_MESSAGE_FRIENDSHIP_REQUIRED", "PLAYER_MESSAGE_THREAD_LOCKED"].includes(code)) {
      owner.replies.set(params.threadId, code);
      void refreshReplies(owner);
      void search.reloadSelected(params.threadId);
    } else return false;
    if (endpoint === CREATE && failureFocus()) restore = { owner, selector: POLICY_STATUS, reveal: true };
    render();
    return true;
  }

  function executeEndpoint(endpoint, payload, params, button) {
    if (endpoint !== CREATE && endpoint !== REPLY) return lifecycle.executeEndpoint(endpoint, payload, params, button);
    const owner = scope;
    if (!owner || !active(owner)) return null;
    if (endpoint === CREATE && (owner.policy && owner.policy !== "enabled" || owner.notice === "policy")) return null;
    if (endpoint === REPLY && owner.replies.has(params.threadId)) return null;
    if (endpoint === CREATE && owner.notice === "friend") owner.notice = "";
    const document = mount.ownerDocument;
    const before = document?.activeElement;
    const ownedFocus = before === document?.body || button?.form?.contains(before);
    const failureFocus = () => ownedFocus &&
      [before, button, document?.body].includes(document?.activeElement);
    const operation = lifecycle.executeEndpoint(endpoint, payload, params, button, {
      onRejected: (error) => onRejected(owner, endpoint, payload, params, error, failureFocus),
    });
    return endpoint === REPLY ? operation.then((result) => {
      if (result?.threadId === params.threadId && active(owner)) void search.reloadSelected(params.threadId);
      return result;
    }) : operation;
  }

  function handleClick(event) {
    if (!scope) return;
    const policyButton = event.target.closest?.(POLICY_REFRESH);
    if (policyButton) void checkPolicy(scope, policyButton);
    const replyRefresh = event.target.closest?.(REPLY_REFRESH);
    if (replyRefresh) {
      const owner = scope;
      const id = replyRefresh.closest("[data-player-message-conversation]")?.dataset.playerMessageConversation;
      const selectedRead = search.reloadSelected(id, {
        trigger: replyRefresh,
        onReady: (thread) => {
          if (active(owner) && thread.rawStatus === "active" && thread.allowPlayerReplies === true) owner.replies.delete(id);
        },
      });
      if (!selectedRead) void refreshReplies(owner, true);
    }
  }

  function handleInput(event) {
    if (scope && event.target.matches?.('form[data-endpoint="messageSend"] textarea[name="body"]')) {
      const threadId = event.target.form?.dataset.threadId;
      if (THREAD_ID.test(threadId || "") && !event.target.value.trim()) scope.drafts.delete(threadId);
    }
  }

  mount.addEventListener("click", handleClick);
  mount.addEventListener("input", handleInput);
  return { beforeRender, afterRender, executeEndpoint, deferInboxPublication: inboxPublication.defer, destroy() {
    reset();
    friends.destroy();
    search.destroy();
    history.destroy();
    inboxPublication.destroy();
    mount.removeEventListener("click", handleClick);
    mount.removeEventListener("input", handleInput);
  } };
}
