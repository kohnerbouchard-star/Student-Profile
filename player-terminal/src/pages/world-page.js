import { renderWorldCountryMap } from "../components/world-country-map.js";
import { DEFAULT_TRAVEL_DRAFT, WORLD_TRAVEL_MODES, worldTravelDestinations } from "../features/world/world-travel-view.js";
import { reviewTravelQuote } from "../features/world/travel-quote-review.js";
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

function statusPill(label, tone = "neutral") {
  return `<span class="player-world-status is-${escapeHtml(tone)}">${escapeHtml(label)}</span>`;
}

function emptyState(titleText, detail) {
  return `<div class="player-world-empty" role="status"><strong>${escapeHtml(titleText)}</strong><p>${escapeHtml(detail)}</p></div>`;
}

function renderCampaign(campaign) {
  if (!campaign) return emptyState("Campaign context unavailable", "No active campaign is published for this game.");
  const history = Array.isArray(campaign.history) ? campaign.history : [];
  return `<section class="player-world-panel" aria-labelledby="world-campaign-title">
    <header><div><small>LIVE CAMPAIGN</small><h2 id="world-campaign-title">${escapeHtml(title(campaign.phase, "Current campaign"))}</h2></div>${statusPill(title(campaign.status), campaign.status === "active" ? "good" : campaign.status === "paused" ? "warn" : "neutral")}</header>
    <dl class="player-world-facts"><div><dt>Sequence</dt><dd>${escapeHtml(campaign.sequence ?? 0)}</dd></div><div><dt>Local impact</dt><dd>${campaign.currentLocationAffected ? "Affected" : "Not affected"}</dd></div><div><dt>Outcome</dt><dd>${escapeHtml(title(campaign.outcome, "Pending"))}</dd></div></dl>
    <div class="player-world-history" aria-label="Campaign history">${history.length ? history.map((item) => `<article><small>${escapeHtml(item.occurredAt || item.createdAt || "Current")}</small><strong>${escapeHtml(title(item.eventKey || item.toPhase || "Campaign update"))}</strong><p>${escapeHtml(item.summary || item.reason || `${title(item.fromPhase, "Start")} to ${title(item.toPhase, "Current")}`)}</p></article>`).join("") : emptyState("No completed events", "Campaign history will appear after the first committed event.")}</div>
  </section>`;
}

function renderArrivalRecovery(recovery) {
  const pending = recovery.status === "submitting";
  const status = pending ? "Submitting your answers…"
    : recovery.checkedAbsent ? "No Arrival Class is recorded yet."
    : "We couldn’t confirm your Arrival Class. Check whether your answers were recorded.";
  const check = pending ? "" : `<button type="button" class="player-terminal-secondary-button" data-world-arrival-control data-world-action="arrival-check"${recovery.checking ? ' aria-disabled="true"' : ""}>${recovery.checking ? "Checking your Arrival Class…" : "Check your Arrival Class"}</button>`;
  const retry = recovery.canRetry && !recovery.checking ? '<button type="button" class="player-terminal-secondary-button" data-world-arrival-control data-world-action="arrival-retry">Retry original answers</button>' : "";
  return `<section class="player-world-panel player-world-arrival-first" aria-labelledby="world-arrival-title"><header><div><small>ARRIVAL CLASS</small><h2 id="world-arrival-title" tabindex="-1">${pending ? "Submitting answers" : "Check your result"}</h2></div></header><p role="status">${status}</p>${check}${retry}</section>`;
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
    return `<section class="player-world-panel player-world-arrival-first" aria-labelledby="world-arrival-title"><header><div><small>ARRIVAL CLASS</small><h2 id="world-arrival-title">Questionnaire unavailable</h2></div>${statusPill("Configuration required", "warn")}</header>${emptyState("Arrival Class cannot be completed", "This game requires an Arrival Class, but no questionnaire has been published.")}</section>`;
  }
  const enabled = capabilities?.actions?.arrivalClassSubmit === true;
  const selected = new Map(arrivalDraft.map(({ questionId, optionId }) => [questionId, optionId]));
  const fields = questionnaire.questions.map((question, index) => `<fieldset><legend>${escapeHtml(question.prompt)}</legend>${question.options.map((option) => `<label><input type="radio" name="world-answer-${index}" value="${escapeHtml(option.optionId)}" data-question-id="${escapeHtml(question.questionId)}" required ${selected.get(question.questionId) === option.optionId ? "checked" : ""} ${enabled ? "" : "disabled"}><span>${escapeHtml(option.label)}</span></label>`).join("")}</fieldset>`).join("");
  return `<section class="player-world-panel player-world-arrival-first" aria-labelledby="world-arrival-title"><header><div><small>ARRIVAL CLASS</small><h2 id="world-arrival-title" tabindex="-1">Choose how you begin</h2></div></header><p>Submit your answers to see your Arrival Class and how it was chosen.</p><form data-world-form="arrivalClass" ${enabled ? "" : 'aria-disabled="true"'}><div class="player-world-questionnaire">${fields}</div><p class="player-world-form-status" data-world-form-status role="${arrivalMessage ? "alert" : "status"}" tabindex="-1">${escapeHtml(arrivalMessage)}</p><button class="player-terminal-primary-button" type="submit" ${enabled ? "" : "disabled"}>Submit answers</button></form></section>`;
}

