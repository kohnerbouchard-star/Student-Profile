import { dispatchInvalidSession } from "../../core/dispatch-invalid-session.js";
import { clearFormError, firstInvalidPlayerField, showFormError } from "../../components/controls.js";
import { renderStatusPill } from "../../components/ui.js";
import { reportedMarketStatus } from "./reported-market-status.js";
import { renderMarketOrderDialogView } from "./market-order-dialog-view.js";
import { createMarketReceiptLifecycle } from "./market-receipt-lifecycle.js";
import { assertBusinessShareQuantity, businessShareListing } from "./business-share-view.js";
import { PlayerApi } from "../../api/player-api.js";
import { ApiConnectionPendingError } from "../../api/errors.js";
import { normalizeWritePayload } from "../../api/payload-normalizer.js";
import { marketPositionForAsset } from "../../api/portfolio-market-holdings.js";
import { isEndpointEnabled, isRouteEnabled } from "../../api/capabilities.js";
import { formatMoneyToTwoDecimals } from "../banking/fx-decimal-display.js";
import { escapeHtml, formatNumber } from "../../core/format.js";
import { focusableElements, focusFirstInteractive, setButtonProcessing } from "../../core/dom.js";

const ACCOUNT_KEY = /^bac_[0-9a-f]{32}$/;
const QUOTE_KEY = /^sbq_[0-9a-f]{32}$/;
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

function orderModalElement(mount) {
  return mount.querySelector('[data-player-market-order-dialog]')?.closest(".player-terminal-modal-backdrop") || null;
}

function roundStock(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10_000) / 10_000;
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
  return `${transaction.side === "sell" ? "Sell" : "Buy"} ${formatNumber(transaction.quantity)} ${transaction.asset?.symbol || transaction.ticker || "Stock"}`;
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
  return state?.market?.assets?.find((asset) => String(asset.symbol || "").toUpperCase() === ticker) || null;
}

