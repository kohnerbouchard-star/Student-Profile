export function unconfirmedDeparture(intent) {
  return intent?.status === "uncertain" || intent?.status === "blocked";
}

export function hasMatchingActiveDeparture(result, quote) {
  const travel = result?.travel;
  const journey = travel?.activeJourney;
  return result?.ok !== false && travel?.state?.status === "in_transit" && journey?.status === "in_transit"
    && typeof journey.publicJourneyId === "string" && /^trj_[0-9a-f]{32}$/.test(journey.publicJourneyId)
    && travel.state.activeJourneyId === journey.publicJourneyId && journey.publicQuoteId === quote.publicQuoteId
    && journey.fromLocationId === quote.fromLocationId && journey.toLocationId === quote.toLocationId;
}

export async function checkDeparture({ mount, action, refresh, isCurrent, stillPending }) {
  if (action.getAttribute("aria-disabled") === "true") return;
  const owner = mount.ownerDocument;
  const focused = owner?.activeElement === action;
  await refresh();
  if (!focused || !isCurrent()) return;
  const active = owner.activeElement;
  const check = mount.querySelector("#worldDepartureCheck");
  if (active !== owner.body && active !== action && active !== check) return;
  const target = stillPending() ? check : mount.querySelector("#worldActiveJourneyHeading");
  target?.focus();
}
