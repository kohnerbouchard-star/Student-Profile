import { renderWorldCountryMap } from "../components/world-country-map.js";
import { canStartTravelQuote, reviewTravelQuote } from "../features/world/travel-quote-review.js";
import { WORLD_REFRESH_ADVISORY_MS } from "../features/world/world-route-view-state.js";
import { DEFAULT_TRAVEL_DRAFT, WORLD_TRAVEL_MODES, worldTravelDestinations } from "../features/world/world-travel-view.js";
import { formatPlayerUtcDateTime } from "../core/date-time.js";
import { escapeHtml, formatCurrency } from "../core/format.js";

function title(value, fallback = "Unavailable") {
  const text = String(value || "").trim();
  return text
    ? text.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
    : fallback;
}

function formatMinorCurrency(value, code) {
  return formatCurrency((Number(value) || 0) / 100, code);
}

function referenceLabel(value, pattern, fallback) {
  const suffix = typeof value === "string" ? value.match(pattern)?.[1] : "";
  return title(suffix?.replace(/_v\d+$/u, ""), fallback);
}

const LOCATION_REFERENCE = /^loc_([a-z0-9_]+)$/u;
const COUNTRY_REFERENCE = /^[a-z0-9][a-z0-9_-]{0,63}$/u;
const isCountryReference = (id) => typeof id === "string" && COUNTRY_REFERENCE.test(id);

function locationLabeler(locations = []) {
  const names = new Map();
  for (const location of locations) {
    const publicLocationId = location?.publicLocationId;
    if (typeof publicLocationId !== "string" || !LOCATION_REFERENCE.test(publicLocationId)) continue;
    const label = typeof location.name === "string" ? location.name.trim() : "";
    names.set(publicLocationId, !names.has(publicLocationId) && label !== publicLocationId ? label : "");
  }
  return (publicId) => names.get(publicId) || referenceLabel(publicId, LOCATION_REFERENCE, "Location unavailable");
}

function countryLabeler(countries) {
  const items = Array.isArray(countries) ? countries : [];
  return (id) => {
    if (!isCountryReference(id)) return "Country unavailable";
    return items.find((country) => country?.id === id)?.name || title(id);
  };
}

function travelTime(value, fallback) {
  const day = typeof value === "string" ? value.match(/^(\d{4}-\d{2}-\d{2})T/u)?.[1] : null;
  if (!day) return escapeHtml(fallback);
  const calendar = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 10) !== day) return escapeHtml(fallback);
  const label = formatPlayerUtcDateTime(value, { seconds: true });
  return label ? `<time datetime="${escapeHtml(value)}">${escapeHtml(label)}</time>` : escapeHtml(fallback);
}

function statusPill(label, tone = "neutral") {
  return `<span class="player-world-status is-${escapeHtml(tone)}">${escapeHtml(label)}</span>`;
}

function worldReadStatus(view, runtimeAvailable) {
  if (!runtimeAvailable) return { label: "Country data only", tone: "warn" };
  if (view.offline) return { label: "Offline · last known conditions", tone: "bad" };
  if (view.state === "loading") return { label: "Refreshing World…", tone: "warn" };
  if (view.state === "unavailable" || (view.updatedAt > 0 && Date.now() - view.updatedAt > WORLD_REFRESH_ADVISORY_MS)) {
    return { label: "Showing last known conditions", tone: "warn" };
  }
  return { label: "Current conditions", tone: "good" };
}

function emptyState(titleText, detail) {
  const body = detail ? `<p>${escapeHtml(detail)}</p>` : "";
  return `<div class="player-world-empty" role="status"><strong>${escapeHtml(titleText)}</strong>${body}</div>`;
}

const campaignPhases = new Map([
  ["arrival", "Arrival"], ["opportunity", "Opportunity"], ["rivalry", "Rivalry"], ["shortage", "Shortage"],
  ["meridian_disruption", "Meridian disruption"], ["open_conflict", "Open conflict"], ["adaptation", "Adaptation"],
  ["reconstruction", "Reconstruction"], ["continued_conflict", "Continued conflict"],
]);

const campaignStatuses = new Map([
  ["active", "Active"], ["paused", "Paused"], ["emergency_disabled", "Disabled"], ["completed", "Completed"],
]);

