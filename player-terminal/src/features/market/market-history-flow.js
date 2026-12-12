import { PlayerApi } from "../../api/player-api.js";
import { resourceFreshnessMs } from "../../api/freshness.js";
import { dispatchInvalidSession } from "../../core/dispatch-invalid-session.js";
import { updateStoreFromSnapshot } from "../../core/store.js";
import { normalizeMarketObservations } from "./price-history.js";
import { installMarketObservationView } from "./market-observation-view.js";
import {
  marketHistoryEnabled, marketHistoryForInstrument, mergeSelectedMarketHistory, selectedMarketInstrument,
} from "./selected-market-history.js";

const MINIMUM_HISTORY_REFRESH_MS = 15_000;

export function installMarketHistoryFlow({ mount, terminal, config, runtime = globalThis }) {
  const freshness = terminal.freshness;
  const stopObservationView = installMarketObservationView({ mount, terminal });
  const api = new PlayerApi(config, { freshness, deferFreshnessSettlement: true });
  const configuredCadence = resourceFreshnessMs("marketAsset", config.resourceFreshnessMs);
  const interval = configuredCadence > 0 ? Math.max(MINIMUM_HISTORY_REFRESH_MS, configuredCadence) : Infinity;
  let selection = null;
  let active = null;
  let nextReadAt = 0;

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

  function publish(operation, points, request, historyStatus) {
    const state = terminal.getState();
    if (!ownsRead(operation, state)) return false;
    const { asset } = operation.selection;
    const entry = state.data.marketHistory;
    if (entry?.assetId === asset.id && entry.currency === asset.listingCurrencyCode
      && entry.request === request && entry.historyStatus === historyStatus
      && JSON.stringify(entry.points) === JSON.stringify(points)) return true;
    return updateStoreFromSnapshot(state, (latest) => ({
      ...latest,
      data: { ...latest.data, marketHistory: { assetId: asset.id, currency: asset.listingCurrencyCode, points, request, historyStatus } },
    }));
  }

  async function load(target, foreground = false) {
    if (active || selection !== target || !isPresent()) return;
    const { asset } = target;
    const history = marketHistoryForInstrument(terminal.getState().data, asset);
    const previous = normalizeMarketObservations(history.history);
    api.setSession(config);
    const operation = { selection: target, controller: new AbortController(), ticket: freshness?.capture(),
      foreground, previous, history };
    active = operation;
    nextReadAt = Date.now() + interval;
    if (foreground && !publish(operation, previous, "loading", history.historyStatus)) { active = null; return; }
    try {
      const result = await api.request("marketAsset", {
        params: { assetId: asset.symbol, projection: "history" }, force: true, signal: operation.controller.signal,
      });
      if (!isPresent()) return;
      const merged = mergeSelectedMarketHistory(result, asset, previous);
      if (!merged) {
        publish(operation, previous, "failed", previous.length ? "last-loaded" : "unavailable");
      } else if (merged.length) {
        publish(operation, merged, "ready", "loaded");
      } else {
        publish(operation, previous, "empty", previous.length ? "last-loaded" : "unavailable");
      }
    } catch (error) {
      if (isPresent() && ownsRead(operation, terminal.getState()) && !operation.controller.signal.aborted
        && !dispatchInvalidSession(error, config, runtime)) {
        nextReadAt = Math.max(nextReadAt, Date.now() + (Number(error?.retryAfterMs) || 0));
        publish(operation, previous, "failed", previous.length ? "last-loaded" : "unavailable");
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

  function pauseRead() {
    if (isPresent() || !active) return;
    if (active.foreground) {
      const { previous, history } = active;
      publish(active, previous, history.historyRequest || "idle", history.historyStatus);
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
  runtime.document?.addEventListener("visibilitychange", pauseRead);
  runtime.addEventListener?.("offline", pauseRead);
  return {
    refreshWhenDue() {
      if (selection && Date.now() >= nextReadAt) void load(selection);
    },
    destroy() {
      selection = null;
      retireRead();
      unsubscribe();
      stopObservationView();
      mount.removeEventListener("click", click, true);
      runtime.document?.removeEventListener("visibilitychange", pauseRead);
      runtime.removeEventListener?.("offline", pauseRead);
    },
  };
}
