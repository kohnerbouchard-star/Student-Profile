import { AdminEmptyState, AdminErrorState, AdminStaleState } from "../../components/index.js";
import { createElement, createId } from "../../components/dom.js";
import { ADMIN_DATA_STATES } from "../../core/data-state.js";
import { formatAdminDateTime } from "../../core/date-time.js";

export function notificationCountDetail(state, count) {
  return state.status === ADMIN_DATA_STATES.INITIAL_LOADING ? "Checking notifications…"
    : state.status === ADMIN_DATA_STATES.REFRESHING ? "Refreshing notifications…"
    : state.status === ADMIN_DATA_STATES.STALE ? "Last confirmed notification count"
    : state.data?.notificationImplementationStatus === "not_configured" ? "Unavailable here"
    : count === null ? "Notifications unavailable" : "Class notifications";
}

function unavailable(model, error, onRetry) {
  if (model?.notificationImplementationStatus === "not_configured") {
    return AdminEmptyState({
      title: "Notifications aren’t available here",
      message: "Check the class pages you have access to for updates.",
      unavailable: true,
      compact: true,
    });
  }
  return AdminErrorState({
    title: "We couldn’t load notifications",
    message: error?.userMessage || "We couldn’t check this class for updates.",
    requestId: error?.requestId,
    retryAfterSeconds: error?.retryAfterSeconds,
    compact: true,
    retry: error?.retryable ? { label: "Retry notifications", onClick: onRetry } : null,
  });
}

function loanReviewAction(notice, onReviewLoan, submittedAtId, position, total) {
  if (!notice.applicationId || typeof onReviewLoan !== "function") return null;
  const label = "Review loan application";
  const action = createElement("button", {
    className: "admin-button admin-button--quiet",
    attrs: {
      type: "button",
      "aria-label": total > 1 ? `${label}, notification ${position} of ${total}` : null,
      "aria-describedby": submittedAtId,
    },
    dataset: { loanReview: notice.applicationId },
    text: label,
  });
  action.addEventListener("click", () => onReviewLoan(notice.applicationId));
  return action;
}

function noticeList(model, summary, onReviewLoan, onRetry) {
  const { notifications: notices, notificationCount: total } = model;
  if (!notices.length && total > 0) {
    return AdminErrorState({
      title: "Notification details unavailable",
      message: `This class has ${total} ${total === 1 ? "notification" : "notifications"}. We couldn’t load the details.`,
      compact: true,
      retry: { label: "Retry notifications", onClick: onRetry },
    });
  }
  if (!notices.length) {
    return AdminEmptyState({
      title: summary ? "No administrator alerts" : "No administrator notifications",
      message: "This class had no notifications at the last check.",
      compact: true,
    });
  }
  const rows = summary ? notices.slice(0, 5) : notices;
  const more = summary && notices.length > rows.length ? " Open Notifications to see more."
    : total > rows.length && onReviewLoan && rows.every((notice) => notice.applicationId)
      ? " Open Loans to check the review queue." : "";
  const count = total > rows.length ? `Showing ${rows.length} of ${total} notifications.${more}`
    : `${rows.length} ${rows.length === 1 ? "notification" : "notifications"}`;
  const list = createElement("div", {
    className: summary ? "admin-overview-route__notice-list" : "admin-u-stack",
    children: [createElement("p", { attrs: { role: "status" }, text: count })],
  });
  rows.forEach((notice, index) => {
    const recordedAt = new Date(notice.createdAt || "");
    const createdAt = Number.isFinite(recordedAt.getTime())
      ? formatAdminDateTime(recordedAt, { seconds: true })
      : "";
    const submittedAtId = notice.applicationId && createdAt ? createId("admin-loan-submitted-at") : null;
    const time = createdAt ? createElement("time", {
      attrs: { id: submittedAtId, datetime: notice.createdAt },
      text: submittedAtId ? "Submitted " + createdAt : createdAt,
    }) : null;
    const priority = summary && notice.priority ? notice.priority.replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase()) : null;
    list.append(createElement("article", {
      className: "admin-overview-route__notice",
      children: [
        createElement("strong", { text: notice.title || notice.label || "Administrator notice" }),
        notice.message || notice.description
          ? createElement("p", { text: notice.message || notice.description })
          : null,
        time || priority ? createElement("small", {
          children: [priority, priority && time ? " · " : null, time],
        }) : null,
        loanReviewAction(notice, onReviewLoan, submittedAtId, index + 1, total),
      ],
    }));
  });
  return list;
}

/** Keeps the Overview panel and shell drawer on the same notification snapshot. */
export function OverviewNotifications({ state, onRetry, onReviewLoan, summary = false } = {}) {
  const status = createElement("div", { attrs: { hidden: true } });
  const body = createElement("div");
  const element = createElement("div", { className: "admin-u-stack", attrs: { tabindex: -1 }, children: [status, body] });
  let rendered;
  let staleError = null;

  function update(nextState) {
    const { data, error, status: phase } = nextState;
    const loading = phase === ADMIN_DATA_STATES.INITIAL_LOADING;
    element.setAttribute("aria-busy", String(loading || phase === ADMIN_DATA_STATES.REFRESHING));
    const active = element.ownerDocument.activeElement;
    const focused = element.contains(active) ? active : null;

    const nextStaleError = phase === ADMIN_DATA_STATES.STALE ? error : null;
    if (nextStaleError !== staleError) {
      staleError = nextStaleError;
      status.hidden = !staleError;
      status.replaceChildren(...(staleError ? [AdminStaleState({
        message: "We couldn’t refresh notifications. Showing the last update.",
        retry: staleError.retryable && !(data?.notificationCount > 0 && !data.notifications?.length)
          ? { label: "Retry notifications", onClick: onRetry } : null,
      })] : []));
      // The drawer can reopen scrolled to an old row. Reveal the warning
      // while the header has focus, without moving a teacher editing the list.
      if (staleError && !summary && !focused && element.closest("[data-drawer-panel]")?.contains(active)) {
        status.scrollIntoView({ block: "start", behavior: "instant" });
      }
    }

    const listError = data?.notifications ? null : error;
    if (!rendered || rendered.data !== data || rendered.error !== listError || rendered.loading !== loading) {
      rendered = { data, error: listError, loading };
      let content;
      if (loading) content = createElement("p", { attrs: { role: "status" }, text: "Loading notifications…" });
      else if (data?.notifications) content = noticeList(data, summary, onReviewLoan, onRetry);
      else content = unavailable(data, error, onRetry);
      body.replaceChildren(content);
    }

    if (focused && !focused.isConnected && element.isConnected) {
      const applicationId = focused.dataset?.loanReview;
      const next = applicationId ? [...body.querySelectorAll("[data-loan-review]")]
        .find((button) => button.dataset.loanReview === applicationId) : null;
      // A refreshed application can move many rows. Keep keyboard focus visible,
      // and return to the result heading if the selected review has gone away.
      const target = next || body.querySelector('h3, [role="status"]') || element;
      if (!next) target.tabIndex = -1;
      target.focus();
    }
  }

  update(state);
  return { element, update };
}
