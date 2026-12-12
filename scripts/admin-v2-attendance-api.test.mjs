import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./admin-v2-attendance-route.test.mjs";
import "./admin-v2-attendance-read-model.test.mjs";
import { createAttendanceRouteHarness } from "./fixtures/admin-attendance-route-harness.mjs";

import { createAttendanceScanJournal } from "../admin/v2/src/routes/attendance/AttendanceScanJournal.js";
import { createAttendanceApi } from "../admin/v2/src/routes/attendance/AttendanceApi.js";
import {
  createAttendanceController,
  normalizeAttendanceReadModel,
} from "../admin/v2/src/routes/attendance/AttendanceController.js";

const GAME_ID = "10000000-0000-4000-8000-000000000001";
const PLAYER_ID = "20000000-0000-4000-8000-000000000002";
const RECORD_ID = "30000000-0000-4000-8000-000000000003";

function jsonResponse(payload, init = {}) {
  return new Response(JSON.stringify(payload), {
    status: init.status || 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(init.headers || {}),
    },
  });
}

function today(overrides = {}) {
  return {
    attendanceDate: "2026-08-07",
    timezone: "Asia/Seoul",
    attendanceRows: [{
      id: RECORD_ID,
      playerId: PLAYER_ID,
      displayName: "김민서 Very Long Korean Player Name That Must Wrap Safely",
      rosterLabel: "A-01",
      status: "present",
      clockedInAt: "2026-08-07T07:20:00.000Z",
      source: "scanner",
      note: null,
      player: {
        id: PLAYER_ID,
        displayName: "김민서 Very Long Korean Player Name That Must Wrap Safely",
        rosterLabel: "A-01",
        status: "active",
      },
    }, {
      id: `missing:40000000-0000-4000-8000-000000000004:2026-08-07`,
      playerId: "40000000-0000-4000-8000-000000000004",
      displayName: "박지훈",
      rosterLabel: "A-02",
      status: "absent",
      clockedInAt: null,
      source: "not_scanned",
      note: null,
      player: {
        id: "40000000-0000-4000-8000-000000000004",
        displayName: "박지훈",
        rosterLabel: "A-02",
        status: "active",
      },
    }],
    attendanceSummary: {
      presentCount: 1,
      lateCount: 0,
      absentCount: 1,
      excusedCount: 0,
      missingCount: 1,
      activePlayerCount: 2,
    },
    attendanceLocked: false,
    attendanceLock: null,
    ...overrides,
  };
}

function readResult(overrides = {}) {
  return { enhanced: today(overrides), current: true };
}

