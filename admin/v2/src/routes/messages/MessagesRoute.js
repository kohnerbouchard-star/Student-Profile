import {
  AdminConfirmDialog,
  AdminDisclosure,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminIcon,
  AdminPageFrame,
  AdminStaleState,
} from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { ADMIN_DATA_STATES } from "../../core/data-state.js";
import { MessagesHistoryView } from "./MessagesHistoryView.js";
import { MessagesSkeleton } from "./MessagesSkeleton.js";
import { MessagesResultsView } from "./MessagesResultsView.js";
import { displayTime, participantSummary, replyStatus, statusBadge, titleCase } from "./MessagesReadPanels.js";

function button({ label, icon, quiet = false, tone = null, disabled = false, onClick }) {
  const element = createElement("button", {
    className: `admin-button${quiet ? " admin-button--quiet" : ""}`,
    attrs: { type: "button", disabled },
    dataset: { tone },
    children: [icon ? AdminIcon({ name: icon, size: 17 }) : null, label],
  });
  element.addEventListener("click", onClick);
  return element;
}

function reasonField(label, hint) {
  const field = AdminField({
    name: "moderationReason",
    label,
    type: "textarea",
    hint,
    placeholder: "Document the moderation reason",
    autocomplete: "off",
  });
  field.control.maxLength = 1000;
  field.control.rows = 2;
  return field;
}

function messageCard({ thread, message, onRequestAction, review, disabled = false }) {
  const action = message.hidden ? "unhide" : "hide";
  const restrictive = action === "hide";
  const isMatch = !disabled && message.id === thread.messageMatch?.messageId;
  const body = createElement("p", {
    className: "admin-messages-route__body",
    text: message.body || "Message body unavailable.",
    attrs: { tabindex: isMatch ? "-1" : null },
  });
  if (isMatch) {
    review.matchTargets.set(thread.id, body);
    review.track(thread.id, "matching-target", body);
  }
  const card = createElement("article", {
    className: "admin-messages-route__message",
    dataset: { hidden: message.hidden },
    children: [
      createElement("header", {
        className: "admin-messages-route__message-heading",
        children: [
          createElement("div", {
            children: [
              createElement("strong", { text: message.senderName }),
              message.senderType ? createElement("span", { text: titleCase(message.senderType) }) : null,
            ],
          }),
          createElement("time", {
            attrs: { datetime: message.createdAt || null },
            text: displayTime(message.createdAt),
          }),
        ],
      }),
      body,
      message.hidden ? createElement("p", {
        className: "admin-messages-route__moderation-note",
        children: [
          AdminIcon({ name: "warning", size: 16 }),
          message.hiddenReason || "This message is hidden by moderation.",
        ],
      }) : null,
      createElement("div", {
        className: "admin-messages-route__message-actions",
        children: review.track(thread.id, message.id, button({
          label: message.hidden ? "Restore message" : "Hide message",
          icon: message.hidden ? "success" : "warning",
          quiet: true,
          disabled,
          tone: restrictive ? "danger" : null,
          onClick(event) {
            onRequestAction({
              kind: "message",
              thread,
              message,
              action,
              requireReason: restrictive,
              reasonLabel: "Message moderation reason",
              opener: event.currentTarget,
            });
          },
        })),
      }),
    ],
  });
  return card;
}

function messageList({ thread, onRequestAction, review }) {
  const list = createElement("div", { className: "admin-messages-route__message-list" });
  const history = MessagesHistoryView({
    thread,
    history: review.history,
    review,
    button,
    renderMessage: (message, disabled) => messageCard({ thread, message, onRequestAction, review, disabled }),
  });
  if (history) list.append(history);
  if (!thread.messages.length) {
    list.append(AdminEmptyState({
      title: "No messages in this conversation",
      message: "The authoritative thread currently contains no message records.",
      compact: true,
    }));
  } else {
    thread.messages.forEach((message) => list.append(messageCard({ thread, message, onRequestAction, review })));
  }
  const disclosure = AdminDisclosure({
    className: "admin-messages-route__messages",
    open: review.openThreads.has(thread.id),
    label: [
      createElement("strong", {
        text: history ? `${thread.messages.length.toLocaleString()} recent messages`
          : `${thread.messages.length.toLocaleString()} message${thread.messages.length === 1 ? "" : "s"}`,
      }),
      createElement("span", { text: "Review conversation" }),
    ],
    content: list,
  });
  review.disclosures.set(thread.id, disclosure);
  review.track(thread.id, "conversation", disclosure.children[0]);
  return disclosure;
}

