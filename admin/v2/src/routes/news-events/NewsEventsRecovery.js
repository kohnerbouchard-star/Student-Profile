import { isAdminErrorEnvelope, normalizeAdminError } from "../../core/error-envelope.js";

export const RECOVERY_REASON_MIN = 12;
export const RECOVERY_REASON_MAX = 1_000;
export const RECOVERY_REASON_ERROR = "Enter a reason between 12 and 1,000 characters.";

export function recoveryReason(value) {
  const reason = typeof value === "string" ? value.trim() : "";
  // PostgreSQL counts code points. The existing HTTP validator also caps UTF-16 length.
  return reason.length <= RECOVERY_REASON_MAX && [...reason].length >= RECOVERY_REASON_MIN ? reason : null;
}

export function canCloseAfterRecovery(result) {
  return result.phase === "confirmed" && ["pending", "processing", "completed"].includes(result.latestStatus);
}

function makeRequestId() {
  return `nrr_${globalThis.crypto.randomUUID().replaceAll("-", "").toLowerCase()}`;
}

function canReview(row) {
  return row?.status === "failed" && Number.isSafeInteger(row.attemptCount) && row.recoveryAvailable !== false;
}

export function createNewsEventsRecovery({ canOperate, effectFor, refresh, send, readReceipt, journal, notify,
  onSavedRequestsChange = () => {},
}) {
  const attempts = new Map();
  const listeners = new Map();
  let storageReady = !journal;
  let restoring;

  function restore() {
    if (!journal) return;
    restoring ??= journal.restore().then((records) => {
      for (const record of records) {
        attempts.set(record.effectId, { ...record, phase: "unconfirmed", sendVersion: 0 });
      }
      storageReady = true;
    }).catch(() => { storageReady = false; });
    return restoring;
  }

  function retire(target, attempt) {
    try {
      journal?.retire(attempt);
      attempts.delete(target);
      return true;
    } catch {
      attempt.storageIssue = true;
      return false;
    }
  }

  function current(target) {
    const attempt = attempts.get(target);
    if (attempt?.phase !== "confirmed") return attempt;
    const row = effectFor(target);
    // Another failed worker attempt can be reviewed after this recovery was confirmed.
    if (row?.status === "failed" && row.attemptCount > attempt.attemptCount
      && row.attemptCount >= attempt.receiptAttemptCount && retire(target, attempt)) return undefined;
    return attempt;
  }

  function closeUnsent(target, attempt, latestStatus) {
    if (!retire(target, attempt)) return view(target, attempt, latestStatus);
    const result = { phase: "superseded", latestStatus };
    listeners.get(target)?.(result);
    if (canOperate()) onSavedRequestsChange();
    return result;
  }

  function view(target, attempt, latestStatus) {
    const row = effectFor(target);
    const failureChanged = Boolean(attempt && row && row.attemptCount !== attempt.attemptCount);
    return {
      phase: attempt?.phase || (storageReady ? "idle" : "storage-unavailable"),
      reason: attempt?.reason, reportedStatus: attempt?.reportedStatus, latestStatus, failureChanged,
      receiptStatus: attempt?.receiptStatus, recoveredAt: attempt?.recoveredAt, storageIssue: attempt?.storageIssue,
      resendAvailable: canReview(row) && attempt?.checkedRow === row && !failureChanged,
    };
  }

  function announce(target, attempt) {
    const snapshot = view(target, attempt);
    listeners.get(target)?.(snapshot);
    return snapshot;
  }

  function markUnconfirmed(target, attempt) {
    attempt.phase = "unconfirmed";
    const snapshot = announce(target, attempt);
    if (canOperate()) onSavedRequestsChange();
    return snapshot;
  }

  function confirm(attempt, receipt) {
    attempt.phase = "confirmed";
    attempt.receiptStatus = "confirmed";
    attempt.reportedStatus = receipt.status;
    attempt.receiptAttemptCount = receipt.attemptCount;
    attempt.recoveredAt = receipt.recoveredAt;
  }

  function recoveryTerms(attempt) {
    return { effectId: attempt.effectId, requestId: attempt.requestId, expectedAttemptCount: attempt.attemptCount };
  }

  async function prepareResend(target, attempt, reason) {
    if (attempt?.phase !== "unconfirmed" || attempt.verifying || !view(target, attempt).resendAvailable) return false;
    if (attempt.reason) return true;
    const reentered = recoveryReason(reason);
    if (!reentered) return false;
    attempt.verifying = true;
    try {
      if (!await journal.matchesReason(attempt, reentered)) return false;
      attempt.reason = reentered;
      return true;
    } catch {
      attempt.storageIssue = true;
      return false;
    } finally {
      attempt.verifying = false;
    }
  }

  async function submit(target, reason, { resend = false, originIsCurrent = () => true } = {}) {
    if (!canOperate()) return { phase: "unavailable" };
    let attempt = current(target);
    const row = effectFor(target);
    if (resend) {
      const snapshot = view(target, attempt, row?.status ?? null);
      if (!snapshot.resendAvailable || attempt?.phase !== "unconfirmed" || attempt.verifying) return snapshot;
      if (!await prepareResend(target, attempt, reason)) {
        return { ...view(target, attempt), reasonMismatch: !attempt.storageIssue };
      }
      if (!canOperate() || !originIsCurrent() || !view(target, attempt).resendAvailable) return view(target, attempt);
    } else {
      if (!storageReady) return { phase: "storage-unavailable" };
      if (attempt) return view(target, attempt);
      if (!canReview(row)) {
        notify({ tone: "error", title: "Recovery unavailable", message: "Refresh to check that this publication is still eligible for recovery." });
        return { phase: "unavailable" };
      }
      const reviewedReason = recoveryReason(reason);
      if (!reviewedReason) return { phase: "invalid" };
      try {
        attempt = { effectId: target, reason: reviewedReason, requestId: makeRequestId(), attemptCount: row.attemptCount, phase: "sending", sendVersion: 0 };
        attempts.set(target, attempt);
        announce(target, attempt);
        if (journal) await journal.record(attempt);
      } catch {
        attempts.delete(target);
        storageReady = false;
        return announce(target);
      }
      const currentRow = effectFor(target);
      if (!canOperate() || !originIsCurrent() || !canReview(currentRow) || currentRow.attemptCount !== attempt.attemptCount) {
        return markUnconfirmed(target, attempt);
      }
    }

    attempt.phase = "sending";
    attempt.sendVersion += 1;
    attempt.checkedRow = null;
    attempt.receiptStatus = undefined;
    announce(target, attempt);
    try {
      confirm(attempt, await send({ ...recoveryTerms(attempt), reason: attempt.reason }));
    } catch (error) {
      if (error?.attemptChanged === true) {
        attempt.phase = "unconfirmed";
        return closeUnsent(target, attempt, null);
      }
      if (!resend && error?.recoveryRejected === true && retire(target, attempt)) {
        const safe = isAdminErrorEnvelope(error) ? error : normalizeAdminError(error);
        const rejected = { phase: "rejected", message: safe.userMessage };
        listeners.get(target)?.(rejected);
        return rejected;
      }
      return markUnconfirmed(target, attempt);
    }

    announce(target, attempt);
    const canPresent = () => canOperate() && originIsCurrent();
    const latest = canPresent() ? await refresh(target) : null;
    const result = view(target, attempt, latest);
    if (canPresent() && canCloseAfterRecovery(result)) {
      notify({
        tone: "success",
        title: attempt.reportedStatus === "pending" ? "Recovery queued" : "Recovery request confirmed",
        message: "The recovery request was accepted. Check publication status and Player delivery separately.",
      });
    }
    return result;
  }

  async function check(target, { signal, originIsCurrent = () => true } = {}) {
    const attempt = attempts.get(target);
    const version = attempt?.sendVersion;
    const mayResend = attempt?.phase === "unconfirmed";
    const isCurrent = () => !signal?.aborted && originIsCurrent() && canOperate()
      && attempt === attempts.get(target) && version === attempt?.sendVersion;
    if (!attempt || !isCurrent()) return view(target, attempts.get(target));
    attempt.checkedRow = null;
    async function checkReceipt() {
      try {
        const receipt = await readReceipt({ ...recoveryTerms(attempt), signal });
        if (!isCurrent()) return false;
        if (receipt) confirm(attempt, receipt);
        else if (attempt.phase !== "confirmed") attempt.receiptStatus = "absent";
        return true;
      } catch {
        if (isCurrent()) attempt.receiptStatus = "unavailable";
        return false;
      }
    }
    if (readReceipt && !await checkReceipt()) return view(target, attempts.get(target));
    const latest = await refresh(target);
    if (!isCurrent()) return view(target, attempts.get(target));
    if (mayResend && attempt.phase === "unconfirmed") {
      const row = latest && latest !== "unknown" ? effectFor(target) : null;
      if (readReceipt && Number.isSafeInteger(row?.attemptCount) && row.attemptCount > attempt.attemptCount) {
        // The exact absence must come after observing an advance under the same class scope.
        if (await checkReceipt() && attempt.phase === "unconfirmed") return closeUnsent(target, attempt, latest);
        if (!isCurrent()) return view(target, attempts.get(target));
      }
      attempt.checkedRow = latest === "failed" && canReview(row) && row.attemptCount === attempt.attemptCount ? row : null;
    }
    return view(target, attempt, latest);
  }

  return Object.freeze({
    restore,
    has: (target) => Boolean(current(target)),
    targets: () => [...attempts.keys()],
    isUnconfirmed: (target) => attempts.get(target)?.phase === "unconfirmed",
    state: (target) => view(target, current(target)),
    subscribe(target, listener) {
      listeners.set(target, listener);
      return () => { if (listeners.get(target) === listener) listeners.delete(target); };
    },
    submit,
    check,
  });
}
