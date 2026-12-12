import { AdminDataTable, AdminEmptyState } from "../../components/index.js";
import { createElement } from "../../components/dom.js";

function participantIdentity(progress) {
  return createElement("div", { className: "admin-contracts-detail__participant", children: [
    createElement("strong", { text: progress.playerName }),
    createElement("small", { text: [progress.rosterLabel, progress.country].filter(Boolean).join(" · ") || "Participant" }),
  ] });
}

export function recordedStoryChoice(choice) {
  if (!choice) return null;
  if (!choice.label) return createElement("small", { className: "admin-contracts-story-choice", text: choice.temporarilyUnavailable
    ? "A choice was recorded. The original choice text is temporarily unavailable."
    : "A choice was recorded. The original choice text is unavailable." });
  return createElement("div", { className: "admin-contracts-story-choice", children: [
    createElement("strong", { text: "Recorded choice" }),
    createElement("span", { text: choice.label }),
    choice.sceneTitle ? createElement("small", { text: choice.sceneTitle }) : null,
    choice.question ? createElement("small", { text: choice.question }) : null,
  ] });
}

export function recordedContractAnswers(answers, context) {
  if (!answers) return null;
  return createElement("div", { className: "admin-contracts-choice-answers", children: [
    createElement("dl", { children: answers.map(({ prompt, answer }) => createElement("div", { children: [
      createElement("dt", { text: prompt }), createElement("dd", { text: answer }),
    ] })) }),
    context ? createElement("div", { children: [
      createElement("strong", { text: "Player’s note" }), createElement("p", { text: context }),
    ] }) : null,
  ] });
}

/** Presentation only: the route retains formatting, action styling and orchestration. */
export function ContractSubmissionDetail({ detail, onReview, onIssueRewards, contractButton, statusBadge, titleCase, displayDate, bindReviewAction }) {
  if (detail.isEmpty) {
    return AdminEmptyState({ title: "No participant progress yet", message: "This contract has no participant progress records for the selected game.", compact: true });
  }
  function participantActions(progress) {
    const actions = createElement("div", { className: "admin-contracts-detail__participant-actions" });
    if (progress.canReview) {
      function reviewButton(action, options) {
        const control = contractButton({ ...options, quiet: true, onClick: (event) => onReview(progress, action, event.currentTarget) });
        bindReviewAction?.(progress, action, control);
        return control;
      }
      actions.append(
        reviewButton("approve", { label: "Approve", icon: "success", action: "approve" }),
        reviewButton("request_revision", { label: progress.storyReasoning ? "Request revised explanation" : "Revision", icon: "refresh", action: "request-revision" }),
        reviewButton("reject", { label: "Reject", icon: "warning", tone: "danger", action: "reject" }),
      );
    } else if (progress.canIssueReward) {
      actions.append(contractButton({ label: "Issue rewards", icon: "plus", quiet: true, action: "issue-rewards", onClick: (event) => onIssueRewards(progress, event.currentTarget) }));
    } else {
      actions.append(createElement("span", { className: "admin-contracts-detail__action-note", text: progress.rewardIssuedAt ? "Rewards issued" : titleCase(progress.status) }));
    }
    return actions;
  }
  const table = AdminDataTable({
    caption: `Participant progress for ${detail.contract.title}`,
    rowKey: (progress) => progress.rowKey,
    rows: detail.participants,
    columns: [
      { key: "playerName", label: "Participant", rowHeader: true, render: (_value, progress) => participantIdentity(progress) },
      { key: "status", label: "Status", render: (value) => statusBadge(value) },
      { key: "evidence", label: "Evidence", sortable: false, render: (value, progress) => createElement("div", {
        className: "admin-contracts-detail__evidence", children: [
          recordedStoryChoice(progress.storyChoice),
          progress.storyReasoning ? createElement("strong", { text: "Submitted reasoning" }) : null,
          recordedContractAnswers(progress.answers, value) || createElement("span", { text: value }),
          progress.storyChoice ? createElement("small", { text: "Story outcome is unavailable here." }) : null,
          progress.feedback ? createElement("small", { text: `Review: ${progress.feedback}` }) : null,
        ],
      }) },
      { key: "submittedAt", label: "Submitted", sortValue: (value) => Date.parse(value || "") || 0, render: (value) => displayDate(value) },
      { key: "actions", label: "Actions", align: "end", sortable: false, render: (_value, progress) => participantActions(progress) },
    ],
  });
  return createElement("section", { className: "admin-contracts-detail__participants", attrs: { "aria-label": "Participant progress" }, children: table.element });
}
