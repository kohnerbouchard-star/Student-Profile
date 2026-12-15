import { bankingBalanceUnits } from "../../api/banking-balance-values.js";
import { reportedMarketDecimals } from "./market-values.js";
import { isRouteEnabled } from "../../api/capabilities.js";
import { normalizeMarketObservations } from "./price-history.js";

const MARKET_HISTORY_LIMIT = 200;

export function selectedMarketInstrument(data, ui) {
  const assets = data?.market?.assets;
  const id = ui.marketAssetId || data?.market?.selectedAssetId;
  return assets?.find((asset) => asset.id === id) || assets?.[0];
}

export function marketHistoryEnabled(data, config) {
  return config?.usePreviewData !== true && isRouteEnabled(data?.capabilities, "market")
    && data?.capabilities?.endpointKeys?.marketAsset === true;
}

export function marketHistoryForInstrument(data, asset) {
  const entry = data.marketHistory;
  if (entry?.assetId !== asset.id || entry.currency !== asset.listingCurrencyCode || entry.session !== data.session) return asset;
  return { ...asset, history: entry.points, historyStatus: entry.historyStatus, historyRequest: entry.request,
    historyWait: entry.wait, previousListingPeriod: entry.previousListingPeriod };
}

export function marketDetailMatchesInstrument(response, asset) {
  const stock = response?.asset;
  return stock?.assetId === asset.id && stock?.ticker === asset.symbol
    && stock?.listingCurrencyCode === asset.listingCurrencyCode;
}

// The listing and history are read separately. Only publish a newer display price
// when the exact listing and its latest individual observation agree.
export function readSelectedListing(response, asset, latest) {
  if (!marketDetailMatchesInstrument(response, asset) || !latest || latest.resolution === "5m"
    || !Number.isSafeInteger(response.tickIndex) || response.tickIndex !== latest.tickIndex
    || !Number.isFinite(response.asset.changePct) || !Number.isFinite(response.asset.currentPrice)
    || response.asset.currentPrice !== latest.price || typeof latest.priceDecimal !== "string") return null;
  const { currentPriceDecimal } = reportedMarketDecimals(response.asset, ["currentPriceDecimal"]);
  if (!currentPriceDecimal || Number(currentPriceDecimal) !== latest.price
    || bankingBalanceUnits(currentPriceDecimal) !== bankingBalanceUnits(latest.priceDecimal)) return null;
  return { tickIndex: latest.tickIndex, price: latest.price, currentPriceDecimal, change: response.asset.changePct };
}

export function selectedMarketListing(data, asset) {
  const entry = data.marketHistory;
  const directoryTick = data.market?.tickIndex;
  if (!entry?.listing || !asset || entry.assetId !== asset.id || entry.currency !== asset.listingCurrencyCode
    || !data.session || entry.session !== data.session || !Number.isSafeInteger(directoryTick) || directoryTick < 0
    || entry.listing.tickIndex <= directoryTick) return null;
  return entry.listing;
}

export function mergeSelectedMarketHistory(response, asset, previous) {
  if (!marketDetailMatchesInstrument(response, asset) || !Array.isArray(response.history)) return null;
  if (!response.history.length) return [];
  const incoming = normalizeMarketObservations(response.history);
  const latest = previous.at(-1);
  const newest = incoming.at(-1);
  if (!newest || (latest && (newest.tickIndex < latest.tickIndex || newest.createdAt < latest.createdAt))) return null;

  const first = incoming[0];
  // The scoped endpoint owns the overlapping window, including its archive cadence.
  const older = previous.filter((point) => point.tickIndex < first.tickIndex && point.createdAt < first.createdAt);
  return [...older, ...incoming].slice(-MARKET_HISTORY_LIMIT);
}
