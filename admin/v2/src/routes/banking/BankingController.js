import {
  ADMIN_DATA_STATES,
  beginAdminDataLoad,
  createAdminDataState,
  rejectAdminDataLoad,
  resolveAdminDataLoad,
} from "../../core/data-state.js";
import {
  createAdminErrorEnvelope,
  isAdminErrorEnvelope,
  normalizeAdminError,
} from "../../core/error-envelope.js";
import { BankingRoute } from "./BankingRoute.js";
import { CANCELLABLE_BANKING_CORRECTION_MARKER } from "./BankingCorrectionJournal.js";
import { ledgerPostedAt } from "./BankingLedgerValues.js";
import { createBankingRestoredCorrections } from "./BankingRestoredCorrections.js";
import { normalizeBankingReadModel, normalizeBankingHistory, UUID_PATTERN, CURRENCY_CODE_PATTERN, safeFinite, safeText } from "./BankingReadModel.js";
export { normalizeBankingReadModel, normalizeBankingHistory } from "./BankingReadModel.js";

function safeError(error) {
  return isAdminErrorEnvelope(error) ? error : normalizeAdminError(error);
}

const UNCONFIRMED_ERRORS = new Set([
  "INVALID_RESPONSE", "NETWORK_ERROR", "REQUEST_ABORTED", "REQUEST_FAILED", "REQUEST_TIMEOUT", "SERVICE_UNAVAILABLE",
]);

