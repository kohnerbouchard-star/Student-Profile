import { isRouteEnabled } from "../api/capabilities.js";
import { formatMoneyToTwoDecimals, formatBankingCurrency } from "../features/banking/fx-decimal-display.js";
import { reportedMarketStatus } from "../features/market/reported-market-status.js";
import { marketHistoryChart, normalizeMarketObservations, RECENT_MARKET_OBSERVATIONS } from "../features/market/price-history.js";
import { marketValueLabel } from "../features/market/market-values.js";
import { marketHistoryEnabled, marketHistoryForInstrument, selectedMarketInstrument } from "../features/market/selected-market-history.js";
import { renderMarketTimeAxis } from "../features/market/market-history-view.js";
import { renderMarketObservationView } from "../features/market/market-observation-view.js";
import { renderMarketChartGuide, renderMarketChartInspection } from "../features/market/market-chart-inspection.js";
import { renderPreviousListingPeriod } from "../features/market/market-previous-listing-period.js";
import { renderMarketRangeComparison } from "../features/market/market-range-comparison.js";
import { nextMarketPage } from "../features/market/market-directory-model.js";
import { renderBusinessShareFacts } from "../features/market/business-share-view.js";
import { renderBusinessIpoPanel } from "../features/business-ipo/business-ipo-panel.js";
import { escapeHtml, formatCompact, formatNumber, formatPercent, toneFromChange } from "../core/format.js";
import { renderPlayerButton } from "../components/controls.js";
import { icon } from "../components/icons.js";
import { renderChange, renderEmptyState, renderStatusPill } from "../components/ui.js";
import { isResourceUnavailable } from "../api/resource-status.js";
import { marketPositionForAsset } from "../api/portfolio-market-holdings.js";

function renderMarketHistory(asset, canRefresh, selection) {
  const observations = normalizeMarketObservations(asset.history);
  const canFilter = observations.length > RECENT_MARKET_OBSERVATIONS;
  const recent = canFilter && selection?.assetId === asset.id && selection?.currency === asset.listingCurrencyCode
    && selection?.range === "recent";
  const chart = marketHistoryChart(observations, recent ? "recent" : "all");
  const listingCurrency = asset.listingCurrencyCode || "";
  const lastLoaded = asset.historyStatus === "last-loaded";
  const loading = asset.historyRequest === "loading";
  const confirmedEmpty = asset.historyRequest === "empty";
  const feedback = asset.historyRequest === "failed"
    ? lastLoaded ? "Couldn’t refresh price history. Showing the last loaded prices." : "We couldn’t load price history."
    : asset.historyRequest === "rate-limited" ? "Price history is temporarily busy. Try again later."
      : loading ? "Loading price history…"
        : confirmedEmpty && lastLoaded ? "No prices came back in the latest check. Showing the last loaded history." : "";
  const empty = loading
    ? { title: "Fetching recorded prices", detail: "You can keep using the rest of Market." }
    : confirmedEmpty
      ? { title: "No prices recorded", detail: "This asset has no recorded prices yet." }
      : { title: "History unavailable", detail: "Price history hasn’t loaded for this asset.", unavailable: true };
  return `<div class="player-terminal-chart-toolbar">
      <h4>Price history</h4>
      ${canFilter ? `<div class="player-terminal-control-group" data-player-market-chart-ranges role="group" aria-label="Price history range">
        ${renderPlayerButton({ label: "All observations", variant: "choice", pressed: !recent, data: { "player-local-action": "chart-range", range: "all" } })}
        ${renderPlayerButton({ label: `Last ${RECENT_MARKET_OBSERVATIONS} observations`, variant: "choice", pressed: recent, data: { "player-local-action": "chart-range", range: "recent" } })}
      </div>` : ""}
    </div>
    <div class="player-terminal-chart-frame" data-player-market-chart-history="${escapeHtml(JSON.stringify(observations))}" data-player-market-chart-currency="${escapeHtml(listingCurrency)}" data-player-market-chart-range="${recent ? "recent" : "all"}">
      ${chart ? `<svg data-player-market-chart-plot viewBox="0 0 720 260" preserveAspectRatio="none" role="img" aria-label="Recorded price observations for ${escapeHtml(asset.name)}">
        <defs><linearGradient id="marketArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".28"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
        <g class="player-terminal-chart-grid"><path d="M18 52H702M18 104H702M18 156H702M18 208H702"/><path d="M155 18V242M292 18V242M429 18V242M566 18V242"/></g>
        <path class="player-terminal-chart-area" d="${chart.area}"/>
        <path class="player-terminal-chart-line" d="${chart.line}"/>
        <path data-player-market-chart-isolated-dots d="${chart.isolatedDots}" fill="currentColor"/>
        <circle data-player-market-chart-dot cx="${chart.dot?.x ?? 0}" cy="${chart.dot?.y ?? 0}" r="${chart.dot ? 4 : 0}" fill="currentColor"/>
        ${renderMarketChartGuide()}
      </svg>${renderMarketTimeAxis(chart.records)}` : renderEmptyState({ ...empty, iconName: "chart" })}
      ${renderMarketChartInspection(Boolean(chart))}
    </div>
    <p id="playerMarketObservationCoverage" data-player-market-chart-context${chart ? "" : " hidden"}><span data-player-market-chart-coverage role="status">${escapeHtml(chart?.coverage || "")}</span> · <span data-player-market-history-status>${lastLoaded ? "Last loaded history" : "Loaded history only"}</span> · ${listingCurrency ? escapeHtml(listingCurrency) : "Listing currency not reported"}</p>
    ${renderMarketRangeComparison(chart?.records || [], listingCurrency)}
    ${renderPreviousListingPeriod(asset.previousListingPeriod, canRefresh && asset.previousListingPeriod !== undefined, loading)}
    ${canRefresh ? `<div>${renderPlayerButton({ label: "Refresh price history", iconName: "refresh", data: { "player-market-history-refresh": "" }, ariaDisabled: loading })}</div>` : ""}
    <p data-player-market-chart-feedback role="status"${feedback ? "" : " hidden"}>${escapeHtml(feedback)}</p>
    ${renderMarketObservationView(asset.id, listingCurrency, chart?.records || [])}`;
}