function renderCampaignHistory(history) {
  const entries = Array.isArray(history) ? history.filter((item) => item && typeof item === "object" && !Array.isArray(item)) : [];
  const records = entries.map((item) => {
    const phase = campaignPhases.get(item.phase) ?? campaignPhases.get(item.toPhase);
    const name = phase ? `${phase} phase` : "Campaign update";
    const update = Number.isSafeInteger(item.sequence) && item.sequence > 0 ? `<small>Update ${item.sequence}</small>` : "";
    const occurred = travelTime(item.occurredAt, "");
    const recorded = occurred ? "" : travelTime(item.createdAt, "");
    const instant = occurred ? `Occurred ${occurred}` : recorded ? `Recorded ${recorded}` : "Time unavailable";
    const summary = typeof item.summary === "string" ? item.summary.trim() : "";
    return `<article><header><strong>${escapeHtml(name)}</strong>${update}</header><small>${instant}</small>${summary ? `<p>${escapeHtml(summary)}</p>` : ""}</article>`;
  }).join("");
  const unavailable = emptyState("Campaign history isn’t available");
  const content = records ? `<div class="player-world-history">${records}</div>`
    + (entries.length < history.length ? emptyState("Some campaign updates aren’t available") : "")
    : Array.isArray(history) && history.length === 0 ? emptyState("No campaign updates recorded yet") : unavailable;
  return `<section class="player-world-campaign-history" aria-labelledby="world-campaign-history-title"><h3 id="world-campaign-history-title">Campaign history</h3>${content}</section>`;
}

function renderCampaign(campaign) {
  if (!campaign) return emptyState("Campaign details aren’t available");
  // The legacy field records locations named in Campaign commands.
  const locationTargeting = campaign.currentLocationAffected === true
    ? "Current location listed"
    : campaign.currentLocationAffected === false ? "No match shown" : "Unavailable";
  const phase = campaignPhases.get(campaign.phase) ?? "Phase unavailable";
  const status = campaignStatuses.get(campaign.status) ?? "Status unavailable";
  const latest = Number.isSafeInteger(campaign.sequence) && campaign.sequence >= 0
    ? (campaign.sequence ? `#${campaign.sequence}` : "None yet") : "Unavailable";
  const outcome = campaign.outcome === "reconstruction" || campaign.outcome === "continued_conflict"
    ? campaignPhases.get(campaign.outcome) : campaign.outcome === null ? "No outcome recorded" : "Unavailable";
  return `<section class="player-world-panel" aria-labelledby="world-campaign-title">
    <header><div><small>CAMPAIGN</small><h2 id="world-campaign-title">${escapeHtml(phase)}</h2></div>${statusPill(status, campaign.status === "active" ? "good" : campaign.status === "paused" || campaign.status === "emergency_disabled" ? "warn" : "neutral")}</header>
    <dl class="player-world-facts"><div><dt>Latest update</dt><dd>${escapeHtml(latest)}</dd></div><div><dt>Location targeting</dt><dd>${locationTargeting}</dd></div><div><dt>Outcome</dt><dd>${escapeHtml(outcome)}</dd></div></dl>
    ${renderCampaignHistory(campaign.history)}
  </section>`;
}

function renderArrivalRecovery(recovery) {
  const pending = recovery.status === "submitting";
  const status = pending ? "Submitting your answers…"
    : recovery.checkedAbsent ? "No Arrival Class is recorded yet."
    : "We couldn’t confirm your Arrival Class. Check whether your answers were recorded.";
  const check = pending ? "" : `<button type="button" class="player-terminal-secondary-button" data-world-arrival-control data-world-action="arrival-check"${recovery.checking ? ' aria-disabled="true"' : ""}>${recovery.checking ? "Checking your Arrival Class…" : "Check your Arrival Class"}</button>`;
  const retry = recovery.canRetry && !recovery.checking ? '<button type="button" class="player-terminal-secondary-button" data-world-arrival-control data-world-action="arrival-retry">Retry original answers</button>' : "";
  return `<section class="player-world-panel" aria-labelledby="world-arrival-title"><header><div><small>ARRIVAL CLASS</small><h2 id="world-arrival-title" tabindex="-1">${pending ? "Submitting answers" : "Check your result"}</h2></div></header><p role="status">${status}</p>${check}${retry}</section>`;
}

