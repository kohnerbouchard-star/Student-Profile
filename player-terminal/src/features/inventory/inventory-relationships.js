import { navigate } from "../../core/router.js";
import { isResourceReady } from "../../api/resource-status.js";
import { readInventoryInspection } from "./inventory-inspection.js";
import {
  canReadInventoryRecipes, canReadStoreAcquisitions, readRelatedRecipes, readStoreAcquisitions,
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

export function createInventoryRelationships({ mount, store, api, lifecycle, inventoryInspection, render }) {
  const { capture, current, queueFrame, handleInvalidSession, obsolete } = lifecycle;
  const reads = new Map();
  let origin = null, focus = "", destroyed = false;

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
  }

  function sync(state) {
    if (state.status !== "ready" || (origin && !current(origin.ticket))) {
      reset();
      return null;
    }
    const item = itemInInspection(state);
    for (const [kind, read] of reads) {
      const lane = lanes[kind];
      const linkedRoute = origin && state.route === "crafting" && read.itemId === origin.itemId && read.status !== "loading";
      const returning = origin?.returning && state.route === "inventory" && state.routeLoading.inventory;
      if (!current(read.ticket) || (!linkedRoute && !returning &&
        (!item || item.id !== read.itemId || item[lane.key] !== read.key || !lane.supported(state.data, item)))) clear(kind);
    }
    if (origin?.returning && state.route === "inventory" && !state.routeLoading.inventory) {
      const { itemId, canonicalItemKey, recipeRead } = origin;
      if (item?.id === itemId && item.canonicalItemKey === canonicalItemKey && canReadInventoryRecipes(state.data, item)
        && recipeRead && current(recipeRead.ticket)) {
        clear("recipes");
        reads.set("recipes", { itemId, key: canonicalItemKey, ticket: capture(["inventory", "crafting"]),
          status: recipeRead.status, items: recipeRead.items });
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
      relatedRecipes: reads.get("recipes") || noRead,
      storeAcquisitions: reads.get("acquisitions") || noRead,
    };
  }

  async function load(kind) {
    const state = store.getState(), item = sync(state), lane = lanes[kind];
    if (!lane || !item || destroyed || !lane.supported(state.data, item) || reads.get(kind)?.status === "loading") return;
    clear(kind);
    const read = {
      itemId: item.id, key: item[lane.key], ticket: capture(["inventory", lane.resource]),
      status: "loading", items: [], controller: new AbortController(),
    };
    const active = () => reads.get(kind) === read && current(read.ticket)
      && itemInInspection(store.getState())?.id === read.itemId;
    reads.set(kind, read);
    render();
    mount.querySelector(lane.action)?.focus({ preventScroll: true });
    try {
      const response = await api.request(lane.endpoint, { force: true, signal: read.controller.signal });
      if (!active()) return;
      const items = lane.read(response, read.key);
      if (items === null) throw new Error("Incomplete related item response.");
      read.items = items;
      read.status = "ready";
    } catch (error) {
      if (!active() || obsolete(error)) return;
      if (Number(error?.status) === 401) { handleInvalidSession(error); return; }
      read.status = "unavailable";
    } finally {
      if (reads.get(kind) === read) {
        if (read.status === "loading") read.status = "unavailable";
        const owner = mount.ownerDocument, activeElement = owner?.activeElement;
        if (!activeElement || activeElement === owner.body || activeElement.matches(lane.action)) {
          focus = read.status === "ready" ? lane.heading : lane.action;
        }
        render();
      }
    }
  }

  function openRecipe(recipeKey) {
    const state = store.getState(), item = sync(state), recipes = reads.get("recipes");
    if (!item || !canReadInventoryRecipes(state.data, item) || recipes?.status !== "ready"
      || !recipes.items.some((entry) => entry.recipeKey === recipeKey)) return;
    origin = {
      itemId: item.id, itemName: item.name, canonicalItemKey: item.canonicalItemKey, recipeKey,
      category: state.ui.inventoryCategory, position: inventoryInspection.capturePosition(), ticket: capture(),
    };
    navigate("crafting");
  }

  function returnToItem() {
    const state = store.getState();
    if (origin && current(origin.ticket) && state.route === "crafting") navigate("inventory");
  }

  function transition(route, state) {
    if (!origin || !current(origin.ticket) || state.status !== "ready") {
      if (origin) reset();
      return {};
    }
    if (route === "crafting" && state.route === "inventory") {
      const { recipeKey, itemId, itemName } = origin;
      focus = "#inventoryLinkedRecipeHeading";
      return { force: true, ownsScroll: true, ui: { craftingRecipeId: recipeKey, craftingInventoryContext: { recipeKey, itemId, itemName } } };
    }
    if (route === "inventory" && state.route === "crafting") {
      origin.returning = true;
      inventoryInspection.restorePosition(origin.position);
      focus = `[data-player-inventory-recipe="${CSS.escape(origin.recipeKey)}"]`;
      return {
        force: true, ownsScroll: true, itemId: origin.itemId,
        modal: { type: "inventoryInspection", itemId: origin.itemId },
        ui: { inventoryCategory: origin.category },
      };
    }
    if (route !== state.route) reset();
    return {};
  }

  function craftingContext(state) {
    const context = state.ui.craftingInventoryContext;
    if (!origin || !context || !current(origin.ticket) || state.route !== "crafting") return null;
    if (state.routeLoading.crafting || !context.recipeKey) return context;
    const item = { canonicalItemKey: origin.canonicalItemKey };
    const recipes = isResourceReady(state.data, "crafting") && canReadInventoryRecipes(state.data, item)
      ? readRelatedRecipes(state.data.crafting, item.canonicalItemKey) : null;
    const ready = !state.routeErrors.crafting && recipes !== null;
    origin.recipeRead = { ticket: capture(["crafting"]), status: ready ? "ready" : "unavailable", items: ready ? recipes : [] };
    if (state.routeErrors.crafting || !recipes?.some(({ recipeKey }) => recipeKey === context.recipeKey)) {
      return { ...context, status: "unavailable", retry: Boolean(state.routeErrors.crafting) };
    }
    return context;
  }

  function retryCrafting() {
    const state = store.getState();
    if (!craftingContext(state)?.retry) return false;
    focus = "#inventoryLinkedRecipeHeading";
    void lifecycle.loadRouteData("crafting", { force: true });
    return true;
  }

  function afterRender() {
    const { route, routeLoading } = store.getState();
    if (!focus || routeLoading[route]) return;
    const selector = focus;
    queueFrame(() => {
      const latest = store.getState();
      if (focus !== selector || route !== latest.route || latest.routeLoading[route]) return;
      focus = "";
      const inventoryRecipe = selector.startsWith("[data-player-inventory-recipe=");
      const target = mount.querySelector(selector) || (inventoryRecipe ? mount.querySelector("#inventoryRelatedRecipesHeading") : null);
      target?.focus({ preventScroll: true });
      if (route === "crafting") target?.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }

  return { modal, load, openRecipe, returnToItem, transition, craftingContext, retryCrafting, afterRender,
    destroy() { destroyed = true; reset(); },
  };
}
