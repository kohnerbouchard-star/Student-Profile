import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { ADMIN_V2_FIXTURE_GAME_ID, createAdminV2FixtureSession, startAdminV2FixtureServer } from "./admin-v2-browser-fixture-server.mjs";
import { attendanceModel } from "./fixtures/admin-attendance-route-harness.mjs";

const evidenceDirectory = process.env.ADMIN_V2_EVIDENCE_DIR && path.resolve(process.env.ADMIN_V2_EVIDENCE_DIR);
const scanDate = "2026-11-10";
const firstCheckIn = "2026-11-10T01:00:15.683248Z";
const laterCheckIn = "2026-11-10T03:20:15.000Z";
const deviceTimeZone = "America/Los_Angeles";
const longPlayer = {
  id: "51000000-0000-4000-8000-000000000001",
  displayName: `김하늘 국제 경제 모의수업 · ${"InternationalClassroomParticipant".repeat(3)}`,
  rosterLabel: "국제 경제 A반",
  status: "active",
};
const attendanceRows = [
  { player: longPlayer, status: "present", clockedInAt: firstCheckIn, source: "scanner", note: `교실 상황 기록 · ${"LongEnglishAttendanceNote".repeat(8)}` },
  { player: { id: "51000000-0000-4000-8000-000000000002", displayName: "Alexandra English Name" },
    status: "late", clockedInAt: laterCheckIn, source: "scanner" },
];

async function openAttendance(browser, fixture, viewport, { empty = false, serveInitialRoster, serveRoster, serveScan, configurePage } = {}) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width === 320, colorScheme: "dark", reducedMotion: "reduce", locale: "ko-KR", timezoneId: deviceTimeZone });
  await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
  await context.addInitScript((session) => {
    sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
    localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
  }, createAdminV2FixtureSession("ready"));

  const reads = [], writes = [], scanRequests = [];
  await context.route(`**/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/attendance/**`, (route) => {
    const request = route.request();
    const action = new URL(request.url()).pathname.split("/").at(-1);
    if (action === "today" && request.method() === "GET") {
      reads.push(request);
      if (reads.length === 1 && serveInitialRoster) return serveInitialRoster(route);
      const handled = serveRoster?.(route, reads.length);
      if (handled) return handled;
      return route.fulfill({ json: { data: {
        attendanceDate: scanDate, timezone: "Asia/Seoul",
        attendanceRows: empty ? [] : attendanceRows, attendanceLocked: false,
      } } });
    }
    writes.push({ method: request.method(), action, body: request.postDataJSON() });
    if (action === "scan" && request.method() === "POST") {
      scanRequests.push(request);
      if (serveScan) return serveScan(route, scanRequests.length);
      return route.fulfill({ json: { data: { player: longPlayer, attendance: {
        status: "present", wasCreated: true, attendanceDate: request.postDataJSON().expectedAttendanceDate,
        clockedInAt: firstCheckIn, timezone: deviceTimeZone,
      }, reward: { amount: 0, currencyCode: "ECO" } } } });
    }
    if (action === "corrections" && request.method() === "POST") {
      return route.fulfill({ json: { data: { status: "excused" } } });
    }
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await configurePage?.(page);
  await page.goto(`${fixture.origin}/admin/v2.html?game=${ADMIN_V2_FIXTURE_GAME_ID}#attendance`);
  return { page, context, reads, writes, scanRequests, errors };
}

async function snapshot(page, filename) {
  if (evidenceDirectory) {
    await page.screenshot({ path: path.join(evidenceDirectory, filename), animations: "disabled" });
  }
}

async function verifyScanRecovery(browser, fixture) {
  const results = [];
  const originalDay = "2026-11-09";
  const tab = browser.browserType().name() === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const run = await openAttendance(browser, fixture, viewport, {
      async configurePage(page) {
        await page.clock.setFixedTime(new Date(firstCheckIn));
        await page.addInitScript(() => {
          const setItem = Storage.prototype.setItem;
          Storage.prototype.setItem = function (key, value) {
            if (key.startsWith("econovaria.admin.attendance.recovery.")) throw new Error("Synthetic storage failure");
            return setItem.call(this, key, value);
          };
        });
      },
      async serveScan(route, sequence) {
        if (sequence === 1) return route.abort();
        if (sequence === 2) return route.fulfill({ status: 409, json: { error: { code: "attendance_scan_receipt_unconfirmed" } } });
        if (sequence === 3) return route.fulfill({ json: { data: {
          ok: true, player: longPlayer,
          attendance: { status: "present", wasCreated: true, attendanceDate: originalDay,
            clockedInAt: firstCheckIn, timezone: deviceTimeZone },
          reward: { amount: 12.34, currencyCode: "ECO" },
        } } });
        return route.fulfill({ status: 404, json: { error: { code: "player_not_found" } } });
      },
    });
    try {
      const { page, scanRequests, errors } = run;
      const input = page.getByRole("textbox", { name: "RFID / scanner input" });
      const status = page.locator("#adminAttendanceScannerStatus");
      const retry = page.getByRole("button", { name: "Check original scan", exact: true });
      await input.fill("SYNTHETIC-ORIGINAL-CARD");
      await input.press("Enter");
      await status.getByText("Scan outcome unconfirmed.", { exact: true }).waitFor();
      await status.getByText(/This tab can’t save the reference for a reload/).waitFor();
      assert.match(await status.innerText(), /Original scanner day 2026-11-09 · America\/Los_Angeles/);
      assert.equal(await status.evaluate((element) => element === document.activeElement), true);
      assert.equal(await input.isDisabled(), true);
      assert.equal(await page.getByRole("button", { name: "End unresolved scan", exact: true }).count(), 0);
      await page.keyboard.type("ANOTHER-HARDWARE-CARD");
      await page.keyboard.press("Enter");
      assert.equal(scanRequests.length, 1, "An unattended scanner wedge cannot activate recovery or send another card");

      await page.keyboard.press(tab);
      assert.equal(await retry.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return element === document.activeElement && element.matches(":focus-visible")
          && rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth
          && element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      }), true, "The receipt check is the visible next keyboard stop");
      await snapshot(page, `attendance-scan-unconfirmed-${viewport.width}.png`);
      await page.keyboard.press("Enter");
      await status.getByText("No receipt has been confirmed for the original scan yet.", { exact: true }).waitFor();
      assert.equal(scanRequests.length, 2);
      assert.equal(await input.isDisabled(), true);

      // The later observation still sends the original scanner date. A proven
      // original receipt can be returned across this day boundary.
      await page.clock.setFixedTime(new Date("2026-11-11T03:00:00.000Z"));
      await page.keyboard.press(tab);
      await page.keyboard.press("Enter");
      await status.getByText(/Reward 12.34 ECO/).waitFor();
      await page.waitForFunction(() => {
        const control = document.querySelector("#adminAttendanceScannerInput");
        return control && !control.disabled && control === document.activeElement;
      });
      await snapshot(page, `attendance-scan-recovered-${viewport.width}.png`);
      const exact = await Promise.all(scanRequests.map(async (req) => {
        const headers = await req.allHeaders();
        assert.equal(headers["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
        assert.equal(headers.authorization, undefined);
        return [req.postDataJSON(), headers["idempotency-key"]];
      }));
      const original = {
        playerId: "SYNTHETIC-ORIGINAL-CARD", deviceTimezone: deviceTimeZone, expectedAttendanceDate: originalDay,
      };
      const { playerId, ...originalScope } = original;
      const check = { originalPlayerId: playerId, ...originalScope, recoverOnly: true };
      assert.deepEqual(exact.map(([body]) => body), [original, check, check]);
      assert.match(exact[0][1], /^admin\.attendance\.scan\.[a-f0-9-]+\.1$/u);
      assert.equal(new Set(exact.map(([, key]) => key)).size, 1);
      assert.doesNotMatch(await page.getByRole("region", { name: "Attendance scanner" }).innerText(), /SYNTHETIC-ORIGINAL-CARD/);

      await input.fill("SYNTHETIC-MISSING-CARD");
      await input.press("Enter");
      await status.getByText("Scan not recorded.", { exact: true }).waitFor();
      assert.equal(await retry.count(), 0);
      assert.equal(scanRequests.length, 4);
      assert.notEqual((await scanRequests[3].allHeaders())["idempotency-key"], exact[0][1]);
      assert.deepEqual(errors, []);
      results.push({ viewport, blockedHardware: true, originalDay, identicalOriginalRequests: 3,
        restoredInput: true, definiteRejectionDistinguished: true });
    } finally {
      await run.context.close();
    }
  }
  return results;
}

