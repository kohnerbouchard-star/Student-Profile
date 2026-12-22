import { isEndpointEnabled } from "../../api/capabilities.js";
import { formatMoneyToTwoDecimals } from "../banking/fx-decimal-display.js";
import { reportedMarketStatus } from "./reported-market-status.js";

export const ACCOUNT_KEY = /^bac_[0-9a-f]{32}$/;

export function roundStock(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10_000) / 10_000;
}

export function listingCurrencyForAsset(state, asset) {
  const country = state?.countries?.find((entry) => entry.id === asset?.countryId);
  return String(asset?.listingCurrencyCode || country?.currencyCode || state?.session?.currencyCode || "ECO").toUpperCase();
}

export function assetForForm(state, form) {
  const ticker = String(form.elements.namedItem("ticker")?.value || "").trim().toUpperCase();
  return state?.market?.assets?.find((asset) => String(asset.symbol || "").toUpperCase() === ticker) || null;
}

export function setReviewValue(form, name, value) {
  const input = form.elements.namedItem(name);
  if (input && "value" in input) input.value = String(value);
}

export function readBuyAllocations(form) {
  const allocations = [];
  for (let index = 1; index <= 3; index += 1) {
    const sourceAccountKey = String(form.elements.namedItem(`sourceAccountKey${index}`)?.value || "").trim().toLowerCase();
    const targetAmountValue = form.elements.namedItem(`targetAmount${index}`)?.value;
    if (!sourceAccountKey && !String(targetAmountValue || "").trim()) continue;
    allocations.push({ sourceAccountKey, targetAmount: Number(targetAmountValue) });
  }
  return allocations;
}

export function updateBuySummary(state, form, config) {
  const asset = assetForForm(state, form);
  if (!asset) return;
  const code = listingCurrencyForAsset(state, asset);
  const quantity = Math.max(0, Number(form.elements.namedItem("quantity")?.value) || 0);
  const estimate = roundStock(quantity * Number(asset.price || 0));
  const allocations = readBuyAllocations(form);
  const funded = roundStock(allocations.reduce((sum, row) => sum + (Number.isFinite(row.targetAmount) ? row.targetAmount : 0), 0));
  const remaining = roundStock(Math.max(estimate - funded, 0));
  form.querySelector("[data-player-market-estimated-total]")?.replaceChildren(document.createTextNode(formatMoneyToTwoDecimals(estimate, code)));
  form.querySelector("[data-player-market-funded-total]")?.replaceChildren(document.createTextNode(formatMoneyToTwoDecimals(funded, code)));
  form.querySelector("[data-player-market-remaining-total]")?.replaceChildren(document.createTextNode(formatMoneyToTwoDecimals(remaining, code)));
  const submit = form.querySelector('button[type="submit"]');
  const fundingValid = allocations.length >= 1 && allocations.length <= 3
    && allocations.every((row) => ACCOUNT_KEY.test(row.sourceAccountKey) && Number.isFinite(row.targetAmount) && row.targetAmount > 0);
  if (submit && submit.getAttribute("aria-busy") !== "true") {
    submit.disabled = !(isEndpointEnabled(state?.capabilities, "marketOrder") && reportedMarketStatus(state, config) === "OPEN"
      && fundingValid && estimate > 0 && Math.abs(funded - estimate) < 0.00001);
  }
}

export function updateSellSummary(state, form) {
  const asset = assetForForm(state, form);
  if (!asset) return;
  const code = listingCurrencyForAsset(state, asset);
  const quantity = Math.max(0, Number(form.elements.namedItem("quantity")?.value) || 0);
  const estimate = roundStock(quantity * Number(asset.price || 0));
  form.querySelector("[data-player-market-sell-proceeds]")?.replaceChildren(document.createTextNode(formatMoneyToTwoDecimals(estimate, code)));
}

export function updateAccountBalances(form) {
  for (const balance of form.querySelectorAll("[data-player-market-account-value]")) {
    const select = balance.previousElementSibling;
    const text = select?.value ? `Available: ${select.selectedOptions[0]?.text || ""}` : "";
    if (balance.textContent !== text) balance.textContent = text;
    balance.hidden = !text;
  }
}

export function updateMarketOrderEstimates(page, state, config) {
  for (const form of page.querySelectorAll("[data-player-market-order-form]")) {
    updateAccountBalances(form);
    const submit = form.querySelector('button[type="submit"]');
    const asset = assetForForm(state, form);
    if (submit?.getAttribute("aria-busy") === "true" || !asset) continue;
    setReviewValue(form, "expectedPrice", asset.price);
    setReviewValue(form, "expectedTickIndex", state.market.tickIndex || 0);
    if (form.dataset.playerMarketOrderForm === "buy-quote") updateBuySummary(state, form, config);
    else updateSellSummary(state, form);
  }
}
