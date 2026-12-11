import { AdminField } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { fromAdminDateTimeLocalValue } from "../../core/date-time.js";

export function checkpointReview({ opener, scope, apply }) {
  const time = AdminField({
    name: "campaign-checkpoint-time",
    label: "Checkpoint time (UTC)",
    type: "datetime-local",
    required: true,
    hint: "Choose a future date and time.",
  });
  const reason = AdminField({
    name: "campaign-checkpoint-reason",
    label: "Reason",
    type: "textarea",
    rows: 2,
    required: true,
    maxLength: 1000,
    hint: "Say why you chose this time (12–1,000 characters).",
  });
  const feedback = createElement("p", {
    className: "admin-confirm-dialog__error",
    attrs: { role: "alert", hidden: true },
  });
  return {
    opener,
    title: "Set checkpoint time",
    message: "The campaign stays paused until you resume it.",
    detail: scope,
    confirmLabel: "Save time",
    content: createElement("div", {
      className: "admin-world-checkpoint-fields",
      children: [time.element, reason.element, feedback],
    }),
    focus: () => time.control.focus(),
    async action() {
      feedback.hidden = true;
      const scheduledAt = fromAdminDateTimeLocalValue(time.control.value, { timeZone: "UTC" });
      const explanation = reason.control.value.trim();
      const timeError = !scheduledAt || Date.parse(scheduledAt) <= Date.now();
      const reasonError = explanation.length < 12 || explanation.length > 1000;
      time.setError(timeError ? "Enter a future date and time in UTC." : "");
      reason.setError(reasonError ? "Enter a reason of 12–1,000 characters." : "");
      if (timeError || reasonError) {
        (timeError ? time.control : reason.control).focus();
        return false;
      }
      time.setReadOnly(true);
      reason.setReadOnly(true);
      try {
        const result = await apply({ scheduledAt, reason: explanation });
        if (result?.ok === true) return result;
        feedback.textContent = "Refresh World Management to check the saved checkpoint before trying again.";
        feedback.hidden = false;
        return false;
      } finally {
        time.setReadOnly(false);
        reason.setReadOnly(false);
      }
    },
  };
}