function renderArrival(arrival, { capabilities, arrivalRecovery, arrivalDraft = [], arrivalMessage = "" }) {
  if (arrivalRecovery) return renderArrivalRecovery(arrivalRecovery);
  const assignment = arrival?.assignment;
  if (assignment) {
    const scores = Array.isArray(assignment.scores) ? assignment.scores : [];
    return `<section class="player-world-panel" aria-labelledby="world-arrival-title"><header><div><small>ARRIVAL CLASS</small><h2 id="world-arrival-title" tabindex="-1">${escapeHtml(title(assignment.classId))}</h2></div>${statusPill(assignment.source === "admin_override" ? "Assigned by Staff" : "Assigned", "good")}</header><p>${escapeHtml(assignment.explanation || "Your Arrival Class is assigned.")}</p><dl class="player-world-facts"><div><dt>Country</dt><dd>${escapeHtml(title(assignment.countryId))}</dd></div></dl>${scores.length ? `<div class="player-world-score-list" aria-label="Arrival Class scoring">${scores.map((score) => `<span><strong>${escapeHtml(title(score.classId))}</strong><small>${escapeHtml(score.total)}</small></span>`).join("")}</div>` : ""}</section>`;
  }
  const questionnaire = arrival?.questionnaire;
  if (!arrival?.required) {
    return `<section class="player-world-panel" aria-labelledby="world-arrival-title"><header><div><small>ARRIVAL CLASS</small><h2 id="world-arrival-title">No Arrival Class</h2></div>${statusPill("Not required", "neutral")}</header>${emptyState("No questionnaire configured", "This game does not require an Arrival Class questionnaire. World, travel, and residency features remain available.")}</section>`;
  }
  if (!questionnaire) {
    return `<section class="player-world-panel" aria-labelledby="world-arrival-title"><header><div><small>ARRIVAL CLASS</small><h2 id="world-arrival-title">Questionnaire unavailable</h2></div>${statusPill("Configuration required", "warn")}</header>${emptyState("Arrival Class cannot be completed", "This game requires an Arrival Class, but no questionnaire has been published.")}</section>`;
  }
  const enabled = capabilities?.actions?.arrivalClassSubmit === true;
  const selected = new Map(arrivalDraft.map(({ questionId, optionId }) => [questionId, optionId]));
  const fields = questionnaire.questions.map((question, index) => `<fieldset><legend>${escapeHtml(question.prompt)}</legend>${question.options.map((option) => `<label><input type="radio" name="world-answer-${index}" value="${escapeHtml(option.optionId)}" data-question-id="${escapeHtml(question.questionId)}" required ${selected.get(question.questionId) === option.optionId ? "checked" : ""} ${enabled ? "" : "disabled"}><span>${escapeHtml(option.label)}</span></label>`).join("")}</fieldset>`).join("");
  return `<section class="player-world-panel" aria-labelledby="world-arrival-title"><header><div><small>ARRIVAL CLASS</small><h2 id="world-arrival-title" tabindex="-1">Choose how you begin</h2></div></header><p>Submit your answers to see your starting class and how it was chosen. No class permanently blocks economic activity.</p><form data-world-form="arrivalClass" ${enabled ? "" : 'aria-disabled="true"'}><div class="player-world-questionnaire">${fields}</div><p class="player-world-form-status" data-world-form-status role="${arrivalMessage ? "alert" : "status"}" tabindex="-1">${escapeHtml(arrivalMessage)}</p><button class="player-terminal-primary-button" type="submit" ${enabled ? "" : "disabled"}>Submit answers</button></form></section>`;
}

function departureGuidance(recovery) {
  if (recovery.status === "committed") return "Departure confirmed. Check your trip for the latest status.";
  if (recovery.status === "pending") return "We’re waiting to confirm your departure.";
  const lookup = receiptLookupNotice(recovery.stored);
  if (lookup) return lookup;
  return "We couldn’t confirm your departure. Check your trip before trying again."
    + (recovery.canRetry ? " You can also recover the result of your original request." : " If you still can’t confirm it, ask your teacher for help.");
}

function receiptLookupNotice(stored) {
  if (stored?.status === "unavailable") return stored.receipt ? "We couldn’t check for an updated trip receipt." : "We couldn’t check your trip receipt. Your departure is still unconfirmed.";
  if (stored?.status === "missing") return stored.receipt ? "The latest check didn’t find a receipt. The last confirmed details are shown." : "No trip receipt was found. Your departure is still unconfirmed.";
  return "";
}

