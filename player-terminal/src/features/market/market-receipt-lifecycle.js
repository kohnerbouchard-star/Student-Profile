import { focusFirstInteractive } from "../../core/dom.js";

// The dialog and the submitted order have different lifetimes. Closing the dialog
// must not retire a pending order or lose its original recovery key.
export function createMarketReceiptLifecycle({ mount, terminal, onRetire, onResume }) {
  let receipt = null;
  let notice = null;
  let currentScope = null;
  let focused = null;
  let route = null;
  let generation = 0;
  let destroyed = false;

  function attachNotice() {
    if (!notice || notice.isConnected) return;
    const ticket = mount.querySelector(".player-terminal-order-ticket");
    const page = mount.querySelector('[data-page="market"]');
    (ticket || page)?.prepend(notice);
    if (focused && notice.contains(focused) && document.activeElement === document.body) {
      focused.focus({ preventScroll: true });
    }
  }
  function release() { receipt = null; focused = null; }
  function clear() {
    generation++;
    receipt?.remove();
    release();
    notice?.remove();
    notice = null;
    currentScope = null;
    route = null;
  }
  function rememberFocus(event) {
    if (receipt?.contains(event.target) || notice?.contains(event.target)) focused = event.target;
    else if (notice) focused = null;
  }
  const unsubscribe = terminal.subscribe?.((state) => {
    if (destroyed || route === null) return;
    if (state.status !== "ready" || state.route !== route || (currentScope && !currentScope())) {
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
  });
  mount.addEventListener("focusin", rememberFocus);
  return {
    clear,
    release,
    submitting(button) {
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
      notice.focus();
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
      const message = accepted ? complete : transaction.error;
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
    retain(node) {
      receipt = node;
      route = terminal.getState().route;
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
