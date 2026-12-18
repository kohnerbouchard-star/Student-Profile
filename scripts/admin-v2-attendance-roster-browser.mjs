import assert from "node:assert/strict";
import { chromium } from "playwright";
import { ADMIN_V2_FIXTURE_GAME_ID, createAdminV2FixtureSession, startAdminV2FixtureServer } from "./admin-v2-browser-fixture-server.mjs";
import { attendanceModel } from "./fixtures/admin-attendance-route-harness.mjs";

async function verifyScanRecovery(browser, fixture) {
  const gameId = ADMIN_V2_FIXTURE_GAME_ID;
  const originalDay = "2026-12-15";
  const timezone = "America/Los_Angeles";
  for (const viewport of [{ width: 320, height: 568 }, { width: 768, height: 900 }, { width: 1024, height: 540 }]) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.width <= 768, timezoneId: "Asia/Seoul" });
    try {
      await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
      await context.addInitScript((session) => {
        sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
        localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
      }, createAdminV2FixtureSession("ready"));
      const requests = [];
      const player = { id: "51000000-0000-4000-8000-000000000001", displayName: "Synthetic Student" };
      await context.route(`**/functions/v1/web-session-api/proxy/games/${gameId}/attendance/**`, async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (request.method() === "GET" && path.endsWith("/today")) {
          return route.fulfill({ json: { data: { attendanceDate: originalDay, timezone,
            attendanceRows: [{ player, status: "absent" }], attendanceLocked: false } } });
        }
        assert.ok(path.endsWith("/scan"));
        assert.equal(request.method(), "POST");
        const headers = await request.allHeaders();
        assert.equal(headers["x-econovaria-game-id"], gameId);
        assert.equal(headers.authorization, undefined);
        requests.push({ body: request.postDataJSON(), key: headers["idempotency-key"] });
        switch (requests.length) {
          case 1: return route.abort();
          case 2: return route.fulfill({ status: 409, json: { error: { code: "attendance_scan_receipt_unconfirmed" } } });
          case 3: return route.fulfill({ json: { data: {
            ok: true, gameSession: { id: gameId }, player,
            attendance: { attendanceDate: originalDay, timezone, status: "present", wasCreated: true,
              clockedInAt: "2026-12-16T04:00:00Z" }, reward: { amount: 12.34, currencyCode: "ECO" },
          } } });
          default: return route.fulfill({ status: 404, json: { error: { code: "player_not_found" } } });
        }
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${fixture.origin}/admin/v2.html?game=${gameId}#attendance`);
      const scanner = page.getByRole("region", { name: "Attendance scanner" });
      const input = scanner.getByRole("textbox", { name: "RFID / scanner input" });
      const status = scanner.getByRole("status");
      const check = scanner.getByRole("button", { name: "Check original scan", exact: true });
      await input.fill("SYNTHETIC-ORIGINAL-CARD");
      await input.press("Enter");
      await status.getByText("Scan outcome unconfirmed.", { exact: true }).waitFor();
      assert.equal(await input.isDisabled(), true);
      assert.equal(await status.evaluate((element) => element === document.activeElement), true);
      assert.match(await status.innerText(), /Original class date 2026-12-15 · America\/Los_Angeles/);
      await page.keyboard.type("ANOTHER-HARDWARE-CARD");
      await page.keyboard.press("Enter");
      assert.equal(requests.length, 1, "An unattended scanner cannot trigger the receipt check");
      await page.keyboard.press("Tab");
      assert.equal(await check.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return element === document.activeElement && element.matches(":focus-visible")
          && rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth
          && element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      }), true);
      if (process.env.ATTENDANCE_EVIDENCE_DIR) {
        await page.screenshot({ path: `${process.env.ATTENDANCE_EVIDENCE_DIR}/attendance-unconfirmed-${viewport.width}.png` });
      }
      await page.keyboard.press("Enter");
      await status.getByText("No receipt has been confirmed for the original scan yet.").waitFor();
      assert.equal(await input.isDisabled(), true);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await status.getByText(/Reward 12.34 ECO/).waitFor();
      await page.waitForFunction(() => document.activeElement?.matches("#adminAttendanceScannerInput:not(:disabled)"));
      assert.match(requests[0].key, /^admin\.attendance\.scan\.[a-f0-9-]+\.1$/);
      const initial = { playerId: "SYNTHETIC-ORIGINAL-CARD", deviceTimezone: timezone, expectedAttendanceDate: originalDay };
      const recovery = { originalPlayerId: initial.playerId, deviceTimezone: timezone, expectedAttendanceDate: originalDay, recoverOnly: true };
      assert.deepEqual(requests.map(({ body }) => body), [initial, recovery, recovery]);
      assert.equal(new Set(requests.map(({ key }) => key)).size, 1);
      assert.doesNotMatch(await scanner.innerText(), /SYNTHETIC-ORIGINAL-CARD/);
      await input.fill("SYNTHETIC-MISSING-CARD");
      await input.press("Enter");
      await status.getByText("Scan not recorded.", { exact: true }).waitFor();
      assert.equal(await check.count(), 0);
      assert.notEqual(requests.at(-1).key, requests[0].key);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
}

