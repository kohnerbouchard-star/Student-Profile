import { createWorldArrivalFlow } from "./arrival-flow.js";
import { WRITE_INVALIDATIONS } from "../../api/resource-plan.js";
import { createResidencyRecovery, residencyIdentity } from "./residency-recovery.js";
import { reviewTravelQuote } from "./travel-quote-review.js";
import { installWorldTravelView, selectedModes } from "./world-travel-view.js";
import { PlayerApi } from "../../api/player-api.js";
import { isEndpointEnabled } from "../../api/capabilities.js";
import { normalizeApiError } from "../../api/errors.js";
import { resetWorldRouteViewState, setWorldRouteViewState } from "./world-route-view-state.js";

const STALE_AFTER_MS = 60_000;

function isWorldRoute(state) {
  return state?.status === "ready" && state?.route === "world";
}

function hasReadyWorldResource(state) {
  const { worldRuntime: source, resourceStatus } = state?.data || {};
  return resourceStatus?.worldRuntime?.state === "ready" && Boolean(source && typeof source === "object" && !Array.isArray(source));
}

function hasReadyCountriesResource(state) {
  return state?.data?.resourceStatus?.countries?.state === "ready" && Array.isArray(state?.data?.countries);
}

function fallbackWorldModel(state) {
  const countries = Array.isArray(state?.data?.countries) ? state.data.countries : [];
  if (!countries.length) return null;
  return {
    runtimeAvailable: false,
    countries,
    campaign: null,
    arrival: { required: false },
    travel: { state: null, activeJourney: null },
    residency: null,
    world: null,
  };
}

function liveWorldModel(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...value, runtimeAvailable: true }
    : value;
}

function statusNode(form) {
  return form?.querySelector("[data-world-form-status]") || null;
}

function setFormStatus(form, message, invalid = false) {
  const node = statusNode(form);
  if (!node) return;
  node.textContent = message;
  node.setAttribute("role", invalid ? "alert" : "status");
}

function setProcessing(form, processing, label = "Processing") {
  const button = form?.querySelector('button[type="submit"]');
  if (!button) return () => {};
  const original = button.textContent;
  button.disabled = processing;
  button.setAttribute("aria-busy", String(processing));
  if (processing) button.textContent = label;
  return (completedLabel = "") => {
    button.removeAttribute("aria-busy");
    button.disabled = false;
    button.textContent = completedLabel || original;
    if (completedLabel) setTimeout(() => { button.textContent = original; }, 1200);
  };
}

function selectedAnswers(form) {
  return [...form.querySelectorAll('input[type="radio"]:checked')].map((input) => ({
    questionId: input.dataset.questionId || "",
    optionId: input.value,
  }));
}

function stateMessage(error) {
  const normalized = normalizeApiError(error);
  if (normalized.code === "OFFLINE" || normalized.code === "NETWORK_ERROR") {
    return "Connection is unavailable. The last committed World view remains visible.";
  }
  if (normalized.status === 401) return "Your player session expired.";
  if (normalized.status === 404) return "Travel isn’t available.";
  if (normalized.status === 409) return "World state changed. Refresh and review the current conditions.";
  if (normalized.status === 429) return "World actions are temporarily rate limited. Retry after the displayed interval.";
  return normalized.message || "The World service could not complete the request.";
}

