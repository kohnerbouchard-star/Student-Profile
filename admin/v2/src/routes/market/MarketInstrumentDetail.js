import {
  AdminEmptyState,
  AdminErrorState,
  AdminSkeleton,
  AdminStaleState,
} from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { ADMIN_DATA_STATES } from "../../core/data-state.js";
import { formatAdminDateTime } from "../../core/date-time.js";
import { MarketChart } from "./MarketChart.js";
import { MarketPreviousListingPeriod } from "./MarketPreviousListingPeriod.js";
import {
  displayMarketAmount, displayNumber, finiteNumber,
  marketAmount, marketMovement,
} from "./MarketViewHelpers.js";

const UUID_IN_TEXT_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const LISTING_STATES = new Set(["active", "inactive", "recent", "unknown"]);

const FUNDAMENTALS = Object.freeze([
  Object.freeze({ key: "revenueGrowth", label: "Revenue growth" }),
  Object.freeze({ key: "profitMargin", label: "Profit margin" }),
  Object.freeze({ key: "debtLevel", label: "Debt level" }),
  Object.freeze({ key: "cashReserves", label: "Cash reserves" }),
  Object.freeze({ key: "innovationScore", label: "Innovation score" }),
  Object.freeze({ key: "supplyChainRisk", label: "Supply-chain risk" }),
  Object.freeze({ key: "politicalExposure", label: "Political exposure" }),
  Object.freeze({ key: "commodityExposure", label: "Commodity exposure" }),
]);

function safeText(value, fallback = "Not available", maximum = 500) {
  const text = String(value ?? "").trim();
  if (!text || UUID_IN_TEXT_PATTERN.test(text)) return fallback;
  return text.slice(0, maximum);
}

function titleCase(value, fallback = "Not available") {
  const text = safeText(value, "", 80);
  return text
    ? text.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
    : fallback;
}

function listingState(value) {
  const state = String(value || "").trim().toLowerCase();
  return LISTING_STATES.has(state) ? state : "unknown";
}

function metric(label, value, detail = "") {
  return createElement("div", {
    className: "admin-market-detail__metric",
    children: [
      createElement("dt", { text: label }),
      createElement("dd", { text: value }),
      detail ? createElement("small", { text: detail }) : null,
    ],
  });
}

function instrumentIdentity(instrument) {
  const symbol = safeText(instrument?.symbol, "Symbol unavailable", 24);
  const name = safeText(instrument?.name, "Instrument name unavailable", 240);
  const status = listingState(instrument?.status);
  return createElement("header", {
    className: "admin-market-detail__identity",
    children: [
      createElement("div", {
        className: "admin-market-detail__identity-copy",
        children: [
          createElement("code", { className: "admin-market-detail__symbol", text: symbol }),
          createElement("h3", { text: name }),
          createElement("p", {
            text: [
              titleCase(instrument?.type, "Type unavailable"),
              safeText(instrument?.sector, "Sector unavailable", 160),
              safeText(instrument?.countryCode, "Country unavailable", 80),
            ].join(" · "),
          }),
        ],
      }),
      createElement("span", {
        className: "admin-market-detail__listing-state",
        dataset: { status },
        text: status === "unknown" ? "Listing status unavailable" : `${titleCase(status)} listing`,
      }),
    ],
  });
}

function priceMetrics(instrument) {
  const movement = marketMovement(instrument);
  const currency = instrument?.listingCurrencyCode || "Currency unavailable";
  const priceMetric = (label, key, decimalKey) =>
    metric(label, displayMarketAmount(marketAmount(instrument, decimalKey, instrument?.[key])), currency);
  return createElement("dl", {
    className: "admin-market-detail__metrics",
    attrs: { "aria-label": "Instrument price and market metrics" },
    children: [
      priceMetric("Current price", "currentPrice", "currentPriceDecimal"),
      metric("Change from reference", movement.label, movement.direction === "unknown" ? "" : currency),
      priceMetric("Reference price", "previousClose", "previousCloseDecimal"),
      priceMetric("Stored opening price", "open", "dayOpenDecimal"),
      priceMetric("Stored high", "high", "dayHighDecimal"),
      priceMetric("Stored low", "low", "dayLowDecimal"),
      priceMetric("Market cap", "marketCap", "marketCapDecimal"),
      metric("Beta", displayNumber(instrument?.beta)),
      metric("Volatility", displayNumber(instrument?.volatility)),
    ],
  });
}

