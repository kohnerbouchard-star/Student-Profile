import { reportedMarketStatus } from "../features/market/reported-market-status.js";
import { isResourceReady, isResourceUnavailable } from "../api/resource-status.js";
import { escapeHtml } from "../core/format.js";
import { icon } from "../components/icons.js";
import { renderEmptyState, renderStatusPill } from "../components/ui.js";

function severityTone(item) {
  if (item.severity === "High") return "red";
  if (item.severity === "Medium") return "amber";
  if (item.tone === "good") return "green";
  if (item.tone === "purple") return "purple";
  return "cyan";
}

function renderNewsRow(item, selectedId) {
  return `<button class="player-terminal-news-row${item.id === selectedId ? " is-selected" : ""}" type="button" data-player-news-select="${escapeHtml(item.id)}"${item.id === selectedId ? ' aria-current="true"' : ""}>
    <span class="player-terminal-news-signal is-${escapeHtml(severityTone(item))}">${icon("news")}</span>
    <span><small>${escapeHtml(item.category)} · ${escapeHtml(item.time)}</small><strong>${escapeHtml(item.title)}</strong><span class="player-terminal-news-row-summary">${escapeHtml(item.summary)}</span></span>
    ${item.severity ? renderStatusPill(item.severity, severityTone(item)) : ""}
  </button>`;
}

function referenceKey(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function declaredReferences(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(referenceKey).filter(Boolean))];
}

function canReadContext(data, key) {
  return data.resourceStatus == null || isResourceReady(data, key);
}

function marketStatusView(data, config) {
  if (!canReadContext(data, "market")) return { label: "Unavailable", detail: "Market details unavailable" };
  const reported = reportedMarketStatus(data, config);
  const hasDashboardStatus = isResourceReady(data, "dashboard") && data.dashboard?.reportedMarketStatus === reported;
  if (reported) return { label: reported, detail: hasDashboardStatus ? "From the last Dashboard update" : "From the Market feed" };
  const supplied = data.market?.status;
  if (data.resourceStatus == null && ["OPEN", "CLOSED"].includes(supplied)) {
    return { label: supplied, detail: "From the Market feed" };
  }
  return { label: "Unavailable", detail: "No market status reported" };
}

function renderCountryReferences(data, story) {
  const references = declaredReferences(story.countryIds);
  const ready = canReadContext(data, "countries");
  const countries = ready && Array.isArray(data.countries) ? data.countries : [];
  return references.map((code) => {
    const country = countries.find((entry) => referenceKey(entry?.id) === code);
    if (country) return `<button type="button" data-player-country="${escapeHtml(country.id)}">${icon("globe")}<span>${escapeHtml(country.name)}</span></button>`;
    const label = /^[a-z][a-z0-9_]{2,31}$/.test(code) ? code.toUpperCase() : "Country reference";
    return `<span>${escapeHtml(label)} · Country details unavailable</span>`;
  }).join("") || "<span>None listed</span>";
}

function renderAssetReferences(data, story) {
  const symbols = declaredReferences(story.assetSymbols);
  const bySymbol = symbols.length > 0;
  const references = bySymbol ? symbols : declaredReferences(story.assetIds);
  const ready = canReadContext(data, "market");
  const linkAllowed = data.capabilities?.routes?.market !== false;
  const assets = ready && Array.isArray(data.market?.assets) ? data.market.assets : [];
  return references.map((key) => {
    const asset = assets.find((entry) => referenceKey(entry?.id)
      && referenceKey(bySymbol ? entry.symbol : entry.id) === key);
    if (asset && linkAllowed) {
      const change = Number.isFinite(asset.change)
        ? `<b>${asset.change > 0 ? "+" : ""}${asset.change.toFixed(2)}%</b>`
        : "";
      return `<button type="button" data-player-market-link="${escapeHtml(asset.id)}">${icon("market")}<span>${escapeHtml(asset.symbol)}</span>${change}</button>`;
    }
    const label = bySymbol && /^[a-z0-9][a-z0-9.-]{0,15}$/.test(key) ? key.toUpperCase() : "Asset reference";
    const detail = !ready ? "Market details unavailable" : asset ? "Market link not enabled" : "Asset details unavailable here";
    return `<span>${escapeHtml(label)} · ${detail}</span>`;
  }).join("") || "<span>None listed</span>";
}

