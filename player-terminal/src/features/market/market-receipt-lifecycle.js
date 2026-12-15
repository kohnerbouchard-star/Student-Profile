import { updateStoreFromSnapshot } from "../../core/store.js";
import { focusFirstInteractive } from "../../core/dom.js";
import { MARKET_SETTLEMENT_EVENT } from "../../recovery/player-recovery-contract.js";
import { expireBuyReview } from "./market-order-dialog-view.js";

const REFUSALS = new Map([
  ["stale_stock_price", { message: "The price changed. Close this review and check the new price.",
    minimized: "Order declined. The price changed.", refreshPrices: true }],
  ["stale_stock_tick", { message: "The market updated. Close this review and check the current terms.",
    minimized: "Order declined. The market updated.", refreshPrices: true }],
  ["stock_quote_expired", { message: "This buy quote expired. Close it to get a new quote.",
    minimized: "Order declined. This buy quote expired." }],
  ["stock_market_closed", { message: "The market closed before your order was accepted." }],
  ["insufficient_cash", { message: "There isn’t enough available in the selected accounts for this purchase." }],
  ["insufficient_shares", { message: "You don’t have enough shares available for this sale." }],
  ["stock_destination_account_invalid", { message: "This account can’t receive the sale proceeds. Choose another eligible checking account." }],
  ["stock_market_liquidity_insufficient", { message: "The market can’t fill this order right now." }],
]);

export function tradeRefusal(error, retry) {
  // A refused retry tells us nothing about the first submission's receipt.
  if (retry || Number(error?.status) !== 409) return undefined;
  return REFUSALS.get(String(error?.code || "").toLowerCase());
}

