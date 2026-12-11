import { UUID_PATTERN } from "./BankingReadModel.js";

export const BANKING_CORRECTION_MARKER = /^bcr2?_[0-9a-f]{32}$/u;
export const CANCELLABLE_BANKING_CORRECTION_MARKER = /^bcr2_[0-9a-f]{32}$/u;
const TARGET_TAG = /^[0-9a-f]{64}$/u;
const STORAGE_PREFIX = "econovaria.admin.banking.recovery.v1";

/** Keep only opaque recovery markers and target digests in the current browser tab. */
export function createBankingCorrectionJournal({
  staffId, gameId, cryptoObject = globalThis.crypto, storage = () => globalThis.sessionStorage,
} = {}) {
  let scopedKey;
  const actor = UUID_PATTERN.test(staffId) ? staffId.toLowerCase() : staffId;
  const game = UUID_PATTERN.test(gameId) ? gameId.toLowerCase() : gameId;

  async function digest(...parts) {
    const bytes = new TextEncoder().encode(JSON.stringify([STORAGE_PREFIX, ...parts]));
    const hash = await cryptoObject.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function targetTag(playerId, accountKey) {
    return digest("target", actor, game, playerId, accountKey);
  }

  async function initialize() {
    if (!actor || !game) throw new Error("Banking recovery scope unavailable.");
    scopedKey ??= `${STORAGE_PREFIX}.${await digest("scope", actor, game)}`;
  }

  function read() {
    const raw = storage().getItem(scopedKey);
    const entries = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(entries) || entries.some((entry) =>
      !entry || typeof entry.marker !== "string" || !BANKING_CORRECTION_MARKER.test(entry.marker)
      || typeof entry.tag !== "string" || !TARGET_TAG.test(entry.tag)
    ) || new Set(entries.map(({ marker }) => marker)).size !== entries.length) {
      throw new Error("Banking recovery journal unavailable.");
    }
    return entries.map(({ marker, tag }) => ({ marker, tag }));
  }

  function write(entries) {
    const item = JSON.stringify(entries);
    storage().setItem(scopedKey, item);
    if (storage().getItem(scopedKey) !== item) throw new Error("Banking recovery marker was not saved.");
  }

  async function restore(players) {
    await initialize();
    if (read().length === 0) return [];
    const accounts = await Promise.all(players.flatMap((player) => player.resourceId
      ? player.accounts.map(async (account) => ({
        tag: await targetTag(player.resourceId, account.key),
        target: { playerId: player.resourceId, accountKey: account.key },
      }))
      : []));
    const matches = new Map();
    for (const { tag, target } of accounts) {
      matches.set(tag, matches.has(tag) ? null : target);
    }
    return read().map(({ marker, tag }) => ({ marker, target: matches.get(tag) || null }));
  }

  async function record({ playerId, accountKey }) {
    await initialize();
    const tag = await targetTag(playerId, accountKey);
    const marker = `bcr2_${cryptoObject.randomUUID().replaceAll("-", "").toLowerCase()}`;
    const entries = read();
    if (!BANKING_CORRECTION_MARKER.test(marker) || entries.some((entry) => entry.marker === marker || entry.tag === tag)) {
      throw new Error("Banking correction already has a pending recovery marker.");
    }
    write([...entries, { marker, tag }]);
    return marker;
  }

  function retire(marker) {
    const entries = read();
    const remaining = entries.filter((entry) => entry.marker !== marker);
    if (remaining.length === entries.length) return;
    if (remaining.length > 0) {
      write(remaining);
    } else {
      storage().removeItem(scopedKey);
      if (storage().getItem(scopedKey) !== null) throw new Error("Banking recovery marker was not cleared.");
    }
  }

  return Object.freeze({ restore, record, retire });
}
