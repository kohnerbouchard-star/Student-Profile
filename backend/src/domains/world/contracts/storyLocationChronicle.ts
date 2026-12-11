import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
import {
  type ChronicleDeliveryDetailQuery,
  encodeChronicleReceiptCursor,
  readChronicleDeliveryDetailQuery,
  readChronicleReceiptPosition,
  readChronicleText,
} from "../../../shared/chronicleRecordValues.ts";
import type { WorldLocationState } from "./worldRuntimeContracts.ts";

const RECEIPT_REF = /^wlc_[0-9a-f]{32}$/u;
const LOCATION_ID = /^loc_[a-z0-9_]+$/u;
const AVAILABILITIES = ["normal", "shortage", "conflict", "closed"] as const;
const EFFECT_STATES = ["current", "superseded", "unknown"] as const;

interface StoryLocationChronicleEntry {
  readonly receiptId: string;
  readonly locationId: string;
  readonly locationName: string | null;
  readonly appliedAvailability: WorldLocationState["availability"];
  readonly appliedAt: string;
  readonly effectState: typeof EFFECT_STATES[number];
}

interface StoryLocationChroniclePage {
  readonly ok: true;
  readonly locations: readonly StoryLocationChronicleEntry[];
  readonly nextCursor: string | null;
}

export function readStoryLocationChronicleQuery(params: URLSearchParams): ChronicleDeliveryDetailQuery {
  return readChronicleDeliveryDetailQuery(params, "locations", RECEIPT_REF);
}

export function toStoryLocationChroniclePage(
  rows: readonly unknown[],
  query: ChronicleDeliveryDetailQuery,
): StoryLocationChroniclePage {
  if (rows.length > query.limit + 1) throw new Error("Invalid Story location history page size.");
  const locations = rows.slice(0, query.limit).map(readEntry);
  const last = locations.at(-1);
  return {
    ok: true,
    locations,
    nextCursor: last && rows.length > query.limit
      ? encodeChronicleReceiptCursor({ recordedAt: last.appliedAt, receiptId: last.receiptId }, query.deliveryRef)
      : null,
  };
}

function readEntry(row: unknown): StoryLocationChronicleEntry {
  if (!isRecord(row)) throw new Error("Invalid Story location history row.");
  const position = readChronicleReceiptPosition(row.applied_at, row.receipt_id, RECEIPT_REF);
  const { public_location_id: locationId, applied_availability: availability, effect_state: effectState } = row;
  if (!position || typeof locationId !== "string" || !LOCATION_ID.test(locationId) ||
      !isOneOf(availability, AVAILABILITIES) || !isOneOf(effectState, EFFECT_STATES)) {
    throw new Error("Invalid Story location history row.");
  }
  return {
    receiptId: position.receiptId,
    locationId,
    locationName: readChronicleText(row.location_name, 180)?.trim() || null,
    appliedAvailability: availability,
    appliedAt: position.recordedAt,
    effectState,
  };
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return allowed.some((entry) => entry === value);
}
