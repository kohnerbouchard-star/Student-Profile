import {
  ADMIN_DATA_STATES,
  beginAdminDataLoad,
  createAdminDataState,
  rejectAdminDataLoad,
  resolveAdminDataLoad,
} from "../../core/data-state.js";
import { createAdminErrorEnvelope } from "../../core/error-envelope.js";
import { MarketRoute } from "./MarketRoute.js";
import { createMarketHistoryRefresh } from "./MarketHistoryRefresh.js";

import {
  isRecord,
  normalizeMarketBatch,
  normalizeMarketDetail,
  normalizeMarketHistory,
  safeError,
  safeFilterText,
  safeText,
  safeTicker,
} from "./MarketReadModel.js";

// Preserve the existing public controller module's read-model entry point.
export { normalizeMarketReadModel } from "./MarketReadModel.js";

// Every Admin Market read, including the selected chart, requires market.manage.
const ACCESS_FAILURES = new Set(["SESSION_REQUIRED", "MFA_REQUIRED", "GAME_CONTEXT_REQUIRED", "PERMISSION_DENIED"]);

function rejectedPanel(panel) {
  return panel?.status === "rejected" ? safeError(panel.reason) : null;
}

function historyRetryAfter(error) {
  if (error?.retryable === false) return null;
  const seconds = error?.retryAfterSeconds;
  return Number.isSafeInteger(seconds) ? Math.min(seconds * 1000, 2_147_483_647) : undefined;
}

