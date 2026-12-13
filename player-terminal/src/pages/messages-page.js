import { escapeHtml } from "../core/format.js";
import { icon } from "../components/icons.js";
import { renderEmptyState, renderStatusPill } from "../components/ui.js";
import { renderMessageSearch, renderSearchConversation } from "../features/messages/message-search-view.js";
import { messageHistoryRowId } from "../features/messages/message-history-flow.js";

const PUBLIC_THREAD_ID = /^thr_[0-9a-f]{32}$/;
const MODERATION_COPY = "Class staff can review messages.";

function conversationButton(thread, selected) {
  const unread = Number(thread.unread || 0) > 0 && PUBLIC_THREAD_ID.test(String(thread.id || ""));
  const unreadAttribute = unread ? ' data-player-message-unread="true"' : "";
  const unreadLabel = unread ? " unread" : "";
  return `<button class="player-terminal-thread-row${selected ? " active" : ""}" type="button" data-player-message-thread="${escapeHtml(thread.id)}"${unreadAttribute}${selected ? ' aria-current="true"' : ""} aria-label="Open${unreadLabel} conversation with ${escapeHtml(thread.title)}"><span class="player-terminal-thread-avatar is-${escapeHtml(thread.tone)}">${escapeHtml(thread.initials)}</span><div><strong>${escapeHtml(thread.title)}</strong><small>${escapeHtml(thread.preview)}</small><em>${escapeHtml(thread.time)}</em></div>${thread.unread ? `<i>${escapeHtml(thread.unread)}</i>` : ""}</button>`;
}

function conversationRow(thread, selected) {
  return conversationButton(thread, selected);
}

function isWritableThread(thread) {
  if (thread.rawStatus !== undefined || thread.allowPlayerReplies !== undefined) {
    return thread.rawStatus === "active" && thread.allowPlayerReplies === true;
  }
  return /^thread-[0-9]+$/.test(String(thread.id || "")) &&
    /^(PLAYER DIRECT|CONTRACT CHANNEL)$/i.test(String(thread.type || ""));
}

function composer(thread, view, verified = true, unavailable = false) {
  const denial = view?.deniedReplies?.get(thread.id);
  if (!verified || !isWritableThread(thread) || denial) {
    const draft = view?.replyDrafts?.get(thread.id);
    const notice = unavailable ? "" : verified ? "You can read this conversation, but you can’t reply."
      : "Replies are available after the conversation is confirmed.";
    return `<div class="player-terminal-message-compose">
      ${notice ? `<small${verified ? ' role="status"' : ""}>${notice}${verified && denial === "PLAYER_MESSAGE_FRIENDSHIP_REQUIRED" ? " You can only reply to accepted friends." : ""}</small>` : ""}
      ${draft ? `<label><span>Unsent draft</span><textarea id="player-message-reply" rows="3" readonly>${escapeHtml(draft)}</textarea></label>` : ""}
      <div><small>${MODERATION_COPY}</small>${verified && denial ? '<button id="player-message-reply-refresh" class="player-terminal-secondary-button" type="button" data-player-message-reply-refresh>Check conversation</button>' : ""}</div>
    </div>`;
  }
  return `<form class="player-terminal-message-compose" data-player-form="message-send" data-endpoint="messageSend" data-thread-id="${escapeHtml(thread.id)}">
    <label><span>Message</span><textarea id="player-message-reply" name="body" rows="3" maxlength="1000" required placeholder="Write a message…"></textarea></label>
    <div><button class="player-terminal-icon-button" type="button" disabled aria-disabled="true" aria-label="Attachments are unavailable">${icon("paperclip")}</button><small>Plain text and links only. Attachments are disabled. ${MODERATION_COPY}</small><button class="player-terminal-primary-button" type="submit" data-player-message-send>${icon("send")} Send message</button></div>
  </form>`;
}

function createThreadPanel(view) {
  const state = view?.create || "enabled";
  if (state === "unsupported") return "";
  const policyMessage = state === "checking" ? "Checking class messaging settings…"
    : state === "disabled" ? "New conversations are turned off for this class."
    : state === "unavailable" ? "Class messaging settings couldn’t be checked."
    : "";
  const notice = view?.notice === "policy" ? " Your draft was not sent."
    : view?.notice === "friend" ? " Choose a current friend. Your draft was not sent." : "";
  const readOnly = state === "enabled" ? "" : " readonly";
  return `<details class="player-terminal-disclosure player-terminal-message-create" data-player-message-create-panel>
    <summary><span>${icon("messages")}</span><div><strong>Message a friend</strong><small>${state === "disabled" ? "New conversations are off" : "Start a conversation"}</small></div>${icon("chevronRight")}</summary>
    <form data-player-form="message-thread-create" data-endpoint="messageThreadCreate">
      <label>RECIPIENT<select name="recipientPlayerId" data-player-friend-recipient required disabled>
        <option value="">Load your friends</option>
      </select></label>
      <button class="player-terminal-secondary-button" type="button" data-player-friends-load>Load friends</button>
      <label>CONVERSATION TITLE<input name="title" maxlength="160" required placeholder="Conversation title"${readOnly}></label>
      <label>FIRST MESSAGE<textarea name="body" rows="4" maxlength="1000" required placeholder="Write the first message…"${readOnly}></textarea></label>
      <p>Plain text and links only. Attachments are disabled. ${MODERATION_COPY}</p>
      ${policyMessage || notice ? `<p role="status" tabindex="-1" data-player-message-policy-status>${policyMessage}${notice}</p>` : ""}
      ${view?.hasPolicy ? '<button id="player-message-policy-refresh" class="player-terminal-secondary-button" type="button" data-player-message-policy-refresh>Check messaging settings</button>' : ""}
      <button class="player-terminal-secondary-button" type="submit" data-player-friend-create disabled>${icon("send")} Send message</button>
    </form>
  </details>`;
}