function renderQuote(quote, model, canExecute, recovery, locationName) {
  if (recovery) quote = recovery.quote;
  if (!quote) return emptyState("No active quote", "Select a destination and eligible travel modes. Quotes expire and are revalidated at execution.");
  const review = reviewTravelQuote(quote, model);
  const details = review.valid ? `<dl class="player-world-facts"><div><dt>From</dt><dd>${escapeHtml(locationName(quote.fromLocationId))}</dd></div><div><dt>To</dt><dd>${escapeHtml(locationName(quote.toLocationId))}</dd></div><div><dt>Quoted cost</dt><dd>${escapeHtml(formatMinorCurrency(quote.totalCostMinor, quote.currencyCode))}</dd></div><div><dt>Duration</dt><dd>${escapeHtml(quote.totalDurationMinutes)} minutes</dd></div><div><dt>Expires</dt><dd>${escapeHtml(quote.expiresAt)}</dd></div><div><dt>World revision at quote</dt><dd>${escapeHtml(quote.routeStateRevision)}</dd></div></dl><ol>${quote.legs.map(leg => `<li>${escapeHtml(locationName(leg.fromLocationId))} → ${escapeHtml(locationName(leg.toLocationId))} · ${escapeHtml(title(leg.mode))} · ${escapeHtml(formatMinorCurrency(leg.costMinor, quote.currencyCode))} · ${escapeHtml(leg.durationMinutes)} minutes · route revision ${escapeHtml(leg.routeRevision)}</li>`).join("")}</ol>` : "";
  const guidance = recovery ? recovery.status === "committed" ? "Departure committed. Refresh World to reconcile the authoritative journey before requesting another quote." : recovery.status === "pending" ? "Departure submission is pending. Do not start a replacement departure." : recovery.canRetry ? "We couldn’t confirm your departure. Check your trip before trying again." : "We couldn’t confirm your departure. Refresh World and check your trip. Ask your teacher for help if it’s still unclear." : review.message;
  const enabled = canExecute && (recovery ? recovery.canRetry : review.usable);
  return `<form data-world-form="travelExecute"><h3>${recovery ? "Departure status" : "Review travel quote"}</h3>${details}<p role="status">${escapeHtml(guidance)}</p><input type="hidden" name="quoteId" value="${review.usable || recovery ? escapeHtml(quote.publicQuoteId) : ""}"><button class="player-terminal-primary-button" type="submit" ${enabled ? "" : "disabled"}>${recovery ? "Check departure" : "Confirm travel"}</button><p class="player-world-form-status" data-world-form-status aria-live="polite"></p></form>`;
}

