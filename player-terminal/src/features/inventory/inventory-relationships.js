import { navigate } from "../../core/router.js";
import { isResourceReady } from "../../api/resource-status.js";
import { readInventoryInspection, readInventoryItem } from "./inventory-inspection.js";
import {
  canReadInventoryRecipes, canReadInventoryStore, canReadStoreAcquisitions,
  readRelatedRecipes, readStoreAcquisitions, readStoreListing,
} from "./inventory-relationship-read.js";

const lanes = {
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
const storeFocusSelectors = [
  "#inventoryLinkedStoreHeading", "[data-player-store-inventory-return]",
  "[data-player-store-inventory-browse]", '[data-player-action="retry-route"]',
];
const destinations = {
  crafting: { lane: "recipes", heading: "#inventoryLinkedRecipeHeading", ui: "craftingInventoryContext",
    opener: "data-player-inventory-recipe" },
  store: { lane: "catalog", heading: "#inventoryLinkedStoreHeading", ui: "storeInventoryContext",
    opener: "data-player-inventory-store-item" },
};

export function createInventoryRelationships({ mount, store, api, lifecycle, inventoryInspection, render }) {
  const { capture, current, queueFrame, handleInvalidSession, obsolete } = lifecycle;
  const reads = new Map();
  let origin = null, focus = "", retainedStoreFocus = "", destroyed = false;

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
    retainedStoreFocus = "";
  }

  function matchesItem(item, read, kind) {
    return item?.id === read.itemId && item[lanes[kind].key] === read.key
      && (kind !== "catalog" || item.canonicalItemKey === read.canonicalItemKey);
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
      recipesSupported: Boolean(item && canReadInventoryRecipes(state.data, item)),
      acquisitionsSupported: Boolean(item && canReadStoreAcquisitions(state.data, item)),
      storeListingSupported: Boolean(item && canReadInventoryStore(state.data, item)),
      relatedRecipes: reads.get("recipes") || noRead,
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
      const response = await api.request(lane.endpoint, { force: true, signal: read.controller.signal });
      if (!active()) return;
      if (kind === "catalog") Object.assign(read, lane.read(response, item));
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
    const proven = destination === "crafting" ? read.items.some(({ recipeKey }) => recipeKey === targetKey)
      : read.item.storeItemKey === targetKey;
    if (!proven) return;
    origin = {
      destination, targetKey, itemId: item.id, itemName: item.name,
      canonicalItemKey: item.canonicalItemKey, sourceStoreItemKey: item.sourceStoreItemKey,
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
    const route = origin.destination, { lane: kind, ui: uiKey } = destinations[route], lane = lanes[kind];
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
      const active = mount.ownerDocument?.activeElement;
      if (active?.closest("[data-page=store]") && mount.contains(active)) {
        retainedStoreFocus = storeFocusSelectors.find((selector) => active.matches(selector)) || retainedStoreFocus;
      }
    }
    return { ui: { [uiKey]: context }, retry: context.retry };
  }

  function selectRecipe() {
    if (origin?.destination === "crafting") origin.normalRecipe = true;
  }

  function browseStore() {
    const state = store.getState();
    if (state.route !== "store" || origin?.destination !== "store") return;
    const retry = routeContext(state)?.retry;
    reset();
    focus = '[data-page="store"] h2';
    if (retry) void lifecycle.loadRouteData("store", { force: true });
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
    if (!(focus || retainedStoreFocus) || routeLoading[route]) return;
    queueFrame(() => {
      const latest = store.getState();
      if (route !== latest.route || latest.routeLoading[route]) return;
      const requested = focus;
      const selector = requested || retainedStoreFocus;
      if (!selector || (route !== "inventory" && (latest.modal || latest.ui.mobileMenuOpen || latest.ui.notificationsOpen))) return;
      focus = "";
      retainedStoreFocus = "";
      const active = mount.ownerDocument?.activeElement;
      if (!requested && active && mount.contains(active)) return;
      const inventoryRecipe = selector.startsWith("[data-player-inventory-recipe=");
      const inventoryStore = selector.startsWith("[data-player-inventory-store-item=");
      const heading = inventoryRecipe ? lanes.recipes.heading : inventoryStore ? lanes.catalog.heading
        : !requested && route === "store" ? destinations.store.heading : "";
      const target = mount.querySelector(selector) || (heading ? mount.querySelector(heading) : null);
      if (target?.matches("h2")) target.setAttribute("tabindex", "-1");
      target?.focus({ preventScroll: true });
      if (requested && (route === "crafting" || route === "store")) target?.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }

  return { modal, load, openDestination, returnToItem, transition, routeContext, retryDestination,
    selectRecipe, browseStore, afterRender,
    destroy() { destroyed = true; reset(); },
  };
}