function renderDepartureCheck(checking) {
  return `<button id="worldDepartureCheck" class="player-terminal-secondary-button" type="button" data-world-action="departure-refresh"${checking ? ' aria-disabled="true"' : ""}>${checking ? "Checking your trip…" : "Check your trip"}</button>`;
}

function renderDepartureClose(recovery) {
  const close = recovery.stored?.close;
  if (!close?.offered || ["pending", "committed"].includes(recovery.status)) return "";
  const notice = {
    unresolved: "The quote is still unresolved. Check your trip or try closing the quote again.",
    cooldown: "You just tried to close this quote. Wait a moment before trying again.",
    unavailable: "We couldn’t confirm that the quote was closed. Check your trip or try again.",
  }[close.status];
  return `<div class="player-world-departure-close">
    ${notice ? `<p role="status">${escapeHtml(notice)}</p>` : ""}
    <button id="worldDepartureClose" class="player-terminal-secondary-button" type="button" data-world-action="departure-close"${recovery.checking ? ' aria-disabled="true"' : ""}>${close.pending ? "Closing quote…" : "Close quote if expired"}</button>
  </div>`;
}

function renderClosedQuote() {
  return `<section class="player-world-confirmation" aria-labelledby="worldClosedQuoteHeading">
    <h3 id="worldClosedQuoteHeading" tabindex="-1">Expired quote closed</h3>
    <p>This quote expired without a departure. It can no longer start a trip.</p>
  </section>`;
}

function renderStoredDeparture(recovery, locationName) {
  const { receipt } = recovery.stored;
  const completed = receipt?.status === "completed";
  const heading = receipt ? (completed ? "Completed trip receipt" : "Trip receipt") : "Check your departure";
  const notice = receiptLookupNotice(recovery.stored) || (!receipt ? "We couldn’t confirm your departure. Check your trip before trying again." : "");
  const details = receipt ? `<p>${escapeHtml(locationName(receipt.fromLocationId))} → ${escapeHtml(locationName(receipt.toLocationId))}</p>
    <dl class="player-world-facts"><div><dt>Status</dt><dd>${completed ? "Completed" : "In progress when checked"}</dd></div><div><dt>Settled fare</dt><dd>${escapeHtml(formatMinorCurrency(receipt.totalCostMinor, receipt.currencyCode))}</dd></div><div><dt>Departed</dt><dd>${travelTime(receipt.departedAt, "Unavailable")}</dd></div><div><dt>${completed ? "Completed" : "Expected arrival"}</dt><dd>${travelTime(completed ? receipt.completedAt : receipt.arrivalAt, "Unavailable")}</dd></div></dl>` : "";
  return `<section class="player-world-trip-receipt" aria-labelledby="worldTravelReceiptHeading"><h3 id="worldTravelReceiptHeading" tabindex="-1">${heading}</h3>${details}
    ${notice ? `<p role="status">${escapeHtml(notice)}</p>` : ""}${renderDepartureCheck(recovery.checking)}${renderDepartureClose(recovery)}
    ${completed ? '<button class="player-terminal-secondary-button" type="button" data-world-action="departure-dismiss">Dismiss receipt</button>' : ""}</section>`;
}

