import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
import {
  decodeChronicleCursor,
  encodeChronicleCursor,
  invalidChroniclePage,
  readChronicleLimit,
  readChronicleText,
  readChronicleTime,
} from "../../../shared/chronicleRecordValues.ts";

const DELIVERY_REF = /^ndl_[0-9a-f]{32}$/u;

interface StoryDeliveryChroniclePosition {
  readonly deliveredAt: string;
  readonly deliveryId: string;
}

export interface StoryDeliveryChronicleQuery {
  readonly limit: number;
  readonly requiredOnly: boolean;
  readonly before: StoryDeliveryChroniclePosition | null;
}

export interface StoryDeliveryChronicleEntry extends StoryDeliveryChroniclePosition {
  readonly title: string;
  readonly summary: string;
  readonly seenAt: string | null;
  readonly acknowledgedAt: string | null;
  readonly dismissedAt: string | null;
  readonly requiresAcknowledgement: boolean;
  readonly awaitingAcknowledgement: boolean;
}

export interface StoryDeliveryChroniclePage {
  readonly ok: true;
  readonly deliveries: readonly StoryDeliveryChronicleEntry[];
  readonly nextCursor: string | null;
}

export function readStoryDeliveryChronicleQuery(params: URLSearchParams): StoryDeliveryChronicleQuery {
  const limit = readChronicleLimit(params, ["section", "filter", "limit", "cursor"]);
  const filter = params.get("filter") ?? "all";
  if (params.get("section") !== "deliveries" || (filter !== "all" && filter !== "required")) throw invalidChroniclePage();
  const requiredOnly = filter === "required";
  const cursor = params.get("cursor");
  if (cursor === null) return { limit, requiredOnly, before: null };

  const [time, reference, cursorFilter] = decodeChronicleCursor(cursor);
  const before = parsePosition(time, reference);
  if (!before || cursorFilter !== requiredOnly || encodePosition(before, requiredOnly) !== cursor) throw invalidChroniclePage();
  return { limit, requiredOnly, before };
}

export function toStoryDeliveryChroniclePage(
  rows: readonly unknown[],
  query: StoryDeliveryChronicleQuery,
): StoryDeliveryChroniclePage {
  if (rows.length > query.limit + 1) throw new Error("Invalid Story delivery history page size.");
  const deliveries = rows.slice(0, query.limit).map((row) => readEntry(row, query.requiredOnly));
  const last = deliveries.at(-1);
  return {
    ok: true,
    deliveries,
    nextCursor: last && rows.length > query.limit ? encodePosition(last, query.requiredOnly) : null,
  };
}

function readEntry(row: unknown, requiredOnly: boolean): StoryDeliveryChronicleEntry {
  if (!isRecord(row)) throw new Error("Invalid Story delivery history row.");
  const position = parsePosition(row.delivered_at, row.delivery_ref);
  const title = readChronicleText(row.title, 180);
  const summary = readChronicleText(row.summary, 1_200);
  const seenAt = readOptionalTime(row.seen_at);
  const acknowledgedAt = readOptionalTime(row.acknowledged_at);
  const dismissedAt = readOptionalTime(row.dismissed_at);
  const requiresAcknowledgement = row.requires_acknowledgement;
  const awaitingAcknowledgement = row.awaiting_acknowledgement;
  if (!position || !title || !summary || typeof requiresAcknowledgement !== "boolean" ||
      typeof awaitingAcknowledgement !== "boolean" || (requiredOnly && !awaitingAcknowledgement) ||
      (awaitingAcknowledgement && (!requiresAcknowledgement || acknowledgedAt !== null || dismissedAt !== null))) {
    throw new Error("Invalid Story delivery history row.");
  }

  return { ...position, title, summary, seenAt, acknowledgedAt, dismissedAt, requiresAcknowledgement, awaitingAcknowledgement };
}

function readOptionalTime(value: unknown): string | null {
  if (value === null) return null;
  const time = readChronicleTime(value);
  if (time === null) throw new Error("Invalid Story delivery history time.");
  return time;
}

function parsePosition(time: unknown, reference: unknown): StoryDeliveryChroniclePosition | null {
  const deliveredAt = readChronicleTime(time);
  return deliveredAt && typeof reference === "string" && DELIVERY_REF.test(reference)
    ? { deliveredAt, deliveryId: reference }
    : null;
}

function encodePosition(position: StoryDeliveryChroniclePosition, requiredOnly: boolean): string {
  return encodeChronicleCursor([position.deliveredAt, position.deliveryId, requiredOnly]);
}
