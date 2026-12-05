import assert from "node:assert/strict";
import test from "node:test";
import { planStockMarketOutage as plan } from "./lib/stock-market-outage-plan.mjs";

const ms = Date.parse;
const min = 60_000;
const fgx = "FGX";
const tz = "America/New_York";
// Fri 16:58 EST through Mon 08:02 EDT, crossing spring-forward Sunday.
const start = ms("2026-03-06T21:58:00Z");
const end = ms("2026-03-09T12:02:00Z");
const scope = { gameKey: "offline-game", exchangeCode: fgx, gameTimeZone: tz, calendarVersion: "2026.1", eligibilityEpoch: "fixture-active-1" };
const cursor = { ...scope, nextMinute: start };
const evidence = { ...scope, status: "verified_outage_while_eligible", from: start, through: end };
const input = { gameKey: scope.gameKey, exchangeCode: fgx, gameTimeZone: tz, now: end, cursor, evidence };
const batch = (nextMinute, extra = {}) => plan({ ...input, cursor: { ...cursor, nextMinute }, ...extra });
const toIso = (list) => list.map((value) => new Date(value.minute).toISOString());

test("only open minutes survive the Friday-to-Monday outage across DST", () => {
  let p = start;
  const candidates = [];
  for (let i = 0; i < 10; i++) {
    const result = batch(p);
    assert.ok(result.scanned <= 1440);
    assert.ok(result.nextMinute > p);
    p = result.nextMinute;
    candidates.push(...result.candidates);
    if (result.status === "caught_up") break;
  }
  assert.equal(p, end);
  assert.deepEqual(toIso(candidates), [
    "2026-03-06T21:58:00.000Z", "2026-03-06T21:59:00.000Z",
    "2026-03-09T12:00:00.000Z", "2026-03-09T12:01:00.000Z",
  ]);
  assert.equal(new Set(candidates.map(x => x.identity)).size, 4);
});

test("weekend scan budget advances the cursor without producing bars", () => {
  const now = ms("2026-03-08T15:04:00Z");
  const at = now - 4 * min;
  const result = batch(at, { now, scanLimit: 3, evidence: { ...evidence, through: now } });
  assert.deepEqual(result, { status: "more", scanned: 3, nextMinute: at + 3 * min, candidates: [] });
});

test("batch cap and resume are strict; an uncommitted tail is proposed again", () => {
  const at = end - 2 * min;
  const first = batch(at, { batchLimit: 1 });
  assert.equal(first.status, "more");
  assert.equal(first.nextMinute, at + min);
  assert.deepEqual(batch(at, { batchLimit: 1 }), first);
  const result = batch(first.candidates[0].nextMinuteOnCommit);
  assert.deepEqual(toIso(result.candidates), ["2026-03-09T12:01:00.000Z"]);
  assert.notEqual(result.candidates[0].identity, first.candidates[0].identity);
  assert.equal(batch(result.nextMinute).candidates.length, 0);
});

test("partial commit/redelivery simulation uses one stable identity per game and exchange minute", () => {
  const at = end - 2 * min;
  const simulatedReceiptKeys = new Set();
  const initial = batch(at);
  simulatedReceiptKeys.add(initial.candidates[0].identity);
  const redelivery = batch(at);
  assert.deepEqual(redelivery.candidates, initial.candidates);
  for (const candidate of redelivery.candidates) simulatedReceiptKeys.add(candidate.identity);
  assert.equal(simulatedReceiptKeys.size, 2);
  const secondGame = "other-fixture";
  const other = batch(at, {
    gameKey: secondGame,
    cursor: { ...cursor, nextMinute: at, gameKey: secondGame },
    evidence: { ...evidence, gameKey: secondGame },
  });
  assert.notEqual(other.candidates[0].identity, initial.candidates[0].identity);
});

test("fresh games and insufficient, paused, or unlicensed history do not produce replay", () => {
  assert.equal(plan({ ...input, cursor: null }).reason, "no_history");
  for (const record of [null, { ...evidence, status: "paused" }, { ...evidence, status: "unlicensed" },
    { ...evidence, from: start + min }, { ...evidence, through: end - min }, { ...evidence, through: end + min },
    { ...evidence, eligibilityEpoch: "different-paused-then-resumed-epoch" },
    { ...evidence, gameKey: "other-fixture" }]) {
    assert.deepEqual(plan({ ...input, evidence: record }), {
      status: "paused", reason: "eligibility_not_proven", candidates: [], nextMinute: start, scanned: 0,
    });
  }
});

test("timezone or calendar changes and malformed/future cursors cannot reinterpret history", () => {
  assert.equal(plan({ ...input, gameTimeZone: "Asia/Seoul" }).reason, "history_scope_changed");
  assert.equal(plan({ ...input, cursor: { ...cursor, calendarVersion: "older" } }).reason, "history_scope_changed");
  assert.equal(batch(end + min).reason, "invalid_watermark");
  assert.equal(batch(start + 1).reason, "invalid_watermark");
  assert.throws(() => plan({ ...input, gameTimeZone: "not-a-zone" }), RangeError);
  assert.throws(() => plan({ ...input, exchangeCode: "toString" }), RangeError);
  assert.throws(() => plan({ ...input, scanLimit: 1441 }), RangeError);
  assert.throws(() => plan({ ...input, batchLimit: 61 }), RangeError);
});

test("long backlogs hold without scanning and the forming minute is never replayed", () => {
  assert.equal(batch(end - (7 * 1440 + 1) * min).reason, "backlog_needs_review");
  const result = batch(end - min, { now: end + 59_999 });
  assert.deepEqual(toIso(result.candidates), ["2026-03-09T12:01:00.000Z"]);
  assert.equal(result.nextMinute, end);
});

test("Asia/Seoul uses its local opening boundary, not New York or server time", () => {
  const gameTimeZone = "Asia/Seoul";
  const opening = ms("2026-03-09T08:00:00+09:00");
  const nextMinute = opening - min;
  const now = opening + min;
  const result = plan({
    ...input, gameTimeZone, now,
    cursor: { ...cursor, gameTimeZone, nextMinute },
    evidence: { ...evidence, gameTimeZone, from: nextMinute, through: now },
  });
  assert.deepEqual(toIso(result.candidates), ["2026-03-08T23:00:00.000Z"]);
});
