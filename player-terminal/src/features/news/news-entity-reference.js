import { isRouteEnabled } from "../../api/capabilities.js";
import { publicCountryReference } from "../../api/country-news-read-model.js";

const TICKER = /^[A-Za-z0-9][A-Za-z0-9.-]{0,15}$/u;

export function publicRelatedNewsKey(kind, value) {
  const key = typeof value === "string" ? value.trim() : "";
  if (kind === "country") return publicCountryReference(key);
  return kind === "ticker" && TICKER.test(key) ? key.toUpperCase() : "";
}

export function canReadNewsEntity(data, kind) {
  const capabilities = data?.capabilities;
  if (kind === "country") return capabilities?.endpointKeys?.country === true;
  return kind === "ticker" && isRouteEnabled(capabilities, "market") && capabilities?.endpointKeys?.marketAsset === true;
}

export function selectNewsArticle(news, ui, items = news?.items || []) {
  const target = news?.target;
  if (target?.id && target.id === ui.newsId) return target.status === "ready" ? target.item : null;
  const category = ui.newsCategory || "All";
  const visible = items.filter((item) => category === "All" || item.category === category);
  return visible.find((item) => item.id === ui.newsId) ?? visible[0] ?? null;
}

export function hasRelatedNewsKey(story, kind, key) {
  const references = kind === "country" ? story?.countryIds : story?.assetSymbols;
  return Boolean(key && Array.isArray(references) && references.some((ref) => publicRelatedNewsKey(kind, ref) === key));
}
