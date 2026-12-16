import { PLAYER_OPERATION_EVENT, WRITE_CONTROL_SELECTOR } from "./player-operation-instrumentation.js";
export { PLAYER_OPERATION_EVENT, installPlayerRecoveryInstrumentation } from "./player-operation-instrumentation.js";



import {
  MARKET_PRICE_CHANGED,
  MARKET_SETTLEMENT_EVENT,
  UNCONFIRMED_TRADE,
  buildPlayerRecoveryPresentation,
  classifyPlayerRecovery
} from "./player-recovery-contract.js";

function setText(node, value) {
  if (node && node.textContent !== value) node.textContent = value;
}

function safeState(terminal) {
  try {
    return terminal.getState?.() || null;
  } catch {
    return null;
  }
}

export function installPlayerRecoveryController({ mount, terminal, config = {}, runtime = globalThis }) {
  if (!(mount instanceof runtime.HTMLElement)) return { destroy() {} };
  if (!terminal || typeof terminal.getState !== "function" || typeof terminal.refresh !== "function") {
    throw new TypeError("The Player recovery controller requires an active Player Terminal.");
  }

  let destroyed = false;
  let online = runtime.navigator?.onLine !== false;
  let operationRecovery = null;
  let tradeRecovery = null;
  let priceRecovery = null;
  let committedRecovery = null;
  let restoredUntil = 0;
  let noticeSignature = "";
  let renderScheduled = false;
  let countdownTimer = 0;
  const toastHost = runtime.document?.querySelector?.("[data-player-terminal-toast-host]") || null;

  function retireMarketRecovery() {
    if (tradeRecovery?.scope && !terminal.freshness.isCurrent(tradeRecovery.scope)) tradeRecovery = null;
    if (!priceRecovery) return;
    const state = safeState(terminal);
    if (state?.route !== "market" || (priceRecovery.scope && !terminal.freshness.isCurrent(priceRecovery.scope))) {
      priceRecovery = null;
      return;
    }
    // A scheduled directory read can recover a failed manual read. A chart read cannot.
    const status = state.data?.resourceStatus?.market;
    if (!priceRecovery.refreshing && priceRecovery.failedStatus && status !== priceRecovery.failedStatus
      && status?.state === "ready" && state.data.market) {
      priceRecovery = null;
      const focused = runtime.document.activeElement;
      if (focused?.dataset?.playerRecoveryAction === "refresh_market" && mount.contains(focused)) {
        mount.querySelector("[data-player-market-selected-asset]")?.focus();
      }
    }
  }

  function offerPriceRefresh() {
    if (safeState(terminal)?.route !== "market") return;
    priceRecovery = { scope: terminal.freshness?.capture(), presentation: MARKET_PRICE_CHANGED };
    scheduleRender();
  }

  function handleSettlement({ detail }) {
    if (typeof detail?.review !== "symbol") return;
    retireMarketRecovery();
    if (detail.outcome === "price_changed") {
      offerPriceRefresh();
      // Dismissal restores the trade button before the recovery notice renders.
      const offered = priceRecovery;
      Promise.resolve().then(() => {
        if (destroyed || !offered || currentPresentation() !== offered) return;
        const active = runtime.document.activeElement;
        if (active === runtime.document.body || active?.matches?.("[data-player-market-order-form] button[type=submit]")) {
          mount.querySelector('[data-player-recovery-action="refresh_market"]')?.focus();
        }
      });
      return;
    }
    if (detail.outcome === "unconfirmed" || detail.outcome === "confirmed") priceRecovery = null;
    if (detail.outcome === "unconfirmed") {
      // Only the open review can still resolve its own warning. If another
      // trade is outstanding, retain one session reminder for both.
      const other = tradeRecovery && tradeRecovery.review !== detail.review;
      tradeRecovery = { scope: terminal.freshness?.capture(), review: other ? null : detail.review };
      if (operationRecovery?.endpointKey === "marketOrder") operationRecovery = null;
    } else if (detail.outcome === "confirmed" && tradeRecovery?.review === detail.review) {
      tradeRecovery = null;
    }
    scheduleRender();
  }

  function currentPresentation() {
    retireMarketRecovery();
    if (!online) {
      return {
        presentation: buildPlayerRecoveryPresentation({ code: "OFFLINE" }, { online: false }),
        retryAvailableAt: 0
      };
    }
    if (operationRecovery) return operationRecovery;
    if (tradeRecovery || priceRecovery) {
      if (mount.querySelector("[data-player-market-order-dialog], [data-player-market-trade-status]")) return null;
      return tradeRecovery ? { presentation: UNCONFIRMED_TRADE } : priceRecovery;
    }
    if (committedRecovery) return committedRecovery;
    if (restoredUntil > Date.now()) {
      return {
        presentation: Object.freeze({
          kind: "connection_restored",
          eyebrow: "CONNECTION RESTORED",
          title: "Player actions are available again",
          detail: "Current information remains visible. Check the result of any unconfirmed action before submitting again.",
          tone: "green",
          action: "dismiss",
          actionLabel: "Dismiss",
          preserveData: true
        }),
        retryAvailableAt: 0
      };
    }
    return null;
  }

  function restoreOfflineControls() {
    mount.querySelectorAll("[data-player-recovery-disabled]").forEach((control) => {
      const wasDisabled = control.dataset.playerRecoveryWasDisabled === "true";
      if (!wasDisabled && "disabled" in control) control.disabled = false;
      if (control.dataset.playerRecoveryAddedAria === "true") control.removeAttribute("aria-disabled");
      if (control.dataset.playerRecoveryPreviousTitle) control.setAttribute("title", control.dataset.playerRecoveryPreviousTitle);
      else if (control.dataset.playerRecoveryAddedTitle === "true") control.removeAttribute("title");
      delete control.dataset.playerRecoveryDisabled;
      delete control.dataset.playerRecoveryWasDisabled;
      delete control.dataset.playerRecoveryAddedAria;
      delete control.dataset.playerRecoveryPreviousTitle;
      delete control.dataset.playerRecoveryAddedTitle;
    });
  }

  function applyOfflineControls() {
    if (online) {
      restoreOfflineControls();
      return;
    }
    mount.querySelectorAll(WRITE_CONTROL_SELECTOR).forEach((control) => {
      if (control.dataset.playerRecoveryDisabled === "true") return;
      control.dataset.playerRecoveryDisabled = "true";
      control.dataset.playerRecoveryWasDisabled = String(Boolean(control.disabled));
      if (!control.hasAttribute("aria-disabled")) control.dataset.playerRecoveryAddedAria = "true";
      if (control.hasAttribute("title")) control.dataset.playerRecoveryPreviousTitle = control.getAttribute("title") || "";
      else control.dataset.playerRecoveryAddedTitle = "true";
      if ("disabled" in control) control.disabled = true;
      control.setAttribute("aria-disabled", "true");
      control.setAttribute("title", "Offline: economic actions are paused until the connection returns.");
    });
  }

  function ensureNoticeRegion() {
    let region = mount.querySelector("[data-player-recovery-region]");
    if (!region) {
      region = runtime.document.createElement("section");
      region.className = "player-terminal-recovery-notice";
      region.dataset.playerRecoveryRegion = "true";
      mount.append(region);
    }
    return region;
  }

  function renderNotice() {
    const current = currentPresentation();
    if (!current) {
      mount.querySelector("[data-player-recovery-region]")?.remove();
      noticeSignature = "";
      return;
    }

    const { presentation, retryAvailableAt = 0 } = current;
    const remainingSeconds = retryAvailableAt > Date.now()
      ? Math.max(1, Math.ceil((retryAvailableAt - Date.now()) / 1000))
      : 0;
    const actionDisabled = presentation.action === "wait_online" || remainingSeconds > 0 || current.refreshing === true;
    const actionLabel = remainingSeconds > 0 ? `Check in ${remainingSeconds}s` : presentation.actionLabel;
    const signature = JSON.stringify([
      presentation.kind,
      presentation.eyebrow,
      presentation.title,
      presentation.detail,
      presentation.tone,
      presentation.action,
      actionLabel,
      actionDisabled
    ]);
    if (signature === noticeSignature && mount.querySelector("[data-player-recovery-region]")) return;
    noticeSignature = signature;

    const region = ensureNoticeRegion();
    region.className = `player-terminal-recovery-notice is-${presentation.tone}`;
    const marketNotice = presentation === UNCONFIRMED_TRADE || current === priceRecovery;
    if (marketNotice) region.className += " is-trade";
    region.dataset.recoveryKind = presentation.kind;
    region.setAttribute("role", presentation.tone === "red" ? "alert" : "status");
    region.setAttribute("aria-live", presentation.tone === "red" ? "assertive" : "polite");
    region.replaceChildren();

    const copy = runtime.document.createElement("div");
    const eyebrow = runtime.document.createElement("small");
    const title = runtime.document.createElement("strong");
    const detail = runtime.document.createElement("p");
    eyebrow.textContent = presentation.eyebrow;
    title.textContent = presentation.title;
    detail.textContent = presentation.detail;
    copy.append(eyebrow, title, detail);
    region.append(copy);

    if (presentation.action && presentation.action !== "session_handoff") {
      const button = runtime.document.createElement("button");
      button.type = "button";
      button.className = "player-terminal-secondary-button";
      button.dataset.playerRecoveryAction = presentation.action;
      button.textContent = actionLabel;
      button.disabled = actionDisabled;
      button.setAttribute("aria-disabled", String(actionDisabled));
      region.append(button);
    }
    if (marketNotice) {
      const hide = runtime.document.createElement("button");
      hide.type = "button";
      hide.className = "player-terminal-secondary-button";
      hide.dataset.playerRecoveryAction = current === priceRecovery ? "hide_price" : "hide_trade";
      hide.textContent = "Hide notice";
      region.append(hide);
    }
    if (current === priceRecovery && current.restoreRetryFocus) {
      current.restoreRetryFocus = false;
      if (runtime.document.activeElement === runtime.document.body) {
        region.querySelector('[data-player-recovery-action="refresh_market"]')?.focus();
      }
    }
  }

  function enhanceErrorSurface() {
    const state = safeState(terminal);
    if (!state) return;
    const errorPage = mount.querySelector(".player-terminal-error-page");
    if (state.status === "error" && errorPage) {
      const presentation = buildPlayerRecoveryPresentation(state.error, {
        online,
        scope: "read",
        operationLabel: "the Player Terminal connection"
      });
      setText(errorPage.querySelector("small"), presentation.eyebrow);
      setText(errorPage.querySelector("h2"), presentation.title);
      setText(errorPage.querySelector("p"), presentation.detail);
      const button = errorPage.querySelector("button");
      if (button) {
        setText(button, presentation.actionLabel || "Retry connection");
        const blocked = !online || presentation.action === "wait_online";
        button.disabled = blocked;
        button.setAttribute("aria-disabled", String(blocked));
      }
    }

    const routeError = state.routeErrors?.[state.route];
    const routePage = mount.querySelector(".player-terminal-route-error");
    if (routeError && routePage) {
      const presentation = buildPlayerRecoveryPresentation(routeError, {
        online,
        scope: "read",
        diagnostics: config.developerDiagnostics === true,
        operationLabel: state.route === "contracts" ? "Contracts" : "this section"
      });
      setText(routePage.querySelector("small"), presentation.eyebrow);
      setText(routePage.querySelector("h2"), presentation.title);
      setText(routePage.querySelector("p"), presentation.detail);
      const button = routePage.querySelector("button");
      if (button) {
        setText(button, presentation.actionLabel || "Retry this section");
        const blocked = !online || presentation.action === "wait_online";
        button.disabled = blocked;
        button.setAttribute("aria-disabled", String(blocked));
      }
    }
  }

  function detectCommittedRefreshWarning() {
    const selector = ".player-terminal-toast.is-amber, .player-terminal-connector-status p, .player-terminal-form-error";
    const roots = toastHost && toastHost !== mount ? [mount, toastHost] : [mount];
    const warningNodes = roots.flatMap((root) => [...root.querySelectorAll(selector)]);
    for (const node of warningNodes) {
      const text = String(node.textContent || "").toLowerCase();
      const confirmed = text.includes("action completed. some information")
        || text.includes("completed, but current")
        || text.includes("completed successfully") && text.includes("could not be refreshed");
      if (!confirmed) continue;
      committedRecovery = {
        presentation: buildPlayerRecoveryPresentation({}, {
          committed: true,
          operationLabel: "The confirmed action",
          scope: "write"
        }),
        retryAvailableAt: 0
      };
      break;
    }
  }

  function refreshDom() {
    if (destroyed) return;
    renderScheduled = false;
    applyOfflineControls();
    enhanceErrorSurface();
    detectCommittedRefreshWarning();
    renderNotice();
  }

  function scheduleRender() {
    if (destroyed || renderScheduled) return;
    renderScheduled = true;
    if (runtime.queueMicrotask) runtime.queueMicrotask(refreshDom);
    else Promise.resolve().then(refreshDom);
  }

  function handleOperation(event) {
    const detail = event?.detail || {};
    if (detail.phase === "succeeded") {
      if (operationRecovery?.endpointKey === detail.endpointKey) operationRecovery = null;
      scheduleRender();
      return;
    }
    if (detail.phase !== "failed" || detail.inlineRecovery) return;
    if (detail.marketPriceReview === true) return offerPriceRefresh();
    const error = detail.error || {};
    const kind = classifyPlayerRecovery(error, {
      idempotentWrite: detail.idempotentWrite === true,
      online,
      scope: "write"
    });
    if (["session_invalid", "invalid_request", "forbidden", "not_found", "cancelled", "write_failed"].includes(kind)) return;
    const presentation = buildPlayerRecoveryPresentation(error, {
      idempotentWrite: detail.idempotentWrite === true,
      online,
      operationLabel: detail.operationLabel,
      scope: "write"
    });
    operationRecovery = {
      endpointKey: detail.endpointKey,
      presentation,
      retryAvailableAt: presentation.retryAfterMs > 0 ? Date.now() + presentation.retryAfterMs : 0
    };
    scheduleRender();
  }

  async function refreshMarket(button) {
    const pending = priceRecovery;
    if (!pending || currentPresentation() !== pending || pending.refreshing) return;
    // WebKit can move focus to the document when a touch activates the button.
    const restoreFocus = runtime.document.activeElement === button || runtime.document.activeElement === runtime.document.body;
    pending.refreshing = true;
    pending.presentation = { ...MARKET_PRICE_CHANGED, actionLabel: "Refreshing Market…" };
    scheduleRender();
    let refreshed = false;
    try {
      // Refreshing this notice must never resubmit an order or remount the shell.
      const result = await terminal.refreshResources(["market"]);
      refreshed = Boolean(result?.data?.market) && !result.errors?.market;
    } catch {
      // Keep the read available unless navigation, session turnover or another review won.
    }
    retireMarketRecovery();
    if (destroyed || priceRecovery !== pending) return;
    if (refreshed) priceRecovery = null;
    else {
      pending.refreshing = false;
      pending.failedStatus = safeState(terminal)?.data?.resourceStatus?.market;
      pending.restoreRetryFocus = !online && restoreFocus && runtime.document.activeElement === runtime.document.body;
      pending.presentation = { ...MARKET_PRICE_CHANGED, detail: "We couldn’t refresh prices. Refresh Market before reviewing a new order." };
    }
    renderNotice();
    if (restoreFocus && runtime.document.activeElement === runtime.document.body) {
      const target = refreshed ? "[data-player-market-selected-asset]" : '[data-player-recovery-action="refresh_market"]';
      mount.querySelector(target)?.focus();
    }
  }

  async function retryOrRefresh(action) {
    if (!online) return;
    if (action === "dismiss") {
      operationRecovery = null;
      committedRecovery = null;
      restoredUntil = 0;
      scheduleRender();
      return;
    }
    const routeRetry = mount.querySelector('[data-player-action="retry-route"]');
    if (action === "retry" && routeRetry && !routeRetry.disabled) {
      routeRetry.click();
      return;
    }
    // Only read state here. The current form is not a receipt or the original write.
    const operationAtRefresh = operationRecovery;
    const committedAtRefresh = committedRecovery;
    try {
      await terminal.refresh();
      if (committedRecovery === committedAtRefresh) committedRecovery = null;
      if (action !== "check_result" && operationRecovery === operationAtRefresh) {
        operationRecovery = null;
      }
    } catch {
      // The terminal or operation instrumentation will publish the bounded recovery state.
    }
    scheduleRender();
  }

  function handleClick(event) {
    const button = event.target.closest?.("[data-player-recovery-action]");
    if (!button) return;
    event.preventDefault();
    if (button.disabled || button.getAttribute("aria-disabled") === "true") return;
    const action = button.dataset.playerRecoveryAction;
    if (action === "refresh_market") return void refreshMarket(button);
    if (action === "hide_trade" || action === "hide_price") {
      if (action === "hide_trade" && currentPresentation()?.presentation === UNCONFIRMED_TRADE) tradeRecovery = null;
      else if (action === "hide_price" && priceRecovery && currentPresentation() === priceRecovery) priceRecovery = null;
      else return;
      mount.querySelector("#player-main-content, [data-player-market-order-form] button[type=submit]")?.focus();
      scheduleRender();
      return;
    }
    void retryOrRefresh(action);
  }

  function handleOffline() {
    online = false;
    restoredUntil = 0;
    scheduleRender();
  }

  function handleOnline() {
    online = true;
    // The price notice owns the reconnect action, including when a review hides it.
    restoredUntil = priceRecovery ? 0 : Date.now() + 5000;
    scheduleRender();
    if (!restoredUntil) return;
    runtime.setTimeout?.(() => {
      if (restoredUntil <= Date.now()) {
        restoredUntil = 0;
        scheduleRender();
      }
    }, 5100);
  }

  function handleSessionInvalid() {
    priceRecovery = null;
    tradeRecovery = null;
    operationRecovery = null;
    committedRecovery = null;
    restoredUntil = 0;
    scheduleRender();
  }

  const observer = typeof runtime.MutationObserver === "function"
    ? new runtime.MutationObserver(scheduleRender)
    : null;
  observer?.observe(mount, { childList: true, subtree: true });
  if (toastHost && toastHost !== mount) observer?.observe(toastHost, { childList: true, subtree: true });
  runtime.addEventListener?.(PLAYER_OPERATION_EVENT, handleOperation);
  runtime.addEventListener?.("offline", handleOffline);
  runtime.addEventListener?.("online", handleOnline);
  runtime.addEventListener?.(config.sessionInvalidEvent || "econovaria:player-session-invalid", handleSessionInvalid);
  mount.addEventListener("click", handleClick, true);
  mount.addEventListener(MARKET_SETTLEMENT_EVENT, handleSettlement);
  countdownTimer = runtime.setInterval?.(scheduleRender, 1000) || 0;
  scheduleRender();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      observer?.disconnect();
      if (countdownTimer) runtime.clearInterval?.(countdownTimer);
      runtime.removeEventListener?.(PLAYER_OPERATION_EVENT, handleOperation);
      runtime.removeEventListener?.("offline", handleOffline);
      runtime.removeEventListener?.("online", handleOnline);
      runtime.removeEventListener?.(config.sessionInvalidEvent || "econovaria:player-session-invalid", handleSessionInvalid);
      mount.removeEventListener("click", handleClick, true);
      mount.removeEventListener(MARKET_SETTLEMENT_EVENT, handleSettlement);
      priceRecovery = null;
      tradeRecovery = null;
      restoreOfflineControls();
      mount.querySelector("[data-player-recovery-region]")?.remove();
    }
  };
}
