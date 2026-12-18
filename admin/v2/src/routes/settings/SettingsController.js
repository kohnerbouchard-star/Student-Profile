import {
  ADMIN_DATA_STATES,
  beginAdminDataLoad,
  createAdminDataState,
  markAdminDataStale,
  rejectAdminDataLoad,
  resolveAdminDataLoad,
} from "../../core/data-state.js";
import {
  createAdminErrorEnvelope,
  isAdminErrorEnvelope,
  normalizeAdminError,
} from "../../core/error-envelope.js";
import { SettingsRoute } from "./SettingsRoute.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID_IN_TEXT_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const CURRENCY_PATTERN = /^[A-Z]{3,8}$/;
const DIFFICULTY_PRESETS = new Set(["easy", "moderate", "hard", "custom"]);
const MODIFIER_FIELDS = Object.freeze([
  "priceMultiplier",
  "incomeMultiplier",
  "shockFrequency",
  "shockSeverity",
  "recoverySupport",
  "tradeMultiplier",
]);
const POLICY_RECEIPT_FIELDS = {
  priceMultiplier: "price_modifier",
  incomeMultiplier: "income_modifier",
  shockFrequency: "event_volatility_modifier",
  shockSeverity: "scarcity_modifier",
  recoverySupport: "credit_modifier",
  tradeMultiplier: "trade_modifier",
};

function isRecord(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function safeText(value, fallback = "", maximum = 120) {
  if (typeof value !== "string" && typeof value !== "number") return fallback;
  const normalized = String(value ?? "").trim();
  if (!normalized || UUID_IN_TEXT_PATTERN.test(normalized)) return fallback;
  return normalized.slice(0, maximum);
}

function finite(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value, fallback = false) {
  return typeof value === "boolean" ? value : fallback;
}

function safeConfigValue(value, depth = 0) {
  if (depth > 3 || value === undefined || typeof value === "function") return undefined;
  if (typeof value === "string") {
    const normalized = value.trim();
    if (UUID_IN_TEXT_PATTERN.test(normalized) || normalized.length > 512) return undefined;
    return normalized;
  }
  if (["number", "boolean"].includes(typeof value) || value === null) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((entry) => safeConfigValue(entry, depth + 1)).filter((entry) => entry !== undefined);
  }
  if (!isRecord(value)) return undefined;
  const result = {};
  Object.entries(value).slice(0, 80).forEach(([key, entry]) => {
    if (/(?:owner|player|staff|user|session).*id|uuid|token|secret|password|environment|service[_-]?role|api[_-]?key|credential|authorization/i.test(key)) return;
    const sanitized = safeConfigValue(entry, depth + 1);
    if (sanitized !== undefined) result[key] = sanitized;
  });
  return result;
}

function safeAttendanceWindow(value) {
  const source = safeConfigValue(isRecord(value) ? value : {}) || {};
  return Object.freeze({
    ...source,
    timezone: safeText(source.timezone, "Asia/Seoul", 64),
    presentRewardAmount: Math.max(0, finite(source.presentRewardAmount, 1)),
    lateRewardAmount: Math.max(0, finite(source.lateRewardAmount, 0)),
    currencyMode: source.currencyMode === "fixed" ? "fixed" : "player_country",
    applyDifficultyIncomeModifier: bool(source.applyDifficultyIncomeModifier, true),
    currencyCode: CURRENCY_PATTERN.test(safeText(source.currencyCode, "ECO", 8).toUpperCase())
      ? safeText(source.currencyCode, "ECO", 8).toUpperCase()
      : "ECO",
  });
}

function readSettingsRecord(result) {
  const root = isRecord(result?.data) ? result.data : isRecord(result) ? result : null;
  return isRecord(root?.settings) ? root.settings : root;
}