/** Owns the Banking route data lifecycle, history reads, and authoritative ledger adjustments. */
export function createBankingController({
  api,
  selectedGameId,
  hasPermission = () => false,
  onChange = () => {},
  notify = () => {},
  cryptoObject = globalThis.crypto,
  correctionJournal = null,
} = {}) {
  for (const method of ["readBanking", "readBankingHistory", "adjustBankingBalance"]) {
    if (typeof api?.[method] !== "function") throw new TypeError(`Banking API ${method} is unavailable.`);
  }

  let state = createAdminDataState();
  let historyState = createAdminDataState();
  let filters = Object.freeze({ query: "", currency: "all" });
  let selection = null;
  let requestVersion = 0;
  let historyRequestVersion = 0;
  let mutationSequence = 0;
  let currentView = null;
  let destroyed = false;
  let correctionFocus = null;
  const corrections = new Map();
  const refreshTimers = new Set();
  const restored = createBankingRestoredCorrections({
    journal: correctionJournal, api, gameId: selectedGameId,
    canRead: () => !destroyed && Boolean(currentView) && hasPermission("economy.adjust"),
    resolveTarget: readSelectedAccount,
    onChange(marker, opener) {
      if (marker) correctionFocus = marker;
      publish();
      if (opener) focusCatalog(currentView, readSelectedAccount(opener));
    },
    onConfirmed: refreshAfterCorrection,
    scheduleChange,
  });

  function publish() {
    if (!destroyed) onChange(state);
  }

  async function load() {
    if (destroyed || !hasPermission("economy.adjust")) return state;
    api.cancelBankingRequest?.();
    requestVersion += 1;
    const version = requestVersion;
    state = beginAdminDataLoad(state, { requestVersion: version });
    publish();
    try {
      const result = await api.readBanking({ gameId: selectedGameId });
      if (destroyed || version !== requestVersion) return state;
      const model = normalizeBankingReadModel(result);
      if (correctionJournal) {
        await restored.restore(model.players, () => !destroyed && version === requestVersion);
        if (destroyed || version !== requestVersion) return state;
      }
      state = resolveAdminDataLoad(state, model, { empty: model.isEmpty, requestVersion: version });
      if (selection && !readSelectedAccount()) retireSelection();
    } catch (error) {
      if (destroyed || version !== requestVersion) return state;
      state = rejectAdminDataLoad(state, safeError(error), { requestVersion: version });
    }
    publish();
    restored.checkNew();
    return state;
  }

  function readSelectedAccount(selected = selection) {
    if (!selected) return null;
    const players = state.data?.players.filter((player) => player.resourceId === selected.playerId) || [];
    if (players.length !== 1) return null;
    const [player] = players;
    const account = player.accounts.find((item) => item.key === selected.accountKey) || null;
    return selected.accountKey && !account ? null : { player, account };
  }

  function retireSelection() {
    selection = null;
    historyRequestVersion += 1;
    api.cancelBankingHistoryRequest?.();
    historyState = createAdminDataState();
  }

  async function loadHistory() {
    if (destroyed || !hasPermission("economy.adjust") || !readSelectedAccount()) return historyState;
    const requested = selection;
    api.cancelBankingHistoryRequest?.();
    historyRequestVersion += 1;
    const version = historyRequestVersion;
    const isCurrent = () => !destroyed && hasPermission("economy.adjust") &&
      version === historyRequestVersion && selection === requested && Boolean(readSelectedAccount());
    historyState = beginAdminDataLoad(historyState, { requestVersion: version });
    publish();
    try {
      const result = await api.readBankingHistory({ gameId: selectedGameId, playerId: requested.playerId });
      if (!isCurrent()) return historyState;
      const history = normalizeBankingHistory(result, readSelectedAccount().account);
      historyState = resolveAdminDataLoad(historyState, history, {
        empty: history.isEmpty,
        requestVersion: version,
      });
    } catch (error) {
      if (!isCurrent()) return historyState;
      historyState = rejectAdminDataLoad(historyState, safeError(error), { requestVersion: version });
    }
    publish();
    return historyState;
  }

  function selectPlayer(player, account = null) {
    if (destroyed || !hasPermission("economy.adjust") || !player?.resourceId || (account && (!account.key || !account.currencyCode))) {
      return Promise.resolve(historyState);
    }
    const next = { playerId: player.resourceId, accountKey: account?.key || null };
    if (!readSelectedAccount(next)) return Promise.resolve(historyState);
    if (selection?.playerId !== next.playerId || selection.accountKey !== next.accountKey) {
      retireSelection();
      selection = next;
    }
    return loadHistory();
  }

  function clearPlayer() {
    retireSelection();
    publish();
  }

  function updateFilters(nextFilters = {}) {
    const currency = String(nextFilters.currency ?? filters.currency).trim().toUpperCase();
    filters = Object.freeze({
      query: String(nextFilters.query ?? filters.query).trimStart().slice(0, 160),
      currency: currency === "ALL" || CURRENCY_CODE_PATTERN.test(currency) ? currency.toLowerCase() : "all",
    });
  }

  function nextIdempotencyKey() {
    mutationSequence += 1;
    const uuid = String(cryptoObject?.randomUUID?.() || "").trim().toLowerCase();
    if (!UUID_PATTERN.test(uuid)) {
      throw createAdminErrorEnvelope({ code: "INVALID_REQUEST", retryable: false });
    }
    return `admin.banking.adjust.${uuid}.${mutationSequence}`.slice(0, 159);
  }

  function scheduleChange(action) {
    const timer = globalThis.setTimeout(() => {
      refreshTimers.delete(timer);
      if (!destroyed) action();
    }, 0);
    refreshTimers.add(timer);
  }

  function refreshAfterCorrection(target) {
    scheduleChange(() => {
      void load();
      if (selection?.playerId === target.playerId) void loadHistory();
    });
  }

  function correctionKey(target) {
    return JSON.stringify([selectedGameId, target.playerId, target.accountKey]);
  }

  function correctionTarget(player, account) {
    return { playerId: player?.resourceId, accountKey: account?.key };
  }

  function isCorrectionBlocked(player, account) {
    const target = correctionTarget(player, account);
    const correction = corrections.get(correctionKey(target));
    return Boolean(correction && correction.status !== "confirmed") || restored.blocked(target);
  }

  function revealCorrection(target) {
    if (currentView) correctionFocus = correctionKey(target);
  }

  function actionableCorrectionTarget(target) {
    if (destroyed || !hasPermission("economy.adjust")) return null;
    const resolved = readSelectedAccount(target);
    if (!resolved?.account?.currencyCode || resolved.player.status !== "active") return null;
    return resolved;
  }

  async function adjustBalance(player, account, input = {}) {
    if (destroyed || !hasPermission("economy.adjust")) {
      return { ok: false, error: createAdminErrorEnvelope({ code: "PERMISSION_DENIED", retryable: false }) };
    }
    const target = correctionTarget(player, account);
    const resolved = actionableCorrectionTarget(target);
    if (!resolved || !player?.accounts.includes(account)) {
      return { ok: false, error: createAdminErrorEnvelope({ code: "INVALID_REQUEST", retryable: false }) };
    }
    const amount = Math.round(safeFinite(input.amount) * 100) / 100;
    const reason = safeText(input.reason, 301);
    if (!Number.isFinite(amount) || amount === 0 || !reason || reason.length > 300) {
      return { ok: false, error: createAdminErrorEnvelope({ code: "VALIDATION_FAILED", retryable: false }) };
    }

    const key = correctionKey(target);
    const existing = corrections.get(key);
    if (existing && existing.status !== "confirmed") {
      return {
        ok: false, busy: existing.status === "submitting", unconfirmed: existing.status === "unconfirmed",
        error: createAdminErrorEnvelope({ code: "CONFLICT", retryable: false }),
      };
    }

    if (restored.blocked(target)) return { ok: false, error: createAdminErrorEnvelope({ code: "CONFLICT" }) };
    const terms = { target, playerName: resolved.player.displayName, command: {
      gameId: selectedGameId, playerId: target.playerId, accountType: resolved.account.accountType,
      currencyCode: resolved.account.currencyCode, amount, reason,
    } };
    let idempotencyKey;
    try {
      if (correctionJournal) {
        corrections.set(key, { ...terms, status: "submitting" });
        idempotencyKey = await restored.reserve(target);
      } else {
        idempotencyKey = nextIdempotencyKey();
      }
    } catch (error) {
      corrections.delete(key);
      return { ok: false, error: correctionJournal ? {
        userMessage: "This browser could not save the correction reference. Allow tab storage and reload Banking before trying again.",
      } : safeError(error) };
    }
    if (!actionableCorrectionTarget(target)) {
      restored.retire(idempotencyKey);
      corrections.delete(key);
      return { ok: false, error: createAdminErrorEnvelope({ code: "INVALID_REQUEST" }) };
    }
    return submitCorrection({
      ...terms, command: Object.freeze({ ...terms.command, idempotencyKey }),
    });
  }

  async function submitCorrection(correction, recovering = false) {
    const { target, command } = correction;
    const key = correctionKey(target);
    const submittingView = currentView;
    corrections.set(key, { ...correction, status: "submitting" });
    if (recovering) publish();
    try {
      const result = await api.adjustBankingBalance(command);
      if (!destroyed) {
        restored.retire(command.idempotencyKey);
        if (recovering) {
          corrections.set(key, { ...correction, status: "confirmed", postedAt: ledgerPostedAt(result.data.ledger.createdAt) });
          revealCorrection(target);
        } else {
          corrections.delete(key);
        }
        if (currentView) notify({
          tone: "success", title: recovering ? "Correction confirmed" : "Balance adjusted",
          message: `${correction.playerName}'s ${command.currencyCode} ${command.accountType === "savings" ? "Savings" : "Checking"} correction is recorded.`,
        });
        refreshAfterCorrection(target);
      }
      return { ok: true, result };
    } catch (error) {
      const envelope = safeError(error);
      const unconfirmed = recovering || envelope.unconfirmed === true || UNCONFIRMED_ERRORS.has(envelope.code);
      if (!destroyed) {
        if (unconfirmed) {
          corrections.set(key, { ...correction, status: "unconfirmed", error: recovering ? envelope : null });
          if (recovering) revealCorrection(target);
        } else {
          corrections.delete(key);
          restored.retire(command.idempotencyKey);
        }
        if (currentView && !unconfirmed) notify({
          tone: "error", title: "Correction rejected", message: envelope.userMessage,
        });
        if (unconfirmed || currentView !== submittingView) scheduleChange(publish);
      }
      return { ok: false, error: envelope, unconfirmed };
    }
  }

  function retryCorrection(target) {
    const correction = corrections.get(correctionKey(target));
    if (correction?.status !== "unconfirmed" || !actionableCorrectionTarget(target)) return;
    revealCorrection(target);
    return submitCorrection(correction, true);
  }

  function cancelMountedCorrection(target) {
    scheduleChange(() => {
      const key = correctionKey(target);
      const correction = corrections.get(key);
      if (correction?.status !== "unconfirmed" || !actionableCorrectionTarget(target)) return;
      corrections.delete(key);
      if (!restored.cancelMounted(correction.command.idempotencyKey, target)) corrections.set(key, correction);
    });
  }

  function focusActivity(view, action) {
    const panel = view?.element?.querySelector(".admin-banking-route__activity-panel");
    const control = action && panel?.querySelector(`[data-banking-action="${CSS.escape(action)}"]:not(:disabled)`);
    const target = control || panel?.querySelector(".admin-banking-route__activity-heading");
    if (!target) return;
    target.focus();
    const { top, bottom } = target.getBoundingClientRect();
    if (top < 0 || bottom > globalThis.innerHeight) {
      target.scrollIntoView({ block: control ? "nearest" : "center", inline: "nearest" });
    }
  }

  function focusCatalog(view, opener) {
    const row = opener && view?.element.querySelector(`[data-row-key="${CSS.escape(opener.player.rowKey)}"]`);
    const control = opener?.account
      ? `[data-banking-account-key="${CSS.escape(opener.account.key)}"]`
      : '[data-banking-action="activity"]';
    const target = row?.querySelector(control)
      || view?.element.querySelector('[name="banking-search"]')
      || view?.element.querySelector('[data-banking-action="refresh"]');
    target?.focus();
    if (opener) target?.scrollIntoView({ block: "center", inline: "nearest" });
  }

  function render() {
    if (destroyed) throw new Error("Banking controller has been destroyed.");
    const selected = readSelectedAccount();
    const focused = globalThis.document?.activeElement;
    const activityFocused = focused?.closest(".admin-banking-route__activity-panel") && currentView?.element?.contains(focused);
    const focusAction = activityFocused ? focused.dataset.bankingAction : null;
    const correctionEntries = [...corrections.entries(), ...restored.entries()];
    const activeCorrectionRow = focused?.closest?.("[data-banking-correction-slot]");
    if (!correctionFocus && activeCorrectionRow && currentView?.element.contains(activeCorrectionRow)) {
      correctionFocus = correctionEntries[Number(activeCorrectionRow.dataset.bankingCorrectionSlot) - 1]?.[0] || null;
    }
    const focusSlot = correctionEntries.findIndex(([key]) => key === correctionFocus) + 1;
    currentView?.destroy?.();
    const view = BankingRoute({
      state,
      filters,
      selectedPlayer: selected?.player,
      selectedAccount: selected?.account,
      historyState,
      onFiltersChange: updateFilters,
      onRefresh: load,
      onSelectPlayer: (player, account) => {
        const pending = selectPlayer(player, account);
        if (selection?.playerId === player.resourceId && selection.accountKey === (account?.key || null)) {
          focusActivity(currentView);
        }
        return pending;
      },
      onClosePlayer: () => {
        const opener = readSelectedAccount();
        clearPlayer();
        focusCatalog(currentView, opener);
      },
      onRefreshHistory: loadHistory,
      onAdjust: adjustBalance,
      isCorrectionBlocked,
      correctionStorageUnavailable: restored.unavailable(),
      onRevealCorrection: (player, account) => revealCorrection(correctionTarget(player, account)),
      correctionRecords: correctionEntries.map(([key, correction], index) => {
        if (correction.restored) return { ...correction, slot: index + 1 };
        const { target, command, status, postedAt, playerName, error } = correction;
        const current = actionableCorrectionTarget(target);
        return {
          slot: index + 1, playerName: current?.player.displayName || playerName,
          accountType: command.accountType, currencyCode: command.currencyCode,
          amount: command.amount, reason: command.reason, status, postedAt,
          message: error?.userMessage,
          onRetry: current && status === "unconfirmed" ? () => retryCorrection(target) : null,
          onCancel: current && status === "unconfirmed" && CANCELLABLE_BANKING_CORRECTION_MARKER.test(command.idempotencyKey)
            ? () => cancelMountedCorrection(target) : null,
          onDismiss: status === "confirmed" ? () => {
            corrections.delete(key);
            publish();
            focusCatalog(currentView, current);
          } : null,
        };
      }),
    });
    currentView = view;
    if (focusSlot || activityFocused) {
      queueMicrotask(() => {
        if (view !== currentView || !view.element.isConnected) return;
        if (focusSlot) correctionFocus = null;
        if (document.activeElement !== document.body) return;
        if (focusSlot) {
          const heading = view.element.querySelector(`[data-banking-correction-slot="${focusSlot}"] h3`);
          heading?.focus();
          heading?.scrollIntoView({ block: "center", inline: "nearest" });
        } else if (selected) focusActivity(view, focusAction);
        else focusCatalog(view);
      });
    }
    return view;
  }

  function cancelReadForDeactivation() {
    const cancelled = api.cancelBankingRequest?.() === true;
    if (historyState.status === ADMIN_DATA_STATES.INITIAL_LOADING) {
      retireSelection();
    } else {
      api.cancelBankingHistoryRequest?.();
      historyRequestVersion += 1;
      if (historyState.status === ADMIN_DATA_STATES.REFRESHING) {
        historyState = resolveAdminDataLoad(historyState, historyState.data, {
          empty: historyState.data?.isEmpty === true,
          requestVersion: historyRequestVersion,
          updatedAt: historyState.updatedAt,
        });
      }
    }
    if (!cancelled) return;
    requestVersion += 1;
    if (!state.hasResolved) {
      state = createAdminDataState();
      return;
    }
    if (state.status === ADMIN_DATA_STATES.REFRESHING) {
      state = createAdminDataState({
        status: state.data?.isEmpty ? ADMIN_DATA_STATES.EMPTY : ADMIN_DATA_STATES.READY,
        data: state.data,
        hasResolved: true,
        requestVersion,
        updatedAt: state.updatedAt,
      });
    }
  }

  return Object.freeze({
    getState: () => state,
    getHistoryState: () => historyState,
    getFilters: () => filters,
    getSelectedPlayer: () => readSelectedAccount()?.player || null,
    load,
    loadHistory,
    selectPlayer,
    clearPlayer,
    adjustBalance,
    retryCorrection,
    render,
    deactivate() {
      restored.deactivate();
      cancelReadForDeactivation();
      currentView?.destroy?.();
      currentView = null;
      correctionFocus = null;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      restored.deactivate();
      requestVersion += 1;
      historyRequestVersion += 1;
      api.cancelBankingRequest?.();
      api.cancelBankingHistoryRequest?.();
      refreshTimers.forEach((timer) => globalThis.clearTimeout(timer));
      refreshTimers.clear();
      currentView?.destroy?.();
      currentView = null;
      corrections.clear();
    },
  });
}
