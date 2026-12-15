import { bankingBalanceDecimal, sumBankingBalances } from "../../api/banking-balance-values.js";
import { escapeHtml } from "../../core/format.js";
import { formatBankingCurrency } from "../banking/fx-decimal-display.js";
import { marketValueLabel } from "./market-values.js";
import { marketObservationArchiveEnd, marketObservationUtcLabel } from "./price-history.js";

function time(instant) {
  return `<time datetime="${escapeHtml(instant)}">${escapeHtml(marketObservationUtcLabel(instant))}</time>`;
}

function endpoint(record, label, currency, latest) {
  const end = marketObservationArchiveEnd(record);
  const isArchive = record.resolution === "5m";
  const interval = isArchive ? end ? ` to ${time(end)}` : " · End time unavailable" : "";
  const detail = isArchive ? "<small>5-minute archive close</small>" : "";
  const price = marketValueLabel(record.priceDecimal, record.price, currency);
  return `<div><dt>${label}</dt><dd><strong${latest ? " data-player-market-chart-latest" : ""}>${escapeHtml(price)}</strong>
    <span>${time(record.createdAt)}${interval}</span>${detail}</dd></div>`;
}

function exactPriceChange(first, latest, currency) {
  if (!first.priceDecimal || !latest.priceDecimal) return "Exact price change unavailable";
  const delta = bankingBalanceDecimal(sumBankingBalances(latest.priceDecimal, `-${first.priceDecimal}`));
  if (delta === null) return "Exact price change unavailable";
  const display = formatBankingCurrency(delta, currency);
  if (display === "Unavailable") return "Exact price change unavailable";
  return delta.startsWith("-") || delta === "0" ? display : display.replace(" ", " +");
}

export function renderMarketChartScale(chart, currency) {
  const { upper, lower, records } = chart;
  const first = records[0], last = records.at(-1);
  const spansDays = first.createdAt.slice(0, 10) !== last.createdAt.slice(0, 10);
  const subsecond = first.time !== last.time && first.createdAt.slice(0, 19) === last.createdAt.slice(0, 19);
  const timeLabel = ({ createdAt }) => {
    const day = spansDays ? `<span>${createdAt.slice(0, 10)}</span>` : "";
    const clock = createdAt.slice(11, subsecond ? 23 : 19);
    return `<time datetime="${createdAt}" aria-label="${marketObservationUtcLabel(createdAt)}">${day}${clock}</time>`;
  };
  const price = (record) => marketValueLabel(record.priceDecimal, record.price, currency);
  const high = price(upper), low = price(lower);
  const wide = Math.max(high.length, low.length) > 12;
  const prices = upper === lower ? `<dt>Price</dt><dd>${escapeHtml(high)}</dd>`
    : `<dt>High</dt><dd>${escapeHtml(high)}</dd><dt>Low</dt><dd>${escapeHtml(low)}</dd>`;
  return `<dl class="player-terminal-chart-prices${wide ? " is-wide" : ""}" aria-label="Prices plotted in this range">${prices}</dl>
    <div class="player-terminal-chart-times">${timeLabel(first)}${first.time === last.time ? "" : timeLabel(last)}</div>
    <span class="player-terminal-chart-zone">UTC</span>`;
}

function comparisonContent(records, currency) {
  const first = records[0];
  if (!first) return "";
  const latest = records.at(-1);
  const single = records.length === 1;
  const change = single ? "Only one price recorded" : exactPriceChange(first, latest, currency);
  const prices = single ? endpoint(latest, "Recorded price", currency, true)
    : endpoint(first, "First in this range", currency, false) + endpoint(latest, "Latest in this range", currency, true);
  return `<h4 id="playerMarketRangeComparisonHeading">Price change in this range</h4>
    <p data-player-market-range-change>${escapeHtml(change)}</p><dl>${prices}</dl>`;
}

export function renderMarketRangeComparison(records, currency) {
  return `<section class="player-terminal-market-range-comparison" data-player-market-chart-recorded
    aria-labelledby="playerMarketRangeComparisonHeading" aria-describedby="playerMarketObservationCoverage"${records.length ? "" : " hidden"}>${comparisonContent(records, currency)}</section>`;
}

export function updateMarketRangeComparison(root, records, currency) {
  const comparison = root.querySelector("[data-player-market-chart-recorded]");
  if (!comparison) return;
  const content = comparisonContent(records, currency);
  if (comparison.innerHTML !== content) comparison.innerHTML = content;
  comparison.hidden = records.length === 0;
}