function friendsPanel() {
  return `<details class="player-terminal-disclosure player-terminal-message-create">
    <summary><span>${icon("messages")}</span><div><strong>Friends</strong><small>Both players must agree before direct messaging</small></div>${icon("chevronRight")}</summary>
    <div data-player-friends>
      <form data-player-friend-search>
        <label>FIND A CLASSMATE<input name="prefix" minlength="2" maxlength="60" required autocomplete="off" placeholder="Enter the beginning of a name"></label>
        <button class="player-terminal-secondary-button" type="submit">Search</button>
      </form>
      <button class="player-terminal-secondary-button" type="button" data-player-friends-load>Refresh friends and requests</button>
      <p role="status" data-player-friend-status>Load friends to see incoming requests.</p>
      <ul data-player-friend-list></ul>
    </div>
  </details>`;
}

function renderHistoryControls(history) {
  if (!history || (!history.canLoad && !history.notice)) return "";
  return `<div class="player-terminal-message-history-controls" data-player-message-history>
    ${history.canLoad ? `<button id="player-message-history-more" class="player-terminal-secondary-button" type="button" data-player-message-history-more${history.status === "loading" ? ' aria-disabled="true"' : ""}>${history.status === "error" ? "Retry earlier messages" : "Load earlier messages"}</button>` : ""}
    ${history.notice ? `<p role="status" tabindex="-1" id="player-message-history-status">${history.notice}</p>` : ""}
  </div>`;
}

function renderHistoryLog(thread, history) {
  const rows = (history?.messages ?? thread.messages).map((message) => {
    const anchor = history ? messageHistoryRowId(message.id) : "";
    return `<article${anchor ? ` id="${anchor}" tabindex="-1"` : ""} class="${message.self ? "is-self" : ""}"><span>${escapeHtml(message.initials)}</span><div><header><strong>${escapeHtml(message.sender)}</strong><small>${escapeHtml(message.time)}</small></header><p>${escapeHtml(message.body)}</p>${message.moderated === true ? "<small>Moderated</small>" : ""}</div></article>`;
  }).join("");
  return `<div class="player-terminal-message-log" role="region" aria-label="Conversation history" tabindex="0"${history ? ` data-player-message-history data-player-message-history-log="${escapeHtml(thread.id)}"` : ""}>${rows}</div>`;
}

function renderConversation(thread, view, detail = null) {
  const history = view?.history?.base === thread ? view.history : null;
  const unavailable = history?.status === "unavailable";
  const verified = !unavailable && (!detail || detail.status === "ready");
  const canReply = verified && isWritableThread(thread) && !view?.deniedReplies?.has(thread.id);
  const titleId = detail ? "player-message-search-detail-title" : "player-message-conversation-title";
  const status = unavailable ? "Unavailable" : canReply ? "Open" : verified ? "Read-only" : "Last loaded";
  const header = `<header class="player-terminal-message-thread-head"><div><span class="player-terminal-thread-avatar is-${escapeHtml(thread.tone)}">${escapeHtml(thread.initials)}</span><div><small>${escapeHtml(thread.type)}</small><h3 id="${titleId}" tabindex="-1">${escapeHtml(thread.title)}</h3><span>${escapeHtml(thread.members)}</span></div></div>${renderStatusPill(status, canReply ? "green" : "cyan")}</header>`;
  const controls = renderHistoryControls(history);
  return `<section class="player-terminal-panel player-terminal-message-thread" data-player-message-conversation="${escapeHtml(thread.id)}">
        ${controls ? `<div>${header}${controls}</div>` : header}
        ${!unavailable ? renderHistoryLog(thread, history) : ""}
        ${!unavailable || view?.replyDrafts?.get(thread.id) ? composer(thread, view, verified, unavailable) : ""}
      </section>`;
}

export function renderMessagesPage(data, ui) {
  const messages = data.messages || { unread: 0, threads: [] };
  const view = ui.messageView;
  const search = view?.search;
  const threads = Array.isArray(messages.threads) ? messages.threads : [];
  const thread = threads.find((item) => item.id === ui.messageThreadId) || threads[0];
  const heading = `<div class="player-terminal-page-heading"><div><h2>Messages</h2><p>Read conversations and class updates.</p></div><div class="player-terminal-heading-actions">${renderStatusPill(`${Number(messages.unread || 0)} UNREAD`, messages.unread ? "amber" : "green")}</div></div>`;
  const top = `${heading}${friendsPanel()}${createThreadPanel(view)}${renderMessageSearch(search)}`;
  if (!thread && !search?.detail) {
    return `<section class="player-terminal-page player-terminal-messages-page">
      ${top}
      <section class="player-terminal-panel">${renderEmptyState({ title: "No conversations yet", detail: "Your conversations and class updates will appear here.", iconName: "messages" })}</section>
    </section>`;
  }
  const detail = search?.detail;
  const selected = detail
    ? renderSearchConversation(detail, detail.thread ? renderConversation(detail.thread, view, detail) : "")
    : renderConversation(thread, view);
  return `<section class="player-terminal-page player-terminal-messages-page">
    ${top}
    <div class="player-terminal-messages-layout">
      <section class="player-terminal-panel player-terminal-thread-list" aria-label="Inbox">
        <header class="player-terminal-panel-header"><div><span>CONVERSATIONS</span><strong>${escapeHtml(threads.length)} threads</strong></div></header>
        <div>${threads.map((item) => conversationRow(item, item.id === thread?.id)).join("")}</div>
      </section>
      ${selected}
    </div>
  </section>`;
}