/** Owns Market reads, filters, lazy detail state, and deterministic cancellation. */
export function createMarketController({
  api,
  selectedGameId,
  hasPermission = () => false,
  onChange = () => {},
  historyRuntime = globalThis,
} = {}) {
  for (const method of ["readMarket", "readMarketDetail"]) {
    if (typeof api?.[method] !== "function") throw new TypeError(`Market API ${method} is unavailable.`);
  }

  let state = createAdminDataState();
  let detailState = createAdminDataState();
  let filters = Object.freeze({
    query: "",
    sector: "all",
    type: "all",
    status: "all",
    country: "all",
  });
  let resourceIds = new Map();
  let requestVersion = 0;
  let detailRequestVersion = 0;
  let selectedRowKey = "";
  let detailResourceId = "";
  let destroyed = false;
  let currentView = null;
  let fullDetailVersion = null;

  function canRefreshHistory() {
    return !destroyed && fullDetailVersion === null
      && detailResourceId && resourceIds.get(selectedRowKey) === detailResourceId
      && detailState.data?.rowKey === selectedRowKey && currentView?.hasOpenDetail(selectedRowKey);
  }

  const historyRefresh = createMarketHistoryRefresh({
    runtime: historyRuntime,
    eligible: canRefreshHistory,
    refresh: refreshHistory,
  });

  async function refreshHistory(signal) {
    if (accessLost()) return null;
    const rowKey = selectedRowKey;
    const resourceId = detailResourceId;
    const version = detailRequestVersion;
    let result;
    try {
      result = await api.readMarketDetail({ gameId: selectedGameId, resourceId, signal, chartOnly: true });
    } catch (error) {
      result = { panels: { chart: { status: "rejected", reason: error } } };
    }
    if (signal.aborted || !canRefreshHistory() || rowKey !== selectedRowKey ||
      resourceId !== detailResourceId || version !== detailRequestVersion || result?.current === false) return;
    if (accessLost(result)) return null;

    const { status, observations, previousListingPeriod } = normalizeMarketHistory(result);
    const previous = detailState.data;
    const history = observations ?? (status.error?.code === "NOT_FOUND" ? Object.freeze([]) : previous.chart);
    const chart = status.status === "failed" && history.length
      ? Object.freeze({ ...status, status: "stale" }) : status;
    const priorChart = previous.panels.chart;
    if (chart.status !== priorChart.status || chart.retryAt !== priorChart.retryAt || chart.error?.code !== priorChart.error?.code
      || chart.error?.userMessage !== priorChart.error?.userMessage
      || chart.error?.retryAfterSeconds !== priorChart.error?.retryAfterSeconds
      || chart.error?.retryable !== priorChart.error?.retryable
      || JSON.stringify(history) !== JSON.stringify(previous.chart)
      || JSON.stringify(previousListingPeriod) !== JSON.stringify(previous.previousListingPeriod)) {
      detailState = createAdminDataState({
        ...detailState,
        data: Object.freeze({
          ...previous, chart: history, previousListingPeriod, panels: Object.freeze({ ...previous.panels, chart }),
        }),
      });
      currentView.updateHistory(detailState, rowKey);
    }
    return historyRetryAfter(chart.error);
  }

  function publish() {
    if (!destroyed) onChange(state);
  }

  function publishDetail() {
    if (!destroyed) currentView?.updateDetail?.(detailState, selectedRowKey);
  }

  function clearDetail() {
    api.cancelMarketDetailRequest?.();
    selectedRowKey = "";
    detailResourceId = "";
    detailRequestVersion += 1;
    detailState = createAdminDataState({ requestVersion: detailRequestVersion });
    fullDetailVersion = null;
    historyRefresh.sync();
  }

  function clearMarket(error) {
    // Fence both request slots before a late sibling can restore revoked data.
    requestVersion += 1;
    api.cancelMarketRequest?.();
    resourceIds.clear();
    clearDetail();
    state = rejectAdminDataLoad(createAdminDataState(), error, { requestVersion });
    publish();
  }

  function accessLost(result, failure) {
    const denial = failure || Object.values(result?.panels || {}).map(rejectedPanel)
      .find((error) => ACCESS_FAILURES.has(error?.code));
    if (ACCESS_FAILURES.has(denial?.code)) {
      clearMarket(denial);
      return true;
    }
    if (hasPermission("market.manage")) return false;
    if (requestVersion && state.status !== ADMIN_DATA_STATES.FAILED) {
      clearMarket(createAdminErrorEnvelope({ code: "PERMISSION_DENIED", retryable: false }));
    }
    return true;
  }

  async function load() {
    if (destroyed || accessLost()) return state;
    api.cancelMarketRequest?.();
    requestVersion += 1;
    const version = requestVersion;
    state = beginAdminDataLoad(state, { requestVersion: version });
    publish();

    try {
      const result = await api.readMarket({ gameId: selectedGameId });
      if (destroyed || version !== requestVersion || result?.current === false) return state;
      if (accessLost(result)) return state;
      const normalized = normalizeMarketBatch(result);
      resourceIds = normalized.resourceIds;
      state = resolveAdminDataLoad(state, normalized.model, {
        empty: normalized.model.isEmpty,
        requestVersion: version,
      });
      if (selectedRowKey && resourceIds.get(selectedRowKey) !== detailResourceId) clearDetail();
    } catch (error) {
      if (destroyed || version !== requestVersion) return state;
      const failure = safeError(error);
      if (accessLost(null, failure)) return state;
      if (failure.code === "NOT_FOUND") {
        clearMarket(failure);
        return state;
      }
      state = rejectAdminDataLoad(state, failure, { requestVersion: version });
    }
    publish();
    return state;
  }

  async function loadDetail(value) {
    if (destroyed || accessLost()) return detailState;
    const rowKey = safeTicker(isRecord(value) ? value.rowKey || value.symbol : value);
    const instrument = state.data?.instruments?.find((item) => item.rowKey === rowKey) || null;
    const resourceId = resourceIds.get(rowKey);
    api.cancelMarketDetailRequest?.();
    detailRequestVersion += 1;
    const version = detailRequestVersion;
    fullDetailVersion = version;
    historyRefresh.sync();
    selectedRowKey = rowKey;
    detailState = beginAdminDataLoad(
      rowKey === detailState.data?.rowKey && resourceId === detailResourceId ? detailState : createAdminDataState(),
      { requestVersion: version },
    );
    detailResourceId = resourceId || "";

    if (!rowKey || !instrument || !resourceId) {
      detailState = rejectAdminDataLoad(
        detailState,
        createAdminErrorEnvelope({ code: "NOT_FOUND", retryable: false }),
        { requestVersion: version },
      );
      fullDetailVersion = null;
      publishDetail();
      return detailState;
    }
    publishDetail();

    try {
      const result = await api.readMarketDetail({
        gameId: selectedGameId,
        resourceId,
      });
      if (destroyed || version !== detailRequestVersion || result?.current === false) {
        return detailState;
      }
      if (accessLost(result)) return detailState;
      const missing = rejectedPanel(result?.panels?.profile);
      if (missing?.code === "NOT_FOUND") throw missing;
      const detail = normalizeMarketDetail(result, rowKey, instrument, detailState.data);
      detailState = resolveAdminDataLoad(detailState, detail, {
        empty: false,
        requestVersion: version,
      });
    } catch (error) {
      if (destroyed || version !== detailRequestVersion) return detailState;
      const failure = safeError(error);
      if (accessLost(null, failure)) return detailState;
      const previous = failure.code === "NOT_FOUND" ? createAdminDataState() : detailState;
      detailState = rejectAdminDataLoad(previous, failure, { requestVersion: version });
    } finally {
      if (fullDetailVersion === version) {
        fullDetailVersion = null;
        historyRefresh.restart(historyRetryAfter(detailState.error || detailState.data?.panels.chart.error));
      }
    }
    publishDetail();
    return detailState;
  }

  function updateFilters(nextFilters = {}) {
    const type = safeFilterText(nextFilters.type ?? filters.type);
    const status = safeFilterText(nextFilters.status ?? filters.status);
    filters = Object.freeze({
      query: safeText(nextFilters.query ?? filters.query, 160),
      sector: safeFilterText(nextFilters.sector ?? filters.sector),
      type: ["all", "stock", "unknown"].includes(type) ? type : "all",
      status: ["all", "active", "inactive", "recent", "unknown"].includes(status)
        ? status
        : "all",
      country: safeFilterText(nextFilters.country ?? filters.country),
    });
    currentView?.updateFilters?.(filters);
    return filters;
  }

  function render() {
    if (destroyed) throw new Error("Market controller has been destroyed.");
    const openDetail = currentView?.getOpenDetail?.();
    currentView?.destroy?.();
    const nextView = currentView = MarketRoute({
      state,
      filters,
      detailState,
      selectedRowKey,
      onFiltersChange: updateFilters,
      onRefresh: load,
      onSelect: loadDetail,
      onDetailVisibilityChange: historyRefresh.sync,
      loadDetail,
    });
    if (openDetail?.rowKey === selectedRowKey && resourceIds.get(selectedRowKey) === detailResourceId) {
      queueMicrotask(() => {
        if (destroyed || currentView !== nextView) return;
        nextView.restoreOpenDetail?.(openDetail);
        historyRefresh.sync();
      });
    } else {
      historyRefresh.sync();
      if (openDetail && state.status === ADMIN_DATA_STATES.FAILED) {
        queueMicrotask(() => {
          if (!destroyed && currentView === nextView) nextView.focusFailure();
        });
      }
    }
    return nextView;
  }

  function settleCancelledState(current, version) {
    if (!current.hasResolved) return createAdminDataState();
    if (current.status !== ADMIN_DATA_STATES.REFRESHING) return current;
    return createAdminDataState({
      status: current.data?.isEmpty ? ADMIN_DATA_STATES.EMPTY : ADMIN_DATA_STATES.READY,
      data: current.data,
      hasResolved: true,
      requestVersion: version,
      updatedAt: current.updatedAt,
    });
  }

  function cancelForDeactivation() {
    if (api.cancelMarketRequest?.() === true) {
      requestVersion += 1;
      state = settleCancelledState(state, requestVersion);
    }
    if (api.cancelMarketDetailRequest?.() === true) {
      detailRequestVersion += 1;
      fullDetailVersion = null;
      detailState = settleCancelledState(detailState, detailRequestVersion);
    }
  }

  return Object.freeze({
    getState: () => state,
    getFilters: () => filters,
    getDetailState: () => detailState,
    getSelectedRowKey: () => selectedRowKey,
    load,
    loadDetail,
    updateFilters,
    render,
    deactivate() {
      cancelForDeactivation();
      currentView?.destroy?.();
      currentView = null;
      historyRefresh.sync();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      historyRefresh.destroy();
      requestVersion += 1;
      detailRequestVersion += 1;
      api.cancelMarketRequest?.();
      api.cancelMarketDetailRequest?.();
      currentView?.destroy?.();
      currentView = null;
      resourceIds.clear();
      selectedRowKey = "";
    },
  });
}
