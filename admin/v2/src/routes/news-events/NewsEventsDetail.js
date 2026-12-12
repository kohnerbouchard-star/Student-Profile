import { AdminDrawer } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { createPublicationSection } from "./NewsEventsPublication.js";
import { createNewsRecoveryPanel } from "./NewsEventsRecoveryPanel.js";
import { eventTransition, formatTime, HEADLINE_UNAVAILABLE, publicationStatusLabel, safeText, statusBadge, titleCase, typeBadge } from "./NewsEventsViewHelpers.js";

function detailPair(label, value) {
  return createElement("div", {
    children: [
      createElement("dt", { text: label }),
      createElement("dd", { text: safeText(value, "Not available", 1_000) }),
    ],
  });
}

export function openDetail(row, trigger, { recovery, readPublication, recoveryOnly = false, onClose } = {}) {
  const isNews = row.type === "news";
  const publicationStatus = isNews ? publicationStatusLabel(row.publicationStatus) : null;
  const publication = readPublication ? createPublicationSection(readPublication) : null;
  const publicationTiming = isNews ? [
    detailPair("Attempts", row.attemptCount == null ? "Not available" : String(row.attemptCount)),
    detailPair("Queued", formatTime(row.createdAt)),
    detailPair("Attempt started", formatTime(row.claimedAt)),
    detailPair("Publication effect completed", formatTime(row.completedAt)),
  ] : [];
  const references = isNews ? [
    detailPair("Definition", row.newsDefinitionId),
    detailPair("Last publication error", row.lastErrorCode || "None reported"),
    ...(publication ? publicationTiming : []),
  ] : [detailPair("Event key", row.eventKey), detailPair("Trigger", row.triggerKey)];
  const pairs = isNews
    ? [
      detailPair(recovery ? "Publication status when opened" : "Publication status", publicationStatus),
      detailPair("Player delivery, acknowledgements and decisions", "Unavailable in this view"),
      detailPair("Intended audience", titleCase(row.audience)),
      row.publicationStatus === "failed" && !recovery ? detailPair("Recovery", "Recovery is unavailable for this recorded attempt.") : null,
      ...(publication ? [] : publicationTiming),
    ]
    : [
      detailPair("Transition", eventTransition(row)),
      detailPair("Sequence", row.sequence == null ? "Not available" : String(row.sequence)),
      detailPair("Actor", titleCase(row.actorType)),
      detailPair("Reason", row.reason || "No reason exposed"),
      detailPair("Occurred", formatTime(row.occurredAt)),
    ];

  const content = createElement("div", {
    className: "admin-news-events__detail",
    children: recoveryOnly ? [] : [
      createElement("div", {
        className: "admin-news-events__detail-badges",
        children: [typeBadge(row.type), statusBadge(row.status, recovery ? "Opening status" : publicationStatus)],
      }),
      createElement("dl", { className: "admin-news-events__detail-grid", children: pairs }),
      isNews && !publication ? createElement("p", { text: HEADLINE_UNAVAILABLE }) : null,
      publication?.element,
      createElement("details", {
        className: "admin-news-events__reference",
        children: [
          createElement("summary", { text: "Reference details" }),
          createElement("dl", { className: "admin-news-events__detail-grid", children: references }),
        ],
      }),
    ],
  });

  const recoveryPanel = recovery ? createNewsRecoveryPanel(row, recovery, () => {
      // The refreshed timeline can replace the opener or filter the recovered row out.
      if (drawer.close() && !trigger.isConnected) {
        trigger.ownerDocument.querySelector('.admin-news-events [name="news-events-status"]')?.focus();
      }
  }) : null;
  if (recoveryPanel) content.append(recoveryPanel.element);

  const drawer = AdminDrawer({
    title: recoveryOnly ? "Saved publication recovery" : isNews ? "News publication detail" : "World event detail",
    className: "admin-news-events__drawer",
    content,
  });
  drawer.element.addEventListener("admin-dialog-close", (event) => {
    publication?.close();
    recoveryPanel?.close();
    drawer.destroy();
    onClose?.(event.detail.reason);
  }, { once: true });
  drawer.open(trigger);
  publication?.load();
  return drawer;
}
