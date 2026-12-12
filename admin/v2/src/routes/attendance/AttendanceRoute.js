import { scannerPanel } from "./AttendanceScannerPanel.js";
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminIcon,
  AdminPageFrame,
  AdminStaleState,
} from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { ADMIN_DATA_STATES } from "../../core/data-state.js";
import { AttendanceSkeleton } from "./AttendanceSkeleton.js";
import { selectedPlayerCard, summary, titleCase } from "./AttendanceReadPanels.js";

import { attendanceRoster } from "./AttendanceRoster.js";

const CORRECTION_OPTIONS = ["present", "late", "absent", "excused"];

function button({ label, icon = null, quiet = false, disabled = false, disabledReason = "", tone = null, onClick, action }) {
  const element = createElement("button", {
    className: `admin-button${quiet ? " admin-button--quiet" : ""}`,
    attrs: {
      type: "button",
      disabled,
      title: disabled && disabledReason ? disabledReason : null,
      "aria-describedby": disabled && disabledReason ? `${action}-disabled-reason` : null,
    },
    dataset: { attendanceAction: action, tone },
    children: [icon ? AdminIcon({ name: icon, size: 17 }) : null, label],
  });
  if (typeof onClick === "function") element.addEventListener("click", onClick);
  if (!disabledReason) return element;
  return createElement("span", {
    className: "admin-action-with-reason",
    children: [
      element,
      createElement("small", {
        className: "admin-action-with-reason__message",
        attrs: { id: `${action}-disabled-reason` },
        text: disabledReason,
      }),
    ],
  });
}


