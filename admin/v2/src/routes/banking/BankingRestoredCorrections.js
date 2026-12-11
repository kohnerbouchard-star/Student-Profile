/** Restored markers can recover a receipt through a read only. */
export function createBankingRestoredCorrections({
  journal, api, gameId, canRead, resolveTarget, onChange, onConfirmed,
}) {
  const records = new Map();
  const currentRequests = new Map();
  const mountedMarkers = new Set();
  let unavailable = false;

  function cancel(marker) {
    currentRequests.get(marker)?.abort();
    currentRequests.delete(marker);
    const record = records.get(marker);
    if (record?.status === "checking") {
      records.set(marker, { ...record, status: "unconfirmed", checked: false });
    }
  }

  function updateMarkers(entries) {
    const storedMarkers = new Set(entries.map(({ marker }) => marker));
    for (const [marker, record] of records) {
      if (!storedMarkers.has(marker) && (record.status !== "confirmed" || !resolveTarget(record.target)?.account)) {
        cancel(marker);
        records.delete(marker);
      }
    }
    for (const { marker, target } of entries) {
      if (mountedMarkers.has(marker)) continue;
      const previous = records.get(marker);
      if (previous && previous.target?.playerId === target?.playerId && previous.target?.accountKey === target?.accountKey) continue;
      cancel(marker);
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
    cancel(marker);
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

  async function check(marker, focus = false) {
    const record = records.get(marker);
    if (!canRead() || record?.status !== "unconfirmed") return;
    const current = resolveTarget(record.target);
    if (!current?.account) return;
    const controller = new AbortController();
    currentRequests.set(marker, controller);
    records.set(marker, { ...record, status: "checking", checked: true, message: null });
    onChange(focus ? marker : null);
    const isCurrent = () => currentRequests.get(marker) === controller && canRead() && resolveTarget(record.target)?.account;
    try {
      const result = await api.readBankingCorrection({
        gameId, playerId: record.target.playerId, marker,
        accountType: current.account.accountType, currencyCode: current.account.currencyCode, signal: controller.signal,
      });
      if (!isCurrent()) return;
      if (result.status === "confirmed") {
        records.set(marker, { ...record, ...result });
        retire(marker);
        onConfirmed(record.target);
      } else {
        records.set(marker, { ...record, checked: true, message: null });
      }
    } catch (error) {
      if (!isCurrent()) return;
      records.set(marker, { ...record, checked: true, message: error?.userMessage || "Banking could not check this correction." });
    } finally {
      if (currentRequests.get(marker) === controller) {
        currentRequests.delete(marker);
        if (canRead()) onChange(focus ? marker : null);
      }
    }
  }

  function checkNew() {
    for (const [marker, record] of records) {
      if (!record.checked && record.status === "unconfirmed") void check(marker);
    }
  }

  function blocked(target) {
    return unavailable || [...records.values()].some((record) => record.status !== "confirmed"
      && record.target?.playerId === target.playerId && record.target?.accountKey === target.accountKey);
  }

  function entries() {
    return [...records].map(([marker, record]) => {
      const current = resolveTarget(record.target);
      return [marker, {
        ...record,
        restored: true,
        playerName: current?.player.displayName,
        accountType: current?.account?.accountType,
        currencyCode: current?.account?.currencyCode,
        onCheck: record.status === "unconfirmed" && current?.account ? () => check(marker, true) : null,
        onDismiss: record.status === "confirmed" ? () => { records.delete(marker); onChange(null, record.target); } : null,
      }];
    });
  }

  function deactivate() {
    for (const marker of currentRequests.keys()) cancel(marker);
  }

  return Object.freeze({ restore, reserve, retire, checkNew, blocked, entries, unavailable: () => unavailable, deactivate });
}
