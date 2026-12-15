import { isRouteEnabled } from "../api/capabilities.js";
import { canReadPlayerNews } from "../api/public-news-contract.js";
import { isResourceReady } from "../api/resource-status.js";
import { dispatchHostEvent } from "../api/session-handoff.js";
import { navigate } from "./router.js";
import { readInventoryInspection } from "../features/inventory/inventory-inspection.js";
import { openPaymentReceipt } from "../features/loans/payment-outcome.js";

function storeBoolean(key, value) {
  try { globalThis.localStorage?.setItem(key, String(Boolean(value))); } catch { /* Storage can be unavailable in restricted previews. */ }
}

// Delegated click dispatch stays ordered; feature capture handlers run before it.
// Focus state and listener lifetime remain owned by the terminal shell.
export function createPlayerTerminalActions({
  store, mount, config, lifecycle, showToast, updateUi, rememberFocus,
  restoreFocus, focusElement, prepareRouteFocus, openPendingStoryContract, openModal, news, inventoryRelated, worldCountryInspection
}) {
  const { loadData, loadRouteData, executeEndpoint } = lifecycle;

  async function handleLocalAction(action, target) {
    const state = store.getState();
    switch (action) {
      case "toggle-sidebar": {
        const nextCollapsed = !state.ui.sidebarCollapsed;
        storeBoolean("econovaria.player.sidebarCollapsed", nextCollapsed);
        updateUi({ sidebarCollapsed: nextCollapsed }, target);
        break;
      }
      case "toggle-notifications": {
        const opening = !state.ui.notificationsOpen;
        if (opening) rememberFocus(target); else restoreFocus();
        updateUi({ notificationsOpen: opening, mobileMenuOpen: false });
        break;
      }
      case "toggle-mobile-menu": {
        const opening = !state.ui.mobileMenuOpen;
        if (opening) rememberFocus(target); else restoreFocus();
        updateUi({ mobileMenuOpen: opening, notificationsOpen: false });
        break;
      }
      case "close-modal":
        restoreFocus();
        store.setState({ modal: null });
        break;
      case "refresh-world-country":
        await worldCountryInspection?.refresh(target);
        break;
      case "copy-game-code": {
        const code = target.closest("[data-game-code]")?.dataset.gameCode || state.data.session.gameCode;
        try {
          await navigator.clipboard.writeText(code);
          showToast(`Game code ${code} copied.`, "amber");
        } catch {
          showToast(`Game code: ${code}. Clipboard access is unavailable.`, "amber");
        }
        break;
      }
      case "download-transactions":
        showToast("Transaction export is not available in this game.", "amber");
        break;
      case "market-search":
        showToast("Market search is not available in this game.", "amber");
        break;
      case "message-search":
        showToast("Message search is not available in this game.", "amber");
        break;
      case "message-attachment":
        showToast("Message attachments are not available in this game.", "amber");
        break;
      case "chart-range":
        showToast(`${target.dataset.range || "Selected"} chart history is not available in this game.`, "amber");
        break;
      default:
        break;
    }
  }

  async function handleClick(event) {
    const stateAtClick = store.getState();
    const interactiveTarget = event.target.closest("button, a, summary, input, select, textarea");

    if (stateAtClick.modal && event.target.matches("[data-player-modal-backdrop]")) {
      if (stateAtClick.modal.type === "storyCutscene") {
        mount.dispatchEvent(new CustomEvent("econovaria:player-story-close-request", {
          bubbles: true,
          detail: {
            deliveryId: stateAtClick.modal.delivery?.deliveryId || "",
            requiresAcknowledgement: stateAtClick.modal.delivery?.requiresAcknowledgement === true
          }
        }));
      } else {
        restoreFocus();
        store.setState({ modal: null });
      }
      return;
    }

    if (event.target.closest("[data-view-loan-receipt]")) {
      event.preventDefault();
      openPaymentReceipt(mount, stateAtClick);
      return;
    }

    // Open the existing authoritative plan without rerendering payment drafts.
    const forecastLink = event.target.closest('[data-loan-forecast-link]');
    if (forecastLink) {
      event.preventDefault();
      const id = forecastLink.dataset.loanForecastLink;
      if (stateAtClick.route !== 'loans' || stateAtClick.status !== 'ready' || stateAtClick.modal || forecastLink.disabled || !/^lon_[0-9a-f]{32}$/u.test(id || '')) return;
      const loans = stateAtClick.data?.loans;
      if (!Array.isArray(loans?.activeLoans) || loans.activeLoans.filter((row) => row?.id === id).length !== 1) return;
      const rows = Array.isArray(loans.repaymentForecast?.facilities) ? loans.repaymentForecast.facilities.filter((row) => row?.id === id) : [];
      if (rows.length !== 1 || rows[0].state !== 'available') return;
      const destinations = mount.querySelectorAll(`[data-loan-forecast="${id}"]`);
      if (destinations.length !== 1) return;
      const destination = destinations[0];
      const summary = destination.querySelector('summary');
      if (!summary) return;
      destination.open = true;
      summary.focus({ preventScroll: true });
      summary.scrollIntoView({ block: 'center', behavior: 'auto' });
      return;
    }

    if (stateAtClick.ui.notificationsOpen && !event.target.closest('[data-player-notification-drawer], [data-player-local-action="toggle-notifications"]')) {
      restoreFocus();
      updateUi({ notificationsOpen: false });
    }

    // Workspace anchors are in-page navigation, not terminal route hashes.
    const workspaceLink = event.target.closest("[data-business-workspace-link]");
    if (workspaceLink) {
      event.preventDefault();
      const section = workspaceLink.dataset.businessWorkspaceLink;
      const sections = ["overview", "products", "stockroom", "procurement", "production", "workforce", "equipment", "sales", "finance", "governance", "activity"];
      if (stateAtClick.route !== "business" || stateAtClick.status !== "ready" || stateAtClick.modal || !sections.includes(section)) return;
      const destination = mount.querySelector(`[data-business-workspace-section="${section}"]`);
      if (!destination) return;
      destination.setAttribute("tabindex", "-1");
      destination.focus({ preventScroll: true });
      destination.scrollIntoView({ block: "start", behavior: "auto" });
      return;
    }

    const routeButton = event.target.closest("[data-route]");
    if (routeButton) {
      if (!isRouteEnabled(stateAtClick.data?.capabilities, routeButton.dataset.route)) {
        showToast("That section is not enabled for the current game.", "amber");
        return;
      }
      prepareRouteFocus();
      updateUi({ mobileMenuOpen: false, notificationsOpen: false });
      navigate(routeButton.dataset.route);
      return;
    }

    // Chronicle owns focus for its history controls when a read replaces the page.
    if (interactiveTarget && !interactiveTarget.closest('[data-page="chronicle"]')) focusElement(interactiveTarget);

    const localAction = event.target.closest("[data-player-local-action]");
    if (localAction) {
      await handleLocalAction(localAction.dataset.playerLocalAction, localAction);
      return;
    }

    const relatedCountry = event.target.closest("[data-player-news-country]");
    if (relatedCountry) return news.openRelated("country", relatedCountry.dataset.playerNewsCountry, relatedCountry);
    const relatedTicker = event.target.closest("[data-player-news-ticker]");
    if (relatedTicker) return news.openRelated("ticker", relatedTicker.dataset.playerNewsTicker, relatedTicker);

    const countryButton = event.target.closest("[data-player-country]");
    if (countryButton) {
      const { status, route, data, modal } = store.getState();
      if (status !== "ready" || modal) return;
      const available = (key) => config?.usePreviewData === true || isResourceReady(data, key);
      const fromWorld = route === "world";
      if (fromWorld && !available("countries")) return;
      const matches = (data.countries || []).filter((item) => item.id === countryButton.dataset.playerCountry);
      if (matches.length !== 1) return;
      const [country] = matches;
      const relatedAvailability = fromWorld ? { assets: available("market"), news: available("news"), contracts: available("contracts") } : null;
      const relatedAssets = relatedAvailability?.assets === false ? [] : (data.market?.assets || [])
        .filter((asset) => country.relatedAssetIds?.includes(asset.id));
      const relatedNews = relatedAvailability?.news === false ? [] : (data.news?.items || [])
        .filter((item) => country.eventIds?.includes(item.id));
      const relatedContracts = relatedAvailability?.contracts === false ? [] : (data.contracts?.items || [])
        .filter((item) => item.location === country.name || item.location === "All Nations").slice(0, 3);
      const worldOptions = fromWorld ? {
        relatedAvailability, canOpenNews: isRouteEnabled(data.capabilities, "news"), worldMacro: worldCountryInspection?.begin(country)
      } : {};
      return openModal({ type: "country", country, relatedAssets, relatedNews, relatedContracts, ...worldOptions }, countryButton);
    }

    const newsCategory = event.target.closest("[data-player-news-category]");
    if (newsCategory) {
      updateUi({ newsCategory: newsCategory.dataset.playerNewsCategory, newsId: "" });
      return;
    }

    const newsSelect = event.target.closest("[data-player-news-select]");
    if (newsSelect) {
      updateUi({ newsId: newsSelect.dataset.playerNewsSelect });
      return;
    }

    const newsLink = event.target.closest("[data-player-news-link]");
    if (newsLink) {
      if (!canReadPlayerNews(stateAtClick.data?.capabilities)) return;
      const id = newsLink.dataset.playerNewsLink;
      news.openLinked(id);
      updateUi({ newsId: id, newsCategory: "All" });
      navigate("news");
      return;
    }

    const marketLink = event.target.closest("[data-player-market-link]");
    if (marketLink) {
      updateUi({ marketAssetId: marketLink.dataset.playerMarketLink });
      navigate("market");
      return;
    }

    const marketAsset = event.target.closest("[data-player-market-select]");
    if (marketAsset) {
      updateUi({ marketAssetId: marketAsset.dataset.playerMarketSelect });
      return;
    }

    const marketSector = event.target.closest("[data-player-market-sector]");
    if (marketSector) {
      updateUi({ marketSector: marketSector.dataset.playerMarketSector });
      return;
    }

    const storeCategory = event.target.closest("[data-player-store-category]");
    if (storeCategory) {
      updateUi({ storeCategory: storeCategory.dataset.playerStoreCategory });
      return;
    }

    const contractTab = event.target.closest("[data-player-contract-tab]");
    if (contractTab) {
      inventoryRelated?.selectContract();
      updateUi({ contractTab: contractTab.dataset.playerContractTab, contractId: "", storyChoiceTarget: null });
      return;
    }

    const contractSelect = event.target.closest("[data-player-contract-select]");
    if (contractSelect) {
      const { playerContractSelect: contractKey } = contractSelect.dataset;
      if (stateAtClick.route === "chronicle") openPendingStoryContract(contractKey);
      else {
        inventoryRelated?.selectContract();
        const displayedTab = stateAtClick.ui.storyChoiceTarget && stateAtClick.data.contracts?.items.find(({ id }) => id === contractKey)?.status;
        updateUi({ contractId: contractKey, storyChoiceTarget: null, ...(displayedTab ? { contractTab: displayedTab } : {}) });
      }
      return;
    }

    if (event.target.closest("[data-player-inventory-recipes]")) return inventoryRelated.load("recipes");
    if (event.target.closest("[data-player-inventory-acquisitions]")) return inventoryRelated.load("acquisitions");
    if (event.target.closest("[data-player-inventory-crafting-acquisitions]")) return inventoryRelated.load("craftingAcquisitions");
    if (event.target.closest("[data-player-inventory-marketplace-acquisitions]")) return inventoryRelated.load("marketplaceAcquisitions");
    const relatedRecipe = event.target.closest("[data-player-inventory-recipe]");
    if (relatedRecipe) return inventoryRelated.openDestination("crafting", relatedRecipe.dataset.playerInventoryRecipe);
    if (event.target.closest("[data-player-inventory-store-lookup]")) return inventoryRelated.load("catalog");
    const relatedStore = event.target.closest("[data-player-inventory-store-item]");
    if (relatedStore) return inventoryRelated.openDestination("store", relatedStore.dataset.playerInventoryStoreItem);
    if (event.target.closest("[data-player-inventory-contract-reward-lookup]")) return inventoryRelated.load("contractRewards");
    if (event.target.closest("[data-player-inventory-contract-lookup]")) return inventoryRelated.load("contracts");
    const relatedContract = event.target.closest("[data-player-inventory-contract]");
    if (relatedContract) return inventoryRelated.openDestination("contracts", relatedContract.dataset.playerInventoryContract);
    if (event.target.closest("[data-player-crafting-inventory-return], [data-player-store-inventory-return], [data-player-contract-inventory-return]")) return inventoryRelated.returnToItem();
    if (event.target.closest("[data-player-store-inventory-browse], [data-player-contract-inventory-browse]")) return inventoryRelated.browseDestination();

    const inspectionButton = event.target.closest("[data-player-inventory-inspect]");
    if (inspectionButton) {
      const itemId = inspectionButton.dataset.playerInventoryInspect;
      const redemption = mount.ownerDocument?.querySelector("dialog.player-terminal-inventory-redemption-dialog[open]");
      if (!stateAtClick.modal && !redemption && !stateAtClick.ui.mobileMenuOpen && !stateAtClick.ui.notificationsOpen
        && readInventoryInspection(stateAtClick, itemId).status === "ready") {
        openModal({ type: "inventoryInspection", itemId }, inspectionButton);
      }
      return;
    }

    const inventoryCategory = event.target.closest("[data-player-inventory-category]");
    if (inventoryCategory) {
      updateUi({ inventoryCategory: inventoryCategory.dataset.playerInventoryCategory });
      return;
    }

    const marketplaceCategory = event.target.closest("[data-player-marketplace-category]");
    if (marketplaceCategory) {
      updateUi({ marketplaceCategory: marketplaceCategory.dataset.playerMarketplaceCategory, marketplaceListingId: "" });
      return;
    }

    const marketplaceListing = event.target.closest("[data-player-marketplace-select]");
    if (marketplaceListing) {
      updateUi({ marketplaceListingId: marketplaceListing.dataset.playerMarketplaceSelect });
      return;
    }

    const marketplaceCancel = event.target.closest("[data-player-marketplace-cancel]");
    if (marketplaceCancel) {
      const listingId = marketplaceCancel.dataset.playerMarketplaceCancel;
      await executeEndpoint("marketplaceCancel", { gameSessionId: store.getState().data.session.gameSessionId }, { listingId }, marketplaceCancel);
      return;
    }

    const messageThread = event.target.closest("[data-player-message-thread]");
    if (messageThread) {
      const titleSelector = "#player-message-conversation-title";
      updateUi({ messageThreadId: messageThread.dataset.playerMessageThread }, mount.querySelector(titleSelector));
      mount.querySelector(titleSelector)?.scrollIntoView({ block: "start", behavior: "instant" });
      return;
    }

    const loanOffer = event.target.closest("[data-player-loan-offer]");
    if (loanOffer) {
      updateUi({ loanOfferId: loanOffer.dataset.playerLoanOffer });
      return;
    }

    const craftingRecipe = event.target.closest("[data-player-crafting-recipe]");
    if (craftingRecipe) {
      inventoryRelated?.selectRecipe();
      updateUi({ craftingRecipeId: craftingRecipe.dataset.playerCraftingRecipe });
      return;
    }

    const progressionTab = event.target.closest("[data-player-progression-tab]");
    if (progressionTab) {
      updateUi({ progressionTab: progressionTab.dataset.playerProgressionTab });
      return;
    }

    const skillUnlock = event.target.closest("[data-player-skill-unlock]");
    if (skillUnlock) {
      const skillId = skillUnlock.dataset.playerSkillUnlock;
      const { ownerDocument } = mount;
      const skillTitle = skillUnlock.closest("article")?.querySelector("h3");
      const restoreSkillFocus = Boolean(skillTitle && ownerDocument.activeElement === skillUnlock);
      const ticket = restoreSkillFocus ? lifecycle.capture() : null;
      const command = executeEndpoint("progressionUnlock", {
        gameSessionId: store.getState().data.session.gameSessionId,
      }, { skillId }, skillUnlock);
      if (restoreSkillFocus && skillUnlock.disabled) skillTitle.focus();
      await command;
      const state = store.getState();
      if (restoreSkillFocus && lifecycle.current(ticket) && state.route === "progression" && state.ui.progressionTab === "Skills"
        && !state.modal && !state.ui.mobileMenuOpen && !state.ui.notificationsOpen
        && (ownerDocument.activeElement === skillTitle || ownerDocument.activeElement === ownerDocument.body)) {
        const control = mount.querySelector(`[data-player-skill-unlock="${CSS.escape(skillId)}"]`);
        const target = control?.disabled ? control.closest("article")?.querySelector("h3") : control;
        target?.focus();
      }
      return;
    }

    const rewardClaim = event.target.closest("[data-player-reward-claim]");
    if (rewardClaim) {
      const rewardId = rewardClaim.dataset.playerRewardClaim;
      await executeEndpoint("progressionClaim", { gameSessionId: store.getState().data.session.gameSessionId }, { rewardId }, rewardClaim);
      return;
    }

    const watchlistButton = event.target.closest("[data-player-market-watchlist]");
    if (watchlistButton) {
      const assetId = watchlistButton.dataset.playerMarketWatchlist;
      await executeEndpoint("marketWatchlist", { enabled: watchlistButton.dataset.watchlisted !== "true", gameSessionId: store.getState().data.session.gameSessionId }, { assetId }, watchlistButton);
      return;
    }

    const purchaseButton = event.target.closest("[data-player-purchase]");
    if (purchaseButton) {
      const storeItemId = purchaseButton.dataset.playerPurchase;
      await executeEndpoint("storePurchase", { storeItemId, quantity: 1, gameSessionId: store.getState().data.session.gameSessionId }, {}, purchaseButton);
      return;
    }

    const contractAccept = event.target.closest("[data-player-contract-accept]");
    if (contractAccept) {
      const contractId = contractAccept.dataset.playerContractAccept;
      await executeEndpoint("contractAccept", { gameSessionId: store.getState().data.session.gameSessionId }, { contractId }, contractAccept);
      return;
    }

    const inventoryUse = event.target.closest("[data-player-inventory-use]");
    if (inventoryUse) {
      const inventoryItemId = inventoryUse.dataset.playerInventoryUse;
      await executeEndpoint("inventoryUse", { quantity: 1, gameSessionId: store.getState().data.session.gameSessionId }, { inventoryItemId }, inventoryUse);
      return;
    }

    const actionButton = event.target.closest("[data-player-action]");
    if (actionButton) {
      const action = actionButton.dataset.playerAction;
      if (action === "load-older-news") return news.loadOlder();
      if (action === "retry-news-story") return news.retryStory();
      if (action === "retry-route" && actionButton.closest('[data-page="news"]')) return news.retryFeed(actionButton);
      if (action === "retry-route" && inventoryRelated?.retryDestination()) return;
      if (action === "refresh-data" || action === "retry-route") {
        const { route, status } = store.getState();
        const { ownerDocument } = mount;
        const restoreProfileAction = route === "profile" && actionButton === ownerDocument.activeElement;
        const retryMain = route === "contracts" && action === "retry-route" && actionButton === ownerDocument.activeElement
          ? actionButton.closest("#player-main-content") : null;
        const ticket = restoreProfileAction || retryMain ? lifecycle.capture() : null;
        if (retryMain) {
          // The retry button goes away while loading. Never reclaim focus from a newer Work selection.
          focusElement(null);
          retryMain.focus({ preventScroll: true });
        }
        if (action === "retry-route" || status === "ready") await loadRouteData(route, { force: true });
        else await loadData();
        const currentState = store.getState();
        if (retryMain && lifecycle.current(ticket) && currentState.route === "contracts"
          && currentState.routeErrors?.contracts && ownerDocument.activeElement === retryMain) {
          retryMain.querySelector('.player-terminal-route-error [data-player-action="retry-route"]')?.focus();
        }
        if (restoreProfileAction && lifecycle.current(ticket) && currentState.route === "profile"
          && !currentState.modal && !currentState.ui.mobileMenuOpen && !currentState.ui.notificationsOpen
          && ownerDocument.activeElement === ownerDocument.body) {
          mount.querySelector('[data-page="profile"] [data-player-action="refresh-data"], .player-terminal-route-error [data-player-action="retry-route"]')?.focus();
        }
      }
      if (action === "logout") {
        lifecycle.prepareForLogout();
        const detail = {
          reason: "player_requested",
          terminal: "player",
          gameSessionId: config.gameSessionId,
          playerSessionId: config.playerSessionId
        };
        if (typeof config.onLogoutRequested === "function") config.onLogoutRequested(detail);
        dispatchHostEvent(config.logoutRequestedEvent, detail);
      }
      if (action === "notifications-read") await executeEndpoint("notificationsRead", { notificationIds: store.getState().data.notifications.map((item) => item.id) }, {}, actionButton);
    }
  }

  return { handleClick };
}