function threadCard({ thread, onRequestAction, review }) {
  const statusAction = thread.status === "active" ? "disable" : thread.status === "disabled" ? "enable" : "";

  const actions = createElement("div", { className: "admin-messages-route__thread-actions" });
  const match = thread.messageMatch;
  if (match && (!match.before || (review.history && !review.history.isMatchUnavailable(thread)))) {
    actions.append(review.track(thread.id, "matching-open", button({
      label: "Open matching message",
      icon: "search",
      quiet: true,
      onClick() {
        const disclosure = review.disclosures.get(thread.id);
        if (!disclosure) return;
        disclosure.open = true;
        if (match.before) void review.history.openMatch(thread);
        else review.matchTargets.get(thread.id)?.focus();
      },
    })));
  }
  if (statusAction) {
    actions.append(review.track(thread.id, "status", button({
      label: statusAction === "enable" ? "Enable conversation" : "Disable conversation",
      icon: statusAction === "enable" ? "success" : "warning",
      quiet: true,
      tone: statusAction === "disable" ? "danger" : null,
      onClick(event) {
        onRequestAction({
          kind: "thread",
          thread,
          action: statusAction,
          requireReason: statusAction === "disable",
          reasonLabel: "Conversation moderation reason",
          opener: event.currentTarget,
        });
      },
    })));
  }
  if (thread.status !== "closed") {
    actions.append(review.track(thread.id, "close", button({
      label: "Close conversation",
      icon: "warning",
      quiet: true,
      tone: "danger",
      onClick(event) {
        onRequestAction({ kind: "thread", thread, action: "close", requireReason: true, reasonLabel: "Conversation close reason", opener: event.currentTarget });
      },
    })));
  }
  if (thread.expired) {
    actions.append(review.track(thread.id, "retention", button({
      label: "Delete expired content",
      icon: "warning",
      quiet: true,
      tone: "danger",
      onClick(event) {
        onRequestAction({ kind: "retention", thread, action: "delete", requireReason: true, reasonLabel: "Retention deletion reason", opener: event.currentTarget });
      },
    })));
  }

  return createElement("article", {
    className: "admin-messages-route__thread",
    children: [
      createElement("header", {
        className: "admin-messages-route__thread-heading",
        children: [
          createElement("div", {
            children: [
              createElement("span", { className: "admin-messages-route__type", text: titleCase(thread.type) }),
              createElement("h2", { text: thread.title }),
            ],
          }),
          statusBadge(thread.status),
        ],
      }),
      participantSummary(thread),
      createElement("dl", {
        className: "admin-messages-route__metadata",
        children: [
          createElement("div", { children: [createElement("dt", { text: "Created" }), createElement("dd", { text: displayTime(thread.createdAt) })] }),
          createElement("div", { children: [createElement("dt", { text: "Updated" }), createElement("dd", { text: displayTime(thread.updatedAt) })] }),
          createElement("div", { children: [createElement("dt", { text: "Retention" }), createElement("dd", { text: `${displayTime(thread.retentionUntil)}${thread.expired ? " · expired" : ""}` })] }),
          createElement("div", { children: [createElement("dt", { text: "Replies" }), createElement("dd", { text: replyStatus(thread) })] }),
        ],
      }),
      thread.contractKey ? createElement("p", {
        className: "admin-messages-route__contract",
        children: [createElement("strong", { text: "Contract context" }), thread.contractKey],
      }) : null,
      thread.moderationReason ? createElement("p", {
        className: "admin-messages-route__moderation-note",
        children: [AdminIcon({ name: "warning", size: 16 }), thread.moderationReason],
      }) : null,
      actions,
      messageList({ thread, onRequestAction, review }),
    ],
  });
}

