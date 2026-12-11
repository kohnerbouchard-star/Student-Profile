import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
import { readValidTimeZone } from "../../../platform/supabase/edgeTime.ts";
import {
  type ChronicleDeliveryDetailQuery,
  encodeChronicleReceiptCursor,
  readChronicleDeliveryDetailQuery,
  readChronicleReceiptPosition,
  readChronicleTime,
} from "../../../shared/chronicleRecordValues.ts";

const RECEIPT_REF = /^fxs_[0-9a-f]{32}$/u;
const FIXING_REF = /^fxf_[0-9a-f]{32}$/u;
const CURRENCY_CODE = /^[A-Z]{3}$/u;

interface StoryFxFixing {
  readonly publicId: string;
  readonly effectiveAt: string;
  readonly localDate: string;
  readonly timeZone: string;
}

interface StoryFxChronicleReceipt {
  readonly receiptId: string;
  readonly authorizedAt: string;
  readonly eligibleAt: string;
  readonly currencyCodes: readonly string[];
  readonly fixing: StoryFxFixing | null;
}

interface StoryFxChroniclePage {
  readonly ok: true;
  readonly fx: readonly StoryFxChronicleReceipt[];
  readonly nextCursor: string | null;
}

export function readStoryFxChronicleQuery(params: URLSearchParams): ChronicleDeliveryDetailQuery {
  return readChronicleDeliveryDetailQuery(params, "fx", RECEIPT_REF);
}

export function toStoryFxChroniclePage(
  rows: readonly unknown[],
  query: ChronicleDeliveryDetailQuery,
): StoryFxChroniclePage {
  if (rows.length > query.limit + 1) throw new Error("Invalid Story FX history page size.");
  const fx = rows.slice(0, query.limit).map(readReceipt);
  const last = fx.at(-1);
  return {
    ok: true,
    fx,
    nextCursor: last && rows.length > query.limit
      ? encodeChronicleReceiptCursor({ recordedAt: last.eligibleAt, receiptId: last.receiptId }, query.deliveryRef)
      : null,
  };
}

function readReceipt(row: unknown): StoryFxChronicleReceipt {
  if (!isRecord(row)) throw new Error("Invalid Story FX history row.");
  const position = readChronicleReceiptPosition(row.eligible_at, row.receipt_id, RECEIPT_REF);
  const authorizedAt = readChronicleTime(row.authorized_at);
  const currencyCodes = row.currency_codes;
  if (!position || !authorizedAt || !Array.isArray(currencyCodes) || currencyCodes.length === 0 ||
      !currencyCodes.every((code, index) => typeof code === "string" && CURRENCY_CODE.test(code) &&
          code !== "ECO" && (index === 0 || currencyCodes[index - 1] < code))) {
    throw new Error("Invalid Story FX authorization.");
  }
  const eligibleAt = position.recordedAt;
  const fixing = readFixing(row);
  if (fixing && (fixing.effectiveAt < authorizedAt || fixing.effectiveAt < eligibleAt)) {
    throw new Error("Invalid Story FX fixing time.");
  }
  return { receiptId: position.receiptId, authorizedAt, eligibleAt, currencyCodes, fixing };
}

function readFixing(row: Record<string, unknown>): StoryFxFixing | null {
  const { fixing_ref: publicId, fixing_local_date: localDate, fixing_time_zone: zone } = row;
  if (publicId === null && localDate === null && zone === null && row.fixing_effective_at === null) return null;
  const effectiveAt = readChronicleTime(row.fixing_effective_at);
  const timeZone = readValidTimeZone(zone, "");
  if (typeof publicId !== "string" || !FIXING_REF.test(publicId) || !effectiveAt ||
      typeof localDate !== "string" || !readChronicleTime(`${localDate}T00:00:00.000000Z`) ||
      !timeZone || timeZone !== zone) {
    throw new Error("Invalid Story FX fixing receipt.");
  }
  return { publicId, effectiveAt, localDate, timeZone };
}