export function normalizeSettingsReadModel(result) {
  const settings = readSettingsRecord(result);
  if (!settings) throw createAdminErrorEnvelope({ code: "INVALID_RESPONSE", retryable: true });
  const attendanceWindow = safeAttendanceWindow(settings.attendanceWindow ?? settings.attendance_window);
  const difficultyPreset = safeText(
    settings.difficultyBasePreset ?? settings.difficultyPreset ?? settings.difficulty,
    "moderate",
    80,
  );
  return Object.freeze({
    difficultyPreset,
    priceMultiplier: finite(settings.priceMultiplier, 1),
    incomeMultiplier: finite(settings.incomeMultiplier, 1),
    shockFrequency: finite(settings.shockFrequency, 1),
    shockSeverity: finite(settings.shockSeverity, 1),
    recoverySupport: finite(settings.recoverySupport ?? settings.bankruptcyProtection, 1),
    tradeMultiplier: finite(settings.tradeMultiplier, 1),
    attendanceWindow,
    configLastSaved: safeText(settings.configLastSaved, "", 80),
  });
}

function receiptNumber(value) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^-?\d+(?:\.\d+)?$/.test(value))) return null;
  return finite(value, null);
}

function receiptText(value, maximum) {
  return typeof value === "string" ? safeText(value, "", maximum) : "";
}

function confirmedSettingsRead(result) {
  const settings = readSettingsRecord(result);
  return Boolean(receiptText(settings?.difficultyBasePreset ?? settings?.difficultyPreset ?? settings?.difficulty, 80)) &&
    isRecord(settings?.attendanceWindow ?? settings?.attendance_window) &&
    MODIFIER_FIELDS.every((field) => receiptNumber(settings[field] ?? (field === "recoverySupport" ? settings.bankruptcyProtection : undefined)) !== null);
}

function newestSettingsTime(values) {
  let latest = null;
  for (const value of values) {
    const time = typeof value === "string" && value.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(\d{1,6}))?(?:Z|[+-]\d{2}:\d{2})$/u);
    const millis = time ? Date.parse(value) : NaN;
    if (!Number.isFinite(millis)) continue;
    const remainder = Number((time[1] || "").padEnd(6, "0").slice(3));
    if (!latest || millis > latest.millis || (millis === latest.millis && remainder > latest.remainder)) {
      latest = { value, millis, remainder };
    }
  }
  return latest?.value;
}

function projectSettingsReceipt(current, receipt) {
  if (!current || receipt?.replayed !== false || !isRecord(receipt.settings)) return null;
  const settings = receipt.settings;
  const policy = receipt.difficultyPolicy;
  const overlay = {};
  const preset = receiptText(policy?.difficulty_preset ?? (policy === null ? settings.difficultyPreset : ""), 80);
  if (preset) overlay.difficultyPreset = preset;
  for (const [field, key] of Object.entries(POLICY_RECEIPT_FIELDS)) {
    const value = receiptNumber(policy?.[key]);
    if (value !== null) overlay[field] = value;
  }
  const attendance = settings.attendanceWindow;
  if (isRecord(attendance)) {
    const values = {};
    for (const field of ["presentRewardAmount", "lateRewardAmount"]) {
      const value = receiptNumber(attendance[field]);
      if (value !== null && value >= 0) values[field] = value;
    }
    const timezone = receiptText(attendance.timezone, 64);
    if (timezone) values.timezone = timezone;
    if (attendance.lateCutoff === "" || attendance.lateCutoff === null ||
      (typeof attendance.lateCutoff === "string" && /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(attendance.lateCutoff))) values.lateCutoff = attendance.lateCutoff;
    if (attendance.currencyMode === "fixed" || attendance.currencyMode === "player_country") values.currencyMode = attendance.currencyMode;
    if (typeof attendance.applyDifficultyIncomeModifier === "boolean") values.applyDifficultyIncomeModifier = attendance.applyDifficultyIncomeModifier;
    if (typeof attendance.currencyCode === "string" && CURRENCY_PATTERN.test(attendance.currencyCode)) values.currencyCode = attendance.currencyCode;
    if (Object.keys(values).length) overlay.attendanceWindow = Object.freeze({ ...current.attendanceWindow, ...values });
  }
  if (!Object.keys(overlay).length) return null;
  const configLastSaved = newestSettingsTime([settings.updatedAt, policy?.updated_at, current.configLastSaved]) || current.configLastSaved;
  return Object.freeze({ ...current, ...overlay, configLastSaved });
}

