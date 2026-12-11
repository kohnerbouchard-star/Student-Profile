import { AdminDrawer, AdminField } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { createPublicationSection } from "./NewsEventsPublication.js";
import { formatTime, publicationStatusLabel, safeText, statusBadge, titleCase, typeBadge } from "./NewsEventsViewHelpers.js";

function detailPair(label, value) {
  return createElement("div", {
    children: [
      createElement("dt", { text: label }),
      createElement("dd", { text: safeText(value, "Not available", 1_000) }),
    ],
  });
}

export function openDetail(row, trigger, { onRecover, readPublication, onClose } = {}) {
  const isNews = row.type === "news";
  const publicationStatus = isNews ? publicationStatusLabel(row.publicationStatus) : null;
  const publication = readPublication ? createPublicationSection(readPublication) : null;
  const newsDetails = isNews ? [
    detailPair("Attempts", String(row.attemptCount ?? 0)),
    detailPair("Last publication error", row.lastErrorCode ? titleCase(row.lastErrorCode) : "None reported"),
    detailPair("Queued", formatTime(row.createdAt)),
    detailPair("Attempt started", formatTime(row.claimedAt)),
    detailPair("Publication effect completed", formatTime(row.completedAt)),
    detailPair("Definition", row.newsDefinitionId),
  ] : [];
  const pairs = isNews
    ? [
      detailPair("Publication status", publicationStatus),
      detailPair("Player delivery, acknowledgements and decisions", "Unavailable in this view"),
      detailPair("Intended audience", titleCase(row.audience)),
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
    children: [
      createElement("div", {
        className: "admin-news-events__detail-badges",
        children: [typeBadge(row.type), statusBadge(row.status, publicationStatus)],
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

  if (isNews && row.status === "failed" && onRecover) {
    const reason = AdminField({
      name: `news-recovery-reason-${row.rowKey}`,
      label: "Recovery reason",
      type: "textarea",
      required: true,
      hint: "Tell us why you’re retrying this event (12–1,000 characters).",
      placeholder: "Explain why this failed publication should be retried.",
      autocomplete: "off",
    });
    reason.control.maxLength = 1_000;
    reason.control.minLength = 12;
    reason.control.rows = 5;
    const recover = createElement("button", {
      className: "admin-button",
      attrs: { type: "button" },
      text: "Recover failed publication",
    });
    recover.addEventListener("click", async () => {
      const value = reason.getValue().trim();
      if (value.length < 12) {
        reason.setError("Enter at least 12 characters explaining the recovery.");
        reason.focus();
        return;
      }
      reason.setError("");
      recover.disabled = true;
      const succeeded = await onRecover(row.rowKey, value);
      if (!succeeded) {
        recover.disabled = false;
        return;
      }
      // The refreshed timeline can replace the opener or filter the recovered row out.
      if (drawer.close() && !trigger.isConnected) {
        trigger.ownerDocument.querySelector('.admin-news-events [name="news-events-status"]')?.focus();
      }
    });
    content.append(createElement("section", {
      className: "admin-news-events__recovery",
      attrs: { "aria-label": "Failed news publication recovery" },
      children: [
        createElement("h3", { text: "Supported recovery action" }),
        createElement("p", { text: "This retries the existing failed campaign effect. It does not create or edit a news item." }),
        reason.element,
        recover,
      ],
    }));
  }

  const drawer = AdminDrawer({
    title: isNews ? "News publication detail" : "World event detail",
    description: publication ? undefined : safeText(row.title, isNews ? "News publication" : "World event", 320),
    className: "admin-news-events__drawer",
    content,
  });
  drawer.element.addEventListener("admin-dialog-close", (event) => {
    publication?.close();
    drawer.destroy();
    onClose?.(event.detail.reason);
  }, { once: true });
  drawer.open(trigger);
  publication?.load();
  return drawer;
}
