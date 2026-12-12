import { renderStatusPill } from "../../components/ui.js";
import { escapeHtml } from "../../core/format.js";
import { renderChronicleTime, renderRecordedStoryChoice } from "./chronicle-choice-view.js";

const ROUTE_STATUSES = Object.freeze({ open: "Open", restricted: "Restricted", closed: "Closed" });
const ROUTE_REASONS = Object.freeze({
  normal: "Normal conditions", shortage: "Shortage", meridian_disruption: "Meridian disruption", war: "War", recovery: "Recovery",
});
const LOCATION_AVAILABILITY = Object.freeze({ normal: "Normal", shortage: "Shortage", conflict: "Conflict", closed: "Closed" });
const EFFECT_STATES = Object.freeze({
  current: ["Still in effect when checked", "cyan"],
  superseded: ["Superseded", "neutral"],
  unknown: ["Current state unavailable", "amber"],
});

function renderExactTime(instant) {
  return `<time datetime="${escapeHtml(instant)}"><span>${escapeHtml(instant.slice(0, 10))}</span> <span>${escapeHtml(instant.slice(11, -1))} UTC</span></time>`;
}

function renderCashReceipt(receipt) {
  const amount = receipt.signedAmount.startsWith("-") ? receipt.signedAmount : `+${receipt.signedAmount}`;
  return `<strong>${escapeHtml(`${amount} ${receipt.currencyCode}`)}</strong>${renderExactTime(receipt.postedAt)}`;
}

function renderMarketBulletin({ headline, explanation, postedAt }) {
  return `<h4>${escapeHtml(headline)}</h4>
    <p class="player-terminal-chronicle-outcome">Posted ${renderExactTime(postedAt)}</p>
    <p class="player-terminal-chronicle-bulletin-copy">${escapeHtml(explanation)}</p>`;
}

function multiplier(basisPoints) {
  return `×${(basisPoints / 10000).toFixed(4).replace(/\.?0+$/u, "")}`;
}

function renderRouteReceipt(receipt) {
  const from = receipt.fromLocationName || "Unknown origin";
  const to = receipt.toLocationName || "unknown destination";
  return `<h4>${escapeHtml(from)} to ${escapeHtml(to)}</h4>
    ${renderStatusPill(...EFFECT_STATES[receipt.effectState])}
    <dl class="player-terminal-chronicle-route-facts">
      <div><dt>Applied status</dt><dd>${ROUTE_STATUSES[receipt.appliedStatus]}</dd></div>
      <div><dt>Reason</dt><dd>${ROUTE_REASONS[receipt.reason]}</dd></div>
      <div><dt>Cost multiplier</dt><dd>${multiplier(receipt.costMultiplierBasisPoints)}</dd></div>
      <div><dt>Duration multiplier</dt><dd>${multiplier(receipt.durationMultiplierBasisPoints)}</dd></div>
    </dl>
    <p class="player-terminal-chronicle-route-applied">Applied ${renderExactTime(receipt.appliedAt)}</p>`;
}

function renderLocationReceipt({ locationName, appliedAvailability, appliedAt, effectState }) {
  return `<h4>${escapeHtml(locationName || "Unknown location")}</h4>
    ${renderStatusPill(...EFFECT_STATES[effectState])}
    <p class="player-terminal-chronicle-outcome">Recorded availability <strong>${LOCATION_AVAILABILITY[appliedAvailability]}</strong></p>
    <p class="player-terminal-chronicle-outcome">Applied ${renderExactTime(appliedAt)}</p>`;
}

function renderLinkedChoice(row, { canOpenContracts, receiptElementId }) {
  if (row.state === "saved") return renderRecordedStoryChoice(row.choice, { title: row.title });
  return `<header class="player-terminal-chronicle-record-heading">
      <h4>${escapeHtml(row.title)}</h4>${renderStatusPill("Awaiting first choice", "amber")}
    </header>
    ${row.deadlineAt ? `<p class="player-terminal-chronicle-outcome">Due ${renderChronicleTime(row.deadlineAt)}</p>` : ""}
    ${row.expiresAt ? `<p class="player-terminal-chronicle-outcome">Expires ${renderChronicleTime(row.expiresAt)}</p>` : ""}
    <p class="player-terminal-chronicle-outcome">${canOpenContracts
      ? `<button class="player-terminal-secondary-button" type="button" id="${escapeHtml(`${receiptElementId}-continue`)}"
          data-chronicle-linked-choice="${escapeHtml(row.storyContractRef)}" aria-label="${escapeHtml(`Continue ${row.title} in Contracts`)}">Continue in Contracts</button>`
      : "Contracts are unavailable for this session."}</p>`;
}

