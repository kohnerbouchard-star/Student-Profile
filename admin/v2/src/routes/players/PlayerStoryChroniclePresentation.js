import { isExactStoryTimestamp } from "../../api/admin-api-protocol.js";
import { createElement } from "../../components/dom.js";

const INTERNAL_ID = /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/iu;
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

export function safeText(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return text.length <= 4000 && !INTERNAL_ID.test(text) ? text : "";
}

export function deliveryTime(label, value) {
  if (!isExactStoryTimestamp(value)) return null;
  return createElement("p", { children: [
    `${label} `,
    createElement("time", { attrs: { datetime: value }, text: `${value.slice(0, 10)} ${value.slice(11, -1)} UTC` }),
  ] });
}

export function storyCashEntry(entry) {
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

export function storyRouteEffect(entry) {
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

export function storyFxEffect(entry) {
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

export function storyLocationEffect(entry) {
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

export function storyMarketBulletin({ headline, explanation, postedAt }) {
  const heading = createElement("h5", { text: headline, attrs: { tabindex: "-1" } });
  return {
    heading,
    element: createElement("li", {
      className: "admin-player-chronicle__entry",
      children: [
        heading,
        deliveryTime("Posted", postedAt),
        createElement("p", { text: explanation }),
      ],
    }),
  };
}