// The dialog and the submitted order have different lifetimes. Closing the dialog
// must not retire a pending order or lose its original recovery key.
export function createMarketReceiptLifecycle({ mount, terminal, onRetire, onResume }) {
  let receipt = null;
  let refreshing = false;
  let notice = null;
  let currentScope = null;
  let focused = null;
  let route = null;
  let generation = 0;
  let destroyed = false;
  let checkExpiry = null;
  let expiryTimer;

  function stopExpiry() {
    if (!checkExpiry) return;
    clearTimeout(expiryTimer);
    document.removeEventListener("visibilitychange", checkExpiry);
    window.removeEventListener("pageshow", checkExpiry);
    checkExpiry = null;
  }

  function watchExpiry(node, transaction) {
    stopExpiry();
    if (transaction.stage !== "buy-quote" || (transaction.confirmation && !transaction.retrySameOrder)) return;
    const deadline = Date.parse(transaction.quote.expiresAt);
    if (!Number.isFinite(deadline)) return;
    function check() {
      if (checkExpiry !== check) return;
      if (receipt !== node || !currentScope?.()) return stopExpiry();
      clearTimeout(expiryTimer);
      const remaining = deadline - Date.now();
      if (remaining > 0) {
        expiryTimer = setTimeout(check, Math.min(remaining, 2_147_483_647));
        return;
      }
      stopExpiry();
      expireBuyReview(node, transaction.confirmation === "unconfirmed");
    }
    checkExpiry = check;
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    check();
  }

  function attachNotice() {
    if (!notice || notice.isConnected) return;
    const ticket = mount.querySelector(".player-terminal-order-ticket");
    const page = mount.querySelector('[data-page="market"]');
    (ticket || page)?.prepend(notice);
    if (focused && notice.contains(focused) && document.activeElement === document.body) {
      focused.focus({ preventScroll: true });
    }
  }
  function release() { stopExpiry(); receipt = null; focused = null; }
  function clear() {
    generation++;
    refreshing = false;
    receipt?.remove();
    release();
    notice?.remove();
    notice = null;
    currentScope = null;
    route = null;
  }
  function showRefreshStatus(warning = "") {
    if (notice) {
      const status = notice.querySelector('[role="status"]');
      const detail = refreshing ? "Updating your balances and holdings." : warning;
      status.textContent = detail ? `Trade complete. ${detail}` : "Trade complete.";
      return;
    }
    const status = receipt?.querySelector(".player-terminal-connector-status");
    if (!status) return;
    let message = status.querySelector('[role="status"]');
    if (!message) {
      message = document.createElement("p");
      message.setAttribute("role", "status");
      status.append(message);
    }
    message.textContent = refreshing ? "Updating your balances and holdings." : warning;
    if (!message.textContent) message.remove();
    if (warning) status.querySelector(".player-terminal-status-pill")?.classList.replace("is-green", "is-amber");
  }
  function rememberFocus(event) {
    if (receipt?.contains(event.target) || notice?.contains(event.target)) focused = event.target;
    else if (notice) focused = null;
  }
  function reconcile(state) {
    if (destroyed || route === null) return;
    if ((state.status && state.status !== "ready") || state.route !== route || (currentScope && !currentScope())) {
      clear();
      onRetire();
      return;
    }
    attachNotice();
    if (!receipt || receipt.isConnected) return;
    mount.append(receipt);
    const root = mount.querySelector(".player-terminal-app-root");
    if (root) {
      root.inert = true;
      root.setAttribute("aria-hidden", "true");
    }
    if (focused?.isConnected) focused.focus({ preventScroll: true });
    else focusFirstInteractive(receipt);
  }
  const unsubscribe = terminal.subscribe?.(reconcile);
  mount.addEventListener("focusin", rememberFocus);
  return {
    clear,
    trackSettlement() {
      // Navigation can retire the dialog before the reply. Only the original
      // session may publish the outcome, with no request or account data.
      const scope = terminal.freshness?.capture();
      const review = Symbol();
      return (outcome) => {
        if (destroyed || (scope && !terminal.freshness.isCurrent(scope))) return;
        const status = terminal.getState().status;
        if (status && status !== "ready") return;
        mount.dispatchEvent?.(new CustomEvent(MARKET_SETTLEMENT_EVENT, {
          detail: Object.freeze({ review, outcome })
        }));
      };
    },
    async refreshAfterSettlement(transaction, active, refresh) {
      // A confirmed trade is final. The cached position is no longer actionable,
      // even if a concurrent quote read supersedes the entire refresh batch.
      const marker = { state: "unavailable", code: "TRADE_REFRESH_PENDING" };
      const setPortfolioStatus = (snapshot, portfolio) => updateStoreFromSnapshot(snapshot, ({ data, ...state }) => ({
        ...state, data: { ...data, resourceStatus: { ...data.resourceStatus, portfolio } },
      }));
      refreshing = true;
      showRefreshStatus();
      const session = terminal.freshness?.capture();
      const snapshot = terminal.getState();
      if (snapshot.data?.resourceStatus?.portfolio?.code !== "CAPABILITY_UNAVAILABLE") {
        setPortfolioStatus(snapshot, marker);
      }
      const refreshed = await refresh().catch(() => false);
      if (session && !terminal.freshness.isCurrent(session)) return;
      const latest = terminal.getState();
      const missing = latest.data?.resourceStatus?.portfolio === marker;
      // Only retire our own marker. A newer Portfolio read or session wins.
      if (missing) setPortfolioStatus(latest, { state: "unavailable", code: "TRADE_REFRESH_FAILED" });
      if (!active()) return;
      refreshing = false;
      reconcile(terminal.getState());
      if (!refreshed || missing) {
        transaction.refreshWarning = "Refresh Market data to update your balances and holdings before trading again.";
      }
      showRefreshStatus(transaction.refreshWarning);
    },
    checkExpiry() { checkExpiry?.(); },
    submitting(button) {
      stopExpiry();
      receipt = button.closest(".player-terminal-modal-backdrop");
      focused = receipt.querySelector("[data-player-market-order-details]");
      if (button === document.activeElement) focused?.focus({ preventScroll: true });
      const status = receipt.querySelector(".player-terminal-connector-status");
      status.setAttribute("role", "status");
      const message = document.createElement("p");
      message.textContent = "Confirming trade. Closing this review won’t cancel your order.";
      status.replaceChildren(message);
      receipt.querySelector("footer [data-player-market-order-close]").textContent = "Close review";
    },
    minimize(label) {
      release();
      notice = document.createElement("div");
      notice.className = "player-terminal-connector-status";
      notice.dataset.playerMarketTradeStatus = "";
      notice.tabIndex = -1;
      const heading = document.createElement("strong");
      heading.textContent = label;
      const status = document.createElement("p");
      status.setAttribute("role", "status");
      status.textContent = "Awaiting confirmation. Don’t place this order again.";
      notice.append(heading, status);
      attachNotice();
      // End any smooth scroll to the opener before returning focus to the ticket.
      notice.focus({ preventScroll: true });
      notice.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    },
    focusNotice() {
      if (!notice) return false;
      (notice.querySelector("button") || notice).focus();
      return true;
    },
    presentIfMinimized(transaction) {
      if (!notice) return false;
      attachNotice();
      const accepted = transaction.stage === "receipt";
      const complete = transaction.refreshWarning
        ? "Trade complete. Refresh Market data to update your balances and holdings."
        : "Trade complete.";
      const message = accepted ? complete : transaction.refusal?.minimized || transaction.error;
      notice.querySelector('[role="status"]').textContent = message;
      const action = document.createElement("button");
      action.type = "button";
      action.className = "player-terminal-control player-terminal-secondary-button";
      action.textContent = accepted ? "View receipt" : "Review outcome";
      action.addEventListener("click", () => {
        if (destroyed || !notice?.contains(action) || !currentScope?.()) return;
        notice.remove();
        notice = null;
        focused = null;
        onResume();
        if (receipt && !receipt.contains(document.activeElement)) {
          receipt.querySelector("[data-player-market-order-close]")?.focus({ preventScroll: true });
        }
      });
      notice.append(action);
      return true;
    },
    retain(node, transaction) {
      receipt = node;
      route = terminal.getState().route;
      watchExpiry(node, transaction);
      if (refreshing) showRefreshStatus();
    },
    begin() {
      route = terminal.getState().route;
      const started = generation;
      const startedRoute = route;
      const ticket = terminal.freshness?.capture();
      currentScope = () => !destroyed && started === generation && terminal.getState().route === startedRoute &&
        (!terminal.getState().status || terminal.getState().status === "ready") &&
        (!ticket || terminal.freshness.isCurrent(ticket));
      return currentScope;
    },
    destroy() {
      destroyed = true;
      unsubscribe?.();
      mount.removeEventListener("focusin", rememberFocus);
      clear();
    },
  };
}
