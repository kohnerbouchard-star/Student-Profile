import { isRouteEnabled } from "../api/capabilities.js";
import { escapeHtml, formatCurrency, formatNumber } from "../core/format.js";
import { icon } from "../components/icons.js";
import { renderStatusPill } from "../components/ui.js";
import { renderChoiceSet, renderProgressRail, renderReceipt } from "../components/player-interior.js";
import { isManualChoiceContract, isWrittenReviewContract, locked, renderContractReviewRefresh, renderManualContractStatus } from "../features/contracts/manual-contract-submission.js";
import { isAwaitingFirstStoryChoice } from "../features/contracts/contract-read-model.js";
import { isStoredAutomaticCompletionMode } from "../features/contracts/contract-interaction-v2.js";
import { formatContractInstant } from "../features/contracts/contract-timing.js";
import { hasRecordedStoryDecision } from "../features/contracts/story-decision-result.js";
import { findRecordedStoryOption } from "../features/contracts/story-presentation.js";

function contractTone(contract) {
  if (["Completed", "Approved"].includes(contract.status)) return "green";
  if (contract.status === "Submitted") return "purple";
  if (["Rejected", "Expired"].includes(contract.status)) return "red";
  if (contract.status === "Revision Required" || contract.urgency === "medium") return "amber";
  if (contract.urgency === "high") return "red";
  return "cyan";
}
function lifecycleIndex(status) { return { Available: 0, Scheduled: 0, Expired: 0, Active: 1, Submitted: 2, "Revision Required": 3, Approved: 3, Rejected: 3, Completed: 4 }[status] ?? 0; }

function listedCashReward(contract, currencyCode) {
  if (!(contract.rewardCash > 0)) return "Not shown";
  if (contract.cashRewardCurrencyMode === "player_country") return `${formatNumber(contract.rewardCash, 2)} in your country’s currency`;
  return formatCurrency(contract.rewardCash, contract.rewardCurrencyCode || currencyCode);
}

function contractRowTiming(contract) {
  if (contract.status === "Submitted") return ["SUBMITTED", contract.submission?.time || "Time not recorded"];
  if (contract.status === "Completed") return ["COMPLETED", contract.completion || "Time not recorded"];
  if (contract.status === "Expired") return ["EXPIRED", contract.expiry || "Time not recorded"];
  if (!contract.due && contract.expiry) return ["EXPIRES", contract.expiry];
  return ["DUE", contract.due || "No deadline"];
}

function contractDetailTiming(contract) {
  const parts = [contract.location];
  if (contract.due) parts.push(`Due ${contract.due}`);
  if (contract.expiry) parts.push(`Expires ${contract.expiry}`);
  if (!contract.due && !contract.expiry) parts.push("No deadline");
  if (contract.status === "Completed") parts.push(contract.completion ? `Completed ${contract.completion}` : "Completion time not recorded");
  return parts.join(" · ");
}

function renderContractRow(contract, selectedId, currencyCode) {
  const [timeLabel, time] = contractRowTiming(contract);
  const interaction = contract.interaction?.type === "story_decision" ? "CONVERSATION" : contract.interaction?.type === "multiple_choice" ? "QUIZ" : contract.interaction?.type === "evidence" ? "EVIDENCE" : "MISSION";
  const context = contract.receiptOnly ? "Saved receipt" : `${contract.issuer} · ${contract.location}`;
  const listedCash = contract.receiptOnly ? '<span aria-hidden="true"></span>'
    : `<span><small>LISTED CASH</small><strong>${escapeHtml(listedCashReward(contract, currencyCode))}</strong></span>`;
  return `<button class="player-terminal-contract-row${contract.id === selectedId ? " is-selected" : ""}" type="button" data-player-contract-select="${escapeHtml(contract.id)}">
    <span class="player-terminal-contract-status is-${contractTone(contract)}"><i></i></span>
    <span>${contract.receiptOnly ? "" : `<small>${escapeHtml(interaction)}</small>`}<strong>${escapeHtml(contract.title)}</strong><small>${escapeHtml(context)}</small></span>
    <span><small>STATE</small><strong>${escapeHtml(contract.status)}</strong></span><span><small>${timeLabel}</small><strong>${escapeHtml(time)}</strong></span>
    ${listedCash}${icon("chevronRight")}
  </button>`;
}
function renderLifecycle(contract, stages) {
  const currentIndex = lifecycleIndex(contract.status);
  return `<div class="player-terminal-contract-lifecycle" aria-label="Contract lifecycle">${stages.map((stage, index) => `<span class="${index < currentIndex ? "is-complete" : index === currentIndex ? "is-current" : ""}"><i>${index < currentIndex || contract.status === "Completed" ? icon("check") : index + 1}</i><strong>${escapeHtml(stage)}</strong></span>`).join("")}</div>`;
}
function renderTimeline(contract) {
  const timeline = contract.timeline.map((item) => item.label === "Reward issued"
    ? { label: "Reward status", time: "Not confirmed", complete: false } : item);
  return `<div class="player-terminal-contract-timeline"><small>ACTIVITY TIMELINE</small><div>${timeline.map((item) => `<span class="${item.complete ? "is-complete" : ""}"><i>${item.complete ? icon("check") : icon("clock")}</i><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.time)}</small></span>`).join("")}</div></div>`; }