function errorState(error, { title, retryLabel, onRetry }) {
  const retry = error?.retryable && typeof onRetry === "function"
    ? { label: retryLabel, onClick: onRetry }
    : null;
  return AdminErrorState({
    title,
    message: safeText(
      error?.userMessage,
      "We couldn’t load these instrument details.",
      360,
    ),
    retryAfterSeconds: Number.isSafeInteger(error?.retryAfterSeconds)
      ? error.retryAfterSeconds
      : null,
    retry,
    compact: true,
  });
}

function panelFailure(panel, title, onRetry) {
  if (panel?.status !== "failed") return null;
  return errorState(panel.error, {
    title,
    retryLabel: "Retry instrument detail",
    onRetry,
  });
}

function fundamentalsPanel(values = {}, panel, onRetry) {
  const hasValue = FUNDAMENTALS.some(({ key }) => finiteNumber(values?.[key]) !== null);
  const failure = panelFailure(panel, "Financial details could not be loaded", onRetry);
  failure?.querySelector("button")?.setAttribute("data-market-financials-retry", "");
  return createElement("section", {
    className: "admin-market-detail__section",
    attrs: { "aria-labelledby": "admin-market-detail-fundamentals" },
    children: [
      createElement("h3", {
        attrs: { id: "admin-market-detail-fundamentals", tabindex: "-1" },
        text: "Financial details",
      }),
      failure,
      hasValue
        ? createElement("dl", {
          className: "admin-market-detail__fundamentals",
          children: FUNDAMENTALS.map(({ key, label }) => metric(label, displayNumber(values?.[key]))),
        })
        : !failure && AdminEmptyState({
          title: "Financial details unavailable",
          message: "Financial details aren’t available for this asset.",
          compact: true,
        }),
    ],
  });
}

function historyNotice(panel, hasPrices) {
  const stale = panel?.status === "stale";
  if (!stale && !panel?.retryAt) return null;
  return createElement("div", {
    className: "admin-market-detail__contract-note",
    attrs: { role: "status" },
    children: createElement("div", {
      children: [
        stale ? createElement("p", { text: "Couldn’t refresh price history. Showing the last loaded prices." })
          : createElement("p", { children: createElement("strong", { text: "Price history could not be loaded" }) }),
        !stale && hasPrices ? "Showing the last loaded prices." : null,
        panel.retryAt ? createElement("p", {
          text: `Price history can refresh after ${formatAdminDateTime(new Date(panel.retryAt), { seconds: true })}. You can still refresh the other details.`,
        }) : null,
      ],
    }),
  });
}

export function MarketHistoryPanel({ detailState, instrument, onRetry, observation }) {
  const data = detailState.data;
  const history = Array.isArray(data?.chart) ? data.chart : instrument.history;
  const panel = data?.panels?.chart;
  const refreshing = detailState.status === ADMIN_DATA_STATES.REFRESHING;
  const hasPrices = history?.length > 0;
  function historyContent() {
    if (panel?.error?.code === "NOT_FOUND") return AdminErrorState({
      title: "Price history could not be loaded",
      message: "Price history isn’t available for this instrument.",
      compact: true,
    });
    if (panel?.retryAt && !hasPrices) return null;
    if (!panel?.retryAt && panel?.status === "failed") {
      return panelFailure(panel, "Price history could not be loaded", onRetry);
    }
    return MarketChart({ history, instrument, currency: instrument.listingCurrencyCode, ...observation });
  }

  const refresh = typeof onRetry === "function" ? createElement("button", {
    className: "admin-button admin-button--quiet admin-market-detail__history-refresh",
    attrs: { type: "button", "data-market-detail-refresh": "", "aria-disabled": refreshing ? "true" : null },
    text: "Refresh instrument detail",
  }) : null;
  refresh?.addEventListener("click", () => { if (!refreshing) onRetry(); });
  return createElement("section", {
    className: "admin-market-detail__section admin-market-detail__chart-section",
    attrs: { "aria-label": "Instrument price history", "data-market-history-panel": "" },
    children: [
      refresh,
      historyNotice(panel, hasPrices),
      historyContent(),
      MarketPreviousListingPeriod({
        period: data?.previousListingPeriod,
        history: panel?.status === "ready" ? history : [],
        currency: instrument.listingCurrencyCode,
      }),
    ],
  });
}