function renderLocationAndRoutes(model, quote, capabilities, recovery, draft = DEFAULT_TRAVEL_DRAFT) {
  const travel = model.travel || {};
  const state = travel.state;
  const locations = Array.isArray(model.world?.locations) ? model.world.locations : [];
  const routes = Array.isArray(model.world?.routes) ? model.world.routes : [];
  const locationNames = new Map(locations.map((location) => [location.publicLocationId, location.name || location.displayName]));
  const locationName = (id) => locationNames.get(id) || title(id, "Location unavailable");
  const activeJourney = travel.activeJourney;
  const canQuote = capabilities?.actions?.travelQuote === true && !recovery;
  const canExecute = capabilities?.actions?.travelExecute === true;
  const canComplete = capabilities?.actions?.travelComplete === true;
  const destinations = worldTravelDestinations(model);
  const selected = destinations.find((item) => item.publicLocationId === draft.destination);
  const destinationLabel = (item) => `${locationName(item.publicLocationId)} · ${title(item.availability)}`;
  const destinationOptions = destinations.map((item) =>
    `<option value="${escapeHtml(item.publicLocationId)}"${item === selected ? " selected" : ""}>${escapeHtml(destinationLabel(item))}</option>`
  ).join("");
  const modes = WORLD_TRAVEL_MODES.map((mode) =>
    `<label><input type="checkbox" name="allowedModes" value="${mode}"${draft.modes.includes(mode) ? " checked" : ""}${canQuote ? "" : " disabled"}><span>${escapeHtml(title(mode))}</span></label>`
  ).join("");
  return `<section class="player-world-panel player-world-map-panel" aria-labelledby="world-travel-title"><header><div><small>GEOGRAPHY & TRAVEL</small><h2 id="world-travel-title">${escapeHtml(locationName(state?.currentLocationId))}</h2></div>${statusPill(title(state?.status, "Unavailable"), state?.status === "available" ? "good" : "warn")}</header>
    <dl class="player-world-facts"><div><dt>Current location</dt><dd>${escapeHtml(state?.currentLocationId ? locationName(state.currentLocationId) : "Not assigned")}</dd></div><div><dt>World revision</dt><dd>${escapeHtml(model.world?.revision ?? 0)}</dd></div><div><dt>Arrival</dt><dd>${escapeHtml(state?.arrivalAt || "Not in transit")}</dd></div></dl>
    ${activeJourney ? `<article class="player-world-journey" role="status"><div><small>ACTIVE JOURNEY</small><strong>${escapeHtml(locationName(activeJourney.fromLocationId))} → ${escapeHtml(locationName(activeJourney.toLocationId))}</strong><p>${escapeHtml(activeJourney.totalDurationMinutes)} minutes · ${escapeHtml(formatMinorCurrency(activeJourney.totalCostMinor, activeJourney.currencyCode))}</p></div><form data-world-form="travelComplete" data-journey-id="${escapeHtml(activeJourney.publicJourneyId)}"><button class="player-terminal-primary-button" type="submit" ${canComplete ? "" : "disabled"}>Complete eligible arrival</button></form></article>` : ""}
    <div class="player-world-travel-grid"><form data-world-form="travelQuote" class="player-world-travel-form"><label>Destination<select name="toLocationId" required ${canQuote ? "" : "disabled"}><option value="">Select an open location</option>${destinationOptions}</select></label>
      <p class="player-world-destination-selection" data-world-destination-selection${selected ? "" : " hidden"}>${selected ? escapeHtml(destinationLabel(selected)) : ""}</p>
      <fieldset><legend>Travel modes</legend>${modes}</fieldset><button class="player-terminal-primary-button" type="submit" ${canQuote && destinations.length ? "" : "disabled"}>Get a travel quote</button><p class="player-world-form-status" data-world-form-status aria-live="polite"></p></form>
    <div class="player-world-quote" aria-live="polite">${renderQuote(quote, model, canExecute, recovery, locationName)}</div></div>
    <details class="player-world-collection" data-world-disclosure="locations"${draft.locations ? " open" : ""}><summary>Locations <span>${escapeHtml(locations.length)}</span></summary><div>${locations.length ? locations.map((item) => `<article><strong>${escapeHtml(locationName(item.publicLocationId))}</strong><small>${escapeHtml(item.publicLocationId)}</small>${statusPill(title(item.availability), item.availability === "normal" ? "good" : item.availability === "closed" ? "bad" : "warn")}</article>`).join("") : emptyState("No locations", "Canonical locations have not been initialized.")}</div></details>
    <details class="player-world-collection" data-world-disclosure="routes"${draft.routes ? " open" : ""}><summary>Routes <span>${escapeHtml(routes.length)}</span></summary><div>${routes.length ? routes.map((item) => `<article><strong>${escapeHtml(title(item.publicRouteId))}</strong><small>${escapeHtml(item.publicRouteId)}</small>${statusPill(`${title(item.status)} · ${title(item.reason)}`, item.status === "open" ? "good" : item.status === "closed" ? "bad" : "warn")}<p>Cost ×${escapeHtml((Number(item.costMultiplierBasisPoints || 10000) / 10000).toFixed(2))} · Time ×${escapeHtml((Number(item.durationMultiplierBasisPoints || 10000) / 10000).toFixed(2))}</p></article>`).join("") : emptyState("No routes", "Route adjacency has not been initialized.")}</div></details>
  </section>`;
}

