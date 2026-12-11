import { isExactStoryTimestamp, isStoryDeliveryRef } from "../../api/admin-api-protocol.js";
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
const WORLD_EFFECT_STATE = new Map([
  ["current", "Still in effect at last check"],
  ["superseded", "Superseded at last check"],
]);
const ROUTE_APPLIED_STATE = new Map([
  ["open", "Recorded as open"],
  ["restricted", "Recorded as restricted"],
  ["closed", "Recorded as closed"],
]);
const ROUTE_REASON = new Map([
  ["normal", "Normal operations"],
  ["shortage", "Shortage"],
  ["meridian_disruption", "Meridian disruption"],
  ["war", "War"],
  ["recovery", "Recovery"],
]);
const LOCATION_AVAILABILITY = new Map([
  ["normal", "Normal"],
  ["shortage", "Shortage"],
  ["conflict", "Conflict"],
  ["closed", "Closed"],
]);
const ROUTE_PERCENT = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 });
const HISTORY_COPY = {
  pending: {
    title: "Pending Story choices", show: "Show pending choices", hide: "Hide pending choices",
    loading: "Loading pending Story choices…", empty: "No Story choices are pending.",
    list: "Pending Story Contracts", render: pendingStoryChoice, loadError: "Pending Story choices could not load.",
    refresh: {
      label: "Refresh pending choices", retry: "Retry pending choices",
      stale: "Pending Story choices could not refresh. Showing the last successful check.",
      staleEmpty: "Pending Story choices could not refresh. The last check found no pending choices.",
    },
  },
  choices: {
    title: "Story choice history", show: "Show history", hide: "Hide history", older: "Load older choices",
    loading: "Loading Story choices…", retry: "Retry history", empty: "No Story choices have been recorded for this player.",
    list: "Recorded Story choices", render: storyChoice,
  },
  deliveries: {
    title: "Story delivery history", show: "Show deliveries", hide: "Hide deliveries", older: "Load older deliveries",
    loading: "Loading Story deliveries…", retry: "Retry deliveries", empty: "No Story deliveries have been recorded for this player.",
    list: "Recorded Story deliveries", render: storyDelivery,
    refresh: {
      label: "Refresh deliveries", retry: "Retry deliveries",
      stale: "Delivery history could not refresh. Showing the last loaded deliveries.",
      staleEmpty: "Delivery history could not refresh. The last read found no matching deliveries.",
    },
  },
  linked: {
    title: "Related Story choices", show: "Show related Story choices", hide: "Hide related Story choices",
    loading: "Loading related Story choices…", empty: "No related choices to show for this delivery.",
    list: "Choices related to this delivery", render: linkedStoryChoice, loadError: "Related Story choices could not load.",
    refresh: {
      label: "Refresh related choices", retry: "Retry related choices",
      stale: "Related Story choices could not refresh. Showing the last successful check.",
      staleEmpty: "Related Story choices could not refresh. The last check found no related choices.",
    },
  },
  cash: {
    title: "Posted cash activity", show: "Show posted cash activity", hide: "Hide posted cash activity", older: "Load older cash entries",
    loading: "Loading posted cash activity…", retry: "Retry cash activity", empty: "No posted cash activity was recorded for this delivery.",
    list: "Posted cash entries", render: storyCashEntry, loadError: "Posted cash activity could not load.",
  },
  routes: {
    title: "Class route effects", show: "Show class route effects", hide: "Hide class route effects", older: "Load older route effects",
    loading: "Loading class route effects…", retry: "Retry route effects", empty: "No class route effects were recorded for this delivery.",
    list: "Recorded class route effects", render: storyRouteEffect, loadError: "Class route effects could not load.",
    refresh: {
      label: "Refresh route effects", retry: "Retry route refresh",
      stale: "Class route effects could not refresh. Status reflects the last successful check.",
      staleEmpty: "Class route effects could not refresh. The last read found no recorded effects.",
    },
  },
  fx: {
    title: "Class FX effects", show: "Show class FX effects", hide: "Hide class FX effects", older: "Load older FX effects",
    loading: "Loading class FX effects…", retry: "Retry FX effects", empty: "No class FX effects were recorded for this delivery.",
    list: "Recorded class FX effects", render: storyFxEffect, loadError: "Class FX effects could not load.",
    refresh: {
      label: "Refresh FX effects", retry: "Retry FX refresh",
      stale: "Class FX effects could not refresh. Showing the last successful check.",
      staleEmpty: "Class FX effects could not refresh. The last check found no recorded effects.",
    },
  },
  locations: {
    title: "Class location effects", show: "Show class location effects", hide: "Hide class location effects",
    older: "Load older location effects", loading: "Loading class location effects…", retry: "Retry location effects",
    empty: "No class location effects were recorded for this delivery.", list: "Recorded class location effects",
    render: storyLocationEffect, loadError: "Class location effects could not load.",
    refresh: {
      label: "Refresh location effects", retry: "Retry location refresh",
      stale: "Class location effects could not refresh. Status reflects the last successful check.",
      staleEmpty: "Class location effects could not refresh. The last check found no recorded effects.",
    },
  },
};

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