export function renderSelectedMarketHistory(data, selected, config, selection) {
  return renderMarketHistory(marketHistoryForInstrument(data, selected),
    marketHistoryEnabled(data, config) && Boolean(selected.listingCurrencyCode), selection);
}

function listingCurrencyForAsset(asset, countries, defaultCurrency) {
  const country = countries.find((entry) => entry.id === asset.countryId);
  return String(asset.listingCurrencyCode || country?.currencyCode || defaultCurrency || "ECO").toUpperCase();
}

function renderAssetRow(asset, selectedId, countries, defaultCurrency) {
  const listingCurrency = listingCurrencyForAsset(asset, countries, defaultCurrency);
  const selected = asset.id === selectedId;
  return `<button class="player-terminal-asset-row${selected ? " is-selected" : ""}" type="button" aria-pressed="${selected}" data-player-market-select="${escapeHtml(asset.id)}">
    <span class="player-terminal-asset-identity">
      <strong class="player-terminal-asset-name">${escapeHtml(asset.name)}</strong>
      <small>${escapeHtml(asset.symbol)} · ${escapeHtml(asset.type)} · ${escapeHtml(asset.sector)}</small>
    </span>
    <span class="player-terminal-asset-quote">
      <small class="player-terminal-asset-price-label">Price</small>
      <strong>${escapeHtml(marketValueLabel(asset.currentPriceDecimal, asset.price, listingCurrency, asset.listingCurrencyCode || ""))}</strong>
      ${renderChange(asset.change)}
      ${selected ? '<small class="player-terminal-asset-selection">Selected</small>' : ""}
    </span>
  </button>`;
}

function checkingAccountOptions(accounts, selectedKey = "") {
  return accounts.map((account) => `<option value="${escapeHtml(account.accountKey)}"${account.accountKey === selectedKey ? " selected" : ""}>${escapeHtml(formatMoneyToTwoDecimals(account.availableAmount, account.currencyCode))}</option>`).join("");
}

