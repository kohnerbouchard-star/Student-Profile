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
import { MarketSkeleton } from "./MarketSkeleton.js";
import { marketButton, publicRowKey, safeText } from "./MarketViewHelpers.js";
import { instrumentDirectory } from "./MarketInstrumentDirectory.js";
import { marketEventsPanel, recentTradesPanel, sessionContractNotice, summary } from "./MarketActivityPanels.js";

const MARKET_OBSERVATION_PICKER = "[data-market-observation-picker]";
const HISTORY_REFRESH = "[data-market-detail-refresh]";
const HISTORY_RANGE_ALL = '[data-market-history-range="all"]';
const HISTORY_RANGE_RECENT = '[data-market-history-range="recent"]';
const FINANCIALS_HEADING = "#admin-market-detail-fundamentals";
const FINANCIALS_RETRY = "[data-market-financials-retry]";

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
  let currentRowKey = "";
  let currentDetailState = detailState;
  let observationSelection = "";
  let historyRange = "all";
  let activeSelectedRowKey = safeText(selectedRowKey, "", 24);
  const requestDetail = typeof loadDetail === "function" ? loadDetail : onSelect;

  function detailFor(rowKey) {
    if (currentDetailState?.data?.rowKey === rowKey || activeSelectedRowKey === rowKey) {
      return currentDetailState;
    }
    return { status: ADMIN_DATA_STATES.INITIAL_LOADING, data: null, error: null };
  }

  function drawerPosition() {
    const body = drawer?.body;
    const active = body?.ownerDocument.activeElement;
    const focus = body?.contains(active) && (active.matches(FINANCIALS_RETRY)
      ? FINANCIALS_HEADING
      : [MARKET_OBSERVATION_PICKER, HISTORY_REFRESH, HISTORY_RANGE_ALL, HISTORY_RANGE_RECENT, FINANCIALS_HEADING]
        .find((selector) => active.matches(selector)));
    return { scrollTop: body?.scrollTop ?? 0, focus };
  }

  function restoreDrawerPosition({ scrollTop, focus }) {
    const body = drawer?.body;
    if (!body) return;
    body.scrollTop = scrollTop;
    if (!focus) return;
    const target = body.querySelector(focus) || body.querySelector(HISTORY_REFRESH) || body.querySelector('[role="alert"]');
    if (target?.matches('[role="alert"]')) target.tabIndex = -1;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function detailOptions() {
    return {
      instrument: currentInstrument,
      detailState: detailFor(currentRowKey),
      onRetry: typeof requestDetail === "function" ? () => requestDetail(currentRowKey) : null,
      observation: {
        selection: observationSelection,
        onSelect: (key) => { observationSelection = key; },
        range: historyRange,
        onRange: (range) => {
          if (range === historyRange) return;
          historyRange = range;
          renderHistoryPanel();
        },
      },
    };
  }

  function renderHistoryPanel() {
    const panel = drawer?.body.querySelector("[data-market-history-panel]");
    if (!panel) return;
    const position = drawerPosition();
    panel.replaceWith(MarketHistoryPanel(detailOptions()));
    restoreDrawerPosition(position);
  }

  function renderDrawerContent() {
    if (!drawer || !currentInstrument) return;
    const position = drawerPosition();
    drawer.setTitle(`${safeText(currentInstrument.symbol, "Instrument", 24)} instrument detail`);
    drawer.setDescription("Instrument details, recorded prices, and financial data.");
    drawer.setContent(MarketInstrumentDetail(detailOptions()));
    restoreDrawerPosition(position);
  }

  function ensureDrawer() {
    if (drawer) return drawer;
    drawer = AdminDrawer({
      title: "Instrument detail",
      description: "Instrument details and recorded prices.",
      content: createElement("div"),
      size: "large",
      closeLabel: "Close instrument detail",
      protectUnsavedChanges: false,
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
    if (rowKey !== currentRowKey || !(currentDetailState?.data?.panels?.chart?.retryAt > Date.now())) {
      observationSelection = "";
      historyRange = "all";
    }
    currentInstrument = instrument;
    currentRowKey = rowKey;
    activeSelectedRowKey = rowKey;
    currentDetailState = { status: ADMIN_DATA_STATES.INITIAL_LOADING, data: null, error: null };
    const activeDrawer = ensureDrawer();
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

  const refreshButton = marketButton({
    label: state.status === ADMIN_DATA_STATES.REFRESHING ? "Refreshing…" : "Refresh",
    icon: "refresh",
    quiet: true,
    action: "refresh",
    disabled: state.status === ADMIN_DATA_STATES.REFRESHING,
    onClick: onRefresh,
  });
  const route = createElement("div", {
    className: "admin-market-route",
    dataset: { adminV2State: state.status },
    attrs: {
      "aria-busy": [ADMIN_DATA_STATES.INITIAL_LOADING, ADMIN_DATA_STATES.REFRESHING].includes(state.status),
    },
  });

  const denied = state.status === ADMIN_DATA_STATES.FAILED && state.error?.code === "PERMISSION_DENIED";
  if (state.status === ADMIN_DATA_STATES.INITIAL_LOADING) {
    route.append(MarketSkeleton());
  } else if (state.status === ADMIN_DATA_STATES.FAILED) {
    route.append(AdminErrorState({
      title: denied ? "Market access restricted" : "Market Monitor could not be loaded",
      message: denied
        ? "You do not have permission to view Market data for this class."
        : safeText(state.error?.userMessage, "We couldn’t load market data for this class.", 360),
      retryAfterSeconds: Number.isSafeInteger(state.error?.retryAfterSeconds)
        ? state.error.retryAfterSeconds
        : null,
      retry: state.error?.retryable ? { label: "Retry Market", onClick: onRefresh } : null,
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
          "Showing the last loaded market data for this class.",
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
          children: [AdminIcon({ name: "refresh", size: 17 }), "Refreshing market data…"],
        }));
      }
      route.append(directory.element);
    }
  }

  const pageFrame = AdminPageFrame({
    eyebrow: "Game administration",
    title: "Market Monitor",
    description: denied ? "" : "Read-only view of listed instruments, prices, recent trades, and events for this class.",
    actions: refreshButton,
    content: route,
  });

  return {
    ...pageFrame,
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
      return drawer?.isOpen() === true && rowKey === currentRowKey;
    },
    updateHistory(nextDetailState, rowKey) {
      if (destroyed || rowKey !== currentRowKey || !drawer?.isOpen()) return;
      currentDetailState = nextDetailState;
      renderHistoryPanel();
    },
    getOpenDetail() {
      if (!drawer?.isOpen()) return null;
      return { rowKey: currentRowKey, selection: observationSelection, range: historyRange, position: drawerPosition() };
    },
    restoreOpenDetail(snapshot) {
      if (destroyed || drawer?.isOpen() || !snapshot || activeSelectedRowKey !== snapshot.rowKey) return;
      const instrument = state.data?.instruments?.find(({ rowKey }) => rowKey === snapshot.rowKey);
      const opener = route.querySelector(`[data-row-key="${snapshot.rowKey}"] [data-market-action="detail"]`);
      if (!instrument || !opener) return;
      currentInstrument = currentDetailState?.data?.profile?.rowKey === snapshot.rowKey
        ? currentDetailState.data.profile : instrument;
      currentRowKey = snapshot.rowKey;
      observationSelection = snapshot.selection;
      historyRange = snapshot.range ?? "all";
      const activeDrawer = ensureDrawer();
      renderDrawerContent();
      activeDrawer.panel.dataset.open = "true";
      activeDrawer.open(opener);
      queueMicrotask(() => {
        if (!destroyed && activeDrawer.isOpen()) restoreDrawerPosition(snapshot.position);
      });
    },
    updateDetail(nextDetailState, nextSelectedRowKey = "") {
      if (destroyed) return;
      const nextRowKey = safeText(nextSelectedRowKey, "", 24);
      if (drawer?.isOpen() && nextRowKey !== currentRowKey) return;
      currentDetailState = nextDetailState || {};
      if (nextRowKey) activeSelectedRowKey = nextRowKey;
      if (!drawer?.isOpen()) return;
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
