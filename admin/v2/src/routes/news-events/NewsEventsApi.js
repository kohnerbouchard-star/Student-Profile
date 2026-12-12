import { normalizeAdminError } from "../../core/error-envelope.js";
import { RECOVERY_REASON_ERROR, recoveryReason } from "./NewsEventsRecovery.js";

const DEFAULT_TIMEOUT_MS = 15_000;
const EFFECT_ID_PATTERN = /^cec_[0-9a-f]{32}$/i;
const GAME_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OPAQUE_GAME_PATTERN = /^[a-z0-9][a-z0-9._~-]{15,127}$/i;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,159}$/;
const BULLETIN_REFERENCE = /^mnb_[0-9a-f]{64}$/u;
const PUBLICATION_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u;
const RECOVERY_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u;
const PRE_WRITE_REJECTIONS = new Map([
  ["invalid_proxy_path", 400], ["invalid_game_scope", 400],
  ["csrf_validation_failed", 403], ["staff_permission_denied", 403], ["staff_mfa_required", 403],
  ["admin_rate_limit_exceeded", 429], ["campaign_effect_attempt_changed", 409],
]);
const RECOVERY_STATUSES = new Set(["pending", "processing", "completed", "failed"]);

function isRecord(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function requireGameId(value) {
  const gameId = String(value || "").trim();
  if (!GAME_ID_PATTERN.test(gameId) && !OPAQUE_GAME_PATTERN.test(gameId)) {
    throw new TypeError("News & Events game context is invalid.");
  }
  return encodeURIComponent(gameId);
}

function requireEffectId(value) {
  const effectId = String(value || "").trim().toLowerCase();
  if (!EFFECT_ID_PATTERN.test(effectId)) throw new TypeError("News publication target is invalid.");
  return effectId;
}

function requireRequestId(value) {
  const requestId = String(value || "").trim();
  if (!REQUEST_ID_PATTERN.test(requestId)) throw new TypeError("News publication recovery request identity is invalid.");
  return requestId;
}

function panelValidator(key, payload) {
  const data = payload?.data;
  if (!isRecord(data)) return false;
  if (key === "campaign") return Array.isArray(data.campaigns);
  if (key === "history") return Array.isArray(data.history);
  if (key === "effects") return Array.isArray(data.effects) && isRecord(data.summary);
  return false;
}

function publicationText(value, maximum) {
  return typeof value === "string" && value.trim() && [...value].length <= maximum;
}

function readPublicationData(body, effectId) {
  const publication = body?.data?.publication;
  if (body?.data?.ok !== true || !isRecord(publication) || publication.effectId !== effectId) return null;
  if (publication.state === "unavailable") return Object.freeze({ state: "unavailable" });
  const { bulletinRef, headline, explanation, postedAt, playerAvailable } = publication;
  if (
    publication.state !== "recorded" || typeof bulletinRef !== "string" || !BULLETIN_REFERENCE.test(bulletinRef) ||
    !publicationText(headline, 300) || !publicationText(explanation, 4_000) ||
    typeof postedAt !== "string" || !PUBLICATION_TIME.test(postedAt) || !Number.isFinite(Date.parse(postedAt)) ||
    typeof playerAvailable !== "boolean"
  ) return null;
  return Object.freeze({ state: "recorded", bulletinRef, headline, explanation, postedAt, playerAvailable });
}

function recoveryReceipt(outcome, effectId, expectedAttemptCount) {
  if (!isRecord(outcome) || outcome.command_id !== effectId || !RECOVERY_STATUSES.has(outcome.command_status)
    || !Number.isSafeInteger(outcome.attempt_count) || outcome.attempt_count < expectedAttemptCount
    || typeof outcome.recovered_at !== "string" || !RECOVERY_TIME.test(outcome.recovered_at)
    || !Number.isFinite(Date.parse(outcome.recovered_at))) return null;
  return Object.freeze({ status: outcome.command_status, attemptCount: outcome.attempt_count, recoveredAt: outcome.recovered_at });
}

function requireAttemptCount(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError("News publication attempt is invalid.");
  return value;
}

function headerRequestId(response) {
  return String(
    response?.headers?.get?.("x-request-id")
      || response?.headers?.get?.("request-id")
      || "",
  ).trim();
}

async function safeJson(response) {
  try {
    const payload = await response.json();
    return isRecord(payload) ? payload : null;
  } catch (_error) {
    return null;
  }
}

function responseError(response, body) {
  const error = new Error("Admin News & Events request failed.");
  error.status = Number(response?.status || 0);
  error.code = body?.code || body?.error?.code || "";
  error.retryable = body?.retryable === true || body?.error?.retryable === true;
  error.requestId = headerRequestId(response) || body?.requestId || body?.error?.requestId || "";
  const retryAfter = Number(response?.headers?.get?.("retry-after") || 0);
  if (Number.isInteger(retryAfter) && retryAfter > 0) error.retryAfterSeconds = retryAfter;
  return error;
}

function invalidResponse(response) {
  const error = new Error("Admin News & Events response was incomplete.");
  error.status = Number(response?.status || 0);
  error.code = "INVALID_RESPONSE";
  error.requestId = headerRequestId(response);
  error.retryable = true;
  return error;
}

function linkedSignal(externalSignal, controller) {
  if (!externalSignal) return () => {};
  if (externalSignal.aborted) {
    controller.abort(externalSignal.reason);
    return () => {};
  }
  const abort = () => controller.abort(externalSignal.reason);
  externalSignal.addEventListener("abort", abort, { once: true });
  return () => externalSignal.removeEventListener("abort", abort);
}

async function readCampaignResource(fetchImpl, path, { signal, timeoutMs, project }) {
  const controller = new AbortController();
  const unlink = linkedSignal(signal, controller);
  const timer = setTimeout(() => controller.abort(new DOMException("Request timed out", "TimeoutError")), timeoutMs);
  try {
    const response = await fetchImpl(path, {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    const body = await safeJson(response);
    if (!response.ok) throw responseError(response, body);
    const data = project(body);
    if (!data) throw invalidResponse(response);
    return Object.freeze({ data, requestId: headerRequestId(response) });
  } finally {
    clearTimeout(timer);
    unlink();
  }
}

function readPanel(fetchImpl, key, path, options) {
  return readCampaignResource(fetchImpl, path, {
    ...options,
    project: (body) => panelValidator(key, body) ? body.data : null,
  });
}

function safePanelFailure(error, context = {}) {
  return Object.freeze({
    status: "rejected",
    reason: normalizeAdminError(error, context),
  });
}

function settledPanel(result) {
  return result.status === "fulfilled"
    ? Object.freeze({ status: "fulfilled", value: result.value })
    : safePanelFailure(result.reason, {
      timedOut: result.reason?.name === "TimeoutError",
      networkError: result.reason instanceof TypeError && !Number(result.reason?.status),
    });
}

/**
 * Route-local adapter over the existing world campaign Admin BFF contracts.
 * It deliberately exposes no create/edit/schedule mutation because those
 * capabilities do not exist in the current News/Event Admin contract.
 */
export function createNewsEventsApi({
  fetchImpl = globalThis.fetch?.bind(globalThis),
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  if (typeof fetchImpl !== "function") throw new TypeError("News & Events Admin transport is unavailable.");
  const boundedTimeout = Number.isFinite(Number(timeoutMs))
    ? Math.max(1_000, Math.min(Number(timeoutMs), 60_000))
    : DEFAULT_TIMEOUT_MS;
  let requestVersion = 0;
  let activeController = null;

  function cancelRead() {
    if (!activeController) return false;
    activeController.abort(new DOMException("Request cancelled", "AbortError"));
    activeController = null;
    return true;
  }

  async function readNewsEvents({ gameId, signal } = {}) {
    const id = requireGameId(gameId);
    cancelRead();
    requestVersion += 1;
    const version = requestVersion;
    const controller = new AbortController();
    activeController = controller;
    const unlink = linkedSignal(signal, controller);
    const base = `/api/admin/games/${id}/world/campaign`;
    try {
      const settled = await Promise.allSettled([
        readPanel(fetchImpl, "campaign", base, { signal: controller.signal, timeoutMs: boundedTimeout }),
        readPanel(fetchImpl, "history", `${base}/history?limit=250`, { signal: controller.signal, timeoutMs: boundedTimeout }),
        readPanel(fetchImpl, "effects", `${base}/effects?status=all&limit=250`, { signal: controller.signal, timeoutMs: boundedTimeout }),
      ]);
      return Object.freeze({
        requestVersion: version,
        current: version === requestVersion && !controller.signal.aborted,
        panels: Object.freeze({
          campaign: settledPanel(settled[0]),
          history: settledPanel(settled[1]),
          effects: settledPanel(settled[2]),
        }),
      });
    } finally {
      unlink();
      if (activeController === controller) activeController = null;
    }
  }

  async function readNewsPublication({ gameId, effectId, signal } = {}) {
    const id = requireGameId(gameId);
    const target = requireEffectId(effectId);
    try {
      const result = await readCampaignResource(fetchImpl, `/api/admin/games/${id}/world/campaign/effects/${target}/publication`, {
        signal,
        timeoutMs: boundedTimeout,
        project: (body) => readPublicationData(body, target),
      });
      return result.data;
    } catch (error) {
      throw normalizeAdminError(error, {
        timedOut: error?.name === "TimeoutError",
        networkError: error instanceof TypeError && !Number(error?.status),
      });
    }
  }

  async function readNewsRecoveryReceipt({ gameId, effectId, requestId, expectedAttemptCount, signal } = {}) {
    const id = requireGameId(gameId);
    const target = requireEffectId(effectId);
    const identity = requireRequestId(requestId);
    const expected = requireAttemptCount(expectedAttemptCount);
    const path = `/api/admin/games/${id}/world/campaign/effects/${target}/recover?${new URLSearchParams({ requestId: identity })}`;
    try {
      const result = await readCampaignResource(fetchImpl, path, {
        signal,
        timeoutMs: boundedTimeout,
        project(body) {
          const stored = body?.data?.receipt;
          if (stored === null) return { receipt: null };
          if (stored?.recovered_attempt_count !== expected) return null;
          const receipt = recoveryReceipt(stored, target, expected);
          return receipt ? { receipt } : null;
        },
      });
      return result.data.receipt;
    } catch (error) {
      throw normalizeAdminError(error, {
        timedOut: error?.name === "TimeoutError",
        networkError: error instanceof TypeError && !Number(error?.status),
      });
    }
  }

  async function recoverNewsPublication({ gameId, effectId, reason, requestId, expectedAttemptCount } = {}) {
    const id = requireGameId(gameId);
    const target = requireEffectId(effectId);
    const identity = requireRequestId(requestId);
    const reviewedReason = recoveryReason(reason);
    if (!reviewedReason) throw new TypeError(RECOVERY_REASON_ERROR);
    const expected = requireAttemptCount(expectedAttemptCount);
    const path = `/api/admin/games/${id}/world/campaign/effects/${target}/recover`;
    let response;
    let body;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new DOMException("Request timed out", "TimeoutError")), boundedTimeout);
    try {
      response = await fetchImpl(path, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "Idempotency-Key": identity,
        },
        credentials: "include",
        cache: "no-store",
        redirect: "error",
        signal: controller.signal,
        body: JSON.stringify({ reason: reviewedReason, requestId: identity, expectedAttemptCount: expected }),
      });
      body = await safeJson(response);
      if (!response.ok) throw responseError(response, body);
      const outcome = body?.data?.outcome;
      const receipt = recoveryReceipt(outcome, target, expected);
      if (!receipt || !(outcome.recovery_outcome === "replayed" || (outcome.recovery_outcome === "recovered"
        && receipt.status === "pending" && receipt.attemptCount === expected))) throw invalidResponse(response);
      return receipt;
    } catch (error) {
      const rawCode = body?.code ?? body?.error?.code;
      const safe = normalizeAdminError(error, {
        code: rawCode === "staff_mfa_required" ? "MFA_REQUIRED" : undefined,
        timedOut: controller.signal.reason?.name === "TimeoutError",
        networkError: error instanceof TypeError && !Number(error?.status),
      });
      const recoveryRejected = !controller.signal.aborted && Boolean(response) && PRE_WRITE_REJECTIONS.get(rawCode) === response.status;
      const attemptChanged = recoveryRejected && rawCode === "campaign_effect_attempt_changed";
      throw Object.freeze({ ...safe, recoveryRejected, attemptChanged });
    } finally {
      clearTimeout(timer);
    }
  }

  return Object.freeze({
    readNewsEvents,
    readNewsPublication,
    readNewsRecoveryReceipt,
    recoverNewsPublication,
    cancelNewsEventsRequest: cancelRead,
  });
}
