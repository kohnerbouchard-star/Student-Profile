import { formatBankingCurrency, formatFxCurrency } from "../features/banking/fx-decimal-display.js";
import { exactBuyTerms } from "../features/market/market-buy-review.js";
import { exactSellTerms, numericSellGross } from "../features/market/market-sell-review.js";
import { reportedMarketStatus } from "../features/market/reported-market-status.js";
import { marketHistoryChart, normalizeMarketObservations, RECENT_MARKET_OBSERVATIONS } from "../features/market/price-history.js";
import { marketInstrumentCountLabel, marketShareQuantityLabel, marketValueLabel } from "../features/market/market-values.js";
import { marketHistoryEnabled, marketHistoryForInstrument, selectedMarketInstrument, selectedMarketListing } from "../features/market/selected-market-history.js";
import { renderMarketObservationView } from "../features/market/market-observation-view.js";
import { renderMarketChartGuide, renderMarketChartInspection } from "../features/market/market-chart-inspection.js";
import { renderPreviousListingPeriod } from "../features/market/market-previous-listing-period.js";
import { renderMarketChartScale, renderMarketRangeComparison } from "../features/market/market-range-comparison.js";
import { nextMarketPage } from "../features/market/market-directory-model.js";
import { renderBusinessShareFacts } from "../features/market/business-share-view.js";
import { renderBusinessIpoPanel } from "../features/business-ipo/business-ipo-panel.js";
import { escapeHtml, formatCompact, formatCurrency, formatNumber, formatPercent, toneFromChange } from "../core/format.js";
import { renderPlayerButton } from "../components/controls.js";
import { icon } from "../components/icons.js";
import { renderChange, renderEmptyState, renderStatusPill } from "../components/ui.js";
import { isResourceUnavailable } from "../api/resource-status.js";
import { marketPositionForAsset } from "../api/portfolio-market-holdings.js";