function renderRewardItems(contract) {
  if (!Array.isArray(contract.rewardItems) || !contract.rewardItems.length) return "";
  return `<div class="player-terminal-contract-section"><small>LISTED ITEM REWARDS</small><ul>${contract.rewardItems.map((item) => `<li>${icon("inventory")}<span>${escapeHtml(item.quantity)} × ${escapeHtml(item.name)}</span></li>`).join("")}</ul></div>`;
}

function renderSubmissionRequirements(contract) {
  const requirements = contract.requirements.map((item) =>
    `<li>${icon("check")}<span>${escapeHtml(item).replace(/\r\n?|\n/g, "<br>")}</span></li>`).join("");
  const hasItemRequirements = contract.itemReferences?.some(({ relationship }) => relationship === "listed_requirement");
  const guidance = contract.instructions ? "Follow the contract instructions."
    : hasItemRequirements || contract.itemRequirementCoverage === "unavailable" ? "No written submission requirements are listed."
    : "No submission requirements are listed.";
  return `<section class="player-terminal-contract-section" aria-label="Submission requirements">
    <small>Submission requirements</small>
    ${requirements ? `<ul role="list">${requirements}</ul>` : `<p>${guidance}</p>`}
  </section>`;
}

function renderListedItemRequirements(contract) {
  const items = contract.itemReferences?.filter(({ relationship }) => relationship === "listed_requirement") || [];
  const incomplete = contract.itemRequirementCoverage === "unavailable";
  if (!items.length && !incomplete) return "";
  const quantity = new Intl.NumberFormat();
  const rows = items.map((item) => `<li><span><strong>${escapeHtml(item.itemName || "Item details unavailable")}</strong> · ${escapeHtml(quantity.format(item.quantity))} ${item.quantity === 1 ? "unit" : "units"}
    ${item.availability === "unavailable" && item.itemName ? " · Item unavailable" : ""}</span></li>`).join("");
  const notice = rows ? "Some item details couldn’t be confirmed." : "Item requirements couldn’t be loaded.";
  return `<section class="player-terminal-contract-section" aria-label="Listed item requirements"><small>Listed item requirements</small>
    ${rows ? `<ul role="list">${rows}</ul>` : ""}${incomplete ? `<p>${notice}</p>` : ""}
  </section>`;
}

function selectedAnswers(contract) { return Object.fromEntries((contract.submission?.answers || []).map((answer) => [answer.questionKey, answer.optionKey])); }
function responseLines(value) { return escapeHtml(value).replace(/\r\n?|\n/g, "<br>"); }
function revisionBanner(contract) { return `<div class="player-terminal-review-banner">${icon("edit")}<div><strong>Revision requested</strong><p>${responseLines(contract.reviewFeedback || "Update the submission using your reviewer’s feedback.")}</p></div>${renderStatusPill("ACTION REQUIRED", "amber")}</div>`; }

