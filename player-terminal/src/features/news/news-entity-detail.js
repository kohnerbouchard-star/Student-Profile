import { isRouteEnabled } from "../../api/capabilities.js";
import { normalizeCountriesRead } from "../../api/country-news-read-model.js";
import { isResourceReady } from "../../api/resource-status.js";
import { marketValueLabel, reportedMarketDecimals } from "../market/market-values.js";
import { normalizeMarketObservations } from "../market/price-history.js";

export const NEWS_ASSET_HISTORY_LIMIT = 8;

function percent(value, scale = 100) {
  return Number.isFinite(value) ? value * scale : null;
}

export function readNewsCountryDetail(response, key, data, article) {
  const row = response?.country;
  if (response?.ok !== true || response.availability !== "available" || row?.id !== key
    || row.countryCode !== key || row.availability !== "available"
    || typeof row.countryName !== "string" || !row.countryName.trim()) return null;
  const [profile] = normalizeCountriesRead({ items: [row] }, data);
  const economy = row.economy;
  const country = {
    ...profile,
    index: Number.isFinite(economy?.realGdpIndex) ? economy.realGdpIndex : null,
    growth: percent(economy?.gdpGrowthRate),
    inflation: percent(economy?.inflationRate),
    unemployment: percent(economy?.unemploymentRate),
    baseRate: percent(economy?.interestRate),
    exchangeRateIndex: Number.isFinite(economy?.exchangeRateIndex) ? economy.exchangeRateIndex : null,
    effectiveAt: economy?.effectiveAt,
  };
  return {
    type: "country", country, contextual: true,
    relatedAssets: isResourceReady(data, "market") && isRouteEnabled(data.capabilities, "market")
      ? data.market.assets.filter((asset) => asset.countryId === country.id)
      : [],
    relatedNews: [article],
    relatedContracts: isResourceReady(data, "contracts") && isRouteEnabled(data.capabilities, "contracts")
      ? data.contracts.items.filter((item) => item.location === country.name || item.location === "All Nations").slice(0, 3)
      : [],
  };
}

export function readNewsTickerDetail(response, key) {
  const asset = response?.asset;
  if (response?.ok !== true || response.availability !== "available" || asset?.assetId !== key
    || asset.ticker !== key || typeof asset.companyName !== "string" || !asset.companyName.trim()
    || response.historyLimit !== NEWS_ASSET_HISTORY_LIMIT || !Array.isArray(response.history)
    || response.historyReturned !== response.history.length || response.history.length > NEWS_ASSET_HISTORY_LIMIT) return null;
  const currency = /^[A-Z]{3}$/u.test(asset.listingCurrencyCode || "") ? asset.listingCurrencyCode : "";
  const exact = reportedMarketDecimals(asset, ["currentPriceDecimal"]);
  const price = currency ? marketValueLabel(exact.currentPriceDecimal, asset.currentPrice, currency) : "Unavailable";
  const observations = normalizeMarketObservations(response.history);
  return {
    type: "newsMarketInstrument", name: asset.companyName, ticker: key,
    sector: typeof asset.sector === "string" ? asset.sector : "",
    currency, price, generatedAt: response.generatedAt,
    history: currency ? [...observations].reverse().map((point) => ({
      time: point.createdAt,
      price: marketValueLabel(point.priceDecimal, point.price, currency),
    })) : [],
    historyUnavailable: !currency || Boolean(response.history.length && !observations.length),
  };
}
