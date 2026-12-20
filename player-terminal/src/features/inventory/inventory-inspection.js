import { isRouteEnabled } from "../../api/capabilities.js";
import { isResourceReady } from "../../api/resource-status.js";

const ITEM_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/u;
const PRIVATE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;

function isPublicInventoryItemId(id) {
  return typeof id === "string" && id === id.trim() && ITEM_KEY.test(id) && !PRIVATE_ID.test(id);
}

export function isInspectableInventoryItem(item) {
  return isPublicInventoryItemId(item?.id) && item.itemVisibility !== "hidden";
}

export function readInventoryInspection(state, itemId) {
  if (state.status !== "ready" || state.route !== "inventory"
    || !isRouteEnabled(state.data?.capabilities, "inventory")) return { status: "unavailable" };
  if (state.routeLoading.inventory) return { status: "loading" };
  if (state.routeErrors.inventory || !isResourceReady(state.data, "inventory")) return { status: "unavailable" };
  if (!isPublicInventoryItemId(itemId)) return { status: "missing" };
  const items = state.data.inventory?.items;
  if (!Array.isArray(items)) return { status: "unavailable" };
  const matches = items.filter((item) => item?.id === itemId);
  const item = matches.length === 1 ? matches[0] : null;
  return isInspectableInventoryItem(item) ? { status: "ready", item } : { status: "missing" };
}

export function createInventoryInspectionView({ mount, getState, queueFrame }) {
  const viewport = mount.ownerDocument?.defaultView;
  const content = ".player-terminal-inventory-inspector .player-terminal-modal-body";
  let openingPosition = null;

  return {
    rememberOpeningPosition(modal) {
      if (modal?.type === "inventoryInspection" && viewport) {
        openingPosition = { top: viewport.scrollY, left: viewport.scrollX, behavior: "instant" };
      }
    },
    beforeRender(state) {
      if (state.route !== "inventory" || state.status !== "ready") openingPosition = null;
      const position = openingPosition;
      if (!position) return null;
      const oldBody = mount.querySelector(content);
      const bodyTop = oldBody?.scrollTop;
      const inspecting = state.modal?.type === "inventoryInspection";

      return () => {
        const body = mount.querySelector(content);
        if (body && bodyTop !== undefined) body.scrollTop = bodyTop;
        if (mount.querySelector('[data-page="inventory"]')) viewport.scrollTo(position);
        queueFrame(() => {
          const latest = getState();
          if (openingPosition !== position || latest.route !== "inventory" || latest.status !== "ready") return;
          if (mount.querySelector('[data-page="inventory"]')) viewport.scrollTo(position);
          if (!inspecting && latest.modal?.type !== "inventoryInspection") openingPosition = null;
        });
      };
    }
  };
}