function renderStoryDecisionSubmission(contract, revision = false) {
  const submission = contract.submission;
  const committed = revision ? submission?.storyDecision : null;
  const presentation = revision ? submission?.recordedStoryPresentation : contract.interaction.presentation;
  const recordedOption = findRecordedStoryOption(presentation, committed);
  const originalLabelUnavailable = "Original choice wording unavailable";
  const versionlessOption = submission?.versionlessStoryDecision && committed
    ? { optionKey: committed.optionKey, label: originalLabelUnavailable }
    : null;
  const chosenOption = submission?.storyDecisionRevisionSupported ? (recordedOption || versionlessOption) : null;
  const options = revision ? (chosenOption ? [chosenOption] : []) : (submission?.recordedAt ? [] : presentation?.options || []);
  const unavailable = !options.length;
  const optionMarkup = options.map((option) =>
    `<label class="player-terminal-story-decision-option"><input type="radio" name="storyOption" value="${escapeHtml(option.optionKey)}" required ${revision ? "checked" : ""} data-story-reaction="${escapeHtml(option.characterReaction || "")}" data-story-rationale-prompt="${escapeHtml(option.rationalePrompt || "Explain your reasoning.")}"/><span><strong>${escapeHtml(option.label)}</strong>${option.detail ? `<small>${escapeHtml(option.detail)}</small>` : ""}</span></label>`
  ).join("");
  const reaction = chosenOption?.characterReaction || "";
  const rationalePrompt = chosenOption?.rationalePrompt || "Explain your reasoning.";
  const rationale = committed?.rationale || "";

  return `${revision ? revisionBanner(contract) : ""}<form class="player-terminal-contract-submit player-terminal-story-decision" data-player-form="contract-submit" data-endpoint="contractSubmit" data-contract-id="${escapeHtml(contract.id)}" data-story-mode="${revision ? "revision" : "choice"}" data-story-presentation-version="${escapeHtml(presentation?.presentationVersion || "")}" data-story-contract-ref="${escapeHtml(contract.storyContractRef || "")}" ${unavailable ? 'aria-disabled="true"' : ""}>
    <div class="player-terminal-v2-panel player-terminal-contract-response-intro">
      ${presentation ? `<small>${escapeHtml(presentation.sceneTitle)}</small><h4>${escapeHtml(presentation.speakerRole)}</h4><p data-story-decision-question tabindex="-1">${escapeHtml(presentation.question)}</p>` : ""}
      ${unavailable ? `<p>${revision ? "We couldn’t verify the saved choice for this revision." : "Story choices are unavailable. Refresh Contracts to check again."}</p>` : ""}
      ${chosenOption ? '<p class="player-terminal-story-decision-lock-note">Your saved choice stays the same. The reviewer asked for a new explanation.</p>' : ""}
    </div>
    <fieldset class="player-terminal-story-decision-options" ${unavailable ? "hidden disabled" : ""}><legend>${revision ? "Your saved choice" : "How do you answer?"}</legend>${optionMarkup}</fieldset>
    <section class="player-terminal-v2-panel player-terminal-story-decision-followup" data-story-decision-followup ${chosenOption ? "" : "hidden"}>
      ${presentation ? `<small>${escapeHtml(presentation.speakerRole)}</small>` : ""}<p data-story-decision-reaction>${escapeHtml(reaction)}</p><p><strong data-story-decision-rationale-prompt>${escapeHtml(rationalePrompt)}</strong></p>
      <label>Your explanation<textarea name="storyRationale" rows="5" minlength="20" maxlength="4000" ${chosenOption ? "required" : ""} ${unavailable ? "disabled" : ""} placeholder="${escapeHtml(rationalePrompt)}">${escapeHtml(rationale)}</textarea></label>
    </section>
    <input type="hidden" name="contractId" value="${escapeHtml(contract.id)}" />
    <div class="player-terminal-contract-submit-footer" ${unavailable ? "hidden" : ""}><span>${icon("shield")} ${revision ? "Your original outcome and trust stay the same." : "Your choice is final once saved. Your explanation is sent for review."}</span><button class="player-terminal-primary-button" type="submit" ${unavailable ? "disabled" : ""}>${icon("send")} ${revision ? "Send revised explanation" : "Save choice"}</button></div>
    <div class="player-terminal-contract-section" data-player-story-decision-feedback hidden>
      <p role="status" tabindex="-1" data-player-story-decision-message></p>
      <button class="player-terminal-secondary-button" type="button" data-player-story-decision-check hidden>Check saved response</button>
      <details hidden><summary>Support details</summary><p data-player-story-decision-reference></p></details>
    </div>
  </form>`;
}

