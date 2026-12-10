import { PlayerApi } from "../../api/player-api.js";
import { dispatchInvalidSession } from "../../core/dispatch-invalid-session.js";
import { updateStoreFromSnapshot } from "../../core/store.js";
import { normalizeMarketObservations } from "./price-history.js";
import {
  marketHistoryEnabled, marketHistoryForInstrument, mergeSelectedMarketHistory, selectedMarketInstrument,
} from "./selected-market-history.js";

export function installMarketHistoryFlow({ mount, terminal, config }) {
  const freshness = terminal.freshness;
  const api = new PlayerApi(config, { freshness, deferFreshnessSettlement: true });
  let selection = null;
  let active = null;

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

  function publish(operation, points, request, historyStatus) {
    const state = terminal.getState();
    if (active !== operation || !sameSelection(operation.selection, readTarget(state))
      || (freshness && !freshness.isCurrent(operation.ticket))) return false;
    const { asset } = operation.selection;
    return updateStoreFromSnapshot(state, (latest) => ({
      ...latest,
      data: { ...latest.data, marketHistory: { assetId: asset.id, currency: asset.listingCurrencyCode, points, request, historyStatus } },
    }));
  }

  async function load(target) {
    if (active || selection !== target) return;
    const { asset } = target;
    const history = marketHistoryForInstrument(terminal.getState().data, asset);
    const previous = normalizeMarketObservations(history.history);
    api.setSession(config);
    const operation = { selection: target, controller: new AbortController(), ticket: freshness?.capture() };
    active = operation;
    if (!publish(operation, previous, "loading", history.historyStatus)) { active = null; return; }
    try {
      const result = await api.request("marketAsset", {
        params: { assetId: asset.symbol, projection: "history" }, force: true, signal: operation.controller.signal,
      });
      const merged = mergeSelectedMarketHistory(result, asset, previous);
      if (!merged) {
        publish(operation, previous, "failed", previous.length ? "last-loaded" : "unavailable");
      } else if (merged.length) {
        publish(operation, merged, "ready", "loaded");
      } else {
        publish(operation, previous, "empty", previous.length ? "last-loaded" : "unavailable");
      }
    } catch (error) {
      if (active === operation && !operation.controller.signal.aborted
        && (!freshness || freshness.isCurrent(operation.ticket)) && !dispatchInvalidSession(error, config)) {
        publish(operation, previous, "failed", previous.length ? "last-loaded" : "unavailable");
      }
    } finally {
      if (active === operation) active = null;
    }
  }

  function select(state) {
    const target = readTarget(state);
    if (sameSelection(selection, target)) return;
    active?.controller.abort();
    active = null;
    selection = target;
    if (target) queueMicrotask(() => { if (sameSelection(target, readTarget(terminal.getState()))) void load(target); });
  }

  const unsubscribe = terminal.subscribe(select);
  select(terminal.getState());

  function click(event) {
    const button = event.target.closest?.("[data-player-market-history-refresh]");
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (selection && button.getAttribute("aria-disabled") !== "true") void load(selection);
  }

  mount.addEventListener("click", click, true);
  return { destroy() {
    selection = null;
    active?.controller.abort();
    active = null;
    unsubscribe();
    mount.removeEventListener("click", click, true);
  } };
}
