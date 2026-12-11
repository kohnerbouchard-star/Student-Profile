import { reportedMarketStatus } from "../features/market/reported-market-status.js";
import { isResourceReady } from "../api/resource-status.js";
import { escapeHtml } from "../core/format.js";
import { renderPlayerButton } from "../components/controls.js";
import { icon } from "../components/icons.js";
import { renderEmptyState, renderStatusPill } from "../components/ui.js";
import { canReadNewsEntity, publicRelatedNewsKey, selectNewsArticle } from "../features/news/news-entity-reference.js";

function severityTone(item) {
  if (item.severity === "High") return "red";
  if (item.severity === "Medium") return "amber";
  if (item.tone === "good") return "green";
  if (item.tone === "purple") return "purple";
  return "cyan";
}

function renderNewsRow(item, selectedId) {
  const selected = item.id === selectedId;
  return `<button class="player-terminal-news-row${selected ? " is-selected" : ""}" type="button"
      data-player-news-select="${escapeHtml(item.id)}" aria-controls="news-story"${selected ? ' aria-current="true"' : ""}>
    <span class="player-terminal-news-signal is-${escapeHtml(severityTone(item))}" aria-hidden="true">${icon("news")}</span>
    <span><small>${escapeHtml(item.category)} · ${escapeHtml(item.time)}</small><strong>${escapeHtml(item.title)}</strong><span class="player-terminal-news-row-summary">${escapeHtml(item.summary)}</span></span>
    ${item.severity ? renderStatusPill(`${item.severity} impact`, severityTone(item)) : ""}
  </button>`;
}

