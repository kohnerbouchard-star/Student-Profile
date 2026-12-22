import {
  ADMIN_DATA_STATES,
  beginAdminDataLoad,
  createAdminDataState,
  rejectAdminDataLoad,
  resolveAdminDataLoad,
} from "../../core/data-state.js";
import { createAdminErrorEnvelope } from "../../core/error-envelope.js";
import { createMarketHistoryRefresh } from "./MarketHistoryRefresh.js";
import { MarketRoute } from "./MarketRoute.js";

import {
  isMarketAccessFailure,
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

function historyDelay(error) {
  if (error?.retryable === false) return null;
  return Number.isSafeInteger(error?.retryAfterSeconds) ? error.retryAfterSeconds * 1000 : undefined;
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
  let destroyed = false;
  let currentView = null;
  let detailResourceId = "";
  let loadingDetail = false;

  function canRefreshHistory() {
    return !destroyed && !loadingDetail && detailResourceId
      && resourceIds.get(selectedRowKey) === detailResourceId
      && detailState.data?.rowKey === selectedRowKey && currentView?.hasOpenDetail(selectedRowKey);
  }

  const historyRefresh = createMarketHistoryRefresh({
    runtime: historyRuntime,
    eligible: canRefreshHistory,
    refresh: refreshHistory,
  });

  async function refreshHistory(signal) {
    if (accessLost()) return null;
    const version = detailRequestVersion;
    const rowKey = selectedRowKey;
    let result;
    try {
      result = await api.readMarketDetail({
        gameId: selectedGameId, resourceId: detailResourceId, signal, chartOnly: true,
      });
    } catch (reason) {
      result = { panels: { chart: { status: "rejected", reason } } };
    }
    if (signal.aborted || version !== detailRequestVersion || !canRefreshHistory() || result?.current === false) return;
    if (accessLost(result)) return null;

    const { panel, observations } = normalizeMarketHistory(result);
    const previous = detailState.data;
    const chart = observations ?? (panel.error?.retryable ? previous.chart : []);
    const chartPanel = panel.status === "failed" && chart.length
      ? Object.freeze({ ...panel, status: "stale" }) : panel;
    if (JSON.stringify([chart, chartPanel]) !== JSON.stringify([previous.chart, previous.panels.chart])) {
      detailState = createAdminDataState({
        ...detailState,
        data: Object.freeze({ ...previous, chart, panels: Object.freeze({ ...previous.panels, chart: chartPanel }) }),
      });
      currentView.updateHistory(detailState, rowKey);
    }
    return historyDelay(panel.error);
  }

  function publish() {
    if (!destroyed) onChange(state);
  }

  function publishDetail() {
    if (!destroyed) currentView?.updateDetail?.(detailState, selectedRowKey);
  }

  function clearDetail() {
    detailRequestVersion += 1;
    api.cancelMarketDetailRequest?.();
    selectedRowKey = "";
    detailResourceId = "";
    loadingDetail = false;
    detailState = createAdminDataState({ requestVersion: detailRequestVersion });
    historyRefresh.sync();
  }

  function clearMarket(error) {
    requestVersion += 1;
    api.cancelMarketRequest?.();
    clearDetail();
    resourceIds.clear();
    state = rejectAdminDataLoad(createAdminDataState(), error, { requestVersion });
    publish();
  }

  function accessLost(result, failure) {
    const denial = failure || Object.values(result?.panels || {})
      .filter((panel) => panel.status === "rejected")
      .map((panel) => safeError(panel.reason))
      .find(isMarketAccessFailure);
    if (isMarketAccessFailure(denial)) {
      clearMarket(createAdminErrorEnvelope({ ...denial, retryable: false }));
      return true;
    }
    if (hasPermission("market.manage")) return false;
    if (requestVersion && !isMarketAccessFailure(state.error)) {
      clearMarket(createAdminErrorEnvelope({ code: "PERMISSION_DENIED" }));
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
      if (selectedRowKey && resourceIds.get(selectedRowKey) !== detailResourceId) {
        clearDetail();
      }
    } catch (error) {
      if (destroyed || version !== requestVersion) return state;
      const failure = safeError(error);
      if (accessLost(null, failure)) return state;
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
    loadingDetail = true;
    historyRefresh.sync();
    selectedRowKey = rowKey;
    detailState = beginAdminDataLoad(
      rowKey === detailState.data?.rowKey && resourceId === detailResourceId ? detailState : createAdminDataState(),
      { requestVersion: version },
    );

    detailResourceId = resourceId || "";
    if (!rowKey || !instrument || !resourceId) {
      loadingDetail = false;
      detailState = rejectAdminDataLoad(
        detailState,
        createAdminErrorEnvelope({ code: "NOT_FOUND", retryable: false }),
        { requestVersion: version },
      );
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
      const detail = normalizeMarketDetail(result, rowKey, instrument, detailState.data);
      detailState = resolveAdminDataLoad(detailState, detail, {
        empty: false,
        requestVersion: version,
      });
    } catch (error) {
      if (destroyed || version !== detailRequestVersion) return detailState;
      const failure = safeError(error);
      if (accessLost(null, failure)) return detailState;
      detailState = rejectAdminDataLoad(detailState, failure, { requestVersion: version });
    } finally {
      if (version === detailRequestVersion) {
        loadingDetail = false;
        historyRefresh.restart(historyDelay(detailState.error || detailState.data?.panels.chart.error));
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

  function render({ className } = {}) {
    if (destroyed) throw new Error("Market controller has been destroyed.");
    const focusFailure = isMarketAccessFailure(state.error) && currentView?.containsFocus();
    const oldHeading = currentView?.element.querySelector("h1");
    const focusHeading = currentView?.hasOpenDetail(selectedRowKey) ||
      (oldHeading && oldHeading === oldHeading.ownerDocument.activeElement);
    currentView?.destroy?.();
    const view = MarketRoute({
      state,
      className,
      filters,
      detailState,
      selectedRowKey,
      onFiltersChange: updateFilters,
      onDetailVisibilityChange: historyRefresh.sync,
      onRefresh: load,
      onSelect: loadDetail,
      loadDetail,
    });
    currentView = view;
    historyRefresh.sync();
    if (focusFailure || focusHeading) {
      queueMicrotask(() => {
        if (currentView !== view) return;
        if (focusFailure) {
          view.focusFailure();
        } else {
          const heading = view.element.querySelector("h1");
          if (!heading?.isConnected) return;
          heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
        }
      });
    }
    return view;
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
      loadingDetail = false;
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
