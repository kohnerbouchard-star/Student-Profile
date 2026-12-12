import { AdminField } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { canCloseAfterRecovery, RECOVERY_REASON_ERROR, RECOVERY_REASON_MAX, RECOVERY_REASON_MIN, recoveryReason } from "./NewsEventsRecovery.js";
import { publicationStatusLabel } from "./NewsEventsViewHelpers.js";

function button(label, quiet = false) {
  return createElement("button", {
    className: quiet ? "admin-button admin-button--quiet" : "admin-button",
    attrs: { type: "button" },
    text: label,
  });
}

export function createNewsRecoveryPanel(row, actions, closeAfterRecovery) {
  const initial = actions.state();
  const reason = AdminField({
    name: `news-recovery-reason-${row.rowKey}`,
    label: "Recovery reason",
    type: "textarea",
    required: true,
    hint: "Tell us why you’re retrying this event (12–1,000 characters).",
    autocomplete: "off",
    value: initial.reason,
  });
  reason.control.maxLength = RECOVERY_REASON_MAX;
  reason.control.minLength = RECOVERY_REASON_MIN;
  reason.control.rows = 5;
  const recover = button("Recover failed publication");
  const resend = button("Resend same recovery request");
  const check = button("Check publication status", true);
  const heading = createElement("h3");
  const guidance = createElement("p", { text: "Queue this publication for another attempt." });
  const state = createElement("p", { attrs: { role: "status", "aria-atomic": "true", tabindex: "-1" } });
  let busy = false;

  function update(result) {
    const { phase, latestStatus, reportedStatus, failureChanged, resendAvailable } = result;
    const unconfirmed = phase === "unconfirmed";
    const confirmed = phase === "confirmed";
    const sending = phase === "sending";
    recover.hidden = reason.control.readOnly = unconfirmed || confirmed || sending;
    heading.textContent = recover.hidden ? "Recovery request" : "Retry publication";
    guidance.hidden = recover.hidden;
    resend.hidden = !unconfirmed;
    check.hidden = !unconfirmed && !confirmed && !sending;
    resend.disabled = !resend.hidden && !resendAvailable;
    state.textContent = unconfirmed ? "We couldn’t confirm that the recovery request was queued."
      : confirmed ? reportedStatus === "pending"
        ? "Recovery queued. Publication and Player delivery have separate statuses."
        : "The recovery request was confirmed. Publication and Player delivery have separate statuses."
      : sending ? "Sending the recovery request…"
      : phase === "rejected" ? `Recovery request rejected. ${result.message}`
      : "";
    if (latestStatus === "absent") state.textContent += " This publication wasn’t in the latest monitor results.";
    else if (latestStatus) state.textContent += ` Latest publication status is “${publicationStatusLabel(latestStatus)}”.`;
    else if (latestStatus === null) state.textContent += " The latest status of this publication could not be checked.";
    if (unconfirmed && failureChanged) state.textContent += " The recorded attempt has changed, so this request stays on hold.";
    else if (unconfirmed && latestStatus === undefined && !resendAvailable) state.textContent += " Check publication status before resending.";
  }

  async function run(action, control, busyMessage) {
    if (busy) return;
    busy = true;
    const moveFocus = state.ownerDocument?.activeElement === control;
    for (const item of [recover, check, resend]) item.disabled = true;
    state.textContent = busyMessage;
    if (moveFocus) state.focus({ preventScroll: true });
    const result = await action();
    busy = false;
    if (state.isConnected === false) return;
    for (const item of [recover, check, resend]) item.disabled = false;
    if (canCloseAfterRecovery(result)) {
      closeAfterRecovery();
      return;
    }
    update(result);
    if (state.isConnected && state.ownerDocument.activeElement === state) {
      const next = control.hidden || control.disabled ? (check.hidden ? state : check) : control;
      next.focus({ preventScroll: true });
    }
  }

  recover.addEventListener("click", () => {
    const value = recoveryReason(reason.getValue());
    if (!value) {
      reason.setError(RECOVERY_REASON_ERROR);
      reason.focus();
      return;
    }
    reason.setError("");
    return run(() => actions.submit(value), recover, "Sending the recovery request…");
  });
  resend.addEventListener("click", () => run(actions.resend, resend, "Sending the same recovery request…"));
  check.addEventListener("click", () => run(actions.check, check, "Checking the latest publication status…"));
  update(initial);
  const unsubscribe = actions.subscribe?.((snapshot) => { if (!busy) update(snapshot); });

  const element = createElement("section", {
    className: "admin-news-events__recovery",
    attrs: { "aria-label": "Failed news publication recovery" },
    children: [heading, guidance, reason.element, recover, state, check, resend],
  });
  return { element, close: () => unsubscribe?.() };
}