function renderMultipleChoiceSubmission(contract, revision, manual) {
  const controlled = Boolean(manual && isManualChoiceContract(contract));
  const draft = controlled && manual.draftFor(contract);
  const pending = controlled && locked(manual.attemptFor(contract));
  const selected = draft?.choices ?? (revision ? selectedAnswers(contract) : {});
  const note = draft?.note ?? (revision ? contract.submission?.note || "" : "");
  return `${revision ? revisionBanner(contract) : ""}<form class="player-terminal-contract-submit player-terminal-contract-submit--choices" data-player-form="contract-submit" data-endpoint="contractSubmit" data-contract-id="${escapeHtml(contract.id)}" ${controlled ? "data-player-manual-contract-form" : ""}>
    <div class="player-terminal-v2-panel player-terminal-contract-response-intro"><h4>Choose one answer for each question</h4></div>
    ${renderChoiceSet(contract.interaction.questions, { selected, disabled: pending, noDraft: controlled })}
    <label class="player-terminal-contract-optional-note">Add context (optional)<textarea name="note" rows="3" maxlength="4000" ${controlled ? 'data-no-draft="true"' : ""} ${pending ? "readonly" : ""}>${escapeHtml(note)}</textarea></label>
    <input type="hidden" name="contractId" value="${escapeHtml(contract.id)}" />
    <div class="player-terminal-contract-submit-footer">${isManualChoiceContract(contract) ? "<span>Your teacher reviews your answers.</span>" : ""}<button class="player-terminal-primary-button" type="submit" ${pending ? "disabled" : ""}>${icon("send")} ${revision ? "Resubmit answers" : "Submit answers"}</button></div>
  </form>`;
}
function renderWrittenSubmission(contract, revision, manual) {
  const controlled = Boolean(manual && isWrittenReviewContract(contract));
  const draft = controlled && manual.draftFor(contract);
  const pending = controlled && locked(manual.attemptFor(contract));
  const noDraft = controlled ? 'data-no-draft="true"' : "";
  const readonly = pending ? "readonly" : "";
  const url = draft?.submissionUrl ?? (revision ? contract.submission?.url : "");
  const note = draft?.note ?? (revision ? contract.submission?.note : "");
  const confirmation = isStoredAutomaticCompletionMode(contract.completionMode)
    ? "Your teacher will review your submission."
    : "You’ll see a confirmation when your response is received.";
  return `${revision ? revisionBanner(contract) : ""}<form class="player-terminal-contract-submit" data-player-form="contract-submit" data-endpoint="contractSubmit" data-contract-id="${escapeHtml(contract.id)}" ${controlled ? 'data-player-manual-contract-form' : ""}>
    <label>Submission link (optional)<input name="submissionUrl" type="url" maxlength="2048" placeholder="https://…" value="${escapeHtml(url || "")}" ${noDraft} ${readonly} /></label>
    <label>Submission response<textarea name="note" rows="5" maxlength="4000" required placeholder="Describe your work and include the evidence requested in the instructions." ${noDraft} ${readonly}>${escapeHtml(note || "")}</textarea></label>
    <input type="hidden" name="contractId" value="${escapeHtml(contract.id)}" />
    <div class="player-terminal-contract-submit-footer"><span>${icon("shield")} ${confirmation}</span><button class="player-terminal-primary-button" type="submit" ${pending ? "disabled" : ""}>${icon("upload")} ${revision ? "Resubmit for review" : "Submit for review"}</button></div>
  </form>`;
}
function renderEvidenceSubmission(contract, revision = false) { return `${revision ? revisionBanner(contract) : ""}<form class="player-terminal-contract-submit" data-player-form="contract-submit" data-endpoint="contractSubmit" data-contract-id="${escapeHtml(contract.id)}"><label>EVIDENCE LINK<input name="submissionUrl" type="url" required placeholder="https://..." value="${revision ? escapeHtml(contract.submission?.url || "") : ""}" /></label><label>CONTEXT<textarea name="note" rows="4">${revision ? escapeHtml(contract.submission?.note || "") : ""}</textarea></label><input type="hidden" name="contractId" value="${escapeHtml(contract.id)}" /><div class="player-terminal-contract-submit-footer"><span>${icon("document")} Verify the evidence link before submitting.</span><button class="player-terminal-primary-button" type="submit">${icon("upload")} ${revision ? "Resubmit evidence" : "Submit evidence"}</button></div></form>`; }
function renderSubmissionForm(contract, revision, manual) {
  if (contract.interaction?.type === "story_decision") return renderStoryDecisionSubmission(contract, revision);
  if (contract.interaction?.type === "multiple_choice" && contract.interaction.questions?.length) return renderMultipleChoiceSubmission(contract, revision, manual);
  if (contract.interaction?.type === "evidence") return renderEvidenceSubmission(contract, revision);
  return renderWrittenSubmission(contract, revision, manual);
}
function renderSubmittedAnswers(contract) {
  if (contract.interaction?.type === "story_decision" && contract.submission?.storyDecision) {
    const { recordedStoryPresentation, storyDecision } = contract.submission;
    const option = findRecordedStoryOption(recordedStoryPresentation, storyDecision);
    return `<div class="player-terminal-contract-section"><small>COMMITTED STORY DECISION</small>${option ? `<p>${escapeHtml(recordedStoryPresentation.question)}</p>` : ""}<p><strong>${escapeHtml(option?.label || "Original choice wording unavailable")}</strong></p><p>${escapeHtml(storyDecision.rationale)}</p></div>`;
  }
  if (contract.interaction?.type !== "multiple_choice" || !contract.submission?.answers?.length) return "";
  const rows = contract.submission.answers.map(({ questionKey, optionKey, prompt, label }, index) => {
    const question = contract.interaction.questions.find((entry) => entry.questionKey === questionKey);
    const option = question?.options.find((entry) => entry.optionKey === optionKey);
    return `<li><span>${index + 1}</span><div><strong>${responseLines(prompt || question?.prompt || "Question wording unavailable")}</strong><p>${responseLines(label || option?.label || "Answer recorded")}</p></div></li>`;
  }).join("");
  return `<div class="player-terminal-contract-section"><small>SUBMITTED ANSWERS</small><ol class="player-terminal-contract-answer-summary">${rows}</ol></div>`;
}
function renderReviewedSubmission(contract) {
  const activeReview = (isWrittenReviewContract(contract) && contract.status === "Submitted")
    || (isManualChoiceContract(contract) && ["Submitted", "Revision Required"].includes(contract.status));
  if (!["Approved", "Rejected", "Completed"].includes(contract.status) && !activeReview) return "";
  const submission = contract.submission;
  const response = submission
    ? `${renderSubmittedAnswers(contract)}${submission.note ? `<p>${responseLines(submission.note)}</p>` : ""}${submission.url ? `<p><strong>EVIDENCE LINK</strong> ${escapeHtml(submission.url)}</p>` : ""}`
    : "";
  const reviewFeedback = contract.status === "Revision Required" ? "" : contract.reviewFeedback;
  return `<section class="player-terminal-contract-section player-terminal-contract-recorded-submission" aria-label="Recorded submission"><small>RECORDED SUBMISSION</small><p>This is the latest recorded response, not a history of every revision.</p>${submission?.time ? `<p>${escapeHtml(submission.time)}</p>` : ""}${response || `<p>No submission content is available in this record.</p>`}${reviewFeedback ? `<div><small>REVIEW FEEDBACK</small><p>${responseLines(reviewFeedback)}</p></div>` : ""}</section>`;
}
function renderReceiptTime(value) {
  return `<time datetime="${escapeHtml(value)}">${escapeHtml(formatContractInstant(value))}</time>`;
}

