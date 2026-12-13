import { AdminIcon } from "./AdminIcon.js";
import { createElement } from "./dom.js";
import { formatAdminDateTime, formatAdminRelativeTime } from "../core/date-time.js";

export function AdminFreshnessStatus({ state, onRefresh = null } = {}) {
  const status = String(state?.status || "initial-loading");
  const timestamp = state?.updatedAt;
  const updatedAt = typeof timestamp === "number" ? new Date(timestamp) : timestamp;
  const refreshing = status === "refreshing" || status === "initial-loading";
  const stale = status === "stale";
  const unavailable = status === "failed" || status === "unavailable" || status === "permission-denied";
  const updatedLabel = updatedAt ? formatAdminRelativeTime(updatedAt) : "";
  const current = { state: "ready", icon: "success", text: updatedLabel ? `Updated ${updatedLabel}` : "Current data" };
  if (refreshing) {
    Object.assign(current, {
      state: "refreshing",
      icon: "refresh",
      text: status === "initial-loading" ? "Loading data…" : "Refreshing data…",
    });
  } else if (stale) {
    Object.assign(current, {
      state: "stale",
      icon: "stale",
      text: updatedLabel ? `Showing last confirmed data · ${updatedLabel}` : "Showing last confirmed data",
    });
  } else if (unavailable) {
    Object.assign(current, { state: "unavailable", icon: "error", text: "Data unavailable" });
  } else if (status === "empty") {
    Object.assign(current, { state: "empty", icon: "empty", text: "No records" });
  }

  const root = createElement("div", {
    className: "admin-freshness",
    dataset: { state: current.state },
  });
  const message = createElement("span", {
    className: "admin-freshness__message",
    attrs: { role: "status", "aria-live": "polite" },
    children: [
      AdminIcon({ name: current.icon, size: 15 }),
      createElement("span", {
        text: current.text,
        attrs: updatedLabel ? { title: formatAdminDateTime(updatedAt) } : {},
      }),
    ],
  });
  root.append(message);

  if (typeof onRefresh === "function" && !refreshing) {
    const refresh = createElement("button", {
      className: "admin-freshness__refresh",
      attrs: { type: "button" },
      text: stale || unavailable ? "Retry" : "Refresh",
    });
    refresh.addEventListener("click", onRefresh);
    root.append(refresh);
  }
  return root;
}
