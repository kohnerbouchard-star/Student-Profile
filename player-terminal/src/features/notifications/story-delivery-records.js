import { parsePlayerInstant } from "../../core/date-time.js";

const DELIVERY_ID = /^ndl_[0-9a-f]{32}$/;
const NOTIFICATION_ID = /^ntf_[0-9a-f]{32}$/;
const ASSET_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/;
const DISPLAY_MODES = new Set(["modal_immediate", "modal_on_next_login"]);
const PRIORITIES = new Set(["critical", "major", "normal", "low"]);
const ACTION_TIMES = Object.freeze({ seen: "seenAt", dismissed: "dismissedAt", acknowledged: "acknowledgedAt" });
export const STORY_DELIVERY_BATCH_LIMIT = 10;
const ELIGIBILITY = new Set(["available", "expired", "prerequisite_pending"]);

export function storyResponseRestriction(status, code) {
  if (status !== 409) return "";
  if (code === "player_story_delivery_expired") return "expired";
  if (code === "player_story_delivery_prerequisite_pending") return "prerequisite_pending";
  return "";
}

function responseDeadline(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    || !Number.isFinite(parsePlayerInstant(value))) return null;
  const day = value.slice(0, 10);
  const calendar = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(calendar.getTime()) && calendar.toISOString().slice(0, 10) === day ? value : null;
}

