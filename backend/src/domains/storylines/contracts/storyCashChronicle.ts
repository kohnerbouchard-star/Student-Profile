import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
import {
  type ChronicleDeliveryDetailQuery,
  encodeChronicleReceiptCursor,
  readChronicleDeliveryDetailQuery,
  readChronicleReceiptPosition,
} from "../../../shared/chronicleRecordValues.ts";

const RECEIPT_REF = /^schc_[0-9a-f]{32}$/u;
const CASH_AMOUNT = /^-?(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/u;
const ZERO_AMOUNT = /^-?0(?:\.0+)?$/u;
const CURRENCY_CODE = /^[A-Z0-9]{3,16}$/u;

export interface StoryCashChronicleEntry {
  readonly postedAt: string;
  readonly receiptId: string;
  readonly signedAmount: string;
  readonly currencyCode: string;
}

export interface StoryCashChroniclePage {
  readonly ok: true;
  readonly cash: readonly StoryCashChronicleEntry[];
  readonly nextCursor: string | null;
}

export function readStoryCashChronicleQuery(params: URLSearchParams): ChronicleDeliveryDetailQuery {
  return readChronicleDeliveryDetailQuery(params, "cash", RECEIPT_REF);
}

export function toStoryCashChroniclePage(
  rows: readonly unknown[],
  query: ChronicleDeliveryDetailQuery,
): StoryCashChroniclePage {
  if (rows.length > query.limit + 1) throw new Error("Invalid Story cash history page size.");
  const cash = rows.slice(0, query.limit).map(readEntry);
  const last = cash.at(-1);
  return {
    ok: true,
    cash,
    nextCursor: last && rows.length > query.limit
      ? encodeChronicleReceiptCursor({ recordedAt: last.postedAt, receiptId: last.receiptId }, query.deliveryRef)
      : null,
  };
}

function readEntry(row: unknown): StoryCashChronicleEntry {
  if (!isRecord(row)) throw new Error("Invalid Story cash history row.");
  const position = readChronicleReceiptPosition(row.posted_at, row.receipt_id, RECEIPT_REF);
  const signedAmount = row.signed_amount;
  const currencyCode = row.currency_code;
  if (!position || typeof signedAmount !== "string" || !CASH_AMOUNT.test(signedAmount) || ZERO_AMOUNT.test(signedAmount) ||
      typeof currencyCode !== "string" || !CURRENCY_CODE.test(currencyCode)) {
    throw new Error("Invalid Story cash history row.");
  }
  return { postedAt: position.recordedAt, receiptId: position.receiptId, signedAmount, currencyCode };
}