function referenceKey(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function declaredReferences(values) {
  const references = new Map();
  for (const value of Array.isArray(values) ? values : []) {
    const key = referenceKey(value);
    if (key && !references.has(key)) references.set(key, { key, source: value.trim() });
  }
  return [...references.values()];
}

function canReadContext(data, key) {
  return data.resourceStatus == null || isResourceReady(data, key);
}

function marketStatusView(data, config) {
  if (!canReadContext(data, "market")) return { label: "Unavailable", detail: "Market details unavailable" };
  const reported = reportedMarketStatus(data, config);
  const hasDashboardStatus = isResourceReady(data, "dashboard") && data.dashboard?.reportedMarketStatus === reported;
  if (reported) return { label: reported, detail: hasDashboardStatus ? "Last reported by Dashboard" : "Last reported market status" };
  const supplied = data.market?.status;
  if (data.resourceStatus == null && ["OPEN", "CLOSED"].includes(supplied)) {
    return { label: supplied, detail: "Last reported market status" };
  }
  return { label: "Unavailable", detail: "No market status reported" };
}

function renderExactEntity(data, story, kind, key) {
  const lookup = data.news?.relatedLookup;
  const status = lookup?.storyId === story.id && lookup.kind === kind && lookup.key === key ? lookup.status : null;
  const country = kind === "country";
  const type = country ? "country" : "market";
  const title = country ? "Country details" : "Market details";
  const message = status === "loading" ? `Loading ${type} details…`
    : status === "error" ? `${title} couldn’t load.`
    : status === "unavailable" ? `${title} aren’t available here.` : "";
  const statusId = `news-related-${kind}-status`;
  const retry = status === "error";
  const disabled = status === "loading" || status === "unavailable";
  return `<div class="player-terminal-news-entity">
    <button type="button" data-player-news-${kind}="${escapeHtml(key)}" aria-haspopup="dialog"
      aria-label="${retry ? "Retry" : "Open"} ${escapeHtml(key)} ${type} details"${disabled ? ' aria-disabled="true"' : ""}${message ? ` aria-describedby="${statusId}"` : ""}>
      ${icon(country ? "globe" : "market")}<span>${retry ? "Retry " : ""}${escapeHtml(key)}</span>
    </button>
    ${message ? `<p id="${statusId}" role="status">${message}</p>` : ""}
  </div>`;
}

function renderCountryReferences(data, story, config) {
  const references = declaredReferences(story.countryIds);
  const ready = canReadContext(data, "countries");
  const countries = ready && Array.isArray(data.countries) ? data.countries : [];
  const exactAllowed = config?.usePreviewData !== true && canReadNewsEntity(data, "country");
  return references.map(({ key, source }) => {
    const country = countries.find((entry) => referenceKey(entry?.id) === key);
    if (country) return `<button type="button" data-player-country="${escapeHtml(country.id)}">${icon("globe")}<span>${escapeHtml(country.name)}</span></button>`;
    const code = publicRelatedNewsKey("country", source);
    if (exactAllowed && code) return renderExactEntity(data, story, "country", code);
    const label = code || "Country reference";
    return `<span>${escapeHtml(label)} · ${ready ? "Country details aren’t available here" : "Country details unavailable"}</span>`;
  }).join("") || "<span>None listed</span>";
}

function renderAssetReferences(data, story, config) {
  const symbols = declaredReferences(story.assetSymbols);
  const bySymbol = symbols.length > 0;
  const references = bySymbol ? symbols : declaredReferences(story.assetIds);
  const ready = canReadContext(data, "market");
  const linkAllowed = data.capabilities?.routes?.market !== false;
  const exactAllowed = config?.usePreviewData !== true && canReadNewsEntity(data, "ticker");
  const assets = ready && Array.isArray(data.market?.assets) ? data.market.assets : [];
  return references.map(({ key, source }) => {
    const asset = assets.find((entry) => referenceKey(entry?.id)
      && referenceKey(bySymbol ? entry.symbol : entry.id) === key);
    if (asset && linkAllowed) {
      const change = Number.isFinite(asset.change)
        ? `<b>${asset.change > 0 ? "+" : ""}${asset.change.toFixed(2)}%</b>`
        : "";
      return `<button type="button" data-player-market-link="${escapeHtml(asset.id)}">${icon("market")}<span>${escapeHtml(asset.symbol)}</span>${change}</button>`;
    }
    const ticker = bySymbol ? publicRelatedNewsKey("ticker", source) : "";
    if (exactAllowed && ticker) return renderExactEntity(data, story, "ticker", ticker);
    const label = ticker || "Asset reference";
    const detail = !ready ? "Market details unavailable" : asset ? "Market link not enabled" : "Not in the loaded Market page";
    return `<span>${escapeHtml(label)} · ${detail}</span>`;
  }).join("") || "<span>None listed</span>";
}

function renderPaging(page, paging, hasStories) {
  if (!page) return "";
  const pending = paging?.status === "loading";
  const failed = paging?.status === "error";
  const canContinue = Boolean(page.nextCursor);
  const exhausted = hasStories && !canContinue && !pending && !failed;
  const status = pending ? "Loading older stories…" : failed ? "Older stories couldn’t load."
    : paging?.notice ?? "";
  if (!status && !canContinue && !exhausted) return "";
  return `<footer class="player-terminal-news-paging">
    <p id="news-paging-status" role="status">${escapeHtml(status)}</p>
    ${exhausted ? "<p>You’ve reached the oldest available stories.</p>" : ""}
    ${canContinue ? renderPlayerButton({
      label: failed ? "Retry loading older stories" : "Load older stories",
      ariaDisabled: pending,
      controls: "news-feed-rows",
      data: { "player-action": "load-older-news" },
    }) : ""}
  </footer>`;
}

function renderFeedUnavailable() {
  return `<div class="player-terminal-news-story-state">
    <p role="status">The news feed couldn’t load.</p>
    ${renderPlayerButton({ label: "Retry news feed", controls: "news-feed-rows", data: { "player-action": "retry-route" } })}
  </div>`;
}

function renderStoryState(title, detail, retry = false) {
  return `<div class="player-terminal-news-story-state">
    <h3 id="news-story-heading" tabindex="-1">${title}</h3>
    <p role="status">${detail}</p>
    ${retry ? renderPlayerButton({ label: "Retry this story", controls: "news-story",
      data: { "player-action": "retry-news-story" } }) : ""}
  </div>`;
}

function renderArticle(data, story, config) {
  const effects = Array.isArray(story.effects) ? story.effects : [];
  return `<header><div><small>${escapeHtml(story.category)} · ${escapeHtml(story.time)}</small><h3 id="news-story-heading" tabindex="-1">${escapeHtml(story.title)}</h3></div>
    ${story.severity ? renderStatusPill(`${story.severity} impact`, severityTone(story)) : ""}</header>
    ${story.summary ? `<p class="player-terminal-news-lead">${escapeHtml(story.summary)}</p>` : ""}
    ${story.analysis && story.analysis !== story.summary ? `<div class="player-terminal-news-analysis"><small>Analysis</small><p>${escapeHtml(story.analysis)}</p></div>` : ""}
    ${effects.length ? `<div class="player-terminal-news-effects"><small>Reported impact estimates</small><div>${effects.map((effect) => `<span>${icon("pulse")} ${escapeHtml(effect)}</span>`).join("")}</div></div>` : ""}
    <div class="player-terminal-news-links">
      <section><small>Related countries</small><div>${renderCountryReferences(data, story, config)}</div></section>
      <section><small>Related assets</small><div>${renderAssetReferences(data, story, config)}</div></section>
    </div>`;
}

export function renderNewsPage(data, ui, config) {
  const news = data.news ?? {};
  const allItems = Array.isArray(news.items) ? news.items : [];
  const categories = Array.isArray(news.categories) && news.categories.length ? news.categories : ["All"];
  const category = ui.newsCategory || "All";
  const filtered = allItems.filter((item) => category === "All" || item.category === category);
  const target = news.target?.id && news.target.id === ui.newsId ? news.target : null;
  const selected = selectNewsArticle(news, ui, allItems);
  const marketStatus = marketStatusView(data, config);
  const story = selected ? renderArticle(data, selected, config)
    : target?.status === "loading" ? renderStoryState("Loading linked story", "Checking whether this story is public in your class.")
    : target?.status === "error" ? renderStoryState("Linked story couldn’t load", "You can retry this story or choose another from the feed.", true)
    : target?.status === "unavailable" ? renderStoryState("Linked story unavailable", "This story is not available in your class. Choose another story from the feed.")
    : '<p id="news-story-heading" tabindex="-1">Choose a story from the feed.</p>';

  return `<section class="player-terminal-page player-terminal-news-page" data-page="news">
    <header class="player-terminal-page-heading">
      <div><h2>News Terminal</h2><p>Read world and market updates published for your class.</p></div>
      <div class="player-terminal-heading-actions">${renderPlayerButton({ label: "Refresh news", variant: "icon", iconName: "refresh", data: { "player-action": "refresh-data" } })}</div>
    </header>

    <div class="player-terminal-news-layout">
      <section class="player-terminal-panel player-terminal-news-list" aria-labelledby="news-feed-heading">
        <header class="player-terminal-panel-header"><div><h3 id="news-feed-heading" tabindex="-1">News feed</h3><p>${filtered.length} loaded ${filtered.length === 1 ? "story" : "stories"}</p></div></header>
        ${allItems.length || news.page?.nextCursor ? `<div class="player-terminal-news-filters" role="group" aria-label="News categories">
          ${categories.map((item) => `<button type="button" class="${item === category ? "active" : ""}" data-player-news-category="${escapeHtml(item)}" aria-pressed="${item === category}">${escapeHtml(item)}</button>`).join("")}
        </div>` : ""}
        ${news.page?.nextCursor ? '<p class="player-terminal-news-feed-help">Categories reflect the stories loaded so far.</p>' : ""}
        <div class="player-terminal-news-rows" id="news-feed-rows" data-player-news-feed-scroll aria-busy="${news.paging?.status === "loading"}">${filtered.length
          ? filtered.map((item) => renderNewsRow(item, selected?.id)).join("")
          : news.feedUnavailable ? "" : renderEmptyState({ title: allItems.length ? "No stories in this category" : "No active intelligence",
            detail: allItems.length ? "Choose another category or check for older stories." : "Public updates will appear here when they are available.", iconName: "news" })}</div>
        ${news.feedUnavailable ? renderFeedUnavailable() : renderPaging(news.page, news.paging, filtered.length > 0)}
      </section>

      <article class="player-terminal-panel player-terminal-news-detail" id="news-story" aria-labelledby="news-story-heading">
        ${story}
        ${selected ? `<footer class="player-terminal-news-market-context"><small>MARKET STATUS</small><strong>${escapeHtml(marketStatus.label)}</strong><span>${escapeHtml(marketStatus.detail)}</span></footer>` : ""}
      </article>
    </div>
  </section>`;
}
