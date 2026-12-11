import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
import {
  type ChronicleDeliveryDetailQuery,
  encodeChronicleReceiptCursor,
  readChronicleDeliveryDetailQuery,
  readChronicleReceiptPosition,
  readChronicleText,
} from "../../../shared/chronicleRecordValues.ts";
import type { WorldRouteState } from "./worldRuntimeContracts.ts";

const RECEIPT_REF = /^wrc_[0-9a-f]{32}$/u;
const ROUTE_ID = /^rte_[a-z0-9_]+$/u;
const LOCATION_ID = /^loc_[a-z0-9_]+$/u;
const ROUTE_STATUSES = ["open", "restricted", "closed"] as const;
const ROUTE_REASONS = ["normal", "shortage", "meridian_disruption", "war", "recovery"] as const;
const EFFECT_STATES = ["current", "superseded", "unknown"] as const;

export interface StoryRouteChronicleEntry {
  readonly receiptId: string;
  readonly routeId: string;
  readonly fromLocationId: string;
  readonly toLocationId: string;
  readonly fromLocationName: string | null;
  readonly toLocationName: string | null;
  readonly appliedStatus: WorldRouteState["status"];
  readonly reason: WorldRouteState["reason"];
  readonly costMultiplierBasisPoints: number;
  readonly durationMultiplierBasisPoints: number;
  readonly appliedAt: string;
  readonly effectState: typeof EFFECT_STATES[number];
}

export interface StoryRouteChroniclePage {
  readonly ok: true;
  readonly routes: readonly StoryRouteChronicleEntry[];
  readonly nextCursor: string | null;
}

export function readStoryRouteChronicleQuery(params: URLSearchParams): ChronicleDeliveryDetailQuery {
  return readChronicleDeliveryDetailQuery(params, "routes", RECEIPT_REF);
}

export function toStoryRouteChroniclePage(
  rows: readonly unknown[],
  query: ChronicleDeliveryDetailQuery,
): StoryRouteChroniclePage {
  if (rows.length > query.limit + 1) throw new Error("Invalid Story route history page size.");
  const routes = rows.slice(0, query.limit).map(readEntry);
  const last = routes.at(-1);
  return {
    ok: true,
    routes,
    nextCursor: last && rows.length > query.limit
      ? encodeChronicleReceiptCursor({ recordedAt: last.appliedAt, receiptId: last.receiptId }, query.deliveryRef)
      : null,
  };
}

function readEntry(row: unknown): StoryRouteChronicleEntry {
  if (!isRecord(row)) throw new Error("Invalid Story route history row.");
  const position = readChronicleReceiptPosition(row.applied_at, row.receipt_id, RECEIPT_REF);
  const {
    public_route_id: routeId,
    from_location_id: fromLocationId,
    to_location_id: toLocationId,
    applied_status: appliedStatus,
    reason,
    cost_multiplier_basis_points: costMultiplierBasisPoints,
    duration_multiplier_basis_points: durationMultiplierBasisPoints,
    effect_state: effectState,
  } = row;
  if (!position || !matchesId(routeId, ROUTE_ID) ||
      !matchesId(fromLocationId, LOCATION_ID) || !matchesId(toLocationId, LOCATION_ID) || fromLocationId === toLocationId ||
      !isOneOf(appliedStatus, ROUTE_STATUSES) || !isOneOf(reason, ROUTE_REASONS) || !isOneOf(effectState, EFFECT_STATES) ||
      !isMultiplier(costMultiplierBasisPoints) || !isMultiplier(durationMultiplierBasisPoints)) {
    throw new Error("Invalid Story route history row.");
  }
  return {
    receiptId: position.receiptId,
    routeId,
    fromLocationId,
    toLocationId,
    fromLocationName: readChronicleText(row.from_location_name, 180)?.trim() || null,
    toLocationName: readChronicleText(row.to_location_name, 180)?.trim() || null,
    appliedStatus,
    reason,
    costMultiplierBasisPoints,
    durationMultiplierBasisPoints,
    appliedAt: position.recordedAt,
    effectState,
  };
}

function matchesId(value: unknown, pattern: RegExp): value is string {
  return typeof value === "string" && pattern.test(value);
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && allowed.some((entry) => entry === value);
}

function isMultiplier(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1000 && value <= 50000;
}