function playerActions({ model, blockedReason, onCorrect, onSaveNote, onAdjustReward }) {
  const playerOptions = () => [
    { value: "", label: "Select a player", disabled: true },
    ...model.rows.map((row) => ({
      value: row.rowKey,
      label: `${row.displayName}${row.rosterLabel ? ` · ${row.rosterLabel}` : ""}`,
    })),
  ];
  const player = AdminField({
    name: "attendance-player",
    label: "Player",
    type: "select",
    value: "",
    options: playerOptions(),
  });
  const correction = AdminField({
    name: "attendance-correction",
    label: "Correction",
    type: "select",
    value: "present",
    options: CORRECTION_OPTIONS.map((value) => ({ value, label: titleCase(value) })),
  });
  const correctionNote = AdminField({
    name: "attendance-correction-note",
    label: "Correction reason",
    type: "textarea",
    rows: 3,
    maxLength: 1000,
    placeholder: "Why is this attendance state being corrected?",
  });
  const adminNote = AdminField({
    name: "attendance-admin-note",
    label: "Administrative note",
    type: "textarea",
    rows: 3,
    maxLength: 1000,
    placeholder: "Note stored with this attendance record",
  });
  const amount = AdminField({
    name: "attendance-reward-amount",
    label: "Reward adjustment",
    type: "number",
    step: 0.01,
    placeholder: "e.g. 1 or -1",
    hint: "Positive adds; negative subtracts.",
  });
  const rewardNote = AdminField({
    name: "attendance-reward-note",
    label: "Reward reason",
    type: "textarea",
    rows: 3,
    maxLength: 1000,
    placeholder: "Why is this reward being adjusted?",
  });
  const selectedHost = createElement("div");
  const status = createElement("div", {
    className: "admin-attendance-route__action-status",
    attrs: { role: "status", "aria-live": "polite", tabindex: "-1" },
  });
  const controls = [player, correction, correctionNote, adminNote, amount, rewardNote];
  let busy = false;

  const actionButtons = [];
  function selectedRow() {
    return model.rows.find((row) => row.rowKey === player.getValue()) || null;
  }
  function refreshSelection() {
    selectedHost.replaceChildren(selectedPlayerCard(selectedRow()));
    updateButtons();
  }
  function updateButtons() {
    const reason = blockedReason || (model.lock.locked ? "Unlock the attendance day before making changes."
      : !selectedRow() ? "Select a player first." : "");
    actionButtons.forEach((entry) => {
      entry.element.disabled = busy || Boolean(reason);
      entry.element.title = reason;
    });
  }
  function setBusy(next) {
    busy = Boolean(next);
    controls.forEach((field) => field.setDisabled(busy));
    updateButtons();
  }
  async function run(action, successMessage, clearSavedFields) {
    if (busy || blockedReason || model.lock.locked || !selectedRow()) return;
    status.dataset.tone = "neutral";
    status.textContent = "Saving…";
    setBusy(true);
    try {
      const result = await action();
      const ok = result?.ok === true;
      if (ok) clearSavedFields();
      status.dataset.tone = ok ? "success" : "error";
      status.textContent = ok ? successMessage : result?.error?.userMessage || "The action could not be completed.";
    } finally {
      setBusy(false);
    }
  }

  function actionButton(label, action, handler, quiet = false) {
    const element = createElement("button", {
      className: `admin-button${quiet ? " admin-button--quiet" : ""}`,
      attrs: { type: "button", disabled: true },
      dataset: { attendanceAction: action },
      text: label,
    });
    element.addEventListener("click", handler);
    actionButtons.push({ element });
    return element;
  }

  const correctionButton = actionButton("Apply correction", "correct", () => run(
    () => onCorrect(player.getValue(), correction.getValue(), correctionNote.getValue()),
    "Attendance correction saved.",
    () => {
      correction.setValue("present");
      correctionNote.setValue("");
    },
  ));
  const noteButton = actionButton("Save note", "note", () => run(
    () => onSaveNote(player.getValue(), adminNote.getValue()),
    "Administrative note saved.",
    () => adminNote.setValue(""),
  ), true);
  const rewardButton = actionButton("Adjust reward", "reward", () => {
    const numericAmount = Number(amount.getValue());
    if (!Number.isFinite(numericAmount) || numericAmount === 0) {
      amount.setError("Enter a non-zero reward adjustment.");
      amount.focus();
      return;
    }
    amount.setError("");
    void run(
      () => onAdjustReward(player.getValue(), { amount: amount.getValue(), note: rewardNote.getValue() }),
      "Reward adjustment saved.",
      () => {
        amount.setValue("");
        rewardNote.setValue("");
      },
    );
  }, true);

  player.control.addEventListener("change", refreshSelection);
  refreshSelection();

  const element = createElement("section", {
    className: "admin-attendance-route__actions-panel",
    attrs: { "aria-label": "Attendance record actions" },
    children: [
      createElement("div", {
        className: "admin-attendance-route__section-heading",
        children: [createElement("div", { children: [
          createElement("h2", { text: "Record actions" }),
          createElement("p", { text: "Choose a player to correct attendance, save a note or adjust a reward." }),
        ] })],
      }),
      player.element,
      selectedHost,
      createElement("div", {
        className: "admin-attendance-route__action-workflows",
        children: [
          createElement("fieldset", { className: "admin-attendance-route__action-workflow", children: [
            createElement("legend", { text: "Correct attendance" }),
            correction.element,
            correctionNote.element,
            correctionButton,
          ] }),
          createElement("fieldset", { className: "admin-attendance-route__action-workflow", children: [
            createElement("legend", { text: "Record note" }),
            adminNote.element,
            noteButton,
          ] }),
          createElement("fieldset", { className: "admin-attendance-route__action-workflow", children: [
            createElement("legend", { text: "Adjust reward" }),
            amount.element,
            rewardNote.element,
            rewardButton,
          ] }),
        ],
      }),
      status,
    ],
  });
  return {
    element,
    getFocusedControl() {
      const active = document.activeElement;
      return active && element.contains(active) ? active : null;
    },
    getSelectedRowKey: player.getValue,
    hasDraft: () => correction.getValue() !== "present"
      || [correctionNote, adminNote, amount, rewardNote].some((field) => field.getValue() !== ""),
    getRefreshFocusTarget: () => player.control.disabled ? status : player.control,
    updateRoster(nextModel, nextBlockedReason, selectedRowKey) {
      if (model !== nextModel) {
        model = nextModel;
        player.control.replaceChildren(...playerOptions().map(({ value, label, disabled }) =>
          createElement("option", { text: label, attrs: { value, disabled } })));
        player.setValue(selectedRowKey);
      }
      blockedReason = nextBlockedReason;
      refreshSelection();
    },
  };
}