async function verifyScannerReloadRecovery(browser, fixture) {
  const results = [];
  const card = "SYNTHETIC-RELOAD-ORIGINAL-CARD";
  const otherGame = "10000000-0000-4000-8000-000000000002";
  const otherActor = "b0000000-0000-4000-8000-000000000002";
  const otherClassName = "Coastal Attendance Lab";
  const reply = { data: { ok: true, receipt: {
    player: { displayName: longPlayer.displayName },
    attendance: { attendanceDate: "2026-11-09", status: "present", wasCreated: true,
      timezone: deviceTimeZone, clockedInAt: firstCheckIn },
    reward: { amount: 12.34, currencyCode: "ECO" },
  } } };
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const inFlight = viewport.width === 1024;
    const held = Promise.withResolvers();
    const retired = Promise.withResolvers();
    let committed = !inFlight;
    let rosterUnavailable = false;
    let actorChanged = false;
    let receiptChecks = 0;
    const outOfScopePosts = [];
    const run = await openAttendance(browser, fixture, viewport, {
      async configurePage(page) {
        await page.clock.setFixedTime(new Date(firstCheckIn));
        await page.route("**/web-session-api/status", async (route) => {
          const response = await route.fetch();
          const status = await response.json();
          const second = { ...status.activeGameSessions[0], id: otherGame, gameSessionId: otherGame,
            name: otherClassName, title: otherClassName, gameCode: "COAST2" };
          await route.fulfill({ response, json: {
            ...status, activeGameSessions: [...status.activeGameSessions, second],
            user: actorChanged ? { ...status.user, id: otherActor } : status.user,
          } });
        });
        await page.route(`**/games/${ADMIN_V2_FIXTURE_GAME_ID}/attendance/today`, (route) => rosterUnavailable
          ? route.fulfill({ status: 503, json: { error: { code: "SERVICE_UNAVAILABLE" } } })
          : route.fallback());
        await page.route(`**/games/${otherGame}/attendance/**`, (route) => {
          if (route.request().method() !== "GET") {
            outOfScopePosts.push(otherGame);
            return route.abort();
          }
          return route.fulfill({ json: { data: { attendanceDate: scanDate, timezone: "Asia/Seoul", attendanceRows: [] } } });
        });
      },
      async serveScan(route, sequence) {
        const request = route.request();
        const body = request.postDataJSON();
        if (sequence === 1) {
          assert.equal(body.playerId, card);
          if (!inFlight) return route.abort();
          await held.promise;
          try { await route.abort(); } catch (error) {
            if (!/abort|cancel|interception|closed/i.test(error.message)) throw error;
          } finally { retired.resolve(); }
          return;
        }
        if (actorChanged) outOfScopePosts.push(otherActor);
        receiptChecks += 1;
        assert.deepEqual(body, { scanReceiptRef: request.headers()["idempotency-key"] });
        if (receiptChecks === 1) {
          if (!committed) return route.fulfill({ status: 409, json: { error: { code: "attendance_scan_receipt_unconfirmed" } } });
          return route.fulfill({ status: 503, json: { error: { code: "attendance_scan_receipt_unavailable" } } });
        }
        return route.fulfill({ json: reply });
      },
    });
    try {
      const { page, scanRequests, errors } = run;
      const input = page.getByRole("textbox", { name: "RFID / scanner input" });
      const status = page.locator("#adminAttendanceScannerStatus");
      const check = page.getByRole("button", { name: "Check original scan", exact: true });
      const journal = () => page.evaluate(() => Object.entries(sessionStorage).filter(([key]) =>
        key.startsWith("econovaria.admin.attendance.recovery.")));
      async function changeClass(name, gameId) {
        const menu = page.getByRole("button", { name: "Open navigation" });
        if (await menu.isVisible()) await menu.click();
        await page.getByRole("button", { name: /Select game,/ }).click();
        await page.getByRole("dialog", { name: "Select game" }).getByRole("button", { name }).click();
        await page.waitForURL((url) => url.searchParams.get("game") === gameId && url.hash === "#attendance");
      }

      await input.fill(card);
      await input.press("Enter");
      if (inFlight) await status.getByText("Checking attendance…", { exact: true }).waitFor();
      else await status.getByText("Scan outcome unconfirmed.", { exact: true }).waitFor();
      await page.waitForFunction(() => Object.entries(sessionStorage)
        .some(([key, value]) => key.startsWith("econovaria.admin.attendance.recovery.") && /^asr_[a-f0-9]{32}$/u.test(value)));
      assert.equal(scanRequests.length, 1);
      const marker = (await scanRequests[0].allHeaders())["idempotency-key"];
      assert.match(marker, /^asr_[a-f0-9]{32}$/u);
      const saved = await journal();
      assert.equal(saved.length, 1);
      assert.match(saved[0][0], /^econovaria\.admin\.attendance\.recovery\.v1\.[a-f0-9]{64}$/u);
      assert.equal(saved[0][1], marker);
      assert.ok(!JSON.stringify(saved).includes(card));
      assert.ok(!JSON.stringify(saved).includes(ADMIN_V2_FIXTURE_GAME_ID));

      rosterUnavailable = inFlight;
      await page.reload({ waitUntil: "domcontentloaded" });
      await status.getByText("Scan outcome unconfirmed.", { exact: true }).waitFor();
      if (inFlight) await page.getByText("Attendance could not be loaded", { exact: true }).waitFor();
      assert.equal(await input.isDisabled(), true);
      assert.equal(await input.inputValue(), "");
      assert.equal(receiptChecks, 0, "Restoring is independent of a deliberate check");
      assert.equal(await status.evaluate((element) => element === document.activeElement), true);
      await page.keyboard.type("SYNTHETIC-SECOND-CARD");
      await page.keyboard.press("Enter");
      assert.equal(scanRequests.length, 1);
      await check.press("Enter");
      await status.getByText(inFlight ? "No receipt has been confirmed for the original scan yet."
        : "The original scan could not be checked. Try again.", { exact: true }).waitFor();
      assert.deepEqual(await journal(), saved);
      await snapshot(page, `attendance-reload-unconfirmed-${viewport.width}.png`);

      if (inFlight) {
        committed = true;
        held.resolve();
        await retired.promise;
        await changeClass(`${otherClassName} · active`, otherGame);
        await page.waitForFunction(() => {
          const input = document.querySelector("#adminAttendanceScannerInput");
          return input && !input.disabled;
        });
        assert.equal(await check.count(), 0);
        assert.deepEqual(await journal(), saved);
        const originalClassName = createAdminV2FixtureSession("ready").activeGameSessions[0].name;
        await changeClass(`${originalClassName} · active`, ADMIN_V2_FIXTURE_GAME_ID);
        await status.getByText("Scan outcome unconfirmed.", { exact: true }).waitFor();
      } else {
        actorChanged = true;
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => {
          const input = document.querySelector("#adminAttendanceScannerInput");
          return input && !input.disabled;
        });
        assert.equal(await check.count(), 0);
        assert.deepEqual(await journal(), saved);
        actorChanged = false;
        await page.reload({ waitUntil: "domcontentloaded" });
        await status.getByText("Scan outcome unconfirmed.", { exact: true }).waitFor();
      }
      assert.equal(scanRequests.length, 2);
      await check.press("Enter");
      await status.getByText(/Reward 12.34 ECO/).waitFor();
      if (inFlight) {
        await page.getByText("Attendance could not be loaded", { exact: true }).waitFor();
        assert.equal(await input.isDisabled(), true);
        assert.equal(await status.evaluate((element) => element === document.activeElement), true);
        await snapshot(page, `attendance-reload-confirmed-before-roster-${viewport.width}.png`);
        rosterUnavailable = false;
        await page.getByRole("button", { name: "Retry Attendance", exact: true }).press("Enter");
      }
      await page.waitForFunction(() => {
        const input = document.querySelector("#adminAttendanceScannerInput");
        return input && !input.disabled && input === document.activeElement;
      });
      assert.deepEqual(await journal(), []);
      assert.equal(scanRequests.length, 3);
      assert.deepEqual(scanRequests.slice(1).map((request) => request.postDataJSON()), Array(2).fill({ scanReceiptRef: marker }));
      assert.ok(scanRequests.every((request) => request.headers()["idempotency-key"] === marker));
      assert.ok(scanRequests.every((request) => request.headers()["x-econovaria-game-id"] === ADMIN_V2_FIXTURE_GAME_ID));
      assert.deepEqual(outOfScopePosts, []);
      assert.deepEqual(errors, []);
      await snapshot(page, `attendance-reload-confirmed-${viewport.width}.png`);
      results.push({ viewport, inFlight, rosterUnavailableDuringCheck: inFlight, classHandoff: inFlight,
        actorHandoff: !inFlight, receiptFocusWithoutRoster: inFlight, scopedOriginalWrites: 1,
        receiptChecks, markerOnlyStorage: true, focusedInput: true });
    } finally {
      held.resolve();
      await run.context.close();
    }
  }
  return results;
}

