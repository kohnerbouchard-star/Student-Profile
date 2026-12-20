import { AdminEmptyState, AdminErrorState, AdminIcon } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { formatTime, number, titleCase } from "./NewsEventsViewHelpers.js";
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
  const eventsMissing = model.panels?.history?.status === "failed";
  const newsMissing = model.panels?.effects?.status === "failed";
  const scheduleMissing = model.panels?.campaign?.status === "failed";
  return createElement("section", {
    className: "admin-news-events__summary",
    attrs: { "aria-label": "News and events summary" },
    children: [
      metric("events", "World events", eventsMissing ? null : values.eventCount, "Recorded campaign events"),
      metric("news", "News publications", newsMissing ? null : values.newsPublicationCount, "Publication records"),
      metric("active", "Publishing now", newsMissing ? null : values.activeCount, "Publications being processed"),
      metric("upcoming", "Upcoming", newsMissing || scheduleMissing ? null : values.upcomingCount, "Pending publications or future checkpoint times"),
      metric("failed", "Needs attention", newsMissing ? null : values.failedCount, "Failed publications"),
    ],
  });
}

function contractNotice() {
  return createElement("aside", {
    className: "admin-news-events__contract-note",
    attrs: { role: "note", "aria-label": "Publication and delivery" },
    children: [
      AdminIcon({ name: "info", size: 18 }),
      createElement("div", {
        children: [
          createElement("strong", { text: "Publication and delivery" }),
          createElement("p", {
            text: "This monitor shows recorded events, campaign checkpoints and publication progress. Individual player delivery and responses aren’t shown here.",
          }),
        ],
      }),
    ],
  });
}

function schedulerDue(model) {
  return createElement("p", {
    attrs: { role: "status" },
    children: [
      "Checkpoints due among campaigns shown (last successful campaign read): ",
      createElement("strong", {
        dataset: { newsEventsDue: "count" },
        text: model.dueCount == null ? "Not available" : number(model.dueCount),
      }),
      ". This count does not identify individual checkpoints or confirm execution or publication.",
    ],
  });
}

function scheduledPanel(model) {
  if (model.panels?.campaign?.status !== "ready") return null;
  const checkpoints = model.checkpoints || [];
  if (!checkpoints.length) {
    return AdminEmptyState({
      title: "No campaign checkpoint exposed",
      message: "The returned campaigns do not report a stored checkpoint time for this game.",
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
        createElement("p", {
          children: [
            "Stored campaign checkpoint: ",
            createElement("time", { attrs: { datetime: campaign.scheduledAt }, text: formatTime(campaign.scheduledAt) }),
          ],
        }),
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

export function resolvedContent(model, filters, onFiltersChange, onRefresh, onRecover) {
  return createElement("div", {
    className: "admin-news-events__resolved",
    children: [
      partialFeedWarnings(model, onRefresh),
      summary(model),
      contractNotice(),
      timeline(model, filters, onFiltersChange, onRecover),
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
          schedulerDue(model),
          scheduledPanel(model),
        ],
      }),
    ],
  });
}
