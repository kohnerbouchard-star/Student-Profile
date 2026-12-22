import { bankingBalanceDecimal, sumBankingBalances } from "../../api/banking-balance-values.js";
import { isRouteEnabled } from "../../api/capabilities.js";
import { isResourceUnavailable } from "../../api/resource-status.js";
import { escapeHtml, formatPercent, toneFromChange } from "../../core/format.js";
import { icon } from "../../components/icons.js";
import { renderEmptyState, renderStatusPill } from "../../components/ui.js";
import { formatBankingCurrency, formatFxDecimal } from "../banking/fx-decimal-display.js";

function amount(value, currency) {
  return currency === "UNKNOWN" ? "Currency unavailable" : formatBankingCurrency(value, currency);
}

function returnPercent(holding) {
  const { quantity, averageCost, costBasis, unrealizedPnl } = holding;
  const basis = costBasis === undefined && bankingBalanceDecimal(averageCost) !== null
    ? Number(quantity) * Number(averageCost) : costBasis;
  const divisor = Number(basis);
  return divisor > 0 && bankingBalanceDecimal(basis) !== null && bankingBalanceDecimal(unrealizedPnl) !== null
    ? Number(unrealizedPnl) / divisor * 100
    : null;
}

export function renderPortfolioPositions(data) {
  const holdings = Array.isArray(data.portfolio?.holdings) ? data.portfolio.holdings : null;
  const rows = (holdings || []).filter((holding) => holding.quantity === null || Number(holding.quantity) > 0);
  const currencies = [...new Set(rows.map((holding) => holding.currencyCode || "UNKNOWN"))].sort();
  const metrics = currencies.filter((code) => code !== "UNKNOWN").map((code) => {
    const positions = rows.filter((holding) => holding.currencyCode === code);
    const value = positions.reduce((total, holding) => sumBankingBalances(total, holding.marketValue), 0);
    const gain = positions.reduce((total, holding) => sumBankingBalances(total, holding.unrealizedPnl), 0);
    return `<article class="is-cyan"><span>${icon("portfolio")}</span><div><small>${escapeHtml(code)} MARKET VALUE</small><strong>${escapeHtml(amount(value, code))}</strong><em class="${toneFromChange(gain)}">${escapeHtml(gain === null ? "Unrealized gain unavailable" : `${amount(gain, code)} unrealized`)}</em></div></article>`;
  }).join("");
  const stale = isResourceUnavailable(data, "portfolio");
  const unavailable = stale || holdings === null;
  const status = rows.length && stale ? "LAST LOADED POSITIONS"
    : unavailable ? "POSITIONS UNAVAILABLE" : "CURRENT POSITIONS";
  const holdingLabel = rows.length === 1 ? "holding" : "holdings";
  const holdingCount = unavailable && !rows.length ? "Holdings unavailable" : `${rows.length} ${stale ? "last loaded " : ""}${holdingLabel}`;
  const banking = isRouteEnabled(data.capabilities, "banking");
  const market = isRouteEnabled(data.capabilities, "market");
  return `<section class="player-terminal-page player-terminal-portfolio-page player-terminal-portfolio-positions" data-page="portfolio">
    <header class="player-terminal-page-heading"><div><h2>Portfolio</h2><p>See what your investments are worth and how they’ve changed in value.</p></div>
      <div class="player-terminal-heading-actions">${renderStatusPill(status, unavailable ? "amber" : "purple")}${market ? `<button class="player-terminal-primary-button" type="button" data-route="market">${icon("market")} Open market</button>` : ""}</div></header>
    ${stale ? `<p class="player-terminal-form-error" role="status">Positions could not be refreshed.${rows.length ? " These are the last loaded amounts." : ""}</p>` : ""}
    ${metrics ? `<div class="player-terminal-portfolio-metrics">${metrics}</div>` : ""}
    <section class="player-terminal-panel player-terminal-holdings-panel"><header class="player-terminal-panel-header"><div><span>Your holdings</span><strong>${escapeHtml(holdingCount)}</strong></div><button class="player-terminal-icon-button" type="button" data-player-action="refresh-data" aria-label="Refresh portfolio">${icon("refresh")}</button></header>
      <div class="player-terminal-portfolio-cash"><p class="player-terminal-inline-empty">Market values cover the positions shown, by listing currency. ${banking ? "See Banking for available cash." : "Available cash is shown in Banking when connected."}</p>${banking ? '<button class="player-terminal-secondary-button" type="button" data-route="banking">Open Banking</button>' : ""}</div>
      <div class="player-terminal-holdings-table"><div class="player-terminal-holdings-head"><span>ASSET</span><span>SHARES</span><span>VALUE</span><span>GAIN / LOSS</span><span>CURRENCY</span></div>
        ${rows.length ? rows.map(h => {
          const code = h.currencyCode || "UNKNOWN";
          const pct = code === "UNKNOWN" ? null : returnPercent(h);
          const tag = market ? "button" : "article";
          const attributes = market
            ? `type="button" data-player-market-link="${escapeHtml(h.ticker)}" aria-label="Open ${escapeHtml(h.ticker)} market details"`
            : 'class="player-terminal-holding-record"';
          return `<${tag} ${attributes}><span class="player-terminal-holding-asset"><b>${escapeHtml(h.ticker)}</b><small>${escapeHtml(h.companyName || h.ticker)}</small>${market ? `<small class="player-terminal-holding-action">Market details</small>` : ""}</span><span data-label="Shares">${escapeHtml(formatFxDecimal(bankingBalanceDecimal(h.quantity)))}<small>Average cost ${escapeHtml(amount(h.averageCost, code))}</small></span><span data-label="Value">${escapeHtml(amount(h.marketValue, code))}</span><span data-label="Gain / loss" class="${toneFromChange(h.unrealizedPnl)}">${escapeHtml(amount(h.unrealizedPnl, code))}<small>${escapeHtml(!Number.isFinite(pct) ? "Return unavailable" : formatPercent(pct))}</small></span><span data-label="Currency">${escapeHtml(code === "UNKNOWN" ? "Unavailable" : code)}</span></${tag}>`;
        }).join("") : renderEmptyState({ title: unavailable ? "Positions unavailable" : "No active positions", detail: unavailable ? "Refresh to confirm your current holdings." : "Issued or purchased shares will appear here with their cost basis.", iconName: "market" })}
      </div>
    </section>
  </section>`;
}
