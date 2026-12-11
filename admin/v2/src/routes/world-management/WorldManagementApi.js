import {
  WORLD_MANAGEMENT_RESOURCE_KEYS, WORLD_ARRIVAL_CLASS_IDS, DEFAULT_TIMEOUT_MS, CAMPAIGN_ID_PATTERN,
  EFFECT_ID_PATTERN, ASSIGNMENT_ID_PATTERN, ROUTE_ID_PATTERN, WorldTransportDiagnostic,
  normalizeTimeout, requirePublicId, requireIdempotencyKey, requireRevision, requireReason, basePath,
  resourceSpecs, linkAbortSignal, requestWorldJson, PANEL_VALIDATORS, asSafeRejection, settlePanel,
  validateMutation,
} from "./WorldManagementProtocol.js";
export { WORLD_MANAGEMENT_RESOURCE_KEYS, WORLD_ARRIVAL_CLASS_IDS } from "./WorldManagementProtocol.js";
import { createAdminBffTransport } from "../../api/admin-bff-transport.js";


/**
 * Route-owned adapter for the authoritative World administrator contracts.
 * The default transport is the existing scoped HttpOnly Admin BFF.
 */
export function createWorldManagementApi({
  selectedGameId,
  session = () => globalThis.EconovariaAdminAuthSession?.read?.(),
  fetchImpl = null,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const gameId = String(selectedGameId || "").trim();
  if (!gameId) throw new TypeError("World Management game context is unavailable.");

  const transport = typeof fetchImpl === "function"
    ? fetchImpl
    : createAdminBffTransport({ selectedGameId: gameId, session });

  let activeRequestVersion = 0;
  let activeController = null;
  const inFlightMutations = new Map();

  async function readWorldManagement({ signal, timeoutMs: requestTimeoutMs, effectsOnly = false } = {}) {
    activeRequestVersion += 1;
    const requestVersion = activeRequestVersion;
    activeController?.abort();

    const batchController = new AbortController();
    activeController = batchController;
    const unlinkAbort = linkAbortSignal(signal, batchController);
    const specs = resourceSpecs(gameId);
    const requestTimeout = normalizeTimeout(requestTimeoutMs, normalizeTimeout(timeoutMs));

    try {
      const resources = effectsOnly ? ["effects"] : WORLD_MANAGEMENT_RESOURCE_KEYS;
      const entries = await Promise.all(resources.map(async (key) => [
        key,
        await settlePanel(
          transport,
          specs[key],
          { signal: batchController.signal, timeoutMs: requestTimeout },
          PANEL_VALIDATORS[key],
        ),
      ]));
      return Object.freeze({
        requestVersion,
        current: requestVersion === activeRequestVersion,
        panels: Object.freeze(Object.fromEntries(entries)),
      });
    } finally {
      unlinkAbort();
      if (activeController === batchController) activeController = null;
    }
  }

  function cancelWorldRequest() {
    if (!activeController) return false;
    activeRequestVersion += 1;
    activeController.abort();
    activeController = null;
    return true;
  }

  function mutation({ path, body, idempotencyKey, signal, timeoutMs: requestTimeoutMs, validate = validateMutation }) {
    try {
      const key = requireIdempotencyKey(idempotencyKey);
      const fingerprint = JSON.stringify({ path, body });
      const existing = inFlightMutations.get(key);
      if (existing) {
        if (existing.fingerprint !== fingerprint) {
          return asSafeRejection(
            new WorldTransportDiagnostic({ status: 409, code: "CONFLICT" }),
          );
        }
        return existing.promise;
      }

      const promise = requestWorldJson(transport, path, {
        method: "POST",
        body,
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        signal,
        timeoutMs: normalizeTimeout(requestTimeoutMs, normalizeTimeout(timeoutMs)),
        validate,
      });
      const entry = { fingerprint, promise };
      inFlightMutations.set(key, entry);
      const clear = () => {
        if (inFlightMutations.get(key) === entry) inFlightMutations.delete(key);
      };
      promise.then(clear, clear);
      return promise;
    } catch (error) {
      return asSafeRejection(error);
    }
  }

  function controlCampaign({
    campaignId,
    action,
    expectedRevision,
    reason,
    scheduledAt,
    idempotencyKey,
    signal,
  } = {}) {
    try {
      const campaign = requirePublicId(campaignId, CAMPAIGN_ID_PATTERN);
      const normalizedAction = String(action || "").trim().toLowerCase();
      const settingCheckpoint = normalizedAction === "set_checkpoint";
      if (!["pause", "resume", "emergency_disable", "set_checkpoint"].includes(normalizedAction)) {
        throw new WorldTransportDiagnostic({ status: 422, code: "VALIDATION_FAILED" });
      }
      if (settingCheckpoint && (
        typeof scheduledAt !== "string" || !Number.isFinite(Date.parse(scheduledAt))
        || new Date(scheduledAt).toISOString() !== scheduledAt
      )) {
        throw new WorldTransportDiagnostic({ status: 422, code: "VALIDATION_FAILED" });
      }
      const revision = requireRevision(expectedRevision);
      return mutation({
        path: `${basePath(gameId)}/campaign/control`,
        body: {
          action: normalizedAction,
          campaignId: campaign,
          ...(settingCheckpoint ? { scheduledAt } : { correctedPhase: null }),
          expectedRevision: revision,
          reason: requireReason(reason),
        },
        validate: settingCheckpoint ? (payload, response) => {
          validateMutation(payload, response);
          const receipt = payload.data.outcome;
          const recordedTime = typeof receipt?.scheduled_at === "string"
            ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(\d{1,6}))?(?:Z|[+-]\d{2}:\d{2})$/u.exec(receipt.scheduled_at)
            : null;
          if (receipt?.campaign_id !== campaign || receipt.status !== "paused"
            || receipt.revision !== revision + 1
            || !recordedTime || /[1-9]/u.test(recordedTime[1]?.slice(3) || "")
            || Date.parse(receipt.scheduled_at) !== Date.parse(scheduledAt)) {
            throw new WorldTransportDiagnostic({ status: 502, code: "INVALID_RESPONSE" });
          }
          return payload;
        } : validateMutation,
        idempotencyKey,
        signal,
      });
    } catch (error) {
      return asSafeRejection(error);
    }
  }

  function recoverEffect({
    effectId,
    reason,
    requestId,
    idempotencyKey = requestId,
    signal,
  } = {}) {
    try {
      const effect = requirePublicId(effectId, EFFECT_ID_PATTERN);
      const requestKey = requireIdempotencyKey(requestId);
      return mutation({
        path: `${basePath(gameId)}/campaign/effects/${encodeURIComponent(effect)}/recover`,
        body: { reason: requireReason(reason), requestId: requestKey },
        idempotencyKey,
        signal,
      });
    } catch (error) {
      return asSafeRejection(error);
    }
  }

  function correctArrivalClass({
    assignmentId,
    classId,
    expectedRevision,
    reason,
    requestId,
    idempotencyKey = requestId,
    signal,
  } = {}) {
    try {
      const assignment = requirePublicId(assignmentId, ASSIGNMENT_ID_PATTERN);
      const requestKey = requireIdempotencyKey(requestId);
      const normalizedClassId = String(classId || "").trim().toLowerCase();
      if (!WORLD_ARRIVAL_CLASS_IDS.includes(normalizedClassId)) {
        throw new WorldTransportDiagnostic({ status: 422, code: "VALIDATION_FAILED" });
      }
      return mutation({
        path: `${basePath(gameId)}/arrival-classes/${encodeURIComponent(assignment)}/correct`,
        body: {
          classId: normalizedClassId,
          expectedRevision: requireRevision(expectedRevision),
          reason: requireReason(reason),
          requestId: requestKey,
        },
        idempotencyKey,
        signal,
      });
    } catch (error) {
      return asSafeRejection(error);
    }
  }

  function updateRouteState({
    routeIds,
    status,
    reason,
    expectedRevision,
    requestId,
    idempotencyKey = requestId,
    signal,
  } = {}) {
    try {
      const normalizedRouteIds = Array.isArray(routeIds)
        ? routeIds.map((routeId) => requirePublicId(routeId, ROUTE_ID_PATTERN))
        : [];
      if (normalizedRouteIds.length < 1 || normalizedRouteIds.length > 100) {
        throw new WorldTransportDiagnostic({ status: 422, code: "VALIDATION_FAILED" });
      }
      const requestKey = requireIdempotencyKey(requestId);
      const normalizedStatus = String(status || "").trim().toLowerCase();
      const normalizedReason = String(reason || "").trim().toLowerCase();
      const supportedPair = (normalizedStatus === "closed" && normalizedReason === "war")
        || (normalizedStatus === "open" && normalizedReason === "recovery");
      if (!supportedPair) {
        throw new WorldTransportDiagnostic({ status: 422, code: "VALIDATION_FAILED" });
      }
      return mutation({
        path: `${basePath(gameId)}/routes/state`,
        body: {
          costMultiplierBasisPoints: 10_000,
          durationMultiplierBasisPoints: 10_000,
          expectedRevision: requireRevision(expectedRevision),
          reason: normalizedReason,
          requestId: requestKey,
          routeIds: normalizedRouteIds,
          status: normalizedStatus,
        },
        idempotencyKey,
        signal,
      });
    } catch (error) {
      return asSafeRejection(error);
    }
  }

  return Object.freeze({
    readWorldManagement,
    cancelWorldRequest,
    controlCampaign,
    recoverEffect,
    correctArrivalClass,
    updateRouteState,
    getRequestVersion: () => activeRequestVersion,
    isCurrentRequestVersion: (version) => Number(version) === activeRequestVersion,
  });
}
