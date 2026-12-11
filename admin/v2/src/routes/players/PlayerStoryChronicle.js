import { AdminField } from "../../components/AdminField.js";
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

function deliveryTime(label, value) {
  if (typeof value !== "string" || value.length !== 27 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u.test(value)
    || !Number.isFinite(Date.parse(value))) return null;
  return createElement("p", { children: [
    `${label} `,
    createElement("time", { attrs: { datetime: value }, text: `${value.slice(0, 10)} ${value.slice(11, -1)} UTC` }),
  ] });
}

function storyDelivery(delivery) {
  const heading = createElement("h4", { text: safeText(delivery.title) || "Story delivery", attrs: { tabindex: "-1" } });
  const summary = safeText(delivery.summary);
  const element = createElement("li", {
    className: "admin-player-chronicle__entry",
    children: [
      heading,
      delivery.awaitingAcknowledgement === true
        ? createElement("p", { className: "admin-player-chronicle__pending", text: "Awaiting acknowledgement" })
        : null,
      deliveryTime("Delivered", delivery.deliveredAt) || createElement("p", { text: "Delivery time unavailable" }),
      deliveryTime("Seen", delivery.seenAt),
      deliveryTime("Acknowledged", delivery.acknowledgedAt),
      deliveryTime("Dismissed", delivery.dismissedAt),
      summary ? createElement("p", { text: summary }) : null,
    ],
  });
  return { element, heading };
}

