import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
import {
  type ChronicleDeliveryDetailQuery,
  encodeChronicleReceiptCursor,
  readChronicleDeliveryDetailQuery,
  readChronicleReceiptPosition,
  readChronicleText,
} from "../../../shared/chronicleRecordValues.ts";
import { MARKET_BULLETIN_REFERENCE } from "../../../shared/marketBulletinReference.ts";

interface StoryMarketBulletin {
  readonly receiptId: string;
  readonly headline: string;
  readonly explanation: string;
  readonly postedAt: string;
}

export function readStoryMarketBulletinChronicleQuery(params: URLSearchParams): ChronicleDeliveryDetailQuery {
  return readChronicleDeliveryDetailQuery(params, "bulletins", MARKET_BULLETIN_REFERENCE);
}

export function toStoryMarketBulletinChroniclePage(rows: readonly unknown[], query: ChronicleDeliveryDetailQuery) {
  if (rows.length > query.limit + 1) throw new Error("Invalid Story Market bulletin history page size.");
  const bulletins = rows.slice(0, query.limit).map(readBulletin);
  const last = bulletins.at(-1);
  return {
    ok: true as const,
    bulletins,
    nextCursor: last && rows.length > query.limit
      ? encodeChronicleReceiptCursor({ recordedAt: last.postedAt, receiptId: last.receiptId }, query.deliveryRef)
      : null,
  };
}

function readBulletin(row: unknown): StoryMarketBulletin {
  if (!isRecord(row)) throw new Error("Invalid Story Market bulletin row.");
  const position = readChronicleReceiptPosition(row.posted_at, row.receipt_id, MARKET_BULLETIN_REFERENCE);
  const headline = readChronicleText(row.headline)?.trim();
  const explanation = readChronicleText(row.explanation)?.trim();
  if (!position || !headline || !explanation) throw new Error("Invalid Story Market bulletin.");
  return { receiptId: position.receiptId, headline, explanation, postedAt: position.recordedAt };
}
