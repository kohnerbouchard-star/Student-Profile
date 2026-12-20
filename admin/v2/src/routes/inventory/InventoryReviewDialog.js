import { AdminDialog, AdminField } from "../../components/index.js";
import { createElement } from "../../components/dom.js";

const reviewDescriptions = new Map([
  ["approve", "Approve the requested items for fulfillment."],
  ["reject", "Reject the request and record the reason for the player."],
  ["fulfill", "Mark the request fulfilled after you deliver the items to the player."],
]);

export function reviewDialog({ row, action, opener, onReview, onReviewCommitted, titleCase }) {
  const note = AdminField({
    name: "note",
    label: action === "reject" ? "Rejection reason" : "Administrative note",
    type: "textarea",
    required: action === "reject",
    hint: action === "reject"
      ? "Required. Explain why this redemption cannot proceed."
      : "Optional note for the request history.",
  });
  note.control.maxLength = 1000;
  note.control.rows = 3;

  const status = createElement("p", {
    className: "admin-inventory-route__review-status",
    attrs: { role: "status", "aria-live": "polite" },
    text: "",
  });
  const cancel = createElement("button", {
    className: "admin-button admin-button--quiet",
    attrs: { type: "button" },
    dataset: { dialogAction: "cancel" },
    text: "Cancel",
  });
  const submit = createElement("button", {
    className: "admin-button",
    attrs: { type: "button" },
    dataset: { dialogAction: "submit", tone: action === "reject" ? "danger" : "neutral" },
    text: `${titleCase(action)} redemption`,
  });
  const form = createElement("form", {
    className: "admin-inventory-route__review-form",
    children: [
      createElement("dl", {
        className: "admin-inventory-route__review-summary",
        children: [
          createElement("div", { children: [createElement("dt", { text: "Player" }), createElement("dd", { text: row.player.displayName })] }),
          createElement("div", { children: [createElement("dt", { text: "Item" }), createElement("dd", { text: row.item.name })] }),
          createElement("div", { children: [createElement("dt", { text: "Requested quantity" }), createElement("dd", { text: row.quantity })] }),
          createElement("div", { children: [createElement("dt", { text: "Current state" }), createElement("dd", { text: titleCase(row.status) })] }),
        ],
      }),
      row.requestNote
        ? createElement("div", {
            className: "admin-inventory-route__request-note",
            children: [createElement("strong", { text: "Player note" }), createElement("p", { text: row.requestNote })],
          })
        : null,
      note.element,
      status,
    ],
  });

  let dialog = null;
  dialog = AdminDialog({
    title: `${titleCase(action)} inventory redemption`,
    description: reviewDescriptions.get(action),
    className: "admin-inventory-review-dialog",
    footer: createElement("div", {
      className: "admin-inventory-route__review-actions",
      children: [cancel, submit],
    }),
    content: form,
    size: "medium",
    closeOnBackdrop: false,
    initialFocus: () => note.control,
    onClose() {
      queueMicrotask(() => dialog?.destroy());
    },
  });

  cancel.addEventListener("click", () => dialog.close("cancelled"));
  submit.addEventListener("click", () => form.requestSubmit());
  let submitting = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submitting) return;
    const reviewNote = note.getValue().trim();
    note.setError("");
    if (action === "reject" && !reviewNote) {
      note.setError("A rejection reason is required.");
      note.focus();
      return;
    }

    submitting = true;
    dialog.setBusy(true);
    note.setDisabled(true);
    status.dataset.tone = "neutral";
    status.textContent = "Saving the decision…";
    try {
      const result = await onReview({ rowKey: row.rowKey, action, note: reviewNote });
      dialog.close("committed");
      onReviewCommitted(result);
    } catch (error) {
      submitting = false;
      if (!dialog.isOpen()) return;
      dialog.setBusy(false);
      note.setDisabled(false);
      status.dataset.tone = "error";
      status.textContent = error?.userMessage || "We couldn’t confirm the decision. Check the request before taking another action.";
      note.focus();
    }
  });

  dialog.open(opener);
  return dialog;
}