function text(value, limit) {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function requiredIso(value) {
  const normalized = text(value, 80);
  return normalized && Number.isFinite(Date.parse(normalized)) ? normalized : "";
}

function optionalIso(value) {
  if (value === null || value === undefined || value === "") return "";
  return requiredIso(value);
}

function normalizeItem(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const deliveryId = text(item.deliveryId, 64).toLowerCase();
  const notificationId = text(item.notificationId, 64).toLowerCase();
  const content = item.content && typeof item.content === "object" && !Array.isArray(item.content) ? item.content : {};
  const videoAssetKey = text(content.videoAssetKey, 160).toLowerCase();
  const posterAssetKey = text(content.posterAssetKey, 160).toLowerCase();
  const displayMode = text(item.displayMode, 40).toLowerCase();
  const publishedAt = requiredIso(item.publishedAt);
  const deliveredAt = requiredIso(item.deliveredAt);
  if (
    !DELIVERY_ID.test(deliveryId) || !NOTIFICATION_ID.test(notificationId) ||
    !ASSET_KEY.test(videoAssetKey) || (posterAssetKey && !ASSET_KEY.test(posterAssetKey)) ||
    !DISPLAY_MODES.has(displayMode) || !publishedAt || !deliveredAt
  ) return null;
  const priority = text(item.priority, 32).toLowerCase();
  return Object.freeze({
    deliveryId,
    notificationId,
    category: "story",
    title: text(item.title, 180) || "Story briefing",
    summary: text(item.summary, 1200),
    priority: PRIORITIES.has(priority) ? priority : "normal",
    displayMode,
    publishedAt,
    deliveredAt,
    seenAt: optionalIso(item.seenAt),
    acknowledgedAt: optionalIso(item.acknowledgedAt),
    dismissedAt: optionalIso(item.dismissedAt),
    requiresAcknowledgement: item.requiresAcknowledgement === true,
    respondBy: responseDeadline(item.respondBy),
    content: Object.freeze({
      videoAssetKey,
      posterAssetKey: posterAssetKey || null,
      tone: text(content.tone, 64).toLowerCase() || null,
      act: Number.isSafeInteger(content.act) && content.act >= 0 && content.act <= 1000 ? content.act : null,
      sequence: Number.isSafeInteger(content.sequence) && content.sequence >= 0 && content.sequence <= 100000 ? content.sequence : null,
    }),
  });
}

export function normalizeStoryDeliveryList(body) {
  if (!body || typeof body !== "object" || Array.isArray(body) || !Array.isArray(body.items)) {
    throw new TypeError("Story delivery response is invalid.");
  }
  return Object.freeze(body.items.map(normalizeItem).filter(Boolean).slice(0, STORY_DELIVERY_BATCH_LIMIT));
}

function hasStorySequence({ content }) {
  return content.act !== null && content.sequence !== null;
}

function retainConfirmedState(previous, delivery) {
  if (!previous) return delivery;
  const seenAt = previous.seenAt || delivery.seenAt;
  const requiresAcknowledgement = previous.requiresAcknowledgement || delivery.requiresAcknowledgement;
  const respondBy = delivery.respondBy;
  if (seenAt === previous.seenAt && requiresAcknowledgement === previous.requiresAcknowledgement && respondBy === previous.respondBy) return previous;
  return Object.freeze({ ...previous, seenAt, requiresAcknowledgement, respondBy });
}

export function mergeStoryDeliveryQueue(queue, incoming, retired, allowNextLogin) {
  const pending = new Map(queue.map((delivery) => [delivery.deliveryId, delivery]));
  const retained = new Set(pending.keys());
  for (const delivery of incoming) {
    const { deliveryId, notificationId } = delivery;
    if (retired.has(deliveryId)) continue;
    const previous = pending.get(deliveryId);
    if (previous && previous.notificationId !== notificationId) continue;
    const terminal = Boolean(delivery.acknowledgedAt) !== Boolean(delivery.dismissedAt);
    if (terminal) {
      pending.delete(deliveryId);
      retained.delete(deliveryId);
      retired.add(deliveryId);
    } else if (!delivery.acknowledgedAt && !delivery.dismissedAt
      && (previous || allowNextLogin || delivery.displayMode === "modal_immediate")) {
      pending.set(deliveryId, retainConfirmedState(previous, delivery));
    }
  }
  // A numbered scene can precede another numbered scene without guessing where
  // an unnumbered notice belongs. The server still decides which rows are readable.
  const queued = [...pending.values()];
  const scenes = queued.filter(hasStorySequence).sort((left, right) =>
    left.content.act - right.content.act || left.content.sequence - right.content.sequence);
  let index = 0;
  // A partial read may omit a still-required briefing already waiting behind a review.
  // Keep admitted deliveries, using the same presentation order for open slots.
  let freeSlots = Math.max(0, STORY_DELIVERY_BATCH_LIMIT - retained.size);
  return queued.map((delivery) => hasStorySequence(delivery) ? scenes[index++] : delivery)
    .filter(({ deliveryId }) => {
      if (retained.has(deliveryId)) return true;
      if (freeSlots === 0) return false;
      freeSlots -= 1;
      return true;
    });
}

export function normalizeCommittedState(body, target, expectedAction) {
  const delivery = body?.delivery;
  const action = text(body?.action, 32).toLowerCase();
  const deliveryId = text(delivery?.deliveryId, 64).toLowerCase();
  if (body?.ok !== true || action !== expectedAction || deliveryId !== target.deliveryId
    || delivery.notificationId !== target.notificationId) {
    throw new TypeError("Story delivery state response is invalid.");
  }
  const state = {
    seenAt: optionalIso(delivery.seenAt),
    dismissedAt: optionalIso(delivery.dismissedAt),
    acknowledgedAt: optionalIso(delivery.acknowledgedAt),
  };
  if (!state[ACTION_TIMES[action]] || (state.dismissedAt && state.acknowledgedAt)) {
    throw new TypeError("Story delivery response does not confirm the requested action.");
  }
  return Object.freeze(state);
}

export function recordedResponse(items, target) {
  const matches = items.filter((item) => item?.deliveryId === target.deliveryId && item.notificationId === target.notificationId);
  if (matches.length !== 1) return "";
  const acknowledged = Boolean(optionalIso(matches[0].acknowledgedAt));
  const dismissed = Boolean(optionalIso(matches[0].dismissedAt));
  if (acknowledged === dismissed) return "";
  return acknowledged ? "acknowledged" : "dismissed";
}

export function readExactStoryStatus(body, target) {
  const delivery = body?.delivery;
  if (body?.ok !== true || delivery?.deliveryId !== target.deliveryId || delivery.notificationId !== target.notificationId) return null;
  const terminalStamps = [delivery.acknowledgedAt, delivery.dismissedAt].filter((value) => value != null);
  if (terminalStamps.length > 1 || terminalStamps.some((value) => !requiredIso(value))) return null;
  const response = recordedResponse([delivery], target);
  return {
    response,
    seenAt: optionalIso(delivery.seenAt),
    eligibility: ELIGIBILITY.has(delivery.eligibility) ? delivery.eligibility : "",
  };
}
