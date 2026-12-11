import { normalizeWorldNewsRead } from "../../api/country-news-read-model.js";
import { canReadPlayerNews, isPublicNewsReference, readPublicNewsPage } from "../../api/public-news-contract.js";
import { isResourceReady } from "../../api/resource-status.js";
import { canReadNewsEntity, hasRelatedNewsKey, publicRelatedNewsKey, selectNewsArticle } from "./news-entity-reference.js";
import { NEWS_ASSET_HISTORY_LIMIT, readNewsCountryDetail, readNewsTickerDetail } from "./news-entity-detail.js";

const ALL = "All";
const OLDER = '[data-player-action="load-older-news"]';
const RETRY_FEED = '[data-player-action="retry-route"]';
const STORY = "#news-story-heading";
const FEED = "#news-feed-heading";
const VIEW = '[data-page="news"]';
const ROWS = "[data-player-news-feed-scroll]";
const MAIN = "#player-main-content";

function hasOverlay(state) {
  return state.modal || state.ui.mobileMenuOpen || state.ui.notificationsOpen;
}

function laneFrom(page, items, used = new Set()) {
  return { page, items, used: new Set(used), status: "idle", notice: "" };
}

export function createNewsWorkspace({ mount, store, api, lifecycle, render, selectorForElement, openModal }) {
  const { capture, current, obsolete, queueFrame, handleInvalidSession } = lifecycle;
  const { ownerDocument } = mount;
  const lanes = new Map();
  const categories = new Map();
  let session = capture(), head = null, target = null, paging = null, exact = null;
  let relatedRead = null, relatedLookup = null;
  let heldView = null, returnView = null, linkedFocus = "", nextFocus = null, destroyed = false;

  function eligible(state) {
    return !destroyed && state.status === "ready" && state.route === "news"
      && canReadPlayerNews(state.data?.capabilities);
  }

  function abortPaging() {
    if (!paging) return;
    paging.controller.abort();
    paging.lane.status = "idle";
    paging = null;
  }

  function abortExact() {
    if (!exact) return;
    exact.controller.abort();
    exact = null;
    target = null;
  }

  function retireRelated() {
    relatedRead?.controller.abort();
    relatedRead = null;
    relatedLookup = null;
  }

  function clearHead() {
    retireRelated();
    abortPaging();
    abortExact();
    lanes.clear();
    categories.clear();
    head = null;
    target = null;
  }

  function rememberCategories(items) {
    for (const { category, categoryKey } of items) {
      if (!categories.has(category) || categoryKey) categories.set(category, categoryKey);
    }
  }

  function categoryFor(state) {
    return state.ui.newsCategory || ALL;
  }

  function activeLane(state) {
    const category = categoryFor(state);
    if (!lanes.has(category) && lanes.has(ALL)) {
      // All loaded pages cover every category up to their last cursor.
      const all = lanes.get(ALL);
      lanes.set(category, laneFrom(all.page, all.items, all.used));
    }
    return lanes.get(category);
  }

  function sync(state) {
    if (!current(session)) {
      clearHead();
      session = capture();
      heldView = null;
      returnView = null;
      linkedFocus = "";
      nextFocus = null;
    }
    if (!eligible(state)) {
      retireRelated();
      abortPaging();
      abortExact();
      target = null;
      heldView = null;
      nextFocus = null;
      return;
    }

    const news = !state.routeErrors.news && isResourceReady(state.data, "news") ? state.data.news : null;
    if (head !== news) {
      const category = categoryFor(state);
      const key = categories.get(category);
      clearHead();
      if (key) categories.set(category, key);
      head = news;
      if (head) {
        lanes.set(ALL, laneFrom(head.page, head.items));
        rememberCategories(head.items);
      }
    }
    if (state.routeLoading.news || (paging && (paging.category !== categoryFor(state) || !current(paging.ticket)))) abortPaging();
    const id = state.ui.newsId;
    if (target?.id !== id) {
      abortExact();
      target = null;
    }
    if (!id || (linkedFocus && linkedFocus !== id)) linkedFocus = "";
    const items = activeLane(state)?.items || [];
    if (items.some((item) => item.id === id) || !isPublicNewsReference(id)) {
      abortExact();
      target = null;
      return;
    }
    if (state.routeLoading.news || (exact && !current(exact.ticket))) {
      abortExact();
      target = null;
    }
    target ??= { id, status: "loading" };
    if (!exact && !state.routeLoading.news && target.status === "loading") queueMicrotask(() => {
      if (target?.id === id && target.status === "loading") void readExact();
    });
  }

  function currentArticle(state) {
    return selectNewsArticle({ target }, state.ui, activeLane(state)?.items);
  }

  function view(state) {
    sync(state);
    if (!eligible(state)) return null;
    const lane = activeLane(state);
    if (relatedLookup && (relatedLookup.storyId !== currentArticle(state)?.id
      || !canReadNewsEntity(state.data, relatedLookup.kind) || state.routeLoading.news
      || (relatedRead && (!current(relatedRead.ticket) || hasOverlay(state))))) retireRelated();
    return {
      ...head,
      categories: [ALL, ...categories.keys()],
      items: lane?.items || [],
      page: lane?.page,
      paging: lane && { status: lane.status, notice: lane.notice },
      target,
      relatedLookup,
      feedUnavailable: Boolean(state.routeErrors.news),
    };
  }

  function operationCurrent(operation, active) {
    const state = store.getState();
    return operation === active && !operation.controller.signal.aborted
      && current(operation.ticket) && eligible(state) && !state.routeLoading.news;
  }

  function startOperation(keys = ["news"]) {
    return { ticket: capture(keys), controller: new AbortController() };
  }

  async function openRelated(kind, rawKey, button) {
    const state = store.getState();
    if (!eligible(state) || !canReadNewsEntity(state.data, kind) || hasOverlay(state) || state.routeLoading.news) return;
    const story = currentArticle(state), key = publicRelatedNewsKey(kind, rawKey);
    if (!hasRelatedNewsKey(story, kind, key)
      || (relatedLookup?.kind === kind && relatedLookup.key === key
        && ["loading", "unavailable"].includes(relatedLookup.status))) return;

    retireRelated();
    const selection = { kind, key, storyId: story.id };
    const endpoint = kind === "country" ? "country" : "marketAsset";
    const params = kind === "country" ? { countryId: key } : { assetId: key, projection: "news-reference" };
    const payload = kind === "ticker" ? { historyLimit: NEWS_ASSET_HISTORY_LIMIT } : undefined;
    const operation = startOperation(["news", endpoint]);
    const active = () => operationCurrent(operation, relatedRead) && !hasOverlay(store.getState())
      && currentArticle(store.getState())?.id === story.id && canReadNewsEntity(store.getState().data, kind);
    relatedRead = operation;
    relatedLookup = { ...selection, status: "loading" };
    render();
    try {
      const response = await api.request(endpoint, { params, payload, force: true, signal: operation.controller.signal });
      if (!active()) return;
      const modal = kind === "country" ? readNewsCountryDetail(response, key, store.getState().data, story)
        : readNewsTickerDetail(response, key);
      if (!modal) throw new Error("Invalid related detail response.");
      relatedRead = null;
      relatedLookup = null;
      openModal(modal, button);
    } catch (error) {
      if (!active() || obsolete(error)) return;
      const status = Number(error?.status);
      if (status === 401) { handleInvalidSession(error); return; }
      relatedLookup = { ...selection, status: status === 403 || status === 404 ? "unavailable" : "error" };
    } finally {
      if (relatedRead === operation) {
        relatedRead = null;
        if (relatedLookup.status === "loading") relatedLookup = { ...selection, status: "error" };
        render();
      }
    }
  }

  async function readExact(retry = false) {
    const state = store.getState(), id = state.ui.newsId;
    if (exact || !eligible(state) || state.routeLoading.news || !isPublicNewsReference(id)
      || target?.id !== id || target.status !== (retry ? "error" : "loading")) return;
    const operation = { ...startOperation(), id };
    exact = operation;
    target = { id, status: "loading" };
    if (retry) render();
    try {
      const reply = await api.request("news", { payload: { bulletinRef: id }, force: true, signal: operation.controller.signal });
      if (!operationCurrent(operation, exact) || store.getState().ui.newsId !== id) return;
      const page = readPublicNewsPage(reply);
      if (page?.limit !== 1 || page.nextCursor !== null || reply.items.some((item) => item.id !== id)) {
        throw new Error("Invalid linked story response.");
      }
      const item = normalizeWorldNewsRead(reply, store.getState().data).items[0];
      target = item ? { id, status: "ready", item } : { id, status: "unavailable" };
    } catch (error) {
      if (!operationCurrent(operation, exact) || obsolete(error)) return;
      if (Number(error?.status) === 401) { handleInvalidSession(error); return; }
      target = { id, status: "error" };
    } finally {
      if (exact === operation) {
        exact = null;
        if (target?.status === "loading") target = { id, status: "error" };
        render();
      }
    }
  }

  async function loadOlder() {
    const state = store.getState(), category = categoryFor(state), lane = activeLane(state);
    const cursor = lane?.page?.nextCursor;
    const categoryKey = categories.get(category);
    if (paging || !eligible(state) || state.routeLoading.news || hasOverlay(state) || !cursor
      || (category !== ALL && !categoryKey)) return;
    const operation = { ...startOperation(), lane, category };
    paging = operation;
    lane.status = "loading";
    lane.notice = "";
    render();
    try {
      const payload = { cursor, limit: lane.page.limit, ...(categoryKey ? { category: categoryKey } : {}) };
      const reply = await api.request("news", { payload, force: true, signal: operation.controller.signal });
      if (!operationCurrent(operation, paging) || categoryFor(store.getState()) !== category) return;
      const page = readPublicNewsPage(reply);
      if (page?.limit !== payload.limit || page.nextCursor === cursor || lane.used.has(page.nextCursor)
        || (categoryKey && reply.items.some((item) => item.category !== categoryKey))) {
        throw new Error("Invalid older stories response.");
      }
      const known = new Set(lane.items.map((item) => item.id));
      const added = normalizeWorldNewsRead(reply, store.getState().data).items.filter((item) => !known.has(item.id));
      if (!added.length && page.nextCursor) throw new Error("News page did not advance.");
      lane.items = [...lane.items, ...added];
      lane.used.add(cursor);
      lane.page = page;
      lane.status = "idle";
      rememberCategories(added);
      if (added.length) lane.notice = `${added.length} older ${added.length === 1 ? "story" : "stories"} loaded.`;
      if (ownerDocument.activeElement?.matches(OLDER)) {
        nextFocus = added[0] ? { rowId: added[0].id } : { selector: page.nextCursor ? OLDER : FEED };
      }
    } catch (error) {
      if (!operationCurrent(operation, paging) || obsolete(error)) return;
      if (Number(error?.status) === 401) { handleInvalidSession(error); return; }
      lane.status = "error";
    } finally {
      if (paging === operation) {
        paging = null;
        if (lane.status === "loading") lane.status = "idle";
        render();
      }
    }
  }

  async function retryFeed(button) {
    const state = store.getState();
    if (!eligible(state) || hasOverlay(state) || state.routeLoading.news || !state.routeErrors.news) return;
    const preserveFocus = ownerDocument.activeElement === button;
    const ticket = capture();
    await lifecycle.loadRouteData("news", { force: true });
    const latest = store.getState();
    if (!preserveFocus || !current(ticket) || !eligible(latest) || hasOverlay(latest)
      || ownerDocument.activeElement !== ownerDocument.body) return;
    const retry = mount.querySelector(`${VIEW} ${RETRY_FEED}`);
    (retry || mount.querySelector(`${VIEW} ${FEED}`))?.focus();
  }

  function beforeRender(state) {
    const page = mount.querySelector(VIEW);
    if (state.status !== "ready" || !page) return;
    const active = ownerDocument.activeElement;
    const category = page.querySelector('[data-player-news-category][aria-pressed="true"]')?.dataset.playerNewsCategory || ALL;
    const top = page.querySelector(ROWS)?.scrollTop || 0;
    if (state.route !== "news") {
      returnView = { category, top, documentTop: ownerDocument.defaultView.scrollY };
      return;
    }
    if (state.routeLoading.news && heldView && !mount.contains(active)) return;
    const inside = page.contains(active);
    const selector = mount.contains(active) ? selectorForElement(active) : "";
    const label = !inside && active?.getAttribute("aria-label");
    heldView = {
      category, top, inside,
      selector: selector && label ? `${selector}[aria-label="${CSS.escape(label)}"]` : selector,
    };
  }

  function afterRender() {
    const state = store.getState();
    const page = mount.querySelector(VIEW);
    if (!eligible(state) || !page) return;
    const previous = heldView;
    const returning = !linkedFocus && returnView;
    const reading = returning || previous;
    const rows = page.querySelector(ROWS);
    if (rows && reading?.category === categoryFor(state)) rows.scrollTop = reading.top;
    heldView = null;

    const pending = nextFocus;
    nextFocus = null;
    const incoming = linkedFocus && linkedFocus === state.ui.newsId && target?.status !== "loading";
    const linked = incoming && (!previous?.selector || previous.selector === MAIN);
    if (incoming && (!linked || hasOverlay(state))) linkedFocus = "";
    if (hasOverlay(state)) return;
    const selector = pending?.rowId ? `[data-player-news-select="${CSS.escape(pending.rowId)}"]`
      : pending?.selector || (linked ? STORY : previous?.selector);
    const ticket = capture();
    function restoreReadingPosition() {
      const latest = store.getState();
      if (returnView !== returning || !current(ticket) || !eligible(latest)
        || latest.routeLoading.news || hasOverlay(latest)) return;
      const currentRows = mount.querySelector(`${VIEW} ${ROWS}`);
      if (!currentRows) return;
      returnView = null;
      if (returning.category !== categoryFor(latest)) return;
      ownerDocument.defaultView.scrollTo({ top: returning.documentTop, behavior: "auto" });
      currentRows.scrollTop = returning.top;
    }
    function restore() {
      if (!current(ticket) || !page.isConnected || hasOverlay(store.getState())) return;
      if (linked && linkedFocus === state.ui.newsId) linkedFocus = "";
      const active = ownerDocument.activeElement;
      if (!selector || (active !== ownerDocument.body && !(linked && active?.matches(MAIN)))) return;
      const root = pending || linked || previous?.inside ? page : mount;
      const element = [...root.querySelectorAll(selector)].find((node) => node.getClientRects().length)
        || (previous?.inside && selector === RETRY_FEED ? page.querySelector(FEED) : null);
      element?.focus({ preventScroll: !(linked || pending?.reveal || pending?.rowId) });
    }
    if (returning) queueFrame(restoreReadingPosition);
    if (linked) queueFrame(restore);
    else if (selector) restore();
  }

  return {
    view, beforeRender, afterRender, loadOlder, retryFeed, openRelated,
    retryStory() {
      const state = store.getState();
      if (!eligible(state) || hasOverlay(state) || target?.status !== "error") return;
      nextFocus = { selector: STORY, reveal: true };
      return readExact(true);
    },
    hasReturnPosition() { return Boolean(returnView && !linkedFocus); },
    openLinked(id) { linkedFocus = id; returnView = null; },
    destroy() { destroyed = true; clearHead(); },
  };
}
