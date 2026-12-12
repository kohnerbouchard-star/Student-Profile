const CANONICAL_ITEM_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/u;
const INTERNAL_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;

export type InventoryAcquisitionCoverage = "retained" | "bounded" | "unavailable";

export function isInventoryAcquisitionItemKey(value: unknown): value is string {
  return typeof value === "string" && CANONICAL_ITEM_KEY.test(value) && !INTERNAL_ID.test(value);
}
