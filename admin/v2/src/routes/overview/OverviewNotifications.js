import { AdminEmptyState, AdminErrorState } from "../../components/index.js";
import { createElement } from "../../components/dom.js";

function text(value, fallback = "") {
  const normalized = String(value || "").trim();
  return normalized || fallback;
}
export function overviewNotificationUnavailable({ model, result, onRetry } = {}) {
  if (Array.isArray(model?.notifications)) return null;
  if (model?.notificationImplementationStatus === "not_configured") {
    return AdminEmptyState({
      title: "Notifications are not configured",
      message: "Administrator notification delivery is unavailable.",
      compact: true,
    });
  }
  const error = result?.status === "rejected" ? result.reason : null;
  return AdminErrorState({
    title: "Notifications are unavailable",
    message: error?.userMessage || "Administrator notification status could not be confirmed.",
    requestId: error?.requestId,
    retryAfterSeconds: error?.retryAfterSeconds,
    compact: true,
    retry: error?.retryable || model?.notificationImplementationStatus === "unavailable"
      ? { label: "Retry notifications", onClick: onRetry }
      : null,
  });
}

export function loanReviewAction(notice, onReviewLoan) {
  if (!notice.applicationId || typeof onReviewLoan !== "function") return null;
  const action = createElement("button", {
    className: "admin-button admin-button--quiet",
    attrs: { type: "button" },
    text: "Review loan application",
  });
  action.addEventListener("click", () => onReviewLoan(notice.applicationId));
  return action;
}

/** Presents Overview notification data in the shell-owned notification drawer. */
export function OverviewNotifications({ data, onRetry, onReviewLoan } = {}) {
  const unavailable = overviewNotificationUnavailable({
    model: data?.model,
    result: data?.panels?.notifications,
    onRetry,
  });
  if (unavailable) return unavailable;

  const notices = data.model.notifications;
  if (notices.length === 0) {
    return AdminEmptyState({
      title: "No administrator notifications",
      message: "There are no notifications in the current administrator scope.",
      compact: true,
    });
  }

  const list = createElement("div", { className: "admin-u-stack" });
  notices.forEach((notice) => {
    list.append(createElement("article", {
      className: "admin-overview-route__notice",
      children: [
        createElement("strong", { text: text(notice.title || notice.label, "Administrator notice") }),
        notice.message || notice.description
          ? createElement("p", { text: notice.message || notice.description })
          : null,
        notice.createdAt ? createElement("small", { text: notice.createdAt }) : null,
        loanReviewAction(notice, onReviewLoan),
      ],
    }));
  });
  return list;
}
