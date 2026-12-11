import { renderStatusPill } from "../../components/ui.js";
import { formatPlayerUtcDateTime } from "../../core/date-time.js";
import { escapeHtml } from "../../core/format.js";
import { findRecordedStoryOption } from "../contracts/story-presentation.js";

const REVIEW_LABELS = Object.freeze({
  submitted: ["Submitted for review", "cyan"],
  revision_requested: ["Revision requested", "amber"],
  approved: ["Approved", "green"],
  rejected: ["Rejected", "red"],
  unknown: ["Review status unavailable", "neutral"],
});

export function renderChronicleTime(instant) {
  return `<time datetime="${escapeHtml(instant)}">${escapeHtml(formatPlayerUtcDateTime(instant, { seconds: true }))}</time>`;
}

export function renderRecordedStoryChoice(choice, { title, detailsId } = {}) {
  const presentation = choice.presentation;
  const option = findRecordedStoryOption(presentation, choice);
  const [reviewLabel, tone] = REVIEW_LABELS[choice.reviewState];
  const heading = detailsId ? "h3" : "h4";
  const context = option ? `
    <div><dt>Question as reviewed</dt><dd>${escapeHtml(presentation.question)}</dd></div>
    <div><dt>Selected option details</dt><dd>${escapeHtml(option.detail)}</dd></div>` : "";
  const details = `<dl>${context}
    <div><dt>Your saved explanation</dt><dd>${escapeHtml(choice.explanation || "Explanation unavailable.")}</dd></div>
    ${choice.feedback ? `<div><dt>Review feedback</dt><dd>${escapeHtml(choice.feedback)}</dd></div>` : ""}
  </dl>`;
  return `<header class="player-terminal-chronicle-record-heading">
    <div><${heading} tabindex="-1">${escapeHtml(title || presentation?.sceneTitle || "Saved Story decision")}</${heading}>
      <p>Decided ${renderChronicleTime(choice.decidedAt)}</p></div>
    ${renderStatusPill(reviewLabel, tone)}
  </header>
  <p class="player-terminal-chronicle-choice">${option ? `<strong>Your choice</strong> ${escapeHtml(option.label)}` : "The original choice wording is unavailable. Your choice remains recorded."}</p>
  ${choice.trustAdjustmentRecorded ? '<p class="player-terminal-chronicle-outcome">Trust adjustment recorded</p>' : ""}
  ${choice.rewardIssuedAt ? `<p class="player-terminal-chronicle-outcome">Reward issued ${renderChronicleTime(choice.rewardIssuedAt)}</p>` : ""}
  ${detailsId ? `<details><summary id="${escapeHtml(detailsId)}">Recorded details</summary>${details}</details>` : details}`;
}