async function verifyScannerAbandon(browser, fixture, {
  viewports = [{ width: 320, height: 568 }, { width: 1024, height: 540 }],
  applyZoom,
} = {}) {
  const results = [];
  const tab = browser.browserType().name() === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  const abandoned = { data: { ok: true, abandoned: true } };
  const originalReceipt = { data: { ok: true, receipt: {
    player: { displayName: longPlayer.displayName },
    attendance: { attendanceDate: "2026-11-09", status: "present", wasCreated: true,
      timezone: deviceTimeZone, clockedInAt: firstCheckIn },
    reward: { amount: 12.34, currencyCode: "ECO" },
  } } };
  for (const viewport of viewports) {
    const originalWon = viewport.width === 1024;
    const originalStarted = Promise.withResolvers();
    const releaseOriginal = Promise.withResolvers();
    const run = await openAttendance(browser, fixture, viewport, {
      configurePage: (page) => page.clock.setFixedTime(new Date(firstCheckIn)),
      async serveScan(route, sequence) {
        const body = route.request().postDataJSON();
        const key = route.request().headers()["idempotency-key"];
        if (sequence === 1) {
          assert.deepEqual(body, { playerId: "SYNTHETIC-ABANDON-CARD", deviceTimezone: deviceTimeZone,
            expectedAttendanceDate: "2026-11-09" });
          originalStarted.resolve();
          if (!originalWon) await releaseOriginal.promise;
          try { await route.abort(); } catch (error) {
            if (!/abort|cancel|interception|closed/i.test(error.message)) throw error;
          }
          return;
        }
        if (sequence === 2) {
          assert.deepEqual(body, { abandonScanReceiptRef: key });
          return originalWon ? route.fulfill({ json: originalReceipt }) : route.abort();
        }
        assert.equal(originalWon, false);
        assert.deepEqual(body, { scanReceiptRef: key });
        return route.fulfill({ json: abandoned });
      },
    });
    try {
      const { page, scanRequests, errors } = run;
      const input = page.getByRole("textbox", { name: "RFID / scanner input" });
      const status = page.locator("#adminAttendanceScannerStatus");
      const check = page.getByRole("button", { name: "Check original scan", exact: true });
      const end = page.getByRole("button", { name: "End unresolved scan", exact: true });
      const confirm = page.getByRole("alertdialog", { name: "End the original scan?", exact: true });
      const keep = confirm.getByRole("button", { name: "Keep checking", exact: true });
      const endConfirmed = confirm.getByRole("button", { name: "End scan", exact: true });
      const journal = () => page.evaluate(() => Object.entries(sessionStorage).filter(([key]) =>
        key.startsWith("econovaria.admin.attendance.recovery.")));
      const visiblyFocused = async (control) => {
        assert.equal(await control.evaluate((node) => node === document.activeElement && node.matches(":focus-visible")), true);
        assert.equal(await reachable(control), true);
      };
      async function openReview() {
        await end.press("Enter");
        await confirm.waitFor();
        await visiblyFocused(keep);
        assert.match(await confirm.innerText(), /If it already recorded attendance, you’ll see the saved result/);
      }

      await input.fill("SYNTHETIC-ABANDON-CARD");
      await input.press("Enter");
      await originalStarted.promise;
      if (!originalWon) {
        await status.getByText("Checking attendance…", { exact: true }).waitFor();
        await page.reload({ waitUntil: "domcontentloaded" });
        releaseOriginal.resolve();
      }
      await status.getByText("Scan outcome unconfirmed.", { exact: true }).waitFor();
      const zoom = await applyZoom?.(page, run.context);
      const [[, marker]] = await journal();
      assert.match(marker, /^asr_[a-f0-9]{32}$/u);
      assert.equal(scanRequests.length, 1);
      await page.keyboard.press(tab);
      await visiblyFocused(check);
      await page.keyboard.press(tab);
      await visiblyFocused(end);
      const captureName = zoom ? "native-200" : String(viewport.width);

      await openReview();
      await snapshot(page, `attendance-abandon-review-${captureName}.png`);
      await page.keyboard.press("Enter");
      await confirm.waitFor({ state: "hidden" });
      await visiblyFocused(end);
      assert.equal(scanRequests.length, 1, "The safe default makes no request");

      await openReview();
      await page.keyboard.press("Escape");
      await confirm.waitFor({ state: "hidden" });
      await visiblyFocused(end);
      assert.equal(scanRequests.length, 1, "Escape makes no request");

      if (originalWon) {
        await openReview();
        await page.evaluate(() => { window.location.hash = "overview"; });
        await page.getByRole("heading", { level: 1, name: "Overview", exact: true }).waitFor();
        await confirm.waitFor({ state: "hidden" });
        assert.equal(scanRequests.length, 1, "Leaving Attendance retires the open review");
        await page.evaluate(() => { window.location.hash = "attendance"; });
        await status.getByText("Scan outcome unconfirmed.", { exact: true }).waitFor();
      }

      await openReview();
      await page.keyboard.press(tab);
      await visiblyFocused(endConfirmed);
      await page.keyboard.press("Enter");
      await confirm.waitFor({ state: "hidden" });

      if (originalWon) {
        await status.getByText(/Reward 12.34 ECO/).waitFor();
        assert.match(await status.innerText(), /checked in/);
        assert.equal(await status.getByText("Scan ended.", { exact: true }).count(), 0);
      } else {
        await status.getByText("Could not confirm that the scan ended. Check the original scan before scanning again.", { exact: true }).waitFor();
        assert.equal(await input.isDisabled(), true);
        assert.equal((await journal())[0][1], marker);
        await snapshot(page, `attendance-abandon-reply-lost-${captureName}.png`);
        if (!zoom) {
          await page.reload({ waitUntil: "domcontentloaded" });
          await status.getByText("Scan outcome unconfirmed.", { exact: true }).waitFor();
          assert.equal(await input.isDisabled(), true);
        }
        await check.press("Enter");
        await status.getByText("Scan ended.", { exact: true }).waitFor();
        assert.doesNotMatch(await status.innerText(), /Reward [0-9]/);
      }
      await page.waitForFunction(() => {
        const field = document.querySelector("#adminAttendanceScannerInput");
        return field && !field.disabled && field === document.activeElement;
      });
      assert.equal(await reachable(input), true);
      assert.deepEqual(await journal(), []);
      assert.deepEqual(errors, []);
      assert.equal(scanRequests.length, originalWon ? 2 : 3);
      assert.ok(scanRequests.every((request) => request.headers()["idempotency-key"] === marker));
      assert.ok(scanRequests.every((request) => request.headers()["x-econovaria-game-id"] === ADMIN_V2_FIXTURE_GAME_ID));
      await snapshot(page, `attendance-abandon-settled-${captureName}.png`);
      results.push({ viewport, zoom, originalWon, reloadedDuringOriginal: !originalWon, closedWithoutWriting: true, preservedOnMissingReply: !originalWon,
        originalScanWrites: 1, endRequests: 1, checks: originalWon ? 0 : 1, scopedInputFocus: true });
    } finally {
      releaseOriginal.resolve();
      await run.context.close();
    }
  }
  return results;
}

