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
    retry: error?.retryable ? { label: "Retry Overview", onClick: onRetry } : null,
  });
}

/** Presents Overview notification data in the shell-owned notification drawer. */
export function OverviewNotifications({ data, onRetry } = {}) {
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
      ],
    }));
  });
  return list;
}