function validationError(field, message) {
  return Object.freeze({ field, message });
}

export function validateSettingsDraft(draft) {
  const input = isRecord(draft) ? draft : {};
  const errors = [];
  const difficultyBase = isRecord(input.difficultyBase) ? input.difficultyBase : {};
  const basePreset = safeText(difficultyBase.difficultyPreset, "", 80).toLowerCase();
  const difficultyPreset = safeText(input.difficultyPreset, "", 80).toLowerCase();
  if (!difficultyPreset) {
    errors.push(validationError("difficultyPreset", "Select the current difficulty preset."));
  } else if (!DIFFICULTY_PRESETS.has(difficultyPreset) && difficultyPreset !== basePreset) {
    errors.push(validationError("difficultyPreset", "Select an existing authoritative difficulty preset."));
  }

  MODIFIER_FIELDS.forEach((field) => {
    const value = Number(input[field]);
    if (!Number.isFinite(value) || value < 0.5 || value > 2) {
      errors.push(validationError(field, "Use a value from 0.5 through 2.0."));
    }
  });

  const attendance = isRecord(input.attendanceWindow) ? input.attendanceWindow : {};
  const presentRewardAmount = Number(attendance.presentRewardAmount);
  const lateRewardAmount = Number(attendance.lateRewardAmount);
  if (!Number.isFinite(presentRewardAmount) || presentRewardAmount < 0 || presentRewardAmount > 1000) {
    errors.push(validationError("presentRewardAmount", "Use an amount from 0 through 1000."));
  }
  if (!Number.isFinite(lateRewardAmount) || lateRewardAmount < 0 || lateRewardAmount > 1000) {
    errors.push(validationError("lateRewardAmount", "Use an amount from 0 through 1000."));
  }
  const attendanceBase = isRecord(input.attendanceWindowBase) ? input.attendanceWindowBase : {};
  const timezone = Object.hasOwn(attendance, "timezone")
    ? String(attendance.timezone ?? "").trim()
    : safeText(attendanceBase.timezone, "Asia/Seoul", 64);
  try {
    if (!timezone || timezone.length > 64) throw new Error("Invalid timezone");
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(0);
  } catch {
    errors.push(validationError("timezone", "Enter a valid timezone, such as Asia/Seoul or America/New_York."));
  }
  const lateCutoff = Object.hasOwn(attendance, "lateCutoff")
    ? String(attendance.lateCutoff ?? "").trim()
    : attendanceBase.lateCutoff;
  if (lateCutoff != null && lateCutoff !== "" && !/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(lateCutoff)) {
    errors.push(validationError("lateCutoff", "Use a 24-hour time such as 09:15, or leave blank for no late cutoff."));
  }
  const currencyCodeCandidate = safeText(attendanceBase.currencyCode, "ECO", 8).toUpperCase();
  const currencyCode = CURRENCY_PATTERN.test(currencyCodeCandidate) ? currencyCodeCandidate : "ECO";

  const settings = {
    attendanceWindow: Object.freeze({
      ...attendanceBase,
      timezone,
      ...(lateCutoff !== undefined ? { lateCutoff } : {}),
      presentRewardAmount,
      lateRewardAmount,
      currencyMode: "player_country",
      applyDifficultyIncomeModifier: true,
      currencyCode,
    }),
  };
  const modifierChanged = MODIFIER_FIELDS.some((field) => {
    const before = Number(difficultyBase[field]);
    const after = Number(input[field]);
    return !Number.isFinite(before) || before !== after;
  });
  if (modifierChanged) {
    MODIFIER_FIELDS.forEach((field) => { settings[field] = Number(input[field]); });
  } else if (difficultyPreset !== safeText(difficultyBase.difficultyPreset, "", 80).toLowerCase()) {
    settings.difficultyPreset = difficultyPreset;
  }

  return Object.freeze({
    ok: errors.length === 0,
    errors: Object.freeze(errors),
    settings: Object.freeze(settings),
  });
}