// Real DOM/components, synthetic already-authorized data, no database writes.
const fixture = await startAdminV2FixtureServer();
let browser;
try {
  browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}) });
  for (const width of [1280, 768, 390, 360]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = []; page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/__attendance-roster-test", (route) => route.fulfill({
      contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta name="viewport" content="width=device-width, initial-scale=1">
      ${["reset", "tokens", "base", "components", "utilities", "routes/attendance"].map((file) => `<link rel="stylesheet" href="/admin/v2/styles/${file}.css">`).join("")}
      </head><body data-admin-ui-version="2"></body></html>`,
    }));
    await page.goto(`${fixture.origin}/__attendance-roster-test`);
    const model = attendanceModel();
    model.attendanceDate = "2026-12-15";
    model.timezone = "America/Los_Angeles";
    model.rows[0].clockedInAt = "2026-12-16T04:00:00Z";
    await page.evaluate(async (model) => {
      document.body.replaceChildren();
      const { AttendanceRoute } = await import("/admin/v2/src/routes/attendance/AttendanceRoute.js");
      window.attendanceActions = [];
      const mount = () => {
        window.route?.destroy();
        window.route = AttendanceRoute({ state: { status: "ready", data: model },
          scanner: { accepting: true, status: "idle", message: "Synthetic roster" },
          onScan: async (value) => { window.attendanceActions.push(["scan", value]); },
          onCorrect: async (...values) => {
            window.attendanceActions.push(["correct", ...values]);
            return { ok: true };
          },
        });
        const root = document.createElement("main");
        root.setAttribute("data-admin-v2-root", "");
        root.append(window.route.element);
        document.body.replaceChildren(root);
      };
      window.mountAttendance = mount; mount();
    }, model);
    const root = page.locator("[data-admin-v2-root]");
    assert.equal(await root.evaluate(element => getComputedStyle(element).isolation), "isolate",
      "The attendance fixture must load the Admin root styles");
    const roster = page.getByRole("region", { name: "Attendance roster", exact: true });
    assert.match(await page.getByRole("region", { name: "Attendance scanner" }).innerText(),
      /2026-12-15 · America\/Los_Angeles/);
    assert.match(await roster.locator("tbody tr").first().innerText(), /8:00:00\s*PM/);
    const search = page.getByLabel("Find a player", { exact: true });
    const status = page.getByLabel("Attendance status", { exact: true });
    const sort = roster.getByRole("button", { name: /^Sort by Player,/ });
    const scanner = page.locator("#adminAttendanceScannerInput");
    const player = page.getByLabel("Player", { exact: true });
    const correction = page.getByRole("button", { name: "Apply correction" });
    for (const size of [100, 200]) {
      await page.evaluate((size) => { document.documentElement.style.fontSize = size + "%"; }, size);
      const overflow = await page.evaluate(() => {
        return Math.max(document.documentElement.scrollWidth - innerWidth,
          ...[...document.querySelectorAll(".admin-attendance-route__scanner, .admin-attendance-route__actions-panel, .admin-attendance-route__roster .admin-data-table__scroll")]
            .map((element) => element.scrollWidth - element.clientWidth));
      });
      assert.ok(overflow <= 1, `Attendance overflows by ${overflow}px at ${width}px and ${size}% text`);
      for (const control of [scanner, player, correction]) {
        await control.scrollIntoViewIfNeeded();
        assert.equal(await control.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        }), true);
      }
    }
    assert.equal(await correction.isDisabled(), true);
    await scanner.fill("SYNTHETIC-SCAN");
    await scanner.press("Enter");
    await player.selectOption("attendance-player-2");
    await page.getByLabel("Correction reason").fill("Synthetic correction");
    await correction.press("Enter");
    await page.getByText("Attendance correction saved.", { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.attendanceActions), [
      ["scan", "SYNTHETIC-SCAN"], ["correct", "attendance-player-2", "present", "Synthetic correction"],
    ]);
    if (process.env.ATTENDANCE_EVIDENCE_DIR && (width === 390 || width === 1280)) {
      await page.screenshot({ path: `${process.env.ATTENDANCE_EVIDENCE_DIR}/attendance-correction-${width}.png` });
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    await sort.press("Enter");
    assert.equal(await sort.evaluate((element) => document.activeElement === element), true);
    await sort.press("Enter");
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
    assert.equal(await roster.locator("tbody tr").first().locator("th, td").count(), 5);
    if (process.env.ATTENDANCE_EVIDENCE_DIR && (width === 390 || width === 1280)) {
      await roster.locator("tbody tr").first().evaluate((row) => row.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: `${process.env.ATTENDANCE_EVIDENCE_DIR}/attendance-roster-${width}.png` });
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  await verifyScanRecovery(browser, fixture);
  console.log("Admin scanner recovery browser: 320/768/1024, original receipt, keyboard and definitive rejection PASS");
  console.log("Attendance roster browser: desktop/mobile search, combined status, empty, reset/focus, keyboard, remount PASS");
} finally {
  await browser?.close(); await fixture.close();
}
