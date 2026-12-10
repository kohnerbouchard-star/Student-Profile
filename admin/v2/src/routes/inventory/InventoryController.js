import {
  ADMIN_DATA_STATES,
  beginAdminDataLoad,
  createAdminDataState,
  rejectAdminDataLoad,
  resolveAdminDataLoad,
} from "../../core/data-state.js";
import {
  createAdminErrorEnvelope,
  isAdminErrorEnvelope,
  normalizeAdminError,
} from "../../core/error-envelope.js";
import { InventoryRoute } from "./InventoryRoute.js";

import {
  normalizeInventoryReadModel,
  normalizeInventoryRedemption,
  safeInventoryRequestId,
  safeInventoryText,
  summarizeInventoryRedemptions,
} from "./InventoryModel.js";

const FILTER_STATUSES = new Set(["pending", "approved", "rejected", "fulfilled", "all"]);
const ACTIONS = new Set(["approve", "reject", "fulfill"]);
const ACCESS_LOST_CODES = new Set(["SESSION_REQUIRED", "MFA_REQUIRED", "PERMISSION_DENIED", "NOT_FOUND"]);

function safeError(error) {
  return isAdminErrorEnvelope(error) ? error : normalizeAdminError(error);
}

function defaultFilters() {
  return Object.freeze({ query: "", status: "pending", limit: 25, offset: 0 });
}

function normalizeFilterStatus(value, fallback = "pending") {
  const status = String(value || "").trim().toLowerCase();
  return FILTER_STATUSES.has(status) ? status : fallback;
}

function normalizedQuery(value) {
  return safeInventoryText(value, 160).toLowerCase();
}

function allowedActions(status) {
  if (status === "pending") return new Set(["approve", "reject"]);
  if (status === "approved") return new Set(["fulfill"]);
  return new Set();
}

function requestIdentity(action, requestId) {
  const runtimeCrypto = globalThis.crypto;
  let suffix = "";
  if (typeof runtimeCrypto?.randomUUID === "function") {
    suffix = runtimeCrypto.randomUUID();
  } else if (typeof runtimeCrypto?.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    runtimeCrypto.getRandomValues(bytes);
    suffix = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  }
  if (!suffix) throw createAdminErrorEnvelope({ code: "REQUEST_FAILED", retryable: false });
  return `admin-inventory:${action}:${requestId}:${suffix}`.slice(0, 128);
}

function settleCancelledState(current) {
  if (!current.hasResolved) return createAdminDataState();
  if (current.status !== ADMIN_DATA_STATES.REFRESHING) return current;
  return createAdminDataState({
    status: current.data?.isEmpty ? ADMIN_DATA_STATES.EMPTY : ADMIN_DATA_STATES.READY,
    data: current.data,
    hasResolved: true,
    requestVersion: current.requestVersion,
    updatedAt: current.updatedAt,
  });
}