function renderQuote(quote, model, canExecute, recovery, locationName = locationLabeler()) {
  if (recovery) quote = recovery.quote;
  if (recovery?.stored && (!quote || recovery.stored.receipt)) return renderStoredDeparture(recovery, locationName);
  if (!quote && model.travel?.state?.status === "in_transit") return emptyState("Trip in progress", "Finish this trip before requesting another quote.");
  if (!quote) return emptyState("No active quote", "Select a destination and eligible travel modes. Quotes expire and are revalidated at execution.");
  const review = reviewTravelQuote(quote, model);
  const details = review.valid ? `<dl class="player-world-facts"><div><dt>From</dt><dd>${escapeHtml(locationName(quote.fromLocationId))}</dd></div><div><dt>To</dt><dd>${escapeHtml(locationName(quote.toLocationId))}</dd></div><div><dt>Quoted cost</dt><dd>${escapeHtml(formatMinorCurrency(quote.totalCostMinor, quote.currencyCode))}</dd></div><div><dt>Duration</dt><dd>${escapeHtml(quote.totalDurationMinutes)} minutes</dd></div><div><dt>Expires</dt><dd>${travelTime(quote.expiresAt, "Expiry unavailable")}</dd></div></dl><ol>${quote.legs.map(leg => `<li>${escapeHtml(locationName(leg.fromLocationId))} → ${escapeHtml(locationName(leg.toLocationId))} · ${escapeHtml(title(leg.mode))} · ${escapeHtml(formatMinorCurrency(leg.costMinor, quote.currencyCode))} · ${escapeHtml(leg.durationMinutes)} minutes</li>`).join("")}</ol>` : "";
  const guidance = recovery ? departureGuidance(recovery) : review.message;
  const enabled = canExecute && (recovery ? recovery.canRetry && !recovery.checking : review.usable);
  const canCheck = recovery && recovery.status !== "pending";
  const tripCheck = canCheck ? renderDepartureCheck(recovery.checking) + renderDepartureClose(recovery) : "";
  return `<form data-world-form="travelExecute">${review.valid ? "<small>AUTHORITATIVE QUOTE</small>" : ""}<h3>${recovery ? "Check departure" : "Review travel quote"}</h3>${details}<p role="status">${escapeHtml(guidance)}</p><input type="hidden" name="quoteId" value="${review.usable || recovery ? escapeHtml(quote.publicQuoteId) : ""}">${tripCheck}<button class="player-terminal-primary-button" type="submit" ${enabled ? "" : "disabled"}>${recovery ? "Recover departure result" : "Confirm travel"}</button><p class="player-world-form-status" data-world-form-status aria-live="polite"></p></form>`;
}

const routeStatuses = new Map([["open", "Open"], ["restricted", "Restricted"], ["closed", "Closed"]]);
const routeReasons = new Map([
  ["normal", "Normal conditions"], ["shortage", "Shortage"], ["meridian_disruption", "Meridian disruption"],
  ["war", "War"], ["recovery", "Recovery"],
]);
const locationAvailability = new Map([["normal", "Normal"], ["shortage", "Shortage"], ["conflict", "Conflict"], ["closed", "Closed"]]);
const travelStatuses = new Map([["available", "Available"], ["in_transit", "In transit"]]);

function routeModifier(basisPoints) {
  if (basisPoints === 0) return "×0 (outside current range)";
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 1000 || basisPoints > 50_000) return "Unavailable";
  if (basisPoints === 10_000) return "×1 (no change)";
  return `×${(basisPoints / 10_000).toFixed(4).replace(/\.?0+$/u, "")}`;
}

function renderRouteCard(route) {
  const status = routeStatuses.get(route?.status) ?? "Status unavailable";
  const tone = route?.status === "open" ? "good" : route?.status === "closed" ? "bad" : "warn";
  const reason = routeReasons.get(route?.reason) ?? (route?.reason == null ? "No reason recorded" : "Unavailable");
  const name = referenceLabel(route?.publicRouteId, /^rte_([a-z0-9_]+)$/u, "Route unavailable");
  return `<article class="player-world-route-card">
    <h3>${escapeHtml(name)}</h3>${statusPill(status, tone)}
    <dl>
      <div><dt>Restriction reason</dt><dd>${escapeHtml(reason)}</dd></div>
      <div><dt>Fare modifier</dt><dd>${escapeHtml(routeModifier(route?.costMultiplierBasisPoints))}</dd></div>
      <div><dt>Duration modifier</dt><dd>${escapeHtml(routeModifier(route?.durationMultiplierBasisPoints))}</dd></div>
    </dl>
  </article>`;
}

function renderWorldCollection(key, label, rows, open, renderCard) {
  const items = Array.isArray(rows) ? rows : null;
  const content = items === null ? emptyState(`${label} unavailable`)
    : items.length ? items.map(renderCard).join("") : emptyState(`No ${label.toLowerCase()} available`);
  return `<details class="player-world-collection player-world-geography-list" data-world-disclosure="${key}"${open ? " open" : ""}><summary>${label} <span>${items?.length ?? "Unavailable"}</span></summary><div>${content}</div></details>`;
}