function renderExpiredReceipt(receipt, attempt) {
  const { submission, reviewFeedback, rewardIssuedAt } = receipt;
  return `<section class="player-terminal-panel player-terminal-contract-detail" data-player-contract-detail-key="${escapeHtml(receipt.id)}">
    <header><div><h3 tabindex="-1">${escapeHtml(receipt.title)}</h3><p>Contract closed ${renderReceiptTime(receipt.expiresAt)}</p></div>${renderStatusPill("Completed", "green")}</header>
    <section class="player-terminal-contract-section player-terminal-contract-recorded-submission" aria-label="Recorded submission">
      <h4>Recorded submission</h4>
      <p>Submitted ${renderReceiptTime(receipt.submittedAt)}</p>
      <p>Completed ${renderReceiptTime(receipt.completedAt)}</p>
      ${renderSubmittedAnswers(receipt)}
      ${submission.note ? `<p>${responseLines(submission.note)}</p>` : ""}
      ${submission.url ? `<p><strong>Submission link</strong> ${escapeHtml(submission.url)}</p>` : ""}
      ${reviewFeedback ? `<div><strong>Teacher feedback</strong><p>${responseLines(reviewFeedback)}</p></div>` : ""}
      ${rewardIssuedAt ? `<p>Reward processing recorded ${renderReceiptTime(rewardIssuedAt)}</p>` : ""}
    </section>
    ${renderManualContractStatus(attempt, true)}
  </section>`;
}

function renderExpiredReceiptNotice(tab, contracts, pages) {
  if (tab !== "Completed") return "";
  if (contracts.expiredReceiptAvailability === "unavailable") {
    return '<div class="player-terminal-inline-empty"><p role="status">Couldn’t load completed receipts from expired Contracts.</p><button type="button" class="player-terminal-secondary-button" data-player-action="retry-route">Refresh Contracts</button></div>';
  }
  if (contracts.moreExpiredReceipts && !pages) return '<p class="player-terminal-inline-empty">Some older completed receipts may be missing.</p>';
  return "";
}

function renderExpiredReceiptPager(tab, pages) {
  if (tab !== "Completed" || !pages) return "";
  if (pages.phase === "exhausted") {
    return '<p class="player-terminal-inline-empty" role="status" tabindex="-1" data-player-contract-receipts-end>All available completed receipts are shown.</p>';
  }
  const loading = pages.phase === "loading";
  const unavailable = pages.phase === "unavailable";
  const status = loading ? "Loading older receipts…" : unavailable ? "Couldn’t load older receipts." : "";
  return `<div class="player-terminal-inline-empty">${status ? `<p role="status">${status}</p>` : ""}<button type="button" class="player-terminal-secondary-button" data-player-contract-receipts-older${loading ? ' aria-disabled="true"' : ""}>${unavailable ? "Retry older receipts" : "Show older completed receipts"}</button></div>`;
}