function pendingStoryChoice(choice, { headingTag = "h4", showState = false } = {}) {
  const title = safeText(choice.title);
  const deadline = recordedDate(choice.deadlineAt);
  const expiry = recordedDate(choice.expiresAt);
  const heading = createElement(headingTag, { text: title || "Story Contract", attrs: { tabindex: "-1" } });
  return {
    heading,
    element: createElement("li", {
      className: "admin-player-chronicle__entry",
      children: [
        heading,
        showState ? createElement("p", { className: "admin-player-chronicle__pending", text: "Awaiting first choice" }) : null,
        deadline ? timeField("Deadline", deadline) : null,
        expiry ? timeField("Available until", expiry) : null,
      ],
    }),
  };
}

function storyChoice(choice, { headingTag = "h4" } = {}) {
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
  const heading = createElement(headingTag, { text: title || "Recorded Story choice", attrs: { tabindex: "-1" } });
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

function linkedStoryChoice(entry) {
  return entry.state === "pending"
    ? pendingStoryChoice(entry, { headingTag: "h5", showState: true })
    : storyChoice(entry.choice, { headingTag: "h5" });
}

function deliveryTime(label, value) {
  if (!isExactStoryTimestamp(value)) return null;
  return createElement("p", { children: [
    `${label} `,
    createElement("time", { attrs: { datetime: value }, text: `${value.slice(0, 10)} ${value.slice(11, -1)} UTC` }),
  ] });
}

function storyDelivery(delivery, context) {
  const heading = createElement("h4", { text: safeText(delivery.title) || "Story delivery", attrs: { tabindex: "-1" } });
  const summary = safeText(delivery.summary);
  const related = isStoryDeliveryRef(delivery.deliveryId) ? ["linked", "cash", "routes", "fx", "locations"].map((section) =>
    createHistorySection({ ...context, delivery: delivery.deliveryId }, section)) : [];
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
      ...related.map(({ element }) => element),
    ],
  });
  return { element, heading, destroy: () => related.forEach((section) => section.destroy?.()) };
}

function storyCashEntry(entry) {
  const amount = typeof entry.signedAmount === "string" && entry.signedAmount === entry.signedAmount.trim()
    && /^[+-]?\d+(?:\.\d+)?$/u.test(entry.signedAmount) ? entry.signedAmount : "";
  const currency = typeof entry.currencyCode === "string" && entry.currencyCode === entry.currencyCode.trim()
    && /^[A-Z0-9]{3,16}$/u.test(entry.currencyCode) ? entry.currencyCode : "";
  const sign = /^[0-9]/u.test(amount) && /[1-9]/u.test(amount) ? "+" : "";
  const heading = createElement("h5", {
    className: "admin-player-chronicle__cash-amount",
    text: amount && currency ? `${sign}${amount} ${currency}` : "Posted amount unavailable",
    attrs: { tabindex: "-1" },
  });
  return {
    heading,
    element: createElement("li", {
      className: "admin-player-chronicle__entry",
      children: [heading, deliveryTime("Posted", entry.postedAt) || createElement("p", { text: "Posting time unavailable" })],
    }),
  };
}

function routeMultiplier(value) {
  return Number.isInteger(value) && value >= 1_000 && value <= 50_000 ? ROUTE_PERCENT.format(value / 10_000) : "";
}

function storyRouteEffect(entry) {
  const from = safeText(entry.fromLocationName);
  const to = safeText(entry.toLocationName);
  const appliedStatus = ROUTE_APPLIED_STATE.get(entry.appliedStatus);
  const reason = ROUTE_REASON.get(entry.reason);
  const cost = routeMultiplier(entry.costMultiplierBasisPoints);
  const duration = routeMultiplier(entry.durationMultiplierBasisPoints);
  const heading = createElement("h5", {
    text: from || to ? `${from || "Unknown origin"} to ${to || "unknown destination"}` : "Route name unavailable",
    attrs: { tabindex: "-1" },
  });
  return {
    heading,
    element: createElement("li", {
      className: "admin-player-chronicle__entry",
      children: [
        heading,
        createElement("p", { children: [createElement("strong", {
          text: WORLD_EFFECT_STATE.get(entry.effectState) || "Current state unavailable",
        })] }),
        createElement("p", { text: appliedStatus
          ? `${appliedStatus}${reason ? ` · ${reason}` : ""}` : "Applied status unavailable" }),
        deliveryTime("Applied", entry.appliedAt) || createElement("p", { text: "Application time unavailable" }),
        cost ? createElement("p", { text: `Applied travel cost ${cost} of normal` }) : null,
        duration ? createElement("p", { text: `Applied travel time ${duration} of normal` }) : null,
      ],
    }),
  };
}