export function MessagesRoute({
  state,
  policyPanel = null,
  history = null,
  filters = { query: "", status: "all", limit: 25, offset: 0 },
  showingPreviousResults = false,
  onApplyFilters = async () => {},
  onPage = async () => {},
  onRefresh = async () => {},
  onModerateThread = async () => ({ ok: false }),
  onModerateMessage = async () => ({ ok: false }),
  onDeleteExpiredThread = async () => ({ ok: false }),
  reviewPosition = null,
  unavailableTargets = new Set(),
} = {}) {
  let destroyed = false;
  let pendingAction = null;
  let confirmDialog = null;
  let reason = null;
  const controlsByElement = new Map();
  const review = {
    openThreads: reviewPosition?.openThreads || new Set(),
    disclosures: new Map(),
    matchTargets: new Map(),
    history,
    refreshSearch: showingPreviousResults ? null : onRefresh,
    searchRefreshing: state.status === ADMIN_DATA_STATES.REFRESHING,
    track(threadId, actionKey, element) {
      controlsByElement.set(element, { threadId, actionKey });
      disableUnavailableAction(element, { threadId, actionKey });
      return element;
    },
  };

  function disableUnavailableAction(element, { threadId, actionKey }) {
    if (actionKey !== "conversation" && (unavailableTargets.has(threadId) || unavailableTargets.has(actionKey))) {
      element.disabled = true;
    }
  }

  function ensureConfirmDialog() {
    if (confirmDialog) return confirmDialog;
    confirmDialog = AdminConfirmDialog({
      title: "Confirm moderation action",
      message: "Apply this moderation action?",
      detail: "The authoritative messaging service will record this change for the current game.",
      confirmLabel: "Apply action",
      failureMessage: "The moderation action could not be completed. Review the current thread state and try again.",
      async onConfirm() {
        if (!pendingAction) return false;
        const moderationReason = reason?.getValue().trim() || "";
        if (pendingAction.requireReason && !moderationReason) {
          reason.setError("Enter a specific reason for this moderation action.");
          reason.focus();
          return false;
        }
        reason?.setError("");
        const { kind, thread, message, action } = pendingAction;
        const result = kind === "message"
          ? await onModerateMessage(thread, message, action, moderationReason)
          : kind === "retention"
            ? await onDeleteExpiredThread(thread, moderationReason)
            : await onModerateThread(thread, action, moderationReason);
        if (result?.targetUnavailable) {
          for (const [element, target] of controlsByElement) disableUnavailableAction(element, target);
          confirmDialog?.close("target-unavailable");
          if (!destroyed) refreshButton.focus();
          return false;
        }
        if (result?.ok !== true) throw new Error("MESSAGES_MODERATION_FAILED");
        return true;
      },
    });
    confirmDialog.element.classList.add("admin-messages-confirm-dialog");
    return confirmDialog;
  }

  function requestAction(action) {
    pendingAction = action;
    const dialog = ensureConfirmDialog();
    reason = action.requireReason ? reasonField(
      action.reasonLabel || "Moderation reason",
      "Required for this action and recorded in the moderation history.",
    ) : null;
    dialog.setContent(reason?.element || null);
    dialog.setTone(action.requireReason && !["unhide", "enable"].includes(action.action) ? "danger" : "neutral");
    const subject = action.kind === "message" ? "this message" : action.thread.title;
    const verb = action.kind === "retention"
      ? "delete expired retained content for"
      : action.action === "unhide"
        ? "restore"
        : action.action === "enable"
          ? "enable"
          : action.action;
    dialog.setMessage(`${titleCase(verb)} ${subject}?`);
    dialog.setDetail(action.requireReason
      ? "Enter the reason below, then review the action before applying it."
      : "This action will be recorded in the game moderation history.");
    void dialog.open(action.opener).then(() => {
      pendingAction = null;
      reason = null;
      dialog.setContent(null);
    });
  }

  const refreshButton = button({
    label: state.status === ADMIN_DATA_STATES.REFRESHING ? "Refreshing…" : "Refresh",
    icon: "refresh",
    quiet: true,
    disabled: state.status === ADMIN_DATA_STATES.REFRESHING,
    onClick: onRefresh,
  });
  const route = createElement("div", {
    className: "admin-messages-route",
    dataset: { adminV2State: state.status },
    attrs: { "aria-busy": [ADMIN_DATA_STATES.INITIAL_LOADING, ADMIN_DATA_STATES.REFRESHING].includes(state.status) ? "true" : null },
  });
  const focusTargets = new Map([["refresh", refreshButton]]);

  if (state.status === ADMIN_DATA_STATES.INITIAL_LOADING) {
    route.append(MessagesSkeleton());
  } else if (state.status === ADMIN_DATA_STATES.FAILED) {
    route.append(AdminErrorState({
      title: "Messages moderation could not be loaded",
      message: state.error?.userMessage,
      requestId: state.error?.requestId,
      retryAfterSeconds: state.error?.retryAfterSeconds,
      retry: state.error?.retryable ? { label: "Retry Messages", onClick: onRefresh } : null,
    }));
  } else if (state.data) {
    const results = MessagesResultsView({
      model: state.data,
      filters,
      showingPreviousResults,
      onApplyFilters,
      onPage,
      renderThread: (thread) => threadCard({ thread, onRequestAction: requestAction, review }),
      button,
    });
    results.focusTargets.forEach((element, key) => focusTargets.set(key, element));
    if (state.status === ADMIN_DATA_STATES.STALE) {
      const staleResults = AdminStaleState({
        message: showingPreviousResults
          ? "The requested results didn’t load. You can retry or review the last loaded results."
          : state.error?.userMessage || "Showing the last successful messaging snapshot while the service recovers.",
        retry: { label: showingPreviousResults ? "Retry requested results" : "Retry", onClick: onRefresh },
        content: results.element,
      });
      focusTargets.set("retry", staleResults.querySelector?.(".admin-stale-state__banner button"));
      route.append(staleResults);
    } else {
      if (state.status === ADMIN_DATA_STATES.REFRESHING) {
        const progress = createElement("div", {
          className: "admin-messages-route__refresh-state",
          attrs: { role: "status", tabindex: "-1" },
          children: [AdminIcon({ name: "refresh", size: 17 }), showingPreviousResults
            ? "Loading the requested results…"
            : "Refreshing conversations…"],
        });
        focusTargets.set("progress", progress);
        route.append(progress);
      }
      route.append(results.element);
    }
  }

  if (policyPanel) route.append(policyPanel);

  const pageFrame = AdminPageFrame({
    eyebrow: "Game communications",
    title: "Messages Moderation",
    description: "Review conversations and moderate messages in this class.",
    actions: [refreshButton],
    content: route,
  });

  if (reviewPosition?.focus) {
    const { threadId, actionKey } = reviewPosition.focus;
    const entries = [...controlsByElement];
    const findControl = (action) => entries.find(([element, key]) =>
      !element.disabled && key.threadId === threadId && key.actionKey === action)?.[0];
    const matchFocus = actionKey.startsWith("matching-")
      ? findControl("matching-target") || findControl("matching-retry") || findControl("matching-progress")
        || findControl("matching-open")
      : null;
    const target = matchFocus || findControl(actionKey) || findControl("history")
      || review.disclosures.get(threadId)?.children[0]
      || refreshButton;
    queueMicrotask(() => {
      if (target.isConnected) target.focus();
    });
  } else if (reviewPosition?.listFocus) {
    const key = reviewPosition.listFocus;
    const original = focusTargets.get(key);
    const previousPageControl = key === "previous" || key === "next";
    const retry = showingPreviousResults ? focusTargets.get("retry") : null;
    const target = retry || (original?.disabled ? null : original)
      || focusTargets.get(previousPageControl ? "page" : "progress")
      || focusTargets.get("search");
    queueMicrotask(() => {
      if (target?.isConnected) target.focus();
    });
  }

  return {
    ...pageFrame,
    captureReviewPosition() {
      const active = route.ownerDocument?.activeElement;
      const focusedControl = active && [...focusTargets].find(([, element]) => element === active)?.[0];
      const previousControl = reviewPosition?.listFocus;
      const paging = previousControl === "previous" || previousControl === "next";
      return {
        openThreads: new Set([...review.disclosures].filter(([, disclosure]) => disclosure.open).map(([threadId]) => threadId)),
        focus: controlsByElement.get(active),
        listFocus: focusedControl === "page" && showingPreviousResults && paging ? previousControl : focusedControl,
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      pendingAction = null;
      confirmDialog?.destroy();
      confirmDialog = null;
    },
  };
}