function resolvedContent(detailState, fallbackInstrument, onRetry, observation) {
  const data = detailState.data;
  const instrument = data?.profile || fallbackInstrument || {};
  const panels = data?.panels || {};
  const description = safeText(instrument.description, "", 2_000);
  return createElement("div", {
    className: "admin-market-detail__resolved",
    children: [
      instrumentIdentity(instrument),
      panelFailure(panels.profile, "Instrument profile is partially unavailable", onRetry),
      createElement("p", {
        className: "admin-market-detail__contract-note",
        text: "The reference, opening price, high, and low are stored listing values.",
      }),
      priceMetrics(instrument),
      description
        ? createElement("section", {
          className: "admin-market-detail__section",
          children: [
            createElement("h3", { text: "Instrument profile" }),
            createElement("p", { className: "admin-market-detail__description", text: description }),
          ],
        })
        : null,
      MarketHistoryPanel({ detailState, instrument, onRetry, observation }),
      fundamentalsPanel(data?.fundamentals || instrument.fundamentals, panels.financials, onRetry),
    ],
  });
}

function loadingContent(instrument) {
  return createElement("div", {
    className: "admin-market-detail__loading",
    attrs: { "aria-label": "Loading instrument detail" },
    children: [
      instrumentIdentity(instrument),
      priceMetrics(instrument),
      createElement("div", {
        className: "admin-market-detail__loading-grid",
        children: AdminSkeleton({ label: "Loading instrument metrics", count: 6 }),
      }),
      createElement("div", {
        className: "admin-market-detail__loading-chart",
        children: AdminSkeleton({ label: "Loading instrument price history", count: 4, shape: "row" }),
      }),
    ],
  });
}

/** Presents one public Market instrument without admitting resource identifiers. */
export function MarketInstrumentDetail({
  instrument = {},
  detailState = {},
  onRetry = null,
  observation,
} = {}) {
  const status = detailState.status || ADMIN_DATA_STATES.INITIAL_LOADING;
  const root = createElement("div", {
    className: "admin-market-detail",
    dataset: { marketDetailState: status },
    attrs: {
      "aria-busy": [ADMIN_DATA_STATES.INITIAL_LOADING, ADMIN_DATA_STATES.REFRESHING].includes(status),
    },
  });

  if (status === ADMIN_DATA_STATES.INITIAL_LOADING) {
    root.append(loadingContent(instrument));
    return root;
  }

  if (status === ADMIN_DATA_STATES.FAILED && !detailState.data) {
    if (detailState.error?.code === "NOT_FOUND") {
      root.append(AdminErrorState({
        title: "Instrument unavailable",
        message: "Close these details and refresh Market Monitor to see the latest listings for this class.",
        compact: true,
      }));
      return root;
    }
    root.append(
      instrumentIdentity(instrument),
      errorState(detailState.error, {
        title: "Instrument detail could not be loaded",
        retryLabel: "Retry instrument detail",
        onRetry,
      }),
    );
    return root;
  }

  const content = resolvedContent(detailState, instrument, onRetry, observation);
  if (status === ADMIN_DATA_STATES.STALE) {
    root.append(AdminStaleState({
      message: safeText(
        detailState.error?.userMessage,
        "Showing the last loaded details for this instrument.",
        360,
      ),
      retry: typeof onRetry === "function" ? { label: "Retry", onClick: onRetry } : null,
      content,
    }));
  } else {
    root.append(content);
  }
  return root;
}