function renderResidency(residency, capabilities, recovery, feedback) {
  const statusMessage = {
    submitting: "Submitting residency request.",
    confirmed: "The residency request was confirmed. Refresh to check the latest review state.",
    uncertain: "Residency request outcome unconfirmed. Refresh residency without resubmitting. If it remains unconfirmed, contact your administrator.",
    conflict: "Residency snapshots disagree. Refresh residency or contact your administrator before submitting another request.",
    stale: "Current residency is unavailable. Refresh residency before submitting a request.",
  }[recovery];
  const recoveryPanel = statusMessage ? `<div class="player-world-confirmation" role="status"><p>${escapeHtml(statusMessage)}</p>${recovery === "submitting" ? "" : '<button type="button" class="player-terminal-secondary-button" data-world-action="residency-refresh">Refresh residency</button>'}</div>` : "";
  if (!residency) return `<section class="player-world-panel" aria-labelledby="world-residency-title"><header><div><small>RESIDENCY</small><h2 id="world-residency-title">Unavailable</h2></div></header>${emptyState("Residency not initialized", "Residency state will appear after onboarding.")}${recoveryPanel}</section>`;
  const eligible = Array.isArray(residency.eligibleCountryIds) ? residency.eligibleCountryIds : [];
  const enabled = capabilities?.actions?.residencyRequest === true && !residency.pendingCountryId && !recovery;
  const pill = residency.pendingCountryId ? "Request pending" : recovery ? "Not reconciled" : "Current";
  return `<section class="player-world-panel" aria-labelledby="world-residency-title"><header><div><small>RESIDENCY</small><h2 id="world-residency-title">${escapeHtml(title(residency.currentCountryId))}</h2></div>${statusPill(pill, pill === "Current" ? "good" : "warn")}</header><dl class="player-world-facts"><div><dt>Country</dt><dd>${escapeHtml(residency.currentCountryId)}</dd></div><div><dt>Settlement currency</dt><dd>${escapeHtml(residency.currencyCode)}</dd></div><div><dt>Revision</dt><dd>${escapeHtml(residency.revision)}</dd></div></dl><form data-world-form="residencyRequest"><label>Eligible destination<select name="countryId" required ${enabled ? "" : "disabled"}><option value="">Select country</option>${eligible.map((countryId) => `<option value="${escapeHtml(countryId)}">${escapeHtml(title(countryId))}</option>`).join("")}</select></label><input type="hidden" name="expectedRevision" value="${escapeHtml(residency.revision)}"><button class="player-terminal-primary-button" type="submit" ${enabled && eligible.length ? "" : "disabled"}>Request residency review</button><p class="player-world-form-status" data-world-form-status aria-live="polite">${residency.pendingCountryId ? `Pending: ${escapeHtml(title(residency.pendingCountryId))}` : escapeHtml(feedback || "")}</p></form>${recoveryPanel}</section>`;
}

