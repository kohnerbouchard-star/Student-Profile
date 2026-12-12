import { createResidencyRecovery, residencyIdentity } from "./residency-recovery.js";
import { canStartTravelQuote, reviewTravelQuote } from "./travel-quote-review.js";
import { createTravelDepartureControls, definitiveDepartureRejection, hasMatchingActiveDeparture, unconfirmedDeparture } from "./travel-departure-recovery.js";
import { createTravelReceiptRecovery } from "./travel-receipt-recovery.js";
import { selectedAnswers, selectedModes, setFormStatus, setProcessing } from "./world-form-actions.js";
import { PlayerApi } from "../../api/player-api.js";
import { isEndpointEnabled } from "../../api/capabilities.js";
import { normalizeApiError } from "../../api/errors.js";
import { WRITE_INVALIDATIONS } from "../../api/resource-plan.js";
import { confirmedArrivalAssignment } from "./arrival-assignment.js";
import { isResourceReady } from "../../api/resource-status.js";
import { confirmedWorldResource, countryDirectoryWorldModel, liveWorldModel, resetWorldRouteViewState, setWorldRouteViewState, WORLD_REFRESH_ADVISORY_MS } from "./world-route-view-state.js";
import { installWorldTravelView } from "./world-travel-view.js";

function isWorldRoute(state) {
  return state?.status === "ready" && state?.route === "world";
}

function stateMessage(error) {
  const normalized = normalizeApiError(error);
  if (normalized.code === "OFFLINE" || normalized.code === "NETWORK_ERROR") {
    return "Connection is unavailable. The last committed World view remains visible.";
  }
  if (normalized.status === 401) return "Your player session expired.";
  if (normalized.status === 404) return "Travel isn’t available.";
  if (normalized.code === "WORLD_TRAVEL_ARRIVAL_NOT_DUE") return "This trip is still in progress. Try again at or after the expected arrival time.";
  if (normalized.status === 409) return "World state changed. Refresh and review the current conditions.";
  if (normalized.status === 429) return "World actions are temporarily rate limited. Retry after the displayed interval.";
  return normalized.message || "The World service could not complete the request.";
}

