import { escapeHtml } from "../../core/format.js";
import { formatFxDecimal } from "../banking/fx-decimal-display.js";

const UNAVAILABLE = Object.freeze({ status: "unavailable" });
const PRICE = /^(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/u;
const CURRENCY = /^[A-Z][A-Z0-9_]{1,15}$/u;
const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/u;
const INSTANT = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/u;

function isLocalDate(value) {
  if (typeof value !== "string" || !LOCAL_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function instantMicros(value) {
  const match = typeof value === "string" && INSTANT.exec(value);
  if (!match || !isLocalDate(match[1])) return null;
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) return null;
  const tail = (match[2] || "").padEnd(6, "0").slice(3);
  return BigInt(milliseconds) * 1000n + BigInt(tail);
}

export function readPreviousListingPeriod(value, listingCurrencyCode) {
  if (value === undefined) return undefined;
  if (value?.status === "no_receipt") return { status: "no_receipt" };
  if (!value || typeof value !== "object" || Array.isArray(value)) return UNAVAILABLE;
  const { status, tradingDay, timezone, opensAt, closesAt, finalizedAt, observedAt, priceDecimal } = value;
  if (!isLocalDate(tradingDay)
      || typeof timezone !== "string" || !/^[A-Za-z][A-Za-z0-9_+/-]{0,79}$/u.test(timezone)) return UNAVAILABLE;
  const opened = instantMicros(opensAt);
  const closed = instantMicros(closesAt);
  const finalized = instantMicros(finalizedAt);
  if (opened === null || closed === null || finalized === null || opened >= closed || closed > finalized) return UNAVAILABLE;

  const bounds = { tradingDay, timezone, opensAt, closesAt, finalizedAt };
  if (status === "empty" || status === "incomplete") return { status, ...bounds };
  if (status !== "verified_close" || value.listingCurrencyCode !== listingCurrencyCode
      || !CURRENCY.test(listingCurrencyCode) || typeof priceDecimal !== "string"
      || !PRICE.test(priceDecimal) || /^0(?:\.0+)?$/u.test(priceDecimal)) return UNAVAILABLE;
  const observed = instantMicros(observedAt);
  return observed !== null && opened <= observed && observed < closed
    ? { status, ...bounds, observedAt, priceDecimal, listingCurrencyCode }
    : UNAVAILABLE;
}

function showInstant(instant) {
  const label = instant.replace("T", " ").replace(/(?:\.0+)?(?:Z|\+00:00)$/u, " UTC");
  return `<time datetime="${escapeHtml(instant)}">${escapeHtml(label)}</time>`;
}

function renderPeriod(period, pending) {
  if (pending) return "<p>Checking the previous session close…</p>";
  if (!period || period.status === "unavailable") {
    return "<p>We couldn’t check the previous session close.</p>";
  }
  if (period.status === "no_receipt") {
    return "<p>No close record is available for the last ended trading session.</p>";
  }

  const date = escapeHtml(period.tradingDay);
  const schedule = `<p>Trading day <time datetime="${date}">${date}</time> · ${escapeHtml(period.timezone)}</p>`;
  const end = `<div><dt>Session ended</dt><dd>${showInstant(period.closesAt)}</dd></div>`;
  if (period.status === "verified_close") {
    const price = `${period.listingCurrencyCode} ${formatFxDecimal(period.priceDecimal)}`;
    return `<p><strong data-player-market-period-price>${escapeHtml(price)}</strong></p>${schedule}
      <dl>${end}<div><dt>Price recorded</dt><dd>${showInstant(period.observedAt)}</dd></div></dl>`;
  }

  const explanation = period.status === "empty" ? "This session closed without a recorded price for this listing."
    : "The close could not be verified for this trading session.";
  return `<p>${explanation}</p>${schedule}<dl>${end}</dl>`;
}

export function renderPreviousListingPeriod(period, available, pending) {
  return `<section class="player-terminal-market-period-close" data-player-market-period-close
    aria-labelledby="playerMarketPeriodCloseHeading"${available ? "" : " hidden"}>
    <h4 id="playerMarketPeriodCloseHeading">Previous session close</h4>
    <div data-player-market-period-content role="status">${available ? renderPeriod(period, pending) : ""}</div>
  </section>`;
}