function rawFormPayload(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function setReviewValue(form, name, value) {
  const input = form.elements.namedItem(name);
  if (input && "value" in input) input.value = String(value);
}

async function readAuthoritativeTradeReview(api, config, asset, form) {
  const ticker = String(asset?.symbol || "").trim().toUpperCase();
  if (!ticker) throw new Error("The selected Stock is unavailable.");
  api.setSession(config);
  api.invalidateResources(["marketAsset"]);
  const detail = await api.request("marketAsset", {
    params: { assetId: ticker },
    force: true,
  });
  const reviewed = detail?.asset || (Array.isArray(detail?.assets)
    ? detail.assets.find((candidate) => String(candidate?.symbol || candidate?.ticker || "").trim().toUpperCase() === ticker)
    : null);
  const expectedPrice = Number(reviewed?.currentPrice ?? reviewed?.price);
  const expectedTickIndex = Number(detail?.tickIndex);
  if (
    String(reviewed?.ticker || reviewed?.symbol || reviewed?.assetId || "").trim().toUpperCase() !== ticker ||
    !Number.isFinite(expectedPrice) || expectedPrice <= 0 ||
    !Number.isSafeInteger(expectedTickIndex) || expectedTickIndex < 0
  ) throw new Error("We couldn’t read the current share price. Refresh Market data before reviewing this order.");
  setReviewValue(form, "expectedPrice", expectedPrice);
  setReviewValue(form, "expectedTickIndex", expectedTickIndex);
  return {
    asset: { ...asset, price: expectedPrice, commonEquity: businessShareListing(reviewed.commonEquity), listingCurrencyCode: reviewed.listingCurrencyCode || asset.listingCurrencyCode },
    expectedPrice,
    expectedTickIndex,
  };
}

function readBuyAllocations(form) {
  const allocations = [];
  for (let index = 1; index <= 3; index += 1) {
    const sourceAccountKey = String(form.elements.namedItem(`sourceAccountKey${index}`)?.value || "").trim().toLowerCase();
    const targetAmountValue = form.elements.namedItem(`targetAmount${index}`)?.value;
    if (!sourceAccountKey && !String(targetAmountValue || "").trim()) continue;
    allocations.push({ sourceAccountKey, targetAmount: Number(targetAmountValue) });
  }
  return allocations;
}

function updateBuySummary(state, form, config) {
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

function updateSellSummary(state, form) {
  const asset = assetForForm(state, form);
  if (!asset) return;
  const code = listingCurrencyForAsset(state, asset);
  const quantity = Math.max(0, Number(form.elements.namedItem("quantity")?.value) || 0);
  const estimate = roundStock(quantity * Number(asset.price || 0));
  form.querySelector("[data-player-market-sell-proceeds]")?.replaceChildren(document.createTextNode(formatMoneyToTwoDecimals(estimate, code)));
}

function updateAccountBalances(form) {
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

export function installMarketOrderFlow({ mount, terminal, config }) {
  if (!(mount instanceof HTMLElement)) return { destroy() {} };
  if (!terminal || typeof terminal.getState !== "function") throw new TypeError("The Market order flow requires an active Player terminal.");

  const api = new PlayerApi(config);
  let transaction = null;
  let opener = null;
  let pending = false;
  let destroyed = false;
  let quoteExpiryTimer;
  const receipts = createMarketReceiptLifecycle({ mount, terminal, onRetire: () => closeModal({ restoreFocus: false }) });

  function restoreApplication() {
    const root = mount.querySelector(".player-terminal-app-root");
    if (root) { root.inert = false; root.removeAttribute("aria-hidden"); }
  }

  function closeModal({ restoreFocus = true } = {}) {
    clearTimeout(quoteExpiryTimer);
    receipts.clear();
    orderModalElement(mount)?.remove();
    restoreApplication();
    const fallback = transaction?.side === "sell" ? "sell-review" : "buy-quote";
    const focusTarget = opener?.isConnected ? opener
      : mount.querySelector(`form[data-player-market-order-form="${fallback}"] button[type="submit"]`);
    if (restoreFocus) focusTarget?.focus?.({ preventScroll: true });
    opener = null;
    transaction = null;
  }

  function watchQuoteExpiry(modal) {
    if (transaction.stage !== "buy-quote") return;
    const expiresAt = Date.parse(transaction.quote.expiresAt);
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) return;
    quoteExpiryTimer = setTimeout(() => {
      if (!modal.isConnected || pending) return;
      if (Date.now() < expiresAt) {
        watchQuoteExpiry(modal);
        return;
      }
      const confirm = modal.querySelector("[data-player-market-order-confirm]");
      if (confirm === document.activeElement) modal.querySelector("[data-player-market-order-close]")?.focus({ preventScroll: true });
      if (confirm) {
        confirm.dataset.playerMarketQuoteExpired = "true";
        confirm.disabled = true;
      }
      if (transaction.confirmation) return;
      const status = modal.querySelector("[data-player-market-quote-status]");
      if (status) status.innerHTML = renderStatusPill("Quote expired", "amber")
        + "<p>This buy quote expired. Close it to get a new quote.</p>";
    }, Math.min(remaining, 2_147_483_647));
  }

  function renderTransaction() {
    clearTimeout(quoteExpiryTimer);
    if (destroyed || !transaction) return;
    orderModalElement(mount)?.remove();
    const template = document.createElement("template");
    template.innerHTML = renderMarketOrderDialog(transaction).trim();
    const modal = template.content.firstElementChild;
    if (!modal) return;
    mount.append(modal);
    watchQuoteExpiry(modal);
    if (transaction.stage === "receipt") receipts.retain(modal);
    const root = mount.querySelector(".player-terminal-app-root");
    if (root) { root.inert = true; root.setAttribute("aria-hidden", "true"); }
    const outcome = modal.querySelector("[data-player-market-order-outcome]");
    if (outcome) outcome.focus({ preventScroll: true });
    else focusFirstInteractive(modal);
  }

  async function refreshTradeResources() {
    if (typeof terminal.refreshResources === "function") {
      await terminal.refreshResources(["dashboard", "market", "portfolio", "banking", "bankingFx"]);
    } else if (typeof terminal.refresh === "function") {
      await terminal.refresh();
    }
  }

  function refreshSingleLineBuyFunding(payload, reviewedPrice) {
    const previousGross = roundStock(payload.quantity * payload.expectedPrice);
    const previousFunded = roundStock(payload.allocations.reduce((sum, row) => sum + row.targetAmount, 0));
    if (payload.allocations.length !== 1 || Math.abs(previousFunded - previousGross) >= 0.00001) return false;
    const forms = [...mount.querySelectorAll('form[data-player-market-order-form="buy-quote"]')];
    const refreshedForm = forms.find((candidate) => candidate.offsetParent !== null) || forms[0] || null;
    if (!refreshedForm) return false;
    setReviewValue(refreshedForm, "targetAmount1", roundStock(payload.quantity * reviewedPrice));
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

  function showInvalidField(form, field) {
    const fractionalShares = field.name === "quantity" && field.step === "1"
      && Number.isFinite(field.valueAsNumber) && !Number.isInteger(field.valueAsNumber);
    const message = fractionalShares ? "Enter a quantity in whole shares." : field.validationMessage;
    showFormError(form, message || "Check this field before reviewing the order.", field);
    const label = field.closest?.("label");
    const error = form.querySelector("[data-player-form-error]");
    if (label && error) label.after(error);
  }

  function validateControls(form) {
    const field = firstInvalidPlayerField(form);
    if (!field) {
      clearFormError(form);
      return true;
    }
    showInvalidField(form, field);
    field.focus();
    return false;
  }

  async function createBuyQuote(form) {
    if (pending || destroyed) return;
    const state = terminal.getState();
    if (!isRouteEnabled(state.data?.capabilities, "market") || !isEndpointEnabled(state.data?.capabilities, "marketOrder")) return;
    if (!marketOpenForReview(state.data)) return;
    if (!validateControls(form)) return;
    const asset = assetForForm(state.data, form);
    if (!asset) return;
    let payload;
    try { payload = normalizeWritePayload("marketOrder", rawFormPayload(form)); }
    catch (error) { terminal.showToast?.(safeMessage(error, "Check the funding split."), "red"); return; }
    const canonicalAccounts = new Map(stateCheckingAccounts(terminal).map((row) => [String(row.accountKey).toLowerCase(), row]));
    if (payload.allocations.some((row) => !canonicalAccounts.has(row.sourceAccountKey))) {
      terminal.showToast?.("Choose an eligible checking account for each payment.", "red");
      return;
    }
    opener = form.querySelector('button[type="submit"]');
    const restore = setButtonProcessing(opener, "Reviewing price");
    pending = true;
    try {
      const review = await readAuthoritativeTradeReview(api, config, asset, form);
      assertBusinessShareQuantity(review.asset, payload.quantity);
      if (roundStock(review.expectedPrice) !== roundStock(payload.expectedPrice)) {
        try {
          await refreshTradeResources();
          refreshSingleLineBuyFunding(payload, review.expectedPrice);
        } catch {}
        terminal.showToast?.("The Stock price changed. Review the refreshed price and funding amount before submitting again.", "amber");
        return;
      }
      payload = {
        ...payload,
        expectedPrice: review.expectedPrice,
        expectedTickIndex: review.expectedTickIndex,
      };
      const expectedGross = roundStock(payload.quantity * payload.expectedPrice);
      const funded = roundStock(payload.allocations.reduce((sum, row) => sum + row.targetAmount, 0));
      if (Math.abs(funded - expectedGross) >= 0.00001) {
        terminal.showToast?.("Funding allocations must exactly equal the listing-currency gross value.", "red");
        return;
      }
      const operation = await api.execute("marketOrder", payload);
      const quote = operation.result?.quote;
      if (!quote || !QUOTE_KEY.test(String(quote.quoteKey || "")) || !Number.isFinite(Date.parse(quote.expiresAt))) throw new Error("The Stock quote response was invalid.");
      transaction = { stage: "buy-quote", side: "buy", asset: review.asset, quantity: payload.quantity, expectedTickIndex: review.expectedTickIndex, currencyCode: quote.listingCurrencyCode, quote, allocations: payload.allocations, error: "" };
      renderTransaction();
    } catch (error) {
      if (dispatchInvalidSession(error, config)) return;
      if (["stale_stock_tick", "stale_stock_price"].includes(String(error?.code || ""))) {
        try { await refreshTradeResources(); } catch {}
        terminal.showToast?.("The Stock market changed during review. Review the refreshed ticket and submit again.", "amber");
      } else terminal.showToast?.(safeMessage(error, "The exact Stock quote could not be created."), "red");
    } finally { restore(); pending = false; }
  }

  async function prepareSell(form) {
    if (pending || destroyed) return;
    const state = terminal.getState();
    if (!isRouteEnabled(state.data?.capabilities, "market") || !isEndpointEnabled(state.data?.capabilities, "marketOrder")) return;
    if (!marketOpenForReview(state.data)) return;
    if (!validateControls(form)) return;
    const asset = assetForForm(state.data, form);
    if (!asset) return;
    let payload;
    try { payload = normalizeWritePayload("marketOrder", rawFormPayload(form)); }
    catch (error) { terminal.showToast?.(safeMessage(error, "Check the sale details."), "red"); return; }
    const destinationAccount = stateCheckingAccounts(terminal).find((row) => String(row.accountKey).toLowerCase() === payload.destinationAccountKey);
    if (!destinationAccount) { terminal.showToast?.("Choose an eligible checking account to receive the proceeds.", "red"); return; }
    const listingCurrencyCode = listingCurrencyForAsset(state.data, asset);
    if (String(destinationAccount.currencyCode || "").toUpperCase() !== listingCurrencyCode) {
      terminal.showToast?.(`Choose an active ${listingCurrencyCode} Checking account for proceeds.`, "red");
      return;
    }
    const owned = marketPositionForAsset(state.data?.portfolio, asset).owned;
    if (payload.quantity > owned) { terminal.showToast?.(`You currently own ${formatNumber(owned)} shares.`, "red"); return; }
    opener = form.querySelector('button[type="submit"]');
    const restore = setButtonProcessing(opener, "Reviewing price");
    pending = true;
    try {
      const review = await readAuthoritativeTradeReview(api, config, asset, form);
      assertBusinessShareQuantity(review.asset, payload.quantity);
      payload = {
        ...payload,
        expectedPrice: review.expectedPrice,
        expectedTickIndex: review.expectedTickIndex,
      };
      transaction = { stage: "sell-review", side: "sell", asset: review.asset, ticker: payload.ticker, quantity: payload.quantity, expectedPrice: review.expectedPrice, expectedTickIndex: review.expectedTickIndex, estimatedGross: roundStock(payload.quantity * review.expectedPrice), currencyCode: listingCurrencyCode, destinationAccount, payload, error: "" };
      renderTransaction();
    } catch (error) {
      if (!dispatchInvalidSession(error, config)) terminal.showToast?.(safeMessage(error, "The Stock sale review could not be refreshed."), "red");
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
    if (button === document.activeElement) {
      button.closest("[data-player-market-order-dialog]")?.querySelector(".player-terminal-modal-body")
        ?.focus({ preventScroll: true });
    }
    const restore = setButtonProcessing(button, "Confirming trade");
    pending = true;
    const active = receipts.begin();
    let payload;
    try {
      api.setSession(config);
      payload = transaction.stage === "buy-quote"
        ? normalizeWritePayload("marketOrder", { action: "settle_buy_quote", quoteKey: transaction.quote.quoteKey })
        : transaction.payload;
      const operation = await api.execute("marketOrder", payload, {}, {
        marketPriceReview: transaction.confirmation ? undefined : active,
      });
      if (!active()) return;
      const settlement = operation.result?.settlement;
      if (!settlement) throw new Error("The Stock settlement response was invalid.");
      const completed = { ...transaction, stage: "receipt", settlement, error: "", refreshWarning: "" };
      orderModalElement(mount)?.remove();
      restoreApplication();
      try { await refreshTradeResources(); }
      catch { completed.refreshWarning = "Your trade went through. Refresh Market data to update your balances and holdings before trading again."; }
      if (!active()) return;
      transaction = completed;
      renderTransaction();
    } catch (error) {
      if (!active()) return;
      if (dispatchInvalidSession(error, config)) return;
      const refusal = transaction.confirmation === "unconfirmed" || Number(error?.status) !== 409
        ? undefined : TRADE_REFUSAL_MESSAGES.get(String(error?.code || "").toLowerCase());
      const requestReference = refusal && /^ptr_[a-z0-9_-]{1,96}$/iu.test(error?.requestId || "") ? error.requestId : "";
      const retrySameOrder = !refusal && payload && api.retainedWriteState("marketOrder", payload) === "retryable";
      transaction = { ...transaction, confirmation: refusal ? "rejected" : "unconfirmed", retrySameOrder, requestReference,
        error: refusal || "We couldn’t confirm this trade. Check your holdings and checking activity before placing another order." };
      renderTransaction();
    } finally { restore(); pending = false; }
  }

  function handleSubmit(event) {
    const form = event.target.closest?.("[data-player-market-order-form]");
    if (!form) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (form.dataset.playerMarketOrderForm === "buy-quote") void createBuyQuote(form);
    else if (form.dataset.playerMarketOrderForm === "sell-review") void prepareSell(form);
  }

  function handleInvalid(event) {
    const form = event.target.closest?.("[data-player-market-order-form]");
    if (form && firstInvalidPlayerField(form) === event.target) showInvalidField(form, event.target);
  }

  function handleInput(event) {
    const form = event.target.closest?.("[data-player-market-order-form]");
    if (!form) return;
    clearFormError(form);
    updateAccountBalances(form);
    const state = terminal.getState()?.data;
    if (form.dataset.playerMarketOrderForm === "buy-quote") updateBuySummary(state, form, config);
    else updateSellSummary(state, form);
  }

  function handleClick(event) {
    const backdrop = event.target.closest?.(".player-terminal-modal-backdrop");
    const dialog = backdrop?.querySelector?.("[data-player-market-order-dialog]");
    if (!dialog) return;
    event.stopImmediatePropagation();
    const close = event.target === backdrop || event.target.closest("[data-player-market-order-close]");
    const route = event.target.closest("[data-route]")?.dataset.route;
    const confirm = event.target.closest("[data-player-market-order-confirm]");
    const reviewPayments = event.target.closest("[data-player-market-review-payments]");
    if (!close && !route && !confirm && !reviewPayments) return;
    event.preventDefault();
    if (close) closeModal();
    else if (route) { closeModal({ restoreFocus: false }); terminal.navigate?.(route); }
    else if (reviewPayments) {
      const heading = dialog.querySelector("[data-player-market-payment-heading]");
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: "start", inline: "nearest" });
    } else void confirmOrder(confirm);
  }

  function handleKeyDown(event) {
    const modal = orderModalElement(mount);
    if (!modal) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); closeModal(); return; }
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
    const focused = document.activeElement;
    const current = focusables.indexOf(focused);
    if (current < 0 && focused?.matches("[data-player-market-payment-heading]")) {
      const direction = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
      const ordered = event.shiftKey ? [...focusables].reverse() : focusables;
      const next = ordered.find(control => focused.compareDocumentPosition(control) & direction) || ordered[0];
      event.preventDefault();
      next.focus();
      return;
    }
    const next = event.shiftKey
      ? (current <= 0 ? focusables.length - 1 : current - 1)
      : (current + 1) % focusables.length;
    event.preventDefault();
    focusables[next].focus();
  }

  mount.addEventListener("submit", handleSubmit, true);
  mount.addEventListener("invalid", handleInvalid, true);
  mount.addEventListener("input", handleInput, true);
  mount.addEventListener("change", handleInput, true);
  mount.addEventListener("click", handleClick, true);
  mount.addEventListener("keydown", handleKeyDown, true);
  return { destroy() { destroyed = true; receipts.destroy(); closeModal({ restoreFocus: false }); mount.removeEventListener("submit", handleSubmit, true); mount.removeEventListener("invalid", handleInvalid, true); mount.removeEventListener("input", handleInput, true); mount.removeEventListener("change", handleInput, true); mount.removeEventListener("click", handleClick, true); mount.removeEventListener("keydown", handleKeyDown, true); } };
}
