import { publicCountryReference, readScopedCountryDetail } from "../../api/country-news-read-model.js";
import { isResourceReady } from "../../api/resource-status.js";
import { parsePlayerInstant } from "../../core/date-time.js";

function canReadCountry(state, macro) {
  return Boolean(macro?.key && state.data?.capabilities?.endpointKeys?.country === true);
}

function olderEconomy(next, previous) {
  const incoming = parsePlayerInstant(next.effectiveAt);
  const accepted = parsePlayerInstant(previous?.effectiveAt);
  if (!Number.isFinite(incoming) || !Number.isFinite(accepted)) return false;
  if (incoming !== accepted) return incoming < accepted;
  return Number.isSafeInteger(next.snapshotSequence) && Number.isSafeInteger(previous.snapshotSequence)
    && next.snapshotSequence < previous.snapshotSequence;
}

function canRetainEconomy(error) {
  const status = Number(error?.status || 0);
  return status >= 500 || status === 429
    || ["NETWORK_ERROR", "OFFLINE", "REQUEST_TIMEOUT", "REQUEST_SUPERSEDED"].includes(error?.code);
}

export function createWorldCountryInspection({ store, api, lifecycle }) {
  let operation = null;
  const deniedRows = new WeakSet();
  const { capture, current, handleInvalidSession } = lifecycle;

  function holds(state, ticket) {
    return current(ticket) && state.status === "ready" && state.route === "world" && state.modal?.worldMacro?.ticket === ticket;
  }

  function retire() {
    const previous = operation;
    operation = null;
    previous?.controller.abort();
  }

  const unsubscribe = store.subscribe((state) => {
    if (operation && (!holds(state, operation.ticket) || !canReadCountry(state, state.modal.worldMacro))) retire();
  });

  function begin(country) {
    const denied = deniedRows.has(country);
    return { key: publicCountryReference(country.id), ticket: capture(), directoryRow: country,
      status: denied ? "unavailable" : "recorded", snapshot: denied ? null : country };
  }

  function view(modal, state) {
    const macro = modal?.worldMacro;
    if (!macro) return modal;
    const directory = state.data?.resourceStatus?.countries;
    const rows = Array.isArray(state.data?.countries) ? state.data.countries : [];
    const owned = holds(state, macro.ticket);
    const authorized = owned && ![403, 404].includes(directory?.status)
      && (!isResourceReady(state.data, "countries") || rows.filter((entry) => entry.id === modal.country.id).length === 1);
    if (!authorized) return { ...modal,
      ...(owned ? {} : { country: { name: "Country unavailable", capital: "Unavailable", tone: "cyan" } }),
      relatedAssets: [], relatedNews: [], relatedContracts: [], canOpenNews: false,
      relatedAvailability: { assets: false, contracts: false, news: false },
      worldMacro: { ...macro, status: "unavailable", snapshot: null } };
    return { ...modal, worldMacro: { ...macro,
      ...(macro.status === "checking" && !operation ? { status: macro.snapshot ? "retained" : "unavailable" } : {}),
      canRefresh: canReadCountry(state, macro),
    } };
  }

  async function refresh(button) {
    const state = store.getState();
    const macro = state.modal?.worldMacro;
    if (!macro || (macro.status === "checking" && operation) || !view(state.modal, state).worldMacro.canRefresh) return;
    const { ticket, key } = macro;
    const controller = new AbortController();
    const read = { ticket, controller };
    operation = read;
    const active = () => operation === read && holds(store.getState(), ticket);
    function publish(status, snapshot, country = null) {
      store.setState((latest) => ({ ...latest, modal: {
        ...latest.modal, country: country || latest.modal.country,
        worldMacro: { ...macro, status, snapshot },
      } }));
    }
    button?.focus({ preventScroll: true });
    publish("checking", macro.snapshot);
    try {
      const result = await api.request("country", { params: { countryId: key }, force: true, signal: controller.signal });
      if (!active()) return;
      const country = readScopedCountryDetail(result, key, store.getState().data);
      if (!country) publish("unavailable", null);
      else if (olderEconomy(country, macro.snapshot)) publish("retained", macro.snapshot);
      else {
        deniedRows.delete(macro.directoryRow);
        publish("recorded", country, country);
      }
    } catch (error) {
      if (!active()) return;
      const status = Number(error?.status);
      if (status === 401) handleInvalidSession(error);
      else if (macro.snapshot && canRetainEconomy(error)) publish("retained", macro.snapshot);
      else {
        if (status === 403 || status === 404) deniedRows.add(macro.directoryRow);
        publish("unavailable", null);
      }
    } finally {
      if (operation === read) operation = null;
    }
  }

  return { begin, view, refresh, destroy() { unsubscribe(); retire(); } };
}
