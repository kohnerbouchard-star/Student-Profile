import { AdminEmptyState, AdminErrorState, AdminStaleState } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { ADMIN_DATA_STATES } from "../../core/data-state.js";

function unavailable(model, error, onRetry) {
  if (model?.notificationImplementationStatus === "not_configured") {
    return AdminEmptyState({
      title: "Notifications are not configured",
      message: "Administrator notification delivery is unavailable.",
      compact: true,
    });
  }
  return AdminErrorState({
    title: "Notifications are unavailable",
    message: error?.userMessage || "Administrator notification status could not be confirmed.",
    requestId: error?.requestId,
    retryAfterSeconds: error?.retryAfterSeconds,
    compact: true,
    retry: error?.retryable ? { label: "Retry notifications", onClick: onRetry } : null,
  });
}

function loanReviewAction(notice, onReviewLoan) {
  if (!notice.applicationId || typeof onReviewLoan !== "function") return null;
  const action = createElement("button", {
    className: "admin-button admin-button--quiet",
    attrs: { type: "button" },
    dataset: { loanReview: notice.applicationId },
    text: "Review loan application",
  });
  action.addEventListener("click", () => onReviewLoan(notice.applicationId));
  return action;
}

function noticeList(notices, summary, onReviewLoan) {
  if (!notices.length) {
    return AdminEmptyState({
      title: summary ? "No administrator alerts" : "No administrator notifications",
      message: "There are no notifications for the current administrator scope.",
      compact: true,
    });
  }
  const rows = summary ? notices.slice(0, 5) : notices;
  return createElement("div", {
    className: summary ? "admin-overview-route__notice-list" : "admin-u-stack",
    children: rows.map((notice) => createElement("article", {
      className: "admin-overview-route__notice",
      children: [
        createElement("strong", { text: notice.title || notice.label || "Administrator notice" }),
        notice.message || notice.description
          ? createElement("p", { text: notice.message || notice.description })
          : null,
        notice.createdAt || summary ? createElement("small", {
          text: summary
            ? [(notice.priority || "Normal priority").replace(/[_-]+/g, " ")
              .replace(/\b\w/g, (letter) => letter.toUpperCase()), notice.createdAt]
              .filter(Boolean).join(" · ")
            : notice.createdAt,
        }) : null,
        loanReviewAction(notice, onReviewLoan),
      ],
    })),
  });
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
    const focused = element.ownerDocument.activeElement;

    const nextStaleError = phase === ADMIN_DATA_STATES.STALE ? error : null;
    if (nextStaleError !== staleError) {
      staleError = nextStaleError;
      status.hidden = !staleError;
      status.replaceChildren(...(staleError ? [AdminStaleState({
        message: "Showing the last confirmed notifications. The latest check failed.",
        retry: staleError.retryable ? { label: "Retry notifications", onClick: onRetry } : null,
      })] : []));
    }

    const listError = data?.notifications ? null : error;
    if (!rendered || rendered.data !== data || rendered.error !== listError || rendered.loading !== loading) {
      rendered = { data, error: listError, loading };
      let content;
      if (loading) content = createElement("p", { attrs: { role: "status" }, text: "Loading notifications…" });
      else if (data?.notifications) content = noticeList(data.notifications, summary, onReviewLoan);
      else content = unavailable(data, error, onRetry);
      body.replaceChildren(content);
    }

    if (focused && !focused.isConnected && element.isConnected) {
      const applicationId = focused.dataset?.loanReview;
      const next = applicationId ? [...body.querySelectorAll("[data-loan-review]")]
        .find((button) => button.dataset.loanReview === applicationId) : null;
      (next || element).focus({ preventScroll: true });
    }
  }

  update(state);
  return { element, update };
}
