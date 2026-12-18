function randomToken() {
  const crypto = globalThis.crypto;
  if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
  if (typeof crypto?.getRandomValues !== "function") throw new Error("Secure randomness is unavailable.");
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function stableValue(value) {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map(stableValue);
  if (typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stableValue(value[key])])
  );
}

function hashText(value) {
  const text = String(value || "");
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function createRequestId() {
  return `ptr_${randomToken()}`;
}

export function createIdempotencyKey(endpointKey) {
  const safeEndpoint = String(endpointKey || "write").replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 48);
  return `ptr_${safeEndpoint}_${randomToken().replaceAll("-", "")}`;
}

export function parseRetryAfter(value, now = Date.now()) {
  if (value === null || value === undefined || value === "") return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds * 1000));
  const date = Date.parse(String(value));
  return Number.isFinite(date) ? Math.max(0, date - now) : 0;
}

export function stableRequestKey({ endpointKey, method, path, params = {}, payload }) {
  const base = `${String(method || "GET").toUpperCase()}:${endpointKey}:${path}`;
  if (!Object.keys(params).length && payload === undefined) return base;
  return `${base}:${JSON.stringify(stableValue([params, payload]))}`;
}

export function stableOperationKey({ endpointKey, method, path, payload }) {
  const fingerprint = hashText(JSON.stringify(stableValue(payload || {})));
  return `${String(method || "POST").toUpperCase()}:${endpointKey}:${path}:${fingerprint}`;
}

export function mergeAbortSignals(...signals) {
  const activeSignals = signals.filter((signal) => signal && typeof signal.addEventListener === "function");
  if (!activeSignals.length) return { signal: null, cleanup: () => {} };
  if (activeSignals.length === 1) return { signal: activeSignals[0], cleanup: () => {} };

  const controller = new AbortController();
  const abort = () => controller.abort();
  for (const signal of activeSignals) {
    if (signal.aborted) {
      controller.abort();
      break;
    }
    signal.addEventListener("abort", abort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => activeSignals.forEach((signal) => signal.removeEventListener("abort", abort))
  };
}