export function installWorldRuntimeFlow({ mount, terminal, config }) {
  if (!(mount instanceof HTMLElement)) throw new TypeError("World runtime requires the Player Terminal mount.");
  const api = new PlayerApi(config);
  let model = null;
  let terminalWorldSource = null;
  let terminalWorldCheckedAt = 0;
  let quote = null;
  let departureIntent = null;
  let arrivalAttempt = null;
  let arrivalDraft = [];
  let arrivalMessage = "";
  const departureReceipts = createTravelReceiptRecovery(api);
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
  let activeWorldRead = null;
  let ownership = 0;
  const travelView = installWorldTravelView({ mount, subscribeShellRender: terminal.subscribeShellRender,
    isCurrent: () => isCurrent(ownership), publish: (travelDraft) => setWorldRouteViewState({ travelDraft }) });
  api.setSession(config);
  let ownsRoute = isWorldRoute(terminal.getState());
  function reconcileOwnership() {
    api.setSession(config);
    const terminalState = terminal.getState();
    const nextSession = api.sessionVersion, active = isWorldRoute(terminalState);
    departureReceipts.bind(terminalState?.status === "ready" && terminalState.data?.session?.travelRecoveryScopeRef,
      terminalState?.status === "ready" && terminalState.data?.capabilities?.endpointKeys?.travelReceipt === true,
      terminalState?.status === "ready" && terminalState.data?.capabilities?.endpointKeys?.travelQuoteClose === true
        && isEndpointEnabled(terminalState.data.capabilities, "travelQuoteClose"));
    const scope = JSON.stringify([nextSession, residencyIdentity(terminalState?.data?.session)]);
    const scopeChanged = scope !== residencyScope;
    if (scopeChanged) {
      residencyScope = scope;
      travelView.reset();
      terminalWorldSource = null;
      terminalWorldCheckedAt = 0;
      retiredResidencySource = lastResidencySource;
      residency.reset();
      residencyMessage = "";
      departureIntent = null;
      arrivalAttempt = null;
      arrivalDraft = [];
      arrivalMessage = "";
    }
    if (scopeChanged || active !== ownsRoute) {
      departureReceipts.retireRequests();
      ownership += 1;
      requestVersion += 1;
      quote = null;
      model = null;
      state = "idle";
      message = "";
      updatedAt = 0;
      resetWorldRouteViewState();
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
    if (!confirmedWorldResource(terminalState?.data)) return false;
    const sameSnapshot = source === terminalWorldSource;
    if (!sameSnapshot) {
      terminalWorldSource = source;
      terminalWorldCheckedAt = Date.now();
    }
    // A separate route snapshot cannot settle an explicit refresh of retained conditions.
    if (model && (sameSnapshot || state !== "ready")) return false;
    model = liveWorldModel(source);
    if (state !== "loading") state = "ready";
    updatedAt = terminalWorldCheckedAt;
    return true;
  }

  function render() {
    renderScheduled = false;
    if (destroyed || !reconcileOwnership()) return;
    const terminalState = terminal.getState();
    syncTerminalWorldModel(terminalState);
    const storedDeparture = departureReceipts.view(departureIntent?.quote);
    const document = mount.ownerDocument;
    const focused = document?.activeElement;
    const arrivalFocused = focused?.closest("#world-arrival-title, [data-world-form='arrivalClass'], [data-world-arrival-control]");
    setWorldRouteViewState({
      model,
      quote,
      arrivalDraft,
      arrivalMessage,
      arrivalRecovery: arrivalAttempt ? {
        status: arrivalAttempt.status,
        checking: state === "loading",
        checkedAbsent: arrivalAttempt.checkedAbsent,
        canRetry: arrivalAttempt.checkedAbsent && isEndpointEnabled(currentCapabilities(), "arrivalClass")
          && api.retainedWriteState("arrivalClass", arrivalAttempt.payload) === "retryable",
      } : null,
      travelDraft: travelView.read(model),
      residency: residency.record,
      residencyRecovery: residency.status,
      residencyMessage,
      residencyIdentity: residencyIdentity(terminalState?.data?.session),
      departureRecovery: departureReceipts.closed() ? { closed: true } : departureIntent || storedDeparture ? {
        quote: departureIntent?.quote, status: departureIntent?.status, stored: storedDeparture,
        checking: (state === "loading" && !departureReceipts.held()) || storedDeparture?.checking || storedDeparture?.close?.pending,
        canRetry: departureIntent?.status === "uncertain" && !departureReceipts.blocksReplay(departureIntent.quote)
          && api.retainedWriteState("travelExecute", { quoteId: departureIntent.quote.publicQuoteId }) === "retryable",
      } : null,
      state,
      message,
      updatedAt,
    });
    travelView.render(() => terminal.requestRender?.());
    if (arrivalFocused && !focused.isConnected && document.activeElement === document.body) {
      const answer = focused.matches('[data-question-id][type="radio"]')
        ? mount.querySelector(`[data-question-id="${CSS.escape(focused.dataset.questionId)}"][value="${CSS.escape(focused.value)}"]`) : null;
      const recovery = mount.querySelector('[data-world-action="arrival-check"]');
      (answer || recovery || mount.querySelector("#world-arrival-title"))?.focus();
    }
  }

  function scheduleRender() {
    if (renderScheduled || destroyed) return;
    renderScheduled = true;
    queueMicrotask(render);
  }

  async function load({ force = false, preserveMessage = false, reconcileResidency = false, afterReceipt = false } = {}) {
    if (!reconcileOwnership()) return null;
    const token = ownership;
    const version = ++requestVersion;
    const scope = residencyScope;
    const unsettledArrival = force && arrivalAttempt?.status === "unconfirmed" ? arrivalAttempt : null;
    if (unsettledArrival) unsettledArrival.checkedAbsent = false;
    const unresolved = reconcileResidency && residency.status === "uncertain" ? residency.attempt : null;
    const unconfirmedIntent = force && unconfirmedDeparture(departureIntent) ? departureIntent : null;
    const committedIntent = departureIntent?.status === "committed" ? departureIntent : null;
    api.setSession(config);
    state = "loading";
    if (!preserveMessage) message = "";
    scheduleRender();
    let read = null;
    try {
      // A read started before submission cannot confirm its outcome.
      if ((unsettledArrival || unconfirmedIntent || afterReceipt) && activeWorldRead) {
        await activeWorldRead.catch(() => null);
        if (!isCurrent(token) || version !== requestVersion) return null;
      }
      read = api.request("worldRuntime", { force });
      activeWorldRead = read;
      const next = await read;
      if (!isCurrent(token) || version !== requestVersion) return null;
      model = liveWorldModel(next);
      if (scope === residencyScope) residency.observe(next?.residency, unresolved);
      if (unconfirmedIntent && departureIntent === unconfirmedIntent && unconfirmedDeparture(departureIntent)
        && hasMatchingActiveDeparture(next, unconfirmedIntent.quote)) {
        departureReceipts.observe(next.travel.activeJourney);
        departureIntent = null;
        quote = null;
        message = "Departure confirmed. Your trip is in progress.";
        preserveMessage = true;
      } else if (committedIntent && departureIntent === committedIntent && committedIntent.status === "committed") {
        departureIntent = null;
        quote = null;
        message = "Departure committed. World state refreshed.";
        preserveMessage = true;
      }
      state = "ready";
      updatedAt = Date.now();
      if (unsettledArrival && arrivalAttempt === unsettledArrival) {
        if (confirmedArrivalAssignment(next?.arrival)) {
          settleArrival(next.arrival);
          preserveMessage = true;
        } else {
          unsettledArrival.checkedAbsent = next?.arrival?.required === true && next?.arrival?.assignment === null;
        }
      }
      if (!preserveMessage) message = unconfirmedIntent ? "This check didn’t confirm your departure." : "World refreshed.";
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
      const fallback = countryDirectoryWorldModel(terminal.getState()?.data);
      if (Number(normalized.status) === 404 && fallback) {
        model = fallback;
        state = "unavailable";
        updatedAt = 0;
        message = unconfirmedIntent ? "This check didn’t confirm your departure." : "Travel isn’t available. You can still explore countries.";
        scheduleRender();
        return fallback;
      }
      message = unconfirmedIntent ? "We couldn’t check your trip. Your departure is still unconfirmed."
        : model?.runtimeAvailable ? "We couldn’t refresh World. Use Refresh to check current conditions." : stateMessage(normalized);
      state = "unavailable";
      scheduleRender();
      return null;
    } finally {
      if (read && activeWorldRead === read) activeWorldRead = null;
    }
  }

  function settleArrival(arrival) {
    arrivalAttempt = null;
    arrivalDraft = [];
    arrivalMessage = "";
    if (model?.runtimeAvailable) model = { ...model, arrival };
    message = "Your Arrival Class is assigned.";
    void terminal.refreshResources(WRITE_INVALIDATIONS.arrivalClass).catch(scheduleRender);
    scheduleRender();
  }

  async function sendArrival(attempt) {
    if (!reconcileOwnership() || !isEndpointEnabled(currentCapabilities(), "arrivalClass")) return;
    const scope = residencyScope;
    const isRetry = attempt.status === "unconfirmed";
    attempt.status = "submitting";
    attempt.checkedAbsent = false;
    arrivalAttempt = attempt;
    arrivalMessage = "";
    scheduleRender();
    try {
      const { result } = await api.execute("arrivalClass", attempt.payload);
      reconcileOwnership();
      if (scope === residencyScope && arrivalAttempt === attempt) settleArrival(result.arrival);
    } catch (error) {
      reconcileOwnership();
      if (scope !== residencyScope || arrivalAttempt !== attempt) return;
      const failure = normalizeApiError(error);
      if (Number(failure.status) === 401) {
        await terminal.refresh();
        return;
      }
      if (!isRetry && [400, 403, 404, 422, 429].includes(Number(failure.status))) {
        arrivalAttempt = null;
        arrivalMessage = failure.message;
      } else attempt.status = "unconfirmed";
      scheduleRender();
    }
  }

  async function committedMutation(endpointKey, payload, params, form, successMessage) {
    if (!reconcileOwnership()) return null;
    const token = ownership;
    const sessionVersion = api.sessionVersion;
    const scope = residencyScope;
    const intent = endpointKey === "travelExecute" ? departureIntent : null;
    if (!isEndpointEnabled(currentCapabilities(), endpointKey)) {
      if (intent && !intent.uncertain) {
        departureReceipts.clearUnsentOrRejected(intent.quote.publicQuoteId);
        departureIntent = null;
      }
      else if (intent) intent.status = "uncertain";
      const detail = "This World action is not enabled for the current game.";
      setFormStatus(form, detail, true);
      message = detail;
      scheduleRender();
      return null;
    }
    api.setSession(config);
    const restore = setProcessing(form, true);
    setFormStatus(form, "Sending your request…");
    try {
      if (intent) departureReceipts.remember(intent.quote.publicQuoteId);
      const operation = await api.execute(endpointKey, payload, params);
      if (scope === residencyScope && sessionVersion === api.sessionVersion && (intent || endpointKey === "travelComplete")) {
        departureReceipts.observe(operation.result?.journey);
      }
      if (intent && sessionVersion === api.sessionVersion && departureIntent === intent) {
        intent.status = "committed";
        if (reconcileOwnership()) scheduleRender();
      }
      if (!isCurrent(token)) return null;
      const result = operation.result || {};
      if (endpointKey === "travelQuote") {
        quote = result.quote || null;
        if (quote) departureReceipts.clearClosed();
        message = quote ? "Your travel quote is ready to review." : "We couldn’t load a travel quote.";
        restore(quote ? "Quote ready" : "Completed");
        scheduleRender();
        return result;
      }
      if (endpointKey === "travelExecute") quote = null;
      restore("Committed");
      message = successMessage;
      const refreshed = await load({ force: true, preserveMessage: true });
      if (!isCurrent(token)) return null;
      if (!refreshed?.runtimeAvailable) {
        message = `${successMessage} We couldn’t refresh World. Use Refresh to check current conditions.`;
        scheduleRender();
      }
      return result;
    } catch (error) {
      const normalized = normalizeApiError(error);
      if (intent && sessionVersion === api.sessionVersion && departureIntent === intent) {
        const retryable = api.retainedWriteState("travelExecute", payload) === "retryable";
        if (!intent.uncertain && !retryable && definitiveDepartureRejection(normalized)) departureReceipts.clearUnsentOrRejected(intent.quote.publicQuoteId);
        if (retryable) intent.status = "uncertain";
        else if (intent.uncertain || departureReceipts.held()) intent.status = "blocked";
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
      const detail = departureIntent ? "We couldn’t confirm your departure. Check your trip before trying again." : stateMessage(normalized);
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
      const answers = selectedAnswers(form);
      if (arrivalAttempt) return;
      if (answers.length !== form.querySelectorAll("fieldset").length || answers.length < 6) {
        setFormStatus(form, "Answer every Arrival Class question.", true);
        return;
      }
      arrivalDraft = answers;
      await sendArrival({ payload: { answers } });
      return;
    }
    if (operation === "travelQuote") {
      if (departureIntent || departureReceipts.held()) {
        message = "Check your current departure before requesting another quote.";
        setFormStatus(form, message, true); scheduleRender(); return;
      }
      if (!canStartTravelQuote(model)) {
        setFormStatus(form, "You can’t request a new quote while a trip is in progress or your location is unavailable.", true);
        return;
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
        if (data.get("quoteId") !== original || departureIntent.status !== "uncertain"
          || departureReceipts.blocksReplay(departureIntent.quote) || api.retainedWriteState("travelExecute", { quoteId: original }) !== "retryable") {
          message = "We couldn’t confirm your departure. Check your trip before trying again.";
          setFormStatus(form, message, true); scheduleRender(); return;
        }
        departureIntent.status = "pending";
        await committedMutation("travelExecute", { quoteId: original }, {}, form, "Travel departure recovered.");
        return;
      }
      const review = reviewTravelQuote(quote, model);
      if (departureReceipts.held() || !review.usable || data.get("quoteId") !== quote?.publicQuoteId) {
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
      const receipt = departureReceipts.view()?.receipt;
      if (receipt?.status === "completed" && receipt.publicJourneyId === journeyId) return;
      await committedMutation("travelComplete", { journeyId }, { journeyId }, form, "Travel arrival committed.");
      return;
    }
    if (operation === "residencyRequest") await submitResidency(form);
  }

  const handleDepartureControl = createTravelDepartureControls({
    mount, receipts: departureReceipts, intent: () => departureIntent,
    captureOwner() {
      reconcileOwnership();
      const token = ownership;
      return () => isCurrent(token);
    },
    loadWorld: () => load({ force: true }), refreshSession: () => terminal.refresh(), render: scheduleRender,
    async settle(result, current) {
      departureIntent = quote = null;
      if (result === "expired") { message = ""; return; }
      const headline = departureReceipts.view().receipt.status === "completed" ? "Your trip is complete." : "Departure confirmed. Your trip is in progress.";
      message = headline;
      const refreshed = await load({ force: true, preserveMessage: true, afterReceipt: true });
      if (current() && refreshed?.runtimeAvailable !== true) message = `${headline} Refresh World to check your current location.`;
    },
  });

  function handleClick(event) {
    const action = event.target.closest?.("[data-world-action]");
    if (!action || !mount.contains(action)) return;
    if (action.dataset.worldAction === "arrival-check") {
      if (state !== "loading" && arrivalAttempt?.status === "unconfirmed") void load({ force: true }).catch(scheduleRender);
    } else if (action.dataset.worldAction === "arrival-retry") {
      if (state !== "loading" && arrivalAttempt?.status === "unconfirmed" && arrivalAttempt.checkedAbsent
        && api.retainedWriteState("arrivalClass", arrivalAttempt.payload) === "retryable") void sendArrival(arrivalAttempt);
    } else if (["retry", "refresh", "residency-refresh"].includes(action.dataset.worldAction)) void load({ force: true, reconcileResidency: true }).catch(scheduleRender);
    else handleDepartureControl(action);
  }

  function handleChange(event) {
    const form = event.target.closest?.('[data-world-form="arrivalClass"]');
    if (form && mount.contains(form) && reconcileOwnership()) arrivalDraft = selectedAnswers(form);
  }

  function handleConnectivity() {
    const offline = globalThis.navigator?.onLine === false;
    if (offline && model?.runtimeAvailable && state !== "loading") state = "unavailable";
    message = offline ? "You’re offline. You can still see the last known conditions."
      : "You’re back online. Refresh World to check current conditions.";
    scheduleRender();
  }

  const unsubscribe = terminal.subscribe((terminalState) => {
    if (!reconcileOwnership()) return;
    if (!syncTerminalWorldModel(terminalState) && !model && isResourceReady(terminalState.data, "countries")) {
      model = countryDirectoryWorldModel(terminalState.data);
      message = "Travel isn’t available. You can still explore countries.";
    }
    scheduleRender();
    if (model?.runtimeAvailable !== true && state !== "loading") void load({ force: true, preserveMessage: true });
  });
  mount.addEventListener("submit", handleSubmit);
  mount.addEventListener("click", handleClick);
  mount.addEventListener("change", handleChange);
  globalThis.addEventListener("online", handleConnectivity);
  globalThis.addEventListener("offline", handleConnectivity);
  const staleTimer = globalThis.setInterval(scheduleRender, WORLD_REFRESH_ADVISORY_MS / 4);

  reconcileOwnership();
  if (isWorldRoute(terminal.getState()) && !model && state === "idle") {
    const terminalState = terminal.getState();
    if (!syncTerminalWorldModel(terminalState)) {
      const fallback = countryDirectoryWorldModel(terminalState.data);
      if (fallback) {
        model = fallback;
        state = "ready";
        message = "Travel isn’t available. You can still explore countries.";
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
      departureReceipts.retireRequests();
      residency.reset();
      quote = null;
      model = null;
      requestVersion += 1;
      clearInterval(staleTimer);
      unsubscribe();
      travelView.destroy();
      mount.removeEventListener("submit", handleSubmit);
      mount.removeEventListener("click", handleClick);
      mount.removeEventListener("change", handleChange);
      globalThis.removeEventListener("online", handleConnectivity);
      globalThis.removeEventListener("offline", handleConnectivity);
      resetWorldRouteViewState();
    },
  });
}
