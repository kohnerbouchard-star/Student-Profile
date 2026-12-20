import { AdminDataTable, AdminEmptyState, AdminField, AdminIcon } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { formatTime, number, safeText, statusBadge, titleCase, typeBadge } from "./NewsEventsViewHelpers.js";
import { openDetail } from "./NewsEventsDetail.js";

const PUBLICATION_LABELS = Object.freeze({
  upcoming: "Waiting to publish",
  active: "Publishing",
  past: "Publication complete",
  failed: "Publication failed",
});

function combinedRows(model) {
  const events = (model?.events || []).map((event) => ({
    ...event,
    type: "event",
    title: titleCase(event.eventKey, "World event"),
    detail: event.reason || `${titleCase(event.fromPhase)} → ${titleCase(event.toPhase)}`,
    status: event.lifecycle,
    statusLabel: "Event recorded",
    scope: event.toPhase === "unknown" ? "world" : event.toPhase,
    timestamp: event.occurredAt || event.createdAt,
  }));
  const news = (model?.news || []).map((item) => ({
    ...item,
    type: "news",
    title: item.newsDefinitionId,
    detail: item.lastErrorCode
      ? `Delivery error: ${titleCase(item.lastErrorCode)}`
      : `${titleCase(item.audience)} audience`,
    status: item.lifecycle,
    statusLabel: PUBLICATION_LABELS[item.lifecycle] || "Publication status unknown",
    scope: item.audience,
    timestamp: item.completedAt || item.claimedAt || item.createdAt,
  }));
  return [...news, ...events].sort((left, right) => {
    const a = Date.parse(left.timestamp || "") || 0;
    const b = Date.parse(right.timestamp || "") || 0;
    return b - a;
  });
}

function scopeOptions(rows) {
  const values = [...new Set(rows.map((row) => safeText(row.scope, "", 80)).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right));
  return [
    { value: "all", label: "All scopes" },
    ...values.map((value) => ({ value, label: titleCase(value) })),
  ];
}

function controls({ rows, filters, onFiltersChange, table }) {
  const search = AdminField({
    name: "news-events-search",
    label: "Search News & Events",
    type: "search",
    placeholder: "Search records",
    autocomplete: "off",
    value: safeText(filters?.query, "", 160),
    prefix: AdminIcon({ name: "search", size: 16 }),
  });
  const type = AdminField({
    name: "news-events-type",
    label: "Record type",
    type: "select",
    value: filters?.type || "all",
    options: [
      { value: "all", label: "All records" },
      { value: "event", label: "World events" },
      { value: "news", label: "News publications" },
    ],
  });
  const status = AdminField({
    name: "news-events-status",
    label: "Timeline status",
    type: "select",
    value: filters?.status || "all",
    options: [
      { value: "all", label: "All statuses" },
      { value: "active", label: "Publishing" },
      { value: "upcoming", label: "Waiting to publish" },
      { value: "past", label: "Recorded or complete" },
      { value: "failed", label: "Publication failed" },
    ],
  });
  const scopes = scopeOptions(rows);
  const currentScope = scopes.some((option) => option.value === filters?.scope) ? filters.scope : "all";
  const scope = AdminField({
    name: "news-events-scope",
    label: "Scope / audience",
    type: "select",
    value: currentScope,
    options: scopes,
  });

  function selected() {
    return Object.freeze({
      query: search.getValue().trimStart().slice(0, 160),
      type: type.getValue(),
      status: status.getValue(),
      scope: scope.getValue(),
    });
  }

  function apply({ publish = true } = {}) {
    const next = selected();
    const query = next.query.trim().normalize("NFKC").toLocaleLowerCase();
    const visible = rows.filter((row) => {
      const searchable = [
        row.title,
        row.detail,
        row.eventKey,
        row.newsDefinitionId,
        row.fromPhase,
        row.toPhase,
        row.audience,
        row.lastErrorCode,
        row.actorType,
      ].map((value) => safeText(value, "", 1_000)).join(" ").normalize("NFKC").toLocaleLowerCase();
      return (!query || searchable.includes(query))
        && (next.type === "all" || row.type === next.type)
        && (next.status === "all" || row.status === next.status)
        && (next.scope === "all" || row.scope === next.scope);
    });
    table.setRows(visible);
    if (publish) onFiltersChange(next);
  }

  for (const field of [search, type, status, scope]) {
    field.control.addEventListener(field === search ? "input" : "change", apply);
  }
  apply({ publish: false });

  return createElement("section", {
    className: "admin-news-events__controls",
    attrs: { "aria-label": "News and event filters" },
    children: [search.element, type.element, status.element, scope.element],
  });
}

export function timeline(model, filters, onFiltersChange, onRecover) {
  const rows = combinedRows(model);
  const incomplete = [model.panels?.history, model.panels?.effects].some((panel) => panel?.status === "failed");
  const table = AdminDataTable({
    caption: "Authoritative world event and news publication timeline",
    rowKey: (row) => row.rowKey,
    columns: [
      { key: "type", label: "Type", render: typeBadge },
      {
        key: "title",
        label: "Record",
        rowHeader: true,
        render: (value, row) => createElement("div", {
          className: "admin-news-events__record",
          children: [
            createElement("strong", { text: safeText(value, "Record unavailable", 320) }),
            createElement("small", { text: safeText(row.detail, "No additional detail exposed", 600) }),
          ],
        }),
      },
      { key: "status", label: "Status", render: (value, row) => statusBadge(value, row.statusLabel) },
      { key: "scope", label: "Scope / audience", render: (value) => titleCase(value) },
      { key: "timestamp", label: "Time", render: (value) => formatTime(value) },
      {
        key: "detailAction",
        label: "Detail",
        align: "end",
        render: (_value, row) => {
          const button = createElement("button", {
            className: "admin-button admin-button--quiet",
            attrs: { type: "button" },
            children: ["View details", AdminIcon({ name: "chevronRight", size: 16 })],
          });
          button.addEventListener("click", (event) => openDetail(row, onRecover, event.currentTarget));
          return button;
        },
      },
    ],
    emptyState: AdminEmptyState({
      title: "No records match",
      message: "Change the News & Events filters to view other authoritative records.",
      compact: true,
    }),
  });

  return createElement("section", {
    className: "admin-news-events__timeline",
    attrs: { "aria-labelledby": "admin-news-events-timeline" },
    children: [
      createElement("header", {
        className: "admin-news-events__section-head",
        children: [
          createElement("div", {
            children: [
              createElement("h2", { attrs: { id: "admin-news-events-timeline" }, text: "Event & publication timeline" }),
            ],
          }),
          incomplete ? createElement("p", { text: `${number(rows.length)} records from available feeds` }) : null,
        ],
      }),
      controls({ rows, filters, onFiltersChange, table }),
      rows.length ? table.element : AdminEmptyState({
        title: incomplete ? "Timeline data is incomplete" : "No news or events yet",
        message: incomplete
          ? "Retry the unavailable feed to check for more records."
          : "Campaign events and news publications will appear here for this class.",
      }),
    ],
  });
}
