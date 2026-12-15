import { clearFormError, firstInvalidPlayerField, showFormError } from "../../components/controls.js";
import { reportedMarketStatus } from "./reported-market-status.js";
import { renderMarketOrderDialogView } from "./market-order-dialog-view.js";
import { createMarketReceiptLifecycle } from "./market-receipt-lifecycle.js";
import { selectedMarketListing } from "./selected-market-history.js";
import { marketShareQuantityLabel } from "./market-values.js";
import { buyReviewIntent, exactBuyDraft, exactBuyTerms, numericBuyIsFunded, requireExactBuyResult, requireNumericBuyResult, roundStock, updateBuySummary } from "./market-buy-review.js";
import { exactSellDraft, exactSellTerms, numericSellGross, requireExactSellResult, requireNumericSellResult, updateSellSummary } from "./market-sell-review.js";
import { assertBusinessShareQuantity, businessShareListing } from "./business-share-view.js";
import { PlayerApi } from "../../api/player-api.js";
import { ApiConnectionPendingError } from "../../api/errors.js";
import { normalizeWritePayload } from "../../api/payload-normalizer.js";
import { isResourceUnavailable } from "../../api/resource-status.js";
import { marketPositionForAsset } from "../../api/portfolio-market-holdings.js";
import { isEndpointEnabled, isRouteEnabled } from "../../api/capabilities.js";
import { escapeHtml, formatNumber } from "../../core/format.js";
import { focusableElements, focusFirstInteractive, setButtonProcessing } from "../../core/dom.js";

const ACCOUNT_KEY = /^bac_[0-9a-f]{32}$/;
const TRADE_REFUSAL_MESSAGES = new Map([
  ["stale_stock_price", "The price changed. Close this review and check the new price."],
  ["stale_stock_tick", "The market updated. Close this review and check the current terms."],
  ["stock_quote_expired", "This buy quote expired. Close it to get a new quote."],
  ["stock_market_closed", "The market closed before your order was accepted."],
  ["insufficient_cash", "There isn’t enough available in the selected accounts for this purchase."],
  ["insufficient_shares", "You don’t have enough shares available for this sale."],
  ["stock_destination_account_invalid", "This account can’t receive the sale proceeds. Choose another eligible checking account."],
  ["stock_market_liquidity_insufficient", "The market can’t fill this order right now."],
]);

function safeMessage(error, fallback) {
  if (error instanceof ApiConnectionPendingError) return "Trading is unavailable until you reconnect.";
  return String(error?.message || fallback || "We couldn’t prepare this order.");
}

function dispatchInvalidSession(error, config, runtime = globalThis) {
  if (Number(error?.status) !== 401) return false;
  const detail = Object.freeze({
    reason: "invalid_player_session",
    terminal: "player",
    status: 401,
    code: String(error?.code || "SESSION_INVALID"),
    requestId: String(error?.requestId || ""),
  });
  try { config.onSessionInvalid?.(detail); } catch {}
  runtime.dispatchEvent?.(new runtime.CustomEvent(String(config.sessionInvalidEvent || "econovaria:player-session-invalid"), { detail }));
  return true;
}

function orderModalElement(mount) {
  return mount.querySelector('[data-player-market-order-dialog]')?.closest(".player-terminal-modal-backdrop") || null;
}

function isoLabel(value) {
  const timestamp = Date.parse(String(value || ""));
  return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : "Unavailable";
}

function listingCurrency(transaction) {
  return String(
    transaction.quote?.listingCurrencyCode ||
    transaction.settlement?.listingCurrencyCode ||
    transaction.currencyCode ||
    "ECO"
  ).toUpperCase();
}

function orderLabel(transaction) {
  return `${transaction.side === "sell" ? "Sell" : "Buy"} ${formatNumber(transaction.quantity, 4)} ${transaction.asset?.symbol || transaction.ticker || "Stock"}`;
}

export function renderMarketOrderDialog(transaction) {
  return renderMarketOrderDialogView(transaction, {
    listingCurrency, roundStock, orderLabel, isoLabel,
  });
}

function stateCheckingAccounts(terminal) {
  const balances = terminal.getState()?.data?.bankingFx?.balances;
  return (Array.isArray(balances) ? balances : []).filter((row) => row?.accountKind === "checking" && ACCOUNT_KEY.test(String(row.accountKey || "")));
}

