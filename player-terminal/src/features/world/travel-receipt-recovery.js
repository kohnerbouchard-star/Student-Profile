import { parsePlayerInstant } from "../../core/date-time.js";

const STORAGE_PREFIX = "econovaria.player.travel-recovery.v1.";
const SCOPE_REF = /^trs_[0-9a-f]{32}$/u;
const QUOTE_REF = /^trq_[0-9a-f]{32}$/u;
const JOURNEY_REF = /^trj_[0-9a-f]{32}$/u;
const LOCATION_REF = /^loc_[a-z0-9_]+$/u;
const matches = (value, pattern) => typeof value === "string" && pattern.test(value);

function storageEntry(scope, quoteId) {
  try {
    const storage = globalThis.sessionStorage;
    const key = `${STORAGE_PREFIX}${scope}`;
    if (quoteId === undefined) return storage?.getItem(key) ?? null;
    if (quoteId === null) storage?.removeItem(key);
    else storage?.setItem(key, quoteId);
  } catch {
    // The same-page recovery still works if the browser blocks session storage.
  }
  return null;
}

function readReceipt(value, quoteId) {
  if (!value || value.publicQuoteId !== quoteId || !matches(value.publicJourneyId, JOURNEY_REF)
    || !matches(value.fromLocationId, LOCATION_REF) || !matches(value.toLocationId, LOCATION_REF)
    || !matches(value.currencyCode, /^[A-Z]{3}$/u) || !Number.isSafeInteger(value.totalCostMinor) || value.totalCostMinor < 0
    || !Number.isSafeInteger(value.totalDurationMinutes) || value.totalDurationMinutes < 1) return null;
  const departed = parsePlayerInstant(value.departedAt), arrival = parsePlayerInstant(value.arrivalAt);
  if (!Number.isFinite(departed) || !Number.isFinite(arrival) || departed > arrival) return null;
  if (value.status === "completed") {
    const completed = parsePlayerInstant(value.completedAt);
    if (!Number.isFinite(completed) || completed < arrival) return null;
  } else if (value.status !== "in_transit" || value.completedAt !== null) return null;
  const { publicJourneyId, status, fromLocationId, toLocationId, totalCostMinor, currencyCode, departedAt, arrivalAt, completedAt } = value;
  return { publicJourneyId, status, fromLocationId, toLocationId, totalCostMinor, currencyCode, departedAt, arrivalAt, completedAt };
}

function matchesReviewedTrip(journey, quote) {
  return !quote || ["fromLocationId", "toLocationId", "currencyCode", "totalCostMinor", "totalDurationMinutes"]
    .every((field) => journey?.[field] === quote[field]);
}

export function createTravelReceiptRecovery(api) {
  let scope = "", quoteId = null, activeRead = null, receipt = null, status = "idle", admitted = false;
  let closeAdmitted = false, activeClose = null, closeStatus = "idle";

  function retireRead() {
    activeRead?.abort();
    activeRead = null;
  }

  function retireRequests() {
    retireRead();
    if (activeClose) {
      activeClose.abort();
      activeClose = null;
      closeStatus = "unavailable";
    }
  }

  function bind(ref, supported, canClose = false) {
    if (admitted !== supported || closeAdmitted !== canClose) retireRequests();
    admitted = supported;
    closeAdmitted = canClose;
    const next = matches(ref, SCOPE_REF) ? ref : "";
    if (next === scope) return;
    retireRequests();
    scope = next;
    const stored = scope ? storageEntry(scope) : null;
    quoteId = matches(stored, QUOTE_REF) ? stored : null;
    receipt = null;
    status = closeStatus = "idle";
  }

  function remember(ref) {
    if (!scope || !admitted || quoteId || !matches(ref, QUOTE_REF)) return;
    quoteId = ref;
    storageEntry(scope, ref);
  }

  function observe(value) {
    const next = quoteId && readReceipt(value, quoteId);
    if (!next || (receipt && receipt.publicJourneyId !== next.publicJourneyId)
      || (receipt?.status === "completed" && next.status !== "completed")) return false;
    receipt = next;
    status = "ready";
    return true;
  }

  async function check() {
    if (!quoteId || activeRead || activeClose) return false;
    if (!admitted) {
      status = "unavailable";
      return false;
    }
    const read = new AbortController();
    activeRead = read;
    try {
      const response = await api.request("travelReceipt", { params: { quoteId }, force: true, signal: read.signal });
      if (activeRead !== read) return false;
      if (response?.ok !== false && observe(response?.receipt)) return true;
      status = response?.ok !== false && response?.receipt === null ? "missing" : "unavailable";
    } catch {
      if (activeRead === read) status = "unavailable";
    } finally {
      if (activeRead === read) activeRead = null;
    }
    return false;
  }

  function knownExpiryPassed(quote) {
    return Boolean(quoteId && quote?.publicQuoteId === quoteId && parsePlayerInstant(quote.expiresAt) <= Date.now());
  }

  function offerClose(quote) {
    return closeAdmitted && Boolean(quoteId && !receipt && (status === "missing" || closeStatus !== "idle" || knownExpiryPassed(quote)));
  }

  async function close(quote) {
    if (!offerClose(quote) || activeRead || activeClose) return null;
    const target = quoteId;
    const request = new AbortController();
    activeClose = request;
    try {
      const { result } = await api.execute("travelQuoteClose", {}, { quoteId: target }, { signal: request.signal });
      if (activeClose !== request) return null;
      if (result?.ok === true && result.quoteId === target) {
        if (result.outcome === "expired" && result.journey === null && !receipt) {
          activeClose = null;
          release();
          closeStatus = "expired";
          return "expired";
        }
        if (result.outcome === "committed" && matchesReviewedTrip(result.journey, quote) && observe(result.journey)) return "committed";
        if (result.outcome === "unresolved" && result.journey === null) {
          closeStatus = "unresolved";
          return null;
        }
      }
      closeStatus = "unavailable";
    } catch (error) {
      if (activeClose !== request) return null;
      closeStatus = error?.code === "ACTION_COOLDOWN" ? "cooldown" : "unavailable";
      if (Number(error?.status) === 401) return "session-invalid";
    } finally {
      if (activeClose === request) activeClose = null;
    }
    return null;
  }

  function release() {
    retireRequests();
    storageEntry(scope, null);
    quoteId = null;
    receipt = null;
    status = closeStatus = "idle";
    return true;
  }

  function clearUnsentOrRejected(ref) {
    return Boolean(quoteId && ref === quoteId && !receipt && release());
  }

  return {
    bind, remember, observe, check, close, clearUnsentOrRejected, retireRequests,
    dismiss: () => receipt?.status === "completed" && release(),
    held: () => Boolean(quoteId),
    closed: () => closeStatus === "expired",
    clearClosed() { if (closeStatus === "expired") closeStatus = "idle"; },
    blocksReplay(quote) { return closeAdmitted && (Boolean(activeClose) || closeStatus !== "idle" || knownExpiryPassed(quote)); },
    view: (quote) => quoteId ? { receipt, checking: Boolean(activeRead), status,
      close: { offered: offerClose(quote), pending: Boolean(activeClose), status: closeStatus } } : null,
  };
}