async function verifyScannerResetDuringCorrection(browser, fixture) {
  const results = [];
  const draft = "가상 수업 메모 — synthetic correction draft";
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const run = await openAttendance(browser, fixture, viewport, {
      configurePage: (page) => page.clock.install({ time: new Date(firstCheckIn) }),
    });
    try {
      const { page, reads, writes, errors } = run;
      const route = page.locator('.admin-attendance-route[data-admin-v2-state="ready"]');
      const input = route.getByRole("textbox", { name: "RFID / scanner input" });
      const status = page.locator("#adminAttendanceScannerStatus");
      await input.waitFor();
      await page.clock.pauseAt(new Date("2026-11-10T01:00:35Z"));
      await input.fill("SYNTHETIC-TIMER-CARD");
      await input.press("Enter");
      await status.getByText(/checked in/).waitFor();
      await page.clock.runFor(300);
      await input.waitFor();
      assert.equal(reads.length, 2, "The scheduled roster refresh has completed");
      assert.equal(await input.evaluate((control) => control === document.activeElement), true);
      await input.fill("SYNTHETIC-NEXT-PARTIAL");

      const actions = route.getByRole("region", { name: "Attendance record actions", exact: true });
      const player = actions.getByLabel("Player", { exact: true });
      const correction = actions.getByLabel("Correction", { exact: true });
      const reason = actions.getByLabel("Correction reason", { exact: true });
      await player.selectOption({ label: `${longPlayer.displayName} · ${longPlayer.rosterLabel}` });
      const selection = await player.inputValue();
      await correction.selectOption("excused");
      await reason.fill(draft);
      await reason.evaluate((control) => control.scrollIntoView({ block: "center" }));
      await reason.focus();
      const original = await reason.elementHandle();
      await status.getByText(/checked in/).waitFor();

      await page.clock.runFor(950);
      await status.getByText("Scanner ready.", { exact: true }).waitFor();
      assert.equal(await input.inputValue(), "SYNTHETIC-NEXT-PARTIAL");
      assert.equal(await player.inputValue(), selection);
      assert.equal(await correction.inputValue(), "excused");
      assert.equal(await reason.inputValue(), draft);
      assert.equal(await reason.evaluate((control, prior) => {
        const rect = control.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return control === prior && control === document.activeElement
          && rect.top >= 0 && rect.bottom <= innerHeight && control === hit;
      }, original), true);
      assert.deepEqual(writes.map(({ action }) => action), ["scan"]);
      assert.equal(reads.length, 2);
      await snapshot(page, `attendance-correction-draft-retained-${viewport.width}.png`);

      const sent = page.waitForRequest((request) => request.url().endsWith("/attendance/corrections"));
      await actions.getByRole("button", { name: "Apply correction", exact: true }).press("Enter");
      await sent;
      assert.deepEqual(writes.at(-1), {
        method: "POST", action: "corrections",
        body: { playerId: longPlayer.id, attendanceDate: scanDate, status: "excused", note: draft },
      });
      assert.deepEqual(errors, []);
      results.push({ viewport, draftAndFocusRetained: true, nextScannerInputRetained: true, correctionScopeVerified: true,
        scannerStatusReset: true, reads: reads.length, writes: writes.map(({ action }) => action) });
    } finally {
      await run.context.close();
    }
  }
  return results;
}

