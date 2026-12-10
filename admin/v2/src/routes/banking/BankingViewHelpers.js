import { AdminIcon } from "../../components/index.js";
import { createElement } from "../../components/dom.js";

const postedBalanceFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 18 });

export function titleCase(value, fallback = "Not available") {
  const text = String(value || "").trim();
  return text
    ? text.replace(/[_-]+/g, " ").replace(/\b\p{L}/gu, (letter) => letter.toUpperCase())
    : fallback;
}

export function displayNumber(value) {
  return Number.isFinite(Number(value)) ? Number(value).toLocaleString(undefined) : "—";
}

export function displayAmount(value, currencyCode, { signed = false } = {}) {
  if (!Number.isFinite(Number(value))) return "—";
  const number = Number(value);
  const amount = Math.abs(number).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const sign = signed ? (number > 0 ? "+" : number < 0 ? "−" : "") : (number < 0 ? "−" : "");
  const code = String(currencyCode || "").trim().toUpperCase();
  return `${sign}${amount}${code ? ` ${code}` : ""}`;
}

function displayPostedDecimal(value, currencyCode) {
  const negative = value.startsWith("-");
  const magnitude = negative ? value.slice(1) : value;
  return `${negative ? "−" : ""}${postedBalanceFormat.format(magnitude)}${currencyCode ? ` ${currencyCode}` : ""}`;
}

export function displayPostedBalance(account) {
  const { balance, currencyCode, postedBalanceDecimal } = account;
  if (postedBalanceDecimal === undefined && balance !== null) return displayAmount(balance, currencyCode);
  return postedBalanceDecimal ? displayPostedDecimal(postedBalanceDecimal, currencyCode) : `${currencyCode ? `${currencyCode} · ` : ""}Unavailable`;
}

function correctionCents(value) {
  const match = /^(-?)(\d{1,20})(?:\.(\d{1,2})0*)?$/u.exec(String(value));
  if (!match) return null;
  const [, sign, whole, fraction = ""] = match;
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  return sign ? -cents : cents;
}

export function correctionBalanceDetail(account, amount) {
  const value = account.postedBalanceDecimal === undefined ? account.balance : account.postedBalanceDecimal;
  if (value === null || value === undefined) return "";
  const current = displayPostedBalance(account);
  const currentCents = correctionCents(value);
  const deltaCents = correctionCents(amount);
  if (currentCents === null || deltaCents === null) return `Current posted balance ${current}`;
  const nextCents = currentCents + deltaCents;
  const negative = nextCents < 0n;
  const magnitude = negative ? -nextCents : nextCents;
  if (magnitude >= 10n ** 22n) return `Current posted balance ${current}`;
  const next = `${negative ? "-" : ""}${magnitude / 100n}.${String(magnitude % 100n).padStart(2, "0")}`;
  return `${current} → ${displayPostedDecimal(next, account.currencyCode)}`;
}

export function displayDate(value) {
  const timestamp = Date.parse(String(value || ""));
  if (!Number.isFinite(timestamp)) return "Not available";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

export function button({ label, icon, quiet = false, onClick, disabled = false, disabledReason = "", action }) {
  const element = createElement("button", {
    className: `admin-button${quiet ? " admin-button--quiet" : ""}`,
    attrs: { type: "button", disabled, title: disabled && disabledReason ? disabledReason : null },
    dataset: { bankingAction: action },
    children: [icon ? AdminIcon({ name: icon, size: 17 }) : null, label],
  });
  element.addEventListener("click", onClick);
  return element;
}

export function capabilityNote() {
  return createElement("aside", {
    className: "admin-banking-route__contract-note",
    attrs: { "aria-label": "Banking teacher note" },
    children: [
      AdminIcon({ name: "info", size: 18 }),
      createElement("p", {
        text: "Posted balances show ledger totals. Holds can reduce the amount available to spend. Teacher corrections change an existing balance and are recorded in Activity History.",
      }),
    ],
  });
}