function rewardSummary(contract) {
  switch (contract.rewardState?.kind) {
    case "pending": return "Awaiting confirmation. The record does not yet confirm a reward outcome.";
    case "not-configured": return "No reward is currently configured for this contract.";
    case "processed": return "Reward processing recorded. This does not confirm a payout.";
    default: return "Reward status is not available in this record.";
  }
}
function renderContractAction(contract, manual) {
  const hasStoryDecision = contract.interaction?.type === "story_decision" && contract.submission?.storyDecision;
  if (contract.status === "Available") return `<div class="player-terminal-contract-action-panel"><div><small>READY TO BEGIN</small><strong>Accept this contract?</strong><p>Acceptance adds the mission to your active workload after the backend confirms eligibility and capacity.</p></div><button class="player-terminal-primary-button" type="button" data-player-contract-accept="${escapeHtml(contract.id)}">${icon("contracts")} Accept contract</button></div>`;
  if (contract.status === "Active") return renderSubmissionForm(contract, false, manual);
  if (contract.status === "Revision Required") return renderSubmissionForm(contract, true, manual);
  if (contract.status === "Submitted") return `<div class="player-terminal-review-banner">${icon("clock")}<div><strong>${hasStoryDecision ? "Decision committed" : "Submission received"}</strong><p>${escapeHtml(hasStoryDecision ? "Your selected answer is now part of your Story history." : contract.interaction?.type === "multiple_choice" ? "Your teacher is reviewing your answers." : isWrittenReviewContract(contract) ? "Your work is awaiting review." : contract.submission?.note || "Your work is awaiting review.")}</p><small>${escapeHtml(contract.submission?.time || "Submission time not recorded")}</small></div>${renderStatusPill("UNDER REVIEW", "purple")}</div>${isManualChoiceContract(contract) ? "" : renderSubmittedAnswers(contract)}`;
  if (contract.status === "Approved") return renderReceipt({ title: "Submission approved", summary: rewardSummary(contract) });
  if (contract.status === "Rejected") return `<div class="player-terminal-review-banner">${icon("close")}<div><strong>Submission rejected</strong><p>${isWrittenReviewContract(contract) ? "Your reviewer declined this submission." : responseLines(contract.reviewFeedback || "Your reviewer declined this submission.")}</p></div>${renderStatusPill("CLOSED", "red")}</div>`;
  if (contract.status === "Expired") return `<div class="player-terminal-review-banner">${icon("clock")}<div><strong>Contract expired</strong><p>This contract can no longer be accepted or submitted.</p></div>${renderStatusPill("EXPIRED", "red")}</div>`;
  if (contract.status === "Scheduled") return `<div class="player-terminal-review-banner">${icon("clock")}<div><strong>Contract scheduled</strong><p>This contract is visible but not yet open for acceptance.</p></div>${renderStatusPill("UPCOMING", "cyan")}</div>`;
  return renderReceipt({ title: "Contract completed", summary: rewardSummary(contract) });
}
function renderAttention(contract) {
  if (contract.status === "Revision Required") return `<div class="player-terminal-contract-attention is-amber">${icon("edit")}<div><strong>Revision required</strong><p>Review the feedback and update only the requested parts before resubmitting.</p></div></div>`;
  if (contract.due && contract.urgency === "high" && ["Active", "Available"].includes(contract.status)) return `<div class="player-terminal-contract-attention is-red">${icon("clock")}<div><strong>Deadline approaching</strong><p>This contract is due ${escapeHtml(contract.due)}.</p></div></div>`;
  return "";
}

function renderInventoryContractActions(retry = false) {
  return `<div class="player-terminal-contract-inventory-actions">
    <button type="button" class="player-terminal-secondary-button" data-player-contract-inventory-return>Back to item details</button>
    ${retry ? '<button type="button" class="player-terminal-secondary-button" data-player-action="retry-route">Retry Contract</button>' : ""}
    <button type="button" class="player-terminal-secondary-button" data-player-contract-inventory-browse>Browse Contracts</button>
  </div>`;
}

function renderUnavailableInventoryContract(context) {
  const message = context.status === "missing"
    ? "This Contract no longer has the item link you opened."
    : "This Contract link couldn’t be confirmed.";
  return `<section class="player-terminal-page player-terminal-contracts-page" data-page="contracts">
    <header class="player-terminal-page-heading"><div><h2 id="inventoryLinkedContractHeading" tabindex="-1">Contract unavailable</h2></div></header>
    <section class="player-terminal-panel player-terminal-contract-detail player-terminal-contract-inventory-context" aria-label="Inventory item context">
      <p>${message}</p>${renderInventoryContractActions(context.retry)}
    </section>
  </section>`;
}

