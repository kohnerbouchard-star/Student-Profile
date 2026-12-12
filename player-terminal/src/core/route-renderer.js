import { PLAYER_NAV_GROUPS } from "../components/layout.js";
import { isResourceReady, resourceState } from "../api/resource-status.js";
import { residencyIdentity } from "../features/world/residency-recovery.js";
import { confirmedWorldResource, countryDirectoryWorldModel, getWorldRouteViewState, liveWorldModel } from "../features/world/world-route-view-state.js";
import { renderDashboardPage } from "../pages/dashboard-page.js";
import { renderNewsPage } from "../pages/news-page.js";
import { renderMarketPage } from "../pages/market-page.js";
import { renderPortfolioPage } from "../pages/portfolio-page.js";
import { renderBusinessPage as renderBusinessFormationPage } from "../pages/business-page.js";
import { renderPhase12BusinessPage } from "../pages/business-workspace.js";
import { renderStorePage } from "../pages/store-page.js";
import { renderMarketplacePage } from "../pages/marketplace-page.js";
import { renderContractsPage } from "../pages/contracts-page.js";
import { renderChroniclePage } from "../pages/chronicle-page.js";
import { renderInventoryPage } from "../pages/inventory-page.js";
import { renderCraftingPage } from "../pages/crafting-page.js";
import { renderBankingPage } from "../pages/banking-page.js";
import { renderLoansPage } from "../pages/loans-page.js";
import { renderMessagesPage } from "../pages/messages-page.js";
import { renderProgressionPage } from "../pages/progression-page.js";
import { renderProfilePage } from "../pages/profile-page.js";
import { renderWorldPage } from "../pages/world-page.js";

const BUSINESS_WORKSPACE_MARKER = "data-business-workspace-v2";

export function renderBusinessWorkspacePage(data) {
  if (data?.business?.configured !== true) return renderBusinessFormationPage(data);
  void BUSINESS_WORKSPACE_MARKER;
  return renderPhase12BusinessPage(data);
}

function renderWorldRoutePage(data, _ui, config) {
  const view = getWorldRouteViewState();
  const scopeRetired = view.residencyIdentity !== null && view.residencyIdentity !== residencyIdentity(data?.session);
  const countries = isResourceReady(data, "countries") || config?.usePreviewData === true ? data.countries || [] : [];
  const state = !scopeRetired && view.state !== "idle" ? view.state : resourceState(data, "worldRuntime");
  const countryOnly = !scopeRetired && view.countryOnly;
  const terminalModel = state === "unavailable" || countryOnly ? null : liveWorldModel(confirmedWorldResource(data));
  const model = (!scopeRetired && view.model) || terminalModel || countryDirectoryWorldModel({ countries });
  return renderWorldPage(model, {
    state,
    message: scopeRetired ? "" : view.message,
    arrivalDraft: scopeRetired ? [] : view.arrivalDraft,
    arrivalMessage: scopeRetired ? "" : view.arrivalMessage,
    arrivalRecovery: scopeRetired ? null : view.arrivalRecovery,
    quote: scopeRetired ? null : view.quote,
    travelDraft: scopeRetired ? undefined : view.travelDraft,
    countryMap: { countries, playerCountryId: countries.find((country) => country.isPlayerCountry)?.id || data.session?.countryId },
    departureRecovery: scopeRetired ? null : view.departureRecovery,
    residency: scopeRetired ? null : view.residency,
    residencyRecovery: scopeRetired ? null : view.residencyRecovery,
    residencyMessage: scopeRetired ? "" : view.residencyMessage,
    offline: globalThis.navigator?.onLine === false,
    updatedAt: scopeRetired ? 0 : view.updatedAt,
    capabilities: data?.capabilities || { routes: {}, actions: {} },
  });
}

const PAGE_RENDERERS = Object.freeze({
  dashboard: (data, ui, config) => renderDashboardPage(data, ui, config),
  news: renderNewsPage,
  market: renderMarketPage,
  portfolio: renderPortfolioPage,
  business: renderBusinessWorkspacePage,
  store: renderStorePage,
  marketplace: renderMarketplacePage,
  contracts: renderContractsPage,
  chronicle: renderChroniclePage,
  inventory: renderInventoryPage,
  crafting: renderCraftingPage,
  banking: renderBankingPage,
  loans: renderLoansPage,
  messages: renderMessagesPage,
  progression: renderProgressionPage,
  world: renderWorldRoutePage,
  profile: (data, _ui, config) => renderProfilePage(data, config),
});

export const ROUTE_TITLES = Object.freeze(Object.fromEntries(
  PLAYER_NAV_GROUPS.flatMap((group) => group.routes.map((item) => [item.route, item.label])),
));

export function renderPlayerRoute({ route, data, ui, config }) {
  const renderer = PAGE_RENDERERS[route] || PAGE_RENDERERS.dashboard;
  return renderer(data, ui, config);
}