function lockPanel({ model, onSetLocked }) {
  const reason = AdminField({
    name: "attendance-lock-reason",
    label: model.lock.locked ? "Unlock note" : "Lock reason",
    type: "textarea",
    rows: 2,
    maxLength: 1000,
    placeholder: "Optional reason",
  });
  const status = createElement("div", {
    className: "admin-attendance-route__action-status",
    attrs: { role: "status", "aria-live": "polite" },
  });
  const confirm = AdminConfirmDialog({
    title: "Lock attendance day?",
    message: `Lock attendance for ${model.attendanceDate}?`,
    detail: "New scans and record mutations will be blocked until the day is unlocked.",
    confirmLabel: "Lock day",
    tone: "danger",
    async onConfirm() {
      const result = await onSetLocked(true, reason.getValue());
      if (result?.ok !== true) throw new Error("ATTENDANCE_LOCK_FAILED");
      return true;
    },
  });
  const toggle = createElement("button", {
    className: "admin-button",
    dataset: { tone: model.lock.locked ? "neutral" : "danger", attendanceAction: model.lock.locked ? "unlock-day" : "lock-day" },
    attrs: { type: "button" },
    children: [AdminIcon({ name: model.lock.locked ? "refresh" : "warning", size: 17 }), model.lock.locked ? "Unlock day" : "Lock day"],
  });
  toggle.addEventListener("click", async (event) => {
    status.textContent = "";
    if (!model.lock.locked) {
      confirm.setDetail([
        "New scans and record mutations will be blocked until the day is unlocked.",
        reason.getValue().trim() ? `Reason: ${reason.getValue().trim()}` : null,
      ].filter(Boolean).join(" "));
      const accepted = await confirm.open(event.currentTarget);
      if (!accepted) return;
      status.textContent = "Attendance day locked.";
      return;
    }
    toggle.disabled = true;
    status.textContent = "Unlocking…";
    try {
      const result = await onSetLocked(false, reason.getValue());
      status.textContent = result?.ok === true ? "Attendance day unlocked." : result?.error?.userMessage || "The day could not be unlocked.";
    } finally {
      if (toggle.isConnected) toggle.disabled = false;
    }
  });
  const root = createElement("section", {
    className: "admin-attendance-route__lock-panel",
    attrs: { "aria-label": "Attendance day lock" },
    children: [
      createElement("div", { children: [
        createElement("strong", { text: model.lock.locked ? "Day locked" : "Day open" }),
        createElement("p", { text: model.lock.reason || (model.lock.locked ? "Attendance changes are blocked until the day is unlocked." : "Attendance changes are currently available.") }),
      ] }),
      reason.element,
      toggle,
      status,
    ],
  });
  root._destroy = () => confirm.destroy();
  return root;
}

function resolvedContent({ model, scanner, onScan, onCheckScan, onReviewAbandon, recordActions, selectedRowKey,
  blockedReason, resetNotice, onCorrect, onSaveNote, onAdjustReward, onSetLocked }) {
  const lock = lockPanel({ model, onSetLocked });
  const scannerView = scannerPanel({ model, scanner, onScan, onCheckScan, onReviewAbandon });
  const root = createElement("div", {
    className: "admin-attendance-route__resolved",
    children: [scannerView.element, summary(model), lock],
  });
  if (model.isEmpty) {
    root.append(AdminEmptyState({
      title: "No attendance records or active roster",
      message: "Attendance will appear here when the current game has active players or records for the day.",
    }));
  } else {
    if (recordActions) recordActions.updateRoster(model, blockedReason, selectedRowKey);
    else recordActions = playerActions({ model, blockedReason, onCorrect, onSaveNote, onAdjustReward });
    root.append(
      attendanceRoster(model),
      recordActions.element,
    );
  }
  if (resetNotice) root.insertBefore(resetNotice, recordActions?.element || null);
  return { element: root, recordActions, setScanner: scannerView.setScanner, destroy() {
    scannerView.destroy();
    lock._destroy?.();
  } };
}