async function verifyCorrectionDuringRosterRefresh(browser, fixture) {
  const results = [];
  const draft = "수업 출석 정정 — late bus confirmation";
  const label = `${longPlayer.displayName} · ${longPlayer.rosterLabel}`;
  const sameNamePlayer = { ...longPlayer, id: "51000000-0000-4000-8000-000000000003" };
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const secondRead = Promise.withResolvers();
    const releaseFailure = Promise.withResolvers();
    const thirdRead = Promise.withResolvers();
    const releaseReorder = Promise.withResolvers();
    const fourthRead = Promise.withResolvers();
    const fifthRead = Promise.withResolvers();
    const releaseReplacement = Promise.withResolvers();
    const nextDay = viewport.width === 320;
    function rosterResponse(route, date, rows) {
      return route.fulfill({ json: { data: { attendanceDate: date, timezone: "Asia/Seoul", attendanceRows: rows } } });
    }
    const run = await openAttendance(browser, fixture, viewport, {
      configurePage: (page) => page.clock.setFixedTime(new Date("2026-11-10T10:00:00.000Z")),
      serveRoster(route, index) {
        if (index === 2) {
          secondRead.resolve();
          return releaseFailure.promise.then(() => route.fulfill({ status: 503, json: { code: "service_unavailable" } }));
        }
        if (index === 3) {
          thirdRead.resolve();
          return releaseReorder.promise.then(() => rosterResponse(route, scanDate, attendanceRows.toReversed()));
        }
        if (index === 4) {
          fourthRead.resolve();
          return rosterResponse(route, scanDate, attendanceRows.toReversed());
        }
        if (index === 5) {
          fifthRead.resolve();
          return releaseReplacement.promise.then(() => nextDay
            ? rosterResponse(route, "2026-11-11", attendanceRows)
            : rosterResponse(route, scanDate, [{ ...attendanceRows[0], player: sameNamePlayer }, attendanceRows[1]]));
        }
        return undefined;
      },
    });
    try {
      const { page, reads, writes, errors } = run;
      const attendance = page.locator(".admin-attendance-route");
      const inState = (status) => page.locator(`.admin-attendance-route[data-admin-v2-state="${status}"]`);
      const scanner = attendance.getByRole("textbox", { name: "RFID / scanner input" });
      await inState("ready").waitFor();
      await scanner.fill("SYNTHETIC-HELD-ROSTER");
      await scanner.press("Enter");
      await secondRead.promise;
      await inState("refreshing").waitFor();
      const actions = attendance.getByRole("region", { name: "Attendance record actions", exact: true });
      const player = actions.getByLabel("Player", { exact: true });
      const correction = actions.getByLabel("Correction", { exact: true });
      const reason = actions.getByLabel("Correction reason", { exact: true });
      const apply = actions.getByRole("button", { name: "Apply correction", exact: true });
      await player.selectOption({ label });
      const originalKey = await player.inputValue();
      await correction.selectOption("excused");
      await reason.fill(draft);
      await reason.evaluate((control) => control.scrollIntoView({ block: "center" }));
      await reason.focus();
      const originalReason = await reason.elementHandle();
      assert.equal(await apply.isDisabled(), true);
      releaseFailure.resolve();
      await inState("stale").waitFor();
      assert.equal(await reason.inputValue(), draft);
      assert.equal(await apply.isDisabled(), true);
      assert.deepEqual(writes.map(({ action }) => action), ["scan"]);
      await attendance.getByRole("button", { name: "Retry", exact: true }).press("Enter");
      await thirdRead.promise;
      await inState("refreshing").waitFor();
      await reason.focus();
      releaseReorder.resolve();
      await inState("ready").waitFor();
      assert.equal(await player.locator("option:checked").textContent(), label);
      assert.notEqual(await player.inputValue(), originalKey, "The original player moved to a new roster position.");
      assert.equal(await correction.inputValue(), "excused");
      assert.equal(await reason.inputValue(), draft);
      assert.equal(await reason.evaluate((control, prior) => control === prior && document.activeElement === control, originalReason), true);
      assert.equal(await reachable(reason), true);
      assert.equal(await apply.isEnabled(), true);
      await snapshot(page, `attendance-roster-refresh-draft-${viewport.width}.png`);
      const post = page.waitForRequest((request) => request.url().endsWith("/attendance/corrections"));
      await apply.press("Enter");
      await post;
      await fourthRead.promise;
      await inState("ready").waitFor();
      await actions.getByText("Attendance correction saved.", { exact: true }).waitFor();
      assert.equal(await reason.inputValue(), "");
      assert.equal(await correction.inputValue(), "present");
      assert.deepEqual(writes, [
        { method: "POST", action: "scan", body: { playerId: "SYNTHETIC-HELD-ROSTER", deviceTimezone: deviceTimeZone, expectedAttendanceDate: scanDate } },
        { method: "POST", action: "corrections", body: { playerId: longPlayer.id, attendanceDate: scanDate, status: "excused", note: draft } },
      ]);
      await reason.fill("Unsaved second correction");
      await page.locator(".admin-freshness__refresh").press("Enter");
      await fifthRead.promise;
      await reason.evaluate((control) => control.scrollIntoView({ block: "center" }));
      await reason.focus();
      releaseReplacement.resolve();
      const cleared = attendance.getByText(nextDay
        ? "The attendance date changed. Unsaved changes were cleared."
        : "The selected player is no longer on this roster. Unsaved changes were cleared.", { exact: true });
      await cleared.waitFor();
      assert.equal(await cleared.evaluate((notice) => notice === document.activeElement), true);
      assert.equal(await reachable(cleared), true);
      await snapshot(page, `attendance-roster-refresh-cleared-${viewport.width}.png`);
      assert.equal(await player.inputValue(), "");
      assert.equal(await correction.inputValue(), "present");
      assert.equal(await reason.inputValue(), "");
      assert.equal(await apply.isDisabled(), true);
      assert.equal(await player.getByRole("option", { name: label, exact: true }).count(), 1);
      assert.equal(reads.length, 5);
      assert.equal(writes.length, 2);
      assert.deepEqual(errors, []);
      results.push({ viewport, staleDraftRetained: true, staleWriteBlocked: true, originalFocusRetained: true,
        sameDayPlayerRemapped: true, scopeReplacement: nextDay ? "new-day-same-player" : "same-day-same-name-other-player",
        reads: reads.length, writes: writes.map(({ action }) => action) });
    } finally {
      releaseFailure.resolve();
      releaseReorder.resolve();
      releaseReplacement.resolve();
      await run.context.close();
    }
  }
  return results;
}

async function verifyAttendanceRosterReturn(browser, fixture) {
  const release = Promise.withResolvers();
  const responseSettled = Promise.withResolvers();
  const run = await openAttendance(browser, fixture, { width: 1024, height: 540 }, {
    async serveInitialRoster(route) {
      await release.promise;
      try {
        await route.fulfill({ status: 503, json: { error: { code: "SERVICE_UNAVAILABLE" } } });
      } catch (error) {
        if (!/closed|cancel|interception/i.test(error.message)) throw error;
      } finally {
        responseSettled.resolve();
      }
    },
  });
  const { page, context, reads, writes, errors } = run;
  try {
    const path = `/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/attendance/today`;
    const original = reads[0] || await page.waitForRequest((request) => new URL(request.url()).pathname.endsWith(path));
    await page.getByRole("link", { name: "Overview", exact: true }).first().click();
    await page.getByRole("heading", { level: 1, name: "Overview", exact: true }).waitFor();
    const [replacement] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(path)),
      page.locator('.admin-navigation__link[data-route="attendance"]').click(),
    ]);
    assert.equal(replacement.status(), 200);
    const roster = page.locator('.admin-attendance-route[data-admin-v2-state="ready"]')
      .getByRole("region", { name: "Attendance roster", exact: true });
    await roster.getByText(longPlayer.displayName, { exact: true }).waitFor();
    release.resolve();
    await responseSettled.promise;
    assert.equal(original.failure()?.errorText, "net::ERR_ABORTED");
    assert.deepEqual(reads.map((request) => request.method()), ["GET", "GET"]);
    assert.equal(await roster.locator("tbody tr").count(), 2);
    const headers = await reads[1].allHeaders();
    assert.equal(headers["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
    assert.equal(headers.authorization, undefined);
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
    return { viewport: "1024x540", rosterReads: 2, retiredAborts: 1, rosterRows: 2, writes: 0 };
  } finally {
    release.resolve();
    await context.close();
  }
}

