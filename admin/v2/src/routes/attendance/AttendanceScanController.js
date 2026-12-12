import { ADMIN_DEFAULT_TIME_ZONE, toAdminDateTimeLocalValue } from "../../core/date-time.js";
import { isAdminErrorEnvelope, normalizeAdminError } from "../../core/error-envelope.js";
import { safeScanOutcome } from "./AttendanceReadModel.js";

const SUCCESS_RESET_MS = 1_200;
const ERROR_RESET_MS = 2_000;
const SCANNER_REARM_MS = 250;
const SESSION_ONLY_NOTICE = "Keep this tab open to check an unconfirmed scan. This tab can’t save the reference for a reload.";

function scannerState(overrides = {}) {
  return Object.freeze({
    status: "ready",
    accepting: true,
    message: "Scanner ready.",
    detail: "",
    ...overrides,
  });
}

/** Owns the original scanner command, its receipt and the scanner's local timers. */
export function createAttendanceScanController({
  api, gameId, journal, canScan, canStartScan, newInMemoryScanKey, publish, schedule, refreshRoster,
}) {
  let journalState = journal ? "loading" : "none";
  let state = journal ? scannerState({ accepting: false, message: "Preparing scanner…" }) : scannerState();
  let pending = null;
  let version = 0;
  let waitingForRoster = 0;

  function paint(next) {
    state = scannerState({ storageNote: journalState === "unavailable" ? SESSION_ONLY_NOTICE : "", ...next });
    publish(state);
  }

  function settle(next, resetDelay) {
    const settledVersion = version;
    paint({ ...next, accepting: false });
    schedule(() => {
      if (version === settledVersion) paint({ ...state, accepting: true });
    }, SCANNER_REARM_MS);
    schedule(() => {
      if (version === settledVersion) paint();
    }, resetDelay);
  }

  function showUnconfirmed(error, action) {
    let detail = "The original scan may already have been recorded.";
    if (error?.receiptUnconfirmed) detail = "No receipt has been confirmed for the original scan yet.";
    else if (action === "abandon") detail = "Could not confirm that the scan ended. Check the original scan before scanning again.";
    else if (action === "check") detail = "The original scan could not be checked. Try again.";
    paint({
      status: "unconfirmed", accepting: false, canCheck: true, canAbandon: pending?.durable === true,
      showWithoutRoster: true, message: "Scan outcome unconfirmed.", detail,
      originalDay: pending?.expectedAttendanceDate,
      originalZone: pending?.deviceTimezone,
    });
  }

  function openJournal(result) {
    journalState = result.state;
    if (result.reference) {
      pending = Object.freeze({ gameId, idempotencyKey: result.reference, durable: true });
      showUnconfirmed();
    } else if (result.state === "blocked") {
      paint({
        status: "unconfirmed", accepting: false, showWithoutRoster: true,
        message: "Saved scan check unavailable.",
        detail: "This tab could not read its saved scan reference.",
      });
    } else {
      paint();
    }
  }

  async function prepare() {
    if (journalState !== "loading") return;
    journalState = "restoring";
    const result = await journal.restore();
    if (canScan()) openJournal(result);
  }

  function clearPending() {
    if (pending?.durable && !journal.retire(pending.idempotencyKey)) return false;
    pending = null;
    return true;
  }

  function finishOriginal(result, recovering, resetDelay) {
    if (!clearPending()) {
      paint({
        ...result, accepting: false, canCheck: true, showWithoutRoster: true,
        storageNote: "This tab could not clear the saved reference. Check the original scan again before scanning.",
      });
      return;
    }
    if (recovering && !canStartScan()) {
      waitingForRoster = resetDelay;
      paint({ ...result, accepting: false });
    } else {
      settle(result, resetDelay);
    }
  }

  function finishAbandoned() {
    finishOriginal({
      status: "abandoned", showWithoutRoster: true,
      message: "Scan ended.",
      detail: "The original scan can no longer record attendance or add a reward.",
    }, true, ERROR_RESET_MS);
    return { ok: true, abandoned: true };
  }

  async function send(intent, action = "scan") {
    version += 1;
    waitingForRoster = 0;
    const recovering = action !== "scan";
    paint({
      status: "submitting", accepting: false, showWithoutRoster: recovering,
      message: action === "abandon" ? "Ending the original scan…"
        : recovering ? "Checking the original scan…" : "Checking attendance…",
    });
    try {
      const durableCheck = recovering && intent.durable;
      let result;
      if (durableCheck) {
        const scope = { gameId, receiptRef: intent.idempotencyKey };
        const outcome = action === "abandon" ? await api.abandonScan(scope) : await api.readScanReceipt(scope);
        if (!canScan()) return { ok: false, ignored: true };
        if (outcome.abandoned === true) return finishAbandoned();
        result = outcome.receipt;
      } else {
        result = await api.scanAttendance(recovering ? { ...intent, recoverOnly: true } : intent);
      }
      if (!canScan()) return { ok: false, ignored: true };
      const outcome = safeScanOutcome(result, { ...intent, receiptOnly: durableCheck });
      finishOriginal({
        status: "success", showWithoutRoster: recovering,
        message: outcome.created ? `${outcome.name} checked in.` : `${outcome.name} was already recorded.`,
        detail: [outcome.status, outcome.recordedAt ? `Recorded ${outcome.recordedAt}` : "",
          outcome.rewardText ? `Reward ${outcome.rewardText}` : ""].filter(Boolean).join(" · "),
      }, recovering, SUCCESS_RESET_MS);
      schedule(refreshRoster, 0);
      return { ok: true, result: outcome };
    } catch (error) {
      if (!canScan()) return { ok: false, ignored: true };
      const envelope = isAdminErrorEnvelope(error) ? error : normalizeAdminError(error);
      if (!recovering && intent.durable && error?.scanAbandoned) return finishAbandoned();
      if (!recovering && error?.scanRejection) {
        const rejected = { status: "rejected", message: error.scanRejection, detail: "Scan not recorded." };
        if (clearPending()) settle(rejected, ERROR_RESET_MS);
        else paint({ ...rejected, accepting: false, storageNote: "This tab could not clear the saved scan reference." });
        return { ok: false, error: envelope };
      }
      showUnconfirmed(error, action);
      return { ok: false, error: envelope, unconfirmed: true };
    }
  }

  function submit(scanValue) {
    const value = String(scanValue || "").trim();
    if (!value || pending || !state.accepting || !canStartScan() || !canScan()) {
      return Promise.resolve({ ok: false, ignored: true });
    }
    const deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || ADMIN_DEFAULT_TIME_ZONE;
    const expectedAttendanceDate = toAdminDateTimeLocalValue(new Date(), { timeZone: deviceTimezone }).slice(0, 10);
    try {
      const saved = journalState === "available" ? journal.reserve() : null;
      if (saved && !saved.reserved) {
        openJournal(saved);
        if (saved.state !== "unavailable") return Promise.resolve({ ok: false, ignored: true });
      }
      pending = Object.freeze({
        gameId, scanValue: value, deviceTimezone, expectedAttendanceDate,
        idempotencyKey: saved?.reserved ? saved.reference : newInMemoryScanKey(),
        durable: saved?.reserved === true,
      });
    } catch (error) {
      const envelope = isAdminErrorEnvelope(error) ? error : normalizeAdminError(error);
      version += 1;
      settle({ status: "rejected", message: envelope.userMessage, detail: "Scan not recorded." }, ERROR_RESET_MS);
      return Promise.resolve({ ok: false, error: envelope });
    }
    return send(pending);
  }

  function check() {
    if (!pending || !state.canCheck || !canScan()) return Promise.resolve({ ok: false, ignored: true });
    return send(pending, "check");
  }

  function reviewAbandon() {
    if (!pending?.durable || !state.canAbandon || !canScan()) return null;
    const reviewed = pending;
    return () => {
      if (pending !== reviewed || !state.canAbandon || !canScan()) return Promise.resolve({ ok: false, ignored: true });
      return send(reviewed, "abandon");
    };
  }

  return Object.freeze({
    prepare, submit, check, reviewAbandon, getState: () => state,
    onRosterUpdated() {
      if (!waitingForRoster || !canStartScan() || !canScan()) return;
      const resetDelay = waitingForRoster;
      waitingForRoster = 0;
      settle(state, resetDelay);
    },
    release() { pending = null; },
  });
}
