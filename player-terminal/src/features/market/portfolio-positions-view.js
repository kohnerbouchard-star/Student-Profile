import { isRouteEnabled } from "../../api/capabilities.js";
import { isResourceUnavailable } from "../../api/resource-status.js";
import { escapeHtml, toneFromChange } from "../../core/format.js";
import { icon } from "../../components/icons.js";
import { renderEmptyState, renderStatusPill } from "../../components/ui.js";
import { formatPortfolioAmount, portfolioAmount, portfolioReturn, sumPortfolioAmounts, visiblePortfolioPosition } from "./portfolio-values.js";

const groupSeparator = new Intl.NumberFormat(undefined, { numberingSystem: "latn" })
  .formatToParts(1_000_000).find((part) => part.type === "group")?.value;

function amountMarkup(decimal, currency) {
  const text = escapeHtml(formatPortfolioAmount(decimal, currency));
  if (!groupSeparator) return text;
  const separator = escapeHtml(groupSeparator);
  return text.replaceAll(separator, `${separator}<wbr>`);
}

export function renderPortfolioPositions(data) {
  const holdings = Array.isArray(data.portfolio?.holdings) ? data.portfolio.holdings : null;
  const rows = (holdings || []).filter(visiblePortfolioPosition);
  const currencies = [...new Set(rows.map((holding) => holding.currencyCode || "UNKNOWN"))].sort();
  const metrics = currencies.filter((code) => code !== "UNKNOWN").map((code) => {
    const positions = rows.filter((holding) => holding.currencyCode === code);
    const value = sumPortfolioAmounts(positions, "marketValue");
    const gain = sumPortfolioAmounts(positions, "unrealizedPnl");
    return `<article class="is-cyan"><span>${icon("portfolio")}</span><div><small>${escapeHtml(code)} MARKET VALUE</small><strong>${amountMarkup(value, code)}</strong><em class="${toneFromChange(gain)}">${gain === null ? "Unrealized gain unavailable" : `${amountMarkup(gain, code)} unrealized`}</em></div></article>`;
  }).join("");
  const stale = isResourceUnavailable(data, "portfolio");
  const unavailable = stale || holdings === null;
  const status = rows.length && stale ? "LAST LOADED POSITIONS"
    : unavailable ? "POSITIONS UNAVAILABLE" : "CURRENT POSITIONS";
  const holdingLabel = rows.length === 1 ? "holding" : "holdings";
  const holdingCount = holdings === null ? "Holdings unavailable" : `${rows.length} ${stale ? "last loaded " : ""}${holdingLabel}`;
  const banking = isRouteEnabled(data.capabilities, "banking");
  return `<section class="player-terminal-page player-terminal-portfolio-page player-terminal-portfolio-positions" data-page="portfolio">
    <header class="player-terminal-page-heading"><div><small>WEALTH & PERFORMANCE CENTER</small><h2>Portfolio</h2><p>Current positions, cost basis and gains, grouped by their listing currency.</p></div>
      <div class="player-terminal-heading-actions">${renderStatusPill(status, unavailable ? "amber" : "purple")}<button class="player-terminal-primary-button" type="button" data-route="market">${icon("market")} Open market</button></div></header>
    ${stale ? `<p class="player-terminal-form-error" role="status">Positions could not be refreshed.${holdings !== null ? " These are the last loaded amounts." : ""}</p>` : ""}
    ${metrics ? `<div class="player-terminal-portfolio-metrics">${metrics}</div>` : ""}
    <section class="player-terminal-panel player-terminal-holdings-panel"><header class="player-terminal-panel-header"><div><span>ACTIVE POSITIONS</span><strong>${escapeHtml(holdingCount)}</strong></div><button class="player-terminal-icon-button" type="button" data-player-action="refresh-data" aria-label="Refresh portfolio">${icon("refresh")}</button></header>
      <div class="player-terminal-portfolio-cash"><p class="player-terminal-inline-empty">Market values cover the positions shown, by listing currency. ${banking ? "See Banking for available cash." : "Available cash is shown in Banking when connected."}</p>${banking ? '<button class="player-terminal-secondary-button" type="button" data-route="banking">Open Banking</button>' : ""}</div>
      <div class="player-terminal-holdings-table"><div class="player-terminal-holdings-head"><span>ASSET</span><span>SHARES</span><span>VALUE</span><span>GAIN / LOSS</span><span>CURRENCY</span></div>
        ${rows.length ? rows.map(h => {
          const code = h.currencyCode || "UNKNOWN";
          const gain = portfolioAmount(h, "unrealizedPnl");
          const returnLabel = code === "UNKNOWN" ? "Return unavailable" : portfolioReturn(h);
          return `<button type="button" data-player-market-link="${escapeHtml(h.ticker)}" aria-label="Open ${escapeHtml(h.ticker)} market details"><span class="player-terminal-holding-asset"><b>${escapeHtml(h.ticker)}</b><small>${escapeHtml(h.companyName || h.ticker)}</small></span><span data-label="Shares"><span>${amountMarkup(portfolioAmount(h, "quantity"))}</span><small>avg ${amountMarkup(portfolioAmount(h, "averageCost"), code)}</small></span><span data-label="Value"><span>${amountMarkup(portfolioAmount(h, "marketValue"), code)}</span></span><span data-label="Gain / loss" class="${toneFromChange(gain)}"><span>${amountMarkup(gain, code)}</span><small>${escapeHtml(returnLabel)}</small></span><span data-label="Currency">${escapeHtml(code === "UNKNOWN" ? "Unavailable" : code)}</span></button>`;
        }).join("") : renderEmptyState({ title: unavailable ? "Positions unavailable" : "No active positions", detail: unavailable ? "Refresh to confirm your current holdings." : "Issued or purchased shares will appear here with their cost basis.", iconName: "market" })}
      </div>
    </section>
  </section>`;
}
