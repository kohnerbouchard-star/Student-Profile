import { transitionStorePurchase } from "./store-purchase-state.js";
import { isEndpointEnabled } from "../../api/capabilities.js";
import { renderModal } from "../../components/modal.js";
import { focusFirstInteractive, setButtonProcessing } from "../../core/dom.js";
import {
  dispatchStoreSessionInvalid,
  quoteExpired,
  resolveStorePurchaseFailure,
  validateBusinessOfferQuote,
  validateBusinessOfferReceipt,
  validateSystemOfferQuote,
  validateSystemOfferReceipt,
} from "./store-purchase-contract.js";
import { createStorePurchaseOwner, convergeCommittedStorePurchase, refreshStaleStoreOffer } from "./store-purchase-convergence.js";
import {
  handleStoreFundingModalKeyDown,
  storeFundingRequestFromModal,
  syncStoreFundingForm,
} from "./store-funding-form.js";
import { storeFundingAvailability } from "./store-funding-intent.js";
export {
  dispatchStoreSessionInvalid,
  resolveStorePurchaseFailure,
  storeQuoteFromOperation,
  validateBusinessOfferQuote,
  validateImmutableBusinessOfferReceipt,
} from "./store-purchase-contract.js";

const STORE_DECLINES = new Set([
  "STORE_INSUFFICIENT_BALANCE",
  "STORE_OFFER_SETTLEMENT_INSUFFICIENT_FUNDS",
  "STORE_OFFER_SELF_PURCHASE_FORBIDDEN",
  "STORE_OFFER_SETTLEMENT_SELF_PURCHASE_FORBIDDEN",
]);
const EXPIRY_CODES = new Set(["STORE_QUOTE_EXPIRED", "STORE_OFFER_SETTLEMENT_QUOTE_EXPIRED"]);
const POSSIBLY_USED_QUOTE_CODES = new Set(["STORE_QUOTE_ALREADY_USED", "STORE_OFFER_SETTLEMENT_QUOTE_STATUS_INVALID"]);

function storeModalElement(root) {
  return root?.querySelector?.('[aria-labelledby="storePurchaseModalTitle"]')?.closest(".player-terminal-modal-backdrop") || null;
}

