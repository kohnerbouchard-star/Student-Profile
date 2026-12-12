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
    const check = action.id ? owner.getElementById(action.id) : null;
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

export function createTravelDepartureControls({ mount, receipts, intent, captureOwner, loadWorld, refreshSession, settle, render }) {
  function control(action) {
    const isCurrent = captureOwner();
    if (!isCurrent()) return;
    const kind = action.dataset.worldAction;
    if (kind === "departure-dismiss") {
      returnFromDepartureReceipt({ mount, dismiss: receipts.dismiss, render, isCurrent });
      return;
    }
    const closing = kind === "departure-close";
    if (!closing && kind !== "departure-refresh") return;

    async function refresh() {
      const departure = intent();
      if (departure?.status === "pending") return;
      if (!closing && !receipts.held()) return loadWorld();
      if (closing && departure?.status === "committed") return;
      const request = closing ? receipts.close(departure?.quote) : receipts.check();
      render();
      const result = await request;
      if (!isCurrent()) return;
      if (result === "session-invalid") return refreshSession();
      if (result) await settle(result, isCurrent);
      if (isCurrent()) render();
    }

    const focusTarget = () => {
      if (receipts.closed()) return "#worldClosedQuoteHeading";
      if (receipts.view()?.receipt) return "#worldTravelReceiptHeading";
      if (closing) return "#worldDepartureClose";
      return intent() || receipts.held() ? "#worldDepartureCheck" : "#worldActiveJourneyHeading";
    };
    void checkDeparture({ mount, action, refresh, isCurrent, focusTarget }).catch(render);
  }

  return control;
}
