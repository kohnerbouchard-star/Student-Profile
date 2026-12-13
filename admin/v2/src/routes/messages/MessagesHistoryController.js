const PAGE_SIZE = 25;

function sameMatch(left, right) {
  return Boolean(left && right && left.messageId === right.messageId && left.before === right.before);
}

export function olderMessagesAnchor(thread) {
  return thread.messages.length === 100 ? thread.messages[0].id : "";
}

export function createMessagesHistoryController({ api, gameId, normalizeMessage, onChange }) {
  const histories = new Map();
  const unavailableMatches = new Map();
  let matchVersion = 0;
  let active = false;

  function retireMatch(threadId, match) {
    unavailableMatches.set(threadId, { match, version: ++matchVersion });
  }

  function isMatchUnavailable(thread) {
    return sameMatch(unavailableMatches.get(thread.id)?.match, thread.messageMatch);
  }

  function retire(threadId) {
    histories.get(threadId)?.controller?.abort();
    histories.delete(threadId);
  }

  async function load(threadId, anchor, before, newerPages = [], match = null) {
    if (!active) return;
    const previous = histories.get(threadId);
    previous?.controller?.abort();
    const controller = new AbortController();
    const request = { before, newerPages, match };
    const originMatch = match || previous?.originMatch || null;
    const pending = { anchor, originMatch, request, page: previous?.page || null, status: "loading", controller };
    histories.set(threadId, pending);
    onChange();
    try {
      const result = await api.readOlderMessages({ gameId, threadId, before, limit: PAGE_SIZE, signal: controller.signal });
      if (!active || histories.get(threadId) !== pending) return;
      const data = result?.data;
      if (data?.threadId !== threadId || !Array.isArray(data.messages) || data.messages.length > PAGE_SIZE) {
        throw new Error("Invalid older message page");
      }
      const messages = data.messages.map(normalizeMessage);
      const messageIds = new Set(messages.map((message) => message?.id));
      if (messageIds.has(undefined) || messageIds.size !== messages.length || messageIds.has(before)
        || (data.nextBefore !== null && (typeof data.nextBefore !== "string"
          || data.nextBefore !== messages[0]?.id || newerPages.includes(data.nextBefore)))) {
        throw new Error("Invalid older message references");
      }
      if (match && !messageIds.has(match.messageId)) {
        retireMatch(threadId, match);
        histories.set(threadId, { anchor, originMatch, request, page: null, status: "match-unavailable" });
      } else {
        histories.set(threadId, {
          anchor, originMatch, request,
          page: { ...request, messages, nextBefore: data.nextBefore },
          status: messages.length ? "ready" : "empty",
        });
      }
    } catch (error) {
      if (!active || histories.get(threadId) !== pending) return;
      const unavailable = error?.code === "NOT_FOUND";
      if (unavailable && match) retireMatch(threadId, match);
      histories.set(threadId, {
        anchor, originMatch, request, page: unavailable ? null : pending.page,
        status: unavailable ? "unavailable" : "failed",
      });
    }
    onChange();
  }

  return {
    activate() { active = true; },
    get(threadId) { return histories.get(threadId); },
    getMatchVersion() { return matchVersion; },
    isMatchUnavailable,
    open(thread) {
      const anchor = olderMessagesAnchor(thread);
      if (anchor && !histories.has(thread.id)) return load(thread.id, anchor, anchor);
    },
    openMatch(thread) {
      const anchor = olderMessagesAnchor(thread);
      const match = thread.messageMatch;
      const current = histories.get(thread.id);
      const openingMatch = current?.status === "loading" && sameMatch(current.request.match, match);
      if (anchor && match?.before && !openingMatch && !isMatchUnavailable(thread)) {
        return load(thread.id, anchor, match.before, [], match);
      }
    },
    earlier(threadId) {
      const history = histories.get(threadId);
      const page = history?.page;
      if (history?.status === "ready" && page?.nextBefore) {
        return load(threadId, history.anchor, page.nextBefore, [...page.newerPages, page.before]);
      }
    },
    newer(threadId) {
      const history = histories.get(threadId);
      if (!history || history.status === "loading") return;
      const newerPages = history.page?.newerPages;
      if (newerPages?.length) {
        return load(threadId, history.anchor, newerPages.at(-1), newerPages.slice(0, -1));
      }
      retire(threadId);
      onChange();
    },
    retry(threadId) {
      const history = histories.get(threadId);
      if (!history || history.status === "loading"
        || sameMatch(unavailableMatches.get(threadId)?.match, history.request.match)) return;
      return load(threadId, history.anchor, history.request.before, history.request.newerPages, history.request.match);
    },
    syncThreads(threads, searchMatchVersion = matchVersion) {
      const available = new Map(threads.map((thread) => [thread.id, thread]));
      for (const [threadId, blocked] of unavailableMatches) {
        if (blocked.version > searchMatchVersion && sameMatch(blocked.match, available.get(threadId)?.messageMatch)) continue;
        if (sameMatch(blocked.match, histories.get(threadId)?.originMatch)) retire(threadId);
        unavailableMatches.delete(threadId);
      }
      for (const [threadId, history] of histories) {
        const thread = available.get(threadId);
        const match = history.originMatch;
        if (!thread || history.anchor !== olderMessagesAnchor(thread)
          || (match && !sameMatch(thread.messageMatch, match))) {
          retire(threadId);
        }
      }
    },
    applyModeration(threadId, messageId, hidden, reason, result) {
      const page = histories.get(threadId)?.page;
      const receipt = result?.data;
      if (!page || receipt?.threadId !== threadId || receipt.messageId !== messageId || receipt.messageHidden !== hidden) return;
      page.messages = page.messages.map((message) => message.id === messageId
        ? normalizeMessage({ ...message, hidden, hiddenReason: hidden ? reason : "" }) || message
        : message);
    },
    deactivate() {
      active = false;
      for (const [threadId, history] of histories) {
        if (!history.controller) continue;
        history.controller.abort();
        histories.set(threadId, { ...history, controller: null, status: "failed" });
      }
    },
    destroy() {
      active = false;
      for (const threadId of histories.keys()) retire(threadId);
      unavailableMatches.clear();
    },
  };
}