export function installWorldRuntimeFlow({ mount, terminal, config }) {
  if (!(mount instanceof HTMLElement)) throw new TypeError("World runtime requires the Player Terminal mount.");
  const api = new PlayerApi(config);
  let model = null;
  let terminalWorldSource = null;
  let quote = null;
  let departureIntent = null;
  const residency = createResidencyRecovery();
  let residencyScope = "";
  let residencyMessage = "";
  let lastResidencySource = null;
  let lastResidencyResourceState;
  let retiredResidencySource = null;
  let state = "idle";
  let message = "";
  let updatedAt = 0;
  let destroyed = false;
  let renderScheduled = false;
  let requestVersion = 0;
  let ownership = 0;
  const travelView = installWorldTravelView({
    mount,
    subscribeShellRender: terminal.subscribeShellRender,
    isCurrent: () => isCurrent(ownership),
    publish: (travelDraft) => setWorldRouteViewState({ travelDraft })
  });
  const arrivalFlow = createWorldArrivalFlow({
    mount, api, terminal, active: reconcileOwnership, scheduleRender, selectedAnswers, setFormStatus,
    getScope() { reconcileOwnership(); return destroyed ? null : residencyScope; },
    enabled: () => isEndpointEnabled(currentCapabilities(), "arrivalClass"),
    check: () => load({ force: true, reconcileArrival: true }),
    publishDraft: (arrivalDraft) => setWorldRouteViewState({ arrivalDraft }),
    record(arrival) {
      if (model?.runtimeAvailable) model = { ...model, arrival };
      message = "Your Arrival Class is assigned.";
    },
    refreshEffects: () => config.usePreviewData === true
      ? load({ force: true, preserveMessage: true })
      : terminal.refreshResources(WRITE_INVALIDATIONS.arrivalClass),
  });
  api.setSession(config);
  let ownedSession = api.sessionVersion;
  let ownsRoute = isWorldRoute(terminal.getState());
  function reconcileOwnership() {
    api.setSession(config);
    const terminalState = terminal.getState();
    const nextSession = api.sessionVersion, active = isWorldRoute(terminalState);
    const scope = JSON.stringify([nextSession, residencyIdentity(terminalState?.data?.session)]);
    if (scope !== residencyScope) {
      residencyScope = scope;
      travelView.reset();
      arrivalFlow.reset();
      retiredResidencySource = lastResidencySource;
      residency.reset();
      residencyMessage = "";
    }
    if (nextSession !== ownedSession) departureIntent = null;
    if (nextSession !== ownedSession || active !== ownsRoute) {
      ownership += 1;
      requestVersion += 1;
      travelView.reset();
      quote = null;
      model = null;
      terminalWorldSource = null;
      state = "idle";
      message = "";
      updatedAt = 0;
      resetWorldRouteViewState();
      ownedSession = nextSession;
      ownsRoute = active;
    }
    return !destroyed && active;
  }
  const isCurrent = token => reconcileOwnership() && token === ownership;

  function currentCapabilities() {
    return terminal.getState()?.data?.capabilities || { routes: {}, actions: {} };
  }

  function syncTerminalWorldModel(terminalState) {
    const source = terminalState?.data?.worldRuntime;
    const residencyResourceState = terminalState?.data?.resourceStatus?.worldRuntime?.state;
    if (source !== lastResidencySource || residencyResourceState !== lastResidencyResourceState) {
      lastResidencySource = source;
      lastResidencyResourceState = residencyResourceState;
      if (residencyResourceState && residencyResourceState !== "ready") residency.markUnavailable();
      else if (source !== retiredResidencySource) residency.observe(source?.residency);
    }
    if (!hasReadyWorldResource(terminalState) || !source || source === terminalWorldSource) return false;
    terminalWorldSource = source;
    model = liveWorldModel(source);
    state = "ready";
    updatedAt = Date.now();
    return true;
  }

  function render() {
    renderScheduled = false;
    if (destroyed || !reconcileOwnership()) return;
    const terminalState = terminal.getState();
    syncTerminalWorldModel(terminalState);
    setWorldRouteViewState({
      model,
      quote,
      travelDraft: travelView.read(model),
      ...arrivalFlow.view(state === "loading"),
      residency: residency.record,
      residencyRecovery: residency.status,
      residencyMessage,
      residencyIdentity: residencyIdentity(terminalState?.data?.session),
      departureRecovery: departureIntent ? { quote: departureIntent.quote, status: departureIntent.status, canRetry: departureIntent.status === "uncertain" && api.retainedWriteState("travelExecute", { quoteId: departureIntent.quote.publicQuoteId }) === "retryable" } : null,
      state: state === "loading" && !model ? "loading" : state === "unavailable" && !model ? "unavailable" : "ready",
      message,
      updatedAt,
    });
    travelView.render(() => arrivalFlow.render(() => terminal.requestRender?.()));
  }

  function scheduleRender() {
    if (renderScheduled || destroyed) return;
    renderScheduled = true;
    queueMicrotask(render);
  }

  async function load({ force = false, preserveMessage = false, reconcileResidency = false, reconcileArrival = false } = {}) {
    if (!reconcileOwnership()) return null;
    const token = ownership;
    const version = ++requestVersion;
    const scope = residencyScope;
    const unresolved = reconcileResidency && residency.status === "uncertain" ? residency.attempt : null;
    const committedIntent = departureIntent?.status === "committed" ? departureIntent : null;
    const arrivalCheck = reconcileArrival ? arrivalFlow.beginCheck() : null;
    if (arrivalCheck) api.invalidateResources(["worldRuntime"]);
    api.setSession(config);
    state = "loading";
    if (!preserveMessage) message = "";
    scheduleRender();
    try {
      const next = await api.request("worldRuntime", { force });
      if (!isCurrent(token) || version !== requestVersion) return null;
      model = liveWorldModel(next);
      if (arrivalFlow.observe(arrivalCheck, next?.arrival)) preserveMessage = true;
      if (scope === residencyScope) residency.observe(next?.residency, unresolved);
      if (committedIntent && departureIntent === committedIntent && committedIntent.status === "committed") {
        departureIntent = null;
        quote = null;
        message = "Departure committed. World state refreshed.";
        preserveMessage = true;
      }
      state = "ready";
      updatedAt = Date.now();
      if (!preserveMessage) message = "World runtime refreshed.";
      scheduleRender();
      return model;
    } catch (error) {
      if (!isCurrent(token) || version !== requestVersion) return null;
      if (scope === residencyScope) residency.markUnavailable();
      const normalized = normalizeApiError(error);
      if (Number(normalized.status) === 401) {
        await terminal.refresh();
        return null;
      }
      const fallback = fallbackWorldModel(terminal.getState());
      if (Number(normalized.status) === 404 && fallback) {
        model = fallback;
        state = "ready";
        updatedAt = Date.now();
        message = stateMessage(normalized);
        scheduleRender();
        return fallback;
      }
      state = model ? "ready" : "unavailable";
      message = stateMessage(normalized);
      scheduleRender();
      return null;
    }
  }

  async function committedMutation(endpointKey, payload, params, form, successMessage) {
    if (!reconcileOwnership()) return null;
    const token = ownership;
    const sessionVersion = api.sessionVersion;
    const intent = endpointKey === "travelExecute" ? departureIntent : null;
    if (!isEndpointEnabled(currentCapabilities(), endpointKey)) {
      if (intent && !intent.uncertain) departureIntent = null;
      else if (intent) intent.status = "uncertain";
      const detail = "This World action is not enabled for the current game.";
      setFormStatus(form, detail, true);
      message = detail;
      scheduleRender();
      return null;
    }
    api.setSession(config);
    const restore = setProcessing(form, true);
    setFormStatus(form, "Submitting a replay-safe World action.");
    try {
      const operation = await api.execute(endpointKey, payload, params);
      if (intent && sessionVersion === api.sessionVersion && departureIntent === intent) {
        intent.status = "committed";
        if (reconcileOwnership()) scheduleRender();
      }
      if (!isCurrent(token)) return null;
      const result = operation.result || {};
      if (endpointKey === "travelQuote") {
        quote = result.quote || null;
        message = quote ? "Authoritative travel quote created. Review it before confirming." : "Quote completed without a usable result.";
        restore(quote ? "Quote ready" : "Completed");
        scheduleRender();
        return result;
      }
      if (endpointKey === "travelExecute") quote = null;
      restore("Committed");
      message = successMessage;
      const refreshed = await load({ force: true, preserveMessage: true });
      if (!isCurrent(token)) return null;
      if (!refreshed) {
        state = "ready";
        message = `${successMessage} Refresh failed; the committed result will reconcile when connectivity returns.`;
        scheduleRender();
      }
      return result;
    } catch (error) {
      const normalized = normalizeApiError(error);
      if (intent && sessionVersion === api.sessionVersion && departureIntent === intent) {
        const retryable = api.retainedWriteState("travelExecute", payload) === "retryable";
        if (retryable) intent.status = "uncertain";
        else if (intent.uncertain) intent.status = "blocked";
        else departureIntent = null;
        if (retryable) intent.uncertain = true;
        if (reconcileOwnership()) scheduleRender();
      }
      if (!isCurrent(token)) return null;
      restore();
      if (Number(normalized.status) === 401) {
        await terminal.refresh();
        return null;
      }
      const detail = departureIntent ? "The departure outcome is still unconfirmed. Review departure recovery below. " + stateMessage(normalized) : stateMessage(normalized);
      setFormStatus(form, detail, true);
      message = detail;
      scheduleRender();
      return null;
    }
  }

  async function submitResidency(form) {
    if (!isEndpointEnabled(currentCapabilities(), "residencyRequest")) {
      setFormStatus(form, "This World action is not enabled for the current game.", true);
      return;
    }
    const data = new FormData(form);
    const attempt = residency.begin(data.get("countryId"), String(data.get("expectedRevision") ?? ""));
    if (!attempt) {
      setFormStatus(form, "Review the current residency state before submitting a request.", true);
      return;
    }
    const scope = residencyScope;
    residencyMessage = "";
    scheduleRender();
    try {
      const operation = await api.execute("residencyRequest", { countryId: attempt.countryId, expectedRevision: attempt.expectedRevision });
      const active = reconcileOwnership();
      if (destroyed || scope !== residencyScope || residency.attempt !== attempt) return;
      const result = operation.result;
      const success = result?.ok === true || (config.usePreviewData === true && result?.ok === undefined);
      const status = residency.complete(attempt, success ? result?.residency : null);
      if (!active) return;
      // Refresh errors cannot downgrade a validated POST confirmation.
      if (status === "confirmed") await load({ force: true }).catch(scheduleRender);
      else scheduleRender();
    } catch (error) {
      const active = reconcileOwnership();
      if (destroyed || scope !== residencyScope || residency.attempt !== attempt || attempt.status !== "submitting") return;
      const normalized = normalizeApiError(error);
      const ambiguous = normalized.status >= 500 || normalized.status === 408
        || ["OFFLINE", "NETWORK_ERROR", "REQUEST_TIMEOUT", "REQUEST_ABORTED", "INVALID_RESPONSE"].includes(normalized.code);
      residency.fail(attempt, ambiguous);
      if (!active) return;
      if (normalized.status === 401) {
        await terminal.refresh().catch(scheduleRender);
        return;
      }
      residencyMessage = ambiguous ? "" : stateMessage(normalized);
      if (residencyMessage) setFormStatus(form, residencyMessage, true);
      scheduleRender();
    }
  }

  async function handleSubmit(event) {
    if (!reconcileOwnership()) return;
    const form = event.target.closest?.("[data-world-form]");
    if (!form || !mount.contains(form)) return;
    event.preventDefault();
    if (!form.checkValidity()) {
      const invalid = form.querySelector(":invalid");
      setFormStatus(form, invalid?.validationMessage || "Complete the required World fields.", true);
      invalid?.focus();
      return;
    }
    const operation = form.dataset.worldForm;
    if (operation === "arrivalClass") {
      await arrivalFlow.submit(form);
      return;
    }
    if (operation === "travelQuote") {
      if (departureIntent) {
        message = "Resolve the existing departure before requesting a replacement quote.";
        setFormStatus(form, message, true); scheduleRender(); return;
      }
      const data = new FormData(form);
      await committedMutation("travelQuote", {
        toLocationId: data.get("toLocationId"),
        allowedModes: selectedModes(form),
      }, {}, form, "Travel quote created.");
      return;
    }
    if (operation === "travelExecute") {
      const data = new FormData(form);
      if (departureIntent) {
        const original = departureIntent.quote.publicQuoteId;
        if (data.get("quoteId") !== original || departureIntent.status !== "uncertain" || api.retainedWriteState("travelExecute", { quoteId: original }) !== "retryable") {
          message = "The departure outcome is unconfirmed. Refresh World and seek administrator help if recovery is unavailable. Do not start another departure.";
          setFormStatus(form, message, true); scheduleRender(); return;
        }
        departureIntent.status = "pending";
        await committedMutation("travelExecute", { quoteId: original }, {}, form, "Travel departure recovered.");
        return;
      }
      const review = reviewTravelQuote(quote, model);
      if (!review.usable || data.get("quoteId") !== quote?.publicQuoteId) {
        message = review.usable ? "This form does not match the reviewed quote. Get a new travel quote before confirming." : review.message;
        setFormStatus(form, message, true);
        scheduleRender();
        return;
      }
      departureIntent = { quote, status: "pending", uncertain: false };
      await committedMutation("travelExecute", { quoteId: quote.publicQuoteId }, {}, form, "Travel departure committed.");
      return;
    }
    if (operation === "travelComplete") {
      const journeyId = form.dataset.journeyId || "";
      await committedMutation("travelComplete", { journeyId }, { journeyId }, form, "Travel arrival committed.");
      return;
    }
    if (operation === "residencyRequest") await submitResidency(form);
  }

  function handleClick(event) {
    const action = event.target.closest?.("[data-world-action]");
    if (!action || !mount.contains(action)) return;
    if (arrivalFlow.handleAction(action.dataset.worldAction, state === "loading")) return;
    if (["retry", "refresh", "residency-refresh"].includes(action.dataset.worldAction)) {
      void load({ force: true, reconcileResidency: true }).catch(scheduleRender);
    }
  }

  function handleConnectivity() {
    message = globalThis.navigator?.onLine === false
      ? "Offline. Cached World context remains available; mutations are disabled by the transport."
      : "Connection restored. Refresh to reconcile current World state.";
    scheduleRender();
  }

  const unsubscribe = terminal.subscribe((terminalState) => {
    if (!reconcileOwnership()) return;
    if (!syncTerminalWorldModel(terminalState) && hasReadyCountriesResource(terminalState) && !model) {
      model = fallbackWorldModel(terminalState);
      state = "ready";
      message = "Travel isn’t available.";
      updatedAt = Date.now();
    }
    scheduleRender();
    if (model?.runtimeAvailable !== true && state !== "loading") void load({ force: true, preserveMessage: true });
  });
  mount.addEventListener("submit", handleSubmit);
  mount.addEventListener("click", handleClick);
  globalThis.addEventListener("online", handleConnectivity);
  globalThis.addEventListener("offline", handleConnectivity);
  const staleTimer = globalThis.setInterval(scheduleRender, STALE_AFTER_MS / 4);

  reconcileOwnership();
  if (isWorldRoute(terminal.getState()) && !model && state === "idle") {
    const terminalState = terminal.getState();
    if (!syncTerminalWorldModel(terminalState)) {
      const fallback = fallbackWorldModel(terminalState);
      if (fallback) {
        model = fallback;
        state = "ready";
        message = "Travel isn’t available.";
        updatedAt = Date.now();
      }
      void load({ force: true, preserveMessage: Boolean(fallback) });
    }
  }

  return Object.freeze({
    refresh: () => load({ force: true, reconcileResidency: true }),
    getState: () => Object.freeze({ model, quote, state, message, updatedAt, departureStatus: departureIntent?.status || null }),
    destroy() {
      destroyed = true;
      ownership += 1;
      departureIntent = null;
      residency.reset();
      quote = null;
      model = null;
      requestVersion += 1;
      clearInterval(staleTimer);
      unsubscribe();
      travelView.destroy();
      arrivalFlow.destroy();
      mount.removeEventListener("submit", handleSubmit);
      mount.removeEventListener("click", handleClick);
      globalThis.removeEventListener("online", handleConnectivity);
      globalThis.removeEventListener("offline", handleConnectivity);
      resetWorldRouteViewState();
    },
  });
}
