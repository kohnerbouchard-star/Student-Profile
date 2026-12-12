const PREFIX = "econovaria.admin.news.recovery.v1";
const PUBLIC_EFFECT = /^cec_[0-9a-f]{32}$/u;
const REQUEST_MARKER = /^nrr_[0-9a-f]{32}$/u;
const DIGEST = /^[0-9a-f]{64}$/u;

export function createNewsEventsRecoveryJournal({ staffId, gameId, cryptoObject = globalThis.crypto, storage = () => globalThis.sessionStorage }) {
  let scopeKey;

  async function digest(...parts) {
    const data = new TextEncoder().encode(JSON.stringify([PREFIX, staffId, gameId, ...parts]));
    const bytes = new Uint8Array(await cryptoObject.subtle.digest("SHA-256", data));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  async function initialize() {
    if (!staffId || !gameId) throw new Error("News recovery scope is unavailable.");
    scopeKey ??= `${PREFIX}.${await digest("scope")}`;
  }

  function read() {
    const raw = storage().getItem(scopeKey);
    const entries = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(entries) || entries.some((entry) => !entry || !PUBLIC_EFFECT.test(entry.effectId)
      || !REQUEST_MARKER.test(entry.requestId) || !Number.isSafeInteger(entry.attemptCount) || entry.attemptCount < 0
      || !DIGEST.test(entry.reasonDigest)) || new Set(entries.map(({ effectId }) => effectId)).size !== entries.length
      || new Set(entries.map(({ requestId }) => requestId)).size !== entries.length) {
      throw new Error("News recovery records are unavailable.");
    }
    return entries.map(({ effectId, requestId, attemptCount, reasonDigest }) => ({ effectId, requestId, attemptCount, reasonDigest }));
  }

  function write(entries) {
    const value = entries.length ? JSON.stringify(entries) : null;
    if (value === null) storage().removeItem(scopeKey);
    else storage().setItem(scopeKey, value);
    if (storage().getItem(scopeKey) !== value) throw new Error("News recovery record storage could not be verified.");
  }

  function reasonFingerprint({ effectId, requestId, attemptCount }, reason) {
    return digest("review-reason", effectId, requestId, attemptCount, reason);
  }

  return Object.freeze({
    async restore() {
      await initialize();
      return read();
    },
    async record({ effectId, requestId, attemptCount, reason }) {
      await initialize();
      const terms = { effectId, requestId, attemptCount };
      const reasonDigest = await reasonFingerprint(terms, reason);
      const entries = read();
      if (!PUBLIC_EFFECT.test(effectId) || !REQUEST_MARKER.test(requestId) || !Number.isSafeInteger(attemptCount)
        || attemptCount < 0 || entries.some((entry) => entry.effectId === effectId || entry.requestId === requestId)) {
        throw new Error("A News recovery record could not be saved for this publication.");
      }
      write([...entries, { ...terms, reasonDigest }]);
    },
    async matchesReason(entry, reason) {
      return await reasonFingerprint(entry, reason) === entry.reasonDigest;
    },
    retire({ effectId, requestId }) {
      write(read().filter((item) => item.effectId !== effectId || item.requestId !== requestId));
    },
  });
}
