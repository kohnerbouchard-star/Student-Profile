import { navigate } from "../../core/router.js";
import { isResourceReady } from "../../api/resource-status.js";
import { readInventoryInspection, readInventoryItem } from "./inventory-inspection.js";
import {
  canReadInventoryCraftingAcquisitions, readCraftingAcquisitions,
  canReadInventoryMarketplaceAcquisitions, readMarketplaceAcquisitions,
  canReadInventoryContractRewards, canReadInventoryContracts, canReadInventoryRecipes, canReadInventoryStore, canReadStoreAcquisitions,
  readContractRewards, readRelatedContracts, readRelatedRecipes, readStoreAcquisitions, readStoreListing,
} from "./inventory-relationship-read.js";

const lanes = {
  craftingAcquisitions: {
    endpoint: "inventoryCraftingAcquisitions",
    key: "canonicalItemKey",
    params: (item) => ({ canonicalItemKey: item.canonicalItemKey }),
    supported: canReadInventoryCraftingAcquisitions,
    read: readCraftingAcquisitions,
    heading: "#inventoryCraftingAcquisitionsHeading",
    action: "[data-player-inventory-crafting-acquisitions]",
    resource: "crafting",
  },
  marketplaceAcquisitions: {
    endpoint: "inventoryMarketplaceAcquisitions",
    key: "canonicalItemKey",
    params: (item) => ({ canonicalItemKey: item.canonicalItemKey }),
    supported: canReadInventoryMarketplaceAcquisitions,
    read: readMarketplaceAcquisitions,
    heading: "#inventoryMarketplaceAcquisitionsHeading",
    action: "[data-player-inventory-marketplace-acquisitions]",
    resource: "marketplace",
  },
  contractRewards: {
    endpoint: "contractRewardHistory",
    key: "sourceStoreItemKey",
    params: (item) => ({ storeItemKey: item.sourceStoreItemKey }),
    supported: canReadInventoryContractRewards,
    read: readContractRewards,
    heading: "#inventoryContractRewardsHeading",
    action: "[data-player-inventory-contract-reward-lookup]",
    resource: "contracts",
  },
  contracts: {
    endpoint: "contracts",
    key: "canonicalItemKey",
    supported: canReadInventoryContracts,
    read: readRelatedContracts,
    heading: "#inventoryRelatedContractsHeading",
    action: "[data-player-inventory-contract-lookup]",
    resource: "contracts",
  },
  recipes: {
    endpoint: "crafting",
    key: "canonicalItemKey",
    supported: canReadInventoryRecipes,
    read: readRelatedRecipes,
    heading: "#inventoryRelatedRecipesHeading",
    action: "[data-player-inventory-recipes]",
    resource: "crafting",
  },
  catalog: {
    endpoint: "store",
    key: "sourceStoreItemKey",
    supported: canReadInventoryStore,
    read: readStoreListing,
    heading: "#inventoryStoreListingHeading",
    action: "[data-player-inventory-store-lookup]",
    resource: "store",
  },
  acquisitions: {
    endpoint: "storePurchaseHistory",
    key: "sourceStoreItemKey",
    supported: canReadStoreAcquisitions,
    read: readStoreAcquisitions,
    heading: "#inventoryStoreAcquisitionsHeading",
    action: "[data-player-inventory-acquisitions]",
    resource: "store",
  },
};

const noRead = Object.freeze({ status: "idle", items: [] });
const destinations = {
  contracts: { lane: "contracts", heading: "#inventoryLinkedContractHeading", ui: "contractInventoryContext",
    opener: "data-player-inventory-contract",
    routeFocus: ["[data-player-contract-inventory-return]", "[data-player-contract-inventory-browse]"] },
  crafting: { lane: "recipes", heading: "#inventoryLinkedRecipeHeading", ui: "craftingInventoryContext",
    opener: "data-player-inventory-recipe" },
  store: { lane: "catalog", heading: "#inventoryLinkedStoreHeading", ui: "storeInventoryContext",
    opener: "data-player-inventory-store-item",
    routeFocus: ["[data-player-store-inventory-return]", "[data-player-store-inventory-browse]"] },
};

