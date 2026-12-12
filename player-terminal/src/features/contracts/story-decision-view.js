import { icon } from "../../components/icons.js";
import { escapeHtml } from "../../core/format.js";

export function renderRoleplayDialog(result, { revision, refreshWarning }) {
  const characterName = String(result?.characterName || "").trim();
  const dialogue = String(result?.dialogue || "").trim();
  const saved = revision ? "Your revised explanation was saved." : "Your choice was saved.";
  return `<div class="player-terminal-modal-backdrop" data-player-modal-backdrop>
    <section class="player-terminal-modal player-terminal-connector-modal player-terminal-story-roleplay-dialog" data-player-story-decision-dialog role="dialog" aria-modal="true" aria-labelledby="storyDecisionReplyTitle">
      <header class="player-terminal-modal-head"><div><h3 id="storyDecisionReplyTitle">Story conversation</h3></div><button class="player-terminal-icon-button" type="button" data-player-story-decision-close aria-label="Close">${icon("close")}</button></header>
      <div class="player-terminal-modal-body" role="region" aria-label="Story response" tabindex="0">
        <p>${saved}</p>
        ${characterName && dialogue ? `<div class="player-terminal-story-roleplay-reply"><span>${icon("messages")}</span><div><h4>${escapeHtml(characterName)}</h4><p>${escapeHtml(dialogue)}</p></div></div>` : ""}
        ${refreshWarning ? `<p class="player-terminal-story-roleplay-note">Contracts could not refresh yet. Check the saved response when you close this conversation.</p>` : ""}
      </div>
      <footer class="player-terminal-modal-footer"><button class="player-terminal-primary-button" type="button" tabindex="0" data-player-story-decision-close>Continue</button></footer>
    </section>
  </div>`;
}

export function storyDecisionFeedback(attempt) {
  if (attempt.phase === "saving") return attempt.revision ? "Sending your explanation…" : "Saving your choice…";
  if (attempt.phase === "rejected") return attempt.message;
  if (attempt.phase === "presentation-changed") {
    return attempt.checking ? "The Story changed before your choice was saved. Checking for updated choices…"
      : "The updated Story choices aren’t available yet. You can check again.";
  }
  if (attempt.checking) return "Checking the response saved in Contracts…";
  if (attempt.phase === "confirmed") {
    return attempt.revision ? "Your revised explanation was saved. Contracts could not refresh yet."
      : "Your choice was saved. Contracts could not refresh yet.";
  }
  if (attempt.checkResult === "unavailable") return "We couldn’t load your saved response. You can check again.";
  if (attempt.checkResult === "missing") return "Contracts hasn’t confirmed this response yet. You can check again.";
  return "We couldn’t confirm your response. Check what was saved in Contracts.";
}
