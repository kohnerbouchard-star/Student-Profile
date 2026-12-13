import { AdminEmptyState, AdminField, AdminIcon } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { summary } from "./MessagesReadPanels.js";

const STATUS_LABELS = {
  all: "all conversation states",
  active: "active conversations",
  disabled: "disabled conversations",
  closed: "closed conversations",
};

function previousResultsLabel(filters) {
  const query = filters.query ? ` for “${filters.query}”` : "";
  return `Showing last loaded results${query} · ${STATUS_LABELS[filters.status]}.`;
}

export function MessagesResultsView({ model, filters, showingPreviousResults, onApplyFilters, onPage, renderThread, button }) {
  const search = AdminField({
    name: "messagesSearch",
    label: "Search messages",
    type: "search",
    value: filters.query,
    placeholder: "Title, Player ID, sender, or message text",
    autocomplete: "off",
    prefix: AdminIcon({ name: "search", size: 16 }),
  });
  search.control.maxLength = 100;
  const status = AdminField({
    name: "messagesStatus",
    label: "Conversation state",
    type: "select",
    value: filters.status,
    options: [
      { value: "all", label: "All states" },
      { value: "active", label: "Active" },
      { value: "disabled", label: "Disabled" },
      { value: "closed", label: "Closed" },
    ],
  });
  const filterButton = button({
    label: "Apply filters",
    icon: "search",
    onClick: applyFilters,
  });
  function applyFilters() {
    onApplyFilters({ query: search.getValue(), status: status.getValue() });
  }
  search.control.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    applyFilters();
  });
  const clearFilters = button({
    label: "Clear filters",
    quiet: true,
    onClick() { onApplyFilters({ query: "", status: "all" }); },
  });

  const controls = createElement("section", {
    className: "admin-messages-route__controls",
    attrs: { "aria-label": "Messages moderation filters" },
    children: [search.element, status.element, filterButton, clearFilters],
  });
  const list = createElement("section", {
    className: "admin-messages-route__thread-list",
    attrs: { "aria-label": "Message conversations" },
  });
  const resultFilters = model.resultFilters || filters;
  const hasFilters = Boolean(resultFilters.query || resultFilters.status !== "all");
  if (model.isEmpty) {
    list.append(AdminEmptyState({
      title: showingPreviousResults ? "No conversations in the last loaded results"
        : hasFilters ? "No conversations match" : "No messages yet",
      message: hasFilters ? "Change the search or conversation-state filter."
        : "No conversations are available in this class.",
    }));
  } else {
    model.threads.forEach((thread) => list.append(renderThread(thread)));
  }

  const previousOffset = Math.max(0, model.pagination.offset - model.pagination.limit);
  const nextOffset = model.pagination.offset + model.pagination.limit;
  const rangeStart = model.pagination.returned > 0 ? model.pagination.offset + 1 : model.pagination.offset;
  const rangeEnd = model.pagination.offset + model.pagination.returned;
  const previous = button({
    label: "Previous",
    icon: "chevronLeft",
    quiet: true,
    disabled: showingPreviousResults || model.pagination.offset === 0,
    onClick: () => onPage(previousOffset),
  });
  const range = createElement("span", {
    attrs: { tabindex: "-1" },
    text: `${rangeStart.toLocaleString()}–${rangeEnd.toLocaleString()}`,
  });
  const next = button({
    label: "Next",
    icon: "chevronRight",
    quiet: true,
    disabled: showingPreviousResults || !model.pagination.hasMore,
    onClick: () => onPage(nextOffset),
  });
  const pagination = createElement("nav", {
    className: "admin-messages-route__pagination",
    attrs: { "aria-label": "Messages pages" },
    children: [previous, range, next],
  });

  const previousResults = showingPreviousResults ? createElement("p", {
    className: "admin-messages-route__previous-results",
    text: previousResultsLabel(resultFilters),
  }) : null;
  const element = createElement("div", {
    className: "admin-messages-route__resolved",
    children: [previousResults, summary(model), controls, list, pagination],
  });
  return {
    element,
    focusTargets: new Map([
      ["search", search.control], ["state", status.control], ["apply", filterButton], ["clear", clearFilters],
      ["previous", previous], ["next", next], ["page", range],
    ]),
  };
}