function storyFxEffect(entry) {
  const { fixing } = entry;
  const heading = createElement("h5", {
    attrs: { tabindex: "-1" },
    text: fixing ? "Included in the class FX fixing" : "Queued for an eligible FX fixing",
  });
  return {
    heading,
    element: createElement("li", {
      className: "admin-player-chronicle__entry",
      children: [
        heading,
        createElement("p", { text: `Currencies ${entry.currencyCodes.join(", ")}` }),
        fixing ? createElement("p", { children: [
          "Fixing date ", createElement("time", { attrs: { datetime: fixing.localDate }, text: fixing.localDate }), ` · ${fixing.timeZone}`,
        ] }) : null,
        fixing ? deliveryTime("Fixing effective", fixing.effectiveAt) : null,
        deliveryTime("Authorized", entry.authorizedAt),
        deliveryTime("Eligible from", entry.eligibleAt),
      ],
    }),
  };
}

function storyLocationEffect(entry) {
  const heading = createElement("h5", {
    text: safeText(entry.locationName) || "Location name unavailable",
    attrs: { tabindex: "-1" },
  });
  return {
    heading,
    element: createElement("li", {
      className: "admin-player-chronicle__entry",
      children: [
        heading,
        createElement("p", { children: [createElement("strong", {
          text: WORLD_EFFECT_STATE.get(entry.effectState) || "Current state unavailable",
        })] }),
        createElement("p", { text: `Recorded availability · ${LOCATION_AVAILABILITY.get(entry.appliedAvailability)}` }),
        deliveryTime("Applied", entry.appliedAt),
      ],
    }),
  };
}

