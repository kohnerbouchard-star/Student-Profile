import { AdminEmptyState, AdminErrorState, AdminIcon } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { formatAdminDateTime } from "../../core/date-time.js";
import { number, titleCase } from "./NewsEventsViewHelpers.js";
import { timeline } from "./NewsEventsTimeline.js";

function metric(key, label, value, detail) {
  return createElement("article", {
    className: "admin-news-events__metric",
    dataset: { newsEventsMetric: key },
    children: [
      createElement("span", { text: label }),
      createElement("output", { text: value == null ? "Unavailable" : number(value) }),
      createElement("small", { text: detail }),
    ],
  });
}

function summary(model) {
  const values = model?.summary || {};
  return createElement("section", {
    className: "admin-news-events__summary",
    attrs: { "aria-label": "News and events summary" },
    children: [
      metric("events", "World events", values.eventCount, "Executed campaign events"),
      metric("news", "News publications", values.newsPublicationCount, "Campaign publish-news effects"),
      metric("active", "Publishing now", values.activeCount, "Effects being processed"),
      metric("queued", "Queued for publication", values.queuedPublicationCount, "Waiting for the publication worker"),
      metric("failed", "Needs attention", values.failedCount, "Failed news publication effects"),
    ],
  });
}

function contractNotice() {
  return createElement("aside", {
    className: "admin-news-events__contract-note",
    attrs: { role: "note", "aria-label": "News and events contract boundary" },
    children: [
      AdminIcon({ name: "info", size: 18 }),
      createElement("div", {
        children: [
          createElement("strong", { text: "Read-only publication monitor" }),
          createElement("p", {
            text: "This page monitors campaign events, publication status, stored checkpoints, and failed-publication recovery. News authoring and arbitrary event scheduling are not available from this surface.",
          }),
        ],
      }),
    ],
  });
}

function schedulerCounts(model) {
  return createElement("p", {
    attrs: { role: "status" },
    children: [
      "Due checkpoints ",
      createElement("strong", {
        dataset: { newsEventsDue: "count" },
        text: model.dueCount == null ? "Not available" : number(model.dueCount),
      }),
      " · Future checkpoints ",
      createElement("strong", {
        dataset: { newsEventsFuture: "count" },
        text: model.futureCount == null ? "Not available" : number(model.futureCount),
      }),
      ". Counts reflect the last successful Campaign read for the campaigns shown.",
    ],
  });
}

function scheduledPanel(model) {
  if (model.panels?.campaign?.status !== "ready") return null;
  const checkpoints = model.checkpoints || [];
  if (!checkpoints.length) {
    return AdminEmptyState({
      title: "No campaign checkpoints to show",
      message: "No active or paused campaign or saved checkpoint time was returned for this class.",
      compact: true,
    });
  }
  const stateStyles = { active: "active", paused: "paused", emergency_disabled: "paused", completed: "past" };
  const stateLabels = { active: "Active", paused: "Paused", emergency_disabled: "Emergency disabled", completed: "Completed" };
  return createElement("ol", {
    className: "admin-news-events__schedule-list",
    children: checkpoints.map((campaign) => createElement("li", {
      children: [
        createElement("div", {
          children: [
            createElement("strong", { text: `${titleCase(campaign.phase)} phase` }),
            createElement("span", {
              className: "admin-news-events__status",
              dataset: { status: stateStyles[campaign.status] },
              text: stateLabels[campaign.status],
            }),
          ],
        }),
        campaign.scheduledAt ? createElement("p", {
          children: [
            "Saved checkpoint ",
            createElement("time", {
              attrs: { datetime: campaign.scheduledAt },
              text: formatAdminDateTime(campaign.scheduledAt, { timeZone: "UTC", includeTimeZone: true }),
            }),
          ],
        }) : createElement("p", { text: campaign.checkpointMissing ? "No checkpoint time recorded" : "Checkpoint time unavailable" }),
        createElement("small", {
          text: campaign.eventSequence == null
            ? "Event sequence not exposed"
            : `Current event sequence ${campaign.eventSequence.toLocaleString()}`,
        }),
      ],
    })),
  });
}

function panelError(panel, title, onRefresh) {
  if (panel?.status !== "failed") return null;
  return AdminErrorState({
    title,
    message: panel.error?.userMessage || "This authoritative News & Events feed is unavailable.",
    requestId: panel.error?.requestId,
    retryAfterSeconds: panel.error?.retryAfterSeconds,
    retry: panel.error?.retryable ? { label: "Retry", onClick: onRefresh } : null,
    compact: true,
  });
}

function partialFeedWarnings(model, onRefresh) {
  const warnings = [
    panelError(model.panels?.history, "World event history is unavailable", onRefresh),
    panelError(model.panels?.effects, "News publication status is unavailable", onRefresh),
    panelError(model.panels?.campaign, "Campaign schedule status is unavailable", onRefresh),
  ].filter(Boolean);
  return warnings.length
    ? createElement("section", { className: "admin-news-events__warnings", children: warnings })
    : null;
}

export function resolvedContent(model, filters, onFiltersChange, onRefresh, onOpenDetail) {
  return createElement("div", {
    className: "admin-news-events__resolved",
    children: [
      summary(model),
      contractNotice(),
      partialFeedWarnings(model, onRefresh),
      createElement("section", {
        className: "admin-news-events__schedule",
        attrs: { "aria-labelledby": "admin-news-events-schedule" },
        children: [
          createElement("header", {
            className: "admin-news-events__section-head",
            children: [
              createElement("div", {
                children: [
                  createElement("span", { text: "Timing" }),
                  createElement("h2", { attrs: { id: "admin-news-events-schedule" }, text: "Campaign checkpoints" }),
                ],
              }),
            ],
          }),
          schedulerCounts(model),
          scheduledPanel(model),
        ],
      }),
      timeline(model, filters, onFiltersChange, onOpenDetail),
    ],
  });
}
