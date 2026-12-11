import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
import {
  decodeChronicleCursor,
  encodeChronicleCursor,
  invalidChroniclePage,
  isChronicleDeliveryReference,
  readChronicleLimit,
  readChronicleTime,
} from "../../../shared/chronicleRecordValues.ts";

const RECEIPT_REF = /^schc_[0-9a-f]{32}$/u;
const CASH_AMOUNT = /^-?(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/u;
const ZERO_AMOUNT = /^-?0(?:\.0+)?$/u;
const CURRENCY_CODE = /^[A-Z0-9]{3,16}$/u;

interface StoryCashPosition {
  readonly postedAt: string;
  readonly receiptId: string;
}

export interface StoryCashChronicleQuery {
  readonly limit: number;
  readonly deliveryRef: string;
  readonly before: StoryCashPosition | null;
}

export interface StoryCashChronicleEntry extends StoryCashPosition {
  readonly signedAmount: string;
  readonly currencyCode: string;
}

export interface StoryCashChroniclePage {
  readonly ok: true;
  readonly cash: readonly StoryCashChronicleEntry[];
  readonly nextCursor: string | null;
}

export function readStoryCashChronicleQuery(params: URLSearchParams): StoryCashChronicleQuery {
  const limit = readChronicleLimit(params, ["section", "delivery", "cursor", "limit"]);
  const deliveryRef = params.get("delivery");
  if (params.get("section") !== "cash" || !isChronicleDeliveryReference(deliveryRef)) throw invalidChroniclePage();
  const cursor = params.get("cursor");
  if (cursor === null) return { limit, deliveryRef, before: null };
  const [time, receipt, cursorDelivery] = decodeChronicleCursor(cursor);
  const before = readPosition(time, receipt);
  if (!before || cursorDelivery !== deliveryRef || encodePosition(before, deliveryRef) !== cursor) {
    throw invalidChroniclePage();
  }
  return { limit, deliveryRef, before };
}

export function toStoryCashChroniclePage(
  rows: readonly unknown[],
  query: StoryCashChronicleQuery,
): StoryCashChroniclePage {
  if (rows.length > query.limit + 1) throw new Error("Invalid Story cash history page size.");
  const cash = rows.slice(0, query.limit).map(readEntry);
  const last = cash.at(-1);
  return {
    ok: true,
    cash,
    nextCursor: last && rows.length > query.limit ? encodePosition(last, query.deliveryRef) : null,
  };
}

function readEntry(row: unknown): StoryCashChronicleEntry {
  if (!isRecord(row)) throw new Error("Invalid Story cash history row.");
  const position = readPosition(row.posted_at, row.receipt_id);
  const signedAmount = row.signed_amount;
  const currencyCode = row.currency_code;
  if (!position || typeof signedAmount !== "string" || !CASH_AMOUNT.test(signedAmount) || ZERO_AMOUNT.test(signedAmount) ||
      typeof currencyCode !== "string" || !CURRENCY_CODE.test(currencyCode)) {
    throw new Error("Invalid Story cash history row.");
  }
  return { ...position, signedAmount, currencyCode };
}

function readPosition(time: unknown, reference: unknown): StoryCashPosition | null {
  const postedAt = readChronicleTime(time);
  return postedAt && typeof reference === "string" && RECEIPT_REF.test(reference)
    ? { postedAt, receiptId: reference }
    : null;
}

function encodePosition(position: StoryCashPosition, deliveryRef: string): string {
  return encodeChronicleCursor([position.postedAt, position.receiptId, deliveryRef]);
}
