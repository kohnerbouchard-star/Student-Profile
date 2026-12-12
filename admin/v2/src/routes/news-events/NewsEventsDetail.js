import { AdminDrawer } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { createPublicationSection } from "./NewsEventsPublication.js";
import { createNewsRecoveryPanel } from "./NewsEventsRecoveryPanel.js";
import { formatTime, publicationStatusLabel, safeText, statusBadge, titleCase, typeBadge } from "./NewsEventsViewHelpers.js";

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
  const newsDetails = isNews ? [
    detailPair("Attempts", row.attemptCount == null ? "Not available" : String(row.attemptCount)),
    detailPair("Last publication error", row.lastErrorCode ? titleCase(row.lastErrorCode) : "None reported"),
    detailPair("Queued", formatTime(row.createdAt)),
    detailPair("Attempt started", formatTime(row.claimedAt)),
    detailPair("Publication effect completed", formatTime(row.completedAt)),
    detailPair("Definition", row.newsDefinitionId),
  ] : [];
  const pairs = isNews
    ? [
      detailPair(recovery ? "Publication status when opened" : "Publication status", publicationStatus),
      detailPair("Player delivery, acknowledgements and decisions", "Unavailable in this view"),
      detailPair("Intended audience", titleCase(row.audience)),
      row.publicationStatus === "failed" && !recovery ? detailPair("Recovery", "Recovery is unavailable for this recorded attempt.") : null,
      ...(publication ? [] : [detailPair("Headline and story text", "Unavailable in this view"), ...newsDetails]),
    ]
    : [
      detailPair("Event key", row.eventKey),
      detailPair("Transition", `${titleCase(row.fromPhase)} → ${titleCase(row.toPhase)}`),
      detailPair("Sequence", row.sequence == null ? "Not available" : String(row.sequence)),
      detailPair("Actor", titleCase(row.actorType)),
      detailPair("Trigger", row.triggerKey || "Not exposed"),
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
      publication?.element,
      publication ? createElement("details", {
        className: "admin-news-events__reference",
        children: [
          createElement("summary", { text: "Reference details" }),
          createElement("dl", { className: "admin-news-events__detail-grid", children: newsDetails }),
        ],
      }) : null,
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
    description: publication || recoveryOnly ? undefined : safeText(row.title, isNews ? "News publication" : "World event", 320),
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
