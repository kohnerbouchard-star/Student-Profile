import {
  AdminDrawer,
  AdminErrorState,
  AdminIcon,
  AdminPageFrame,
  AdminStaleState,
} from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { ADMIN_DATA_STATES } from "../../core/data-state.js";
import { MarketHistoryPanel, MarketInstrumentDetail } from "./MarketInstrumentDetail.js";
import { isMarketAccessFailure } from "./MarketReadModel.js";
import { MarketSkeleton } from "./MarketSkeleton.js";
import { marketButton, publicRowKey, safeText } from "./MarketViewHelpers.js";
import { instrumentDirectory } from "./MarketInstrumentDirectory.js";
import { marketEventsPanel, recentTradesPanel, sessionContractNotice, summary } from "./MarketActivityPanels.js";

function resolvedMarket(model, options) {
  const directory = instrumentDirectory({ model, ...options });
  return Object.freeze({
    element: createElement("div", {
      className: "admin-market-route__resolved",
      children: [
        summary(model),
        sessionContractNotice(),
        directory.element,
        createElement("div", {
          className: "admin-market-route__activity-grid",
          children: [recentTradesPanel(model, options.onRefresh), marketEventsPanel(model, options.onRefresh)],
        }),
      ],
    }),
    updateFilters: directory.updateFilters,
  });
}

