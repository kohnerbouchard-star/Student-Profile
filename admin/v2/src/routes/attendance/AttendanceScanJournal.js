const STORAGE_PREFIX = "econovaria.admin.attendance.recovery.v1";
export const ATTENDANCE_SCAN_REFERENCE = /^asr_[a-f0-9]{32}$/u;

/** Stores one opaque scan reference per authenticated Staff and class in this tab. */
export function createAttendanceScanJournal({
  staffId, gameId, cryptoObject = globalThis.crypto, storage = () => globalThis.sessionStorage,
} = {}) {
  let scopedKey;

  function read() {
    if (!scopedKey) return { state: "unavailable" };
    try {
      const reference = storage().getItem(scopedKey);
      return reference === null || ATTENDANCE_SCAN_REFERENCE.test(reference)
        ? { state: "available", reference }
        : { state: "blocked" };
    } catch {
      return { state: "unavailable" };
    }
  }

  async function restore() {
    if (typeof staffId !== "string" || !staffId || typeof gameId !== "string" || !gameId) {
      return { state: "unavailable" };
    }
    if (!scopedKey) {
      try {
        const bytes = new TextEncoder().encode(JSON.stringify([STORAGE_PREFIX, staffId.toLowerCase(), gameId.toLowerCase()]));
        const digest = await cryptoObject.subtle.digest("SHA-256", bytes);
        const scope = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
        scopedKey = `${STORAGE_PREFIX}.${scope}`;
      } catch {
        return { state: "unavailable" };
      }
    }
    return read();
  }

  function reserve() {
    const existing = read();
    if (existing.state !== "available" || existing.reference) return existing;
    let reference;
    try {
      reference = `asr_${cryptoObject.randomUUID().replaceAll("-", "").toLowerCase()}`;
      if (!ATTENDANCE_SCAN_REFERENCE.test(reference)) return { state: "unavailable" };
      storage().setItem(scopedKey, reference);
    } catch {
      const current = read();
      return current.state !== "available" || current.reference ? current : { state: "unavailable" };
    }
    const saved = read();
    return saved.reference === reference
      ? { state: "available", reference, reserved: true }
      : { state: "blocked" };
  }

  function retire(reference) {
    try {
      const current = storage().getItem(scopedKey);
      if (current === null) return true;
      if (current !== reference) return false;
      storage().removeItem(scopedKey);
      return storage().getItem(scopedKey) === null;
    } catch {
      return false;
    }
  }

  return Object.freeze({ restore, reserve, retire });
}