export function AttendanceRoute({
  state,
  scanner,
  recordActions,
  selectedRowKey = "",
  focusedControl,
  resetMessage = "",
  rosterDateKnown = true,
  onRefresh = async () => {},
  onScan = async () => ({ ok: false }),
  onCheckScan = async () => ({ ok: false }),
  onReviewAbandon = () => null,
  onCorrect = async () => ({ ok: false }),
  onSaveNote = async () => ({ ok: false }),
  onAdjustReward = async () => ({ ok: false }),
  onSetLocked = async () => ({ ok: false }),
} = {}) {
  let destroyed = false;
  let resolved = null;
  const refreshButton = createElement("button", {
    className: "admin-button admin-button--quiet",
    attrs: { type: "button", disabled: state.status === ADMIN_DATA_STATES.REFRESHING },
    children: [AdminIcon({ name: "refresh", size: 17 }), state.status === ADMIN_DATA_STATES.REFRESHING ? "Refreshing…" : "Refresh"],
  });
  refreshButton.addEventListener("click", onRefresh);
  const route = createElement("div", {
    className: "admin-attendance-route",
    dataset: { adminV2State: state.status },
    attrs: {
      "aria-busy": [ADMIN_DATA_STATES.INITIAL_LOADING, ADMIN_DATA_STATES.REFRESHING].includes(state.status),
    },
  });

  if (state.status === ADMIN_DATA_STATES.INITIAL_LOADING) {
    route.append(AttendanceSkeleton());
  } else if (state.status === ADMIN_DATA_STATES.FAILED) {
    route.append(AdminErrorState({
      title: "Attendance could not be loaded",
      message: state.error?.userMessage,
      requestId: state.error?.requestId,
      retryAfterSeconds: state.error?.retryAfterSeconds,
      retry: state.error?.retryable ? { label: "Retry Attendance", onClick: onRefresh } : null,
    }));
  } else if (state.data) {
    const blockedReason = {
      [ADMIN_DATA_STATES.REFRESHING]: "Wait for the attendance roster to finish refreshing.",
      [ADMIN_DATA_STATES.STALE]: "Refresh attendance before changing a player’s record.",
    }[state.status] || (rosterDateKnown ? "" : "The attendance date couldn’t be verified. Refresh attendance before changing a player’s record.");
    const notice = resetMessage || (!rosterDateKnown ? blockedReason : "");
    const resetNotice = notice ? createElement("p", {
      className: "admin-attendance-route__refresh-state",
      attrs: { role: "status", tabindex: "-1" },
      text: notice,
    }) : null;
    resolved = resolvedContent({ model: state.data, scanner, onScan, onCheckScan, onReviewAbandon, recordActions, selectedRowKey,
      blockedReason, resetNotice, onCorrect, onSaveNote, onAdjustReward, onSetLocked });
    if (focusedControl) {
      queueMicrotask(() => {
        if (destroyed) return;
        const target = recordActions && !focusedControl.disabled ? focusedControl
          : resetNotice || resolved.recordActions?.getRefreshFocusTarget();
        if (!target?.isConnected) return;
        target.focus({ preventScroll: true });
        const bounds = target.getBoundingClientRect();
        if (bounds.top < 0 || bounds.bottom > globalThis.innerHeight) target.scrollIntoView({ block: "center" });
      });
    }
    if (state.status === ADMIN_DATA_STATES.STALE) {
      route.append(AdminStaleState({
        message: "Showing the last loaded roster. Refresh before changing a player’s record.",
        retry: { label: "Retry", onClick: onRefresh },
        content: resolved.element,
      }));
    } else {
      if (state.status === ADMIN_DATA_STATES.REFRESHING) {
        route.append(createElement("div", {
          className: "admin-attendance-route__refresh-state",
          attrs: { role: "status" },
          children: [AdminIcon({ name: "refresh", size: 17 }), "Refreshing attendance data…"],
        }));
      }
      route.append(resolved.element);
    }
  }

  let recoveryView = null;
  function updateRecovery(next) {
    if (!recoveryView && next?.showWithoutRoster === true) {
      recoveryView = scannerPanel({ scanner: next, onScan, onCheckScan, onReviewAbandon });
      route.append(recoveryView.element);
    } else if (recoveryView) {
      recoveryView.element.hidden = next.showWithoutRoster !== true;
      recoveryView.setScanner(next);
    }
  }
  if (!state.data) updateRecovery(scanner);

  const pageFrame = AdminPageFrame({
    eyebrow: "Game administration",
    title: "Attendance",
    description: "Manage today’s attendance scans, corrections, notes, rewards, and day lock for the current game.",
    actions: [refreshButton],
    content: route,
  });
  pageFrame.element.addEventListener("admin-route-intent", (event) => {
    if (event.detail?.intent === "focus-scanner") {
      queueMicrotask(() => pageFrame.element.querySelector("#adminAttendanceScannerInput:not(:disabled)")?.focus({ preventScroll: false }));
    }
  });
  return {
    ...pageFrame,
    recordActions: resolved?.recordActions,
    setScanner(next) {
      if (destroyed) return;
      if (resolved) resolved.setScanner(next);
      else updateRecovery(next);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      resolved?.destroy();
      recoveryView?.destroy();
    },
  };
}