function safeError(error) {
  return isAdminErrorEnvelope(error)
    ? error
    : normalizeAdminError(error, { fieldErrors: error?.fieldErrors });
}

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
}

export function createSettingsController({
  api,
  selectedGameId,
  hasPermission = () => false,
  onChange = () => {},
  notify = () => {},
  cryptoObject = globalThis.crypto,
  confirmDiscard = (message) => globalThis.confirm?.(message) === true,
} = {}) {
  for (const method of ["readSettings", "updateSettings"]) {
    if (typeof api?.[method] !== "function") throw new TypeError(`Settings API ${method} is unavailable.`);
  }

  let state = createAdminDataState();
  let lastSettledState = state;
  let requestVersion = 0;
  let mutationSequence = 0;
  let destroyed = false;
  let currentView = null;
  let currentViewState = null;
  let saveReadback = null;
  const pendingIdempotency = new Map();
  const activeMutations = new Set();

  function publish() {
    if (!destroyed) onChange(state);
  }

  function hasUnsavedChanges() {
    return currentView?.isDirty?.() === true;
  }

  function canDiscardChanges(message = "Discard unsaved Settings changes and switch games?") {
    if (activeMutations.size > 0) {
      notify({ tone: "error", title: "Settings are still saving", message: "Wait for the save to finish before refreshing or switching games." });
      return false;
    }
    return !hasUnsavedChanges() || confirmDiscard(message);
  }

  function destroyView() {
    currentView?.destroy?.();
    currentView = null;
    currentViewState = null;
  }

  async function load({ restoreFocus = false } = {}) {
    if (destroyed || !hasPermission("settings.manage")) return state;
    if (!canDiscardChanges("Discard unsaved Settings changes and refresh?")) return state;
    return refresh(restoreFocus ? "refresh" : null);
  }

  async function refresh(focusTarget = null) {
    destroyView();
    api.cancelSettingsRequest?.();
    requestVersion += 1;
    const version = requestVersion;
    state = beginAdminDataLoad(state, { requestVersion: version });
    publish();
    try {
      const result = await api.readSettings({ gameId: selectedGameId });
      if (destroyed || version !== requestVersion) return state;
      if (saveReadback && !confirmedSettingsRead(result)) {
        throw createAdminErrorEnvelope({ code: "INVALID_RESPONSE", retryable: true });
      }
      const loaded = normalizeSettingsReadModel(result);
      // The GET can return the policy timestamp even after a newer Attendance save.
      const configLastSaved = newestSettingsTime([loaded.configLastSaved, state.data?.configLastSaved]) || loaded.configLastSaved;
      const model = configLastSaved === loaded.configLastSaved ? loaded : Object.freeze({ ...loaded, configLastSaved });
      state = resolveAdminDataLoad(state, model, { requestVersion: version });
      saveReadback = null;
    } catch (error) {
      if (destroyed || version !== requestVersion) return state;
      state = rejectAdminDataLoad(state, safeError(error), { requestVersion: version });
    }
    lastSettledState = state;
    publish();
    if (focusTarget && currentView?.element?.isConnected) {
      const document = currentView.element.ownerDocument;
      if (document.activeElement === document.body) currentView.restoreFocus?.(focusTarget);
    }
    return state;
  }

  function nextIdempotencyKey() {
    mutationSequence += 1;
    const uuid = String(cryptoObject?.randomUUID?.() || "").trim().toLowerCase();
    if (!UUID_PATTERN.test(uuid)) throw createAdminErrorEnvelope({ code: "INVALID_REQUEST", retryable: false });
    return `admin.settings.save.${uuid}.${mutationSequence}`.slice(0, 159);
  }

  async function save(draft) {
    if (destroyed || !hasPermission("settings.manage")) {
      return { ok: false, error: createAdminErrorEnvelope({ code: "PERMISSION_DENIED", retryable: false }) };
    }
    if ([ADMIN_DATA_STATES.STALE, ADMIN_DATA_STATES.REFRESHING].includes(state.status)) {
      return { ok: false, error: createAdminErrorEnvelope({ code: "CONFLICT", retryable: false }) };
    }
    const validation = validateSettingsDraft(draft);
    if (!validation.ok) return { ok: false, validation };

    const fingerprint = stableStringify(validation.settings);
    if (activeMutations.size > 0) {
      return { ok: false, busy: true, error: createAdminErrorEnvelope({ code: "CONFLICT", retryable: false }) };
    }
    let idempotencyKey = pendingIdempotency.get(fingerprint);
    if (!idempotencyKey) {
      try {
        idempotencyKey = nextIdempotencyKey();
        pendingIdempotency.set(fingerprint, idempotencyKey);
      } catch (error) {
        return { ok: false, error: safeError(error) };
      }
    }

    activeMutations.add(fingerprint);
    try {
      const result = await api.updateSettings({
        gameId: selectedGameId,
        settings: validation.settings,
        idempotencyKey,
      });
      pendingIdempotency.delete(fingerprint);
      if (destroyed || !hasPermission("settings.manage")) return { ok: true, result };
      const restoreFocus = currentView?.element?.isConnected;
      destroyView();
      const confirmed = projectSettingsReceipt(state.data, result);
      saveReadback = confirmed ? "projected" : result?.replayed === true ? "replayed" : "acknowledged";
      if (confirmed) state = resolveAdminDataLoad(state, confirmed);
      state = markAdminDataStale(state);
      lastSettledState = state;
      notify({
        tone: "success",
        title: result?.replayed === true ? "Earlier settings save confirmed" : "Settings saved",
        message: "Checking the latest class settings.",
      });
      if (!destroyed) void refresh(restoreFocus ? "save" : null);
      return { ok: true, result };
    } catch (error) {
      const envelope = safeError(error);
      if (!envelope.retryable) pendingIdempotency.delete(fingerprint);
      if (!destroyed) notify({
        tone: "error",
        title: envelope.retryable ? "Save not confirmed" : "Settings were not saved",
        message: envelope.userMessage,
      });
      return { ok: false, error: envelope };
    } finally {
      activeMutations.delete(fingerprint);
    }
  }

  function render({ className } = {}) {
    if (currentView && currentViewState === state) return currentView;
    destroyView();
    currentView = SettingsRoute({
      className,
      state,
      saveReadback,
      onRetry: () => load({ restoreFocus: true }),
      onValidate: validateSettingsDraft,
      onSave: save,
    });
    currentViewState = state;
    return currentView;
  }

  return Object.freeze({
    load,
    save,
    render,
    getState: () => state,
    hasUnsavedChanges,
    isSaving: () => activeMutations.size > 0,
    canDiscardChanges,
    discardChanges: destroyView,
    deactivate() {
      currentView?.deactivate?.();
      if (api.cancelSettingsRequest?.() === true) {
        requestVersion += 1;
        state = lastSettledState.hasResolved ? lastSettledState : createAdminDataState();
      }
    },
    destroy() {
      destroyed = true;
      requestVersion += 1;
      destroyView();
      api.cancelSettingsRequest?.();
      activeMutations.clear();
      pendingIdempotency.clear();
    },
  });
}
