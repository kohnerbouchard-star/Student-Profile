import { createElement } from "../../components/dom.js";
import { olderMessagesAnchor } from "./MessagesHistoryController.js";

const HISTORY_STATUS = Object.freeze({
  loading: "Loading older messages…",
  unavailable: "Older messages are no longer available for this conversation.",
  failed: "Older messages couldn’t be loaded.",
  empty: "No earlier messages remain.",
});

export function MessagesHistoryView({ thread, history, review, button, renderMessage }) {
  if (!history || !olderMessagesAnchor(thread)) return null;
  const current = history.get(thread.id);
  const track = (element, key = "history") => review.track(thread.id, key, element);
  const action = (label, onClick, disabled = false, key) => track(button({ label, quiet: true, onClick, disabled }), key);
  if (!current) {
    return createElement("div", {
      className: "admin-messages-route__history-start",
      children: action("Review older messages", () => history.open(thread)),
    });
  }

  const loading = current.status === "loading";
  const matchRequest = current.request?.match;
  const matchUnavailable = current.status === "match-unavailable" || (Boolean(matchRequest) && current.status === "unavailable");
  const failed = current.status === "failed" || current.status === "unavailable" || matchUnavailable;
  const page = current.page;
  const retry = failed && !matchUnavailable
    ? action("Retry older messages", () => history.retry(thread.id), false, matchRequest ? "matching-retry" : "history")
    : null;
  const refresh = matchUnavailable && review.refreshSearch
    ? action(review.searchRefreshing ? "Refreshing search…" : "Refresh search",
      review.refreshSearch, review.searchRefreshing, "matching-refresh")
    : null;
  const status = matchUnavailable
    ? "This search result could not be opened. Refresh the search to check again."
    : HISTORY_STATUS[current.status] || (page?.nextBefore === null ? "These are the earliest retained messages." : "");
  const heading = loading
    ? track(createElement("p", { attrs: { role: "status", tabindex: "-1" }, text: status }), matchRequest ? "matching-progress" : "history")
    : track(createElement("h3", { attrs: { tabindex: "-1" }, text: "Older messages" }), matchRequest ? "matching-progress" : "history");
  const newerLabel = page?.newerPages.length ? "Back to newer messages" : "Back to recent messages";
  const controls = createElement("div", {
    className: "admin-messages-route__history-actions",
    children: [
      action(newerLabel, () => history.newer(thread.id), loading),
      page?.nextBefore ? action("Load earlier messages", () => history.earlier(thread.id), loading || failed) : null,
      refresh || retry || (!loading && !matchUnavailable ? action("Refresh older messages", () => history.retry(thread.id)) : null),
    ],
  });
  return createElement("section", {
    className: "admin-messages-route__history",
    attrs: { "aria-label": "Older messages" },
    children: [
      heading,
      !loading && status ? createElement("p", { attrs: { role: "status" }, text: status }) : null,
      (failed || loading) && page?.messages.length
        ? createElement("p", { text: "Showing the last loaded older messages." })
        : null,
      controls,
      ...(page?.messages || []).map((message) => renderMessage(message, failed || loading)),
    ],
  });
}
