import { AdminDialog, AdminField } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { recordedContractAnswers, recordedStoryChoice } from "./ContractSubmissionDetail.js";

export function createContractReviewDialog({
  contract, progress, action, listedItems, contractButton, titleCase,
  isCurrent, loadSubmission, recordDecision, onReviewed, onClose,
}) {
  const revisingReasoning = action === "request_revision" && Boolean(progress.storyReasoning);
  const actionLabel = revisingReasoning ? "Request revised explanation"
    : action === "approve" ? "Approve submission" : action === "reject" ? "Reject submission" : "Request revision";
  const feedback = AdminField({
    name: "feedback", label: action === "approve" ? "Feedback (optional)" : "Feedback",
    type: "textarea", rows: 4, required: action !== "approve",
    hint: revisingReasoning ? "Tell the player what to clarify in their explanation."
      : action === "request_revision" ? "Tell the participant what needs to change."
        : action === "reject" ? "Explain why this submission is rejected." : "Optional review note.",
  });
  const evidenceHeading = createElement("h3", { attrs: { tabindex: "-1" } });
  const evidence = createElement("div", { className: "admin-contracts-review__evidence" });
  const conflict = createElement("p", {
    className: "admin-field__error admin-contracts-review__conflict",
    attrs: { role: "alert", hidden: true },
  });
  let reviewed = progress;
  let busy = false;
  let needsReload = false;

  function description(entry) {
    const status = `${entry.playerName} · ${titleCase(entry.status)}`;
    return revisingReasoning ? `${status}. The original choice and any recorded effects stay in place.` : status;
  }

  function showEvidence(entry) {
    evidenceHeading.textContent = entry.answers ? "Submitted answers" : entry.storyReasoning ? "Submitted reasoning" : "Submitted evidence";
    evidence.replaceChildren(evidenceHeading, recordedContractAnswers(entry.answers, entry.evidence) || createElement("p", { text: entry.evidence }));
    const storyChoice = recordedStoryChoice(entry.storyChoice);
    if (storyChoice) evidence.append(storyChoice);
  }

  function setBusy(value) {
    busy = value;
    dialog.setBusy(value);
    cancel.disabled = reload.disabled = value;
    submit.disabled = value || needsReload;
  }

  const reload = contractButton({
    label: "Reload submission", quiet: true, action: "reload-review",
    async onClick() {
      if (busy || !needsReload) return;
      setBusy(true);
      dialog.panel.focus({ preventScroll: true });
      try {
        const latest = await loadSubmission();
        if (!isCurrent()) return;
        if (!latest?.canReview) {
          conflict.textContent = "This submission is no longer available for review.";
          reload.hidden = true;
          return;
        }
        if (!latest.updatedAt) {
          conflict.textContent = "The latest submission couldn’t be verified. Reload it to check again.";
          return;
        }
        reviewed = latest;
        showEvidence(reviewed);
        dialog.setDescription(description(reviewed));
        needsReload = false;
        conflict.hidden = reload.hidden = true;
        submit.hidden = false;
        dialog.body.scrollTop = 0;
        evidenceHeading.focus({ preventScroll: true });
      } catch {
        if (isCurrent()) conflict.textContent = "Couldn’t reload the submission. Try again.";
      } finally {
        if (isCurrent()) {
          setBusy(false);
          if (needsReload) (reload.hidden ? cancel : reload).focus();
        }
      }
    },
  });
  reload.hidden = true;

  const submit = contractButton({
    label: actionLabel,
    icon: action === "approve" ? "success" : action === "reject" ? "warning" : "refresh",
    tone: action === "reject" ? "danger" : null,
    action: `confirm-${action}`,
    async onClick() {
      if (busy || needsReload) return;
      const note = feedback.getValue().trim();
      if (action !== "approve" && !note) { feedback.setError("Add feedback for this decision."); return; }
      feedback.setError("");
      setBusy(true);
      const result = await recordDecision(reviewed, note);
      if (!isCurrent()) return;
      if (result?.ok === true) {
        dialog.close("reviewed");
        onReviewed();
        return;
      }
      if (!result?.busy && result?.error?.code === "CONFLICT") {
        needsReload = true;
        evidenceHeading.textContent = "Previously viewed submission";
        conflict.textContent = "The submission may have changed. Reload it and reread the evidence before recording a decision.";
        conflict.hidden = reload.hidden = false;
        submit.hidden = true;
      }
      setBusy(false);
      if (needsReload) reload.focus();
    },
  });
  const cancel = contractButton({ label: "Cancel", quiet: true, action: "cancel-review", onClick: () => dialog.close("cancelled") });
  showEvidence(progress);
  const dialog = AdminDialog({
    title: actionLabel,
    description: description(progress),
    content: createElement("div", { className: "admin-contracts-review", children: [
      evidence,
      listedItems ? createElement("section", {
        className: "admin-contracts-review__requirements",
        attrs: { "aria-label": "Assignment requirements" },
        children: [
          createElement("h3", { text: "Written requirements" }),
          createElement("p", { className: "admin-contracts-detail__long-copy", text: contract.requirementsText || "No additional requirements" }),
          listedItems.element,
        ],
      }) : null,
      feedback.element,
    ] }),
    footer: createElement("div", { className: "admin-contracts-review__footer", children: [conflict, cancel, reload, submit] }),
    initialFocus: evidenceHeading,
    onClose(reason) { listedItems?.destroy(); onClose(reason); },
  });
  if (revisingReasoning || listedItems || progress.answers) {
    feedback.control.addEventListener("focus", () => {
      const field = feedback.control.getBoundingClientRect();
      const body = dialog.body.getBoundingClientRect();
      if (field.top < body.top || field.bottom > body.bottom) feedback.control.scrollIntoView({ block: "center" });
    });
  }
  return dialog;
}
