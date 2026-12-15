import { PlayerApi } from "../../api/player-api.js";
import { resourceFreshnessMs } from "../../api/freshness.js";
import { dispatchInvalidSession } from "../../core/dispatch-invalid-session.js";
import { updateStoreFromSnapshot } from "../../core/store.js";
import { normalizeMarketObservations } from "./price-history.js";
import { readPreviousListingPeriod } from "./market-previous-listing-period.js";
import { installMarketObservationView } from "./market-observation-view.js";
import {
  marketDetailMatchesInstrument, marketHistoryEnabled, marketHistoryForInstrument, mergeSelectedMarketHistory, readSelectedListing, selectedMarketInstrument, selectedMarketListing,
} from "./selected-market-history.js";

const MINIMUM_HISTORY_REFRESH_MS = 15_000;

export function installMarketHistoryFlow({ mount, terminal, config, runtime = globalThis, readSnapshot }) {
  const freshness = terminal.freshness;
  const stopObservationView = installMarketObservationView({ mount, terminal });
  const api = new PlayerApi(config, { freshness, deferFreshnessSettlement: true });
  const configuredCadence = resourceFreshnessMs("marketAsset", config.resourceFreshnessMs);
  const interval = configuredCadence > 0 ? Math.max(MINIMUM_HISTORY_REFRESH_MS, configuredCadence) : Infinity;
  let selection = null;
  let active = null;
  let nextReadAt = 0;
  let serverWait = null;

  function readTarget(state) {
    if (state.status !== "ready" || state.route !== "market" || state.routeLoading?.market
      || state.routeErrors?.market || !marketHistoryEnabled(state.data, config)) return null;
    const asset = selectedMarketInstrument(state.data, state.ui);
    return asset?.id && asset.symbol && asset.listingCurrencyCode ? { asset, session: state.data.session } : null;
  }

  function sameSelection(left, right) {
    return left?.asset.id === right?.asset.id && left?.asset.symbol === right?.asset.symbol
      && left?.asset.listingCurrencyCode === right?.asset.listingCurrencyCode && left?.session === right?.session;
  }

  function isPresent() {
    return runtime.document?.visibilityState !== "hidden" && runtime.navigator?.onLine !== false;
  }

  function ownsRead(operation, state) {
    return active === operation && sameSelection(operation.selection, readTarget(state))
      && (!freshness || freshness.isCurrent(operation.ticket));
  }

  function publishHistory(state, asset, points, request, historyStatus, previousListingPeriod, price) {
    const entry = state.data.marketHistory;
    const session = state.data.session;
    const wait = request === "rate-limited" ? serverWait?.notice : undefined;
    const restricted = request === "denied" || request === "missing";
    const listing = restricted ? null : price ?? selectedMarketListing(state.data, asset);
    // Switching symbols can fall back to an older detail embedded in the directory.
    const directoryAsset = restricted ? selectedMarketInstrument(state.data, state.ui) : null;
    let { market } = state.data;
    if (directoryAsset?.history?.length || directoryAsset?.previousListingPeriod) {
      const cleared = { ...directoryAsset, history: [], historyStatus: "unavailable" };
      delete cleared.previousListingPeriod;
      market = { ...market, assets: market.assets.map((item) => item === directoryAsset ? cleared : item) };
    }
    if (market === state.data.market && entry?.assetId === asset.id && entry.currency === asset.listingCurrencyCode && entry.session === session
      && entry.request === request && entry.wait === wait && entry.historyStatus === historyStatus
      && JSON.stringify(entry.listing) === JSON.stringify(listing)
      && JSON.stringify(entry.points) === JSON.stringify(points)
      && JSON.stringify(entry.previousListingPeriod) === JSON.stringify(previousListingPeriod)) return true;
    return updateStoreFromSnapshot(state, (latest) => ({
      ...latest,
      data: { ...latest.data, market, marketHistory: { assetId: asset.id, currency: asset.listingCurrencyCode,
        session, points, request, wait, historyStatus, previousListingPeriod, listing } },
    }));
  }

  function publish(operation, points, request, historyStatus, previousListingPeriod, price) {
    const state = terminal.getState();
    return ownsRead(operation, state)
      && publishHistory(state, operation.selection.asset, points, request, historyStatus, previousListingPeriod, price);
  }

  function waitingForServer(target) {
    if (!serverWait || Date.now() >= serverWait.notice.until) return false;
    return freshness ? freshness.isCurrent(serverWait.ticket) : serverWait.session === target.session;
  }

  async function load(target, foreground = false) {
    if (active || selection !== target || !isPresent()) return;
    const state = terminal.getState();
    if (!sameSelection(target, readTarget(state))) return;
    const { asset } = target;
    const history = marketHistoryForInstrument(state.data, asset);
    const previous = normalizeMarketObservations(history.history);
    api.setSession(config);
    if (waitingForServer(target)) {
      if (foreground) publishHistory(state, asset, previous, "rate-limited",
        previous.length ? "last-loaded" : "unavailable", { status: "unavailable" });
      return;
    }
    const operation = { selection: target, controller: new AbortController(), ticket: freshness?.capture(),
      assetTicket: freshness?.capture(["marketAsset"]),
      foreground, previous, history };
    active = operation;
    nextReadAt = Date.now() + interval;
    if (foreground && !publish(operation, previous, "loading", history.historyStatus, history.previousListingPeriod)) {
      active = null;
      return;
    }
    try {
      const { signal } = operation.controller;
      const read = (readSignal = signal) => api.request("marketAsset", {
        params: { assetId: asset.symbol, projection: "history" }, force: true, signal: readSignal,
      });
      const isCurrent = () => isPresent() && ownsRead(operation, terminal.getState())
        && (!freshness || freshness.isCurrent(operation.assetTicket));
      const result = readSnapshot
        ? await readSnapshot({ read, signal, isCurrent })
        : await read();
      if (!isPresent() || !ownsRead(operation, terminal.getState())) return;
      freshness?.assertCurrent(operation.assetTicket);
      const merged = mergeSelectedMarketHistory(result, asset, previous);
      const period = readPreviousListingPeriod(
        marketDetailMatchesInstrument(result, asset) ? result.previousListingPeriod : null,
        asset.listingCurrencyCode,
      );
      if (!merged) {
        publish(operation, previous, "failed", previous.length ? "last-loaded" : "unavailable", period);
      } else if (merged.length) {
        publish(operation, merged, "ready", "loaded", period, readSelectedListing(result, asset, merged.at(-1)));
      } else {
        publish(operation, previous, "empty", previous.length ? "last-loaded" : "unavailable", period);
      }
    } catch (error) {
      if (isPresent() && ownsRead(operation, terminal.getState()) && !operation.controller.signal.aborted
        && !dispatchInvalidSession(error, config, runtime)) {
        const status = Number(error?.status);
        if (status === 403 || status === 404) {
          // A denied detail or checkpoint cannot authorize the previous chart.
          // Retire this reader's cache only. The directory and review own separate reads.
          api.abortSessionRequests(false);
          nextReadAt = Infinity;
          publish(operation, [], status === 403 ? "denied" : "missing", "unavailable", { status: "unavailable" });
          return;
        }
        const retryAfter = Number(error?.retryAfterMs);
        const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter
          : status === 429 ? MINIMUM_HISTORY_REFRESH_MS : 0;
        if (delay) {
          const notice = { until: Date.now() + delay, busy: status === 429 };
          serverWait = { notice, ticket: operation.ticket, session: target.session };
          nextReadAt = Math.max(nextReadAt, notice.until);
        }
        publish(operation, previous, delay ? "rate-limited" : "failed",
          previous.length ? "last-loaded" : "unavailable", { status: "unavailable" });
      }
    } finally {
      if (active === operation) active = null;
    }
  }

  function retireRead() {
    const previous = active;
    active = null;
    previous?.controller.abort();
  }

  function refreshWhenDue() {
    if (!selection || active || !isPresent() || waitingForServer(selection)) return;
    const state = terminal.getState();
    const entry = state.data.marketHistory;
    const resuming = entry?.request === "rate-limited" && entry.session === selection.session
      && entry.assetId === selection.asset.id && entry.currency === selection.asset.listingCurrencyCode;
    if (Date.now() >= nextReadAt) void load(selection, resuming);
    else if (resuming) {
      // A short server wait can end before the next poll, even with automatic reads off.
      publishHistory(state, selection.asset, entry.points, "retry-ready", entry.historyStatus, entry.previousListingPeriod);
    }
  }

  function syncPresence() {
    if (isPresent()) {
      refreshWhenDue();
      return;
    }
    if (!active) return;
    if (active.foreground) {
      const { previous, history } = active;
      publish(active, previous, history.historyRequest || "idle", history.historyStatus, history.previousListingPeriod);
    }
    retireRead();
  }

  function select(state) {
    const target = readTarget(state);
    if (sameSelection(selection, target)) return;
    retireRead();
    selection = target;
    nextReadAt = 0;
    if (target) queueMicrotask(() => { if (selection === target) void load(target, true); });
  }

  const unsubscribe = terminal.subscribe(select);
  select(terminal.getState());

  function click(event) {
    const button = event.target.closest?.("[data-player-market-history-refresh]");
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (selection && button.getAttribute("aria-disabled") !== "true") void load(selection, true);
  }

  mount.addEventListener("click", click, true);
  runtime.document?.addEventListener("visibilitychange", syncPresence);
  runtime.addEventListener?.("online", syncPresence);
  runtime.addEventListener?.("offline", syncPresence);
  return {
    refreshWhenDue,
    destroy() {
      selection = null;
      retireRead();
      unsubscribe();
      stopObservationView();
      mount.removeEventListener("click", click, true);
      runtime.document?.removeEventListener("visibilitychange", syncPresence);
      runtime.removeEventListener?.("online", syncPresence);
      runtime.removeEventListener?.("offline", syncPresence);
    },
  };
}
