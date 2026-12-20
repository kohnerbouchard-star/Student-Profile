import { createGameLifecycleController } from "./GameLifecycleController.js";
import { GameLifecyclePanel } from "./GameLifecyclePanel.js";
import { normalizeOverviewNotifications, normalizeOverviewReadModel } from "../../api/overview-read-model.js";
import {
  beginAdminDataLoad,
  createAdminDataState,
  rejectAdminDataLoad,
  resolveAdminDataLoad,
} from "../../core/data-state.js";
import { createAdminErrorEnvelope, normalizeAdminError } from "../../core/error-envelope.js";
import { OverviewNotifications } from "./OverviewNotifications.js";
import { OverviewRoute } from "./OverviewRoute.js";

const ACCESS_LOST_CODES = new Set(["SESSION_REQUIRED", "MFA_REQUIRED", "PERMISSION_DENIED", "NOT_FOUND"]);

/** Owns Overview loading, normalization, route rendering, and cancellation. */
export function createOverviewController({
  api,
  selectedGameId,
  hasPermission = () => false,
  onChange = () => {},
  onResolved = () => {},
  onNotificationsChange = () => {},
} = {}) {
  if (!api?.readOverview || !api.readOverviewNotifications) throw new TypeError("Overview API is unavailable.");
  let state = createAdminDataState();
  let notificationState = createAdminDataState();
  if (!hasPermission("game.read")) {
    notificationState = rejectAdminDataLoad(notificationState, createAdminErrorEnvelope({ code: "PERMISSION_DENIED" }));
  }
  let notificationRequest = null;
  let notificationDrawerView = null;
  let overviewView = null;
  const leaderboardOptions = { query: "", sort: null };
  let destroyed = false;
  let lifecycleView = null;
  const lifecycle = createGameLifecycleController({
    api, gameId: selectedGameId, hasPermission,
    onChange: () => lifecycleView?.update(),
    onApplied: () => { void loadOverview(); },
  });

  function publish() {
    if (!destroyed) onChange(state);
  }

  function load() {
    lifecycleView?.deactivate();
    void lifecycle.load();
    return loadOverview();
  }

  function rejectOverview(error, requestVersion) {
    const accessLost = ACCESS_LOST_CODES.has(error.code);
    const previous = accessLost ? createAdminDataState() : state;
    state = rejectAdminDataLoad(previous, error, { requestVersion });
    publish();
  }

  async function loadOverview() {
    if (destroyed || !hasPermission("game.read")) return;
    void refreshNotifications();
    const requestedVersion = api.getRequestVersion() + 1;
    state = beginAdminDataLoad(state, { requestVersion: requestedVersion });
    publish();

    let result;
    try {
      result = await api.readOverview({ gameId: selectedGameId });
    } catch (error) {
      if (destroyed || requestedVersion !== state.requestVersion) return;
      rejectOverview(normalizeAdminError(error), requestedVersion);
      return;
    }
    if (destroyed || !result.current) return;

    const dashboard = result.panels.dashboard;
    if (dashboard?.status !== "fulfilled") {
      const error = dashboard?.reason || createAdminErrorEnvelope({
        code: "REQUEST_FAILED",
        retryable: true,
      });
      rejectOverview(error, result.requestVersion);
      return;
    }

    const model = normalizeOverviewReadModel(result, { includeNotificationsInEmpty: false });
    const data = Object.freeze({ model, panels: result.panels });
    state = resolveAdminDataLoad(state, data, {
      empty: model.isEmpty,
      requestVersion: result.requestVersion,
    });
    onResolved(data);
    publish();
  }

  function publishNotifications(nextState) {
    const previous = notificationState;
    notificationState = nextState;
    notificationDrawerView?.update(nextState);
    overviewView?.updateNotifications(nextState);
    const previousModel = previous.data;
    const model = nextState.data;
    if (previousModel?.notificationCount !== model?.notificationCount
      || previousModel?.notificationImplementationStatus !== model?.notificationImplementationStatus) {
      onNotificationsChange(model);
    }
  }

  function refreshNotifications({ afterMutation = false } = {}) {
    if (destroyed || !hasPermission("game.read")) return Promise.resolve(notificationState);
    if (notificationRequest && !afterMutation) return notificationRequest.promise;
    notificationRequest?.controller.abort();

    const request = { controller: new AbortController() };
    const requestVersion = notificationState.requestVersion + 1;
    notificationRequest = request;
    publishNotifications(beginAdminDataLoad(notificationState, { requestVersion }));
    request.promise = loadNotifications(request, requestVersion);
    return request.promise;
  }

  async function loadNotifications(request, requestVersion) {
    try {
      const result = await api.readOverviewNotifications({
        gameId: selectedGameId,
        signal: request.controller.signal,
      });
      if (destroyed || notificationRequest !== request) return notificationState;
      if (result.status === "rejected") throw result.reason;

      const model = normalizeOverviewNotifications(result.value);
      if (model.notifications === null && model.notificationImplementationStatus !== "not_configured") {
        throw createAdminErrorEnvelope({ code: "SERVICE_UNAVAILABLE", retryable: true });
      }
      const unchanged = JSON.stringify(model) === JSON.stringify(notificationState.data);
      publishNotifications(resolveAdminDataLoad(notificationState, unchanged ? notificationState.data : model, {
        empty: model.notifications?.length === 0,
        requestVersion,
      }));
    } catch (cause) {
      if (destroyed || notificationRequest !== request) return notificationState;
      const error = normalizeAdminError(cause);
      const accessLost = ACCESS_LOST_CODES.has(error.code);
      publishNotifications(rejectAdminDataLoad(accessLost ? createAdminDataState() : notificationState, error, {
        requestVersion,
      }));
    } finally {
      if (notificationRequest === request) notificationRequest = null;
    }
    return notificationState;
  }

  return Object.freeze({
    getState: () => state,
    load,
    refreshNotifications,
    render({ onOpenLegacy, onReviewLoan } = {}) {
      const previousSearch = overviewView?.leaderboardSearch;
      const selection = previousSearch && previousSearch.ownerDocument.activeElement === previousSearch
        ? [previousSearch.selectionStart, previousSearch.selectionEnd, previousSearch.selectionDirection]
        : null;
      if (!lifecycleView) lifecycleView = GameLifecyclePanel({ controller: lifecycle, hasPermission });
      lifecycleView.setGameName(state.data?.model?.game?.name);
      const view = OverviewRoute({
        lifecyclePanel: lifecycleView.element,
        state,
        leaderboardOptions,
        notificationState,
        onRefreshNotifications: refreshNotifications,
        hasPermission,
        onOpenLegacy,
        onRefresh: load,
        onReviewLoan,
      });
      overviewView = view;
      const nextSearch = view.leaderboardSearch;
      if (selection && nextSearch) queueMicrotask(() => {
        if (overviewView !== view || !nextSearch.isConnected) return;
        const { activeElement, body, documentElement } = nextSearch.ownerDocument;
        if (activeElement && activeElement !== body && activeElement !== documentElement) return;
        nextSearch.focus({ preventScroll: true });
        nextSearch.setSelectionRange(...selection);
      });
      return view;
    },
    deactivate() {
      overviewView = null;
      lifecycleView?.deactivate();
    },
    renderNotifications({ onReviewLoan } = {}) {
      notificationDrawerView = OverviewNotifications({ state: notificationState, onRetry: refreshNotifications, onReviewLoan });
      return notificationDrawerView.element;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      notificationRequest?.controller.abort();
      notificationRequest = null;
      notificationDrawerView = null;
      overviewView = null;
      lifecycleView?.destroy();
      lifecycle.destroy();
      api.cancelOverviewRequest();
    },
  });
}