export function createInventoryRelationships({ mount, store, api, lifecycle, inventoryInspection, render }) {
  const { capture, current, queueFrame, handleInvalidSession, obsolete } = lifecycle;
  const reads = new Map();
  let origin = null, focus = "", retainedDestinationFocus = "", destroyed = false;

  function itemInInspection(state) {
    return state.modal?.type === "inventoryInspection" ? readInventoryInspection(state, state.modal.itemId).item : null;
  }

  function clear(kind) {
    reads.get(kind)?.controller?.abort();
    reads.delete(kind);
  }

  function reset() {
    reads.forEach((_, kind) => clear(kind));
    origin = null;
    focus = "";
    retainedDestinationFocus = "";
  }

  function matchesItem(item, read, kind) {
    return item?.id === read.itemId && item[lanes[kind].key] === read.key
      && (lanes[kind].key !== "sourceStoreItemKey" || item.canonicalItemKey === read.canonicalItemKey);
  }

  function sync(state) {
    if (state.status !== "ready" || (origin && !current(origin.ticket))) {
      reset();
      return null;
    }
    const item = itemInInspection(state);
    for (const [kind, read] of reads) {
      const lane = lanes[kind];
      const linkedRoute = origin && state.route === origin.destination && read.itemId === origin.itemId && read.status !== "loading";
      const returning = origin?.returning && state.route === "inventory" && state.routeLoading.inventory;
      if (!current(read.ticket) || (!linkedRoute && !returning &&
        (!matchesItem(item, read, kind) || !lane.supported(state.data, item)))) clear(kind);
    }
    if (origin?.returning && state.route === "inventory" && !state.routeLoading.inventory) {
      const { latestRead, destination } = origin;
      const { lane: kind } = destinations[destination];
      if (latestRead && current(latestRead.ticket) && matchesItem(item, latestRead, kind)
        && lanes[kind].supported(state.data, item)) {
        clear(kind);
        reads.set(kind, { ...latestRead, ticket: capture(["inventory", lanes[kind].resource]) });
      }
      origin = null;
    }
    return item;
  }

  function modal(state) {
    const item = sync(state);
    if (state.modal?.type !== "inventoryInspection") return state.modal;
    return {
      ...state.modal, ...readInventoryInspection(state, state.modal.itemId),
      craftingAcquisitionsSupported: Boolean(item && canReadInventoryCraftingAcquisitions(state.data, item)),
      craftingAcquisitions: reads.get("craftingAcquisitions") || noRead,
      marketplaceAcquisitionsSupported: Boolean(item && canReadInventoryMarketplaceAcquisitions(state.data, item)),
      marketplaceAcquisitions: reads.get("marketplaceAcquisitions") || noRead,
      recipesSupported: Boolean(item && canReadInventoryRecipes(state.data, item)),
      contractRewardsSupported: Boolean(item && canReadInventoryContractRewards(state.data, item)),
      contractRewards: reads.get("contractRewards") || noRead,
      contractsSupported: Boolean(item && canReadInventoryContracts(state.data, item)),
      acquisitionsSupported: Boolean(item && canReadStoreAcquisitions(state.data, item)),
      storeListingSupported: Boolean(item && canReadInventoryStore(state.data, item)),
      relatedRecipes: reads.get("recipes") || noRead,
      relatedContracts: reads.get("contracts") || noRead,
      storeAcquisitions: reads.get("acquisitions") || noRead,
      relatedStoreListing: reads.get("catalog") || noRead,
    };
  }

  async function load(kind) {
    const state = store.getState(), item = sync(state), lane = lanes[kind];
    if (!lane || !item || destroyed || !lane.supported(state.data, item) || reads.get(kind)?.status === "loading") return;
    clear(kind);
    const read = {
      itemId: item.id, key: item[lane.key], canonicalItemKey: item.canonicalItemKey,
      ticket: capture(["inventory", lane.resource]),
      status: "loading", items: [], controller: new AbortController(),
    };
    const active = () => reads.get(kind) === read && current(read.ticket)
      && matchesItem(itemInInspection(store.getState()), read, kind);
    reads.set(kind, read);
    render();
    mount.querySelector(lane.action)?.focus({ preventScroll: true });
    try {
      const response = await api.request(lane.endpoint, { params: lane.params?.(item), force: true, signal: read.controller.signal });
      if (!active()) return;
      if (kind === "catalog" || kind === "contracts" || kind === "contractRewards"
        || kind === "craftingAcquisitions" || kind === "marketplaceAcquisitions") {
        Object.assign(read, lane.read(response, item));
      }
      else {
        const items = lane.read(response, read.key);
        if (items === null) throw new Error("Incomplete related item response.");
        read.items = items;
        read.status = "ready";
      }
    } catch (error) {
      if (!active() || obsolete(error)) return;
      if (Number(error?.status) === 401) { handleInvalidSession(error); return; }
      read.status = "unavailable";
    } finally {
      if (reads.get(kind) === read) {
        if (read.status === "loading") read.status = "unavailable";
        const owner = mount.ownerDocument, activeElement = owner?.activeElement;
        if (!activeElement || activeElement === owner.body || activeElement.matches(lane.action)) {
          focus = read.status !== "unavailable" ? lane.heading : lane.action;
        }
        render();
      }
    }
  }

  function openDestination(destination, targetKey) {
    const state = store.getState(), item = sync(state);
    const { lane: kind } = destinations[destination], read = reads.get(kind);
    if (!item || !lanes[kind].supported(state.data, item) || read?.status !== "ready") return;
    const linked = read.items?.find((entry) => (entry.recipeKey || entry.contractKey) === targetKey);
    const proven = destination === "store" ? read.item.storeItemKey === targetKey : Boolean(linked);
    if (!proven) return;
    origin = {
      destination, targetKey, itemId: item.id, itemName: item.name,
      canonicalItemKey: item.canonicalItemKey, sourceStoreItemKey: item.sourceStoreItemKey,
      contractRelationships: linked?.relationships?.map(({ relationship }) => relationship),
      category: state.ui.inventoryCategory, position: inventoryInspection.capturePosition(), ticket: capture(),
      previousRouteRead: state.data?.[destination], previousInventory: state.data?.inventory,
    };
    navigate(destination);
  }

  function returnToItem() {
    if (origin && current(origin.ticket) && store.getState().route === origin.destination) navigate("inventory");
  }

  function transition(route, state) {
    if (!origin || !current(origin.ticket) || state.status !== "ready") {
      if (origin) reset();
      return {};
    }
    const destination = destinations[origin.destination];
    if (route === origin.destination && state.route === "inventory") {
      focus = destination.heading;
      const ui = route === "crafting" ? { craftingRecipeId: origin.targetKey } : undefined;
      return { force: true, ownsScroll: true, ui };
    }
    if (route === "inventory" && state.route === origin.destination) {
      origin.returning = true;
      inventoryInspection.restorePosition(origin.position);
      focus = `[${destination.opener}="${CSS.escape(origin.targetKey)}"]`;
      return {
        force: true, ownsScroll: true, itemId: origin.itemId,
        modal: { type: "inventoryInspection", itemId: origin.itemId },
        ui: { inventoryCategory: origin.category },
      };
    }
    if (route !== state.route) reset();
    return {};
  }

  function routeContext(state) {
    if (!origin || state.route !== origin.destination || !current(origin.ticket)) return null;
    const route = origin.destination, destination = destinations[route], lane = lanes[destination.lane];
    const { itemId, itemName, targetKey } = origin;
    const loading = state.routeLoading[route];
    const fresh = state.data?.[route] !== origin.previousRouteRead && isResourceReady(state.data, route);
    const readFailed = Boolean(state.routeErrors[route]) || !fresh;
    const supported = lane.supported(state.data, origin);
    const context = { itemId, itemName, retry: supported && !loading && readFailed };
    if (route === "crafting") {
      context.recipeKey = origin.normalRecipe ? "" : targetKey;
      if (context.recipeKey && !loading) {
        const recipes = supported && !readFailed ? readRelatedRecipes(state.data.crafting, origin.canonicalItemKey) : null;
        origin.latestRead = { itemId, key: origin.canonicalItemKey, ticket: capture(["crafting"]),
          status: recipes === null ? "unavailable" : "ready", items: recipes || [] };
        if (!recipes?.some(({ recipeKey }) => recipeKey === targetKey)) context.status = "unavailable";
      }
    } else if (route === "contracts") {
      const directory = supported && !readFailed ? readRelatedContracts(state.data.contracts, origin)
        : { status: "unavailable", items: [] };
      if (!loading) {
        origin.latestRead = { itemId, key: origin.canonicalItemKey, ticket: capture(["contracts"]), ...directory };
      }
      const exact = directory.items.find(({ contractKey }) => contractKey === targetKey);
      const relationships = exact?.relationships.filter(({ relationship }) => origin.contractRelationships.includes(relationship)) || [];
      const target = state.data.contracts?.items?.find(({ id }) => id === targetKey);
      const unknownRequirement = target && origin.contractRelationships.includes("listed_requirement") && target.itemRequirementCoverage !== "available";
      const status = relationships.length ? "ready" : directory.incomplete || unknownRequirement ? "unavailable"
        : directory.status === "ready" ? "missing" : "unavailable";
      Object.assign(context, { status, contractKey: targetKey, relationships });
      context.retry ||= supported && !loading && status === "unavailable";
    } else {
      const ownership = readInventoryItem(state.data, itemId);
      const inventoryRefreshed = state.data?.inventory !== origin.previousInventory && ownership.status !== "unavailable";
      const sameHolding = inventoryRefreshed && ownership.item?.sourceStoreItemKey === origin.sourceStoreItemKey
        && ownership.item.canonicalItemKey === origin.canonicalItemKey;
      context.retry ||= supported && !loading && !inventoryRefreshed
        && state.data?.resourceStatus?.inventory?.code !== "CAPABILITY_UNAVAILABLE";
      const listing = supported && !readFailed && sameHolding
        ? readStoreListing(state.data.store, ownership.item) : { status: "unavailable" };
      if (!loading) {
        origin.latestRead = { itemId, key: origin.sourceStoreItemKey, canonicalItemKey: origin.canonicalItemKey,
          ticket: capture(["store"]), ...listing };
      }
      Object.assign(context, listing, { storeItemKey: targetKey });
    }
    const active = mount.ownerDocument?.activeElement;
    if (destination.routeFocus && active?.closest(`[data-page="${route}"]`) && mount.contains(active)) {
      const selectors = [destination.heading, ...destination.routeFocus, '[data-player-action="retry-route"]'];
      retainedDestinationFocus = selectors.find((selector) => active.matches(selector)) || retainedDestinationFocus;
    }
    return { ui: { [destination.ui]: context }, retry: context.retry };
  }

  function selectRecipe() {
    if (origin?.destination === "crafting") origin.normalRecipe = true;
  }

  function selectContract() {
    if (origin?.destination === "contracts") reset();
  }

  function browseDestination() {
    const state = store.getState(), { route } = state;
    if (route !== origin?.destination) return;
    const needsRead = Boolean(state.routeErrors[route]) || !isResourceReady(state.data, route);
    reset();
    focus = `[data-page="${route}"] h2`;
    if (needsRead) void lifecycle.loadRouteData(route, { force: true });
    else render();
  }

  function retryDestination() {
    const state = store.getState();
    if (!routeContext(state)?.retry) return false;
    origin.previousRouteRead = state.data?.[state.route];
    origin.previousInventory = state.data?.inventory;
    focus = destinations[state.route].heading;
    void lifecycle.loadRouteData(state.route, { force: true });
    return true;
  }

  function afterRender() {
    const { route, routeLoading } = store.getState();
    if (!(focus || retainedDestinationFocus) || routeLoading[route]) return;
    queueFrame(() => {
      const latest = store.getState();
      if (route !== latest.route || latest.routeLoading[route]) return;
      const requested = focus;
      const selector = requested || retainedDestinationFocus;
      if (!selector || (route !== "inventory" && (latest.modal || latest.ui.mobileMenuOpen || latest.ui.notificationsOpen))) return;
      focus = "";
      retainedDestinationFocus = "";
      const active = mount.ownerDocument?.activeElement;
      if (!requested && active && mount.contains(active)) return;
      const inventoryRecipe = selector.startsWith("[data-player-inventory-recipe=");
      const inventoryStore = selector.startsWith("[data-player-inventory-store-item=");
      const inventoryContract = selector.startsWith("[data-player-inventory-contract=");
      const heading = inventoryRecipe ? lanes.recipes.heading : inventoryStore ? lanes.catalog.heading
        : inventoryContract ? lanes.contracts.heading : !requested ? destinations[route]?.heading : "";
      const target = mount.querySelector(selector) || (heading ? mount.querySelector(heading) : null);
      if (target?.matches("h2")) target.setAttribute("tabindex", "-1");
      target?.focus({ preventScroll: true });
      if (requested && destinations[route]) target?.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }

  return { modal, load, openDestination, returnToItem, transition, routeContext, retryDestination,
    selectRecipe, selectContract, browseDestination, afterRender,
    destroy() { destroyed = true; reset(); },
  };
}
