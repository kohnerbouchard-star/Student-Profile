import { AdminConfirmDialog, AdminField } from "../../components/index.js";
import { createElement } from "../../components/dom.js";

const RETENTION_HELP = "This sets the default expiry for new Player-created conversations in this game. It does not change existing expiry dates or the expiry used for teacher-created conversations. Expiry limits Player access; it does not by itself delete messages.";
const UNCONFIRMED = "We couldn’t confirm the save. Check the current policy before trying again.";
const DIFFERENT = "The current policy differs from the last attempt. Review a new change if you still want to apply it.";

export function normalizeMessagesPolicy(result) {
  const policy = result?.data?.policy;
  if (!policy || typeof policy.playerThreadsEnabled !== "boolean"
    || policy.attachmentsEnabled !== false
    || !Number.isSafeInteger(policy.defaultRetentionDays)
    || policy.defaultRetentionDays < 1 || policy.defaultRetentionDays > 730
    || !Number.isSafeInteger(policy.maxParticipants) || policy.maxParticipants < 2 || policy.maxParticipants > 20) {
    throw new Error("INVALID_POLICY_RESPONSE");
  }
  return Object.freeze({ playerThreadsEnabled: policy.playerThreadsEnabled,
    defaultRetentionDays: policy.defaultRetentionDays, maxParticipants: policy.maxParticipants });
}

function sameTerms(left, right) {
  return Boolean(left && right && left.playerThreadsEnabled === right.playerThreadsEnabled &&
    left.defaultRetentionDays === right.defaultRetentionDays);
}

function policySummary(policy) {
  return `Player-created conversations ${policy.playerThreadsEnabled ? "allowed" : "disabled"}. Default retention ${policy.defaultRetentionDays} days.`;
}

function reviewedChanges(current, draft) {
  return [
    { label: "Player-created conversations", before: current.playerThreadsEnabled ? "Allowed" : "Disabled",
      after: draft.playerThreadsEnabled ? "Allowed" : "Disabled" },
    { label: "Default retention", before: `${current.defaultRetentionDays} days`, after: `${draft.defaultRetentionDays} days` },
  ].filter(({ before, after }) => before !== after);
}

