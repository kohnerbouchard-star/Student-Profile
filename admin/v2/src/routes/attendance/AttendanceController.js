import {
  ADMIN_DATA_STATES,
  beginAdminDataLoad,
  createAdminDataState,
  rejectAdminDataLoad,
  resolveAdminDataLoad,
} from "../../core/data-state.js";
import {
  createAdminErrorEnvelope,
  isAdminErrorEnvelope,
  normalizeAdminError,
} from "../../core/error-envelope.js";
import { AttendanceRoute } from "./AttendanceRoute.js";
import { createAttendanceScanController } from "./AttendanceScanController.js";

import {
  UUID_PATTERN,
  normalizeAttendancePayload,
} from "./AttendanceReadModel.js";
export { normalizeAttendanceReadModel } from "./AttendanceReadModel.js";

const CORRECTION_STATUSES = new Set(["present", "late", "absent", "excused"]);

function safeError(error) {
  return isAdminErrorEnvelope(error) ? error : normalizeAdminError(error, { fieldErrors: error?.fieldErrors });
}

/** Owns Attendance reads, scanner timing, supported corrections/actions, idempotency, and cancellation. */
export function createAttendanceController({
  api,
  selectedGameId,
  hasPermission = () => false,
  isScanActorCurrent = () => true,
  scanJournal,
  onChange = () => {},
  notify = () => {},
  cryptoObject = globalThis.crypto,
  setTimeoutImpl = globalThis.setTimeout?.bind(globalThis),
  clearTimeoutImpl = globalThis.clearTimeout?.bind(globalThis),
} = {}) {
  for (const method of [
    "readAttendance",
    "scanAttendance",
    "correctAttendance",
    "saveAttendanceNote",
    "adjustAttendanceReward",
    "setAttendanceLock",
  ]) {
    if (typeof api?.[method] !== "function") throw new TypeError(`Attendance API ${method} is unavailable.`);
  }

  let state = createAdminDataState();
  let requestVersion = 0;
  let mutationSequence = 0;
  let destroyed = false;
  let currentView = null;
  let roster = { references: new Map(), reviewedDate: null };
  let mountedRoster = null;
  let rosterReadError = null;
  const activeMutations = new Set();
  const pendingIdempotency = new Map();
  const timers = new Set();

  function publish() {
    if (!destroyed) onChange(state);
  }

  const scan = createAttendanceScanController({
    api, gameId: selectedGameId, journal: scanJournal,
    canScan: () => !destroyed && hasPermission("attendance.manage") && isScanActorCurrent(),
    canStartScan: () => Boolean(state.data && !state.data.lock.locked),
    newInMemoryScanKey: () => nextIdempotencyKey("scan"),
    publish: (scanner) => currentView?.setScanner(scanner),
    schedule,
    refreshRoster: () => void load(),
  });

  function schedule(callback, delay) {
    if (typeof setTimeoutImpl !== "function") return null;
    const timer = setTimeoutImpl(() => {
      timers.delete(timer);
      if (!destroyed) callback();
    }, delay);
    timers.add(timer);
    return timer;
  }

  async function load() {
    if (destroyed || !hasPermission("attendance.manage")) return state;
    void scan.prepare();
    api.cancelAttendanceRequest?.();
    requestVersion += 1;
    const version = requestVersion;
    state = beginAdminDataLoad(state, { requestVersion: version });
    publish();
    try {
      const result = await api.readAttendance({ gameId: selectedGameId });
      if (destroyed || version !== requestVersion || result?.current === false) return state;
      const normalized = normalizeAttendancePayload(result);
      roster = normalized;
      rosterReadError = null;
      state = resolveAdminDataLoad(state, normalized.model, {
        empty: normalized.model.isEmpty,
        requestVersion: version,
      });
    } catch (error) {
      if (destroyed || version !== requestVersion) return state;
      rosterReadError = safeError(error);
      state = rejectAdminDataLoad(state, rosterReadError, { requestVersion: version });
    }
    publish();
    scan.onRosterUpdated();
    return state;
  }

  function nextIdempotencyKey(action) {
    mutationSequence += 1;
    const uuid = String(cryptoObject?.randomUUID?.() || "").trim().toLowerCase();
    if (!UUID_PATTERN.test(uuid)) throw createAdminErrorEnvelope({ code: "INVALID_REQUEST", retryable: false });
    return `admin.attendance.${action}.${uuid}.${mutationSequence}`.slice(0, 159);
  }

  function resolvePlayer(rowKeyValue) {
    if (state.status !== ADMIN_DATA_STATES.READY || !roster.reviewedDate
      || state.data.lock.locked || !isScanActorCurrent()) return "";
    return roster.references.get(String(rowKeyValue || "")) || "";
  }

  async function mutate({ fingerprint, action, request, successTitle, successMessage }) {
    if (destroyed || !hasPermission("attendance.manage")) {
      return { ok: false, error: createAdminErrorEnvelope({ code: "PERMISSION_DENIED", retryable: false }) };
    }
    if (activeMutations.has(fingerprint)) {
      return { ok: false, busy: true, error: createAdminErrorEnvelope({ code: "CONFLICT", retryable: false }) };
    }
    let key = pendingIdempotency.get(fingerprint);
    try {
      if (!key) {
        key = nextIdempotencyKey(action);
        pendingIdempotency.set(fingerprint, key);
      }
    } catch (error) {
      return { ok: false, error: safeError(error) };
    }

    activeMutations.add(fingerprint);
    try {
      const result = await request(key);
      pendingIdempotency.delete(fingerprint);
      if (!destroyed && successTitle) notify({ tone: "success", title: successTitle, message: successMessage });
      if (!destroyed) schedule(() => void load(), 0);
      return { ok: true, result };
    } catch (error) {
      const envelope = safeError(error);
      if (!envelope.retryable) pendingIdempotency.delete(fingerprint);
      if (!destroyed && successTitle) notify({ tone: "error", title: `${successTitle} failed`, message: envelope.userMessage });
      return { ok: false, error: envelope };
    } finally {
      activeMutations.delete(fingerprint);
    }
  }

  function correct(rowKeyValue, status, note = "") {
    const normalizedStatusValue = String(status || "").toLowerCase();
    const id = resolvePlayer(rowKeyValue);
    if (!id || !CORRECTION_STATUSES.has(normalizedStatusValue) || !state.data?.attendanceDate) {
      return Promise.resolve({ ok: false, error: createAdminErrorEnvelope({ code: "VALIDATION_FAILED", retryable: false }) });
    }
    return mutate({
      fingerprint: `correction:${roster.reviewedDate}:${id}:${normalizedStatusValue}:${String(note || "").trim()}`,
      action: "correction",
      request: (key) => api.correctAttendance({
        gameId: selectedGameId,
        playerId: id,
        attendanceDate: state.data.attendanceDate,
        status: normalizedStatusValue,
        note: String(note || "").trim() || undefined,
        idempotencyKey: key,
      }),
      successTitle: "Attendance corrected",
    });
  }

  function saveNote(rowKeyValue, note) {
    const id = resolvePlayer(rowKeyValue);
    const normalizedNote = String(note || "").trim();
    if (!id || !normalizedNote || !state.data?.attendanceDate) {
      return Promise.resolve({ ok: false, error: createAdminErrorEnvelope({ code: "VALIDATION_FAILED", retryable: false }) });
    }
    return mutate({
      fingerprint: `note:${roster.reviewedDate}:${id}:${normalizedNote}`,
      action: "note",
      request: (key) => api.saveAttendanceNote({
        gameId: selectedGameId,
        playerId: id,
        attendanceDate: state.data.attendanceDate,
        note: normalizedNote,
        idempotencyKey: key,
      }),
      successTitle: "Attendance note saved",
    });
  }

  function adjustReward(rowKeyValue, input = {}) {
    const id = resolvePlayer(rowKeyValue);
    const amount = Number(input.amount);
    const currencyCode = String(input.currencyCode || "ECO").trim().toUpperCase();
    const accountType = String(input.accountType || "checking").trim().toLowerCase();
    if (!id || !Number.isFinite(amount) || amount === 0 || !state.data?.attendanceDate) {
      return Promise.resolve({ ok: false, error: createAdminErrorEnvelope({ code: "VALIDATION_FAILED", retryable: false }) });
    }
    return mutate({
      fingerprint: `reward:${roster.reviewedDate}:${id}:${amount}:${currencyCode}:${accountType}:${String(input.note || "").trim()}`,
      action: "reward-adjustment",
      request: (key) => api.adjustAttendanceReward({
        gameId: selectedGameId,
        playerId: id,
        attendanceDate: state.data.attendanceDate,
        amount,
        currencyCode,
        accountType,
        note: String(input.note || "").trim() || undefined,
        idempotencyKey: key,
      }),
      successTitle: "Attendance reward adjusted",
      successMessage: "The server-authoritative ledger adjustment was recorded.",
    });
  }

  function setDayLocked(locked, reason = "") {
    if (!state.data?.attendanceDate) {
      return Promise.resolve({ ok: false, error: createAdminErrorEnvelope({ code: "VALIDATION_FAILED", retryable: false }) });
    }
    return mutate({
      fingerprint: `lock:${Boolean(locked)}:${state.data.attendanceDate}:${String(reason || "").trim()}`,
      action: locked ? "lock" : "unlock",
      request: (key) => api.setAttendanceLock({
        gameId: selectedGameId,
        attendanceDate: state.data.attendanceDate,
        locked: Boolean(locked),
        reason: String(reason || "").trim() || undefined,
        idempotencyKey: key,
      }),
      successTitle: locked ? "Attendance day locked" : "Attendance day unlocked",
      successMessage: locked ? "Further attendance changes are blocked by the server." : "Attendance changes are available again.",
    });
  }

  function render() {
    if (destroyed) throw new Error("Attendance controller has been destroyed.");
    const previousActions = currentView?.recordActions;
    const focusedControl = previousActions?.getFocusedControl();
    const previousRowKey = previousActions?.getSelectedRowKey();
    const sameDay = Boolean(roster.reviewedDate && roster.reviewedDate === mountedRoster?.reviewedDate);
    const previousPlayerId = mountedRoster?.references.get(previousRowKey);
    const selectedRowKey = sameDay && previousPlayerId
      ? [...roster.references].find(([, playerId]) => playerId === previousPlayerId)?.[0]
      : "";
    const sameActor = isScanActorCurrent();
    const keepActions = sameActor && sameDay && !state.data?.isEmpty && (!previousRowKey || selectedRowKey);
    let resetMessage = "";
    if (sameActor && !keepActions && previousActions?.hasDraft()) {
      if (!roster.reviewedDate) resetMessage = "The attendance date couldn’t be verified.";
      else if (!sameDay) resetMessage = "The attendance date changed.";
      else resetMessage = "The selected player is no longer on this roster.";
      resetMessage += " Unsaved changes were cleared.";
    }
    currentView?.destroy?.();
    currentView = AttendanceRoute({
      state,
      scanner: scan.getState(),
      recordActions: keepActions ? previousActions : null,
      selectedRowKey,
      focusedControl: sameActor ? focusedControl : null,
      resetMessage,
      rosterDateKnown: Boolean(roster.reviewedDate),
      onRefresh: load,
      onScan: scan.submit,
      onCheckScan: scan.check,
      onReviewAbandon: scan.reviewAbandon,
      onCorrect: correct,
      onSaveNote: saveNote,
      onAdjustReward: adjustReward,
      onSetLocked: setDayLocked,
    });
    mountedRoster = roster;
    return currentView;
  }

  function deactivate() {
    currentView?.destroy?.();
    currentView = null;
    mountedRoster = null;
    if (api.cancelAttendanceRequest?.() !== true) return;
    requestVersion += 1;
    if (!state.hasResolved) {
      state = createAdminDataState();
      roster = { references: new Map(), reviewedDate: null };
      rosterReadError = null;
    } else if (state.status === ADMIN_DATA_STATES.REFRESHING) {
      state = rosterReadError
        ? rejectAdminDataLoad(state, rosterReadError, { requestVersion })
        : resolveAdminDataLoad(state, state.data, {
          empty: state.data?.isEmpty === true,
          requestVersion,
          updatedAt: state.updatedAt,
        });
    }
  }

  return Object.freeze({
    load,
    render,
    deactivate,
    getState: () => state,
    getScannerState: scan.getState,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      requestVersion += 1;
      api.cancelAttendanceRequest?.();
      timers.forEach((timer) => clearTimeoutImpl?.(timer));
      timers.clear();
      activeMutations.clear();
      pendingIdempotency.clear();
      scan.release();
      roster.references.clear();
      mountedRoster = null;
      currentView?.destroy?.();
      currentView = null;
    },
  });
}
