import { createManualContractSubmission } from "./features/contracts/manual-contract-submission.js";
import { createInventoryInspectionView } from "./features/inventory/inventory-inspection.js";
import { createInventoryRelationships } from "./features/inventory/inventory-relationships.js";
import { createNewsWorkspace } from "./features/news/news-workspace.js";
import { createWorldCountryInspection } from "./features/world/world-country-inspection.js";
import { createMessageControls } from "./features/messages/message-composer-flow.js";
import { captureMessageView } from "./features/messages/message-view-state.js";
import { PlayerApi } from "./api/player-api.js";
import { createResourceFreshnessCoordinator } from "./api/resource-freshness-coordinator.js";
import { normalizeApiError } from "./api/errors.js";
import { isRouteEnabled } from "./api/capabilities.js";
import { renderShell } from "./components/layout.js";
import { renderModal } from "./components/modal.js";
import { renderConnectionError, renderSkeletonPage } from "./components/ui.js";
import { escapeHtml } from "./core/format.js";
import { focusableElements, selectorForElement } from "./core/dom.js";
import { navigate, readRoute } from "./core/router.js";
import { createStore } from "./core/store.js";
import { createPlayerTerminalLifecycle } from "./core/player-terminal-lifecycle.js";
import { subscribeTerminalRender } from "./core/terminal-render-subscription.js";
import { workRoutePublication } from "./core/work-route-publication.js";
import { applyCapabilityControls } from "./core/capability-controls.js";
import { ROUTE_TITLES, renderPlayerRoute } from "./core/route-renderer.js";
import { handleStoreItemMediaError } from "./features/store/store-artwork.js";
import { createPlayerTerminalActions } from "./core/player-terminal-actions.js";
import { createPlayerTerminalForms } from "./core/player-terminal-forms.js";
import { publishMarketWorkspace } from "./features/market/market-quote-publication.js";
import { MARKET_CHART_RANGES } from "./features/market/price-history.js";
import { selectedMarketInstrument } from "./features/market/selected-market-history.js";
import { canReadPendingStoryChoices } from "./features/chronicle/chronicle-read-model.js";
import { isStoryDecisionContract, readStoryContractRef } from "./features/contracts/story-presentation.js";

function readStoredBoolean(key, fallback = false) {
  try {
    const value = globalThis.localStorage?.getItem(key);
    return value === null ? fallback : value === "true";
  } catch {
    return fallback;
  }
}

function initialMarkup(label = "INITIALIZING PLAYER TERMINAL") {
  return `<div class="player-terminal-overview player-terminal-loading-shell" role="status" aria-live="polite"><div class="player-terminal-loading-brand"><span>E</span><div><strong>ECONOVARIA</strong><small>${escapeHtml(label)}</small></div></div>${renderSkeletonPage()}</div>`;
}