function renderInventoryContractNotice(context) {
  const kinds = context.relationships.map(({ relationship }) => relationship);
  const label = kinds.length > 1 ? "listed as a requirement and a reward"
    : kinds.includes("listed_requirement") ? "a listed requirement" : "a listed reward";
  return `<section class="player-terminal-contract-inventory-context" aria-label="Inventory item context">${renderInventoryContractActions()}<p><strong>${escapeHtml(context.itemName || "This inventory item")}</strong> is ${label}.</p></section>`;
}

export function renderContractsPage(data, ui) {
  const inventoryContext = ui.storyChoiceTarget ? null : ui.contractInventoryContext;
  const linkedMatches = inventoryContext?.status === "ready"
    ? data.contracts?.items?.filter((item) => item.id === inventoryContext.contractKey) : [];
  const linked = linkedMatches?.length === 1 ? linkedMatches[0] : null;
  if (inventoryContext && !linked) return renderUnavailableInventoryContract(inventoryContext);

  const manual = ui.manualContractView;
  const pages = manual?.receiptPages;
  const items = pages?.items.length ? [...data.contracts.items, ...pages.items] : data.contracts.items;
  const pinnedKey = !ui.storyChoiceTarget && manual?.pinnedKey;
  const pinned = pinnedKey && data.contracts.items.filter((item) => item.id === pinnedKey);
  const pinnedContract = pinned?.length === 1 ? pinned[0] : null;
  const targetKey = ui.storyChoiceTarget?.contractKey;
  const targetRef = ui.storyChoiceTarget?.storyContractRef;
  const targetRows = targetKey && data.contracts.items.filter(({ id }) => id === targetKey);
  const target = targetRows?.length === 1 ? targetRows[0] : null;
  const referenceMatches = !targetRef || target?.storyContractRef === targetRef;
  const targetRecorded = referenceMatches && hasRecordedStoryDecision(target);
  const targetAvailable = referenceMatches && (targetRecorded || (isAwaitingFirstStoryChoice(target) && Boolean(target.interaction.presentation)));
  const requestedTab = ui.contractTab;
  const fallbackTab = data.contracts.tabs.find((candidate) => items.some((item) => item.status === candidate)) || data.contracts.tabs[0] || "Active";
  const tab = linked?.status || pinnedContract?.status || (targetRecorded ? target.status : null) || (data.contracts.tabs.includes(requestedTab) ? requestedTab : fallbackTab);
  const contracts = items.filter((item) => item.status === tab);
  const selectedId = linked?.id || (ui.storyChoiceTarget ? (targetAvailable ? target.id : null)
    : pinnedKey ? pinnedContract?.id : ui.contractId && contracts.some((item) => item.id === ui.contractId) ? ui.contractId : contracts[0]?.id);
  const selected = items.find((item) => item.id === selectedId);
  const currencyCode = data.session.currencyCode;
  const expiredReceiptNotice = renderExpiredReceiptNotice(tab, data.contracts, pages);
  const expiredReceiptPager = renderExpiredReceiptPager(tab, pages);
  const completedCountUnknown = data.contracts.expiredReceiptAvailability === "unavailable" ||
    (pages ? Boolean(pages.cursor) : data.contracts.moreExpiredReceipts);
  const countKnown = tab !== "Completed" || !completedCountUnknown;
  const emptyMessage = expiredReceiptNotice || (tab === "Completed" && pages?.cursor) ? "" : tab === "Completed" && data.contracts.expiredReceiptAvailability === "available"
    ? '<p class="player-terminal-inline-empty">No completed contracts yet.</p>' : '<p class="player-terminal-inline-empty">No contracts in this state.</p>';
  const inventoryNotice = linked ? renderInventoryContractNotice(inventoryContext) : "";
  const interactionLabel = selected?.interaction?.type === "story_decision" ? "Story conversation" : selected?.interaction?.type === "multiple_choice" ? "Multiple choice" : selected?.interaction?.type === "evidence" ? "Evidence" : "Written response";

  const chronicleLink = isRouteEnabled(data.capabilities, "chronicle")
    ? '<button class="player-terminal-secondary-button" type="button" data-route="chronicle">View Chronicle</button>' : "";

  const targetNotice = ui.storyChoiceTarget && !targetAvailable ? `<section class="player-terminal-panel player-terminal-contract-detail" role="status">
    ${!referenceMatches ? '<h3>This linked Story choice is no longer available</h3><p>Return to Chronicle to check the delivery’s related choices.</p>'
      : isAwaitingFirstStoryChoice(target) ? '<h3>Story choices are unavailable</h3><button class="player-terminal-secondary-button" type="button" data-player-action="retry-route">Refresh Contracts</button>'
      : '<h3>This Story choice is no longer pending</h3><p>Choose another Contract to view its current details.</p>'}
  </section>` : "";

  const missingSubmission = pinnedKey && !selected ? `<section class="player-terminal-panel player-terminal-contract-detail" data-player-contract-detail-key="${escapeHtml(pinnedKey)}"><header><h3 tabindex="-1">Contract unavailable</h3></header>
    <p>This Contract is no longer available in your current list.</p>
    ${renderManualContractStatus(manual.pinnedAttempt, true)}</section>` : "";
  return `<section class="player-terminal-page player-terminal-contracts-page" data-page="contracts"><header class="player-terminal-page-heading"><div><small>MISSION & WORKFLOW CENTER</small><h2>Contracts</h2><p>Accept missions, complete structured tasks, submit evidence, and track review and reward status without leaving the live game.</p></div><div class="player-terminal-heading-actions">${chronicleLink}${countKnown ? renderStatusPill(`${contracts.length} ${tab.toUpperCase()}`, contractTone(selected || { urgency: "low" })) : ""}</div></header>
    <div class="player-terminal-contract-tabs">${data.contracts.tabs.map((item) => `<button type="button" class="${item === tab ? "active" : ""}" data-player-contract-tab="${escapeHtml(item)}" aria-pressed="${item === tab}"><strong>${escapeHtml(item)}</strong>${item === "Completed" && completedCountUnknown ? "" : `<small>${items.filter((contract) => contract.status === item).length}</small>`}</button>`).join("")}</div>
    <div class="player-terminal-contract-layout"><section class="player-terminal-panel player-terminal-contract-list"><header class="player-terminal-panel-header"><div><span>${escapeHtml(tab.toUpperCase())} CONTRACTS</span>${countKnown ? `<strong>${escapeHtml(contracts.length)} records</strong>` : ""}</div></header><div>${expiredReceiptNotice}${contracts.map((contract) => renderContractRow(contract, selectedId, currencyCode)).join("") || emptyMessage}${expiredReceiptPager}</div></section>
      ${targetNotice}${missingSubmission}
      ${selected?.receiptOnly ? renderExpiredReceipt(selected, manual?.attemptFor(selected)) : selected ? `<section class="player-terminal-panel player-terminal-contract-detail" data-player-contract-detail-key="${escapeHtml(selected.id)}"><header><div><small>${escapeHtml(selected.issuer)} · ${escapeHtml(selected.category || "General")}${selected.difficulty ? ` · ${escapeHtml(selected.difficulty)}` : ""}</small><h3${linked ? ' id="inventoryLinkedContractHeading" tabindex="-1"' : ' tabindex="-1"'}>${escapeHtml(selected.title)}</h3><p>${escapeHtml(contractDetailTiming(selected))}</p></div>${renderStatusPill(selected.status, contractTone(selected))}</header>${inventoryNotice}${renderAttention(selected)}${renderLifecycle(selected, data.contracts.lifecycle)}<div class="player-terminal-contract-rewards"><span><small>LISTED CASH REWARD</small><strong>${escapeHtml(listedCashReward(selected, currencyCode))}</strong></span><span><small>LISTED EXPERIENCE</small><strong>${selected.rewardXp > 0 ? `${escapeHtml(selected.rewardXp)} XP` : "Not shown"}</strong></span><span><small>INTERACTION</small><strong>${escapeHtml(interactionLabel)}</strong></span></div>${renderProgressRail({ value: selected.progress, label: "Contract progress", detail: selected.status })}<div class="player-terminal-contract-detail-grid"><div><div class="player-terminal-contract-section"><small>OBJECTIVE</small><p>${escapeHtml(selected.objective)}</p></div>${selected.instructions ? `<div class="player-terminal-contract-section"><small>INSTRUCTIONS</small><p>${escapeHtml(selected.instructions)}</p></div>` : ""}${renderSubmissionRequirements(selected)}${renderListedItemRequirements(selected)}${renderRewardItems(selected)}</div>${renderTimeline(selected)}</div>${renderContractAction(selected, manual)}${renderManualContractStatus(manual?.attemptFor(selected), !["Active", "Revision Required"].includes(selected.status))}${renderReviewedSubmission(selected)}${renderContractReviewRefresh(selected, manual)}</section>` : ""}
    </div></section>`;
}
