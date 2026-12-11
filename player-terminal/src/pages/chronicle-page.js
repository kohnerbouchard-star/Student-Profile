import { renderRouteSkeleton } from "../components/route-skeletons.js";
import { renderStatusPill } from "../components/ui.js";
import { formatPlayerUtcDateTime } from "../core/date-time.js";
import { escapeHtml } from "../core/format.js";
import { findRecordedStoryOption } from "../features/contracts/story-presentation.js";

const REVIEW_LABELS = Object.freeze({
  submitted: ["Submitted for review", "cyan"],
  revision_requested: ["Revision requested", "amber"],
  approved: ["Approved", "green"],
  rejected: ["Rejected", "red"],
  unknown: ["Review status unavailable", "neutral"],
});

function renderTime(instant) {
  return `<time datetime="${escapeHtml(instant)}">${escapeHtml(formatPlayerUtcDateTime(instant, { seconds: true }))}</time>`;
}

function renderChoice(choice) {
  const presentation = choice.presentation;
  const option = findRecordedStoryOption(presentation, choice);
  const [reviewLabel, tone] = REVIEW_LABELS[choice.reviewState];
  const title = presentation?.sceneTitle || "Saved Story decision";
  const context = option ? `
    <div><dt>Question as reviewed</dt><dd>${escapeHtml(presentation.question)}</dd></div>
    <div><dt>Selected option details</dt><dd>${escapeHtml(option.detail)}</dd></div>` : "";
  return `<li>
    <article class="player-terminal-panel player-terminal-chronicle-record">
      <header class="player-terminal-chronicle-record-heading">
        <div><h3 tabindex="-1">${escapeHtml(title)}</h3><p>Decided ${renderTime(choice.decidedAt)}</p></div>
        ${renderStatusPill(reviewLabel, tone)}
      </header>
      <p class="player-terminal-chronicle-choice">${option ? `<strong>Your choice</strong> ${escapeHtml(option.label)}` : "The original choice wording is unavailable. Your choice remains recorded."}</p>
      ${choice.trustAdjustmentRecorded ? '<p class="player-terminal-chronicle-outcome">Trust adjustment recorded</p>' : ""}
      ${choice.rewardIssuedAt ? `<p class="player-terminal-chronicle-outcome">Reward issued ${renderTime(choice.rewardIssuedAt)}</p>` : ""}
      <details>
        <summary>Recorded details</summary>
        <dl>${context}
          <div><dt>Your saved explanation</dt><dd>${escapeHtml(choice.explanation || "Explanation unavailable.")}</dd></div>
          ${choice.feedback ? `<div><dt>Review feedback</dt><dd>${escapeHtml(choice.feedback)}</dd></div>` : ""}
        </dl>
      </details>
    </article>
  </li>`;
}

export function renderChroniclePage(data) {
  const history = data.storyChronicle;
  if (!history) return renderRouteSkeleton("chronicle");
  return `<section class="player-terminal-page player-terminal-chronicle-page" data-page="chronicle">
    <header class="player-terminal-page-heading">
      <div><h2 tabindex="-1">Chronicle</h2><p>Revisit your saved Story choices and recorded outcomes.</p></div>
      <button class="player-terminal-secondary-button" type="button" data-player-action="refresh-data">Refresh this section</button>
    </header>
    ${history.choices.length
      ? `<ol class="player-terminal-chronicle-records" role="list" aria-label="Saved Story decisions">${history.choices.map(renderChoice).join("")}</ol>`
      : '<p class="player-terminal-panel player-terminal-inline-empty">No Story decisions have been recorded yet.</p>'}
    <p class="player-terminal-chronicle-pagination-message" data-chronicle-pagination-message role="status"></p>
    ${history.nextCursor ? '<button class="player-terminal-secondary-button" type="button" data-chronicle-load-more>Load more decisions</button>' : ""}
  </section>`;
}
