import { AdminDataTable, AdminEmptyState, AdminField, AdminIcon } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { formatTime, number, publicationStatusLabel, safeText, statusBadge, titleCase, typeBadge } from "./NewsEventsViewHelpers.js";

function combinedRows(model) {
  const events = (model?.events || []).map((event) => ({
    ...event,
    type: "event",
    title: titleCase(event.eventKey, "World event"),
    detail: event.reason || `${titleCase(event.fromPhase)} → ${titleCase(event.toPhase)}`,
    status: event.lifecycle,
    scope: event.toPhase === "unknown" ? "world" : event.toPhase,
    timestamp: event.occurredAt || event.createdAt,
  }));
  const news = (model?.news || []).map((item) => ({
    ...item,
    type: "news",
    title: item.newsDefinitionId,
    detail: item.lastErrorCode
      ? `Publication error: ${titleCase(item.lastErrorCode)}`
      : `${titleCase(item.audience)} audience`,
    status: item.lifecycle,
    publicationStatus: item.status,
    scope: item.audience,
    timestamp: item.completedAt || item.claimedAt || item.createdAt,
  }));
  return [...news, ...events].sort((left, right) => {
    const a = Date.parse(left.timestamp || "") || 0;
    const b = Date.parse(right.timestamp || "") || 0;
    return b - a;
  });
}

function scopeOptions(rows, selectedScope) {
  const values = new Set(rows.map((row) => safeText(row.scope, "", 80)).filter(Boolean));
  // A refreshed feed can omit the selected scope. Keep the filter until it is changed explicitly.
  if (selectedScope !== "all") values.add(selectedScope);
  return [
    { value: "all", label: "All scopes" },
    ...[...values].sort((left, right) => left.localeCompare(right))
      .map((value) => ({ value, label: titleCase(value) })),
  ];
}

function controls({ rows, filters, onFiltersChange, table }) {
  const search = AdminField({
    name: "news-events-search",
    label: "Search News & Events",
    type: "search",
    placeholder: "Event key, definition, phase, audience, or reason",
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
    label: "Lifecycle",
    type: "select",
    value: filters?.status || "all",
    options: [
      { value: "all", label: "All lifecycle states" },
      { value: "active", label: "Active" },
      { value: "upcoming", label: "Upcoming" },
      { value: "past", label: "Past" },
      { value: "failed", label: "Failed" },
    ],
  });
  const currentScope = safeText(filters?.scope, "all", 80);
  const scope = AdminField({
    name: "news-events-scope",
    label: "Scope / audience",
    type: "select",
    value: currentScope,
    options: scopeOptions(rows, currentScope),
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

export function timeline(model, filters, onFiltersChange, onOpenDetail) {
  const rows = combinedRows(model);
  const historyAvailable = model?.panels?.history?.status === "ready";
  const effectsAvailable = model?.panels?.effects?.status === "ready";
  const complete = historyAvailable && effectsAvailable;
  const hasFeed = historyAvailable || effectsAvailable;
  const recordCount = `${number(rows.length)} ${rows.length === 1 ? "record" : "records"}`;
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
      { key: "status", label: "Lifecycle", render: (status, row) => statusBadge(status,
        row.type === "news" ? publicationStatusLabel(row.publicationStatus) : undefined) },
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
            dataset: { newsEventsDetailOpener: row.rowKey },
            children: ["View details", AdminIcon({ name: "chevronRight", size: 16 })],
          });
          button.addEventListener("click", (event) => onOpenDetail(row, event.currentTarget));
          return button;
        },
      },
    ],
    emptyState: AdminEmptyState({
      title: "No records match",
      message: complete ? "Change the News & Events filters to view other authoritative records."
        : "Change the filters to search the records that loaded.",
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
              createElement("span", { text: "Campaign authority" }),
              createElement("h2", { attrs: { id: "admin-news-events-timeline" }, text: "Event & publication timeline" }),
            ],
          }),
          hasFeed ? createElement("p", { text: complete ? recordCount : `${recordCount} from the available feed` }) : null,
        ],
      }),
      controls({ rows, filters, onFiltersChange, table }),
      rows.length ? table.element : AdminEmptyState(complete ? {
        title: "No authoritative news or events yet",
        message: "No executed campaign events or publish-news effects are available for the selected game.",
      } : hasFeed ? {
        title: "No records in the available feed",
        message: "Retry the unavailable feed to check for other records.",
      } : {
        title: "Timeline unavailable",
        message: "World events and news publications could not be loaded.",
      }),
    ],
  });
}
