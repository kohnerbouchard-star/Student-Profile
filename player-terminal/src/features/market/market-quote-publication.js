import { renderMarketPage, renderSelectedMarketHistory } from "../../pages/market-page.js";
import { updateMarketOrderEstimates } from "./market-order-flow.js";
import { prepareMarketHistoryPublication } from "./market-history-view.js";
import { selectedMarketInstrument } from "./selected-market-history.js";

const PUBLISHED_ASSET_FIELDS = new Set([
  "price", "previousClose", "open", "dayHigh", "dayLow", "change", "volume", "marketCap",
  "currentPriceDecimal", "previousCloseDecimal", "dayOpenDecimal", "dayHighDecimal", "dayLowDecimal", "marketCapDecimal",
  "risk", "outlook", "history", "historyStatus",
]);
const SNAPSHOT_KEYS = new Set(["data", "live", "ui"]);
const MARKET_DATA_KEYS = new Set(["market", "marketHistory", "resourceStatus", "banking", "bankingFx"]);
const BANKING_READ_TIMESTAMPS = new Set(["generatedAt", "staleAt"]);
const FX_READ_TIMESTAMPS = new Set(["generatedAt"]);
const MARKET_KEYS = new Set(["assets", "tickIndex"]);
const MARKET_STATUS_KEYS = new Set(["market"]);
const MARKET_UI_KEYS = new Set(["marketChartRange"]);

const QUOTE_REGIONS = [
  ".player-terminal-market-summary",
  ".player-terminal-asset-row .player-terminal-asset-quote",
  "[data-player-market-listing-label]",
  ".player-terminal-selected-price > strong",
  ".player-terminal-selected-price > .player-terminal-market-change",
  ".player-terminal-asset-facts-expanded",
  ".player-terminal-position-strip",
];

function sameFields(before, after, ignored, equal = Object.is) {
  before ??= {};
  after ??= {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].every((key) => ignored.has(key) || (Object.hasOwn(before, key) === Object.hasOwn(after, key)
    && equal(before[key], after[key])));
}

function sameModelValue(before, after) {
  return Object.is(before, after) || (before !== null && after !== null && typeof before === "object"
    && typeof after === "object" && JSON.stringify(before) === JSON.stringify(after));
}

function canPublishMarket(previous, state) {
  if (previous?.status !== "ready" || state.route !== "market" || state.status !== "ready"
    || state.routeLoading?.market || state.routeErrors?.market || !sameFields(previous, state, SNAPSHOT_KEYS)
    || !sameFields(previous.ui, state.ui, MARKET_UI_KEYS)) return false;
  const before = previous.data;
  const after = state.data;
  if (!before?.market?.assets?.length || !after?.market?.assets?.length || before.session !== after.session
    || !sameFields(before, after, MARKET_DATA_KEYS, sameModelValue)
    || !sameFields(before.banking, after.banking, BANKING_READ_TIMESTAMPS, sameModelValue)
    || !sameFields(before.bankingFx, after.bankingFx, FX_READ_TIMESTAMPS, sameModelValue)
    || !sameFields(before.resourceStatus, after.resourceStatus, MARKET_STATUS_KEYS, sameModelValue)) return false;
  return sameFields(before.market, after.market, MARKET_KEYS, sameModelValue)
    && before.market.assets.length === after.market.assets.length
    && before.market.assets.every((asset, index) => sameFields(asset, after.market.assets[index], PUBLISHED_ASSET_FIELDS, sameModelValue));
}

// A published Market read can update its quote and chart regions in place.
export function publishMarketWorkspace(mount, previous, state, config) {
  if (!canPublishMarket(previous, state)) return false;
  const page = mount.querySelector('[data-page="market"]');
  if (!page) return false;

  const chartOnly = previous.data.market === state.data.market
    && sameModelValue(previous.data.resourceStatus?.market, state.data.resourceStatus?.market);
  // Banking refreshes can advance their read timestamps without changing any visible values.
  if (chartOnly && previous.data.marketHistory === state.data.marketHistory
    && sameModelValue(previous.ui.marketChartRange, state.ui.marketChartRange)) return true;

  const template = page.ownerDocument.createElement("template");
  try {
    template.innerHTML = chartOnly
      ? renderSelectedMarketHistory(state.data, selectedMarketInstrument(state.data, state.ui), config, state.ui.marketChartRange)
      : renderMarketPage(state.data, state.ui, config);
  } catch {
    return false;
  }
  const publishHistory = prepareMarketHistoryPublication(page, template.content);
  if (!publishHistory) return false;
  if (chartOnly) {
    publishHistory();
    return true;
  }
  const target = template.content.firstElementChild;
  const warning = page.querySelector("[data-player-market-quote-status]");
  const nextWarning = target?.querySelector("[data-player-market-quote-status]");
  if (!warning || !nextWarning) return false;

  const updates = [];
  for (const selector of QUOTE_REGIONS) {
    const active = page.querySelectorAll(selector);
    const replacement = target.querySelectorAll(selector);
    if (active.length !== replacement.length) return false;
    active.forEach((node, index) => updates.push([node, replacement[index]]));
  }

  warning.hidden = nextWarning.hidden;
  for (const [node, replacement] of updates) {
    if (node.outerHTML === replacement.outerHTML) continue;
    node.className = replacement.className;
    node.replaceChildren(...replacement.childNodes);
  }
  publishHistory();
  updateMarketOrderEstimates(page, state.data, config);
  return true;
}
