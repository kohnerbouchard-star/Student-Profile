export function unconfirmedDeparture(intent) {
  return intent?.status === "uncertain" || intent?.status === "blocked";
}

export function definitiveDepartureRejection(error) {
  const code = error.code?.toUpperCase();
  if (error.status === 409) return code === "WORLD_TRAVEL_UNAVAILABLE";
  if (error.status === 413) return code === "REQUEST_BODY_TOO_LARGE";
  return error.status === 400 && ["REQUEST_BODY_REQUIRED", "REQUEST_JSON_INVALID", "REQUEST_OBJECT_REQUIRED",
    "REQUEST_SHAPE_INVALID", "TRAVEL_QUOTE_ID_INVALID", "IDEMPOTENCY_KEY_INVALID"].includes(code);
}

export function hasMatchingActiveDeparture(result, quote) {
  const travel = result?.travel;
  const journey = travel?.activeJourney;
  return result?.ok !== false && travel?.state?.status === "in_transit" && journey?.status === "in_transit"
    && typeof journey.publicJourneyId === "string" && /^trj_[0-9a-f]{32}$/.test(journey.publicJourneyId)
    && travel.state.activeJourneyId === journey.publicJourneyId && journey.publicQuoteId === quote.publicQuoteId
    && journey.fromLocationId === quote.fromLocationId && journey.toLocationId === quote.toLocationId;
}

export async function checkDeparture({ mount, action, refresh, isCurrent, focusTarget }) {
  if (action.getAttribute("aria-disabled") === "true") return;
  const owner = mount.ownerDocument;
  action.focus({ preventScroll: true });
  const focused = owner?.activeElement === action;
  await refresh();
  const settleFocus = () => {
    if (!focused || !isCurrent()) return;
    const active = owner.activeElement;
    const check = mount.querySelector("#worldDepartureCheck");
    if (active !== owner.body && active !== action && active !== check) return;
    mount.querySelector(focusTarget())?.focus();
  };
  if (typeof globalThis.requestAnimationFrame === "function") globalThis.requestAnimationFrame(settleFocus);
  else queueMicrotask(settleFocus);
}

export function returnFromDepartureReceipt({ mount, dismiss, render, isCurrent }) {
  if (!isCurrent() || !dismiss()) return;
  render();
  queueMicrotask(() => {
    if (!isCurrent()) return;
    const target = mount.querySelector('[data-world-form="travelQuote"] select:not([disabled])') || mount.querySelector("#world-travel-title");
    target?.focus();
  });
}
