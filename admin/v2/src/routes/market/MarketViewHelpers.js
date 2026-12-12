import { AdminIcon } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { displayPriceUnits, marketPriceUnits } from "./MarketDecimalValues.js";

const UUID_IN_TEXT_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const PUBLIC_SYMBOL_PATTERN = /^[A-Z0-9][A-Z0-9.-]{0,15}$/;

export function safeText(value, fallback = "", maximum = 500) {
  const text = String(value ?? "").trim();
  if (!text || UUID_IN_TEXT_PATTERN.test(text)) return fallback;
  return text.slice(0, maximum);
}

export function finiteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function displayNumber(value, { sign = false, integer = false } = {}) {
  const number = finiteNumber(value);
  if (number === null) return "Not available";
  const absolute = Math.abs(number);
  const maximumFractionDigits = integer ? 0 : absolute > 0 && absolute < 1 ? 8 : 4;
  const formatted = number.toLocaleString("en-US", { maximumFractionDigits });
  return sign && number > 0 ? `+${formatted}` : formatted;
}

export function marketAmount(row, decimalKey, fallback) {
  return Object.hasOwn(row || {}, decimalKey) ? row[decimalKey] : fallback;
}

export function displayMarketAmount(value) {
  const units = marketPriceUnits(value);
  if (units === null) return typeof value === "string" ? "Not available" : displayNumber(value);
  return displayPriceUnits(units);
}

export function marketMovement(instrument) {
  const exact = Object.hasOwn(instrument || {}, "currentPriceDecimal")
    || Object.hasOwn(instrument || {}, "previousCloseDecimal");
  const current = exact ? marketPriceUnits(instrument.currentPriceDecimal) : finiteNumber(instrument?.currentPrice);
  const reference = exact ? marketPriceUnits(instrument.previousCloseDecimal) : finiteNumber(instrument?.previousClose);
  if (current === null || reference === null || current < 0 || reference < 0) {
    return { direction: "unknown", label: "Not available" };
  }
  const change = current - reference;
  const direction = change > 0 ? "up" : change < 0 ? "down" : "flat";
  const directionLabel = direction === "up" ? "Up" : direction === "down" ? "Down" : "Flat";
  const amount = exact ? `${change > 0 ? "+" : ""}${displayPriceUnits(change)}` : displayNumber(change, { sign: true });
  const percentage = reference > 0 ? finiteNumber(Number(change) / Number(reference) * 100) : null;
  const percentageLabel = percentage === null ? "" : ` (${displayMarketPercentage(percentage)})`;
  return { direction, label: `${directionLabel} ${amount}${percentageLabel}` };
}

export function displayMarketPercentage(value, fractionDigits = 4) {
  const absolute = Math.abs(value);
  const number = absolute.toLocaleString("en-US", { maximumFractionDigits: fractionDigits });
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  const threshold = (10 ** -fractionDigits).toFixed(fractionDigits);
  return absolute > 0 && number === "0" ? `<${threshold}%` : `${sign}${number}%`;
}

export function titleCase(value, fallback = "Not available") {
  const text = safeText(value, "", 160);
  return text
    ? text.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
    : fallback;
}

export function filterKey(value) {
  return safeText(value, "", 160)
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[^\p{Letter}\p{Number}._-]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function publicRowKey(instrument, index) {
  const symbol = String(instrument?.symbol || instrument?.rowKey || "").trim().toUpperCase();
  return PUBLIC_SYMBOL_PATTERN.test(symbol) ? symbol : `market-instrument-${index + 1}`;
}

export function marketButton({ label, icon, quiet = false, action, disabled = false, onClick }) {
  const button = createElement("button", {
    className: `admin-button${quiet ? " admin-button--quiet" : ""}`,
    attrs: { type: "button", disabled },
    dataset: { marketAction: action },
    children: [icon ? AdminIcon({ name: icon, size: 17 }) : null, label],
  });
  button.addEventListener("click", onClick);
  return button;
}