function renderFxReceipt({ authorizedAt, eligibleAt, currencyCodes, fixing }) {
  return `<h4>${fixing ? "Included in the class FX fixing" : "Queued for an eligible FX fixing"}</h4>
    <dl class="player-terminal-chronicle-fx-facts">
      <div><dt>Currencies</dt><dd>${escapeHtml(currencyCodes.join(", "))}</dd></div>
      <div><dt>Authorized</dt><dd>${renderExactTime(authorizedAt)}</dd></div>
      <div><dt>Eligible from</dt><dd>${renderExactTime(eligibleAt)}</dd></div>
      ${fixing ? `<div><dt>Class fixing date</dt><dd><time datetime="${escapeHtml(fixing.localDate)}">${escapeHtml(fixing.localDate)}</time> · ${escapeHtml(fixing.timeZone)}</dd></div>
        <div><dt>Fixing effective time</dt><dd>${renderExactTime(fixing.effectiveAt)}</dd></div>` : ""}
    </dl>`;
}

export const CHRONICLE_DELIVERY_EFFECTS = Object.freeze({
  cash: {
    summary: "Posted Story cash", list: "Posted cash receipts", action: "posted cash",
    loading: "Loading posted Story cash…",
    empty: "No posted Story cash activity for this delivery.",
    unavailable: "Posted Story cash is unavailable.",
    moreUnavailable: "More posted Story cash could not be loaded.",
    moreLoaded: "More posted cash activity loaded.", end: "All posted cash activity is shown.",
    renderReceipt: renderCashReceipt,
  },
  routes: {
    summary: "Class route effects", list: "Recorded class route effects", action: "route effects",
    loading: "Loading class route effects…",
    empty: "No class route effects are recorded for this delivery.",
    unavailable: "Class route effects are unavailable.",
    moreUnavailable: "More class route effects could not be loaded.",
    moreLoaded: "More class route effects loaded.", end: "All class route effects are shown.",
    renderReceipt: renderRouteReceipt,
  },
  locations: {
    summary: "Class location effects", list: "Recorded class location effects", action: "location effects",
    loading: "Loading class location effects…",
    empty: "No class location effects are recorded for this delivery.",
    unavailable: "Class location effects are unavailable.",
    moreUnavailable: "More class location effects could not be loaded.",
    moreLoaded: "More class location effects loaded.", end: "All class location effects are shown.",
    renderReceipt: renderLocationReceipt,
  },
  linked: {
    summary: "Related Story choices", list: "Related Story choices", action: "related choices",
    loading: "Loading related Story choices…",
    empty: "No pending or saved Story choices are recorded for this delivery.",
    unavailable: "Related Story choices are unavailable.",
    renderReceipt: renderLinkedChoice,
  },
  fx: {
    summary: "Class FX fixing effects", list: "Story FX fixing receipts", action: "FX fixing effects",
    loading: "Loading class FX fixing effects…",
    empty: "No class FX fixing effects are recorded for this delivery.",
    unavailable: "Class FX fixing effects are unavailable.",
    moreUnavailable: "More class FX fixing effects could not be loaded.",
    moreLoaded: "More class FX fixing effects loaded.", end: "All class FX fixing effects are shown.",
    renderReceipt: renderFxReceipt,
  },
  bulletins: {
    summary: "Market bulletins", list: "Posted Market bulletins", action: "Market bulletins",
    loading: "Loading Market bulletins…",
    empty: "No public Market bulletins to show for this delivery.",
    unavailable: "Market bulletins couldn’t load.",
    moreUnavailable: "Older Market bulletins couldn’t load.",
    moreLoaded: "Older Market bulletins loaded.", end: "All Market bulletins are shown.",
    renderReceipt: renderMarketBulletin,
  },
});

export function renderDeliveryEffects(deliveryId) {
  return Object.entries(CHRONICLE_DELIVERY_EFFECTS).map(([section, { summary }]) => `
    <details class="player-terminal-chronicle-effect" data-chronicle-effect="${section}" data-chronicle-delivery="${escapeHtml(deliveryId)}">
      <summary id="chronicle-${escapeHtml(deliveryId)}-${section}">${summary}</summary>
      <p class="player-terminal-chronicle-effect-status" data-chronicle-effect-status role="status"></p>
      <div data-chronicle-effect-content></div>
    </details>`).join("");
}