async function verifyAttendanceClassSwitch(browser, fixture, viewport) {
  const firstGame = ADMIN_V2_FIXTURE_GAME_ID;
  const secondGame = "10000000-0000-4000-8000-000000000002";
  const className = "Coastal Attendance Lab";
  const sameDisplayName = longPlayer.displayName;
  const reviewerDraft = "다른 반에 표시하지 않을 합성 정정 사유";
  const checkIn = "2026-11-11T17:15:00.000Z";
  const base = "/functions/v1/web-session-api";
  const today = (game) => `${base}/proxy/games/${game}/attendance/today`;
  const held = Promise.withResolvers();
  const started = Promise.withResolvers();
  const late = Promise.withResolvers();
  const selections = [];
  const scopedReads = [];
  const writes = [];
  const fixtureErrors = [];

  async function finishRetiredRead(route) {
    started.resolve();
    await held.promise;
    try {
      await route.fulfill({ json: { data: { attendanceDate: scanDate, timezone: "Asia/Seoul", attendanceRows } } });
    } catch (error) {
      if (!/abort|cancel|interception|closed/i.test(error.message)) fixtureErrors.push(error.message);
    } finally {
      late.resolve();
    }
  }
  const { page, context, errors } = await openAttendance(browser, fixture, viewport, {
    serveRoster: (route, index) => index === 2 ? finishRetiredRead(route) : undefined,
    async configurePage(page) {
      await page.route(`**${base}/status`, async (route) => {
        const response = await route.fetch();
        const status = await response.json();
        const secondClass = { ...status.activeGameSessions[0], id: secondGame, gameSessionId: secondGame,
          name: className, title: className, gameCode: "COAST2" };
        await route.fulfill({ response, json: { ...status, activeGameSessions: [...status.activeGameSessions, secondClass] } });
      });
      page.on("request", (request) => {
        const { origin, pathname } = new URL(request.url());
        if (origin !== fixture.origin || !pathname.startsWith(base + "/proxy/")) return;
        if (request.method() !== "GET") writes.push(request.method());
        if (pathname === base + "/proxy/session/bootstrap") selections.push(request.headers()["x-econovaria-game-id"]);
        if (pathname === today(firstGame) || pathname === today(secondGame)) {
          scopedReads.push([pathname, request.method(), request.headers()["x-econovaria-game-id"], request.headers().authorization]);
        }
      });
      await page.route(`**${today(secondGame)}`, (route) => route.fulfill({ json: { data: {
        attendanceDate: scanDate, timezone: "America/Los_Angeles", attendanceLocked: false,
        attendanceRows: [{
          player: { ...longPlayer, id: "51000000-0000-4000-8000-000000000004" },
          status: "late", clockedInAt: checkIn, source: "scanner",
        }],
      } } }));
    },
  });
  try {
    const priorActions = page.getByRole("region", { name: "Attendance record actions", exact: true });
    await priorActions.getByLabel("Player", { exact: true }).selectOption({ label: `${longPlayer.displayName} · ${longPlayer.rosterLabel}` });
    await priorActions.getByLabel("Correction", { exact: true }).selectOption("excused");
    await priorActions.getByLabel("Correction reason", { exact: true }).fill(reviewerDraft);
    await page.locator(".admin-freshness__refresh").press("Enter");
    await started.promise;
    assert.equal(await priorActions.getByLabel("Correction reason", { exact: true }).inputValue(), reviewerDraft);
    const menu = page.getByRole("button", { name: "Open navigation" });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole("button", { name: /Select game,/ }).click();
    const [retired] = await Promise.all([
      page.waitForEvent("requestfailed", { predicate: (request) => new URL(request.url()).pathname === today(firstGame), timeout: 10_000 }),
      page.getByRole("dialog", { name: "Select game" }).getByRole("button", { name: `${className} · active` }).click(),
    ]);
    await page.waitForURL((url) => url.searchParams.get("game") === secondGame && url.hash === "#attendance");
    const attendance = page.locator('.admin-attendance-route[data-admin-v2-state="ready"]');
    const roster = attendance.getByRole("region", { name: "Attendance roster", exact: true });
    await roster.getByText(sameDisplayName, { exact: true }).waitFor();
    held.resolve();
    await late.promise;
    assert.match(retired.failure()?.errorText, /abort|cancel/i);
    assert.deepEqual(selections, [firstGame, secondGame]);
    assert.deepEqual(scopedReads, [[today(firstGame), "GET", firstGame, undefined],
      [today(firstGame), "GET", firstGame, undefined], [today(secondGame), "GET", secondGame, undefined]]);
    assert.equal(await roster.locator("tbody tr").count(), 1);
    assert.equal(await roster.locator("time").getAttribute("datetime"), checkIn);
    assert.match(await roster.locator("time").textContent(), /America\/Los_Angeles/);
    const visible = await attendance.innerText();
    assert.doesNotMatch(visible, /Alexandra English Name|51000000-0000-4000/);
    const actions = attendance.getByRole("region", { name: "Attendance record actions", exact: true });
    assert.equal(await actions.getByLabel("Player", { exact: true }).inputValue(), "");
    assert.equal(await actions.getByLabel("Correction", { exact: true }).inputValue(), "present");
    assert.equal(await actions.getByLabel("Correction reason", { exact: true }).inputValue(), "");
    assert.equal(await actions.getByRole("button", { name: "Apply correction", exact: true }).isDisabled(), true);
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
    assert.deepEqual(fixtureErrors, []);
    const widths = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
    assert.equal(widths[0], widths[1]);
    if (evidenceDirectory) {
      await roster.locator("tbody tr").evaluate((row) => row.scrollIntoView({ block: "center", inline: "nearest" }));
      await page.screenshot({ path: path.join(evidenceDirectory, `attendance-class-switch-${viewport.width}x${viewport.height}.png`), animations: "disabled" });
    }
    return { viewport, selectedClasses: selections.length, scopedReads: scopedReads.length, retiredAborts: 1, draftRetired: true,
      currentRows: 1, currentCheckIn: checkIn, lateResponseAttempted: true, writes: writes.length, widths };
  } finally {
    held.resolve();
    await context.close();
  }
}

function reachable(control) {
  return control.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return width > 0 && height > 0 && left >= 0 && left + width <= innerWidth + 1
      && top >= 0 && top + height <= innerHeight + 1
      && element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  });
}

