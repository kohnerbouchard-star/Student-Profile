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
  const random = globalThis.crypto?.randomUUID?.().replaceAll("-", "");
  return `news-recover:${Date.now()}:${random || Math.random().toString(36).slice(2)}`;
}

export function createNewsEventsRecovery({ canOperate, effectFor, refresh, send, notify }) {
  const attempts = new Map();
  const listeners = new Map();

  function current(target) {
    const attempt = attempts.get(target);
    if (attempt?.phase !== "confirmed") return attempt;
    const row = effectFor(target);
    // Another failed worker attempt can be reviewed after this recovery was confirmed.
    if (row?.status === "failed" && row.attemptCount > attempt.attemptCount && row.attemptCount >= attempt.receiptAttemptCount) {
      attempts.delete(target);
      return undefined;
    }
    return attempt;
  }

  function view(target, attempt, latestStatus) {
    const row = effectFor(target);
    const failureChanged = Boolean(attempt && row && row.attemptCount !== attempt.attemptCount);
    return {
      phase: attempt?.phase || "idle", reason: attempt?.reason, reportedStatus: attempt?.reportedStatus, latestStatus,
      resendAvailable: Boolean(row && attempt?.checkedRow === row) && !failureChanged, failureChanged,
    };
  }

  async function submit(target, reason, { resend = false, originIsCurrent = () => true } = {}) {
    if (!canOperate()) return { phase: "unavailable" };
    let attempt = current(target);
    const row = effectFor(target);
    if (resend) {
      const snapshot = view(target, attempt, row?.status ?? null);
      if (attempt?.phase !== "unconfirmed" || !snapshot.resendAvailable) return snapshot;
    } else {
      if (attempt) return view(target, attempt);
      if (row?.status !== "failed") {
        notify({ tone: "error", title: "Recovery unavailable", message: "Refresh to check that this publication is still eligible for recovery." });
        return { phase: "unavailable" };
      }
      const reviewedReason = recoveryReason(reason);
      if (!reviewedReason) return { phase: "invalid" };
      attempt = { reason: reviewedReason, requestId: makeRequestId(), attemptCount: row.attemptCount };
      attempts.set(target, attempt);
    }

    attempt.phase = "sending";
    attempt.sendVersion = (attempt.sendVersion || 0) + 1;
    attempt.checkedRow = null;
    listeners.get(target)?.(view(target, attempt));
    try {
      const receipt = await send({ effectId: target, requestId: attempt.requestId, reason: attempt.reason });
      attempt.phase = "confirmed";
      attempt.reportedStatus = receipt.status;
      attempt.receiptAttemptCount = receipt.attemptCount;
    } catch (error) {
      if (!resend && error?.recoveryRejected === true) {
        attempts.delete(target);
        const safe = isAdminErrorEnvelope(error) ? error : normalizeAdminError(error);
        const rejected = { phase: "rejected", message: safe.userMessage };
        listeners.get(target)?.(rejected);
        return rejected;
      }
      attempt.phase = "unconfirmed";
      const unconfirmed = view(target, attempt);
      listeners.get(target)?.(unconfirmed);
      return unconfirmed;
    }

    listeners.get(target)?.(view(target, attempt));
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

  async function check(target) {
    const attempt = attempts.get(target);
    const version = attempt?.phase === "unconfirmed" ? attempt.sendVersion : null;
    const latest = canOperate() ? await refresh(target) : null;
    if (version && attempt === attempts.get(target) && attempt.sendVersion === version && attempt.phase === "unconfirmed") {
      const row = latest && latest !== "unknown" && effectFor(target);
      attempt.checkedRow = row?.status === latest && row?.attemptCount === attempt.attemptCount ? row : null;
    }
    return view(target, attempts.get(target), latest);
  }

  return Object.freeze({
    state: (target) => view(target, current(target)),
    subscribe(target, listener) {
      listeners.set(target, listener);
      return () => { if (listeners.get(target) === listener) listeners.delete(target); };
    },
    submit,
    check,
  });
}