function renderLocationAndRoutes(model, quote, capabilities, recovery, draft = DEFAULT_TRAVEL_DRAFT) {
  const travel = model.travel || {};
  const state = travel.state;
  const locations = model.world?.locations;
  const locationName = locationLabeler(Array.isArray(locations) ? locations : []);
  const currentLocation = locationName(state?.currentLocationId);
  const arrival = state?.status === "in_transit" ? travelTime(state.arrivalAt, "Arrival time unavailable")
    : state?.status === "available" ? "Not in transit" : "Arrival time unavailable";
  const locationCard = (location) => {
    const key = location?.availability;
    const tone = key === "normal" ? "good" : key === "closed" ? "bad" : "warn";
    return `<article class="player-world-location-card"><h3>${escapeHtml(locationName(location?.publicLocationId))}</h3>${statusPill(locationAvailability.get(key) ?? "Availability unknown", tone)}</article>`;
  };
  const receipt = recovery?.stored?.receipt;
  const resolvedJourney = receipt?.status === "completed" && receipt.publicJourneyId === travel.activeJourney?.publicJourneyId;
  const activeJourney = resolvedJourney ? null : travel.activeJourney;
  const reviewingReceipt = Boolean(recovery?.stored);
  const canQuote = capabilities?.actions?.travelQuote === true && (!recovery || recovery.closed) && canStartTravelQuote(model);
  const canExecute = capabilities?.actions?.travelExecute === true;
  const canComplete = capabilities?.actions?.travelComplete === true;
  const destinations = worldTravelDestinations(model);
  const selectedDestination = destinations.find(({ publicLocationId }) => publicLocationId === draft.destination);
  const destinationCaption = ({ publicLocationId, availability }) =>
    `${locationName(publicLocationId)} · ${locationAvailability.get(availability)}`;
  const destinationOptions = destinations.map((destination) => {
    const selected = destination === selectedDestination ? " selected" : "";
    return `<option value="${escapeHtml(destination.publicLocationId)}"${selected}>${escapeHtml(destinationCaption(destination))}</option>`;
  }).join("");
  const modeInputs = WORLD_TRAVEL_MODES.map((mode) => {
    const checked = draft.modes.includes(mode) ? " checked" : "";
    return `<label><input type="checkbox" name="allowedModes" value="${mode}"${checked}${canQuote ? "" : " disabled"}><span>${escapeHtml(title(mode))}</span></label>`;
  }).join("");
  return `<section class="player-world-panel player-world-map-panel" aria-labelledby="world-travel-title"><header><div><small>GEOGRAPHY & TRAVEL</small><h2 id="world-travel-title" tabindex="-1">${escapeHtml(currentLocation)}</h2></div>${statusPill(travelStatuses.get(state?.status) ?? "Travel status unavailable", state?.status === "available" ? "good" : "warn")}</header>
    <dl class="player-world-facts"><div><dt>Current location</dt><dd>${escapeHtml(currentLocation)}</dd></div><div><dt>Expected arrival</dt><dd>${arrival}</dd></div></dl>
    ${activeJourney ? `<article class="player-world-journey" role="status"><div><small>ACTIVE JOURNEY</small><strong id="worldActiveJourneyHeading" tabindex="-1">${escapeHtml(locationName(activeJourney.fromLocationId))} → ${escapeHtml(locationName(activeJourney.toLocationId))}</strong><p>${escapeHtml(activeJourney.totalDurationMinutes)} minutes · ${escapeHtml(formatMinorCurrency(activeJourney.totalCostMinor, activeJourney.currencyCode))}</p></div><form data-world-form="travelComplete" data-journey-id="${escapeHtml(activeJourney.publicJourneyId)}"><button class="player-terminal-primary-button" type="submit" ${canComplete ? "" : "disabled"}>Complete eligible arrival</button></form></article>` : ""}
    ${recovery?.closed ? renderClosedQuote() : ""}
    <div class="player-world-travel-grid">
      <form data-world-form="travelQuote" class="player-world-travel-form"${reviewingReceipt ? " hidden" : ""}>
        <label>Destination<select name="toLocationId" required ${canQuote ? "" : "disabled"}><option value="">Choose a stop</option>${destinationOptions}</select></label>
        <p class="player-world-destination-selection" data-world-destination-selection${selectedDestination ? "" : " hidden"}>${selectedDestination ? escapeHtml(destinationCaption(selectedDestination)) : ""}</p>
        <fieldset><legend>Eligible travel modes</legend>${modeInputs}</fieldset>
        <button class="player-terminal-primary-button" type="submit" ${canQuote && destinations.length ? "" : "disabled"}>Calculate authoritative quote</button>
        <p class="player-world-form-status" data-world-form-status aria-live="polite"></p>
      </form>
    <div class="player-world-quote" aria-live="polite">${renderQuote(quote, model, canExecute, recovery?.closed ? null : recovery, locationName)}</div></div>
    ${renderWorldCollection("locations", "Locations", locations, draft.locations, locationCard)}
    ${renderWorldCollection("routes", "Routes", model.world?.routes, draft.routes, renderRouteCard)}
  </section>`;
}

