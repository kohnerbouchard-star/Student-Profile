import {
  STOCK_EXCHANGE_CODES,
  getStockExchangeCalendar,
  isStockMarketOpenAt,
  stockMarketMinuteKey,
} from "../../backend/src/domains/stocks/calendars/stockMarketExchangeCalendar.ts";
import { isValidStockMarketTimeZone } from
  "../../backend/src/domains/stocks/calendars/stockMarketWindowConfig.ts";

// Offline prototype only. No scheduler import, clock, storage, or write capability.
const MINUTE = 60_000;
const MAX_LOOKBACK = 7 * 24 * 60;
const MAX_SCAN = 24 * 60;
const MAX_BATCH = 60;
const isMinute = (value) => Number.isSafeInteger(value) &&
  value >= 0 && value < 8_640_000_000_000_000 && value % MINUTE === 0;

function pause(reason, nextMinute = null) {
  return { status: "paused", reason, candidates: [], nextMinute, scanned: 0 };
}

/**
 * cursor.nextMinute is an independent, durable recovery watermark, not a tick index.
 * evidence is an externally qualified, uninterrupted eligibility interval using a
 * versioned timezone/calendar. This planner cannot attest to that provenance.
 * Every interval is [from, through); the currently forming minute is excluded.
 */
export function planStockMarketOutage({
  gameKey, exchangeCode, gameTimeZone, now, cursor, evidence,
  scanLimit = MAX_SCAN, batchLimit = MAX_BATCH,
}) {
  const through = Math.floor(now / MINUTE) * MINUTE;
  if (typeof gameKey !== "string" || !gameKey.trim() || !Number.isSafeInteger(now) ||
    !isMinute(through) || !STOCK_EXCHANGE_CODES.includes(exchangeCode) ||
    !isValidStockMarketTimeZone(gameTimeZone) ||
    !Number.isInteger(scanLimit) || scanLimit < 1 || scanLimit > MAX_SCAN ||
    !Number.isInteger(batchLimit) || batchLimit < 1 || batchLimit > MAX_BATCH) {
    throw new RangeError("Invalid recovery input or budget");
  }
  if (!cursor) return pause("no_history");
  if (!isMinute(cursor.nextMinute) || cursor.nextMinute > through) {
    return pause("invalid_watermark");
  }
  let minute = cursor.nextMinute;
  const calendar = getStockExchangeCalendar(exchangeCode);
  if (!calendar || cursor.gameKey !== gameKey || cursor.exchangeCode !== exchangeCode ||
    cursor.gameTimeZone !== gameTimeZone || cursor.calendarVersion !== calendar.calendarVersion ||
    typeof cursor.eligibilityEpoch !== "string" || !cursor.eligibilityEpoch.trim()) {
    return pause("history_scope_changed", minute);
  }
  if (through - minute > MAX_LOOKBACK * MINUTE) return pause("backlog_needs_review", minute);
  if (minute === through) return { status: "caught_up", candidates: [], nextMinute: minute, scanned: 0 };
  if (!evidence ||
    evidence.status !== "verified_outage_while_eligible" ||
    evidence.gameKey !== gameKey || evidence.exchangeCode !== exchangeCode ||
    evidence.eligibilityEpoch !== cursor.eligibilityEpoch ||
    evidence.gameTimeZone !== gameTimeZone || evidence.calendarVersion !== calendar.calendarVersion ||
    !isMinute(evidence.from) || !isMinute(evidence.through) ||
    evidence.from > minute || evidence.through !== through) {
    return pause("eligibility_not_proven", minute);
  }

  const candidates = [];
  let scanned = 0;
  for (; minute < through && scanned < scanLimit && candidates.length < batchLimit; minute += MINUTE) {
    scanned++;
    const at = new Date(minute);
    if (isStockMarketOpenAt(at, exchangeCode, gameTimeZone)) {
      const minuteKey = stockMarketMinuteKey(exchangeCode, at);
      candidates.push({
        minute,
        // Excludes calendar version and timezone so reruns cannot mint alternate identities.
        identity: JSON.stringify([gameKey, minuteKey]),
        nextMinuteOnCommit: minute + MINUTE,
      });
    }
  }
  return {
    status: minute === through ? "caught_up" : "more",
    scanned,
    nextMinute: minute,
    candidates,
  };
}
