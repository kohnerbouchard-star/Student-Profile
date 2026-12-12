import { list, object, text, number, optionalNumber, shortDate } from "./read-model-values.js";
import { parsePlayerInstant } from "../core/date-time.js";
import { readPublicNewsPage } from "./public-news-contract.js";

export function normalizeMarketNews(news, stocks = []) {
  const assetIdByTicker = new Map(list(stocks).map((stock) => [
    text(stock.ticker).toLowerCase(),
    text(stock.assetId)
  ]));
  return list(news).map((item) => ({
    id: text(item.id),
    category: text(item.category, "Market"),
    time: shortDate(item.createdAt, "Current"),
    title: text(item.headline, "Market update"),
    summary: text(item.explanation),
    analysis: text(item.explanation),
    severity: item.sentiment === "negative" ? "High" : item.sentiment === "mixed" ? "Medium" : "Low",
    tone: item.sentiment === "positive" ? "good" : item.sentiment === "negative" ? "warn" : item.sentiment === "mixed" ? "purple" : "cyan",
    effects: text(item.explanation) ? [text(item.explanation)] : [],
    countryIds: item.scope === "country" && item.targetKey ? [String(item.targetKey).toLowerCase()] : [],
    assetIds: item.scope === "ticker" && item.targetKey
      ? [assetIdByTicker.get(String(item.targetKey).toLowerCase())].filter(Boolean)
      : []
  }));
}

