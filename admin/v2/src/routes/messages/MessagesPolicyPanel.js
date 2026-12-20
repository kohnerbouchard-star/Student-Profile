import { AdminConfirmDialog, AdminField } from "../../components/index.js";
import { createElement } from "../../components/dom.js";

const SAVE_UNCONFIRMED = "We couldn’t confirm the save. Reload the messaging settings to see which policy is active before trying again.";
const RETENTION_HELP = "This sets the default expiry for new player-created conversations in this class. Existing and teacher-created conversations keep their own expiry dates. Expiry limits player access. Deletion is a separate action.";

export function normalizeMessagesPolicy(result) {
  const policy = result?.data?.policy;
  if (!policy || typeof policy.playerThreadsEnabled !== "boolean"
    || policy.attachmentsEnabled !== false
    || !Number.isSafeInteger(policy.defaultRetentionDays)
    || policy.defaultRetentionDays < 1 || policy.defaultRetentionDays > 730
    || !Number.isSafeInteger(policy.maxParticipants) || policy.maxParticipants < 2) {
    throw new Error("INVALID_POLICY_RESPONSE");
  }
  return Object.freeze({ playerThreadsEnabled: policy.playerThreadsEnabled,
    defaultRetentionDays: policy.defaultRetentionDays, maxParticipants: policy.maxParticipants });
}

function policySummary({ playerThreadsEnabled, defaultRetentionDays }) {
  return `Player-created conversations: ${playerThreadsEnabled ? "allowed" : "disabled"}. Default retention for new Player-created conversations: ${defaultRetentionDays} days.`;
}

// The same element survives moderation refreshes. Drafts are memory-only and
// discarded on route/game exit; late requests never revive a discarded panel.
export function createMessagesPolicyPanel({ api, gameId, hasPermission, nextSaveKey }) {
  let destroyed = false, busy = false, loaded = false, confirmation = null;
  let request = null;
  let needsReadback = false;
  const enabled = AdminField({ name: "playerThreadsEnabled", label: "Player-created conversations", type: "select",
    options: [{ value: "true", label: "Allowed" }, { value: "false", label: "Disabled" }], disabled: true });
  const days = AdminField({ name: "defaultRetentionDays", label: "Default retention for new Player conversations (days)", type: "number", required: true, disabled: true });
  days.control.min = "1"; days.control.max = "730"; days.control.step = "1";
  const status = createElement("p", { attrs: { role: "status", "aria-live": "polite" }, text: "Load the class policy to see or change it." });
  const limits = createElement("p", { text: `Attachments remain disabled. ${RETENTION_HELP}` });
  const loadButton = createElement("button", { className: "admin-button admin-button--quiet", attrs: { type: "button" }, text: "Load policy" });
  const saveButton = createElement("button", { className: "admin-button", attrs: { type: "submit", disabled: true }, text: "Review policy changes" });
  const form = createElement("form", {
    children: [limits, enabled.element, days.element, status, createElement("div", {
      className: "admin-messages-route__policy-actions",
      children: [loadButton, saveButton],
    })],
  });
  const element = createElement("details", { className: "admin-messages-route__policy", children: [
    createElement("summary", { text: "Messaging policy" }), form,
  ] });

  function permitted() { return !destroyed && hasPermission("messaging.moderate"); }
  function setBusy(value) {
    busy = value;
    loadButton.disabled = busy;
    const editingUnavailable = busy || !loaded || needsReadback;
    saveButton.disabled = editingUnavailable;
    enabled.setDisabled(editingUnavailable);
    days.setDisabled(editingUnavailable);
  }
  function apply(policy) {
    enabled.control.value = String(policy.playerThreadsEnabled);
    days.control.value = String(policy.defaultRetentionDays);
    loaded = true;
    limits.textContent = `Player-created conversations support at most ${policy.maxParticipants} participants. Attachments remain disabled. ${RETENTION_HELP}`;
  }
  async function load() {
    if (!permitted() || busy) return;
    setBusy(true); status.textContent = "Loading current policy…";
    request = new AbortController();
    try {
      const policy = normalizeMessagesPolicy(await api.readPolicy({ gameId, signal: request.signal }));
      if (!permitted()) return;
      if (needsReadback) {
        needsReadback = false;
        status.textContent = `Active policy. ${policySummary(policy)} Your draft is still here.`;
      } else {
        apply(policy);
        status.textContent = "Class policy loaded.";
      }
      loadButton.textContent = "Discard changes and reload";
    } catch {
      if (!destroyed) status.textContent = needsReadback
        ? "We couldn’t load the active policy. Your draft is still here. Reload the messaging settings to check the policy."
        : "Policy could not be loaded. Your existing draft has not changed. Retry loading before relying on it.";
    } finally { if (!destroyed) setBusy(false); }
  }
  loadButton.addEventListener("click", load);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!permitted() || !loaded || busy || needsReadback || confirmation) return;
    const value = days.getValue().trim();
    const retention = Number(value);
    if (!value || !Number.isSafeInteger(retention) || retention < 1 || retention > 730) {
      days.setError("Enter a whole number from 1 to 730."); days.focus(); return;
    }
    days.setError("");
    const policy = { playerThreadsEnabled: enabled.getValue() === "true", defaultRetentionDays: retention };
    confirmation = AdminConfirmDialog({ title: "Update messaging policy?",
      message: policySummary(policy),
      detail: "This updates the selected class’s policy. Existing expiry dates and teacher-created conversation expiry are unchanged. Attachments stay disabled.",
      confirmLabel: "Save policy",
      async onConfirm() {
        if (!permitted() || busy || needsReadback) return false;
        setBusy(true); request = new AbortController();
        try {
          const idempotencyKey = nextSaveKey();
          const result = normalizeMessagesPolicy(await api.updatePolicy({ gameId, policy, idempotencyKey, signal: request.signal }));
          if (!permitted()) return false;
          apply(result); status.textContent = "Messaging policy saved.";
          return true;
        } catch {
          if (permitted()) {
            needsReadback = true;
            status.textContent = SAVE_UNCONFIRMED;
            loadButton.textContent = "Reload messaging settings";
          }
          return false;
        } finally {
          if (!destroyed) {
            setBusy(false);
            if (needsReadback) {
              confirmation?.close("unconfirmed");
              loadButton.focus();
            }
          }
        }
      },
    });
    const dialog = confirmation;
    await dialog.open(saveButton);
    dialog.destroy();
    if (confirmation === dialog) confirmation = null;
  });
  return { element, load, destroy() {
    if (destroyed) return;
    destroyed = true; request?.abort(); confirmation?.destroy(); confirmation = null;
  } };
}