async function verifyAttendanceLayout(run, viewport, { reflowed, capture } = {}) {
  const { page, writes, errors } = run;
  const route = page.locator('.admin-attendance-route[data-admin-v2-state="ready"]');
  await route.waitFor();
  const scanner = route.getByRole("region", { name: "Attendance scanner", exact: true });
  const input = scanner.getByLabel("RFID / scanner input", { exact: true });
  const checkIn = scanner.getByRole("button", { name: "Check In", exact: true });
  const status = scanner.getByRole("status");
  await page.waitForFunction(() => document.activeElement?.id === "adminAttendanceScannerInput");
  assert.equal(await reachable(input), true);
  assert.equal(await reachable(checkIn), true);
  assert.equal(await reachable(status), true);
  await capture?.("scanner");

  await input.fill("SYNTHETIC-LOCAL-CARD");
  if (viewport.width === 320) await checkIn.tap();
  else {
    await page.keyboard.press("Tab");
    assert.equal(await checkIn.evaluate((element) => document.activeElement === element && element.matches(":focus-visible")), true);
    await input.press("Enter");
  }
  await status.getByText(/checked in\./).waitFor();
  await page.waitForFunction(() => document.activeElement?.id === "adminAttendanceScannerInput");
  assert.equal(await reachable(input), true);
  assert.equal(await reachable(status), true);
  await capture?.("receipt");
  assert.equal(writes.length, 1);
  const [{ body, ...request }] = writes;
  assert.deepEqual(request, { method: "POST", action: "scan" });
  assert.deepEqual(Object.keys(body), ["playerId", "deviceTimezone", "expectedAttendanceDate"]);
  assert.equal(body.playerId, "SYNTHETIC-LOCAL-CARD");
  assert.equal(body.deviceTimezone, deviceTimeZone);
  assert.match(body.expectedAttendanceDate, /^\d{4}-\d{2}-\d{2}$/u);
  await status.getByText("Scanner ready.", { exact: true }).waitFor();

  const roster = route.getByRole("region", { name: "Attendance roster", exact: true });
  const search = roster.getByLabel("Find a player", { exact: true });
  const filter = roster.getByLabel("Attendance status", { exact: true });
  const table = roster.locator(".admin-data-table__scroll");
  const widths = await table.evaluate((element) => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
    tableWidth: element.clientWidth,
    tableScrollWidth: element.scrollWidth,
    rowDisplay: getComputedStyle(element.querySelector("tbody tr")).display,
  }));
  assert.equal(widths.documentWidth, widths.viewportWidth);
  assert.equal(widths.tableWidth, widths.tableScrollWidth);
  assert.equal(widths.rowDisplay, reflowed ? "grid" : "table-row");
  await filter.focus();
  for (const name of ["Player", "Status", "Check-in"]) {
    await page.keyboard.press("Tab");
    const sort = roster.getByRole("button", { name: `Sort by ${name}, ascending`, exact: true });
    assert.equal(await sort.evaluate((element) => element === document.activeElement), true);
    assert.equal(await reachable(sort), true);
  }
  await page.keyboard.press("Enter");
  assert.deepEqual(await roster.locator("time").evaluateAll((times) => times.map((time) => time.dateTime)), [firstCheckIn, laterCheckIn]);
  const checkInSort = roster.getByRole("button", { name: "Sort by Check-in, descending", exact: true });
  assert.equal(await checkInSort.evaluate((element) => element === document.activeElement), true);
  await page.keyboard.press("Enter");
  assert.deepEqual(await roster.locator("time").evaluateAll((times) => times.map((time) => time.dateTime)), [laterCheckIn, firstCheckIn]);
  await search.fill("김하늘");
  assert.equal(await roster.locator("tbody tr").count(), 1);
  assert.match(await roster.innerText(), /교실 상황 기록 · LongEnglishAttendanceNote/);
  await roster.locator('tbody [data-column="note"]').evaluate((element) => element.scrollIntoView({ block: "center" }));
  await capture?.("roster");
  await filter.selectOption("absent");
  await roster.getByText("No matching players", { exact: true }).waitFor();
  await roster.getByRole("button", { name: "Clear filters", exact: true }).press("Enter");
  assert.equal(await search.evaluate((element) => element === document.activeElement), true);

  const actions = route.getByRole("region", { name: "Attendance record actions", exact: true });
  const correction = actions.getByRole("button", { name: "Apply correction", exact: true });
  const select = actions.getByLabel("Player", { exact: true });
  assert.equal(await correction.isDisabled(), true);
  await select.selectOption({ label: `${longPlayer.displayName} · ${longPlayer.rosterLabel}` });
  assert.match(await actions.locator('[data-selected="true"]').innerText(), /김하늘/);
  assert.equal(await actions.evaluate((element) => (
    element.scrollWidth <= element.clientWidth + 1 && element.getBoundingClientRect().right <= innerWidth + 1
  )), true);
  await select.focus();
  for (const control of [
    actions.getByLabel("Correction", { exact: true }),
    actions.getByLabel("Correction reason", { exact: true }),
    correction,
    actions.getByLabel("Administrative note", { exact: true }),
    actions.getByRole("button", { name: "Save note", exact: true }),
    actions.getByLabel("Reward adjustment", { exact: true }),
    actions.getByLabel("Reward reason", { exact: true }),
    actions.getByRole("button", { name: "Adjust reward", exact: true }),
  ]) {
    await page.keyboard.press("Tab");
    assert.equal(await control.evaluate((element) => element === document.activeElement), true);
    assert.equal(await reachable(control), true);
  }
  await correction.focus();
  await capture?.("actions");
  if (viewport.width === 1024) {
    await actions.getByLabel("Correction", { exact: true }).selectOption("excused");
    await actions.getByLabel("Correction reason", { exact: true }).fill("Synthetic classroom correction");
    const sent = page.waitForRequest((request) => request.url().endsWith("/attendance/corrections"));
    await correction.press("Enter");
    await sent;
    assert.deepEqual(writes.at(-1), {
      method: "POST", action: "corrections", body: { playerId: longPlayer.id, attendanceDate: scanDate, status: "excused", note: "Synthetic classroom correction" },
    });
  }
  assert.deepEqual(errors, []);
  return { viewport, ...widths, scannerAndReceiptReachable: true, writes: writes.map(({ action }) => action) };
}