/** Owns Inventory redemption supervision without creating another inventory source of truth. */
export function createInventoryController({
  api,
  selectedGameId,
  hasPermission = () => false,
  onChange = () => {},
  notify = () => {},
} = {}) {
  for (const method of ["list", "review"]) {
    if (typeof api?.[method] !== "function") throw new TypeError(`Inventory API ${method} is unavailable.`);
  }

  let state = createAdminDataState();
  let filters = defaultFilters();
  let requestVersion = 0;
  let activeLoad = null;
  let destroyed = false;
  let currentView = null;

  function publish() {
    if (!destroyed) onChange(state);
  }

  function load({ status = filters.status, offset = filters.offset } = {}, { afterReview = false } = {}) {
    if (destroyed || !hasPermission("inventory.redeem")) return Promise.resolve(state);
    const nextStatus = normalizeFilterStatus(status, filters.status);
    const nextOffset = Number.isSafeInteger(Number(offset)) && Number(offset) >= 0 ? Number(offset) : 0;
    // One controller owns one class and page size. Search only filters the loaded page.
    const samePage = nextStatus === filters.status && nextOffset === filters.offset;
    if (samePage && activeLoad && !afterReview) return activeLoad.promise;
    const { limit } = filters;
    filters = Object.freeze({ ...filters, status: nextStatus, offset: nextOffset });

    activeLoad?.controller.abort();
    const controller = new AbortController();
    const version = ++requestVersion;
    const request = { controller, promise: null };
    request.promise = Promise.resolve().then(async () => {
      if (activeLoad !== request) return state;
      try {
        const queue = await api.list({
          gameId: selectedGameId,
          status: nextStatus,
          limit,
          offset: nextOffset,
          signal: controller.signal,
        });
        if (activeLoad !== request) return state;
        const model = normalizeInventoryReadModel(queue);
        state = resolveAdminDataLoad(state, model, { empty: model.isEmpty, requestVersion: version });
      } catch (failure) {
        if (activeLoad !== request) return state;
        const error = safeError(failure);
        const prior = ACCESS_LOST_CODES.has(error.code) ? createAdminDataState() : state;
        state = rejectAdminDataLoad(prior, error, { requestVersion: version });
      }
      activeLoad = null;
      publish();
      return state;
    });
    activeLoad = request;
    state = beginAdminDataLoad(samePage ? state : createAdminDataState(), { requestVersion: version });
    publish();
    return request.promise;
  }

  function updateQuery(value) {
    filters = Object.freeze({ ...filters, query: normalizedQuery(value) });
    currentView?.updateFilters?.(filters);
    return filters;
  }

  function selectStatus(value) {
    return load({ status: normalizeFilterStatus(value), offset: 0 });
  }

  function changePage(delta) {
    const step = Number(delta);
    if (!Number.isSafeInteger(step) || step === 0) return Promise.resolve(state);
    const nextOffset = Math.max(0, filters.offset + step * filters.limit);
    if (step > 0 && !state.data?.pagination?.hasMore) return Promise.resolve(state);
    if (nextOffset === filters.offset) return Promise.resolve(state);
    return load({ offset: nextOffset });
  }

  async function review({ rowKey, action, note = "" } = {}) {
    if (destroyed || !hasPermission("inventory.redeem")) {
      throw createAdminErrorEnvelope({ code: "PERMISSION_DENIED", retryable: false });
    }
    const requestId = safeInventoryRequestId(rowKey);
    const normalizedAction = safeInventoryText(action, 24).toLowerCase();
    const row = state.data?.redemptions?.find((candidate) => candidate.requestId === requestId) || null;
    if (!requestId || !row || !ACTIONS.has(normalizedAction)) {
      throw createAdminErrorEnvelope({ code: "INVALID_REQUEST", retryable: false });
    }
    if (!allowedActions(row.status).has(normalizedAction)) {
      throw createAdminErrorEnvelope({ code: "CONFLICT", retryable: false });
    }
    const reviewNote = safeInventoryText(note, 1000);
    if (normalizedAction === "reject" && !reviewNote) {
      throw createAdminErrorEnvelope({ code: "VALIDATION_FAILED", retryable: false });
    }

    try {
      const result = await api.review({
        gameId: selectedGameId,
        requestId,
        action: normalizedAction,
        note: reviewNote,
        idempotencyKey: requestIdentity(normalizedAction, requestId),
      });
      if (!destroyed) notify({
        tone: "success",
        title: result.outcome === "replayed" ? "Redemption already updated" : "Redemption updated",
        message: result.outcome === "replayed"
          ? "The previously committed inventory result is shown."
          : `${normalizedAction === "fulfill" ? "Fulfillment" : "Review"} was committed to the canonical inventory workflow.`,
      });
      return result;
    } catch (error) {
      throw safeError(error);
    }
  }

  function applyReviewResult(result) {
    if (destroyed || !hasPermission("inventory.redeem")) return Promise.resolve(state);
    const normalized = normalizeInventoryRedemption(result?.redemption);
    const index = normalized ? state.data?.redemptions.findIndex((row) => row.requestId === normalized.requestId) : -1;
    if (index >= 0) {
      const currentRows = [...state.data.redemptions];
      if (filters.status === "all" || normalized.status === filters.status) currentRows[index] = normalized;
      else currentRows.splice(index, 1);

      const currentPage = Object.freeze({
        ...state.data,
        redemptions: Object.freeze(currentRows),
        summary: summarizeInventoryRedemptions(currentRows),
        pagination: Object.freeze({ ...state.data.pagination, returned: currentRows.length }),
        isEmpty: currentRows.length === 0,
      });
      state = resolveAdminDataLoad(state, currentPage, {
        empty: currentPage.isEmpty,
        requestVersion: state.requestVersion,
      });
    }
    return load({}, { afterReview: true });
  }

  function render() {
    if (destroyed) throw new Error("Inventory controller has been destroyed.");
    currentView?.destroy?.();
    currentView = InventoryRoute({
      state,
      filters,
      onQueryChange: updateQuery,
      onStatusChange: selectStatus,
      onPage: changePage,
      onRefresh: load,
      onReview: review,
      onReviewCommitted: applyReviewResult,
    });
    return currentView;
  }

  function deactivate() {
    if (activeLoad) {
      const { controller } = activeLoad;
      activeLoad = null;
      controller.abort();
      state = settleCancelledState(state);
    }
    currentView?.destroy?.();
    currentView = null;
  }

  return Object.freeze({
    getState: () => state,
    getFilters: () => filters,
    load,
    updateQuery,
    selectStatus,
    changePage,
    review,
    applyReviewResult,
    render,
    deactivate,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      deactivate();
    },
  });
}
