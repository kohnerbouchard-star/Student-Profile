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
  if (entry?.assetId !== asset.id || entry.currency !== asset.listingCurrencyCode) return asset;
  return { ...asset, history: entry.points, historyStatus: entry.historyStatus, historyRequest: entry.request,
    previousListingPeriod: entry.session === data.session ? entry.previousListingPeriod : undefined };
}

export function marketDetailMatchesInstrument(response, asset) {
  const stock = response?.asset;
  return stock?.assetId === asset.id && stock?.ticker === asset.symbol
    && stock?.listingCurrencyCode === asset.listingCurrencyCode;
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
