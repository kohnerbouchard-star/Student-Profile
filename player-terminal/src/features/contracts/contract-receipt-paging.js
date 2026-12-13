import { readExpiredReceiptPage } from "./contract-read-model.js";

const OLDER = "[data-player-contract-receipts-older]";
const END = "[data-player-contract-receipts-end]";

export function createContractReceiptPaging({ mount, store, api, lifecycle, render, preview }) {
  let scope = lifecycle.capture();
  let head = null;
  let tab = "";
  let request = null;
  let items = [];
  let consumed = new Set();
  let cursor = null;
  let phase = "";
  let pendingFocus = null;

  function retire() {
    request?.controller.abort();
    request = null;
    pendingFocus = null;
    if (phase === "loading") phase = "";
  }

  function synchronize(state) {
    const nextHead = !preview && state.route === "contracts" && state.status === "ready" &&
      !state.routeLoading?.contracts && !state.routeErrors?.contracts ? state.data?.contracts : null;
    if (head !== nextHead || !lifecycle.current(scope)) {
      retire();
      head = nextHead;
      scope = lifecycle.capture();
      items = [];
      consumed = new Set();
      cursor = head?.expiredReceiptNextCursor || null;
      phase = "";
    }
    if (tab !== state.ui.contractTab) retire();
    tab = state.ui.contractTab;
  }

  function view(state) {
    synchronize(state);
    if (!head?.expiredReceiptNextCursor) return null;
    return { items, cursor, phase };
  }

  function paint(current) {
    const { ownerDocument } = mount;
    const active = ownerDocument.activeElement;
    const restore = active?.matches?.(OLDER) || (active === ownerDocument.body && pendingFocus === current);
    render();
    if (!restore) return;
    if (pendingFocus === current) return;
    pendingFocus = current;
    lifecycle.queueFrame(() => {
      if (pendingFocus !== current) return;
      pendingFocus = null;
      if (!lifecycle.current(current.ticket) || ownerDocument.activeElement !== ownerDocument.body) return;
      const first = current.firstAdded && mount.querySelector(`[data-player-contract-select="${current.firstAdded}"]`);
      (first || mount.querySelector(OLDER) || mount.querySelector(END))?.focus();
    });
  }

  async function loadOlder() {
    const current = { cursor, ticket: lifecycle.capture(["contracts"]), controller: new AbortController() };
    request = current;
    phase = "loading";
    paint(current);
    try {
      const response = await api.request("contractReceipts", {
        params: { receiptCursor: current.cursor }, force: true, signal: current.controller.signal,
      });
      synchronize(store.getState());
      if (request !== current || !lifecycle.current(current.ticket)) return;
      const page = readExpiredReceiptPage(response);
      if (response?.ok !== true || page?.availability !== "available" || page.nextCursor === undefined ||
        (page.moreAvailable && (!page.nextCursor || page.nextCursor === current.cursor || consumed.has(page.nextCursor)))) {
        phase = "unavailable";
      } else {
        const known = new Set([...head.items, ...items].map(({ id }) => id));
        const added = page.items.filter(({ id }) => !known.has(id));
        current.firstAdded = added[0]?.id;
        items = [...items, ...added];
        consumed.add(current.cursor);
        cursor = page.nextCursor;
        phase = cursor ? "" : "exhausted";
      }
    } catch (error) {
      synchronize(store.getState());
      if (request !== current || !lifecycle.current(current.ticket)) return;
      if (Number(error?.status) === 401) {
        lifecycle.handleInvalidSession(error);
        return;
      }
      phase = "unavailable";
    } finally {
      if (request === current) {
        if (phase === "loading") phase = "";
        request = null;
        paint(current);
      }
    }
  }

  function handleClick(event) {
    if (!event.target.closest?.(OLDER)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    synchronize(store.getState());
    if (cursor && !request) void loadOlder();
  }

  mount.addEventListener("click", handleClick, true);
  return {
    view,
    destroy() {
      retire();
      mount.removeEventListener("click", handleClick, true);
    },
  };
}