function historyWaitMessage({ until, busy }) {
  const reason = busy ? "Price history is temporarily busy." : "Price history is temporarily unavailable.";
  const retry = new Date(Math.ceil(until / 1000) * 1000);
  if (!Number.isFinite(retry.getTime())) return reason;
  const time = retry.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" });
  const day = retry.toDateString() === new Date(Date.now()).toDateString() ? ""
    : ` on ${retry.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
  return `${reason} You can refresh${day} at ${time} (local time).`;
}

const rangeLabels = {
  all: "All observations", recent: `Last ${RECENT_MARKET_OBSERVATIONS} observations`, "after-gap": "Since last gap",
};

function renderMarketHistory(asset, canRefresh, selection, usesDetailPrice) {
  const observations = normalizeMarketObservations(asset.history);
  const sameListing = selection?.assetId === asset.id && selection?.currency === asset.listingCurrencyCode;
  const chart = marketHistoryChart(observations, sameListing ? selection?.range : "all");
  const listingCurrency = asset.listingCurrencyCode || "";
  const lastLoaded = asset.historyStatus === "last-loaded";
  const loading = asset.historyRequest === "loading";
  const confirmedEmpty = asset.historyRequest === "empty";
  const accessMessage = asset.historyRequest === "denied" ? "You don’t have permission to view this asset’s price history."
    : asset.historyRequest === "missing" ? "Price history is no longer available for this asset." : "";
  const directoryPrice = !usesDetailPrice && asset.historyRequest && asset.historyStatus === "unavailable"
    && marketValueLabel(asset.currentPriceDecimal, asset.price, listingCurrency) !== "Unavailable";
  const priceSource = directoryPrice ? "Showing the last price from the asset directory."
    : lastLoaded && usesDetailPrice ? "The last loaded price may have changed." : "";
  const feedback = asset.historyRequest === "failed" ? "We couldn’t load price history. Try again."
    : asset.historyWait ? historyWaitMessage(asset.historyWait)
      : asset.historyRequest === "retry-ready" ? "You can refresh price history now."
        : loading ? "Loading price history…"
          : confirmedEmpty && lastLoaded ? "No prices came back in the latest check. Showing the last loaded history." : "";
  const empty = confirmedEmpty
    ? { title: "No prices recorded", detail: "No price observations were returned for this asset." }
    : { title: "History unavailable", detail: accessMessage || "No recorded price history is loaded for this asset.", unavailable: true };
  return `<p data-player-market-price-source role="status"${priceSource ? "" : " hidden"}>${escapeHtml(priceSource)}</p>
    <div class="player-terminal-chart-toolbar">
      <span>Price history</span>
      ${chart?.ranges.length > 1 ? `<div class="player-terminal-control-group" data-player-market-chart-ranges role="group" aria-label="Price history range">
        ${chart.ranges.map((range) => renderPlayerButton({ label: rangeLabels[range], variant: "choice",
          pressed: chart.range === range, data: { "player-local-action": "chart-range", range } })).join("")}
      </div>` : ""}
    </div>
    <div class="player-terminal-chart-frame" data-player-market-chart-history="${escapeHtml(JSON.stringify(observations))}" data-player-market-chart-currency="${escapeHtml(listingCurrency)}" data-player-market-chart-range="${chart?.range || "all"}">
      ${chart ? `<div class="player-terminal-chart-plot-area"><svg data-player-market-chart-plot viewBox="0 0 720 260" preserveAspectRatio="none" role="img" aria-label="Recorded price observations for ${escapeHtml(asset.name)}">
        <defs><linearGradient id="marketArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".28"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
        <g class="player-terminal-chart-grid"><path d="M18 52H702M18 104H702M18 156H702M18 208H702"/><path d="M155 18V242M292 18V242M429 18V242M566 18V242"/></g>
        <path class="player-terminal-chart-area" d="${chart.area}"/>
        <path class="player-terminal-chart-line" d="${chart.line}"/>
        <path data-player-market-chart-isolated-dots d="${chart.isolatedDots}" fill="currentColor"/>
        <circle data-player-market-chart-dot cx="${chart.dot?.x ?? 0}" cy="${chart.dot?.y ?? 0}" r="${chart.dot ? 4 : 0}" fill="currentColor"/>
        ${renderMarketChartGuide()}
      </svg>
        <div data-player-market-chart-scale>${renderMarketChartScale(chart, listingCurrency)}</div>
      </div>` : renderEmptyState({ ...empty, iconName: "chart" })}
      ${renderMarketChartInspection(Boolean(chart))}
    </div>
    <p id="playerMarketObservationCoverage" data-player-market-chart-context${chart ? "" : " hidden"}><span data-player-market-chart-coverage role="status">${escapeHtml(chart?.coverage || "")}</span> · <span data-player-market-history-status>${lastLoaded ? "Last loaded history" : "Loaded history only"}</span> · ${listingCurrency ? escapeHtml(listingCurrency) : "Listing currency not reported"}</p>
    ${renderMarketRangeComparison(chart?.records || [], listingCurrency)}
    ${renderPreviousListingPeriod(asset.previousListingPeriod, canRefresh && !accessMessage, loading)}
    ${canRefresh ? `<div>${renderPlayerButton({ label: "Refresh price history", iconName: "refresh", data: { "player-market-history-refresh": "" }, ariaDisabled: loading || Boolean(asset.historyWait) })}</div>` : ""}
    <p data-player-market-chart-feedback role="status"${feedback ? "" : " hidden"}>${escapeHtml(feedback)}</p>
    ${renderMarketObservationView(asset.id, listingCurrency, chart?.records || [])}`;
}

export function renderSelectedMarketHistory(data, selected, config, selection) {
  return renderMarketHistory(marketHistoryForInstrument(data, selected),
    marketHistoryEnabled(data, config) && Boolean(selected.listingCurrencyCode), selection, Boolean(selectedMarketListing(data, selected)));
}

function listingCurrencyForAsset(asset, countries, defaultCurrency) {
  const country = countries.find((entry) => entry.id === asset.countryId);
  return String(asset.listingCurrencyCode || country?.currencyCode || defaultCurrency || "ECO").toUpperCase();
}

function renderAssetRow(asset, selectedId, countries, defaultCurrency) {
  const listingCurrency = listingCurrencyForAsset(asset, countries, defaultCurrency);
  const selected = asset.id === selectedId;
  return `<button class="player-terminal-asset-row${selected ? " is-selected" : ""}" type="button" aria-pressed="${selected}" data-player-market-select="${escapeHtml(asset.id)}">
    <span class="player-terminal-asset-symbol" aria-hidden="true">${escapeHtml(asset.symbol.slice(0, 2))}</span>
    <span class="player-terminal-asset-identity">
      <strong class="player-terminal-asset-name">${escapeHtml(asset.name)}</strong>
      <small>${escapeHtml(asset.symbol)} · ${escapeHtml(asset.type)} · ${escapeHtml(asset.sector)}</small>
    </span>
    <span class="player-terminal-asset-quote">
      <strong>${escapeHtml(marketValueLabel(asset.currentPriceDecimal, asset.price, listingCurrency, asset.listingCurrencyCode || ""))}</strong>
      ${renderChange(asset.change)}
      ${selected ? '<small class="player-terminal-asset-selection">Selected</small>' : ""}
    </span>
  </button>`;
}

function checkingAccountOptions(accounts, selectedKey = "") {
  return accounts.map((account) => `<option value="${escapeHtml(account.accountKey)}"${account.accountKey === selectedKey ? " selected" : ""}>${escapeHtml(formatBankingCurrency(account.availableAmount, account.currencyCode))}</option>`).join("");
}

export function renderMarketPage(data, ui, config) {
  const market = data.market;
  const sessionStatus = reportedMarketStatus(data, config);
  const pill = renderStatusPill(sessionStatus || "Market status unavailable", sessionStatus === "OPEN" ? "green" : "amber");
  const statusPill = `<span data-player-market-session-status="${sessionStatus || "unavailable"}">${pill}</span>`;
  if (!Array.isArray(market?.assets) || !market.assets.length) {
    const unavailable = isResourceUnavailable(data, "market");
    const directoryStatus = unavailable
      ? { title: "Asset directory unavailable", detail: "Refresh market data to try loading the directory again." }
      : { title: "No assets are listed", detail: "The exchange directory will populate when tradable instruments become available." };
    const retry = unavailable ? renderPlayerButton({ label: "Refresh market data", variant: "icon", iconName: "refresh", data: { "player-action": "refresh-data" } }) : "";
    return `<section class="player-terminal-page player-terminal-market-page" data-page="market"><header class="player-terminal-page-heading"><div><small>CELESTIAL EXCHANGE</small><h2>Market Terminal</h2><p>Research assets and prepare market orders.</p></div><div class="player-terminal-heading-actions">${statusPill}${retry}</div></header>${renderEmptyState({ ...directoryStatus, iconName: "market", unavailable })}${renderBusinessIpoPanel(data)}</section>`;
  }
  const selected = selectedMarketInstrument(data, ui);
  const sector = ui.marketSector || "All";
  const assets = market.assets.filter((asset) => sector === "All" || asset.sector === sector);
  const sessionCurrencyCode = data.session.currencyCode;
  const selectedCountry = data.countries.find((country) => country.id === selected.countryId);
  const listingCurrencyCode = listingCurrencyForAsset(selected, data.countries, sessionCurrencyCode);
  const listingCaption = selected.currentPriceDecimal !== undefined && !/^[A-Z]{3}$/u.test(selected.listingCurrencyCode)
    ? "LISTING CURRENCY UNAVAILABLE" : `LISTED IN ${listingCurrencyCode}`;
  const selectedValue = (exact, numeric) => marketValueLabel(selected[exact], selected[numeric], listingCurrencyCode, selected.listingCurrencyCode || "");
  const referencePrice = typeof selected.previousCloseDecimal === "string"
    ? formatBankingCurrency(selected.previousCloseDecimal, selected.listingCurrencyCode) : "Unavailable";
  const position = marketPositionForAsset(data.portfolio, selected);
  const portfolioUnavailable = isResourceUnavailable(data, "portfolio");
  const unsupported = data.resourceStatus?.portfolio?.code === "CAPABILITY_UNAVAILABLE";
  const holdings = data.portfolio?.holdings;
  const positionCount = Array.isArray(holdings) ? holdings.filter((row) => row.quantity > 0).length
    : market.assets.filter((row) => row.owned > 0).length;
  const lastLoaded = portfolioUnavailable && !unsupported && Array.isArray(holdings) && positionCount > 0;
  const lastPosition = lastLoaded && position.owned > 0;
  const shares = portfolioUnavailable && !lastPosition ? "Unavailable" : marketShareQuantityLabel(position.owned);
  const portfolioIssue = unsupported ? "Holdings aren’t available for this class. Selling is unavailable."
    : data.resourceStatus?.portfolio?.code === "TRADE_REFRESH_PENDING" ? "Updating your holdings after this trade."
    : portfolioUnavailable ? "We couldn’t load your current holdings. Refresh Market data before selling." : "";
  const listing = selectedMarketListing(data, selected);
  const displayed = listing ? { ...selected, ...listing } : selected;
  const displayedPrice = marketValueLabel(displayed.currentPriceDecimal, displayed.price, listingCurrencyCode, displayed.listingCurrencyCode || "");
  const estimatePrice = selectedValue("currentPriceDecimal", "price");
  const separateEstimate = listing && displayedPrice !== estimatePrice;
  const positionValue = position.owned * displayed.price;
  const gain = position.owned ? positionValue - position.owned * position.averageCost : 0;
  const bankingFxUnavailable = isResourceUnavailable(data, "bankingFx");
  const newsUnavailable = isResourceUnavailable(data, "news");
  const relatedNews = newsUnavailable ? [] : data.news.items.filter((item) => selected.newsIds?.includes(item.id)).slice(0, 3);
  const marketVolume = market.assets.reduce((sum, asset) => sum + asset.volume, 0);
  const composite = market.assets.find((asset) => asset.id === "cel-index");
  const compositePrice = composite?.currentPriceDecimal !== undefined
    ? marketValueLabel(composite.currentPriceDecimal, composite.price)
    : Number.isFinite(composite?.price) ? formatNumber(composite.price, 2) : "Unavailable";
  const compositeChange = Number.isFinite(composite?.change) ? composite.change : null;
  const checkingAccounts = bankingFxUnavailable
    ? []
    : (Array.isArray(data.bankingFx?.balances) ? data.bankingFx.balances : [])
      .filter((account) => account.accountKind === "checking" && account.accountKey);
  const checkingStatus = data.resourceStatus?.bankingFx?.code === "CAPABILITY_UNAVAILABLE"
    ? "Trading accounts aren’t available for this class."
    : bankingFxUnavailable ? "We couldn’t load your checking accounts. Refresh Market data before trading."
      : checkingAccounts.length ? "" : "You need an eligible checking account to trade.";
  const listingCurrencyCheckingAccounts = checkingAccounts
    .filter((account) => String(account.currencyCode || "").toUpperCase() === listingCurrencyCode);
  const primaryFundingKey = listingCurrencyCheckingAccounts[0]?.accountKey || checkingAccounts[0]?.accountKey || "";
  const buyAccountOptions = checkingAccountOptions(checkingAccounts, primaryFundingKey);
  const sellDestinationKey = listingCurrencyCheckingAccounts[0]?.accountKey || "";
  const sellAccountOptions = checkingAccountOptions(listingCurrencyCheckingAccounts, sellDestinationKey);
  const defaultTargetAmount = Math.round(Number(selected.price || 0) * 10_000) / 10_000;
  const exactBuy = exactBuyTerms(data, selected);
  const buyAmount = exactBuy ? exactBuy.grossDecimal || "" : defaultTargetAmount;
  const buyAmountLabel = (exact, numeric) => exactBuy
    ? formatFxCurrency(exact, exactBuy.currencyCode, exactBuy.minorUnit)
    : formatBankingCurrency(numeric, listingCurrencyCode);
  const buyAmountStep = exactBuy ? "any" : "0.0001";
  const accountSummary = checkingAccounts.length
    ? checkingAccounts.map((account) => formatBankingCurrency(account.availableAmount, account.currencyCode)).join(" · ")
    : "Unavailable";
  const buyDisabled = !checkingAccounts.length || sessionStatus !== "OPEN" || Boolean(exactBuy?.issue);
  const sellQuantity = selected.commonEquity && position.owned > 0 ? 1 : Math.min(position.owned, 1);
  const exactSell = exactSellTerms(data, selected, sellQuantity);
  const sellAmountLabel = exactSell
    ? formatFxCurrency(exactSell.grossDecimal, exactSell.currencyCode, exactSell.minorUnit)
    : formatBankingCurrency(numericSellGross(data, listingCurrencyCode, sellQuantity, Number(selected.price || 0)), listingCurrencyCode);
  const sellIssue = portfolioIssue || (position.owned > 0 ? exactSell?.issue : "");
  const sellDisabled = portfolioUnavailable || !listingCurrencyCheckingAccounts.length || sessionStatus !== "OPEN" || position.owned <= 0 || Boolean(sellIssue);

  return `<section class="player-terminal-page player-terminal-market-page" data-page="market">
    <header class="player-terminal-page-heading">
      <div><small>CELESTIAL EXCHANGE</small><h2>Market Terminal</h2><p>Research assets and review a purchase or sale before you trade.</p></div>
      <div class="player-terminal-heading-actions">
        ${renderPlayerButton({ label: "Find asset", iconName: "search", controls: "playerMarketSearchPanel", data: { "player-local-action": "market-find-asset" } })}
        ${renderPlayerButton({ label: "Portfolio", iconName: "portfolio", data: { route: "portfolio" } })}${statusPill}${renderPlayerButton({ label: "Refresh market data", variant: "icon", iconName: "refresh", data: { "player-action": "refresh-data" } })}
      </div>
    </header>

    <p class="player-terminal-inline-empty" data-player-market-quote-status role="status"${isResourceUnavailable(data, "market") ? "" : " hidden"}>Showing the last loaded quotes. Refresh market data to try again.</p>

    <div class="player-terminal-market-summary">
      <article><small>COMPOSITE INDEX</small><strong>${escapeHtml(compositePrice)}</strong><span class="${compositeChange === null ? "" : toneFromChange(compositeChange)}">${escapeHtml(compositeChange === null ? "Change unavailable" : formatPercent(compositeChange))}</span></article>
      <article><small>${lastLoaded ? "LAST LOADED POSITIONS" : "YOUR POSITIONS"}</small><strong>${portfolioUnavailable && !lastLoaded ? "Unavailable" : positionCount}</strong><span>${portfolioUnavailable ? "Current holdings unavailable" : "Values by currency in Portfolio"}</span></article>
      <article><small>CHECKING FUNDING</small><strong>${escapeHtml(checkingAccounts.length ? `${checkingAccounts.length} account${checkingAccounts.length === 1 ? "" : "s"}` : "Unavailable")}</strong><span>${escapeHtml(accountSummary)}</span></article>
      <article><small>LOADED VOLUME</small><strong>${escapeHtml(formatCompact(marketVolume))}</strong><span>Across loaded instruments</span></article>
    </div>

    <div class="player-terminal-market-layout">
      <section class="player-terminal-panel player-terminal-asset-browser" aria-label="Asset directory">
        <header class="player-terminal-panel-header"><div><span>ASSET DIRECTORY</span><strong>${escapeHtml(marketInstrumentCountLabel(assets.length))}</strong></div>${renderPlayerButton({ label: "Search assets", variant: "icon", iconName: "search", expanded: false, controls: "playerMarketSearchPanel", data: { "player-local-action": "market-search" } })}</header>
        <p class="player-terminal-market-change-meaning">Percentage moves use each listing’s reference price.</p>
        <div id="playerMarketSearchPanel" class="player-terminal-filter-row" data-player-market-search-panel hidden>
          <label class="player-terminal-search-field"><span>Search by company or ticker</span><input class="player-terminal-control-field" type="search" data-player-market-search autocomplete="off" placeholder="Search loaded instruments"></label>
          <small data-player-market-search-status role="status">${escapeHtml(marketInstrumentCountLabel(assets.length, "listed"))}</small>
        </div>
        <div class="player-terminal-filter-row player-terminal-control-group" role="group" aria-label="Filter by sector">
          ${market.sectors.map((item) => renderPlayerButton({ label: item, variant: "choice", pressed: item === sector, data: { "player-market-sector": item } })).join("")}
        </div>
        <div id="playerMarketAssetList" class="player-terminal-asset-list">${assets.length ? assets.map((asset) => renderAssetRow(asset === selected ? displayed : asset, selected.id, data.countries, sessionCurrencyCode)).join("") : renderEmptyState({ title: "No assets in this sector", detail: "Select another sector to continue browsing.", iconName: "market" })}<p class="player-terminal-inline-empty" data-player-market-search-empty hidden>No listed assets match this search.</p></div>
        <p class="player-terminal-inline-empty player-terminal-market-directory-feedback" data-player-market-directory-status role="status" tabindex="-1">${escapeHtml(marketInstrumentCountLabel(market.assets.length))} loaded${nextMarketPage(market) ? ". More instruments are available." : "."} Search and sector filters apply to loaded instruments.</p>
        ${nextMarketPage(market) ? renderPlayerButton({ label: "Load more instruments", controls: "playerMarketAssetList", data: { "player-market-load-more": null } }) : ""}
      </section>

      <section class="player-terminal-panel player-terminal-chart-panel" aria-labelledby="playerMarketSelectedAsset">
        <header class="player-terminal-selected-asset-head">
          <div class="player-terminal-selected-symbol">${escapeHtml(selected.symbol.slice(0, 2))}</div>
          <div><small data-player-market-listing-label>${escapeHtml(selected.type)} · ${escapeHtml(selected.sector)} · ${escapeHtml(listingCaption)}</small><h3 id="playerMarketSelectedAsset" data-player-market-selected-asset="${escapeHtml(selected.id)}" tabindex="-1">${escapeHtml(selected.name)}</h3><p>${escapeHtml(selected.symbol)} · ${escapeHtml(selectedCountry?.name || "Celestial Exchange")}</p></div>
          <div class="player-terminal-selected-price"><strong>${escapeHtml(displayedPrice)}</strong>${renderChange(displayed.change)}<small class="player-terminal-market-change-meaning">vs. reference price</small><button class="player-terminal-watchlist-button${selected.watchlisted ? " is-active" : ""}" type="button" data-player-market-watchlist="${escapeHtml(selected.id)}" data-watchlisted="${String(selected.watchlisted)}" aria-label="Watch ${escapeHtml(selected.symbol)}" aria-pressed="${Boolean(selected.watchlisted)}">${icon("star")} ${selected.watchlisted ? "Watching" : "Watch"}</button></div>
        </header>
        ${renderSelectedMarketHistory(data, selected, config, ui.marketChartRange)}
        <div class="player-terminal-asset-facts player-terminal-asset-facts-expanded">
          <span><small>LISTING OPEN</small><strong>${escapeHtml(selectedValue("dayOpenDecimal", "open"))}</strong></span>
          <span><small>LISTING HIGH</small><strong>${escapeHtml(selectedValue("dayHighDecimal", "dayHigh"))}</strong></span>
          <span><small>LISTING LOW</small><strong>${escapeHtml(selectedValue("dayLowDecimal", "dayLow"))}</strong></span>
          <span><small>VOLUME</small><strong>${escapeHtml(formatCompact(selected.volume))}</strong></span>
          <span class="player-terminal-market-capitalization"><small>MARKET CAP</small><strong>${escapeHtml(selectedValue("marketCapDecimal", "marketCap"))}</strong></span>
          ${referencePrice !== "Unavailable" ? `<span><small>REFERENCE PRICE</small><strong>${escapeHtml(referencePrice)}</strong></span>` : ""}
          <span><small>P/E RATIO</small><strong>${selected.pe ? escapeHtml(selected.pe.toFixed(1)) : "—"}</strong></span>
          <span><small>DIVIDEND</small><strong>${selected.yield ? `${escapeHtml(selected.yield.toFixed(1))}%` : "—"}</strong></span>
          <span><small>RISK / OUTLOOK</small><strong>${escapeHtml(selected.risk)} · ${escapeHtml(selected.outlook)}</strong></span>
        </div>
        ${renderBusinessShareFacts(selected)}
        <div class="player-terminal-position-strip">
          <div><small>${lastPosition ? "LAST LOADED POSITION" : "YOUR POSITION"}</small><strong>${escapeHtml(shares)}</strong></div>
          <div><small>AVERAGE COST</small><strong>${!portfolioUnavailable && position.owned ? escapeHtml(formatCurrency(position.averageCost, listingCurrencyCode)) : "—"}</strong></div>
          <div><small>POSITION VALUE</small><strong>${portfolioUnavailable ? "—" : escapeHtml(formatCurrency(positionValue, listingCurrencyCode))}</strong></div>
          <div><small>UNREALIZED GAIN</small><strong class="${portfolioUnavailable ? "" : toneFromChange(gain)}">${portfolioUnavailable ? "—" : escapeHtml(formatCurrency(gain, listingCurrencyCode))}</strong></div>
        </div>
        <div class="player-terminal-market-news-strip"><header><small>RELATED INTELLIGENCE</small><button type="button" data-route="news">Open news ${icon("chevronRight")}</button></header><div>${newsUnavailable ? "<p>Related intelligence is unavailable.</p>" : relatedNews.map((item) => `<button type="button" data-player-news-link="${escapeHtml(item.id)}"><span class="is-${escapeHtml(item.tone)}">${icon("news")}</span><div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.time)} · ${escapeHtml(item.severity)} impact</small></div></button>`).join("") || "<p>No active stories for this asset.</p>"}</div></div>
      </section>

      <section class="player-terminal-panel player-terminal-order-ticket">
        <header class="player-terminal-panel-header"><div><span>Trade shares</span><strong>${escapeHtml(selected.symbol)} · ${escapeHtml(listingCurrencyCode)}</strong></div>${renderStatusPill("REVIEW REQUIRED", "cyan")}</header>
        <p class="player-terminal-inline-empty" data-player-market-estimate-source${separateEstimate ? "" : " hidden"}>${separateEstimate ? `Estimates use ${escapeHtml(estimatePrice)} per share. Refresh market data to update them.` : ""}</p>
        ${sessionStatus !== "OPEN" ? `<p class="player-terminal-inline-empty">${sessionStatus === "CLOSED" ? "The market is closed." : "We couldn’t check if the market is open. Refresh Market data before trading."}</p>` : ""}
        ${checkingStatus ? `<p class="player-terminal-inline-empty" role="status">${escapeHtml(checkingStatus)}</p>` : ""}
        <details class="player-terminal-disclosure player-terminal-market-funding-help"><summary><span>${icon("wallet")}</span><strong>How to pay for shares</strong>${icon("chevronRight")}</summary><p>Choose up to three checking accounts. Each shows the amount available to spend. Enter what each account should cover in the share’s listing currency. We’ll show any exchange rate in the quote.</p></details>

        <form data-player-form="market-buy" data-player-market-order-form="buy-quote" data-endpoint="marketOrder" data-ticker="${escapeHtml(selected.symbol)}">
          <input type="hidden" name="action" value="create_buy_quote" />
          <input type="hidden" name="ticker" value="${escapeHtml(selected.symbol)}" />
          ${exactBuy ? "" : `<input type="hidden" name="expectedPrice" value="${escapeHtml(String(selected.price))}" />`}
          <input type="hidden" name="expectedTickIndex" value="${escapeHtml(String(market.tickIndex || 0))}" />
          <label>BUY QUANTITY<input class="player-terminal-control-field" name="quantity" type="number" inputmode="${selected.commonEquity ? "numeric" : "decimal"}" min="${selected.commonEquity ? "1" : "0.0001"}" step="${selected.commonEquity ? "1" : "0.0001"}" value="1" required /></label>
          <fieldset>
            <legend>FUNDING SPLIT · TARGET ${escapeHtml(listingCurrencyCode)}</legend>
            <label>CHECKING ACCOUNT 1<select class="player-terminal-control-field" name="sourceAccountKey1" required><option value="">Select Checking account</option>${buyAccountOptions}</select></label>
            <label>TARGET AMOUNT 1<input class="player-terminal-control-field" name="targetAmount1" type="number" inputmode="decimal" min="0.0001" step="${buyAmountStep}" value="${escapeHtml(String(buyAmount))}" required /></label>
            <label>CHECKING ACCOUNT 2<select class="player-terminal-control-field" name="sourceAccountKey2"><option value="">Optional</option>${checkingAccountOptions(checkingAccounts)}</select></label>
            <label>TARGET AMOUNT 2<input class="player-terminal-control-field" name="targetAmount2" type="number" inputmode="decimal" min="0.0001" step="${buyAmountStep}" placeholder="Optional" /></label>
            <label>CHECKING ACCOUNT 3<select class="player-terminal-control-field" name="sourceAccountKey3"><option value="">Optional</option>${checkingAccountOptions(checkingAccounts)}</select></label>
            <label>TARGET AMOUNT 3<input class="player-terminal-control-field" name="targetAmount3" type="number" inputmode="decimal" min="0.0001" step="${buyAmountStep}" placeholder="Optional" /></label>
          </fieldset>
          <div class="player-terminal-order-review">
            <span><small>ESTIMATED GROSS</small><strong data-player-market-estimated-total>${escapeHtml(buyAmountLabel(buyAmount, defaultTargetAmount))}</strong></span>
            <span><small>FUNDED</small><strong data-player-market-funded-total>${escapeHtml(buyAmountLabel(buyAmount, defaultTargetAmount))}</strong></span>
            <span><small>REMAINING</small><strong data-player-market-remaining-total>${escapeHtml(buyAmountLabel(buyAmount ? "0" : null, 0))}</strong></span>
          </div>
          <p class="player-terminal-inline-empty" data-player-market-buy-issue role="status"${exactBuy?.issue ? "" : " hidden"}>${escapeHtml(exactBuy?.issue || "")}</p>
          <div class="player-terminal-order-estimate"><span>Review a buy quote first</span><small>The quote shows the price, what each account will pay, and when the quote expires.</small></div>
          ${renderPlayerButton({ label: "Get a buy quote", variant: "primary", iconName: "send", submit: true, disabled: buyDisabled })}
        </form>

        <form data-player-form="market-sell" data-player-market-order-form="sell-review" data-endpoint="marketOrder" data-ticker="${escapeHtml(selected.symbol)}">
          <input type="hidden" name="action" value="settle_sell" />
          <input type="hidden" name="ticker" value="${escapeHtml(selected.symbol)}" />
          ${exactSell ? "" : `<input type="hidden" name="expectedPrice" value="${escapeHtml(String(selected.price))}" />`}
          <input type="hidden" name="expectedTickIndex" value="${escapeHtml(String(market.tickIndex || 0))}" />
          <label>SELL QUANTITY<input class="player-terminal-control-field" name="quantity" type="number" inputmode="${selected.commonEquity ? "numeric" : "decimal"}" min="${selected.commonEquity ? "1" : "0.0001"}" step="${selected.commonEquity ? "1" : "0.0001"}" ${portfolioUnavailable ? "" : `max="${escapeHtml(String(position.owned || 0))}" value="${escapeHtml(String(sellQuantity))}"`} required /></label>
          <label>PROCEEDS DESTINATION · ${escapeHtml(listingCurrencyCode)}<select class="player-terminal-control-field" name="destinationAccountKey" required><option value="">Select ${escapeHtml(listingCurrencyCode)} Checking account</option>${sellAccountOptions}</select></label>
          <div class="player-terminal-order-review">
            <span><small>ESTIMATED PROCEEDS</small><strong data-player-market-sell-proceeds>${portfolioUnavailable ? "—" : escapeHtml(sellAmountLabel)}</strong></span>
            <span><small>${lastPosition ? "OWNED · LAST LOADED" : "OWNED"}</small><strong>${escapeHtml(shares)}</strong></span>
            <span><small>PROCEEDS CURRENCY</small><strong>${escapeHtml(listingCurrencyCode)}</strong></span>
          </div>
          <p class="player-terminal-inline-empty" data-player-market-sell-issue role="status"${sellIssue ? "" : " hidden"}>${escapeHtml(sellIssue || "")}</p>
          <div class="player-terminal-order-estimate"><span>Where the money goes</span><small>Sale proceeds go to a checking account in ${escapeHtml(listingCurrencyCode)}. This sale does not convert currencies.</small></div>
          ${!bankingFxUnavailable && checkingAccounts.length && !listingCurrencyCheckingAccounts.length ? `<p class="player-terminal-inline-empty" role="status">To sell these shares, you need a checking account in ${escapeHtml(listingCurrencyCode)}.</p>` : ""}
          ${renderPlayerButton({ label: "Review sale", iconName: "send", submit: true, disabled: sellDisabled })}
        </form>

      </section>
    </div>
    ${renderBusinessIpoPanel(data)}
  </section>`;
}
