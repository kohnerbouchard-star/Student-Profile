import { createElement, createId } from "../../components/dom.js";
import { formatAdminDateTime } from "../../core/date-time.js";
import { createAdminErrorEnvelope, normalizeAdminError } from "../../core/error-envelope.js";

const INTERNAL_ID = /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/iu;
const REVIEW_STATE = new Map([
  ["submitted", "Under review"],
  ["revision_requested", "Revision requested"],
  ["approved", "Approved"],
  ["rejected", "Rejected"],
]);

function safeText(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return text.length <= 4000 && !INTERNAL_ID.test(text) ? text : "";
}

function recordedDate(value) {
  return typeof value === "string" && /(?:Z|[+-]\d{2}:\d{2})$/u.test(value)
    && Number.isFinite(Date.parse(value)) ? value : null;
}

function timeField(label, value) {
  return createElement("p", { children: [
    `${label} `, createElement("time", {
      attrs: { datetime: value },
      text: formatAdminDateTime(value, { timeZone: "UTC", seconds: true }),
    }),
  ] });
}

function storyChoice(choice) {
  const { presentation } = choice;
  const version = presentation?.presentationVersion;
  const hasSnapshot = typeof version === "string" && version.length === 68 && /^stp_[0-9a-f]{64}$/u.test(version);
  const option = hasSnapshot && presentation.decisionKey === choice.decisionKey && Array.isArray(presentation.options)
    ? presentation.options.find((entry) => entry?.optionKey === choice.optionKey)
    : null;
  const label = safeText(option?.label);
  const title = label ? safeText(presentation.sceneTitle) : "";
  const question = label ? safeText(presentation.question) : "";
  const explanation = safeText(choice.explanation);
  const feedback = safeText(choice.feedback);
  const decidedAt = recordedDate(choice.decidedAt);
  const rewardIssuedAt = recordedDate(choice.rewardIssuedAt);
  const heading = createElement("h4", { text: title || "Recorded Story choice", attrs: { tabindex: "-1" } });
  const element = createElement("li", {
    className: "admin-player-chronicle__entry",
    children: [
      heading,
      decidedAt ? timeField("Decided", decidedAt) : createElement("p", { text: "Decision time unavailable" }),
      question ? createElement("p", { text: question }) : null,
      createElement("p", { children: [createElement("strong", { text: label ? "Recorded choice" : "Original wording unavailable" }), label ? ` ${label}` : null] }),
      explanation ? createElement("p", { children: [createElement("strong", { text: "Saved explanation" }), ` ${explanation}`] }) : null,
      createElement("p", { text: REVIEW_STATE.get(choice.reviewState) || "Review state unavailable" }),
      feedback ? createElement("p", { children: [createElement("strong", { text: "Review feedback" }), ` ${feedback}`] }) : null,
      rewardIssuedAt ? timeField("Reward recorded", rewardIssuedAt) : null,
      choice.trustAdjustmentRecorded === true ? createElement("p", { text: "Trust adjustment recorded" }) : null,
    ],
  });
  return { element, heading };
}

export function createPlayerStoryChronicle({ allowed, playerRef, read }) {
  const titleId = createId("admin-player-chronicle");
  const root = createElement("section", {
    className: "admin-players-route__detail-section admin-player-chronicle",
    attrs: { "aria-labelledby": titleId },
    children: createElement("h3", { attrs: { id: titleId }, text: "Story choice history" }),
  });
  if (!allowed || !playerRef || typeof read !== "function") {
    root.append(createElement("p", {
      className: "admin-u-muted",
      text: allowed ? "Story choice history is unavailable for this player." : "Contracts permission is required to view this history.",
    }));
    return { element: root };
  }

  const bodyId = createId("admin-player-chronicle-content");
  const toggle = createElement("button", {
    className: "admin-button admin-button--quiet admin-player-chronicle__toggle",
    attrs: { type: "button", "aria-controls": bodyId, "aria-expanded": "false" },
    text: "Show history",
  });
  const list = createElement("ol", {
    className: "admin-player-chronicle__entries",
    attrs: { role: "list", "aria-label": "Recorded Story choices" },
  });
  const status = createElement("p", { className: "admin-u-muted", attrs: { role: "status" } });
  const failure = createElement("p", { className: "admin-player-chronicle__error", attrs: { role: "alert" } });
  const next = createElement("button", {
    className: "admin-button admin-button--quiet admin-player-chronicle__next",
    attrs: { type: "button", hidden: true },
    text: "Load older choices",
  });
  const body = createElement("div", {
    className: "admin-player-chronicle__body",
    attrs: { id: bodyId, hidden: true },
    children: [status, list, failure, next],
  });
  root.append(toggle, body);

  let inFlight = null;
  let cursor = null;
  let disposed = false;

  function cancel() {
    const active = inFlight;
    inFlight = null;
    active?.abort();
  }

  async function load() {
    if (disposed || body.hidden || inFlight) return;
    const request = new AbortController();
    inFlight = request;
    body.setAttribute("aria-busy", "true");
    next.setAttribute("aria-disabled", "true");
    status.textContent = "Loading Story choices…";
    failure.textContent = "";
    try {
      const page = await read({ playerRef, cursor, signal: request.signal });
      if (inFlight !== request) return;
      if (page.nextCursor !== null && (page.nextCursor === cursor || !page.choices.length)) {
        throw createAdminErrorEnvelope({ code: "INVALID_RESPONSE", retryable: true });
      }
      const entries = page.choices.map(storyChoice);
      list.append(...entries.map(({ element }) => element));
      cursor = page.nextCursor;
      status.textContent = list.children.length
        ? "" : "No Story choices have been recorded for this player.";
      if (document.activeElement === next) {
        const firstAdded = entries[0]?.heading;
        if (firstAdded) {
          firstAdded.focus({ preventScroll: true });
          firstAdded.scrollIntoView({ block: "start" });
        } else {
          toggle.focus();
        }
      }
      next.textContent = "Load older choices";
      next.hidden = cursor === null;
    } catch (error) {
      if (inFlight !== request) return;
      const envelope = normalizeAdminError(error);
      status.textContent = "";
      failure.textContent = envelope.userMessage;
      next.textContent = "Retry history";
      next.hidden = !envelope.retryable;
      if (document.activeElement === next) {
        if (envelope.retryable) next.scrollIntoView({ block: "nearest" });
        else toggle.focus();
      }
    } finally {
      if (inFlight === request) {
        inFlight = null;
        body.removeAttribute("aria-busy");
        next.removeAttribute("aria-disabled");
      }
    }
  }

  toggle.addEventListener("click", () => {
    const opening = body.hidden;
    body.hidden = !opening;
    toggle.setAttribute("aria-expanded", String(opening));
    toggle.textContent = opening ? "Hide history" : "Show history";
    if (opening) {
      void load();
    } else {
      cancel();
      cursor = null;
      list.replaceChildren();
      next.hidden = true;
    }
  });
  next.addEventListener("click", load);
  return {
    element: root,
    destroy() {
      disposed = true;
      cancel();
    },
  };
}
