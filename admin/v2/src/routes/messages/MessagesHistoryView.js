import { createElement } from "../../components/dom.js";
import { olderMessagesAnchor } from "./MessagesHistoryController.js";

export function MessagesHistoryView({ thread, history, review, button, renderMessage }) {
  if (!history || !olderMessagesAnchor(thread)) return null;
  const current = history.get(thread.id);
  const track = (element) => review.track(thread.id, "history", element);
  const action = (label, onClick, disabled = false) => track(button({ label, quiet: true, onClick, disabled }));
  if (!current) {
    return createElement("div", {
      className: "admin-messages-route__history-start",
      children: action("Review older messages", () => history.open(thread)),
    });
  }

  const loading = current.status === "loading";
  const failed = current.status === "failed" || current.status === "unavailable";
  const page = current.page;
  const retry = failed ? action("Retry older messages", () => history.retry(thread.id)) : null;
  const status = loading ? "Loading older messages…"
    : current.status === "unavailable" ? "Older messages are no longer available for this conversation."
      : failed ? "Older messages couldn’t be loaded."
        : current.status === "empty" ? "No earlier messages remain."
          : page?.nextBefore === null ? "These are the earliest retained messages."
            : "";
  const heading = loading
    ? track(createElement("p", { attrs: { role: "status", tabindex: "-1" }, text: status }))
    : track(createElement("h3", { attrs: { tabindex: "-1" }, text: "Older messages" }));
  const newerLabel = page?.newerPages.length ? "Back to newer messages" : "Back to recent messages";
  const controls = createElement("div", {
    className: "admin-messages-route__history-actions",
    children: [
      action(newerLabel, () => history.newer(thread.id), loading),
      page?.nextBefore ? action("Load earlier messages", () => history.earlier(thread.id), loading || failed) : null,
      retry || (!loading ? action("Refresh older messages", () => history.retry(thread.id)) : null),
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
