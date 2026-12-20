import { escapeHtml } from "../../core/format.js";
import { icon } from "../../components/icons.js";
import { messageSearchResultId } from "./message-search-flow.js";

function resultRow(thread, canOpen, selected) {
  const id = escapeHtml(messageSearchResultId(thread.id));
  const title = escapeHtml(thread.title);
  const details = `<strong>${title}</strong><small>${escapeHtml(thread.type || "")}</small>`;
  return canOpen
    ? `<li><button id="${id}" class="player-terminal-thread-row${selected ? " active" : ""}" type="button" data-player-message-search-thread="${escapeHtml(thread.id)}" aria-label="Open ${title}"${selected ? ' aria-current="true"' : ""}><span>${icon("messages")}</span><div>${details}</div></button></li>`
    : `<li><div class="player-terminal-thread-row"><div>${details}</div></div></li>`;
}

function searchStatus(model) {
  switch (model.status) {
    case "invalid": return "Enter a search term of up to 100 characters.";
    case "loading": return "Searching conversations…";
    case "error": return "Couldn’t search conversations. Try again.";
    case "denied": return "Conversation search isn’t available right now.";
    case "paging": return "Loading more conversations…";
    case "page-error": return "Couldn’t load more conversations. Try again.";
    case "ready": return model.rows.length ? `${model.rows.length} ${model.rows.length === 1 ? "conversation" : "conversations"} found`
      : "No conversations match this search.";
    default: return "";
  }
}

export function renderMessageSearch(model) {
  if (!model) return "";
  const status = searchStatus(model);
  const rows = model.rows.map((thread) => resultRow(thread, model.canOpen, model.detail?.id === thread.id)).join("");
  return `<section class="player-terminal-panel player-terminal-message-search" aria-label="Conversation search" data-player-message-search-workspace>
    <form data-player-message-search-form novalidate>
      <label for="player-message-search-input">Search conversations</label>
      <div>
        <input id="player-message-search-input" name="q" type="search" maxlength="100" value="${escapeHtml(model.input)}" autocomplete="off"${model.status === "invalid" ? ' aria-invalid="true"' : ""}>
        <button id="player-message-search-submit" class="player-terminal-secondary-button" type="submit">${model.status === "error" ? "Retry search" : "Search"}</button>
        ${model.query || model.input ? '<button id="player-message-search-clear" class="player-terminal-secondary-button" type="button" data-player-message-search-action="clear">Clear</button>' : ""}
      </div>
    </form>
    ${status ? `<p id="player-message-search-status" class="player-terminal-inline-empty" role="status">${status}</p>` : ""}
    ${rows ? `<section aria-label="Search results"><ul>${rows}</ul></section>` : ""}
    ${rows && !model.canOpen ? '<p class="player-terminal-inline-empty">Conversation details aren’t available here.</p>' : ""}
    ${model.cursor ? `<button id="player-message-search-more" class="player-terminal-secondary-button" type="button" data-player-message-search-action="more"${model.status === "paging" ? ' aria-disabled="true"' : ""}>${model.status === "page-error" ? "Retry loading more" : "Load more conversations"}</button>` : ""}
  </section>`;
}

export function renderSearchConversation(detail, conversation = "") {
  const status = detail.status === "missing" ? "This conversation is no longer available."
    : detail.status === "error" ? "Couldn’t load this conversation. Try again."
    : detail.status === "loading" ? "Loading conversation…" : "";
  return `<div class="player-terminal-message-search-detail" data-player-message-search-detail>
    <div class="player-terminal-message-search-detail-nav${conversation ? "" : " player-terminal-panel"}">
      ${conversation ? "" : '<h3 id="player-message-search-detail-title" tabindex="-1">Conversation from search</h3>'}
      <button id="player-message-search-back" class="player-terminal-secondary-button" type="button" data-player-message-search-action="back">Back to search results</button>
      ${status ? `<p class="player-terminal-inline-empty" role="status">${status}</p>` : ""}
      ${detail.status === "error" ? '<button id="player-message-search-retry-thread" class="player-terminal-secondary-button" type="button" data-player-message-search-action="retry-thread">Retry conversation</button>' : ""}
    </div>
    ${conversation}
  </div>`;
}
