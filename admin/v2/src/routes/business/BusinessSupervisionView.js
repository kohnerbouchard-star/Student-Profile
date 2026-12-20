import { AdminDataTable, AdminEmptyState, AdminField } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { BUSINESS_SUPERVISION_FIELDS, BUSINESS_SUPERVISION_LABELS } from "./BusinessSupervisionModel.js";

const ATTENTION_COPY = new Map([
  ["business-not-active", "Business inactive"],
  ["recorded-failures", "Recorded operating failures"],
  ["unpaid-payroll-evidence", "Unpaid wages recorded"],
  ["unpaid-tax-evidence", "Unpaid taxes recorded"],
  ["production-readiness-attention", "Production needs attention"],
]);

const BLOCKER_COPY = new Map([
  ["recipe", "Recipe unavailable"],
  ["material", "Not enough materials"],
  ["labor", "Not enough labor capacity"],
  ["equipment", "Not enough equipment capacity"],
]);

const READINESS_LEAD_FIELDS = ["productName", "nextRunReady", "bottlenecks", "plannedQuantity", "maxRunnableUnits"];

function label(value) {
  return value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

function recordedValue(key, value) {
  if (value === null || value === undefined || value === "") return "Not available";
  if (key === "bottlenecks") return value.split(",").map((code) => {
    const reason = code.trim();
    return BLOCKER_COPY.get(reason) || label(reason);
  }).join(", ");
  return String(value);
}

function snapshotTime(value) {
  const timestamp = Date.parse(value || "");
  if (!Number.isFinite(timestamp)) return createElement("p", { text: "Record time unavailable" });
  return createElement("p", { children: ["Records as of ", createElement("time", {
    attrs: { datetime: new Date(timestamp).toISOString() },
    text: new Intl.DateTimeFormat(undefined, {
      year: "numeric", month: "short", day: "numeric",
      hour: "numeric", minute: "2-digit", timeZoneName: "short",
    }).format(timestamp),
  })] });
}

export function BusinessSupervisionView(model) {
  const selector = AdminField({
    name: "supervision-section", label: "Business records", type: "select", value: "readiness",
    options: Object.entries(BUSINESS_SUPERVISION_LABELS).map(([value, text]) => ({ value, label: text })),
  });
  const content = createElement("section", {
    className: "admin-business-supervision__content",
    attrs: { "aria-live": "polite", "aria-label": "Selected business records" },
  });
  function render() {
    const name = selector.getValue();
    const section = model?.sections?.[name];
    const title = BUSINESS_SUPERVISION_LABELS[name];
    content.replaceChildren(createElement("h3", { text: title }));
    if (!section || section.status === "unavailable") {
      content.append(AdminEmptyState({ title: "Records unavailable", message: "These records are unavailable for this business.", compact: true, unavailable: true }));
      return;
    }
    if (section.status === "empty") {
      content.append(AdminEmptyState({ title: "No records yet", message: "There are no recorded entries in this section.", compact: true }));
      return;
    }
    const note = section.truncated ? "Showing the first 100 records. More records exist." : section.window;
    if (note) content.append(createElement("p", { className: "admin-business-supervision__note", text: note }));
    const fields = BUSINESS_SUPERVISION_FIELDS[name];
    const ordered = name === "readiness"
      ? [...READINESS_LEAD_FIELDS, ...fields.filter((key) => !READINESS_LEAD_FIELDS.includes(key))]
      : fields;
    const table = AdminDataTable({
      wrapRecords: true,
      caption: title,
      rowKey: (_row, index) => String(index),
      columns: ordered.map((key, index) => ({
        key, label: ({ nextRunReady: "Next run ready", bottlenecks: "What’s blocking production", maxRunnableUnits: "Maximum units now" })[key] || label(key), rowHeader: index === 0, sortable: false,
        render: (value) => recordedValue(key, value),
      })),
    });
    table.setRows(section.rows);
    content.append(table.element);
  }
  selector.control.addEventListener("change", render);
  render();
  const flags = model?.healthFlags || [];
  const attention = flags.length ? createElement("section", {
    className: "admin-business-supervision__attention",
    children: [
      createElement("h3", { text: "Needs attention" }),
      createElement("ul", { children: flags.map((flag) => createElement("li", { text: ATTENTION_COPY.get(flag) || label(flag) })) }),
    ],
  }) : null;
  return createElement("section", {
    className: "admin-business-supervision", attrs: { "aria-label": "Business supervision" },
    children: [
      attention,
      snapshotTime(model?.generatedAt),
      selector.element, content,
    ],
  });
}
