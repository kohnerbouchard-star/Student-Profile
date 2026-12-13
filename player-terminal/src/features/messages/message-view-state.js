const CONVERSATION = "[data-player-message-conversation]";
const HISTORY = ".player-terminal-message-log";
const FOCUSABLE = [
  "#player-message-conversation-title", HISTORY, "#player-message-reply", "[data-player-message-send]",
  "[data-player-message-reply-refresh]",
];

export function captureMessageView(mount) {
  const previous = mount.querySelector(CONVERSATION);
  if (!previous) return null;

  const { ownerDocument } = mount;
  const active = ownerDocument.activeElement;
  const focusSelector = FOCUSABLE.find((selector) => previous.querySelector(selector) === active);
  const selection = active instanceof HTMLTextAreaElement
    ? [active.selectionStart, active.selectionEnd, active.selectionDirection]
    : null;
  const scrollTop = previous.querySelector(HISTORY)?.scrollTop ?? 0;

  return ({ preserveFocus }) => {
    const next = mount.querySelector(CONVERSATION);
    if (!next || next.dataset.playerMessageConversation !== previous.dataset.playerMessageConversation) return;
    const log = next.querySelector(HISTORY);
    // The paged history owner preserves the scroll anchor as earlier rows are prepended.
    if (log && !log.hasAttribute("data-player-message-history-log")) log.scrollTop = scrollTop;
    if (!focusSelector || !preserveFocus || ownerDocument.activeElement !== ownerDocument.body) return;

    const target = next.querySelector(focusSelector) ||
      next.querySelector("#player-message-reply") || next.querySelector("#player-message-conversation-title");
    target?.focus({ preventScroll: true });
    if (selection && target instanceof HTMLTextAreaElement) {
      // The form draft observer restores the text before we restore its selection.
      queueMicrotask(() => {
        if (ownerDocument.activeElement === target) target.setSelectionRange(...selection);
      });
    }
  };
}