export function createPlayerTerminal({ mount, config, freshness = createResourceFreshnessCoordinator() }) {
  if (!(mount instanceof HTMLElement)) throw new TypeError("A valid player terminal mount element is required.");

  const api = new PlayerApi(config, { freshness, deferFreshnessSettlement: true });
  const shellRenderListeners = new Set();
  const notifyShellRendered = () => {
    for (const listener of shellRenderListeners) listener();
  };
  const store = createStore({
    status: "loading",
    route: readRoute(),
    data: null,
    error: null,
    routeLoading: {},
    routeErrors: {},
    modal: null,
    ui: {
      sidebarCollapsed: readStoredBoolean("econovaria.player.sidebarCollapsed", false),
      notificationsOpen: false,
      mobileMenuOpen: false,
      newsCategory: "All",
      newsId: "news-1",
      marketAssetId: "nova",
      marketSector: "All",
      storeCategory: "All",
      contractTab: "",
      contractId: "ctr-101",
      inventoryCategory: "All",
      marketplaceCategory: "All",
      marketplaceListingId: "listing-1",
      messageThreadId: "thread-1",
      loanOfferId: "loan-offer-1",
      craftingRecipeId: "recipe-1",
      progressionTab: "Overview"
    }
  });

  let clockTimer = 0;
  let pendingFocusSelector = "";
  let restoreFocusSelector = "";
  let pendingStoryContract = null;
  const lifecycle = createPlayerTerminalLifecycle({ api, store, config, freshness, mount, showToast, openConnectionModal });
  const { capture, current, obsolete, deferEffect, queueFrame, focusCurrent,
    loadData, loadRouteData, connectSession, refreshResources } = lifecycle;
  const manualSubmission = createManualContractSubmission({ mount, store, api, lifecycle, render: () => render(), updateUi, preview: config.usePreviewData });
  const inventoryInspection = createInventoryInspectionView({ mount, getState: store.getState, queueFrame, selectorForElement });
  const inventoryRelated = createInventoryRelationships({ mount, store, api, lifecycle, inventoryInspection, render: () => render() });
  const news = createNewsWorkspace({ mount, store, api, lifecycle, render: () => render(), selectorForElement, openModal });
  const worldCountryInspection = createWorldCountryInspection({ store, api, lifecycle });
  const { handleClick } = createPlayerTerminalActions({
    store, mount, config, lifecycle, showToast, updateUi, rememberFocus,
    restoreFocus, focusElement, prepareRouteFocus, openPendingStoryContract, openModal, news, inventoryRelated, worldCountryInspection
  });
  const messages = createMessageControls({ mount, api, store, lifecycle, render: () => render(), preview: config.usePreviewData });
  const { handleInput, handleSubmit } = createPlayerTerminalForms({ store, mount, showToast, executeEndpoint: messages.executeEndpoint });

  function focusElement(element) {
    pendingFocusSelector = selectorForElement(element);
  }

  function prepareRouteFocus() {
    restoreFocusSelector = "";
    pendingFocusSelector = "#player-main-content";
  }

  function rememberFocus(element) {
    restoreFocusSelector = selectorForElement(element) || restoreFocusSelector;
  }

  function restoreFocus() {
    if (!restoreFocusSelector) return;
    pendingFocusSelector = restoreFocusSelector;
    restoreFocusSelector = "";
  }

  function openModal(modal, opener = null) {
    if (opener) rememberFocus(opener);
    inventoryInspection.rememberOpeningPosition(modal);
    store.setState((state) => ({
      ...state,
      ui: { ...state.ui, notificationsOpen: false, mobileMenuOpen: false },
      modal
    }));
  }

  function focusAfterRender(state) {
    if (state.modal?.type === "country") {
      const dialog = mount.querySelector('[aria-labelledby="countryModalTitle"]');
      dialog?.setAttribute("tabindex", "-1");
      if (!dialog?.contains(document.activeElement)) dialog?.querySelector('[data-player-local-action="close-modal"]')?.focus({ preventScroll: true });
      return;
    }
    queueFrame(() => {
      if (store.getState().modal?.type === "country") return;
      if (state.status === "error") {
        focusCurrent(mount);
        return;
      }
      if (state.modal) {
        const modal = mount.querySelector(".player-terminal-modal");
        modal?.setAttribute("tabindex", "-1");
        if (state.modal.type === "inventoryInspection") {
          if (!modal?.contains(document.activeElement)) modal?.querySelector('[data-player-local-action="close-modal"]')?.focus({ preventScroll: true });
        } else focusCurrent(modal);
        return;
      }
      if (state.ui.mobileMenuOpen) {
        focusCurrent(mount.querySelector(".player-terminal-mobile-sheet > section"));
        return;
      }
      if (state.ui.notificationsOpen) {
        mount.querySelector("[data-player-notification-drawer]")?.focus();
        return;
      }
      if (pendingFocusSelector) {
        const selector = pendingFocusSelector;
        pendingFocusSelector = "";
        let target = mount.querySelector(selector);
        if (!target && selector.startsWith("[data-player-inventory-inspect=")) {
          target = mount.querySelector('[data-page="inventory"] h2');
          target?.setAttribute("tabindex", "-1");
        }
        target?.focus({ preventScroll: true });
      }
    });
  }

  function render(previous, state = store.getState()) {
    if (publishMarketWorkspace(mount, previous, state, config)) return;
    const work = workRoutePublication(previous, state);
    if (work === "unchanged") return;
    const capabilities = state.data?.capabilities;
    const newsView = news.view(state);
    const manualContractView = manualSubmission.view(state);
    const inventoryModal = inventoryRelated.modal(state);
    const modal = worldCountryInspection.view(inventoryModal, state);
    const previousCountry = modal?.worldMacro && mount.querySelector(".player-terminal-world-country-inspector");
    const countryFocus = previousCountry && previousCountry.contains(document.activeElement) ? selectorForElement(document.activeElement) : "";
    const countryScroll = previousCountry?.querySelector?.(".player-terminal-modal-body")?.scrollTop;
    const inventoryRoute = inventoryRelated.routeContext(state);
    const restoreInventoryView = inventoryInspection.beforeRender(state);
    news.beforeRender(state);
    const messageView = messages.beforeRender(state);
    if (state.status === "loading" || state.status === "waiting") {
      mount.innerHTML = initialMarkup(state.status === "waiting" ? "AWAITING EXISTING PLAYER SESSION" : "INITIALIZING PLAYER TERMINAL");
      mount.setAttribute("aria-busy", "true");
      document.title = state.status === "waiting" ? "Connecting · Econovaria Player Terminal" : "Loading · Econovaria Player Terminal";
      notifyShellRendered();
      return;
    }

    if (state.status === "error") {
      mount.innerHTML = `<div class="player-terminal-overview player-terminal-error-shell">${renderConnectionError(state.error)}</div>`;
      mount.removeAttribute("aria-busy");
      document.title = "Connection problem · Econovaria Player Terminal";
      notifyShellRendered();
      focusAfterRender(state);
      return;
    }

    let pageHtml;
    if (state.routeLoading[state.route]) {
      pageHtml = renderSkeletonPage();
    } else if (state.routeErrors[state.route] && !newsView?.target && !inventoryRoute) {
      pageHtml = `<section class="player-terminal-page player-terminal-route-error" role="alert"><small>SECTION UNAVAILABLE</small><h2>${escapeHtml(ROUTE_TITLES[state.route] || "Player view")} could not be loaded</h2><p>Try again or open another section.</p><button class="player-terminal-primary-button" type="button" data-player-action="retry-route">Retry this section</button></section>`;
    } else {
      try {
        const target = state.ui.storyChoiceTarget;
        const routeUi = target && !current(target.ticket)
          ? { ...state.ui, storyChoiceTarget: null, contractTab: "", contractId: "" } : state.ui;
        const ui = { ...routeUi, ...inventoryRoute?.ui, manualContractView, messageView };
        const data = newsView ? { ...state.data, news: newsView } :
          inventoryRoute?.retry ? { ...state.data, [state.route]: null } : state.data;
        pageHtml = renderPlayerRoute({ route: state.route, data, ui, config });
      } catch (error) {
        if (config.developerDiagnostics) console.error(`Failed to render player route ${state.route}`, error);
        pageHtml = `<section class="player-terminal-page player-terminal-route-error" role="alert"><small>VIEW COULD NOT BE RENDERED</small><h2>${escapeHtml(ROUTE_TITLES[state.route] || "Player view")} is temporarily unavailable</h2><p>The page received incomplete or invalid data.</p><button class="player-terminal-primary-button" type="button" data-player-action="retry-route">Retry this section</button></section>`;
      }
    }
    const openWorkforce = state.route === "business"
      ? mount.querySelector("[data-player-workforce-disclosure][open]")
      : null;
    const workforceSummaryFocused = openWorkforce?.querySelector("summary") === document.activeElement;
    const restoreMessageView = state.route === "messages" ? captureMessageView(mount) : null;
    const host = work === "page" && !modal && mount.querySelector(".player-terminal-page-host");
    if (host) host.innerHTML = pageHtml;
    else mount.innerHTML = `${renderShell({ route: state.route, data: state.data, pageHtml, ui: state.ui, config })}${renderModal(modal, config)}`;
    const countryDialog = modal?.worldMacro && mount.querySelector(".player-terminal-world-country-inspector");
    const countryBody = countryScroll && countryDialog?.querySelector(".player-terminal-modal-body");
    if (countryBody) countryBody.scrollTop = countryScroll;
    if (countryFocus) countryDialog?.querySelector(countryFocus)?.focus({ preventScroll: true });
    if (openWorkforce) {
      const replacement = mount.querySelector("[data-player-workforce-disclosure]");
      if (replacement) {
        replacement.open = true;
        if (workforceSummaryFocused) replacement.querySelector("summary")?.focus({ preventScroll: true });
      }
    }
    mount.querySelectorAll("[data-player-form]").forEach((form) => { form.noValidate = true; });
    messages.afterRender();
    applyCapabilityControls(mount, state.data.capabilities);
    const appRoot = mount.querySelector(".player-terminal-app-root");
    const shell = mount.querySelector(".player-terminal-shell");
    const mobileNav = mount.querySelector(".player-terminal-mobile-nav");
    if (state.modal && appRoot) {
      appRoot.inert = true;
      appRoot.setAttribute("aria-hidden", "true");
    } else if (state.ui.mobileMenuOpen) {
      if (shell) { shell.inert = true; shell.setAttribute("aria-hidden", "true"); }
      if (mobileNav) { mobileNav.inert = true; mobileNav.setAttribute("aria-hidden", "true"); }
    }
    restoreMessageView?.({ preserveFocus: !state.modal && !state.ui.mobileMenuOpen && !state.ui.notificationsOpen });
    mount.removeAttribute("aria-busy");
    document.title = `${ROUTE_TITLES[state.route] || "Dashboard"} · Econovaria Player Terminal`;
    updateClock();
    notifyShellRendered();
    focusAfterRender(state);
    restoreInventoryView?.();
    inventoryRelated.afterRender();
    news.afterRender();
  }

  function updateClock() {
    const clock = mount.querySelector("[data-player-clock]");
    if (clock) {
      clock.textContent = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date());
    }
  }

  function showToast(message, tone = "cyan") {
    if (freshness && lifecycle.destroyed) return;
    mount.querySelector(".player-terminal-toast")?.remove();
    const toast = document.createElement("div");
    toast.className = `player-terminal-toast is-${tone}`;
    toast.setAttribute("role", tone === "red" ? "alert" : "status");
    toast.setAttribute("aria-live", tone === "red" ? "assertive" : "polite");
    toast.textContent = message;
    mount.append(toast);
    deferEffect(() => toast.classList.add("is-visible"), 10);
    deferEffect(() => {
      toast.classList.remove("is-visible");
      deferEffect(() => toast.remove(), 250);
    }, 2600);
  }

  function openConnectionModal(error, opener = null) {
    rememberFocus(opener);
    store.setState((state) => ({ ...state, ui: { ...state.ui, notificationsOpen: false, mobileMenuOpen: false }, modal: {
      type: "connection",
      endpointKey: error.endpointKey,
      method: error.method,
      path: error.path,
      payload: error.payload,
      developerDiagnostics: config.developerDiagnostics
    }}));
  }

  function updateUi(patch, focusTarget = null) {
    if (focusTarget) pendingFocusSelector = selectorForElement(focusTarget);
    store.setState((state) => ({ ...state, ui: { ...state.ui, ...patch } }));
  }

  function closeTopOverlay() {
    const state = store.getState();
    if (state.modal?.type === "storyCutscene") {
      mount.dispatchEvent(new CustomEvent("econovaria:player-story-close-request", {
        bubbles: true,
        detail: {
          deliveryId: state.modal.delivery?.deliveryId || "",
          requiresAcknowledgement: state.modal.delivery?.requiresAcknowledgement === true
        }
      }));
      return true;
    }
    if (state.modal) {
      restoreFocus();
      store.setState({ modal: null });
      return true;
    }
    if (state.ui.mobileMenuOpen) {
      restoreFocus();
      updateUi({ mobileMenuOpen: false });
      return true;
    }
    if (state.ui.notificationsOpen) {
      restoreFocus();
      updateUi({ notificationsOpen: false });
      return true;
    }
    return false;
  }

  function handleKeyDown(event) {
    const state = store.getState();
    if (event.key === "Escape" && closeTopOverlay()) {
      event.preventDefault();
      return;
    }
    const keyboardCountry = event.target.closest?.("[data-player-country]");
    if (keyboardCountry && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      keyboardCountry.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      return;
    }
    if (event.key !== "Tab") return;
    const overlay = state.modal ? mount.querySelector(".player-terminal-modal") : state.ui.mobileMenuOpen ? mount.querySelector(".player-terminal-mobile-sheet > section") : null;
    if (!overlay) return;
    const focusables = focusableElements(overlay);
    if (!focusables.length) {
      event.preventDefault();
      overlay.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleResize() {
    const state = store.getState();
    if (globalThis.innerWidth > 860 && state.ui.mobileMenuOpen) {
      restoreFocusSelector = "";
      updateUi({ mobileMenuOpen: false });
    }
  }

  function openPendingStoryContract(contractKey, { storyContractRef } = {}) {
    const state = store.getState();
    const view = state.data?.storyChronicleView;
    if (state.route !== "chronicle" || state.status !== "ready" || state.modal || !canReadPendingStoryChoices(state.data?.capabilities)) return;
    const linked = view?.section === "deliveries" && isStoryDecisionContract(contractKey) && readStoryContractRef(storyContractRef);
    const listed = storyContractRef === undefined && view?.section === "pending" &&
      view.lanes.pending?.page?.pendingChoices.find((choice) => choice.contractKey === contractKey);
    if (!linked && !listed) return;
    const reference = linked ? storyContractRef : listed.storyContractRef;
    pendingStoryContract = { contractKey, ...(reference ? { storyContractRef: reference } : {}), ticket: capture() };
    navigate("contracts");
  }

  function handleHashChange() {
    const route = readRoute();
    const previous = store.getState();
    const target = route === "contracts" && previous.route === "chronicle" && pendingStoryContract && current(pendingStoryContract.ticket)
      ? pendingStoryContract : null;
    pendingStoryContract = null;
    if (previous.status === "ready" && !isRouteEnabled(previous.data?.capabilities, route)) {
      if (route !== "dashboard") navigate("dashboard");
      showToast("That section is not enabled for the current game.", "amber");
      return;
    }
    prepareRouteFocus();
    const inventory = inventoryRelated.transition(route, previous);
    if (inventory.itemId) restoreFocusSelector = `[data-player-inventory-inspect="${CSS.escape(inventory.itemId)}"]`;
    const preservePosition = inventory.ownsScroll || (route === "news" && previous.route !== route && news.hasReturnPosition());
    const force = route === "contracts" || Boolean(target || inventory.force);
    const leavingPendingChoices = previous.route === "chronicle" && route !== "chronicle" && previous.data?.storyChronicleView?.section === "pending";
    store.setState((state) => ({
      ...state, route, modal: inventory.modal || null,
      ...(leavingPendingChoices ? { data: { ...state.data, storyChronicleView: undefined } } : {}),
      routeLoading: force ? { ...state.routeLoading, [route]: true } : state.routeLoading,
      ui: { ...state.ui, ...inventory.ui, notificationsOpen: false, mobileMenuOpen: false, storyChoiceTarget: target,
        ...(target ? { contractTab: "Active", contractId: target.contractKey } : {}) },
    }));
    if (previous.status === "ready") void loadRouteData(route, { force });
    if (!preservePosition) queueFrame(() => {
      if (store.getState().route === route) globalThis.scrollTo?.({ top: 0, left: 0, behavior: "auto" });
    });
  }

  function handleOffline() { showToast("Connection lost. Read-only content remains available.", "red"); }
  function handleOnline() { showToast("Connection restored. You can retry pending actions.", "green"); }

  mount.addEventListener("click", handleClick);
  mount.addEventListener("submit", handleSubmit);
  mount.addEventListener("input", handleInput);
  mount.addEventListener("keydown", handleKeyDown);
  mount.addEventListener("error", handleStoreItemMediaError, true);
  globalThis.addEventListener("hashchange", handleHashChange);
  globalThis.addEventListener("resize", handleResize);
  globalThis.addEventListener("offline", handleOffline);
  globalThis.addEventListener("online", handleOnline);
  const handleSessionReady = (event) => {
    const operation = connectSession(event?.detail), ticket = capture();
    operation.catch((error) => { if (current(ticket) && !obsolete(error)) store.setState({ status: "error", error: normalizeApiError(error) }); });
  };
  globalThis.addEventListener(config.sessionReadyEvent, handleSessionReady);
  const unsubscribe = subscribeTerminalRender(store, (previous, state) => {
    if (!messages.deferInboxPublication(previous, state)) render(previous, state);
  });
  render();
  loadData();
  clockTimer = globalThis.setInterval(updateClock, 1000);

  return {
    freshness,
    refresh: loadData,
    refreshResources, connectSession, hasForcedRouteRead: lifecycle.hasForcedRouteRead,
    getState: store.getState,
    subscribe: store.subscribe,
    subscribeShellRender(listener) {
      shellRenderListeners.add(listener);
      return () => shellRenderListeners.delete(listener);
    },
    requestRender: () => render(),
    setMarketChartRange(range) {
      const state = store.getState();
      if (state.status !== "ready" || state.route !== "market" || !MARKET_CHART_RANGES.includes(range)) return;
      const asset = selectedMarketInstrument(state.data, state.ui);
      if (asset) updateUi({ marketChartRange: { assetId: asset.id, currency: asset.listingCurrencyCode, range } });
    },
    openLinkedStoryContract(contractKey, storyContractRef) {
      openPendingStoryContract(contractKey, { storyContractRef });
    },
    openModal,
    closeModal() {
      restoreFocus();
      store.setState({ modal: null });
    },
    showToast,
    navigate(route) {
      const state = store.getState();
      if (state.status === "ready" && !isRouteEnabled(state.data?.capabilities, route)) return false;
      navigate(route);
      return true;
    },
    destroy() {
      messages.destroy();
      news.destroy();
      worldCountryInspection.destroy();
      inventoryRelated.destroy();
      lifecycle.destroy();
      clearInterval(clockTimer);
      manualSubmission.destroy();
      mount.removeEventListener("click", handleClick);
      mount.removeEventListener("submit", handleSubmit);
      mount.removeEventListener("input", handleInput);
      mount.removeEventListener("keydown", handleKeyDown);
      mount.removeEventListener("error", handleStoreItemMediaError, true);
      globalThis.removeEventListener("hashchange", handleHashChange);
      globalThis.removeEventListener("resize", handleResize);
      globalThis.removeEventListener("offline", handleOffline);
      globalThis.removeEventListener("online", handleOnline);
      globalThis.removeEventListener(config.sessionReadyEvent, handleSessionReady);
      unsubscribe();
      shellRenderListeners.clear();
      mount.innerHTML = "";
    }
  };
}