/** Composes the read-only financial Market route from the six-state contract. */
export function MarketRoute({
  state,
  className,
  filters = { query: "", sector: "all", type: "all", status: "all", country: "all" },
  detailState = {},
  selectedRowKey = "",
  onFiltersChange = () => {},
  onSelect = null,
  onDetailVisibilityChange = () => {},
  onRefresh = async () => {},
  loadDetail = null,
} = {}) {
  let destroyed = false;
  let directory = null;
  let drawer = null;
  let currentInstrument = null;
  let refreshDetail = null;
  let refreshStatus = null;
  let currentRowKey = "";
  let currentDetailState = detailState;
  let activeSelectedRowKey = safeText(selectedRowKey, "", 24);
  const requestDetail = typeof loadDetail === "function" ? loadDetail : onSelect;

  function detailFor(rowKey) {
    if (currentDetailState?.data?.rowKey === rowKey || activeSelectedRowKey === rowKey) {
      return currentDetailState;
    }
    return { status: ADMIN_DATA_STATES.INITIAL_LOADING, data: null, error: null };
  }

  function renderDrawerContent() {
    if (!drawer || !currentInstrument) return;
    drawer.setTitle(`${safeText(currentInstrument.symbol, "Instrument", 24)} instrument detail`);
    drawer.setDescription("Recorded prices and financial details.");
    const detail = detailFor(currentRowKey);
    const scrollTop = drawer.body.scrollTop;
    const observations = drawer.body.querySelector(".admin-market-chart__observations");
    const keepOpen = observations?.open;
    const restoreFocus = observations && observations.querySelector("summary") === drawer.body.ownerDocument.activeElement;
    drawer.setContent(MarketInstrumentDetail({
      instrument: currentInstrument,
      detailState: detail,
      onRetry: typeof requestDetail === "function" ? () => requestDetail(currentRowKey) : null,
    }));
    const nextObservations = drawer.body.querySelector(".admin-market-chart__observations");
    if (nextObservations && keepOpen) nextObservations.open = true;
    if (restoreFocus) nextObservations?.querySelector("summary")?.focus({ preventScroll: true });
    drawer.body.scrollTop = scrollTop;
    syncDetailRefresh(detail);
  }

  function syncDetailRefresh(detail) {
    if (!refreshDetail) return;
    const refreshing = detail.status === ADMIN_DATA_STATES.REFRESHING;
    const ready = detail.status === ADMIN_DATA_STATES.READY
      && !Object.values(detail.data?.panels || {}).some((panel) => panel.status === "failed");
    refreshDetail.setAttribute("aria-disabled", String(!ready));
    refreshStatus.textContent = refreshing ? "Refreshing…" : "";
  }

  function ensureDrawer() {
    if (drawer) return drawer;
    if (typeof requestDetail === "function") {
      refreshDetail = marketButton({
        label: "Refresh asset",
        icon: "refresh",
        quiet: true,
        action: "refresh-detail",
        onClick() {
          if (refreshDetail.getAttribute("aria-disabled") !== "true") void requestDetail(currentRowKey);
        },
      });
      refreshStatus = createElement("span", { attrs: { role: "status" } });
    }
    drawer = AdminDrawer({
      title: "Instrument detail",
      description: "Recorded prices and financial details.",
      footer: refreshDetail ? createElement("div", { className: "admin-u-actions", children: [refreshStatus, refreshDetail] }) : null,
      content: createElement("div"),
      size: "large",
      closeLabel: "Close instrument detail",
      onClose() {
        if (drawer) drawer.panel.dataset.open = "false";
        onDetailVisibilityChange();
      },
    });
    drawer.element.dataset.marketDrawer = "instrument-detail";
    drawer.panel.dataset.open = "false";
    return drawer;
  }

  function openDetail(instrument, opener) {
    if (destroyed) return;
    const rowKey = publicRowKey(instrument, 0);
    currentInstrument = instrument;
    currentRowKey = rowKey;
    activeSelectedRowKey = rowKey;
    currentDetailState = { status: ADMIN_DATA_STATES.INITIAL_LOADING, data: null, error: null };
    const activeDrawer = ensureDrawer();
    activeDrawer.body.scrollTop = 0;
    renderDrawerContent();
    activeDrawer.panel.dataset.open = "true";
    activeDrawer.open(opener);
    onDetailVisibilityChange();
    if (typeof requestDetail === "function") {
      try {
        void Promise.resolve(requestDetail(rowKey, opener)).catch(() => {});
      } catch (_error) {
        // Controller-owned error normalization publishes the safe failure state.
      }
    }
  }

  const isInitialLoad = state.status === ADMIN_DATA_STATES.INITIAL_LOADING;
  const isRefreshing = state.status === ADMIN_DATA_STATES.REFRESHING;
  const isBusy = isInitialLoad || isRefreshing;
  const accessLost = state.status === ADMIN_DATA_STATES.FAILED && isMarketAccessFailure(state.error);
  const permissionDenied = accessLost && state.error.code === "PERMISSION_DENIED";
  const refreshButton = accessLost ? null : marketButton({
    label: isRefreshing ? "Refreshing…" : "Refresh",
    icon: "refresh",
    quiet: true,
    action: "refresh",
    disabled: isBusy,
    onClick: onRefresh,
  });
  const route = createElement("div", {
    className: "admin-market-route",
    dataset: { adminV2State: state.status },
    attrs: {
      "aria-busy": isBusy,
    },
  });

  if (state.status === ADMIN_DATA_STATES.INITIAL_LOADING) {
    route.append(MarketSkeleton());
  } else if (state.status === ADMIN_DATA_STATES.FAILED) {
    route.append(AdminErrorState({
      title: permissionDenied ? "Market access restricted" : "Market Monitor could not be loaded",
      message: permissionDenied
        ? "You don’t have permission to view Market data for this class."
        : safeText(state.error?.userMessage, "Market data is temporarily unavailable.", 360),
      retryAfterSeconds: Number.isSafeInteger(state.error?.retryAfterSeconds)
        ? state.error.retryAfterSeconds
        : null,
      retry: !accessLost && state.error?.retryable ? { label: "Retry Market", onClick: onRefresh } : null,
    }));
  } else if (state.data) {
    directory = resolvedMarket(state.data, {
      filters,
      onFiltersChange,
      onOpenDetail: openDetail,
      onRefresh,
    });
    if (state.status === ADMIN_DATA_STATES.STALE) {
      route.append(AdminStaleState({
        message: safeText(
          state.error?.userMessage,
          "Showing the last authoritative Market data while the service recovers.",
          360,
        ),
        retry: { label: "Retry", onClick: onRefresh },
        content: directory.element,
      }));
    } else {
      if (state.status === ADMIN_DATA_STATES.REFRESHING) {
        route.append(createElement("div", {
          className: "admin-market-route__refresh-state",
          attrs: { role: "status" },
          children: [AdminIcon({ name: "refresh", size: 17 }), "Refreshing authoritative Market data…"],
        }));
      }
      route.append(directory.element);
    }
  }

  const pageFrame = AdminPageFrame({
    eyebrow: safeText(className, "Class market", 500),
    title: "Market Monitor",
    description: "Review listed assets, recorded prices, and market activity for this class.",
    actions: refreshButton,
    content: route,
  });

  pageFrame.element.classList.add("admin-market-page");
  return {
    ...pageFrame,
    canRefresh: !accessLost,
    containsFocus() {
      return drawer?.isOpen() || pageFrame.element.contains(pageFrame.element.ownerDocument.activeElement);
    },
    focusFailure() {
      const alert = route.querySelector('[role="alert"]');
      if (alert) {
        alert.tabIndex = -1;
        alert.focus();
      }
    },
    updateFilters(nextFilters) {
      directory?.updateFilters(nextFilters);
    },
    hasOpenDetail(rowKey) {
      return !destroyed && drawer?.isOpen() === true && rowKey === currentRowKey;
    },
    updateHistory(nextDetailState, rowKey) {
      if (!this.hasOpenDetail(rowKey)) return;
      const panel = drawer.body.querySelector("[data-market-history-panel]");
      if (!panel) return;
      currentDetailState = nextDetailState;
      const scrollTop = drawer.body.scrollTop;
      const observations = panel.querySelector(".admin-market-chart__observations");
      const active = panel.ownerDocument.activeElement;
      const restoreFocus = panel.contains(active);
      const nextPanel = MarketHistoryPanel({
        detailState: nextDetailState,
        instrument: currentInstrument,
        onRetry: typeof requestDetail === "function" ? () => requestDetail(rowKey) : null,
      });
      const nextObservations = nextPanel.querySelector(".admin-market-chart__observations");
      if (nextObservations && observations?.open) nextObservations.open = true;
      panel.replaceWith(nextPanel);
      syncDetailRefresh(nextDetailState);
      if (restoreFocus) {
        const summary = nextObservations?.querySelector("summary");
        if (summary) summary.focus({ preventScroll: true });
        else {
          nextPanel.tabIndex = -1;
          nextPanel.focus({ preventScroll: true });
        }
      }
      drawer.body.scrollTop = scrollTop;
    },
    updateDetail(nextDetailState, nextSelectedRowKey = "") {
      if (destroyed) return;
      currentDetailState = nextDetailState || {};
      const nextRowKey = safeText(nextSelectedRowKey, "", 24);
      if (nextRowKey) activeSelectedRowKey = nextRowKey;
      if (!drawer?.isOpen() || (nextRowKey && nextRowKey !== currentRowKey)) return;
      const nextProfile = nextDetailState?.data?.profile;
      if (nextProfile?.rowKey === currentRowKey) currentInstrument = nextProfile;
      renderDrawerContent();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      drawer?.destroy();
      drawer = null;
      currentInstrument = null;
      currentRowKey = "";
    },
  };
}