// Real DOM/components, synthetic already-authorized data, no database writes.
const fixture = await startAdminV2FixtureServer();
let browser;
try {
  browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}) });
  for (const width of [1280, 390]) {
    const locale = width === 390 ? "ko-KR" : "en-US";
    const deviceTimeZone = "America/Los_Angeles";
    const page = await browser.newPage({ viewport: { width, height: 900 }, locale, timezoneId: deviceTimeZone });
    const errors = []; page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/__attendance-roster-test", (route) => route.fulfill({
      contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta name="viewport" content="width=device-width, initial-scale=1">
      ${["reset", "tokens", "base", "components", "utilities", "routes/attendance"].map((file) => `<link rel="stylesheet" href="/admin/v2/styles/${file}.css">`).join("")}
      </head><body data-admin-ui-version="2"></body></html>`,
    }));
    await page.goto(`${fixture.origin}/__attendance-roster-test`);
    await page.evaluate(async (model) => {
      document.body.replaceChildren();
      const { AttendanceRoute } = await import("/admin/v2/src/routes/attendance/AttendanceRoute.js");
      const mount = () => {
        window.route?.destroy();
        window.route = AttendanceRoute({ state: { status: "ready", data: model },
          scanner: { accepting: false, status: "idle", message: "Synthetic roster" } });
        document.body.replaceChildren(window.route.element);
      };
      window.mountAttendance = mount; mount();
    }, attendanceModel());
    const roster = page.getByRole("region", { name: "Attendance roster", exact: true });
    const search = page.getByLabel("Find a player", { exact: true });
    const status = page.getByLabel("Attendance status", { exact: true });
    const sort = roster.getByRole("button", { name: /^Sort by Player,/ });
    await sort.click(); await sort.click();
    assert.equal(await roster.locator("th").first().getAttribute("aria-sort"), "descending");
    const originalOrder = await roster.locator("tbody th").allTextContents();
    await search.fill("sample");
    assert.equal(await roster.locator("tbody tr").count(), 1);
    assert.match(await roster.innerText(), /Sample Student/);
    await status.selectOption("present");
    assert.match(await roster.innerText(), /No matching players/);
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    assert.equal(await search.inputValue(), "");
    assert.equal(await status.inputValue(), "all");
    assert.equal(await search.evaluate((element) => document.activeElement === element), true);
    assert.equal(await roster.locator("tbody tr").count(), 2);
    assert.equal(await roster.locator("th").first().getAttribute("aria-sort"), "descending");
    assert.deepEqual(await roster.locator("tbody th").allTextContents(), originalOrder);
    await search.fill("class a");
    assert.match(await roster.innerText(), /가상 학생/);
    assert.equal(await roster.locator("tbody tr").count(), 1);
    await search.press("Tab");
    assert.equal(await status.evaluate((element) => document.activeElement === element), true);
    await page.evaluate(() => window.mountAttendance());
    assert.equal(await search.inputValue(), "");
    assert.equal(await roster.locator("tbody tr").count(), 2);

    const clockedInAt = "2026-11-10T01:00:15.000Z";
    await page.evaluate(async ({ clockedInAt, deviceTimeZone }) => {
      window.route.destroy();
      const { createAttendanceController } = await import("/admin/v2/src/routes/attendance/AttendanceController.js");
      let classTimeZone = "Asia/Seoul";
      const api = {
        readAttendance: async () => ({ daily: { attendanceDate: "2026-11-10", timezone: classTimeZone,
          records: [{ player: { displayName: "가상 학생 Class A" }, status: "present", clockedInAt }],
          missingPlayers: [{ displayName: "Sample Student" }],
        } }),
        scanAttendance: async ({ scanValue, deviceTimezone, expectedAttendanceDate }) => {
          window.scanInputs = { scanValue, deviceTimezone };
          return { player: { displayName: "가상 학생 Class A" },
            attendance: { status: "present", wasCreated: true, attendanceDate: expectedAttendanceDate, clockedInAt, timezone: deviceTimeZone } };
        },
        correctAttendance() {}, saveAttendanceNote() {}, adjustAttendanceReward() {}, setAttendanceLock() {},
      };
      const controller = createAttendanceController({
        api, selectedGameId: "10000000-0000-4000-8000-000000000001",
        hasPermission: (key) => key === "attendance.manage",
        onChange: () => document.body.replaceChildren(controller.render().element),
      });
      window.attendanceTiming = { controller, useUnknownClassZone: () => {
        classTimeZone = "invalid/class-zone";
        return controller.load();
      } };
      await controller.load();
    }, { clockedInAt, deviceTimeZone });
    const labels = await page.evaluate(({ locale, clockedInAt, deviceTimeZone }) => Object.fromEntries(
      ["Asia/Seoul", deviceTimeZone, "UTC"].map((timeZone) => [timeZone, `${new Intl.DateTimeFormat(locale, { timeZone,
        year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
      }).format(new Date(clockedInAt))} · ${timeZone}`]),
    ), { locale, clockedInAt, deviceTimeZone });
    if (locale === "ko-KR") assert.match(labels["Asia/Seoul"], /오전 10:00:15/);
    const rowTime = roster.locator("time");
    assert.equal(await rowTime.count(), 1, "Missing student has no synthetic check-in time");
    assert.equal(await rowTime.getAttribute("datetime"), clockedInAt);
    assert.equal(await rowTime.textContent(), labels["Asia/Seoul"]);
    await page.getByText("2026-11-10 · Class time zone Asia/Seoul", { exact: true }).waitFor();
    await page.locator("#adminAttendanceScannerInput").fill("SYNTHETIC-CARD");
    await page.locator("#adminAttendanceScannerInput").press("Enter");
    const scannerStatus = page.locator('#adminAttendanceScannerStatus[data-scanner-status="success"]');
    await scannerStatus.getByText(`present · Recorded ${labels[deviceTimeZone]}`, { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.scanInputs), { scanValue: "SYNTHETIC-CARD", deviceTimezone: deviceTimeZone });
    await page.evaluate(() => window.attendanceTiming.useUnknownClassZone());
    await page.getByText("2026-11-10 · Class time zone unavailable", { exact: true }).waitFor();
    assert.equal(await rowTime.textContent(), labels.UTC);
    assert.equal(await rowTime.getAttribute("datetime"), clockedInAt);
    await page.evaluate(() => window.attendanceTiming.controller.destroy());
    console.log(`${width}px ${locale}: class ${labels["Asia/Seoul"]}, scan ${labels[deviceTimeZone]}, unknown class zone ${labels.UTC}`);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Attendance roster browser: desktop/mobile search, combined status, empty, reset/focus, keyboard, remount PASS");
  if (evidenceDirectory) await mkdir(evidenceDirectory, { recursive: true });
  const layouts = [];
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 540 }, { width: 320, height: 568 }]) {
    const run = await openAttendance(browser, fixture, viewport);
    try {
      layouts.push(await verifyAttendanceLayout(run, viewport, {
        reflowed: viewport.width !== 1440,
        capture: evidenceDirectory ? (section) => run.page.screenshot({
          path: path.join(evidenceDirectory, `attendance-${section}-${viewport.width}x${viewport.height}.png`),
          animations: "disabled",
        }) : undefined,
      }));
    } finally {
      await run.context.close();
    }
  }
  const empty = await openAttendance(browser, fixture, { width: 320, height: 568 }, { empty: true });
  try {
    await empty.page.getByText("No attendance records or active roster", { exact: true }).waitFor();
    const scanner = empty.page.getByRole("region", { name: "Attendance scanner", exact: true });
    assert.equal(await reachable(scanner.getByRole("button", { name: "Check In", exact: true })), true);
    assert.equal(await empty.page.getByRole("region", { name: "Attendance record actions", exact: true }).count(), 0);
    assert.deepEqual(empty.writes, []);
  } finally {
    await empty.context.close();
  }
  const scanRecovery = await verifyScanRecovery(browser, fixture);
  const reloadRecovery = await verifyScannerReloadRecovery(browser, fixture);
  const abandonRecovery = await verifyScannerAbandon(browser, fixture);
  const scannerReset = await verifyScannerResetDuringCorrection(browser, fixture);
  const correctionRefresh = await verifyCorrectionDuringRosterRefresh(browser, fixture);
  const rosterReturn = await verifyAttendanceRosterReturn(browser, fixture);
  const classSwitch = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    classSwitch.push(await verifyAttendanceClassSwitch(browser, fixture, viewport));
  }
  if (evidenceDirectory) await writeFile(path.join(evidenceDirectory, "admin-attendance-layout.json"), JSON.stringify({ layouts, empty: "320x568 passed", rosterReturn, classSwitch, scanRecovery, reloadRecovery, abandonRecovery, scannerReset, correctionRefresh }, null, 2));
  console.log("Mounted Attendance: keyboard and touch scan, receipt, roster, correction, and narrow empty state PASS");
  console.log("Mounted Attendance: deliberate exact scan recovery at 320x568 and 1024x540 PASS");
  console.log("Mounted Attendance: exact receipt after reload, with class and Staff scope PASS");
  console.log("Mounted Attendance: reviewed end, lost response and originally posted receipt PASS");
  console.log("Mounted Attendance: scanner reset retains correction draft and focus at both compact sizes PASS");
  console.log("Mounted Attendance: correction kept through failed and reordered rosters, retired after target change PASS");
  console.log("Mounted Attendance: interrupted roster read through Overview and return PASS");
  console.log("Mounted Attendance: selected-class read retirement at 320x568 and 1024x540 PASS");
} finally {
  await browser?.close(); await fixture.close();
}
