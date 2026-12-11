import { isRouteEnabled } from "../../api/capabilities.js";
import { isResourceReady } from "../../api/resource-status.js";

const ITEM_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/u;
const PRIVATE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;

export function isPublicInventoryItemId(id) {
  return typeof id === "string" && id === id.trim() && ITEM_KEY.test(id) && !PRIVATE_ID.test(id);
}

export function isInspectableInventoryItem(item) {
  return isPublicInventoryItemId(item?.id) && item.itemVisibility !== "hidden";
}

export function readInventoryInspection(state, itemId) {
  if (state.status !== "ready" || state.route !== "inventory"
    || !isRouteEnabled(state.data?.capabilities, "inventory")) return { status: "unavailable" };
  if (state.routeLoading.inventory) return { status: "loading" };
  if (state.routeErrors.inventory) return { status: "unavailable" };
  return readInventoryItem(state.data, itemId);
}

export function readInventoryItem(data, itemId) {
  if (!isResourceReady(data, "inventory")) return { status: "unavailable" };
  if (!isPublicInventoryItemId(itemId)) return { status: "missing" };
  const items = data.inventory?.items;
  if (!Array.isArray(items)) return { status: "unavailable" };
  const matches = items.filter((item) => item?.id === itemId);
  const item = matches.length === 1 ? matches[0] : null;
  return isInspectableInventoryItem(item) ? { status: "ready", item } : { status: "missing" };
}

export function createInventoryInspectionView({ mount, getState, queueFrame, selectorForElement }) {
  const viewport = mount.ownerDocument?.defaultView;
  const content = ".player-terminal-inventory-inspector .player-terminal-modal-body";
  let openingPosition = null, returningBodyTop = null;

  return {
    rememberOpeningPosition(modal) {
      if (modal?.type === "inventoryInspection" && viewport) {
        openingPosition = { top: viewport.scrollY, left: viewport.scrollX, behavior: "instant" };
      }
    },
    capturePosition() {
      return { position: openingPosition, bodyTop: mount.querySelector(content)?.scrollTop ?? 0 };
    },
    restorePosition(view) {
      openingPosition = view?.position ?? null;
      returningBodyTop = view?.bodyTop ?? null;
    },
    beforeRender(state) {
      if (state.route !== "inventory" || state.status !== "ready") openingPosition = null;
      const position = openingPosition;
      if (!position) return null;
      const oldBody = mount.querySelector(content);
      const bodyTop = returningBodyTop ?? oldBody?.scrollTop;
      const inspecting = state.modal?.type === "inventoryInspection";
      const active = mount.ownerDocument?.activeElement;
      const focusSelector = inspecting && active?.closest(".player-terminal-inventory-inspector")
        ? selectorForElement(active) : "";

      return () => {
        const body = mount.querySelector(content);
        if (body && bodyTop !== undefined && !state.routeLoading.inventory) {
          body.scrollTop = bodyTop;
          returningBodyTop = null;
        }
        if (mount.querySelector('[data-page="inventory"]')) viewport.scrollTo(position);
        queueFrame(() => {
          const latest = getState();
          if (openingPosition !== position || latest.route !== "inventory" || latest.status !== "ready") return;
          if (mount.querySelector('[data-page="inventory"]')) viewport.scrollTo(position);
          const inspector = mount.querySelector(".player-terminal-inventory-inspector");
          const focused = mount.ownerDocument?.activeElement;
          const ownsFocus = inspector?.contains(focused) && !focused.matches('[data-player-local-action="close-modal"]');
          if (focusSelector && inspector && latest.modal?.type === "inventoryInspection" && !ownsFocus) {
            inspector.querySelector(focusSelector)?.focus({ preventScroll: true });
          }
          if (!inspecting && latest.modal?.type !== "inventoryInspection") openingPosition = null;
        });
      };
    }
  };
}