function titleCase(value, defaultValue = "") {
  return text(value, defaultValue)
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function newsTone(sentiment) {
  const value = text(sentiment).toLowerCase();
  if (value === "positive") return "good";
  if (value === "negative") return "warn";
  if (value === "mixed") return "purple";
  return "cyan";
}

function worldNewsSeverity(magnitude) {
  const value = Math.abs(number(magnitude));
  if (value >= 0.75) return "High";
  if (value >= 0.25) return "Medium";
  return "Low";
}

function normalizeWorldNewsItems(items, marketAssets, hasPublicPage) {
  const assetIdByTicker = new Map(list(marketAssets).map((asset) => [
    text(asset.symbol).toLowerCase(),
    text(asset.id)
  ]));
  return list(items).map((item) => {
    const impact = object(item.impact);
    const scope = text(item.scope).toLowerCase();
    const targetKey = text(item.targetKey);
    const publishedAt = Number.isFinite(parsePlayerInstant(item.publishedAt)) ? item.publishedAt : item.createdAt;
    const effects = [
      `Magnitude ${number(impact.magnitude).toFixed(2)}`,
      `Confidence ${Math.round(number(impact.confidence) * 100)}%`
    ];
    if (impact.volatility !== null && impact.volatility !== undefined) {
      effects.push(`Volatility ${number(impact.volatility).toFixed(2)}`);
    }
    if (impact.volume !== null && impact.volume !== undefined) {
      effects.push(`Volume ${number(impact.volume).toFixed(2)}`);
    }
    return {
      id: text(item.id),
      category: titleCase(item.category, "World"),
      ...(hasPublicPage ? { categoryKey: text(item.category) } : {}),
      time: shortDate(publishedAt, "Publication time unavailable"),
      title: text(item.headline, "World update"),
      summary: text(item.explanation),
      analysis: text(item.explanation),
      severity: worldNewsSeverity(impact.magnitude),
      tone: newsTone(item.sentiment),
      effects,
      countryIds: scope === "country" && targetKey
        ? [targetKey.toLowerCase()]
        : [],
      assetIds: scope === "ticker" && targetKey
        ? [assetIdByTicker.get(targetKey.toLowerCase())].filter(Boolean)
        : [],
      // Retain the public ticker so later Market reads can resolve cold-entry links.
      ...(scope === "ticker" && targetKey ? { assetSymbols: [targetKey] } : {}),
      tick: object(item.tick),
      source: text(item.source)
    };
  });
}

function countryTone(color) {
  const value = text(color).toLowerCase();
  if (["red"].includes(value)) return "red";
  if (["orange", "gold", "yellow", "amber"].includes(value)) return "amber";
  if (["purple", "violet"].includes(value)) return "purple";
  if (["green"].includes(value)) return "green";
  return "cyan";
}

function countryRisk(marketRiskIndex) {
  const value = optionalNumber(marketRiskIndex);
  if (value === null) return "Unavailable";
  if (value >= 1.4) return "High";
  if (value >= 0.9) return "Moderate";
  return "Low";
}

function countryPolicy(economy) {
  const rates = [["Tax", economy?.taxRate], ["Subsidy", economy?.subsidyRate], ["Base rate", economy?.interestRate]];
  const reported = rates.flatMap(([label, raw]) => {
    const value = ratePercent(raw);
    return value === null ? [] : [`${label} ${value.toFixed(2)}%`];
  });
  return reported.length ? `${reported.join(" · ")}.` : "No economic policy rates available.";
}

function ratePercent(raw) {
  const value = optionalNumber(raw);
  return value === null ? null : value * 100;
}

const COUNTRY_REFERENCE = /^[A-Za-z][A-Za-z0-9_]{2,31}$/u;

export function publicCountryReference(raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  return COUNTRY_REFERENCE.test(value) ? value.toUpperCase() : "";
}

export function readScopedCountryDetail(response, key, data) {
  const row = response?.country;
  if (!key || response?.ok !== true || response.availability !== "available" || row?.id !== key
    || row.countryCode !== key || row.availability !== "available"
    || typeof row.countryName !== "string" || !row.countryName.trim()) return null;
  return normalizeCountriesRead({ items: [row] }, data)[0] ?? null;
}

export function linkCountryRelations(countries, marketAssets, newsItems) {
  return list(countries).map((country) => ({
    ...country,
    relatedAssetIds: list(marketAssets)
      .filter((asset) => asset.countryId === country.id)
      .map((asset) => asset.id),
    eventIds: list(newsItems)
      .filter((item) => list(item.countryIds).includes(country.id))
      .map((item) => item.id)
  }));
}

export function normalizeCountriesRead(response, data) {
  const countries = list(object(response).items).map((item) => {
    const economy = item.economy && typeof item.economy === "object" && !Array.isArray(item.economy)
      ? item.economy
      : null;
    const id = text(item.countryCode).toLowerCase();
    const stabilityIndex = optionalNumber(economy?.politicalStabilityIndex);
    const exchangeRateIndex = optionalNumber(economy?.exchangeRateIndex);
    return {
      id,
      profileId: text(item.id),
      name: text(item.countryName, text(item.countryCode, "Unknown country")),
      capital: text(item.capitalName, "Not available"),
      currencyCode: text(item.currencyCode),
      mapRegion: text(object(item.map).region),
      mapColor: text(object(item.map).color),
      tone: countryTone(object(item.map).color),
      market: economy ? titleCase(economy.difficultyPreset, "Current") : "Unavailable",
      condition: economy ? text(economy.label, "Current snapshot") : "No live snapshot",
      index: optionalNumber(economy?.realGdpIndex),
      growth: ratePercent(economy?.gdpGrowthRate),
      inflation: ratePercent(economy?.inflationRate),
      unemployment: ratePercent(economy?.unemploymentRate),
      baseRate: ratePercent(economy?.interestRate),
      exchangeRateIndex,
      politicalStabilityIndex: stabilityIndex,
      marketRiskIndex: optionalNumber(economy?.marketRiskIndex),
      effectiveAt: Number.isFinite(parsePlayerInstant(economy?.effectiveAt)) ? economy.effectiveAt : null,
      snapshotSequence: Number.isSafeInteger(economy?.sequence) && economy.sequence >= 0 ? economy.sequence : null,
      currencyTrend: exchangeRateIndex === null ? null : (exchangeRateIndex - 1) * 100,
      stability: stabilityIndex === null ? null : Math.round(Math.max(0, Math.min(100, stabilityIndex * 50))),
      risk: economy ? countryRisk(economy.marketRiskIndex) : "Unavailable",
      resources: [],
      exports: [],
      tradePartners: [],
      policy: countryPolicy(economy),
      isPlayerCountry: item.isPlayerCountry === true,
      economy
    };
  });
  return linkCountryRelations(countries, data.market.assets, data.news.items);
}

export function normalizeWorldNewsRead(response, data) {
  const page = readPublicNewsPage(response);
  const items = normalizeWorldNewsItems(object(response).items, data.market.assets, Boolean(page));
  return {
    ...(page ? { page } : {}),
    categories: ["All", ...new Set(items.map((item) => item.category).filter(Boolean))],
    selectedId: items[0]?.id || "",
    items
  };
}
