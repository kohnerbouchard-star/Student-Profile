import { isEndpointEnabled } from "../../api/capabilities.js";
import { isResourceUnavailable } from "../../api/resource-status.js";
import { ApiRequestError } from "../../api/errors.js";
import { normalizeWritePayload } from "../../api/payload-normalizer.js";
import { marketPositionForAsset } from "../../api/portfolio-market-holdings.js";
import { formatBankingCurrency, formatFxCurrency } from "../banking/fx-decimal-display.js";
import { roundStock } from "./market-buy-review.js";
import { decimalUnits, exactTradeTerms, matchesExactTradeSettlement, tradeGrossDecimal } from "./market-trade-terms.js";
import { reportedMarketStatus } from "./reported-market-status.js";

const SETTLEMENT_KEY = /^btx_[0-9a-f]{32}$/u;

export function exactSellTerms(data, asset, quantity) {
  return exactTradeTerms(data, asset, quantity, "sale");
}

export function exactSellDraft(terms, raw) {
  if (terms.issue) throw new Error(terms.issue);
  return normalizeWritePayload("marketOrder", {
    action: "settle_sell",
    ticker: raw.ticker,
    quantity: raw.quantity,
    expectedTickIndex: raw.expectedTickIndex,
    expectedPriceDecimal: terms.priceDecimal,
    destinationAccountKey: raw.destinationAccountKey,
  });
}

export function numericSellGross(state, currencyCode, quantity, price) {
  const currencies = state?.bankingFx?.currencies;
  const minorUnit = Array.isArray(currencies) ? currencies.find((row) => row?.currencyCode === currencyCode)?.minorUnit : undefined;
  const shares = decimalUnits(String(quantity));
  const unitPrice = decimalUnits(String(price));
  if (shares === null || unitPrice === null || !Number.isSafeInteger(minorUnit) || minorUnit < 0 || minorUnit > 18) {
    return roundStock(quantity * price);
  }
  return Number(tradeGrossDecimal(shares, unitPrice, minorUnit));
}

export function updateSellSummary(state, form, asset, currencyCode, config) {
  const submit = form.querySelector('button[type="submit"]');
  if (isResourceUnavailable(state, "portfolio")) {
    if (submit) submit.disabled = true;
    return;
  }
  const quantity = form.elements.namedItem("quantity")?.value;
  const exact = exactSellTerms(state, asset, quantity);
  const estimate = exact
    ? formatFxCurrency(exact.grossDecimal, exact.currencyCode, exact.minorUnit)
    : formatBankingCurrency(numericSellGross(state, currencyCode, Math.max(0, Number(quantity) || 0), asset.price || 0), currencyCode);
  form.querySelector("[data-player-market-sell-proceeds]")?.replaceChildren(document.createTextNode(estimate));
  if (!exact) return;

  const owned = marketPositionForAsset(state?.portfolio, asset).owned;
  const destination = form.elements.namedItem("destinationAccountKey");
  const status = form.querySelector("[data-player-market-sell-issue]");
  if (status) {
    status.textContent = owned > 0 ? exact.issue || "" : "";
    status.hidden = !status.textContent;
  }
  if (submit && submit.getAttribute("aria-busy") !== "true") {
    submit.disabled = !(owned > 0 && !exact.issue && destination?.options.length > 1
      && isEndpointEnabled(state?.capabilities, "marketOrder") && reportedMarketStatus(state, config) === "OPEN");
  }
}

function matchingSale(result, payload) {
  const receipt = result?.settlement;
  return result?.ok === true && result.action === "settle_sell"
    && receipt?.destinationAccountKey === payload.destinationAccountKey
    && typeof receipt.settlementTransactionKey === "string"
    && SETTLEMENT_KEY.exec(receipt.settlementTransactionKey)?.[0] === receipt.settlementTransactionKey;
}

function unverifiedSale() {
  throw new ApiRequestError("We couldn’t verify the receipt for this trade.", {
    status: 502, code: "STOCK_TRADE_EVIDENCE_UNCONFIRMED", endpointKey: "marketOrder",
  });
}

export function requireExactSellResult(result, { payload, terms }) {
  if (!matchingSale(result, payload) || !matchesExactTradeSettlement(result.settlement, payload, terms)) unverifiedSale();
}

// A numeric listing can still receive a receipt with decimal fields. If present
// those fields must agree even where adjacent prices round to the same Number.
function numericAmount(receipt, key, expected) {
  const amount = receipt[key];
  if (!Number.isFinite(amount) || amount < 0 || amount !== expected) return false;
  const field = key + "Decimal";
  if (!Object.hasOwn(receipt, field)) return true;
  const exact = decimalUnits(receipt[field]);
  return exact !== null && exact === decimalUnits(String(expected));
}

export function requireNumericSellResult(result, { payload, currencyCode, estimatedGross }) {
  const receipt = result?.settlement;
  // Match the numeric buy flow when the response has no receipt at all.
  if (!receipt) throw new ApiRequestError("We couldn’t verify the receipt for this trade.", {
    code: "INVALID_RESPONSE", endpointKey: "marketOrder",
  });
  if (matchingSale(result, payload) && receipt.ticker === payload.ticker
    && receipt.listingCurrencyCode === currencyCode && receipt.priceTickIndex === payload.expectedTickIndex
    && numericAmount(receipt, "quantity", payload.quantity)
    && numericAmount(receipt, "executionPrice", payload.expectedPrice)
    && estimatedGross > 0 && numericAmount(receipt, "grossValue", estimatedGross)
    && numericAmount(receipt, "holdingQuantityAfter", receipt.holdingQuantityAfter)
    && numericAmount(receipt, "averageCostAfter", receipt.averageCostAfter)
    && typeof receipt.filledAt === "string" && Number.isFinite(Date.parse(receipt.filledAt))
    && typeof receipt.alreadyCompleted === "boolean") return;
  unverifiedSale();
}