function renderResidency(residency, capabilities, recovery, feedback, countryName, confirmedAbsent) {
  const statusMessage = {
    submitting: "Submitting residency request.",
    confirmed: "The residency request was confirmed. Refresh to check the latest review state.",
    uncertain: "Residency request outcome unconfirmed. Refresh residency without resubmitting. If it remains unconfirmed, contact your administrator.",
    conflict: "Residency snapshots disagree. Refresh residency or contact your administrator before submitting another request.",
    stale: "Current residency is unavailable. Refresh residency before submitting a request.",
  }[recovery];
  const recoveryPanel = statusMessage ? `<div class="player-world-confirmation" role="status"><p>${escapeHtml(statusMessage)}</p>${recovery === "submitting" ? "" : '<button type="button" class="player-terminal-secondary-button" data-world-action="residency-refresh">Refresh residency</button>'}</div>` : "";
  if (!residency) return `<section class="player-world-panel" aria-labelledby="world-residency-title"><header><div><small>RESIDENCY</small><h2 id="world-residency-title">${confirmedAbsent ? "No residency record" : "Residency unavailable"}</h2></div></header>${recoveryPanel}</section>`;
  const declared = residency.eligibleCountryIds;
  const eligible = Array.isArray(declared) && declared.every(isCountryReference)
    ? [...new Set(declared)].filter((id) => id !== residency.currentCountryId) : null;
  const enabled = capabilities?.actions?.residencyRequest === true && !residency.pendingCountryId && !recovery && Boolean(eligible?.length);
  const pill = residency.pendingCountryId ? "Request pending" : recovery ? "Not reconciled" : "Current";
  const currency = /^[A-Z]{3}$/u.test(residency.currencyCode) ? residency.currencyCode : "Unavailable";
  const availability = eligible === null ? "Eligible destinations unavailable" : eligible.length ? "" : "No eligible destinations";
  const formMessage = residency.pendingCountryId ? `Pending: ${countryName(residency.pendingCountryId)}` : feedback || availability;
  const options = (eligible || []).map((countryId) => `<option value="${escapeHtml(countryId)}">${escapeHtml(countryName(countryId))}</option>`).join("");
  return `<section class="player-world-panel player-world-residency" aria-labelledby="world-residency-title">
    <header><div><small>RESIDENCY</small><h2 id="world-residency-title">${escapeHtml(countryName(residency.currentCountryId))}</h2></div>${statusPill(pill, pill === "Current" ? "good" : "warn")}</header>
    <dl class="player-world-facts">
      <div><dt>Settlement currency</dt><dd>${escapeHtml(currency)}</dd></div>
      <div><dt>Record updated</dt><dd>${travelTime(residency.updatedAt, "Time unavailable")}</dd></div>
    </dl>
    <form data-world-form="residencyRequest">
      <label>Eligible destination<select name="countryId" required ${enabled ? "" : "disabled"}><option value="">Select country</option>${options}</select></label>
      <input type="hidden" name="expectedRevision" value="${escapeHtml(residency.revision)}">
      <button class="player-terminal-primary-button" type="submit" ${enabled ? "" : "disabled"}>Request residency review</button>
      <p class="player-world-form-status" data-world-form-status aria-live="polite">${escapeHtml(formMessage)}</p>
    </form>${recoveryPanel}</section>`;
}

function renderCountryDirectory(countries) {
  const items = Array.isArray(countries) ? countries : [];
  const count = items.length === 1 ? "1 country" : `${items.length} countries`;
  return `<section class="player-world-panel" aria-labelledby="world-country-directory-title"><header><div><small>COUNTRY DIRECTORY</small><h2 id="world-country-directory-title">Available world data</h2></div>${statusPill(count, items.length ? "good" : "warn")}</header><div class="player-world-history" aria-label="Country directory">${items.length ? items.map((country) => `<article><small>${escapeHtml(country.currencyCode || "Currency unavailable")}</small><strong>${escapeHtml(country.name || title(country.id, "Unknown country"))}</strong><p>${escapeHtml(country.capital || "Capital unavailable")} · ${escapeHtml(country.condition || "No live economic snapshot")}</p></article>`).join("") : emptyState("No countries", "Country data has not been published for this game.")}</div></section>`;
}

