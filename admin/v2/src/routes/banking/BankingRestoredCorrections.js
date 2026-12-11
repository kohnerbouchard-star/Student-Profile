import { CANCELLABLE_BANKING_CORRECTION_MARKER } from "./BankingCorrectionJournal.js";

function hasOutcome(status) {
  return status === "confirmed" || status === "cancelled";
}

/** Recover exact receipts and submit explicitly reviewed cancellation for unresolved corrections. */
export function createBankingRestoredCorrections({
  journal, api, gameId, canRead, resolveTarget, onChange, onConfirmed, scheduleChange,
}) {
  const records = new Map();
  const currentRequests = new Map();
  const mountedMarkers = new Set();
  let unavailable = false;

  function retireRequest(marker) {
    currentRequests.get(marker)?.abort();
    currentRequests.delete(marker);
    const record = records.get(marker);
    if (["checking", "cancelling"].includes(record?.status)) {
      records.set(marker, { ...record, status: "unconfirmed", checked: false });
    }
  }

  function updateMarkers(entries) {
    const storedMarkers = new Set(entries.map(({ marker }) => marker));
    for (const [marker, record] of records) {
      if (!storedMarkers.has(marker) && (!hasOutcome(record.status) || !resolveTarget(record.target)?.account)) {
        retireRequest(marker);
        records.delete(marker);
      }
    }
    for (const { marker, target } of entries) {
      if (mountedMarkers.has(marker)) continue;
      const previous = records.get(marker);
      if (previous && previous.target?.playerId === target?.playerId && previous.target?.accountKey === target?.accountKey) continue;
      retireRequest(marker);
      records.set(marker, { target, status: "unconfirmed", checked: false });
    }
  }

  async function restore(players, isCurrent) {
    if (!journal) return;
    try {
      const entries = await journal.restore(players);
      if (!isCurrent()) return;
      updateMarkers(entries);
      unavailable = false;
    } catch {
      if (isCurrent()) unavailable = true;
    }
  }

  async function reserve(target) {
    if (unavailable) throw new Error("Banking recovery journal unavailable.");
    const marker = await journal.record(target);
    mountedMarkers.add(marker);
    retireRequest(marker);
    records.delete(marker);
    return marker;
  }

  function retire(marker) {
    try {
      journal?.retire(marker);
      mountedMarkers.delete(marker);
    } catch {
      unavailable = true;
    }
  }

  async function resolveCorrection(marker, focus = false, cancelling = false) {
    const record = records.get(marker);
    if (!canRead() || record?.status !== "unconfirmed" ||
        (cancelling && !CANCELLABLE_BANKING_CORRECTION_MARKER.test(marker))) return;
    const current = resolveTarget(record.target);
    if (!current?.account) return;
    const controller = new AbortController();
    currentRequests.set(marker, controller);
    records.set(marker, { ...record, status: cancelling ? "cancelling" : "checking", checked: true, message: null });
    onChange(focus ? marker : null);
    const isCurrent = () => currentRequests.get(marker) === controller && canRead() && resolveTarget(record.target)?.account;
    try {
      const request = cancelling ? api.cancelBankingCorrection : api.readBankingCorrection;
      const result = await request({
        gameId, playerId: record.target.playerId, marker,
        accountType: current.account.accountType, currencyCode: current.account.currencyCode, signal: controller.signal,
      });
      if (!isCurrent()) return;
      if (hasOutcome(result.status)) {
        records.set(marker, { ...record, ...result });
        retire(marker);
        if (result.status === "confirmed") onConfirmed(record.target);
      } else {
        const message = cancelling ? "Banking could not confirm the cancellation. Check the original correction’s status." : null;
        records.set(marker, { ...record, checked: true, message });
      }
    } catch (error) {
      if (!isCurrent()) return;
      const recoveryMessage = cancelling ? "Banking could not confirm the cancellation." : "Banking could not check this correction.";
      records.set(marker, { ...record, checked: true, message: error?.userMessage || recoveryMessage });
    } finally {
      if (currentRequests.get(marker) === controller) {
        currentRequests.delete(marker);
        if (canRead()) onChange(focus ? marker : null);
      }
    }
  }

  function cancelMounted(marker, target) {
    if (!canRead() || !CANCELLABLE_BANKING_CORRECTION_MARKER.test(marker) || !resolveTarget(target)?.account) return false;
    records.set(marker, { target, status: "unconfirmed", checked: false });
    void resolveCorrection(marker, true, true);
    return true;
  }

  function checkNew() {
    for (const [marker, record] of records) {
      if (!record.checked && record.status === "unconfirmed") void resolveCorrection(marker);
    }
  }

  function blocked(target) {
    return unavailable || [...records.values()].some((record) => !hasOutcome(record.status)
      && record.target?.playerId === target.playerId && record.target?.accountKey === target.accountKey);
  }

  function entries() {
    return [...records].map(([marker, record]) => {
      const current = resolveTarget(record.target);
      const actionable = record.status === "unconfirmed" && current?.account;
      return [marker, {
        ...record,
        restored: true,
        playerName: current?.player.displayName,
        accountType: current?.account?.accountType,
        currencyCode: current?.account?.currencyCode,
        onCheck: actionable ? () => resolveCorrection(marker, true) : null,
        onCancel: actionable && CANCELLABLE_BANKING_CORRECTION_MARKER.test(marker)
          ? () => scheduleChange(() => { void resolveCorrection(marker, true, true); }) : null,
        onDismiss: hasOutcome(record.status) ? () => { records.delete(marker); onChange(null, record.target); } : null,
      }];
    });
  }

  function deactivate() {
    for (const marker of currentRequests.keys()) retireRequest(marker);
  }

  return Object.freeze({ restore, reserve, retire, cancelMounted, checkNew, blocked, entries, unavailable: () => unavailable, deactivate });
}