export function installStorePurchaseFlow({ mount, terminal, config }) {
  if (!(mount instanceof HTMLElement)) return { destroy() {} };
  if (!terminal || typeof terminal.getState !== "function" || typeof terminal.refreshResources !== "function") {
    throw new TypeError("The Store purchase flow requires an active player terminal with bounded resource refresh.");
  }

  const owner = createStorePurchaseOwner({ terminal, config, retire: () => closeModal({ restoreFocus: false, force: true }) });
  const api = owner.api;
  const overlayHost = document.createElement("div");
  overlayHost.className = "player-terminal-transaction-overlay-host";
  overlayHost.dataset.playerTerminalTransactionOverlayHost = "true";
  document.body.append(overlayHost);

  let opener = null;
  let openerItemKey = "";
  let openerOfferKey = "";
  let transaction = null;
  let destroyed = false;

  function applicationRoot() {
    return mount.querySelector(".player-terminal-app-root");
  }

  function restoreApplication() {
    const root = applicationRoot();
    if (root) {
      root.inert = false;
      root.removeAttribute("aria-hidden");
    }
  }

  function restoreOpenerFocus() {
    const offerSelector = openerOfferKey
      ? `[data-player-store-offer="${openerOfferKey}"]`
      : "";
    let current = opener?.isConnected ? opener : (
      offerSelector ? mount.querySelector(offerSelector) :
        openerItemKey ? mount.querySelector(`[data-player-purchase="${openerItemKey}"]`) : null
    );
    if (current?.disabled || current?.getAttribute?.("aria-disabled") === "true") {
      current = mount.querySelector(`[data-player-purchase="${openerItemKey}"]:not([disabled]):not([aria-disabled="true"])`) ||
        current.closest?.(".player-terminal-store-card") ||
        mount.querySelector(".player-terminal-store-page h2");
    }
    if (current && !current.matches?.('a[href], button:not([disabled]), input:not([disabled]), [tabindex]')) {
      current.setAttribute?.("tabindex", "-1");
    }
    current?.focus?.({ preventScroll: true });
  }

  const cancelActiveRequest = () => owner.cancel();

  function closeModal({ restoreFocus = true, force = false } = {}) {
    if (transaction?.processing === true && !force) return false;
    cancelActiveRequest();
    storeModalElement(overlayHost)?.remove();
    restoreApplication();
    if (restoreFocus) restoreOpenerFocus();
    opener = null;
    openerItemKey = "";
    openerOfferKey = "";
    transaction = null;
    return true;
  }

  function renderTransaction() {
    if (destroyed || !transaction) return;
    storeModalElement(overlayHost)?.remove();
    const template = document.createElement("template");
    template.innerHTML = renderModal({ type: "storePurchase", ...transaction }, config).trim();
    const modal = template.content.firstElementChild;
    if (!modal) return;
    overlayHost.append(modal);
    if (transaction.stage === "select") syncStoreFundingForm(modal, {
      accounts: transaction.fundingAccounts,
      targetCurrencyCode: transaction.currencyCode,
      targetPrecision: transaction.targetPrecision,
    });
    const root = applicationRoot();
    if (root) {
      root.inert = true;
      root.setAttribute("aria-hidden", "true");
    }
    const quantity = modal.querySelector("[data-player-store-quantity]");
    if (quantity) {
      quantity.focus({ preventScroll: true });
      const body = quantity.closest(".player-terminal-modal-body");
      const fieldBottom = quantity.getBoundingClientRect().bottom;
      const bodyBottom = body.getBoundingClientRect().bottom;
      // Reveal the focused field and its outline without moving the page under the dialog.
      body.scrollTop += Math.max(0, fieldBottom - bodyBottom + 4);
    } else if (transaction.processing === true) {
      modal.querySelector('[aria-labelledby="storePurchaseModalTitle"]')
        ?.focus({ preventScroll: true });
    } else focusFirstInteractive(modal);
  }

  const beginRequest = (options) => owner.begin(options);
  const requestIsCurrent = (request) => Boolean(transaction) && owner.current(request);
  const convergenceRequestIsCurrent = (request) => owner.sessionCurrent(request);

  function currentTransaction() {
    if (transaction && owner.sessionCurrent(transaction.sessionOwner)) return transaction;
    closeModal({ restoreFocus: false, force: true });
    return null;
  }

  function openPurchase(button) {
    if (!owner.available() || transaction?.processing === true) return;
    const state = terminal.getState();
    if (!isEndpointEnabled(state.data?.capabilities, "storeQuote")) return;
    const itemId = button.dataset.playerPurchase;
    const item = state.data?.store?.items?.find((candidate) => String(candidate.itemKey || candidate.id) === String(itemId));
    if (!item) return;
    const offerKey = String(button.dataset.playerStoreOffer || "");
    const offer = Array.isArray(item.offers) && offerKey
      ? item.offers.find((candidate) => candidate.offerKey === offerKey)
      : null;
    if (!offer || !/^sof_[0-9a-f]{32}$/u.test(offer.offerKey)) return;
    const purchasability = String(button.dataset.playerStorePurchaseMode || offer.purchasability || "system_offer");
    if (!offer.purchasable || !new Set(["system_offer", "business_offer"]).has(purchasability)) return;
    const currencyCode = String(offer.currencyCode || item.currencyCode || "").trim().toUpperCase();
    const funding = storeFundingAvailability(state.data, currencyCode);
    if (!funding.ready) return;
    cancelActiveRequest();
    opener = button;
    openerItemKey = String(itemId || "");
    openerOfferKey = offerKey;
    transaction = {
      stage: "select",
      sessionOwner: owner.captureSession(),
      item,
      offer,
      purchaseMode: purchasability,
      quantity: 1,
      quote: null,
      receipt: null,
      error: "",
      refreshState: "idle",
      refreshWarning: "",
      invalidatedResources: [],
      processing: false,
      currencyCode,
      fundingReady: true,
      fundingAccounts: funding.accounts,
      targetPrecision: funding.targetPrecision,
      allocationDraft: Object.freeze([{ sourceAccountKey: funding.accounts[0].accountKey, targetAmount: null }]),
      fundingIntent: null,
    };
    renderTransaction();
  }

  async function requestQuote(button) {
    const current = currentTransaction();
    if (!current) return;
    const request = storeFundingRequestFromModal(storeModalElement(overlayHost), current);
    const quantity = request.quantity;
    if (!current.offer?.purchasable || !new Set(["system_offer", "business_offer"]).has(current.purchaseMode)) {
      transaction = { ...current, error: "This seller offer is no longer available. Refresh the Store and choose another offer." };
      renderTransaction();
      return;
    }
    if (request.error || !request.intent) {
      transaction = { ...current, quantity, allocationDraft: request.allocationDraft, error: request.error };
      renderTransaction();
      return;
    }

    const restoreButton = setButtonProcessing(button, "Requesting quote");
    const { requestGeneration, signal } = beginRequest({ quote: true, restore: restoreButton });
    try {
      api.setSession(config);
      const businessOffer = current.purchaseMode === "business_offer";
      const operation = businessOffer
        ? await api.execute("storeOfferQuote", {
          offerKey: current.offer.offerKey,
          quantity,
          expectedVersion: current.offer.version,
          allocations: request.intent.allocations,
        }, {}, { signal })
        : await api.execute("storeQuote", {
          offerKey: current.offer.offerKey,
          quantity,
          expectedVersion: current.offer.version,
          allocations: request.intent.allocations,
        }, {}, { signal });
      if (!requestIsCurrent(requestGeneration)) return;
      const quote = businessOffer
        ? validateBusinessOfferQuote(operation.result, { item: current.item, offer: current.offer, quantity, allocationIntent: request.intent })
        : validateSystemOfferQuote(operation.result, { item: current.item, offer: current.offer, quantity, allocationIntent: request.intent });
      transaction = transitionStorePurchase(current, {
        type: "quote-reviewed", quantity, quote, allocationDraft: request.allocationDraft,
        fundingIntent: request.intent, request: requestGeneration,
      });
      renderTransaction();
    } catch (error) {
      if (!requestIsCurrent(requestGeneration)) return;
      const failure = resolveStorePurchaseFailure(error, "We couldn’t load a quote. Try getting a quote again.");
      if (failure.sessionInvalid) {
        closeModal({ restoreFocus: false });
        dispatchStoreSessionInvalid(error, config);
        return;
      }
      transaction = { ...current, quantity, allocationDraft: request.allocationDraft, error: failure.message };
      renderTransaction();
    } finally {
      owner.finish(requestGeneration);
    }
  }

  async function confirmPurchase(button) {
    const current = currentTransaction();
    const quote = current?.quote;
    if (current?.processing === true || current?.stage === "receipt") return;
    const businessOffer = current?.purchaseMode === "business_offer";
    const purchaseEndpoint = businessOffer ? "storeOfferPurchase" : "storePurchase";
    const intent = { quoteKey: quote?.quoteKey };
    if (current?.settlementUnconfirmed && (
      current.settlementUnconfirmed !== "same-request" ||
      !requestIsCurrent(current.commandRequest) ||
      api.retainedWriteState(purchaseEndpoint, intent) !== "retryable"
    )) {
      transaction = transitionStorePurchase(current, { type: "settlement-uncertain", request: current.commandRequest });
      renderTransaction();
      return;
    }
    if (!current || !quote?.quoteKey || !requestIsCurrent(current.commandRequest || current.quoteRequest)) {
      if (current) {
        transaction = transitionStorePurchase(current, { type: "quote-required", message: "Get a new quote to review this purchase." });
        renderTransaction();
      }
      return;
    }
    if (!current.settlementUnconfirmed && quoteExpired(quote)) {
      transaction = transitionStorePurchase(current, { type: "quote-required", expired: true, message: "Your quote expired. Get a new quote to check the price." });
      renderTransaction();
      return;
    }

    void button;
    transaction = transitionStorePurchase(current, { type: "settlement-started" });
    if (transaction === current) return;
    renderTransaction();
    const { requestGeneration, signal } = beginRequest({ settlement: true });
    let operation;
    let receipt;
    try {
      api.setSession(config);
      if (businessOffer) {
        operation = await api.execute("storeOfferPurchase", intent, {}, { signal });
        if (!owner.sessionCurrent(requestGeneration)) return;
        receipt = validateBusinessOfferReceipt(operation.result, {
          item: current.item,
          offer: current.offer,
          quote,
        });
      } else {
        operation = await api.execute("storePurchase", intent, {}, { signal });
        if (!owner.sessionCurrent(requestGeneration)) return;
        receipt = validateSystemOfferReceipt(operation.result, { item: current.item, offer: current.offer, quote });
      }
    } catch (error) {
      if (!requestIsCurrent(requestGeneration)) return;
      const failure = resolveStorePurchaseFailure(error);
      if (failure.sessionInvalid) {
        transaction = { ...current, processing: false };
        closeModal({ restoreFocus: false });
        dispatchStoreSessionInvalid(error, config);
        return;
      }
      const sameRequest = api.retainedWriteState(purchaseEndpoint, intent) === "retryable";
      const knownOutcome = !sameRequest && !current.settlementUnconfirmed;
      if (knownOutcome && failure.resetQuote && !POSSIBLY_USED_QUOTE_CODES.has(failure.code)) {
        const refreshed = await refreshStaleStoreOffer({
          current,
          terminal,
          requestGeneration,
          requestIsCurrent,
        });
        if (!refreshed) return;
        const message = EXPIRY_CODES.has(failure.code)
          ? "Your quote expired. Get a new quote to check the price."
          : failure.message;
        transaction = transitionStorePurchase(current, { type: "offer-invalidated", refreshed, message });
      } else if (knownOutcome && STORE_DECLINES.has(failure.code)) {
        transaction = transitionStorePurchase(current, { type: "settlement-declined", request: requestGeneration, message: failure.message });
      } else {
        // A failed retry cannot retroactively establish the original outcome.
        // Offer another attempt only while the API retains the original key.
        transaction = transitionStorePurchase(current, { type: "settlement-uncertain", request: requestGeneration, sameRequest });
      }
      renderTransaction();
      return;
    }

    const committed = transitionStorePurchase(current, {
      type: "settlement-committed", receipt, invalidatedResources: operation.invalidatedResources,
    });
    if (requestIsCurrent(requestGeneration)) { transaction = committed; renderTransaction(); }

    let warnings;
    try {
      warnings = await convergeCommittedStorePurchase({
        current: committed,
        api,
        config,
        terminal,
        requestGeneration,
        requestIsCurrent: convergenceRequestIsCurrent,
        signal: null,
      });
    } catch (error) {
      if (!requestIsCurrent(requestGeneration)) return;
      closeModal({ restoreFocus: false });
      dispatchStoreSessionInvalid(error, config);
      return;
    }
    if (!warnings || !requestIsCurrent(requestGeneration)) return;
    transaction = transitionStorePurchase(transaction, { type: "refresh-finished", warnings });
    renderTransaction();
  }

  async function retryCommittedRefresh() {
    const current = currentTransaction();
    const refreshing = transitionStorePurchase(current, { type: "refresh-started" });
    if (!refreshing || refreshing === current) return;
    transaction = refreshing;
    renderTransaction();
    const { requestGeneration, signal } = beginRequest();
    let warnings;
    try {
      warnings = await convergeCommittedStorePurchase({
        current: transaction,
        api,
        config,
        terminal,
        requestGeneration,
        requestIsCurrent: convergenceRequestIsCurrent,
        signal: null,
      });
    } catch (error) {
      if (!requestIsCurrent(requestGeneration)) return;
      closeModal({ restoreFocus: false });
      dispatchStoreSessionInvalid(error, config);
      return;
    }
    if (!warnings || !requestIsCurrent(requestGeneration)) return;
    transaction = transitionStorePurchase(transaction, { type: "refresh-finished", warnings });
    renderTransaction();
  }

  function editQuantity() {
    const selected = transitionStorePurchase(transaction, { type: "edit-selection" });
    if (!selected || selected === transaction) return;
    cancelActiveRequest();
    transaction = selected;
    renderTransaction();
  }

  function handleFundingEdit(event) {
    const modal = storeModalElement(overlayHost);
    if (!modal || transaction?.stage !== "select" || !event.target.matches?.("[data-player-store-quantity], [data-player-store-funding-account], [data-player-store-funding-amount]")) return;
    cancelActiveRequest();
    const funding = syncStoreFundingForm(modal, {
      accounts: transaction.fundingAccounts,
      targetCurrencyCode: transaction.currencyCode,
      targetPrecision: transaction.targetPrecision,
    });
    const quantity = Number(modal.querySelector("[data-player-store-quantity]")?.value);
    transaction = { ...transaction, quantity, allocationDraft: funding.allocationDraft, quote: null, receipt: null, fundingIntent: null, commandRequest: null, error: "" };
    modal.querySelector(".player-terminal-form-error")?.remove();
  }

  function handleClick(event) {
    const purchase = event.target.closest?.("[data-player-purchase]");
    if (purchase && mount.contains(purchase)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!purchase.disabled && purchase.getAttribute("aria-disabled") !== "true") openPurchase(purchase);
      return;
    }

    const backdrop = event.target.closest?.(".player-terminal-modal-backdrop");
    if (!backdrop || !overlayHost.contains(backdrop)) return;
    const modal = backdrop.querySelector?.('[aria-labelledby="storePurchaseModalTitle"]');
    if (!modal) return;

    event.stopImmediatePropagation();
    if (event.target.closest("[data-player-store-support-details] > summary")) return;
    event.preventDefault();

    if (event.target === backdrop) {
      closeModal();
      return;
    }
    if (event.target.closest('[data-player-local-action="close-modal"]')) {
      const route = event.target.closest("[data-route]")?.dataset.route;
      const closed = closeModal({ restoreFocus: !route });
      if (closed && route) terminal.navigate(route);
      return;
    }
    const review = event.target.closest("[data-player-store-review]");
    if (review && !review.disabled) {
      void requestQuote(review);
      return;
    }
    if (event.target.closest("[data-player-store-edit]")) {
      editQuantity();
      return;
    }
    if (event.target.closest("[data-player-store-refresh-retry]")) {
      void retryCommittedRefresh();
      return;
    }
    const confirm = event.target.closest("[data-player-store-confirm]");
    if (confirm) void confirmPurchase(confirm);
  }

  const handleKeyDown = (event) => handleStoreFundingModalKeyDown(event, storeModalElement(overlayHost), closeModal);

  mount.addEventListener("click", handleClick, true);
  overlayHost.addEventListener("click", handleClick, true);
  overlayHost.addEventListener("keydown", handleKeyDown, true);
  overlayHost.addEventListener("input", handleFundingEdit, true);
  overlayHost.addEventListener("change", handleFundingEdit, true);

  return {
    destroy() {
      destroyed = true;
      owner.destroy();
      mount.removeEventListener("click", handleClick, true);
      overlayHost.removeEventListener("click", handleClick, true);
      overlayHost.removeEventListener("keydown", handleKeyDown, true);
      overlayHost.removeEventListener("input", handleFundingEdit, true);
      overlayHost.removeEventListener("change", handleFundingEdit, true);
      closeModal({ restoreFocus: false, force: true });
      overlayHost.remove();
    },
  };
}
