import { reviewDialog } from "./InventoryReviewDialog.js";
import {
  AdminBadge,
  AdminDataTable,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminIcon,
  AdminPageFrame,
  AdminPagination,
  AdminStaleState,
} from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { ADMIN_DATA_STATES } from "../../core/data-state.js";
import { InventorySkeleton } from "./InventorySkeleton.js";

const STATUS_OPTIONS = Object.freeze([
  { value: "pending", label: "Pending review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "fulfilled", label: "Fulfilled" },
  { value: "all", label: "All history" },
]);

function titleCase(value, fallback = "Not available") {
  const text = String(value || "").trim();
  return text
    ? text.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
    : fallback;
}

function displayDate(value) {
  const timestamp = Date.parse(String(value || ""));
  if (!Number.isFinite(timestamp)) return "Not available";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

function metric(label, value, detail) {
  return createElement("article", {
    className: "admin-inventory-route__metric",
    children: [
      createElement("span", { text: label }),
      createElement("output", { text: Number(value || 0).toLocaleString("en-US") }),
      createElement("small", { text: detail }),
    ],
  });
}

function summary(model) {
  return createElement("section", {
    className: "admin-inventory-route__summary",
    attrs: { "aria-label": "Inventory redemption summary for this page" },
    children: [
      metric("Pending", model.summary.pending, "This page only"),
      metric("Approved", model.summary.approved, "This page only"),
      metric("Closed", model.summary.rejected + model.summary.fulfilled, "This page only"),
    ],
  });
}

function queueScope() {
  return createElement("aside", {
    className: "admin-inventory-route__contract-note",
    attrs: { role: "note" },
    children: [
      createElement("p", { text: "Search and counts cover only the requests shown on this page." }),
      createElement("p", { text: "Player stock balances are unavailable in this queue." }),
    ],
  });
}

function statusBadge(status) {
  const tones = { pending: "warning", approved: "info", rejected: "danger", fulfilled: "success" };
  return AdminBadge({
    className: "admin-inventory-route__status",
    dataset: { status: status || "unknown" },
    tone: tones[status],
    label: titleCase(status),
  });
}

function playerCell(row) {
  const detail = [row.player.reference, row.player.rosterLabel].filter(Boolean).join(" · ");
  return createElement("div", {
    className: "admin-inventory-route__identity",
    children: [
      createElement("strong", { text: row.player.displayName }),
      detail ? createElement("small", { text: detail }) : null,
    ],
  });
}

function itemCell(row) {
  const metadata = [row.item.category, row.item.provenance, row.item.type]
    .filter(Boolean)
    .map(titleCase)
    .join(" · ");
  return createElement("div", {
    className: "admin-inventory-route__item",
    children: [
      createElement("strong", { text: row.item.name }),
      createElement("small", { text: metadata || "Item metadata unavailable" }),
    ],
  });
}

function redemptionHistory(row) {
  if (!(row.requestNote || row.resolutionNote || row.reviewedAt || row.fulfilledAt)) return statusBadge(row.status);
  return createElement("div", {
    className: "admin-inventory-route__record-status",
    children: [
      statusBadge(row.status),
      createElement("details", {
        children: [
          createElement("summary", { text: "Request history" }),
          row.requestNote ? createElement("p", { text: `Player note: ${row.requestNote}` }) : null,
          row.reviewedAt ? createElement("p", { text: `Reviewed ${displayDate(row.reviewedAt)}` }) : null,
          row.resolutionNote ? createElement("p", { text: `Review note: ${row.resolutionNote}` }) : null,
          row.fulfilledAt ? createElement("p", { text: `Fulfilled ${displayDate(row.fulfilledAt)}` }) : null,
        ],
      }),
    ],
  });
}

function reviewActions(row, onOpenReview) {
  const root = createElement("div", { className: "admin-inventory-route__row-actions" });
  const specs = row.status === "pending"
    ? [
        { action: "approve", label: "Approve" },
        { action: "reject", label: "Reject", tone: "danger" },
      ]
    : row.status === "approved"
      ? [{ action: "fulfill", label: "Fulfill" }]
      : [];

  if (specs.length === 0) {
    root.append(createElement("span", {
      className: "admin-inventory-route__action-note",
      text: "No further action",
    }));
    return root;
  }

  specs.forEach((spec) => {
    const button = createElement("button", {
      className: "admin-button admin-button--quiet",
      attrs: { type: "button" },
      dataset: { inventoryAction: spec.action, tone: spec.tone || "neutral" },
      text: spec.label,
    });
    button.addEventListener("click", (event) => onOpenReview(row, spec.action, event.currentTarget));
    root.append(button);
  });
  return root;
}


function resolvedInventory({ model, filters, state, onQueryChange, onStatusChange, onPage, onReview, onReviewCommitted }) {
  const search = AdminField({
    name: "search",
    compact: true,
    label: "Search requests on this page",
    type: "search",
    value: filters.query,
    placeholder: "Player, item, category on this page",
    hint: "This filter does not search records on other server pages.",
    autocomplete: "off",
    prefix: AdminIcon({ name: "search", size: 16 }),
  });
  const status = AdminField({
    name: "status",
    compact: true,
    label: "Request status",
    type: "select",
    value: filters.status,
    options: STATUS_OPTIONS,
  });
  const controls = createElement("section", {
    className: "admin-inventory-route__controls",
    attrs: { "aria-label": "Inventory redemption filters" },
    children: [search.element, status.element],
  });

  let activeDialog = null;
  const table = AdminDataTable({
    wrapRecords: true,
    caption: "Redemption requests",
    rowKey: (row) => row.rowKey,
    columns: [
      { key: "player", label: "Player", rowHeader: true, render: (_value, row) => playerCell(row) },
      { key: "item", label: "Item", render: (_value, row) => itemCell(row) },
      {
        key: "quantity",
        label: "Requested quantity",
        align: "end",
        render: (value) => Number(value).toLocaleString("en-US"),
      },
      { key: "status", label: "Status", render: (_value, row) => redemptionHistory(row) },
      { key: "requestedAt", label: "Requested", render: displayDate },
      {
        key: "actions",
        label: "Actions",
        align: "end",
        render: (_value, row) => reviewActions(row, (selectedRow, action, opener) => {
          activeDialog?.destroy?.();
          activeDialog = reviewDialog({
            titleCase,
            row: selectedRow,
            action,
            opener,
            onReview,
            onReviewCommitted,
          });
        }),
      },
    ],
    emptyState: AdminEmptyState({
      title: model.redemptions.length ? "No requests match" : "No requests on this page",
      message: "Change the search, status, or page to find other requests.",
      compact: true,
    }),
  });

  const { offset, returned, hasMore } = model.pagination;
  const pagination = AdminPagination({
    className: "admin-inventory-route__pagination",
    label: "Inventory redemption pages",
    status: returned > 0
      ? `Showing ${offset + 1}–${offset + returned}`
      : `No ${filters.status === "all" ? "history" : filters.status} records on this page`,
    hasPrevious: offset > 0,
    hasNext: hasMore,
    busy: state.status === ADMIN_DATA_STATES.REFRESHING,
    onPrevious: () => onPage(-1),
    onNext: () => onPage(1),
  });

  function visibleRows() {
    const query = search.getValue().trim().toLowerCase();
    return model.redemptions.filter((row) => {
      if (!query) return true;
      return [
        row.player.displayName,
        row.player.reference,
        row.player.rosterLabel,
        row.item.name,
        row.item.category,
        row.item.provenance,
        row.item.type,
      ].join(" ").toLowerCase().includes(query);
    });
  }

  function applyQuery() {
    const rows = visibleRows();
    table.setRows(rows);
    onQueryChange(search.getValue());
  }

  search.control.addEventListener("input", applyQuery);
  status.control.addEventListener("change", () => onStatusChange(status.getValue()));
  table.setRows(visibleRows());

  const root = createElement("div", {
    className: "admin-inventory-route__resolved",
    children: [summary(model), queueScope(), controls, table.element, pagination],
  });

  return {
    element: root,
    updateFilters(nextFilters) {
      if (search.getValue() !== nextFilters.query) search.setValue(nextFilters.query);
      if (status.getValue() !== nextFilters.status) status.setValue(nextFilters.status);
      table.setRows(visibleRows());
    },
    destroy() {
      activeDialog?.destroy?.();
      activeDialog = null;
    },
  };
}

export function InventoryRoute({
  state,
  filters,
  onQueryChange,
  onStatusChange,
  onPage,
  onRefresh,
  onReview,
  onReviewCommitted,
} = {}) {
  let resolved = null;
  const refreshButton = createElement("button", {
    className: "admin-button admin-button--quiet",
    attrs: { type: "button", disabled: state.status === ADMIN_DATA_STATES.REFRESHING },
    children: [AdminIcon({ name: "refresh", size: 17 }), state.status === ADMIN_DATA_STATES.REFRESHING ? "Refreshing…" : "Refresh"],
  });
  refreshButton.addEventListener("click", () => onRefresh());

  let content;
  if (state.status === ADMIN_DATA_STATES.INITIAL_LOADING) {
    content = InventorySkeleton();
  } else if (state.status === ADMIN_DATA_STATES.FAILED) {
    content = AdminErrorState({
      title: "Inventory supervision unavailable",
      message: state.error?.userMessage,
      requestId: state.error?.requestId,
      retryAfterSeconds: state.error?.retryAfterSeconds,
      retry: state.error?.retryable === false ? null : { label: "Try again", onClick: onRefresh },
    });
  } else {
    resolved = resolvedInventory({
      model: state.data,
      filters,
      state,
      onQueryChange,
      onStatusChange,
      onPage,
      onReview,
      onReviewCommitted,
    });
    if (state.status === ADMIN_DATA_STATES.STALE) {
      content = AdminStaleState({
        message: ["Showing the last loaded requests.", state.error?.userMessage].filter(Boolean).join(" "),
        retry: { label: "Refresh", onClick: onRefresh },
        content: resolved.element,
      });
    } else if (state.status === ADMIN_DATA_STATES.REFRESHING) {
      content = createElement("div", {
        className: "admin-inventory-route__refreshing",
        children: [
          createElement("p", {
            className: "admin-inventory-route__refresh-state",
            attrs: { role: "status", "aria-live": "polite" },
            text: "Refreshing redemption requests…",
          }),
          resolved.element,
        ],
      });
    } else {
      content = resolved.element;
    }
  }

  const page = AdminPageFrame({
    eyebrow: "Inventory operations",
    title: "Inventory",
    description: "Review item redemption requests.",
    actions: refreshButton,
    content,
  });
  page.element.classList.add("admin-inventory-route");

  return {
    element: page.element,
    updateFilters(nextFilters) {
      resolved?.updateFilters?.(nextFilters);
    },
    destroy() {
      resolved?.destroy?.();
      resolved = null;
    },
  };
}
