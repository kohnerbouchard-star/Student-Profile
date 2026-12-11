import { EdgeActivationError } from "../platform/supabase/edgeResponse.ts";

export const CHRONICLE_INTERNAL_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/giu;
const EXACT_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u;
const DELIVERY_REFERENCE = /^ndl_[0-9a-f]{32}$/u;

export function isChronicleDeliveryReference(value: unknown): value is string {
  return typeof value === "string" && DELIVERY_REFERENCE.test(value);
}

export function readChronicleTime(value: unknown): string | null {
  if (typeof value !== "string" || !EXACT_TIME.test(value)) return null;
  const millis = Date.parse(value);
  return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 23) === value.slice(0, 23)
    ? value
    : null;
}

export function readChronicleText(value: unknown, maxLength?: number): string | null {
  if (typeof value !== "string" || !value.trim() ||
      (maxLength !== undefined && Array.from(value).length > maxLength)) return null;
  return value.replace(CHRONICLE_INTERNAL_UUID, "[reference omitted]");
}

export function readChronicleLimit(params: URLSearchParams, keys: readonly string[]): number {
  for (const key of params.keys()) {
    if (!keys.includes(key) || params.getAll(key).length !== 1) throw invalidChroniclePage();
  }
  const limit = params.get("limit") ?? "12";
  if (!/^(?:[1-9]|[1-4]\d|50)$/u.test(limit)) throw invalidChroniclePage();
  return Number(limit);
}

export function encodeChronicleCursor(parts: readonly (string | number | boolean)[]): string {
  return btoa(JSON.stringify(parts)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

export function decodeChronicleCursor(value: string): readonly unknown[] {
  // Bulletin references carry the full 256-bit digest alongside the delivery and timestamp.
  if (!/^[a-zA-Z0-9_-]{1,192}$/u.test(value)) throw invalidChroniclePage();
  try {
    const tuple: unknown = JSON.parse(atob(value.replaceAll("-", "+").replaceAll("_", "/")));
    if (Array.isArray(tuple) && tuple.length === 3) return tuple;
  } catch {
    throw invalidChroniclePage();
  }
  throw invalidChroniclePage();
}

export function invalidChroniclePage(): EdgeActivationError {
  return new EdgeActivationError("invalid_story_chronicle_request", "The requested Story history page is invalid.", 400);
}

export interface ChronicleReceiptPosition {
  readonly recordedAt: string;
  readonly receiptId: string;
}

export interface ChronicleDeliveryDetailQuery {
  readonly limit: number;
  readonly deliveryRef: string;
  readonly before: ChronicleReceiptPosition | null;
}

export function readChronicleReceiptPosition(
  time: unknown,
  reference: unknown,
  receiptPattern: RegExp,
): ChronicleReceiptPosition | null {
  const recordedAt = readChronicleTime(time);
  return recordedAt && typeof reference === "string" && receiptPattern.test(reference)
    ? { recordedAt, receiptId: reference }
    : null;
}

export function readChronicleDeliveryDetailQuery(
  params: URLSearchParams,
  section: string,
  receiptPattern: RegExp,
): ChronicleDeliveryDetailQuery {
  const limit = readChronicleLimit(params, ["section", "delivery", "cursor", "limit"]);
  const deliveryRef = params.get("delivery");
  if (params.get("section") !== section || !isChronicleDeliveryReference(deliveryRef)) throw invalidChroniclePage();
  const cursor = params.get("cursor");
  if (cursor === null) return { limit, deliveryRef, before: null };

  const [time, receipt, cursorDelivery] = decodeChronicleCursor(cursor);
  const before = readChronicleReceiptPosition(time, receipt, receiptPattern);
  if (!before || cursorDelivery !== deliveryRef || encodeChronicleReceiptCursor(before, deliveryRef) !== cursor) {
    throw invalidChroniclePage();
  }
  return { limit, deliveryRef, before };
}

export function encodeChronicleReceiptCursor(position: ChronicleReceiptPosition, deliveryRef: string): string {
  return encodeChronicleCursor([position.recordedAt, position.receiptId, deliveryRef]);
}