function rosterRows(count) {
  return Array.from({ length: count }, (_, index) => {
    const id = `50000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
    return {
      id: `missing:${id}:2026-08-07`,
      playerId: id,
      displayName: index === 0
        ? "김하늘 — 국제 경제 시뮬레이션 연구 프로젝트 참가자"
        : `학생 ${index + 1}`,
      rosterLabel: `R-${index + 1}`,
      status: "absent",
      source: "not_scanned",
      player: {
        id,
        displayName: index === 0
          ? "김하늘 — 국제 경제 시뮬레이션 연구 프로젝트 참가자"
          : `학생 ${index + 1}`,
        rosterLabel: `R-${index + 1}`,
        status: "active",
      },
    };
  });
}

test("Attendance client uses the exact authoritative Admin BFF today route", async () => {
  const calls = [];
  const api = createAttendanceApi({
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({ data: today() });
    },
  });

  const result = await api.readAttendance({ gameId: GAME_ID });
  assert.equal(result.current, true);
  assert.deepEqual(calls.map(({ url }) => url), [
    `/api/admin/games/${GAME_ID}/attendance/today`,
  ]);
  calls.forEach(({ init }) => {
    assert.equal(init.method, "GET");
    assert.equal(init.credentials, "include");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).has("authorization"), false);
  });
  assert.equal(api.checkOutAttendance, undefined);
  assert.equal(api.deleteAttendance, undefined);
});

test("Attendance mutations preserve exact existing action paths and idempotency", async () => {
  const calls = [];
  const api = createAttendanceApi({
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({ data: { ok: true } });
    },
  });
  const base = { gameId: GAME_ID, idempotencyKey: "attendance.test.12345678" };
  await api.scanAttendance({ ...base, scanValue: "RFID-77", deviceTimezone: "Asia/Seoul" });
  await api.correctAttendance({ ...base, playerId: PLAYER_ID, attendanceDate: "2026-08-07", status: "late", note: "Bus delay" });
  await api.saveAttendanceNote({ ...base, playerId: PLAYER_ID, attendanceDate: "2026-08-07", note: "Parent notified" });
  await api.adjustAttendanceReward({ ...base, playerId: PLAYER_ID, attendanceDate: "2026-08-07", amount: 1, currencyCode: "ECO", accountType: "checking" });
  await api.setAttendanceLock({ ...base, attendanceDate: "2026-08-07", locked: true, reason: "Day complete" });

  assert.deepEqual(calls.map(({ url }) => url), [
    `/api/admin/games/${GAME_ID}/attendance/scan`,
    `/api/admin/games/${GAME_ID}/attendance/corrections`,
    `/api/admin/games/${GAME_ID}/attendance/notes`,
    `/api/admin/games/${GAME_ID}/attendance/reward-adjustments`,
    `/api/admin/games/${GAME_ID}/attendance/lock`,
  ]);
  calls.forEach(({ init }) => {
    const headers = new Headers(init.headers);
    assert.equal(init.method, "POST");
    assert.equal(headers.get("Idempotency-Key"), "attendance.test.12345678");
    assert.equal(headers.has("authorization"), false);
  });
  assert.equal(JSON.parse(calls[0].init.body).playerId, "RFID-77");
  assert.equal(JSON.parse(calls[1].init.body).status, "late");
  assert.equal(JSON.parse(calls[3].init.body).accountType, "checking");
  assert.equal(JSON.parse(calls[4].init.body).locked, true);
});

test("Attendance scanner preserves successful and duplicate server outcomes", async () => {
  const responses = [{
    player: { displayName: "김민서" },
    attendance: {
      status: "present",
      attendanceDate: "2026-08-07",
      clockedInAt: "2026-08-07T07:20:00.000Z",
      wasCreated: true,
    },
    reward: { amount: 5, currencyCode: "ECO" },
  }, {
    player: { displayName: "김민서" },
    attendance: {
      status: "present",
      attendanceDate: "2026-08-07",
      clockedInAt: "2026-08-07T07:20:00.000Z",
      wasCreated: false,
    },
    reward: { amount: 0, currencyCode: "ECO" },
  }];
  let call = 0;
  const api = createAttendanceApi({
    fetchImpl: async () => jsonResponse(responses[call++]),
  });
  const base = {
    gameId: GAME_ID,
    scanValue: "PLAYER-ACCESS-77",
    deviceTimezone: "Asia/Seoul",
    idempotencyKey: "attendance.scan.12345678",
  };

  const success = await api.scanAttendance(base);
  const duplicate = await api.scanAttendance({
    ...base,
    idempotencyKey: "attendance.scan.87654321",
  });

  assert.equal(success.player.displayName, "김민서");
  assert.equal(success.attendance.wasCreated, true);
  assert.equal(success.attendance.status, "present");
  assert.equal(success.reward.amount, 5);
  assert.equal(duplicate.attendance.wasCreated, false);
  assert.equal(duplicate.attendance.clockedInAt, success.attendance.clockedInAt);
});

test("Attendance scanner failures are safely normalized and do not expose backend detail", async () => {
  const rawDetail = "SELECT credential FROM private.attendance USING service_role";
  const api = createAttendanceApi({
    fetchImpl: async () => jsonResponse({
      error: {
        code: "internal_attendance_scan_failure",
        message: rawDetail,
        details: rawDetail,
        requestId: "attendance-scan-req-1",
      },
    }, { status: 503 }),
  });

  await assert.rejects(
    () => api.scanAttendance({
      gameId: GAME_ID,
      scanValue: "RFID-FAIL-1",
      deviceTimezone: "Asia/Seoul",
      idempotencyKey: "attendance.scan.failure.12345678",
    }),
    (error) => {
      assert.equal(error.code, "SERVICE_UNAVAILABLE");
      assert.equal(error.userMessage.includes(rawDetail), false);
      assert.equal(JSON.stringify(error).includes(rawDetail), false);
      return true;
    },
  );
});

test("Attendance client normalizes unsafe backend read failures", async () => {
  const rawDetail = "SELECT secret FROM private_table USING service_role";
  const api = createAttendanceApi({
    fetchImpl: async () => jsonResponse({
      code: "internal_attendance_failure",
      message: rawDetail,
      details: rawDetail,
      requestId: "attendance-req-1",
    }, { status: 503 }),
  });
  await assert.rejects(
    () => api.readAttendance({ gameId: GAME_ID }),
    (error) => {
      assert.equal(error.code, "SERVICE_UNAVAILABLE");
      assert.equal(error.userMessage.includes(rawDetail), false);
      assert.equal(JSON.stringify(error).includes(rawDetail), false);
      return true;
    },
  );
});

test("Attendance read model handles 0, 1, and 48-player rosters with long Korean names and no UUID leakage", () => {
  const normal = normalizeAttendanceReadModel(readResult());
  const serialized = JSON.stringify(normal);
  assert.equal(normal.rows.length, 2);
  assert.equal(normal.rows[0].displayName.startsWith("김민서"), true);
  assert.equal(normal.rows[1].attendanceStatus, "absent");
  assert.equal(serialized.includes(PLAYER_ID), false);
  assert.equal(serialized.includes(RECORD_ID), false);
  assert.equal(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(serialized), false);

  const empty = normalizeAttendanceReadModel(readResult({ attendanceRows: [], attendanceSummary: {} }));
  assert.equal(empty.isEmpty, true);
  assert.equal(empty.rows.length, 0);

  const oneRows = rosterRows(1);
  const one = normalizeAttendanceReadModel(readResult({
    attendanceRows: oneRows,
    attendanceSummary: { activePlayerCount: 1, absentCount: 1 },
  }));
  assert.equal(one.rows.length, 1);
  assert.equal(one.rows[0].displayName.startsWith("김하늘"), true);
  assert.equal(one.summary.activePlayerCount, 1);

  const largeRows = rosterRows(48);
  const large = normalizeAttendanceReadModel(readResult({
    attendanceRows: largeRows,
    attendanceSummary: { activePlayerCount: 48, absentCount: 48 },
  }));
  assert.equal(large.rows.length, 48);
  assert.equal(large.summary.activePlayerCount, 48);
  assert.equal(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(JSON.stringify(large)), false);
});

test("Attendance controller fails closed on permission denial and owns empty/stale retry states", async () => {
  let reads = 0;
  let allowed = false;
  let next = readResult({ attendanceRows: [], attendanceSummary: {} });
  const api = {
    async readAttendance() {
      reads += 1;
      if (next instanceof Error) throw next;
      return next;
    },
    cancelAttendanceRequest() { return false; },
    async scanAttendance() { return {}; },
    async correctAttendance() { return {}; },
    async saveAttendanceNote() { return {}; },
    async adjustAttendanceReward() { return {}; },
    async setAttendanceLock() { return {}; },
  };
  const controller = createAttendanceController({
    api,
    selectedGameId: GAME_ID,
    hasPermission: () => allowed,
  });

  await controller.load();
  assert.equal(reads, 0);
  assert.equal(controller.getState().requestVersion, 0);

  allowed = true;
  await controller.load();
  assert.equal(reads, 1);
  assert.equal(controller.getState().status, "empty");

  const failure = new Error("private backend failure");
  failure.status = 503;
  next = failure;
  await controller.load();
  assert.equal(controller.getState().status, "stale");
  assert.equal(controller.getState().error.code, "SERVICE_UNAVAILABLE");
  controller.destroy();
});

test("Attendance scanner source preserves legacy timing, keyboard focus, and responsive desktop/tablet/mobile behavior", async () => {
  const controllerSource = await readFile(new URL("../admin/v2/src/routes/attendance/AttendanceScanController.js", import.meta.url), "utf8");
  const routeSource = await readFile(new URL("../admin/v2/src/routes/attendance/AttendanceRoute.js", import.meta.url), "utf8");
  const scannerSource = await readFile(new URL("../admin/v2/src/routes/attendance/AttendanceScannerPanel.js", import.meta.url), "utf8");
  assert.match(routeSource, /import \{ scannerPanel \} from "\.\/AttendanceScannerPanel\.js"/);
  const cssSource = await readFile(new URL("../admin/v2/styles/routes/attendance.css", import.meta.url), "utf8");

  assert.match(controllerSource, /SUCCESS_RESET_MS\s*=\s*1_200/);
  assert.match(controllerSource, /ERROR_RESET_MS\s*=\s*2_000/);
  assert.match(controllerSource, /SCANNER_REARM_MS\s*=\s*250/);
  assert.match(scannerSource, /form\.addEventListener\("submit"/);
  assert.match(scannerSource, /input\.focus\(\{ preventScroll: true \}\)/);
  assert.match(scannerSource, /autocomplete:\s*"off"/);
  assert.match(scannerSource, /Scan RFID \/ player code/);
  assert.doesNotMatch(routeSource + scannerSource, /check.?out/i);
  assert.match(cssSource, /@media \(max-width: 1100px\)/);
  assert.match(cssSource, /@media \(max-width: 760px\)/);
  assert.match(cssSource, /overflow-wrap:\s*anywhere/);
});

async function mountScanner(t, sendScan, { isScanActorCurrent, scanJournal } = {}) {
  const h = createAttendanceRouteHarness();
  const posts = [], timers = new Map();
  const api = createAttendanceApi({
    fetchImpl: async (url, init) => {
      if (init.method === "GET") {
        assert.equal(url, `/api/admin/games/${GAME_ID}/attendance/today`);
        return jsonResponse({ data: today() });
      }
      posts.push({ url, init });
      return sendScan(init);
    },
  });
  let mountedFrom = 0;
  function paint() {
    for (const node of h.nodes.slice(mountedFrom)) node.isConnected = false;
    mountedFrom = h.nodes.length;
    controller.render();
  }
  const controller = h.createAttendanceController({
    api, selectedGameId: GAME_ID, hasPermission: (key) => key === "attendance.manage",
    onChange: paint,
    isScanActorCurrent,
    scanJournal,
    cryptoObject: { randomUUID: () => "40000000-0000-4000-8000-000000000004" },
    setTimeoutImpl(callback, delay) { const id = Symbol(); timers.set(id, { callback, delay }); return id; },
    clearTimeoutImpl: (id) => timers.delete(id),
  });
  t.after(() => controller.destroy());
  await controller.load();
  const node = (select) => {
    const found = h.nodes.slice(mountedFrom).find(select);
    assert.ok(found, "scanner element exists in the current V2 route");
    return found;
  };
  const input = () => node((item) => item.id === "adminAttendanceScannerInput");
  return {
    posts, paint, input, destroy: controller.destroy, deactivate: controller.deactivate,
    status: () => node((item) => item.attrs.id === "adminAttendanceScannerStatus"),
    submit(value) {
      input().value = value;
      return node((item) => item.className === "admin-attendance-route__scanner-form").dispatch("submit");
    },
    checkOriginal() {
      return node((item) => item.dataset.action === "check-original-scan").dispatch("click");
    },
    reviewEnd() {
      const request = node((item) => item.dataset.action === "end-unresolved-scan").dispatch("click");
      return { request, dialog: h.confirmations.at(-1) };
    },
    fireTimer(milliseconds) {
      const entry = [...timers].find(([, { delay }]) => delay === milliseconds);
      assert.ok(entry, `owner scheduled a ${milliseconds} ms scanner event`);
      timers.delete(entry[0]);
      entry[1].callback();
    },
    rearm() { this.fireTimer(250); },
  };
}

test("V2 scanner posts once while pending across DOM replacement and paints only the current reward/status", async (t) => {
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  let respond = () => pending;
  const h = await mountScanner(t, () => respond());
  const oldInput = h.input();
  const submitted = h.submit("  SYNTHETIC-CARD-1  ");
  assert.equal(oldInput.value, "");
  assert.equal(h.input().disabled, true);
  assert.equal(h.status().dataset.scannerStatus, "submitting");
  h.paint();
  const pendingInput = h.input(), pendingStatus = h.status();
  assert.equal(pendingStatus.children[0].textContent, "Checking attendance…");
  assert.notEqual(pendingInput, oldInput);
  assert.equal(oldInput.isConnected, false);
  await h.submit("DUPLICATE-WHILE-PENDING");
  assert.equal(h.posts.length, 1);
  const [{ url, init }] = h.posts;
  assert.equal(url, `/api/admin/games/${GAME_ID}/attendance/scan`);
  assert.equal(init.method, "POST");
  assert.equal(init.credentials, "include");
  assert.equal(init.headers.has("authorization"), false);
  assert.match(init.headers.get("Idempotency-Key"), /^admin\.attendance\.scan\.[a-f0-9-]+\.1$/);
  const firstBody = JSON.parse(init.body);
  assert.deepEqual(Object.keys(firstBody), ["playerId", "deviceTimezone", "expectedAttendanceDate"]);
  assert.equal(firstBody.playerId, "SYNTHETIC-CARD-1");
  assert.equal(firstBody.deviceTimezone, Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Seoul");
  assert.match(firstBody.expectedAttendanceDate, /^\d{4}-\d{2}-\d{2}$/u);

  finish(jsonResponse({ data: {
    player: { displayName: "Fixture Student", id: PLAYER_ID },
    attendance: { status: "present", wasCreated: true, attendanceDate: firstBody.expectedAttendanceDate },
    reward: { amount: 4.25, currencyCode: "KRW" },
  } }));
  await submitted;
  assert.equal(h.posts.length, 1);
  assert.equal(oldInput.disabled, true);
  assert.equal(pendingInput.isConnected, true);
  assert.equal(h.input(), pendingInput);
  const status = h.status();
  assert.equal(status, pendingStatus);
  assert.equal(status.attrs.role, "status");
  assert.equal(status.dataset.scannerStatus, "success");
  assert.deepEqual(status.children.map(({ textContent }) => textContent), ["Fixture Student checked in.", "present · Reward 4.25 KRW"]);
  h.rearm();
  assert.equal(h.input().disabled, false);
  h.input().value = "SYNTHETIC-NEXT-PARTIAL";
  h.fireTimer(1_200);
  assert.equal(h.status(), status);
  assert.equal(h.status().dataset.scannerStatus, "ready");
  assert.equal(h.input().value, "SYNTHETIC-NEXT-PARTIAL");

  respond = () => jsonResponse({
    player: { displayName: "Fixture Student" },
    attendance: { status: "present", wasCreated: false, attendanceDate: firstBody.expectedAttendanceDate },
    reward: { amount: 0, currencyCode: "KRW" },
  });
  await h.submit("SYNTHETIC-CARD-1");
  assert.equal(h.posts.length, 2);
  assert.notEqual(h.posts[1].init.headers.get("Idempotency-Key"), init.headers.get("Idempotency-Key"));
  assert.deepEqual(h.status().children.map(({ textContent }) => textContent), ["Fixture Student was already recorded.", "present · Reward 0 KRW"]);
});

test("V2 scanner late completion from a destroyed owner cannot paint a replacement owner", async (t) => {
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  const retired = await mountScanner(t, () => pending);
  const submitted = retired.submit("SYNTHETIC-OLD-CARD");
  const retiredStatus = retired.status();
  retired.destroy();
  const current = await mountScanner(t, () => { throw new Error("Unexpected scanner write"); });
  finish(jsonResponse({ player: { displayName: "Late sender" }, reward: { amount: 99, currencyCode: "KRW" } }));
  await submitted;
  assert.equal(retired.posts.length, 1);
  assert.equal(retired.status(), retiredStatus);
  assert.equal(current.posts.length, 0);
  assert.equal(current.status().dataset.scannerStatus, "ready");
  assert.deepEqual(current.status().children.map(({ textContent }) => textContent), ["Scanner ready."]);
});

const unsafeScannerDetail = "SELECT credential FROM private.attendance USING service_role";
for (const [kind, send] of [
  ["HTTP failure", () => jsonResponse({ error: { message: unsafeScannerDetail } }, { status: 503 })],
  ["non-JSON success", () => new Response(unsafeScannerDetail, { headers: { "Content-Type": "text/plain" } })],
  ["incomplete JSON success", () => jsonResponse({ data: { ok: true } })],
  ["untyped denial", () => jsonResponse({ error: { code: "NOT_FOUND" } }, { status: 404 })],
  ["transport abort", () => { throw new DOMException(unsafeScannerDetail, "AbortError"); }],
]) {
  test(`V2 scanner ${kind} leaves this original scan unconfirmed without exposing credentials`, async (t) => {
    const h = await mountScanner(t, send);
    const submission = h.submit("SYNTHETIC-FAILED-CARD");
    const pendingStatus = h.status();
    assert.equal(pendingStatus.children[0].textContent, "Checking attendance…");
    await submission;
    const status = h.status();
    assert.equal(h.posts.length, 1);
    assert.equal(status, pendingStatus);
    assert.equal(pendingStatus.isConnected, true);
    assert.equal(status.dataset.scannerStatus, "unconfirmed");
    assert.equal(status.children[0].textContent, "Scan outcome unconfirmed.");
    assert.doesNotMatch(JSON.stringify(status), /private\.attendance|service_role|Reward|SYNTHETIC-FAILED-CARD/);
    await h.submit("NEXT-SYNTHETIC-CARD");
    assert.equal(h.input().disabled, true);
    assert.equal(h.posts.length, 1);
  });
}

test("V2 scanner keeps a first explicit rejection separate from an ambiguous original replay", async (t) => {
  const h = await mountScanner(t, () => jsonResponse({
    error: { code: "player_not_found", message: unsafeScannerDetail },
  }, { status: 404 }));
  await h.submit("SYNTHETIC-MISSING-CARD");
  assert.equal(h.status().dataset.scannerStatus, "rejected");
  assert.deepEqual(h.status().children.map(({ textContent }) => textContent), [
    "This card or code did not match an active Player in this class.", "Scan not recorded.",
  ]);
  h.rearm();
  assert.equal(h.input().disabled, false);
});

test("V2 scanner checks only the original scoped receipt despite timer, actor and receipt changes", async (t) => {
  let actorCurrent = true, attempts = 0;
  const h = await mountScanner(t, (init) => {
    attempts += 1;
    const { expectedAttendanceDate } = JSON.parse(init.body);
    if (attempts === 2) throw new Error("The response was lost");
    if (attempts === 3) return jsonResponse({ error: { code: "attendance_scan_receipt_unconfirmed" } }, { status: 409 });
    return jsonResponse({
      ok: true, player: { displayName: "Synthetic Student" },
      attendance: { attendanceDate: expectedAttendanceDate, status: "late", wasCreated: true },
      reward: { amount: 3.25, currencyCode: "ECO" },
    });
  }, { isScanActorCurrent: () => actorCurrent });
  await h.submit("OTHER-SYNTHETIC-CARD");
  h.rearm();
  await h.submit("ORIGINAL-SYNTHETIC-CARD");
  h.fireTimer(1_200);
  assert.equal(h.status().dataset.scannerStatus, "unconfirmed");
  assert.equal(h.input().disabled, true);
  actorCurrent = false;
  await h.checkOriginal();
  assert.equal(h.posts.length, 2, "No replay after the mounted actor changes");
  actorCurrent = true;

  await h.checkOriginal();
  assert.equal(h.status().dataset.scannerStatus, "unconfirmed");
  assert.equal(h.status().children[1].textContent, "No receipt has been confirmed for the original scan yet.");
  await h.submit("ANOTHER-SYNTHETIC-CARD");
  assert.equal(h.posts.length, 3);
  await h.checkOriginal();
  assert.equal(h.status().dataset.scannerStatus, "success");
  assert.match(h.status().children[1].textContent, /Reward 3.25 ECO/);
  assert.equal(h.posts.length, 4);
  const original = h.posts[1];
  const { playerId, ...originalScope } = JSON.parse(original.init.body);
  for (const { url, init } of h.posts.slice(2)) {
    assert.equal(url, original.url);
    assert.equal(init.headers.get("Idempotency-Key"), original.init.headers.get("Idempotency-Key"));
    assert.deepEqual(JSON.parse(init.body), { originalPlayerId: playerId, ...originalScope, recoverOnly: true });
  }
  assert.equal(Object.hasOwn(JSON.parse(original.init.body), "recoverOnly"), false);
  assert.notEqual(h.posts[0].init.headers.get("Idempotency-Key"), original.init.headers.get("Idempotency-Key"));
  h.rearm();
  assert.equal(h.input().disabled, false);
});


const SCAN_REFERENCE = `asr_${"a".repeat(32)}`;

test("Attendance puts only one opaque pending reference in the matching Staff and class tab scope", async () => {
  const entries = new Map();
  const storage = () => ({
    getItem: (key) => entries.get(key) ?? null,
    setItem(key, value) { entries.set(key, value); },
    removeItem(key) { entries.delete(key); },
  });
  const staffId = "11000000-0000-4000-8000-000000000001";
  const gameId = GAME_ID;
  const otherGame = "11000000-0000-4000-8000-000000000003";
  const start = (scope = {}) => createAttendanceScanJournal({ staffId, gameId, storage, ...scope });
  const journal = start();
  assert.deepEqual(await journal.restore(), { state: "available", reference: null });
  const { reference, reserved } = journal.reserve();
  assert.equal(reserved, true);
  assert.match(reference, /^asr_[a-f0-9]{32}$/u);
  const [[key, value]] = entries;
  assert.equal(entries.size, 1);
  assert.match(key, /\.[a-f0-9]{64}$/u);
  assert.doesNotMatch(key, /11000000|10000000-/);
  assert.equal(value, reference);
  assert.deepEqual(journal.reserve(), { state: "available", reference });

  const reopened = start();
  assert.deepEqual(await reopened.restore(), { state: "available", reference });
  assert.deepEqual(await start({ gameId: otherGame }).restore(), { state: "available", reference: null });
  assert.deepEqual(await start({ staffId: PLAYER_ID }).restore(), { state: "available", reference: null });
  assert.equal(reopened.retire(SCAN_REFERENCE), false);
  assert.equal(entries.size, 1);
  assert.equal(reopened.retire(reference), true);
  assert.equal(entries.size, 0);
});

test("Attendance journal distinguishes disabled storage from an unreadable saved reference", async () => {
  const scope = { staffId: PLAYER_ID, gameId: GAME_ID };
  const blockedWrite = createAttendanceScanJournal({
    ...scope, storage: () => ({ getItem: () => null, setItem() { throw new Error("Synthetic unavailable storage"); } }),
  });
  assert.deepEqual(await blockedWrite.restore(), { state: "available", reference: null });
  assert.deepEqual(blockedWrite.reserve(), { state: "unavailable" });
  const malformed = createAttendanceScanJournal({
    ...scope, storage: () => ({ getItem: () => "bad-stored-marker" }),
  });
  assert.deepEqual(await malformed.restore(), { state: "blocked" });
  assert.deepEqual(malformed.reserve(), { state: "blocked" });
});

test("Attendance checks a stored reference on the original protected route without a card field", async () => {
  const calls = [];
  const scanReceipt = { player: { displayName: "Synthetic Player" } };
  const api = createAttendanceApi({ fetchImpl: async (url, init) => {
    calls.push({ url, init });
    return calls.length === 1
      ? jsonResponse({ error: { code: "attendance_scan_receipt_unconfirmed" } }, { status: 409 })
      : jsonResponse({ data: { ok: true, receipt: scanReceipt } });
  } });
  await assert.rejects(api.readScanReceipt({ gameId: GAME_ID, receiptRef: "bad-ref" }));
  assert.equal(calls.length, 0);
  const lookup = { gameId: GAME_ID, receiptRef: SCAN_REFERENCE };
  await assert.rejects(api.readScanReceipt(lookup), (error) => error.receiptUnconfirmed === true);
  assert.deepEqual(await api.readScanReceipt(lookup), { receipt: scanReceipt });
  for (const { url, init } of calls) {
    assert.equal(url, `/api/admin/games/${GAME_ID}/attendance/scan`);
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "include");
    assert.equal(init.headers.get("Idempotency-Key"), SCAN_REFERENCE);
    assert.deepEqual(JSON.parse(init.body), { scanReceiptRef: SCAN_REFERENCE });
  }
});

test("Durable Attendance keeps the marker through incomplete original success and retires it on the exact receipt", async (t) => {
  let retired = null;
  let originalDate;
  const h = await mountScanner(t, (init) => {
    const body = JSON.parse(init.body);
    if (Object.hasOwn(body, "scanReceiptRef")) {
      return jsonResponse({ data: { ok: true, receipt: {
        player: { displayName: "Synthetic Student" },
        attendance: { attendanceDate: originalDate, timezone: "Asia/Seoul", status: "present", wasCreated: true,
          clockedInAt: `${originalDate}T01:00:15.683248Z` },
        reward: { amount: 4.25, currencyCode: "ECO" },
      } } });
    }
    originalDate = body.expectedAttendanceDate;
    return jsonResponse({ ok: true, player: {}, attendance: { attendanceDate: originalDate, status: "present", wasCreated: true } });
  }, { scanJournal: {
    async restore() { return { state: "available", reference: null }; },
    reserve() { return { state: "available", reference: SCAN_REFERENCE, reserved: true }; },
    retire(reference) { retired = reference; return true; },
  } });

  await h.submit("SYNTHETIC-INCOMPLETE-REPLY");
  assert.equal(h.status().dataset.scannerStatus, "unconfirmed");
  assert.equal(h.input().disabled, true);
  assert.equal(retired, null);
  assert.equal(h.posts[0].init.headers.get("Idempotency-Key"), SCAN_REFERENCE);
  await h.checkOriginal();
  assert.equal(h.status().dataset.scannerStatus, "success");
  assert.equal(retired, SCAN_REFERENCE);
  assert.equal(h.posts.length, 2);
});

test("Attendance releases a new marker only for a proven paused-class rejection and retains it during a denied check", async (t) => {
  const settled = [];
  const pause = () => jsonResponse({ error: { code: "game_mutations_paused" } }, { status: 423 });
  const journal = {
    async restore() { return { state: "available", reference: null }; },
    reserve() { return { state: "available", reference: SCAN_REFERENCE, reserved: true }; },
    retire(reference) { settled.push(reference); return true; },
  };
  const rejected = await mountScanner(t, pause, { scanJournal: journal });
  await rejected.submit("SYNTHETIC-PAUSED-CARD");
  assert.equal(rejected.status().dataset.scannerStatus, "rejected");
  assert.deepEqual(settled, [SCAN_REFERENCE]);
  rejected.rearm();
  assert.equal(rejected.input().disabled, false);

  const restored = await mountScanner(t, pause, { scanJournal: {
    ...journal, async restore() { return { state: "available", reference: SCAN_REFERENCE }; },
  } });
  await restored.checkOriginal();
  assert.equal(restored.status().dataset.scannerStatus, "unconfirmed");
  assert.equal(restored.input().disabled, true);
  assert.deepEqual(settled, [SCAN_REFERENCE]);
});


test("Attendance sends the reviewed end request without credentials and rejects ambiguous success", async () => {
  const calls = [];
  const outcomes = [
    { ok: true, abandoned: false },
    { ok: true, abandoned: true, receipt: {} },
    { ok: true, abandoned: true },
  ];
  const api = createAttendanceApi({ fetchImpl: async (url, init) => {
    calls.push({ url, init });
    return jsonResponse({ data: outcomes.shift() });
  } });
  const scope = { gameId: GAME_ID, receiptRef: SCAN_REFERENCE };
  await assert.rejects(api.abandonScan({ ...scope, receiptRef: "bad-ref" }));
  assert.equal(calls.length, 0);
  await assert.rejects(api.abandonScan(scope));
  await assert.rejects(api.abandonScan(scope));
  assert.deepEqual(await api.abandonScan(scope), { abandoned: true });
  for (const { url, init } of calls) {
    assert.equal(url, `/api/admin/games/${GAME_ID}/attendance/scan`);
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "include");
    assert.equal(init.headers.get("Idempotency-Key"), SCAN_REFERENCE);
    assert.deepEqual(JSON.parse(init.body), { abandonScanReceiptRef: SCAN_REFERENCE });
  }
});

test("Attendance keeps a lost end acknowledgement locked until the same stored fence is confirmed", async (t) => {
  const held = Promise.withResolvers();
  const retirements = [];
  const h = await mountScanner(t, (init) => Object.hasOwn(JSON.parse(init.body), "abandonScanReceiptRef")
    ? held.promise : jsonResponse({ data: { ok: true, abandoned: true } }), {
    scanJournal: {
      async restore() { return { state: "available", reference: SCAN_REFERENCE }; },
      retire(reference) { retirements.push(reference); return true; },
    },
  });
  const cancelled = h.reviewEnd();
  assert.equal(cancelled.dialog.options.tone, "danger");
  assert.equal(cancelled.dialog.options.cancelLabel, "Keep checking");
  cancelled.dialog.settle(false);
  await cancelled.request;
  assert.equal(h.posts.length, 0);

  const request = h.reviewEnd();
  request.dialog.settle(true);
  await Promise.resolve();
  assert.equal(await h.status().dataset.scannerStatus, "submitting");
  assert.equal(h.input().disabled, true);
  await h.checkOriginal();
  assert.equal(h.posts.length, 1, "An in-flight end and a receipt check cannot run together");
  held.resolve(jsonResponse({ error: { code: "attendance_scan_abandon_unavailable" } }, { status: 503 }));
  await request.request;
  assert.equal(h.status().dataset.scannerStatus, "unconfirmed");
  assert.equal(h.input().disabled, true);
  assert.deepEqual(retirements, []);

  await h.checkOriginal();
  assert.deepEqual(h.status().children.map(({ textContent }) => textContent), [
    "Scan ended.", "The original scan can no longer record attendance or add a reward.",
  ]);
  assert.deepEqual(retirements, [SCAN_REFERENCE]);
  assert.deepEqual(h.posts.map(({ init }) => JSON.parse(init.body)), [
    { abandonScanReceiptRef: SCAN_REFERENCE }, { scanReceiptRef: SCAN_REFERENCE },
  ]);
  h.rearm();
  assert.equal(h.input().disabled, false);
});

test("Attendance retires an open end review on route leave before any request", async (t) => {
  const h = await mountScanner(t, () => {
    throw new Error("A retired confirmation cannot issue the request");
  }, {
    scanJournal: {
      async restore() { return { state: "available", reference: SCAN_REFERENCE }; },
      retire() { throw new Error("The pending reference must be preserved"); },
    },
  });
  const review = h.reviewEnd();
  h.deactivate();
  review.dialog.settle(true);
  await review.request;
  assert.equal(review.dialog.destroyed, 1);
  assert.equal(h.posts.length, 0);
});

test("Attendance keeps the scoped journal if the Staff account changes while the end request settles", async (t) => {
  const originalReply = Promise.withResolvers();
  let canScan = true;
  const h = await mountScanner(t, () => originalReply.promise, {
    isScanActorCurrent: () => canScan,
    scanJournal: {
      async restore() { return { state: "available", reference: SCAN_REFERENCE }; },
      retire() { throw new Error("The retired account cannot release the marker"); },
    },
  });
  const review = h.reviewEnd();
  review.dialog.settle(true);
  await Promise.resolve();
  assert.equal(h.posts.length, 1);
  canScan = false;
  originalReply.resolve(jsonResponse({ data: { ok: true, abandoned: true } }));
  await review.request;
  assert.equal(h.status().dataset.scannerStatus, "submitting");
  assert.equal(h.input().disabled, true);
});

test("Attendance recognizes the precise fenced outcome on a late durable original request", async (t) => {
  const retired = [];
  const h = await mountScanner(t,
    () => jsonResponse({ error: { code: "attendance_scan_abandoned" } }, { status: 409 }),
    { scanJournal: {
      async restore() { return { state: "available", reference: null }; },
      reserve() { return { state: "available", reference: SCAN_REFERENCE, reserved: true }; },
      retire(reference) { retired.push(reference); return true; },
    } });
  await h.submit("SYNTHETIC-LATE-CARD");
  assert.equal(h.status().dataset.scannerStatus, "abandoned");
  assert.deepEqual(retired, [SCAN_REFERENCE]);
});
