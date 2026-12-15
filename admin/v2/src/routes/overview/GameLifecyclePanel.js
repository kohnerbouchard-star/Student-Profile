import { AdminDialog, AdminField } from "../../components/index.js";
import { createElement, createId } from "../../components/dom.js";
import { GAME_LIFECYCLE_ACTIONS, GAME_LIFECYCLE_LABELS } from "../../api/game-lifecycle-model.js";

const JOIN_CODE_TEXT = { pending: "Join code pending", active: "Join code active", revoked: "Join code turned off" };

export function GameLifecyclePanel({ controller, hasPermission = () => false } = {}) {
  let dialog = null;
  let gameName = "Selected game";
  const root = createElement("section", {
    className: "admin-overview-route__panel admin-u-stack",
    attrs: { "aria-label": "Game status" },
  });
  function button(label, onClick, { disabled = false, danger = false } = {}) {
    const result = createElement("button", {
      className: "admin-button admin-button--quiet",
      attrs: { type: "button", disabled },
      dataset: danger ? { tone: "danger" } : {}, text: label,
    });
    result.addEventListener("click", onClick);
    return result;
  }
  function closeReview() {
    controller.cancelReview();
    dialog?.destroy();
    dialog = null;
  }
  function review(action, opener) {
    if (dialog || !root.isConnected) return;
    const intent = controller.prepare(action);
    if (!intent) return;
    const { label, message, phrase: requiredPhrase } = GAME_LIFECYCLE_ACTIONS[action];
    const descriptionId = createId("game-review-consequence");
    const phrase = requiredPhrase ? AdminField({ label: `Type ${requiredPhrase} to confirm`, autocomplete: "off" }) : null;
    const error = createElement("p", { attrs: { role: "alert" } });
    const confirm = button(label, async () => {
      if (confirm.disabled || (phrase && phrase.control.value.trim().toUpperCase() !== requiredPhrase)) return;
      const currentDialog = dialog;
      currentDialog.setBusy(true);
      phrase?.setDisabled(true);
      await controller.apply(intent);
      // Navigation may have destroyed this review while the server completed.
      if (dialog === currentDialog) closeReview();
    }, { danger: Boolean(phrase), disabled: Boolean(phrase) });
    const cancel = button("Cancel", closeReview);
    confirm.dataset.dialogAction = "confirm";
    cancel.dataset.dialogAction = "cancel";
    phrase?.control.addEventListener("input", () => {
      confirm.disabled = phrase.control.value.trim().toUpperCase() !== requiredPhrase;
    });
    dialog = AdminDialog({
      title: label, role: "alertdialog", size: "small", className: "admin-overview-review",
      protectUnsavedChanges: false, closeOnBackdrop: false,
      content: [createElement("p", { attrs: { id: descriptionId }, text: message }),
        createElement("p", { text: `Game: ${gameName}` }),
        phrase?.element, error],
      footer: createElement("div", { className: "admin-confirm-dialog__actions", children: [cancel, confirm] }),
      initialFocus: cancel,
      onClose() { controller.cancelReview(); const closed = dialog; dialog = null; queueMicrotask(() => closed?.destroy()); },
    });
    // Keep the consequence in the scrollable body so it cannot displace Cancel.
    dialog.panel.setAttribute("aria-describedby", descriptionId);
    dialog.body.tabIndex = 0;
    dialog.open(opener);
  }
  function update() {
    const state = controller.getState();
    const busy = ["loading", "saving"].includes(state.status);
    root.setAttribute("aria-busy", String(busy));
    root.dataset.lifecycleState = state.status;
    const content = [
      createElement("header", { className: "admin-overview-route__panel-head", children: [
        createElement("div", { children: [
          createElement("span", { className: "admin-overview__panel-kicker", text: "Teacher controls" }),
          createElement("h2", { text: "Game status" }),
        ] }),
        button("Refresh status", () => { closeReview(); void controller.load(); }, { disabled: busy }),
      ] }),
      createElement("p", { text: "See whether this class is open, paused, or ended." }),
    ];
    if (busy) content.push(createElement("p", { attrs: { role: "status" }, text: state.status === "saving" ? "Applying change…" : "Checking game status…" }));
    if (state.lifecycle) {
      const model = state.lifecycle;
      const canPlay = model.state === "active" && model.operationalStatus === "active";
      const status = canPlay ? "Open" : GAME_LIFECYCLE_LABELS[model.state];
      const access = canPlay ? "Play available" : "Play unavailable";
      const sessions = model.activePlayerSessions;
      content.push(createElement("p", { text: `${status} · ${access} · ${JOIN_CODE_TEXT[model.joinCodeStatus]}` }));
      content.push(createElement("p", { text: sessions === null ? "Active sign-in count unavailable"
        : `${sessions} active sign-in ${sessions === 1 ? "session" : "sessions"}` }));
    }
    if (state.error) content.push(createElement("p", { attrs: { role: "alert" }, text: state.status === "uncertain"
      ? "We couldn’t confirm the change. Refresh status before starting another action, or retry the same request."
      : state.error.userMessage }));
    if (state.notice) content.push(createElement("p", { attrs: { role: "status" }, text: state.notice }));
    const controls = createElement("div", { className: "admin-overview__quick-actions", attrs: { "aria-label": "Game status actions" } });
    if (hasPermission("game.update")) {
      const actions = state.status === "uncertain" ? [state.intent.action] : state.lifecycle?.allowedActions || [];
      for (const action of actions) {
        const definition = GAME_LIFECYCLE_ACTIONS[action];
        const label = state.status === "uncertain" ? "Retry same request" : definition.label;
        const control = button(label, () => review(action, control), { disabled: busy, danger: Boolean(definition.phrase) });
        controls.append(control);
      }
    } else content.push(createElement("p", { text: "You don’t have permission to change the game’s status or sign out Players." }));
    content.push(controls);
    if (state.lifecycle) content.push(createElement("details", { children: [
      createElement("summary", { text: "Support details" }),
      createElement("p", { text: `Class revision ${state.lifecycle.version}` }),
    ] }));
    root.replaceChildren(...content);
  }
  update();
  return { element: root, update, setGameName(name) { gameName = String(name || "Selected game").slice(0, 160); },
    deactivate: closeReview, destroy() { closeReview(); root.remove(); } };
}