function listingCurrencyForAsset(state, asset) {
  const country = state?.countries?.find((entry) => entry.id === asset?.countryId);
  return String(asset?.listingCurrencyCode || country?.currencyCode || state?.session?.currencyCode || "ECO").toUpperCase();
}

function assetForForm(state, form) {
  const ticker = String(form.elements.namedItem("ticker")?.value || "").trim().toUpperCase();
  const asset = state?.market?.assets?.find((row) => String(row.symbol || "").toUpperCase() === ticker);
  const listing = selectedMarketListing(state, asset);
  return listing ? { ...asset, ...listing } : asset;
}

function rawFormPayload(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function setReviewValue(form, name, value) {
  const input = form.elements.namedItem(name);
  if (input && "value" in input) input.value = String(value);
}

async function readAuthoritativeTradeReview(api, config, asset, form, exact = false) {
  const ticker = String(asset?.symbol || "").trim().toUpperCase();
  if (!ticker) throw new Error("The selected Stock is unavailable.");
  api.setSession(config);
  api.invalidateResources(["marketAsset"]);
  const detail = await api.request("marketAsset", {
    params: { assetId: ticker, ...(exact ? { projection: "trade-review" } : {}) },
    force: true,
  });
  const reviewed = detail?.asset || (Array.isArray(detail?.assets)
    ? detail.assets.find((candidate) => String(candidate?.symbol || candidate?.ticker || "").trim().toUpperCase() === ticker)
    : null);
  const expectedPrice = exact ? undefined : Number(reviewed?.currentPrice ?? reviewed?.price);
  const expectedTickIndex = exact ? detail?.tickIndex : Number(detail?.tickIndex);
  if (
    String(reviewed?.ticker || reviewed?.symbol || reviewed?.assetId || "").trim().toUpperCase() !== ticker ||
    (exact && reviewed?.assetId !== asset.id) ||
    (!exact && (!Number.isFinite(expectedPrice) || expectedPrice <= 0)) ||
    !Number.isSafeInteger(expectedTickIndex) || expectedTickIndex < 0
  ) throw new Error("We couldn’t read the current share price. Refresh Market data before reviewing this order.");
  if (!exact) setReviewValue(form, "expectedPrice", expectedPrice);
  setReviewValue(form, "expectedTickIndex", expectedTickIndex);
  return {
    asset: {
      ...asset, commonEquity: businessShareListing(reviewed.commonEquity),
      listingCurrencyCode: exact ? reviewed.listingCurrencyCode : reviewed.listingCurrencyCode || asset.listingCurrencyCode,
      ...(exact ? { currentPriceDecimal: reviewed.currentPriceDecimal } : { price: expectedPrice }),
    },
    expectedPrice,
    expectedTickIndex,
  };
}

function updateOrderSummary(state, form, config, asset = assetForForm(state, form)) {
  if (!asset) return;
  const code = listingCurrencyForAsset(state, asset);
  if (form.dataset.playerMarketOrderForm === "buy-quote") updateBuySummary(state, form, config, asset, code);
  else updateSellSummary(state, form, asset, code, config);
}

export function updateMarketOrderEstimates(page, state, config) {
  for (const form of page.querySelectorAll("[data-player-market-order-form]")) {
    const submit = form.querySelector('button[type="submit"]');
    const asset = assetForForm(state, form);
    if (submit?.getAttribute("aria-busy") === "true" || !asset) continue;
    setReviewValue(form, "expectedPrice", asset.price);
    setReviewValue(form, "expectedTickIndex", state.market.tickIndex || 0);
    updateOrderSummary(state, form, config, asset);
  }
}

export function installMarketOrderFlow({ mount, terminal, config }) {
  if (!(mount instanceof HTMLElement)) return { destroy() {} };
  if (!terminal || typeof terminal.getState !== "function") throw new TypeError("The Market order flow requires an active Player terminal.");

  const api = new PlayerApi(config);
  let transaction = null;
  let opener = null;
  let pending = false;
  let destroyed = false;
  const receipts = createMarketReceiptLifecycle({ mount, terminal, onResume: renderTransaction, onRetire: () => closeModal({ restoreFocus: false }) });

  function restoreApplication() {
    const root = mount.querySelector(".player-terminal-app-root");
    if (root) { root.inert = false; root.removeAttribute("aria-hidden"); }
  }

  function closeModal({ restoreFocus = true, dismiss = false } = {}) {
    orderModalElement(mount)?.remove();
    restoreApplication();
    if (dismiss && pending && transaction) return receipts.minimize(orderLabel(transaction));
    receipts.clear();
    const fallback = transaction?.side === "sell" ? "sell-review" : "buy-quote";
    const focusTarget = opener?.isConnected ? opener
      : mount.querySelector(`form[data-player-market-order-form="${fallback}"] button[type="submit"]`);
    if (restoreFocus) {
      if (focusTarget?.disabled) mount.querySelector('[data-page="market"] [data-player-action="refresh-data"]')?.focus();
      else focusTarget?.focus?.({ preventScroll: true });
    }
    opener = null;
    transaction = null;
  }

  function renderTransaction() {
    if (destroyed || !transaction || receipts.presentIfMinimized(transaction)) return;
    orderModalElement(mount)?.remove();
    const template = document.createElement("template");
    template.innerHTML = renderMarketOrderDialog(transaction).trim();
    const modal = template.content.firstElementChild;
    if (!modal) return;
    mount.append(modal);
    receipts.retain(modal);
    const root = mount.querySelector(".player-terminal-app-root");
    if (root) { root.inert = true; root.setAttribute("aria-hidden", "true"); }
    const outcome = modal.querySelector("[data-player-market-order-outcome]");
    if (outcome) outcome.focus({ preventScroll: true });
    else focusFirstInteractive(modal);
  }

  async function refreshTradeResources() {
    if (typeof terminal.refreshResources === "function") {
      const result = await terminal.refreshResources(["dashboard", "market", "portfolio", "banking", "bankingFx"]);
      return Boolean(result) && !Object.values(result.errors || {}).some(Boolean);
    }
    if (typeof terminal.refresh !== "function") return false;
    await terminal.refresh();
    return true;
  }

  function refreshSingleLineBuyFunding(payload, reviewedPrice, fresh) {
    if (payload.allocations.length !== 1 || (!fresh && !numericBuyIsFunded(payload))) return false;
    const forms = [...mount.querySelectorAll('form[data-player-market-order-form="buy-quote"]')];
    const refreshedForm = forms.find((candidate) => candidate.offsetParent !== null) || forms[0] || null;
    if (refreshedForm?.elements.namedItem("ticker")?.value !== payload.ticker) return false;
    const draft = rawFormPayload(refreshedForm);
    if (Number(draft.quantity) !== payload.quantity || draft.sourceAccountKey1 !== payload.allocations[0].sourceAccountKey
      || draft.targetAmount2 || draft.targetAmount3 || draft.sourceAccountKey2 || draft.sourceAccountKey3) return false;
    if (fresh ? draft.targetAmount1 !== payload.allocations[0].targetAmountDecimal
      : Number(draft.targetAmount1) !== payload.allocations[0].targetAmount) return false;
    if (fresh) setReviewValue(refreshedForm, "targetAmount1", fresh.grossDecimal);
    else setReviewValue(refreshedForm, "targetAmount1", roundStock(payload.quantity * reviewedPrice));
    refreshedForm.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }

  function marketOpenForReview(data) {
    const status = reportedMarketStatus(data, config);
    if (status === "OPEN") return true;
    if (status === "CLOSED") terminal.showToast?.("The Stock market is closed.", "red");
    else terminal.showToast?.("Market status unavailable. Refresh before starting a trade review.", "amber");
    return false;
  }

  function validateControls(form) {
    const field = firstInvalidPlayerField(form);
    if (!field) {
      clearFormError(form);
      return true;
    }
    const fractionalShares = field.name === "quantity" && field.step === "1"
      && Number.isFinite(field.valueAsNumber) && !Number.isInteger(field.valueAsNumber);
    const message = fractionalShares ? "Enter a quantity in whole shares." : field.validationMessage;
    showFormError(form, message || "Check this field before reviewing the order.", field);
    field.focus();
    return false;
  }

  async function createBuyQuote(form) {
    if (pending || transaction || destroyed) return;
    const state = terminal.getState();
    if (!isRouteEnabled(state.data?.capabilities, "market") || !isEndpointEnabled(state.data?.capabilities, "marketOrder")) return;
    if (!marketOpenForReview(state.data)) return;
    if (!validateControls(form)) return;
    const asset = assetForForm(state.data, form);
    if (!asset) return;
    const raw = rawFormPayload(form);
    const terms = exactBuyTerms(state.data, asset, raw.quantity);
    let payload;
    try { payload = terms ? exactBuyDraft(terms, raw) : normalizeWritePayload("marketOrder", raw); }
    catch (error) { terminal.showToast?.(safeMessage(error, "Check the funding split."), "red"); return; }
    const canonicalAccounts = new Map(stateCheckingAccounts(terminal).map((row) => [String(row.accountKey).toLowerCase(), row]));
    if (payload.allocations.some((row) => !canonicalAccounts.has(row.sourceAccountKey))) {
      terminal.showToast?.("Choose an eligible checking account for each payment.", "red");
      return;
    }
    opener = form.querySelector('button[type="submit"]');
    const restore = setButtonProcessing(opener, "Reviewing price");
    pending = true;
    const active = receipts.begin();
    try {
      const review = await readAuthoritativeTradeReview(api, config, asset, form, Boolean(terms));
      if (!active() || !form.isConnected) return;
      assertBusinessShareQuantity(review.asset, payload.quantity);
      const fresh = terms && exactBuyTerms(state.data, review.asset, payload.quantity);
      if (terms && (fresh?.issue || fresh?.currencyCode !== terms.currencyCode)) throw new Error(fresh?.issue || "The listing currency changed. Refresh Market data before reviewing your purchase.");
      if (terms ? fresh.priceDecimal !== terms.priceDecimal : roundStock(review.expectedPrice) !== roundStock(payload.expectedPrice)) {
        try {
          const refreshed = await refreshTradeResources();
          if (refreshed && active()) refreshSingleLineBuyFunding(payload, review.expectedPrice, fresh);
        } catch {}
        if (active()) terminal.showToast?.("The share price changed. Check the latest price and your payments before requesting another quote.", "amber");
        return;
      }
      payload = {
        ...payload,
        ...(terms ? {} : { expectedPrice: review.expectedPrice }),
        expectedTickIndex: review.expectedTickIndex,
      };
      if (!terms && !numericBuyIsFunded(payload)) {
        terminal.showToast?.("Your payments must add up to the trade total.", "red");
        return;
      }
      const buyReview = buyReviewIntent(payload, canonicalAccounts, listingCurrencyForAsset(state.data, review.asset), terms);
      const validateBuy = terms ? requireExactBuyResult : requireNumericBuyResult;
      const operation = await api.execute("marketOrder", payload, {}, {
        validateResult: (result) => validateBuy(result, buyReview),
      });
      if (!active() || !form.isConnected) return;
      const quote = structuredClone(operation.result.quote);
      transaction = { stage: "buy-quote", side: "buy", asset: review.asset, quantity: payload.quantity, expectedTickIndex: review.expectedTickIndex, currencyCode: quote.listingCurrencyCode, quote, buyReview, exactBuy: terms && buyReview, allocations: payload.allocations, error: "" };
      renderTransaction();
    } catch (error) {
      if (!active()) return;
      if (dispatchInvalidSession(error, config)) return;
      if (["stale_stock_tick", "stale_stock_price"].includes(String(error?.code || ""))) {
        try { await refreshTradeResources(); } catch {}
        if (active()) terminal.showToast?.("The market changed during review. Check the price and your payments before trying again.", "amber");
      } else terminal.showToast?.(safeMessage(error, "The exact Stock quote could not be created."), "red");
    } finally { restore(); pending = false; }
  }

  async function prepareSell(form) {
    if (pending || transaction || destroyed) return;
    const state = terminal.getState();
    if (!isRouteEnabled(state.data?.capabilities, "market") || !isEndpointEnabled(state.data?.capabilities, "marketOrder")) return;
    if (isResourceUnavailable(state.data, "portfolio")) return;
    if (!marketOpenForReview(state.data)) return;
    if (!validateControls(form)) return;
    const asset = assetForForm(state.data, form);
    if (!asset) return;
    const raw = rawFormPayload(form);
    const terms = exactSellTerms(state.data, asset, raw.quantity);
    let payload;
    try { payload = terms ? exactSellDraft(terms, raw) : normalizeWritePayload("marketOrder", raw); }
    catch (error) { terminal.showToast?.(safeMessage(error, "Check the sale details."), "red"); return; }
    const destinationAccount = stateCheckingAccounts(terminal).find((row) => String(row.accountKey).toLowerCase() === payload.destinationAccountKey);
    if (!destinationAccount) { terminal.showToast?.("Choose an eligible checking account to receive the proceeds.", "red"); return; }
    const listingCurrencyCode = listingCurrencyForAsset(state.data, asset);
    if (String(destinationAccount.currencyCode || "").toUpperCase() !== listingCurrencyCode) {
      terminal.showToast?.(`Choose an active ${listingCurrencyCode} Checking account for proceeds.`, "red");
      return;
    }
    const owned = marketPositionForAsset(state.data?.portfolio, asset).owned;
    if (payload.quantity > owned) { terminal.showToast?.(`You currently own ${marketShareQuantityLabel(owned)}.`, "red"); return; }
    opener = form.querySelector('button[type="submit"]');
    const restore = setButtonProcessing(opener, "Reviewing price");
    pending = true;
    const active = receipts.begin();
    try {
      const review = await readAuthoritativeTradeReview(api, config, asset, form, Boolean(terms));
      if (!active() || !form.isConnected) return;
      assertBusinessShareQuantity(review.asset, payload.quantity);
      if (review.asset.listingCurrencyCode !== listingCurrencyCode) {
        throw new Error("The listing currency changed. Refresh Market data before reviewing a sale.");
      }
      if (terms) {
        const fresh = exactSellTerms(state.data, review.asset, raw.quantity);
        if (fresh.issue) throw new Error(fresh.issue);
        if (fresh.priceDecimal !== terms.priceDecimal) {
          try { await refreshTradeResources(); } catch {}
          if (active()) terminal.showToast?.("The share price changed. Check the latest price before reviewing your sale again.", "amber");
          return;
        }
      }
      payload = Object.freeze({ ...payload, ...(terms ? {} : { expectedPrice: review.expectedPrice }), expectedTickIndex: review.expectedTickIndex });
      const exactSell = terms && Object.freeze({ terms: Object.freeze(terms), payload });
      transaction = { stage: "sell-review", side: "sell", asset: review.asset, ticker: payload.ticker, quantity: payload.quantity,
        expectedPrice: review.expectedPrice, expectedTickIndex: review.expectedTickIndex,
        estimatedGross: exactSell ? undefined : numericSellGross(state.data, listingCurrencyCode, payload.quantity, review.expectedPrice),
        currencyCode: listingCurrencyCode, destinationAccount, payload, exactSell, error: "" };
      renderTransaction();
    } catch (error) {
      if (active() && !dispatchInvalidSession(error, config)) terminal.showToast?.(safeMessage(error, "The Stock sale review could not be refreshed."), "red");
    } finally { restore(); pending = false; }
  }

  async function confirmOrder(button) {
    if (!transaction || pending || !["buy-quote", "sell-review"].includes(transaction.stage)) return;
    if (transaction.confirmation && !transaction.retrySameOrder) return;
    if (transaction.stage === "buy-quote" && Date.parse(transaction.quote.expiresAt) <= Date.now()) {
      if (transaction.confirmation !== "unconfirmed") transaction = { ...transaction, error: "This buy quote expired. Close it to get a new quote." };
      renderTransaction();
      return;
    }
    receipts.submitting(button);
    const restore = setButtonProcessing(button, "Confirming trade");
    pending = true;
    const active = receipts.begin();
    const retry = transaction.confirmation === "unconfirmed";
    const report = transaction.report ??= receipts.trackSettlement();
    let payload;
    try {
      api.setSession(config);
      payload = transaction.stage === "buy-quote"
        ? normalizeWritePayload("marketOrder", { action: "settle_buy_quote", quoteKey: transaction.quote.quoteKey })
        : transaction.payload;
      if (retry && api.retainedWriteState("marketOrder", payload) !== "retryable") {
        throw new Error("The original trade can no longer be retried.");
      }
      const { buyReview, exactBuy, exactSell, quote, currencyCode, estimatedGross } = transaction;
      const operation = await api.execute("marketOrder", payload, {}, {
        inlineRecovery: true,
        marketPriceReview: transaction.confirmation ? undefined : () => active() && Boolean(orderModalElement(mount)),
        validateResult: exactBuy ? (result) => requireExactBuyResult(result, exactBuy, quote)
          : buyReview ? (result) => requireNumericBuyResult(result, buyReview, quote)
          : exactSell ? (result) => requireExactSellResult(result, exactSell)
          : (result) => requireNumericSellResult(result, { payload, currencyCode, estimatedGross }),
      });
      const settlement = operation.result?.settlement;
      if (!settlement) throw new Error("The Stock settlement response was invalid.");
      report("confirmed");
      if (!active()) return;
      transaction = { ...transaction, stage: "receipt", settlement, error: "", refreshWarning: "" };
    } catch (error) {
      const refusal = retry || Number(error?.status) !== 409
        ? undefined : TRADE_REFUSAL_MESSAGES.get(String(error?.code || "").toLowerCase());
      if (!refusal && Number(error?.status) !== 401) report("unconfirmed");
      if (!active()) return;
      if (dispatchInvalidSession(error, config)) return;
      const requestReference = refusal && /^ptr_[a-z0-9_-]{1,96}$/iu.test(error?.requestId || "") ? error.requestId : "";
      const retrySameOrder = !refusal && payload && api.retainedWriteState("marketOrder", payload) === "retryable";
      transaction = { ...transaction, confirmation: refusal ? "rejected" : "unconfirmed", retrySameOrder, requestReference,
        error: refusal || "We couldn’t confirm this trade. Check your holdings and checking activity before placing another order." };
      renderTransaction();
      return;
    } finally { restore(); pending = false; }
    renderTransaction();
    await receipts.refreshAfterSettlement(transaction, active, refreshTradeResources);
  }

  function handleSubmit(event) {
    const form = event.target.closest?.("[data-player-market-order-form]");
    if (!form) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (receipts.focusNotice()) return;
    if (form.dataset.playerMarketOrderForm === "buy-quote") void createBuyQuote(form);
    else if (form.dataset.playerMarketOrderForm === "sell-review") void prepareSell(form);
  }

  function handleInput(event) {
    const form = event.target.closest?.("[data-player-market-order-form]");
    if (!form) return;
    clearFormError(form);
    const state = terminal.getState()?.data;
    updateOrderSummary(state, form, config);
  }

  function handleClick(event) {
    const backdrop = event.target.closest?.(".player-terminal-modal-backdrop");
    const dialog = backdrop?.querySelector?.("[data-player-market-order-dialog]");
    if (!dialog) return;
    event.stopImmediatePropagation();
    const close = event.target === backdrop || event.target.closest("[data-player-market-order-close]");
    const route = event.target.closest("[data-route]")?.dataset.route;
    const confirm = event.target.closest("[data-player-market-order-confirm]");
    if (!close && !route && !confirm) return;
    event.preventDefault();
    if (close) closeModal({ dismiss: true });
    else if (route) { closeModal({ restoreFocus: false }); terminal.navigate?.(route); }
    else void confirmOrder(confirm);
  }

  function handleKeyDown(event) {
    const modal = orderModalElement(mount);
    if (!modal) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); closeModal({ dismiss: true }); return; }
    if (event.key !== "Tab") {
      const details = mount.ownerDocument.activeElement;
      if (event.target !== details || !details?.matches("[data-player-market-order-details]")
        || !modal.contains(details) || event.altKey || event.ctrlKey || event.metaKey) return;

      // Keep scrolling in the focused details even when they are already at an edge.
      const { scrollTop, scrollHeight, clientHeight } = details;
      const line = 40;
      const page = Math.max(line, clientHeight - line);
      const positions = {
        Home: 0,
        End: scrollHeight,
        ArrowUp: scrollTop - line,
        ArrowDown: scrollTop + line,
        PageUp: scrollTop - page,
        PageDown: scrollTop + page,
        " ": scrollTop + (event.shiftKey ? -page : page),
      };
      if (!Object.hasOwn(positions, event.key)) return;
      event.preventDefault();
      details.scrollTop = positions[event.key];
      return;
    }
    const focusables = focusableElements(modal);
    if (!focusables.length) return;
    const current = focusables.indexOf(document.activeElement);
    const next = event.shiftKey
      ? (current <= 0 ? focusables.length - 1 : current - 1)
      : (current + 1) % focusables.length;
    event.preventDefault();
    focusables[next].focus();
  }

  mount.addEventListener("submit", handleSubmit, true);
  mount.addEventListener("input", handleInput, true);
  mount.addEventListener("change", handleInput, true);
  mount.addEventListener("click", handleClick, true);
  mount.addEventListener("keydown", handleKeyDown, true);
  return { destroy() { destroyed = true; receipts.destroy(); closeModal({ restoreFocus: false }); mount.removeEventListener("submit", handleSubmit, true); mount.removeEventListener("input", handleInput, true); mount.removeEventListener("change", handleInput, true); mount.removeEventListener("click", handleClick, true); mount.removeEventListener("keydown", handleKeyDown, true); } };
}
