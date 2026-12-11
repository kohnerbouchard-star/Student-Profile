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

export function readChronicleText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string" || !value.trim() || Array.from(value).length > maxLength) return null;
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
  if (!/^[a-zA-Z0-9_-]{1,175}$/u.test(value)) throw invalidChroniclePage();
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