function createHistorySection({ allowed, playerRef, read }, section) {
  const deliveries = section === "deliveries";
  const title = deliveries ? "Story delivery history" : "Story choice history";
  const loadLabel = deliveries ? "Load older deliveries" : "Load older choices";
  const showLabel = deliveries ? "Show deliveries" : "Show history";
  const titleId = createId("admin-player-chronicle");
  const root = createElement("section", {
    className: "admin-players-route__detail-section admin-player-chronicle",
    attrs: { "aria-labelledby": titleId },
    children: createElement("h3", { attrs: { id: titleId }, text: title }),
  });
  if (!allowed || !playerRef || typeof read !== "function") {
    root.append(createElement("p", {
      className: "admin-u-muted",
      text: allowed ? `${title} is unavailable for this player.` : "Contracts permission is required to view this history.",
    }));
    return { element: root };
  }

  const bodyId = createId("admin-player-chronicle-content");
  const toggle = createElement("button", {
    className: "admin-button admin-button--quiet admin-player-chronicle__toggle",
    attrs: { type: "button", "aria-controls": bodyId, "aria-expanded": "false" },
    text: showLabel,
  });
  const list = createElement("ol", {
    className: "admin-player-chronicle__entries",
    attrs: { role: "list", "aria-label": deliveries ? "Recorded Story deliveries" : "Recorded Story choices" },
  });
  const filter = deliveries ? AdminField({
    name: "story-delivery-filter", label: "Delivery filter", type: "select", value: "all",
    options: [{ value: "all", label: "All deliveries" }, { value: "required", label: "Awaiting required acknowledgement" }],
  }) : null;
  const refresh = deliveries ? createElement("button", {
    className: "admin-button admin-button--quiet", attrs: { type: "button" }, text: "Refresh deliveries",
  }) : null;
  const controls = deliveries ? createElement("div", {
    className: "admin-player-chronicle__controls", children: [filter.element, refresh],
  }) : null;
  const status = createElement("p", { className: "admin-u-muted", attrs: { role: "status" } });
  const failure = createElement("p", { className: "admin-player-chronicle__error", attrs: { role: "alert" } });
  const next = createElement("button", {
    className: "admin-button admin-button--quiet admin-player-chronicle__next",
    attrs: { type: "button", hidden: true },
    text: loadLabel,
  });
  const body = createElement("div", {
    className: "admin-player-chronicle__body",
    attrs: { id: bodyId, hidden: true },
    children: deliveries ? [controls, status, failure, list, next] : [status, list, failure, next],
  });
  root.append(toggle, body);

  let inFlight = null;
  let cursor = null;
  let hasLoaded = false;
  let disposed = false;

  function cancel() {
    const active = inFlight;
    inFlight = null;
    active?.abort();
  }

  function reset() {
    cancel();
    cursor = null;
    hasLoaded = false;
    if (refresh) refresh.textContent = "Refresh deliveries";
    list.replaceChildren();
    next.hidden = true;
  }

  async function load(replace = false) {
    if (disposed || body.hidden || inFlight) return;
    const request = new AbortController();
    const pageCursor = replace ? null : cursor;
    const currentFilter = filter?.getValue() || "all";
    inFlight = request;
    body.setAttribute("aria-busy", "true");
    next.setAttribute("aria-disabled", "true");
    refresh?.setAttribute("aria-disabled", "true");
    status.textContent = deliveries ? "Loading Story deliveries…" : "Loading Story choices…";
    failure.textContent = "";
    try {
      const page = await read({ playerRef, section, filter: currentFilter, cursor: pageCursor, signal: request.signal });
      if (inFlight !== request) return;
      const records = deliveries ? page.deliveries : page.choices;
      if (page.nextCursor !== null && (page.nextCursor === pageCursor || !records.length)) {
        throw createAdminErrorEnvelope({ code: "INVALID_RESPONSE", retryable: true });
      }
      const entries = records.map(deliveries ? storyDelivery : storyChoice);
      if (replace) list.replaceChildren();
      list.append(...entries.map(({ element }) => element));
      cursor = page.nextCursor;
      hasLoaded = true;
      if (refresh) refresh.textContent = "Refresh deliveries";
      status.textContent = list.children.length ? "" : deliveries
        ? currentFilter === "required"
          ? "No deliveries are awaiting required acknowledgement."
          : "No Story deliveries have been recorded for this player."
        : "No Story choices have been recorded for this player.";
      if (document.activeElement === next) {
        const firstAdded = entries[0]?.heading;
        if (firstAdded) {
          firstAdded.focus({ preventScroll: true });
          firstAdded.scrollIntoView({ block: "start" });
        } else {
          toggle.focus();
        }
      }
      next.textContent = loadLabel;
      next.hidden = cursor === null;
    } catch (error) {
      if (inFlight !== request) return;
      const envelope = normalizeAdminError(error);
      status.textContent = "";
      if (deliveries && !envelope.retryable) {
        list.replaceChildren();
        hasLoaded = false;
      }
      failure.textContent = replace && hasLoaded
        ? list.children.length
          ? "Delivery history could not refresh. Showing the last loaded deliveries."
          : "Delivery history could not refresh. The last read found no matching deliveries."
        : envelope.userMessage;
      const nextFocused = document.activeElement === next;
      if (replace && refresh) {
        refresh.textContent = envelope.retryable ? "Retry deliveries" : "Refresh deliveries";
        next.hidden = true;
      } else {
        next.textContent = deliveries ? "Retry deliveries" : "Retry history";
        next.hidden = !envelope.retryable;
      }
      if (nextFocused) {
        if (!next.hidden) next.scrollIntoView({ block: "nearest" });
        else toggle.focus();
      }
    } finally {
      if (inFlight === request) {
        inFlight = null;
        body.removeAttribute("aria-busy");
        next.removeAttribute("aria-disabled");
        refresh?.removeAttribute("aria-disabled");
      }
    }
  }

  toggle.addEventListener("click", () => {
    const opening = body.hidden;
    body.hidden = !opening;
    toggle.setAttribute("aria-expanded", String(opening));
    toggle.textContent = opening ? (deliveries ? "Hide deliveries" : "Hide history") : showLabel;
    if (opening) {
      void load();
    } else {
      reset();
    }
  });
  next.addEventListener("click", () => void load());
  refresh?.addEventListener("click", () => void load(true));
  filter?.control.addEventListener("change", () => {
    reset();
    void load();
  });
  return {
    element: root,
    destroy() {
      disposed = true;
      cancel();
    },
  };
}

export function createPlayerStoryChronicle(options) {
  const choices = createHistorySection(options, "choices");
  if (!options.allowed || !options.playerRef || typeof options.read !== "function") return choices;
  const deliveries = createHistorySection(options, "deliveries");
  const element = document.createDocumentFragment();
  element.append(choices.element, deliveries.element);
  return {
    element,
    destroy() {
      choices.destroy?.();
      deliveries.destroy?.();
    },
  };
}