function checkingAccountField({ name, label, emptyLabel, accounts, selectedKey = "", required = false }) {
  const account = accounts.find((entry) => entry.accountKey === selectedKey);
  const balance = account ? formatMoneyToTwoDecimals(account.availableAmount, account.currencyCode) : "";
  return `<label><span id="market-${name}-label">${escapeHtml(label)}</span><select class="player-terminal-control-field" name="${name}" aria-labelledby="market-${name}-label" aria-describedby="market-${name}-balance"${required ? " required" : ""}>
    <option value="">${escapeHtml(emptyLabel)}</option>${checkingAccountOptions(accounts, selectedKey)}</select>
    <small id="market-${name}-balance" class="player-terminal-market-account-value" data-player-market-account-value${balance ? "" : " hidden"}>${balance ? `Available: ${escapeHtml(balance)}` : ""}</small>
  </label>`;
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
      : { title: "No assets are listed", detail: "Listed assets will appear here." };
    const retry = unavailable ? renderPlayerButton({ label: "Refresh market data", variant: "icon", iconName: "refresh", data: { "player-action": "refresh-data" } }) : "";
    return `<section class="player-terminal-page player-terminal-market-page" data-page="market"><header class="player-terminal-page-heading"><div><h2>Market</h2></div><div class="player-terminal-heading-actions">${statusPill}${retry}</div></header>${renderEmptyState({ ...directoryStatus, iconName: "market", unavailable })}${renderBusinessIpoPanel(data)}</section>`;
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
  const positionValue = position.owned * selected.price;
  const gain = position.owned ? positionValue - position.owned * position.averageCost : 0;
  const bankingFxUnavailable = isResourceUnavailable(data, "bankingFx");
  const newsEnabled = isRouteEnabled(data.capabilities, "news");
  const newsUnavailable = isResourceUnavailable(data, "news");
  const relatedNews = !newsEnabled || newsUnavailable ? []
    : data.news.items.filter((item) => selected.newsIds?.includes(item.id)).slice(0, 3);
  const newsStatus = !newsEnabled ? "News isn’t available in this game."
    : newsUnavailable ? "We couldn’t load related news." : "No recent stories for this asset.";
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
  const sellDestinationKey = listingCurrencyCheckingAccounts[0]?.accountKey || "";
  const defaultTargetAmount = Math.round(Number(selected.price || 0) * 10_000) / 10_000;
  const accountSummary = checkingAccounts.length
    ? checkingAccounts.map((account) => formatMoneyToTwoDecimals(account.availableAmount, account.currencyCode)).join(" · ")
    : "Unavailable";
  const buyDisabled = !checkingAccounts.length || sessionStatus !== "OPEN";
  const sellDisabled = !listingCurrencyCheckingAccounts.length || sessionStatus !== "OPEN" || position.owned <= 0;

  return `<section class="player-terminal-page player-terminal-market-page" data-page="market">
    <header class="player-terminal-page-heading">
      <div><h2>Market</h2></div>
      <div class="player-terminal-heading-actions">
        ${renderPlayerButton({ label: "Find asset", iconName: "search", controls: "playerMarketSearchPanel", data: { "player-local-action": "market-find-asset" } })}
        ${renderPlayerButton({ label: "Portfolio", iconName: "portfolio", data: { route: "portfolio" } })}${statusPill}${renderPlayerButton({ label: "Refresh market data", variant: "icon", iconName: "refresh", data: { "player-action": "refresh-data" } })}
      </div>
    </header>

    <p class="player-terminal-inline-empty" data-player-market-quote-status role="status"${isResourceUnavailable(data, "market") ? "" : " hidden"}>Showing the last loaded quotes. Refresh market data to try again.</p>

    <div class="player-terminal-market-summary">
      <article><small>Composite index</small><strong>${escapeHtml(compositePrice)}</strong><span class="${compositeChange === null ? "" : toneFromChange(compositeChange)}">${escapeHtml(compositeChange === null ? "Change unavailable" : formatPercent(compositeChange))}</span></article>
      <article><small>Your holdings</small><strong>${escapeHtml(String(Array.isArray(data.portfolio?.holdings) ? data.portfolio.holdings.filter(h => h.quantity > 0).length : market.assets.filter(a => a.owned > 0).length))}</strong><span>Values by currency in Portfolio</span></article>
      <article><small>Checking accounts</small><strong>${escapeHtml(checkingAccounts.length ? `${checkingAccounts.length} account${checkingAccounts.length === 1 ? "" : "s"}` : "Unavailable")}</strong><span>${escapeHtml(accountSummary)}</span></article>
      <article><small>Loaded volume</small><strong>${escapeHtml(formatCompact(marketVolume))}</strong><span>Across loaded instruments</span></article>
    </div>

    <div class="player-terminal-market-layout">
      <section class="player-terminal-panel player-terminal-asset-browser" aria-label="Asset directory">
        <header class="player-terminal-panel-header"><div><h3 id="playerMarketDirectoryHeading" tabindex="-1">Browse assets</h3><span>${escapeHtml(assets.length)} instrument${assets.length === 1 ? "" : "s"}</span></div>${renderPlayerButton({ label: "Search assets", variant: "icon", iconName: "search", expanded: false, controls: "playerMarketSearchPanel", data: { "player-local-action": "market-search" } })}</header>
        <p class="player-terminal-market-change-meaning">Changes are measured against each asset’s reference price.</p>
        <div id="playerMarketSearchPanel" class="player-terminal-filter-row" data-player-market-search-panel hidden>
          <label class="player-terminal-search-field"><span>Search by company or ticker</span><input class="player-terminal-control-field" type="search" data-player-market-search autocomplete="off" placeholder="Company or ticker"></label>
          <small data-player-market-search-status role="status">${escapeHtml(assets.length)} listed instrument${assets.length === 1 ? "" : "s"}</small>
        </div>
        <div class="player-terminal-filter-row player-terminal-control-group" role="group" aria-label="Filter by sector">
          ${market.sectors.map((item) => renderPlayerButton({ label: item, variant: "choice", pressed: item === sector, data: { "player-market-sector": item } })).join("")}
        </div>
        <div id="playerMarketAssetList" class="player-terminal-asset-list">${assets.length ? assets.map((asset) => renderAssetRow(asset, selected.id, data.countries, sessionCurrencyCode)).join("") : renderEmptyState({ title: "No assets in this sector", detail: "Select another sector to continue browsing.", iconName: "market" })}<p class="player-terminal-inline-empty" data-player-market-search-empty hidden>No assets match your search.</p></div>
        <p class="player-terminal-inline-empty player-terminal-market-directory-feedback" data-player-market-directory-status role="status" tabindex="-1">${escapeHtml(market.assets.length)} instrument${market.assets.length === 1 ? "" : "s"} loaded${nextMarketPage(market) ? ". More instruments are available." : "."}</p>
        ${nextMarketPage(market) ? renderPlayerButton({ label: "Load more instruments", controls: "playerMarketAssetList", data: { "player-market-load-more": null } }) : ""}
      </section>

      <section class="player-terminal-panel player-terminal-chart-panel" aria-labelledby="playerMarketSelectedAsset">
        <header class="player-terminal-selected-asset-head">
          <div class="player-terminal-selected-symbol" aria-hidden="true">${escapeHtml(selected.symbol.slice(0, 2))}</div>
          <div><small data-player-market-listing-label>${escapeHtml(selected.type)} · ${escapeHtml(selected.sector)} · ${escapeHtml(listingCaption)}</small><h3 id="playerMarketSelectedAsset" data-player-market-selected-asset="${escapeHtml(selected.id)}" tabindex="-1">${escapeHtml(selected.name)}</h3><p>${escapeHtml(selected.symbol)} · ${escapeHtml(selectedCountry?.name || "Celestial Exchange")}</p></div>
          <div class="player-terminal-selected-price"><strong>${escapeHtml(selectedValue("currentPriceDecimal", "price"))}</strong>${renderChange(selected.change)}<small class="player-terminal-market-change-meaning">vs. reference price</small><button class="player-terminal-watchlist-button${selected.watchlisted ? " is-active" : ""}" type="button" data-player-market-watchlist="${escapeHtml(selected.id)}" data-watchlisted="${String(selected.watchlisted)}" aria-label="Watch ${escapeHtml(selected.symbol)}" aria-pressed="${Boolean(selected.watchlisted)}">${icon("star")} ${selected.watchlisted ? "Watching" : "Watch"}</button></div>
        </header>
        ${renderPlayerButton({ label: "Back to assets", controls: "playerMarketAssetList", data: { "player-local-action": "market-return-to-assets" } })}
        ${renderSelectedMarketHistory(data, selected, config, ui.marketChartRange)}
      </section>

      <section class="player-terminal-panel player-terminal-order-ticket" aria-labelledby="playerMarketTradeHeading">
        <header class="player-terminal-panel-header"><div><h3 id="playerMarketTradeHeading">Trade shares</h3><span>${escapeHtml(selected.symbol)} · ${escapeHtml(listingCurrencyCode)}</span></div></header>
        <div class="player-terminal-position-strip">
          <div><small>Your position</small><strong>${escapeHtml(formatNumber(position.owned))} shares</strong></div>
          <div><small>Average cost</small><strong>${position.owned ? escapeHtml(formatMoneyToTwoDecimals(position.averageCost, listingCurrencyCode)) : "—"}</strong></div>
          <div><small>Position value</small><strong>${escapeHtml(formatMoneyToTwoDecimals(positionValue, listingCurrencyCode))}</strong></div>
          <div><small>Unrealized gain</small><strong class="${toneFromChange(gain)}">${escapeHtml(formatMoneyToTwoDecimals(gain, listingCurrencyCode))}</strong></div>
        </div>
        ${sessionStatus !== "OPEN" ? `<p class="player-terminal-inline-empty">${sessionStatus === "CLOSED" ? "The market is closed." : "We couldn’t check if the market is open. Refresh Market data before trading."}</p>` : ""}
        ${checkingStatus ? `<p class="player-terminal-inline-empty" role="status">${escapeHtml(checkingStatus)}</p>` : ""}
        <details class="player-terminal-disclosure player-terminal-market-funding-help"><summary><span>${icon("wallet")}</span><strong>How to pay for shares</strong>${icon("chevronRight")}</summary><p>Choose up to three checking accounts. Each shows the amount available to spend. Enter what each account should cover in the share’s listing currency. We’ll show any exchange rate in the quote.</p></details>

        <form data-player-form="market-buy" data-player-market-order-form="buy-quote" data-endpoint="marketOrder" data-ticker="${escapeHtml(selected.symbol)}">
          <input type="hidden" name="action" value="create_buy_quote" />
          <input type="hidden" name="ticker" value="${escapeHtml(selected.symbol)}" />
          <input type="hidden" name="expectedPrice" value="${escapeHtml(String(selected.price))}" />
          <input type="hidden" name="expectedTickIndex" value="${escapeHtml(String(market.tickIndex || 0))}" />
          <h4>Buy shares</h4>
          <label>Shares to buy<input class="player-terminal-control-field" name="quantity" type="number" inputmode="${selected.commonEquity ? "numeric" : "decimal"}" min="${selected.commonEquity ? "1" : "0.0001"}" step="${selected.commonEquity ? "1" : "0.0001"}" value="1" required /></label>
          <fieldset>
            <legend>Pay in ${escapeHtml(listingCurrencyCode)}</legend>
            ${checkingAccountField({ name: "sourceAccountKey1", label: "Checking account 1", emptyLabel: "Select Checking account", accounts: checkingAccounts, selectedKey: primaryFundingKey, required: true })}
            <label>Amount 1<input class="player-terminal-control-field" name="targetAmount1" type="number" inputmode="decimal" min="0.0001" step="0.0001" value="${escapeHtml(String(defaultTargetAmount))}" required /></label>
            ${checkingAccountField({ name: "sourceAccountKey2", label: "Checking account 2", emptyLabel: "Optional", accounts: checkingAccounts })}
            <label>Amount 2<input class="player-terminal-control-field" name="targetAmount2" type="number" inputmode="decimal" min="0.0001" step="0.0001" placeholder="Optional" /></label>
            ${checkingAccountField({ name: "sourceAccountKey3", label: "Checking account 3", emptyLabel: "Optional", accounts: checkingAccounts })}
            <label>Amount 3<input class="player-terminal-control-field" name="targetAmount3" type="number" inputmode="decimal" min="0.0001" step="0.0001" placeholder="Optional" /></label>
          </fieldset>
          <div class="player-terminal-order-review">
            <span><small>Estimated cost</small><strong data-player-market-estimated-total>${escapeHtml(formatMoneyToTwoDecimals(defaultTargetAmount, listingCurrencyCode))}</strong></span>
            <span><small>Covered</small><strong data-player-market-funded-total>${escapeHtml(formatMoneyToTwoDecimals(defaultTargetAmount, listingCurrencyCode))}</strong></span>
            <span><small>Remaining</small><strong data-player-market-remaining-total>${escapeHtml(formatMoneyToTwoDecimals(0, listingCurrencyCode))}</strong></span>
          </div>
          <div class="player-terminal-order-estimate"><span>Review a buy quote first</span><small>The quote shows the price, what each account will pay, and when the quote expires.</small></div>
          ${renderPlayerButton({ label: "Get a buy quote", variant: "primary", iconName: "send", submit: true, disabled: buyDisabled })}
        </form>

        <form data-player-form="market-sell" data-player-market-order-form="sell-review" data-endpoint="marketOrder" data-ticker="${escapeHtml(selected.symbol)}">
          <input type="hidden" name="action" value="settle_sell" />
          <input type="hidden" name="ticker" value="${escapeHtml(selected.symbol)}" />
          <input type="hidden" name="expectedPrice" value="${escapeHtml(String(selected.price))}" />
          <input type="hidden" name="expectedTickIndex" value="${escapeHtml(String(market.tickIndex || 0))}" />
          <h4>Sell shares</h4>
          <label>Shares to sell<input class="player-terminal-control-field" name="quantity" type="number" inputmode="${selected.commonEquity ? "numeric" : "decimal"}" min="${selected.commonEquity ? "1" : "0.0001"}" step="${selected.commonEquity ? "1" : "0.0001"}" max="${escapeHtml(String(position.owned || 0))}" value="${position.owned > 0 ? "1" : "0"}" required /></label>
          ${checkingAccountField({ name: "destinationAccountKey", label: `Deposit into · ${listingCurrencyCode}`, emptyLabel: `Select ${listingCurrencyCode} Checking account`, accounts: listingCurrencyCheckingAccounts, selectedKey: sellDestinationKey, required: true })}
          <div class="player-terminal-order-review">
            <span><small>Estimated proceeds</small><strong data-player-market-sell-proceeds>${escapeHtml(formatMoneyToTwoDecimals(defaultTargetAmount, listingCurrencyCode))}</strong></span>
            <span><small>Shares owned</small><strong>${escapeHtml(formatNumber(position.owned))} shares</strong></span>
            <span><small>Currency</small><strong>${escapeHtml(listingCurrencyCode)}</strong></span>
          </div>
          <div class="player-terminal-order-estimate"><span>Where the money goes</span><small>Your sale pays into a ${escapeHtml(listingCurrencyCode)} checking account. The proceeds stay in that currency.</small></div>
          ${!bankingFxUnavailable && checkingAccounts.length && !listingCurrencyCheckingAccounts.length ? `<p class="player-terminal-inline-empty" role="status">You need a ${escapeHtml(listingCurrencyCode)} checking account to sell these shares.</p>` : ""}
          ${renderPlayerButton({ label: "Review sale", iconName: "send", submit: true, disabled: sellDisabled })}
        </form>
      </section>

      <section class="player-terminal-panel player-terminal-market-context" aria-labelledby="playerMarketDetailsHeading">
        <h3 id="playerMarketDetailsHeading">Listing details</h3>
        <div class="player-terminal-asset-facts player-terminal-asset-facts-expanded">
          <span><small>Open</small><strong>${escapeHtml(selectedValue("dayOpenDecimal", "open"))}</strong></span>
          <span><small>High</small><strong>${escapeHtml(selectedValue("dayHighDecimal", "dayHigh"))}</strong></span>
          <span><small>Low</small><strong>${escapeHtml(selectedValue("dayLowDecimal", "dayLow"))}</strong></span>
          <span><small>Volume</small><strong>${escapeHtml(formatCompact(selected.volume))}</strong></span>
          <span class="player-terminal-market-capitalization"><small>Market cap</small><strong>${escapeHtml(selectedValue("marketCapDecimal", "marketCap"))}</strong></span>
          ${referencePrice !== "Unavailable" ? `<span><small>Reference price</small><strong>${escapeHtml(referencePrice)}</strong></span>` : ""}
          <span><small>P/E ratio</small><strong>${selected.pe ? escapeHtml(selected.pe.toFixed(1)) : "—"}</strong></span>
          <span><small>Dividend</small><strong>${selected.yield ? `${escapeHtml(selected.yield.toFixed(1))}%` : "—"}</strong></span>
          <span><small>Risk and outlook</small><strong>${escapeHtml(selected.risk)} · ${escapeHtml(selected.outlook)}</strong></span>
        </div>
        ${renderBusinessShareFacts(selected)}
        <div class="player-terminal-market-news-strip">
          <header><small>Related news</small>
            ${newsEnabled ? `<button type="button" data-route="news">Open news ${icon("chevronRight")}</button>` : ""}
          </header>
          <div>${relatedNews.map((item) => `<button type="button" data-player-news-link="${escapeHtml(item.id)}">
            <span class="is-${escapeHtml(item.tone)}">${icon("news")}</span>
            <div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.time)}${item.severity ? ` · ${escapeHtml(item.severity)} impact` : ""}</small></div>
          </button>`).join("") || `<p>${newsStatus}</p>`}</div>
        </div>
      </section>

    </div>
    ${renderBusinessIpoPanel(data)}
  </section>`;
}