function renderTravelUnavailable(runtime, recovery) {
  return `<section class="player-world-panel player-world-map-panel" aria-labelledby="world-travel-title">
    <header><h2 id="world-travel-title" tabindex="-1">Travel isn’t available</h2></header>
    ${recovery?.closed ? renderClosedQuote() : recovery ? `<div class="player-world-quote">${renderQuote(null, runtime, false, recovery)}</div>` : ""}
  </section>`;
}

export function renderWorldPage(model, view = {}) {
  const state = view.state || "ready";
  const recovering = view.residencyRecovery || view.departureRecovery || view.arrivalRecovery;
  const geography = view.countryMap ? renderWorldCountryMap(view.countryMap) : "";
  if (state === "loading" && !model && !recovering) return `<section class="player-terminal-page player-world-page"${geography ? "" : ' aria-busy="true"'}>${geography}<div class="player-world-loading" role="status" aria-live="polite"><strong>Loading World</strong><span></span><span></span><span></span></div></section>`;
  if (state === "unavailable" && !model && !recovering) return `<section class="player-terminal-page player-world-page">${geography}<div class="player-world-error" role="alert"><small>${geography ? "TRAVEL UNAVAILABLE" : "WORLD UNAVAILABLE"}</small><h1>${geography ? "Travel could not be loaded" : "World and travel could not be loaded"}</h1><p>${escapeHtml(view.message || "We couldn’t load the World view.")}</p><button class="player-terminal-primary-button" type="button" data-world-action="retry">Retry World</button></div></section>`;
  const runtime = model || { runtimeAvailable: false, countries: [], campaign: null, arrival: {}, travel: {}, residency: null, world: null };
  const runtimeAvailable = runtime.runtimeAvailable !== false;
  const pageTitle = runtimeAvailable ? "Campaign, geography, and travel" : "Countries and world conditions";
  const pageDescription = runtimeAvailable
    ? "Check travel routes and residency options before making a request."
    : runtime.countries?.length ? "You can still explore countries and their current conditions." : "Country details are unavailable.";
  const status = worldReadStatus(view, runtimeAvailable);
  const checkTime = new Date(view.updatedAt || 0);
  const lastChecked = runtimeAvailable && checkTime.getTime() > 0
    ? `<span class="player-world-check-time">Last checked ${travelTime(checkTime.toISOString(), "Time unavailable")}</span>` : "";
  const residency = view.residency === undefined ? runtime.residency : view.residency;
  const confirmedAbsent = runtimeAvailable && state === "ready" && runtime.residency === null;
  const countryName = countryLabeler(view.countryMap?.countries);
  const residencyPanel = renderResidency(residency, view.capabilities, view.residencyRecovery, view.residencyMessage, countryName, confirmedAbsent);
  const body = runtimeAvailable
    ? `${renderCampaign(runtime.campaign)}${renderArrival(runtime.arrival, view)}${renderLocationAndRoutes(runtime, view.quote, view.capabilities, view.departureRecovery, view.travelDraft)}${residencyPanel}`
    : `${view.arrivalRecovery ? renderArrival(runtime.arrival, view) : ""}${renderCountryDirectory(runtime.countries)}${renderTravelUnavailable(runtime, view.departureRecovery)}${view.residencyRecovery ? residencyPanel : ""}`;
  return `<section class="player-terminal-page player-world-page" aria-labelledby="world-page-title"><header class="player-world-hero"><div><small>ECONOVARIA WORLD</small><h1 id="world-page-title">${escapeHtml(pageTitle)}</h1><p>${escapeHtml(pageDescription)}</p></div><div><div class="player-world-read-status" data-world-read-status role="status">${statusPill(status.label, status.tone)}${lastChecked}</div><button type="button" class="player-world-refresh" data-world-action="refresh">Refresh</button></div></header><div class="player-world-layout">${geography}${body}</div><p class="player-world-page-status" role="status" aria-live="polite">${escapeHtml(view.message || "")}</p></section>`;
}