export function createMessagesPolicyPanel({ api, gameId, hasPermission, createRequestKey, savedAttempt = null, onAttemptChange = () => {} }) {
  let destroyed = false, busy = false, confirmation = null;
  let request = null;
  let attempt = savedAttempt;
  let current = attempt?.checked || attempt?.previous || null;
  const enabled = AdminField({ name: "playerThreadsEnabled", label: "Player-created conversations", type: "select",
    options: [{ value: "true", label: "Allowed" }, { value: "false", label: "Disabled" }], disabled: true });
  const days = AdminField({ name: "defaultRetentionDays", label: "Default retention for new Player conversations (days)", type: "number", required: true, disabled: true });
  days.control.min = "1"; days.control.max = "730"; days.control.step = "1";
  const status = createElement("p", { attrs: { role: "status", "aria-live": "polite", tabindex: "-1" }, text: "Load the current game policy before editing." });
  const limits = createElement("p", { text: `Attachments remain disabled. ${RETENTION_HELP}` });
  const checkedTerms = createElement("dd");
  const attemptedTerms = createElement("dd");
  const comparison = createElement("dl", {
    attrs: { hidden: true, "aria-label": "Policy check result" },
    children: [createElement("dt", { text: "Current policy" }), checkedTerms, createElement("dt", { text: "Last attempted change" }), attemptedTerms],
  });
  const loadButton = createElement("button", { className: "admin-button admin-button--quiet", attrs: { type: "button" }, text: "Load policy" });
  const saveButton = createElement("button", { className: "admin-button", attrs: { type: "submit", disabled: true }, text: "Review policy changes" });
  const form = createElement("form", { children: [enabled.element, days.element, limits, status, comparison, loadButton, saveButton] });
  const element = createElement("details", { className: "admin-messages-route__policy", children: [
    createElement("summary", { text: "Messaging policy" }), form,
  ] });

  function permitted() { return !destroyed && hasPermission("messaging.moderate"); }
  function needsCheck() { return Boolean(attempt && !attempt.checked); }
  function draftTerms() {
    const value = days.getValue().trim();
    const retention = Number(value);
    if (!value || !Number.isSafeInteger(retention) || retention < 1 || retention > 730) return null;
    return Object.freeze({ playerThreadsEnabled: enabled.getValue() === "true", defaultRetentionDays: retention });
  }
  function updateControls() {
    const locked = busy || !current || needsCheck();
    loadButton.disabled = busy;
    loadButton.textContent = needsCheck() ? "Check current policy" : current ? "Discard changes and reload" : "Load policy";
    saveButton.disabled = locked || sameTerms(current, draftTerms());
    enabled.setDisabled(locked);
    days.setDisabled(locked);
  }
  function setAttempt(next) {
    attempt = next;
    onAttemptChange(next);
    comparison.hidden = !next?.checked;
    if (next?.checked) {
      checkedTerms.textContent = policySummary(next.checked);
      attemptedTerms.textContent = policySummary(next.desired);
    }
  }
  function showDraft(policy) {
    enabled.control.value = String(policy.playerThreadsEnabled);
    days.control.value = String(policy.defaultRetentionDays);
  }
  function showLimits() {
    if (current) limits.textContent = `Player-created conversations support at most ${current.maxParticipants} participants. Attachments remain disabled. ${RETENTION_HELP}`;
  }

  async function load() {
    if (!permitted() || busy || confirmation) return;
    const checking = needsCheck();
    busy = true;
    updateControls();
    status.textContent = checking ? "Checking the current policy…" : "Loading current policy…";
    request = new AbortController();
    try {
      const policy = normalizeMessagesPolicy(await api.readPolicy({ gameId, signal: request.signal }));
      if (!permitted()) return;
      current = policy;
      showLimits();
      if (checking && !sameTerms(policy, attempt.desired)) {
        setAttempt(Object.freeze({ ...attempt, checked: policy }));
        status.textContent = DIFFERENT;
      } else {
        showDraft(policy);
        setAttempt(null);
        status.textContent = checking ? "The current policy matches your draft." : "Current game policy loaded.";
      }
    } catch {
      if (permitted()) status.textContent = checking
        ? "We couldn’t check the current policy. Your draft is still here. Check again before saving."
        : "Policy could not be loaded. Your existing draft has not changed. Retry loading before relying on it.";
    } finally {
      request = null;
      if (!destroyed) {
        busy = false;
        updateControls();
        if (checking && permitted()) loadButton.focus();
      }
    }
  }
  loadButton.addEventListener("click", load);
  enabled.control.addEventListener("change", updateControls);
  days.control.addEventListener("input", updateControls);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!permitted() || !current || needsCheck() || busy || confirmation) return;
    const policy = draftTerms();
    if (!policy) {
      days.setError("Enter a whole number from 1 to 730."); days.focus(); return;
    }
    if (sameTerms(current, policy)) return;
    days.setError("");
    const previous = current;
    const dialog = AdminConfirmDialog({ title: "Update messaging policy?",
      message: `Player-created conversations: ${policy.playerThreadsEnabled ? "allowed" : "disabled"}. Default retention for new Player-created conversations: ${policy.defaultRetentionDays} days.`,
      detail: "This updates the selected game's policy. Existing expiry dates and teacher-created conversation expiry are unchanged. Attachments stay disabled.",
      changes: reviewedChanges(previous, policy), tone: "danger",
      confirmLabel: "Save policy", failureMessage: "The policy couldn’t be saved. Check your draft before trying again.",
      async onConfirm() {
        if (!permitted() || confirmation !== dialog || needsCheck() || busy || current !== previous) return false;
        const idempotencyKey = createRequestKey();
        busy = true;
        const earlierAttempt = attempt;
        setAttempt(Object.freeze({ previous, desired: policy, checked: null }));
        updateControls();
        request = new AbortController();
        try {
          const result = normalizeMessagesPolicy(await api.updatePolicy({ gameId, policy, idempotencyKey, signal: request.signal }));
          if (!permitted()) return false;
          if (!sameTerms(result, policy)) throw new Error("POLICY_WRITE_RESPONSE_MISMATCH");
          current = result;
          showDraft(result);
          showLimits();
          setAttempt(null);
          status.textContent = "Messaging policy saved.";
          return true;
        } catch (error) {
          if (!permitted()) return false;
          if (api.isPolicyUpdateRejected?.(error)) {
            setAttempt(earlierAttempt);
            status.textContent = "The policy update was rejected. Your draft is still here.";
            throw error;
          }
          status.textContent = UNCONFIRMED;
          dialog.close("policy-unconfirmed");
          return false;
        } finally {
          request = null;
          if (!destroyed) {
            busy = false;
            updateControls();
            if (needsCheck() && permitted()) loadButton.focus();
          }
        }
      },
    });
    confirmation = dialog;
    const saved = await dialog.open(saveButton);
    dialog.destroy();
    if (confirmation === dialog) confirmation = null;
    if (saved && permitted()) status.focus();
  });

  if (attempt) {
    element.open = true;
    showDraft(attempt.desired);
    showLimits();
    setAttempt(attempt);
    status.textContent = needsCheck() ? UNCONFIRMED : DIFFERENT;
  }
  updateControls();
  return { element, load, destroy() {
    if (destroyed) return;
    destroyed = true;
    request?.abort();
    confirmation?.destroy();
    confirmation = null;
    // A route return needs a fresh policy read before another review.
    if (attempt?.checked) onAttemptChange(Object.freeze({ ...attempt, checked: null }));
  } };
}