export function renderNewsPage(data, ui, config) {
  const unavailable = isResourceUnavailable(data, "news");
  const status = data.resourceStatus?.news;
  const blocked = data.capabilities?.routes?.news === false
    || status?.code === "CAPABILITY_UNAVAILABLE" || [401, 403].includes(status?.status);
  const allItems = blocked || !Array.isArray(data.news?.items) ? [] : data.news.items;
  const heading = `<header class="player-terminal-page-heading">
    <div><h2>News Terminal</h2><p>Read class updates and explore related countries and assets.</p></div>
    ${blocked ? "" : `<div class="player-terminal-heading-actions"><button class="player-terminal-icon-button" type="button" data-player-action="refresh-data" aria-label="Refresh news">${icon("refresh")}</button></div>`}
  </header>`;
  if (!allItems.length) {
    const title = blocked ? "News is unavailable for this class"
      : unavailable ? "Couldn’t load the news" : "No stories yet";
    const detail = blocked ? "" : unavailable ? "Refresh to try again."
      : "Class updates will appear here when they’re published.";
    return `<section class="player-terminal-page player-terminal-news-page" data-page="news">${heading}${renderEmptyState({ title, detail, iconName: "news" })}</section>`;
  }
  const category = ui.newsCategory || "All";
  const filtered = allItems.filter((item) => category === "All" || item.category === category);
  const selectedId = ui.newsId && filtered.some((item) => item.id === ui.newsId) ? ui.newsId : filtered[0]?.id;
  const selected = filtered.find((item) => item.id === selectedId);
  const marketStatus = marketStatusView(data, config);
  const highImpact = allItems.filter((item) => item.severity === "High").length;

  return `<section class="player-terminal-page player-terminal-news-page" data-page="news">
    ${heading}
    ${unavailable ? '<p class="player-terminal-news-feed-status" role="status">Couldn’t refresh. Showing the last loaded stories.</p>' : ""}

    <div class="player-terminal-news-summary">
      <article><small>STORIES LOADED</small><strong>${allItems.length}</strong><span>For this class</span></article>
      <article><small>HIGH IMPACT</small><strong>${highImpact}</strong><span>Stories with a high impact estimate</span></article>
      <article><small>YOUR COUNTRY</small><strong>${escapeHtml(data.session.countryName)}</strong><span>${escapeHtml(allItems.filter((item) => item.countryIds.includes(data.session.countryId)).length)} related stories</span></article>
      <article><small>MARKET STATUS</small><strong>${escapeHtml(marketStatus.label)}</strong><span>${escapeHtml(marketStatus.detail)}</span></article>
    </div>

    <div class="player-terminal-news-filters" role="group" aria-label="News categories">
      ${data.news.categories.map((item) => `<button type="button" class="${item === category ? "active" : ""}" aria-pressed="${item === category}" data-player-news-category="${escapeHtml(item)}">${escapeHtml(item)}<small>${allItems.filter((story) => item === "All" || story.category === item).length}</small></button>`).join("")}
    </div>

    <div class="player-terminal-news-layout">
      <section class="player-terminal-panel player-terminal-news-list">
        <header class="player-terminal-panel-header"><div><span>${escapeHtml(category.toUpperCase())} FEED</span><strong>${escapeHtml(filtered.length)} stories</strong></div></header>
        <div>${filtered.length ? filtered.map((item) => renderNewsRow(item, selectedId)).join("") : renderEmptyState({ title: "No stories in this category", detail: "Choose another category or refresh the terminal.", iconName: "news" })}</div>
      </section>

      <section class="player-terminal-panel player-terminal-news-detail">
        ${selected ? `<header><div><small>${escapeHtml(selected.category)} · ${escapeHtml(selected.time)}</small><h3 id="player-news-story-heading" tabindex="-1" data-player-scroll-focus>${escapeHtml(selected.title)}</h3></div>${selected.severity ? renderStatusPill(selected.severity, severityTone(selected)) : ""}</header>
        <p class="player-terminal-news-lead">${escapeHtml(selected.summary)}</p>
        ${selected.analysis && selected.analysis !== selected.summary ? `<div class="player-terminal-news-analysis"><small>Story context</small><p>${escapeHtml(selected.analysis)}</p></div>` : ""}
        ${selected.effects.length ? `<div class="player-terminal-news-effects"><small>Reported estimates</small><div>${selected.effects.map((effect) => `<span>${icon("pulse")} ${escapeHtml(effect)}</span>`).join("")}</div></div>` : ""}
        <div class="player-terminal-news-links">
          <section><small>RELATED COUNTRIES</small><div>${renderCountryReferences(data, selected)}</div></section>
          <section><small>RELATED ASSETS</small><div>${renderAssetReferences(data, selected)}</div></section>
        </div>
        <button class="player-terminal-news-return" type="button" data-player-news-return>Back to stories</button>` : renderEmptyState({ title: "No story selected", detail: "Choose a category with active stories.", iconName: "news" })}
      </section>
    </div>
  </section>`;
}