function renderCountryDirectory(countries) {
  const items = Array.isArray(countries) ? countries : [];
  return `<section class="player-world-panel" aria-labelledby="world-country-directory-title"><header><div><small>COUNTRY DIRECTORY</small><h2 id="world-country-directory-title">Available world data</h2></div>${statusPill(`${items.length} countries`, items.length ? "good" : "warn")}</header><div class="player-world-history" aria-label="Country directory">${items.length ? items.map((country) => `<article><small>${escapeHtml(country.currencyCode || "Currency unavailable")}</small><strong>${escapeHtml(country.name || title(country.id, "Unknown country"))}</strong><p>${escapeHtml(country.capital || "Capital unavailable")} · ${escapeHtml(country.condition || "No live economic snapshot")}</p></article>`).join("") : emptyState("No countries", "Country data has not been published for this game.")}</div></section>`;
}

function renderTravelUnavailable(hasMap) {
  return `<section class="player-world-panel player-world-map-panel" aria-labelledby="world-travel-title"><header><div><small>GEOGRAPHY & TRAVEL</small><h2 id="world-travel-title">Travel isn’t available</h2></div></header>${hasMap ? '<p>You can still explore the country map.</p>' : ""}</section>`;
}

export function renderWorldPage(model, view = {}) {
  const state = view.state || "ready";
  const geography = view.countryMap?.countries?.length ? renderWorldCountryMap(view.countryMap) : "";
  if (state === "loading" && !view.residencyRecovery && !view.arrivalRecovery) return `<section class="player-terminal-page player-world-page" aria-busy="true"><div class="player-world-loading" role="status" aria-live="polite"><strong>Loading World</strong><span></span><span></span><span></span></div></section>`;
  if (state === "unavailable" && !view.residencyRecovery && !view.arrivalRecovery) return `<section class="player-terminal-page player-world-page"><div class="player-world-error" role="alert"><small>WORLD UNAVAILABLE</small><h1>We couldn’t load World</h1><p>${escapeHtml(view.message || "Try refreshing World.")}</p><button class="player-terminal-primary-button" type="button" data-world-action="retry">Retry World</button></div></section>`;
  const runtime = model || { runtimeAvailable: false, countries: [], campaign: null, arrival: {}, travel: {}, residency: null, world: null };
  const runtimeAvailable = runtime.runtimeAvailable !== false;
  const pageTitle = runtimeAvailable ? "Campaign, geography, and travel" : "Countries and world conditions";
  const pageDescription = runtimeAvailable
    ? "Explore countries and review your travel or residency options."
    : "Explore available country information.";
  const status = runtimeAvailable
    ? view.offline ? statusPill("Offline · last loaded", "bad") : view.stale ? statusPill("Last loaded · refresh for updates", "warn") : statusPill("World loaded", "neutral")
    : statusPill("Country data only", "warn");
  const residency = view.residency === undefined ? runtime.residency : view.residency;
  const residencyPanel = renderResidency(residency, view.capabilities, view.residencyRecovery, view.residencyMessage);
  const arrivalPanel = renderArrival(runtime.arrival, view);
  const arrivalFirst = Boolean(view.arrivalRecovery || (runtime.arrival?.required && !runtime.arrival.assignment));
  const body = runtimeAvailable
    ? `${renderLocationAndRoutes(runtime, view.quote, view.capabilities, view.departureRecovery, view.travelDraft)}${renderCampaign(runtime.campaign)}${arrivalFirst ? "" : arrivalPanel}${residencyPanel}`
    : `${renderCountryDirectory(runtime.countries)}${renderTravelUnavailable(Boolean(geography))}${view.residencyRecovery ? residencyPanel : ""}`;
  return `<section class="player-terminal-page player-world-page" aria-labelledby="world-page-title"><header class="player-world-hero"><div><small>ECONOVARIA WORLD</small><h1 id="world-page-title">${escapeHtml(pageTitle)}</h1><p>${escapeHtml(pageDescription)}</p></div><div>${status}<button type="button" class="player-world-refresh" data-world-action="refresh">Refresh</button></div></header><div class="player-world-layout">${arrivalFirst && (runtimeAvailable || view.arrivalRecovery) ? arrivalPanel : ""}${geography}${body}</div><p class="player-world-page-status" role="status" aria-live="polite">${escapeHtml(view.message || "")}</p></section>`;
}
