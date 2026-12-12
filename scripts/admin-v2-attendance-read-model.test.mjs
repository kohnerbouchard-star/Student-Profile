import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { formatAdminDateTime } from "../admin/v2/src/core/date-time.js";
import {
  createAttendanceController,
  normalizeAttendanceReadModel,
} from "../admin/v2/src/routes/attendance/AttendanceController.js";
import { normalizeAttendancePayload, safeScanOutcome } from "../admin/v2/src/routes/attendance/AttendanceReadModel.js";

const PLAYER_A = "20000000-0000-4000-8000-000000000001";
const PLAYER_B = "20000000-0000-4000-8000-000000000002";
const GAME = "10000000-0000-4000-8000-000000000001";
const DATE = "2026-11-13";
const payload = (daily = {}, enhanced = {}) => ({ daily: { attendanceDate: DATE, ...daily }, enhanced });

test("Attendance keeps the reviewed date separate from the display fallback", () => {
  assert.equal(normalizeAttendancePayload(payload()).reviewedDate, DATE);
  assert.equal(normalizeAttendancePayload(payload({ attendanceDate: undefined }, { attendanceDate: "2028-02-29" })).reviewedDate,
    "2028-02-29");
  for (const attendanceDate of [undefined, "2026-02-30", "2026-13-11"]) {
    const { model, reviewedDate } = normalizeAttendancePayload(payload({ attendanceDate }));
    assert.equal(reviewedDate, "");
    assert.match(model.attendanceDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.notEqual(model.attendanceDate, attendanceDate);
  }
});

function controllerHarness(readAttendance) {
  const calls = [];
  const timers = new Map();
  let timerId = 0;
  const api = {
    readAttendance,
    cancelAttendanceRequest: () => false,
    scanAttendance: async (request) => { calls.push(["scan", request]); return {}; },
    correctAttendance: async (request) => { calls.push(["correct", request]); return {}; },
    saveAttendanceNote: async (request) => { calls.push(["note", request]); return {}; },
    adjustAttendanceReward: async (request) => { calls.push(["reward", request]); return {}; },
    setAttendanceLock: async (request) => { calls.push(["lock", request]); return {}; },
  };
  const controller = createAttendanceController({
    api, selectedGameId: GAME, hasPermission: () => true,
    cryptoObject: { randomUUID: () => "30000000-0000-4000-8000-000000000001" },
    setTimeoutImpl: (callback, delay) => { timers.set(++timerId, { callback, delay }); return timerId; },
    clearTimeoutImpl: (id) => timers.delete(id),
  });
  return { controller, api, calls, timers };
}

test("Canceling a roster retry after failure leaves the last loaded attendance stale", async () => {
  const pending = Promise.withResolvers();
  let reads = 0;
  const roster = payload({ attendanceRows: [{ player: { id: PLAYER_A, displayName: "Sample Student" }, status: "present" }] });
  const { controller, api } = controllerHarness(() => {
    reads += 1;
    if (reads === 1) return roster;
    if (reads === 2) throw new Error("Fixture read failed");
    return pending.promise;
  });
  await controller.load();
  const failed = await controller.load();
  assert.equal(failed.status, "stale");
  const retry = controller.load();
  api.cancelAttendanceRequest = () => true;
  controller.deactivate();
  pending.resolve(roster);
  await retry;
  const returned = controller.getState();
  assert.equal(returned.status, "stale");
  assert.strictEqual(returned.data, failed.data);
  assert.strictEqual(returned.error, failed.error);
  controller.destroy();
});

test("Attendance projection preserves payload precedence, aliases and frozen safe display fields", () => {
  const result = payload({
    records: [{ player: { id: PLAYER_A, display_name: " 가나 ", roster_label: " A 1 ", status: "ACTIVE" },
      attendanceStatus: "LATE", clocked_in_at: "2026-11-13T09:00:00+09:00", corrected_at: "invalid",
      source: " STAFF ", note: `private ${PLAYER_B}` }],
    attendanceRows: [{ displayName: "ignored" }],
    missingPlayers: [{ playerId: PLAYER_B, displayName: "Same", rosterLabel: "A 1" }],
    timezone: "Asia/Seoul", generatedAt: "2026-11-13T10:00:00+09:00",
    summary: { presentCount: "4", missingCount: "bad", activePlayerCount: 99 },
    attendanceLock: { reason: "daily ignored" },
  }, { attendanceRows: [{ displayName: "also ignored" }], attendanceLocked: true,
    attendanceLock: { reason: " Closed ", locked_at: "2026-11-13T10:00:00+09:00" } });
  const original = structuredClone(result);
  const model = normalizeAttendanceReadModel(result);
  assert.equal(model.rows.length, 2);
  assert.deepEqual(model.rows[0], { rowKey: "record-a-1-1", displayName: "가나", rosterLabel: "A 1",
    playerStatus: "active", attendanceStatus: "late", clockedInAt: "2026-11-13T00:00:00.000Z",
    source: "staff", note: "", correctedAt: "", isMissing: false });
  assert.equal(model.rows[1].rowKey, "missing-a-1-1");
  assert.equal(model.rows[1].attendanceStatus, "missing");
  assert.deepEqual(model.summary, { presentCount: 4, lateCount: 1, absentCount: 0, excusedCount: 0, missingCount: 1, activePlayerCount: 99 });
  assert.deepEqual(model.lock, { locked: true, reason: "Closed", lockedAt: "2026-11-13T01:00:00.000Z", unlockedAt: "" });
  assert.equal(model.generatedAt, "2026-11-13T01:00:00.000Z");
  for (const value of [model, model.rows, ...model.rows, model.summary, model.lock]) assert.ok(Object.isFrozen(value));
  assert.deepEqual(result, original);
  assert.equal(JSON.stringify(model).includes(PLAYER_A), false);
  assert.equal(JSON.stringify(model).includes(PLAYER_B), false);
});

test("Attendance projection caps each list, filters invalid rows and preserves indexed duplicate keys", () => {
  const records = [null, [], ...Array.from({ length: 2_001 }, () => ({ displayName: "Duplicate", status: "invalid" }))];
  const model = normalizeAttendanceReadModel(payload({ records, missingPlayers: Array.from({ length: 2_001 }, () => ({ displayName: "Duplicate" })) }));
  assert.equal(model.rows.length, 3_998);
  assert.equal(model.rows[0].rowKey, "record-duplicate-3");
  assert.equal(model.rows[0].attendanceStatus, "absent");
  assert.equal(model.rows.at(-1).rowKey, "missing-duplicate-2000");
  assert.equal(new Set(model.rows.map((row) => row.rowKey)).size, 3_998);
  assert.equal(model.summary.absentCount, 1_998);
  assert.equal(model.summary.missingCount, 2_000);
});

test("Attendance retains the UTC scan instant and validates the authoritative class or scanner zone", () => {
  const model = normalizeAttendanceReadModel({
    daily: { attendanceDate: "invalid", timezone: "invalid/class-zone" },
    enhanced: {
      attendanceDate: "2026-11-10", timezone: "America/New_York",
      attendanceRows: [{ displayName: "Student", scannedAt: "2026-11-09T17:00:15-08:00" }],
    },
  });
  assert.equal(model.attendanceDate, "2026-11-10");
  assert.equal(model.timezone, "America/New_York");
  assert.equal(model.rows[0].clockedInAt, "2026-11-10T01:00:15.000Z");
  assert.equal(normalizeAttendanceReadModel({ daily: { timezone: "invalid/class-zone" } }).timezone, null);
  const result = { attendance: { clockedInAt: model.rows[0].clockedInAt, timezone: "America/Los_Angeles" } };
  assert.equal(safeScanOutcome(result).recordedAt,
    formatAdminDateTime(model.rows[0].clockedInAt, { timeZone: "America/Los_Angeles", seconds: true }));
  result.attendance.timezone = "invalid/scanner-zone";
  assert.equal(safeScanOutcome(result).recordedAt,
    formatAdminDateTime(model.rows[0].clockedInAt, { timeZone: "UTC", seconds: true }));
  result.attendance.clockedInAt = "2026-11-10T01:00:15";
  assert.equal(safeScanOutcome(result).recordedAt, "");
});

test("Attendance controller exposes safe projections across sequential loads and clears timers on destroy", async () => {
  let next = payload({ records: [{ playerId: PLAYER_A, displayName: "Student A" }] });
  const h = controllerHarness(async () => next);
  await h.controller.load();
  const model = h.controller.getState().data;
  assert.equal(JSON.stringify(model).includes(PLAYER_A), false);
  const row = model.rows[0].rowKey;
  assert.ok(h.controller.getState().hasResolved);
  next = payload({ records: [{ playerId: PLAYER_B, displayName: "Student B" }] });
  await h.controller.load();
  assert.notEqual(h.controller.getState().data.rows[0].rowKey, row);
  assert.equal(JSON.stringify(h.controller.getState()).includes(PLAYER_B), false);
  h.controller.destroy();
  assert.equal(h.timers.size, 0);
  assert.deepEqual(h.calls, []);
});

test("Attendance roster retains a six-place UTC clock after applying a source offset", () => {
  const model = normalizeAttendanceReadModel(payload({ records: [{
    playerId: PLAYER_A, displayName: "Synthetic Student", status: "present",
    clockedInAt: "2026-11-10T10:00:05.683248+09:00",
  }] }));
  assert.equal(model.rows[0].clockedInAt, "2026-11-10T01:00:05.683248Z");
});

test("Attendance durable receipt accepts a recorded duplicate with explicitly absent time and zero reward", () => {
  const attendance = { attendanceDate: DATE, status: "excused", wasCreated: false, timezone: "Asia/Seoul", clockedInAt: null };
  const reward = { amount: 0, currencyCode: "ECO" };
  const scope = { gameId: GAME, durable: true, receiptOnly: true };
  const received = { player: { displayName: "Synthetic Student" }, attendance, reward };
  const result = safeScanOutcome(received, scope);
  assert.equal(result.created, false);
  assert.equal(result.recordedAt, "");
  assert.equal(result.rewardText, "0 ECO");
  assert.throws(() => safeScanOutcome({ ...received, reward: { ...reward, amount: 1 } }, scope));
  assert.throws(() => safeScanOutcome({ ...received, attendance: { ...attendance, attendanceDate: "2026-02-30" } }, scope));
  assert.throws(() => safeScanOutcome({ ...received, attendance: { ...attendance, wasCreated: true, status: "present" } }, scope));
  assert.doesNotThrow(() => safeScanOutcome({ ...received, attendance: { ...attendance, wasCreated: true, status: "present",
    clockedInAt: "2026-11-13T10:00:15.683248+09:00" }, reward: { ...reward, amount: 1.25 } },
  { gameId: GAME, expectedAttendanceDate: DATE, durable: true }));
});

test("Attendance extraction retains complete normalization and controller function bodies", async () => {
  const expected = JSON.parse(readFileSync("scripts/fixtures/admin-attendance-controller-function-hashes.json", "utf8"));
  const actual = {};
  for (const file of ["AttendanceController.js", "AttendanceScanController.js", "AttendanceReadModel.js"]) {
    const source = readFileSync(`admin/v2/src/routes/attendance/${file}`, "utf8");
    for (const match of source.matchAll(/^(?:export )?function (\w+)\(/gm)) {
      const end = match.index + source.slice(match.index).match(/^}$/m).index + 1;
      assert.equal(actual[match[1]], undefined, `Duplicate ${match[1]}`);
      actual[match[1]] = createHash("sha256").update(source.slice(match.index, end).replace(/^export /, "")).digest("hex");
    }
  }
  assert.deepEqual(actual, expected);
  assert.deepEqual(Object.keys(await import("../admin/v2/src/routes/attendance/AttendanceController.js")),
    ["createAttendanceController", "normalizeAttendanceReadModel"]);
});