function createHistorySection({ allowed, playerRef, read, delivery }, section) {
  const deliveries = section === "deliveries";
  const deliveryDetail = delivery != null;
  const copy = HISTORY_COPY[section];
  const renderContext = { allowed, playerRef, read };
  const titleId = createId("admin-player-chronicle");
  const root = createElement("section", {
    className: deliveryDetail ? "admin-player-chronicle__delivery-detail" : "admin-players-route__detail-section admin-player-chronicle",
    attrs: deliveryDetail ? { "aria-label": copy.title } : { "aria-labelledby": titleId },
    children: deliveryDetail ? null : createElement("h3", { attrs: { id: titleId }, text: copy.title }),
  });
  if (!allowed || !playerRef || typeof read !== "function") {
    root.append(createElement("p", {
      className: "admin-u-muted",
      text: allowed ? `${copy.title} is unavailable for this player.` : "Contracts permission is required to view this history.",
    }));
    return { element: root };
  }

  const bodyId = createId("admin-player-chronicle-content");
  const toggle = createElement("button", {
    className: "admin-button admin-button--quiet admin-player-chronicle__toggle",
    attrs: { type: "button", "aria-controls": bodyId, "aria-expanded": "false" },
    text: copy.show,
  });
  const list = createElement("ol", {
    className: "admin-player-chronicle__entries",
    attrs: { role: "list", "aria-label": copy.list },
  });
  const filter = deliveries ? AdminField({
    name: "story-delivery-filter", label: "Delivery filter", type: "select", value: "all",
    options: [{ value: "all", label: "All deliveries" }, { value: "required", label: "Awaiting required acknowledgement" }],
  }) : null;
  const refresh = copy.refresh ? createElement("button", {
    className: "admin-button admin-button--quiet", attrs: { type: "button" }, text: copy.refresh.label,
  }) : null;
  const controls = refresh ? createElement("div", {
    className: "admin-player-chronicle__controls", children: [filter?.element, refresh],
  }) : null;
  const status = createElement("p", { className: "admin-u-muted", attrs: { role: "status" } });
  const failure = createElement("p", { className: "admin-player-chronicle__error", attrs: { role: "alert" } });
  const next = copy.older ? createElement("button", {
    className: "admin-button admin-button--quiet admin-player-chronicle__next",
    attrs: { type: "button", hidden: true },
    text: copy.older,
  }) : null;
  const body = createElement("div", {
    className: "admin-player-chronicle__body",
    attrs: { id: bodyId, hidden: true },
    children: controls ? [controls, status, failure, list, next] : [status, list, failure, next],
  });
  root.append(toggle, body);

  let inFlight = null;
  let cursor = null;
  let hasLoaded = false;
  let disposed = false;
  const renderedEntries = [];

  function cancel() {
    const active = inFlight;
    inFlight = null;
    active?.abort();
  }

  function reset() {
    cancel();
    cursor = null;
    hasLoaded = false;
    if (refresh) refresh.textContent = copy.refresh.label;
    clearEntries();
    if (next) next.hidden = true;
  }

  function clearEntries() {
    renderedEntries.splice(0).forEach((entry) => entry.destroy?.());
    list.replaceChildren();
  }

  async function load(replace = false) {
    if (disposed || body.hidden || inFlight) return;
    const request = new AbortController();
    const pageCursor = replace ? null : cursor;
    const currentFilter = filter?.getValue() || "all";
    inFlight = request;
    body.setAttribute("aria-busy", "true");
    next?.setAttribute("aria-disabled", "true");
    refresh?.setAttribute("aria-disabled", "true");
    status.textContent = copy.loading;
    failure.textContent = "";
    try {
      const page = await read({ playerRef, section, filter: currentFilter, delivery, cursor: pageCursor, signal: request.signal });
      if (inFlight !== request) return;
      const records = page[section];
      if (page.nextCursor !== null && (!next || page.nextCursor === pageCursor || !records.length)) {
        throw createAdminErrorEnvelope({ code: "INVALID_RESPONSE", retryable: true });
      }
      const entries = records.map((record) => copy.render(record, renderContext));
      if (replace) clearEntries();
      renderedEntries.push(...entries);
      list.append(...entries.map(({ element }) => element));
      cursor = page.nextCursor;
      hasLoaded = true;
      if (refresh) refresh.textContent = copy.refresh.label;
      status.textContent = list.children.length ? "" : currentFilter === "required"
        ? "No deliveries are awaiting required acknowledgement." : copy.empty;
      if (next && document.activeElement === next) {
        const firstAdded = entries[0]?.heading;
        if (firstAdded) {
          firstAdded.focus({ preventScroll: true });
          firstAdded.scrollIntoView({ block: "start" });
        } else {
          toggle.focus();
        }
      }
      if (next) {
        next.textContent = copy.older;
        next.hidden = cursor === null;
      }
    } catch (error) {
      if (inFlight !== request) return;
      const envelope = normalizeAdminError(error);
      status.textContent = "";
      if ((deliveries || deliveryDetail || !next) && !envelope.retryable) {
        clearEntries();
        hasLoaded = false;
      }
      failure.textContent = replace && hasLoaded
        ? (list.children.length ? copy.refresh.stale : copy.refresh.staleEmpty)
        : copy.loadError ? `${copy.loadError} ${envelope.userMessage}` : envelope.userMessage;
      const nextFocused = document.activeElement === next;
      if (replace && refresh) {
        refresh.textContent = envelope.retryable ? copy.refresh.retry : copy.refresh.label;
        if (next) next.hidden = true;
      } else if (next) {
        next.textContent = copy.retry;
        next.hidden = !envelope.retryable;
      }
      if (next && nextFocused) {
        if (!next.hidden) next.scrollIntoView({ block: "nearest" });
        else toggle.focus();
      }
    } finally {
      if (inFlight === request) {
        inFlight = null;
        body.removeAttribute("aria-busy");
        next?.removeAttribute("aria-disabled");
        refresh?.removeAttribute("aria-disabled");
      }
    }
  }

  toggle.addEventListener("click", () => {
    const opening = body.hidden;
    body.hidden = !opening;
    toggle.setAttribute("aria-expanded", String(opening));
    toggle.textContent = opening ? copy.hide : copy.show;
    if (opening) {
      void load(!next);
    } else {
      reset();
    }
  });
  next?.addEventListener("click", () => void load());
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
      clearEntries();
    },
  };
}

export function createPlayerStoryChronicle(options) {
  const choices = createHistorySection(options, "choices");
  if (!options.allowed || !options.playerRef || typeof options.read !== "function") return choices;
  const pending = createHistorySection(options, "pending");
  const deliveries = createHistorySection(options, "deliveries");
  const element = document.createDocumentFragment();
  element.append(pending.element, choices.element, deliveries.element);
  return {
    element,
    destroy() {
      pending.destroy?.();
      choices.destroy?.();
      deliveries.destroy?.();
    },
  };
}
