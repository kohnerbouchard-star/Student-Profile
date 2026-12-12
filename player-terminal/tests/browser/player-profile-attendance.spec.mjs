import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const instant = "2026-07-18T16:03:04.123456+00:00";
const classDay = { attendanceDate: "2026-07-19", timezone: "Asia/Seoul" };
const gameSession = { name: "Fixture class", status: "active" };
const player = { playerIdentifier: "CARD-200", displayName: "Fixture student", currencyCode: "ECO", status: "active" };
const expiresAt = "2099-08-28T03:00:00.000Z";

test.use({ locale: "ko-KR", timezoneId: "America/Los_Angeles" });

test("Profile presents the scoped class-day attendance and its recorded time", async ({ page, baseURL, browserName }, testInfo) => {
  if (testInfo.project.name.includes("mobile")) await page.setViewportSize({ width: 320, height: 568 });
  await page.context().addCookies([{
    name: "econovaria_player_session", value: "v1.attendance-fixture.http-only-envelope",
    url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
    csrfToken: "C".repeat(43), gameSession, player, storedAt: new Date().toISOString() });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({
    contentType: "application/javascript", body: runtimeConfig,
  }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_attendance_fixture",
    })};`,
  }));
  const mode = {
    today: { state: "recorded", ...classDay, status: "late", clockedInAt: instant },
    countryAssignment: { code: "NORTHREACH", name: "Northreach", capital: "Frostgate" },
  };
  const methods = [];
  const sessionReads = [];
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split("/proxy")[1];
    methods.push(request.method());
    if (path === "/players/me") {
      const headers = await request.allHeaders();
      expect(headers.authorization).toBeUndefined();
      expect(headers["x-player-session-token"]).toBeUndefined();
      if (browserName === "webkit") {
        const cookies = await page.context().cookies(baseURL);
        expect(cookies).toContainEqual(expect.objectContaining({ name: "econovaria_player_session", httpOnly: true }));
      } else {
        expect(headers.cookie).toContain("econovaria_player_session=");
      }
      sessionReads.push(path);
      return route.fulfill({ json: {
        ok: true, player: { ...player, countryAssignment: mode.countryAssignment }, gameSession,
        session: { status: "active", expiresAt }, balances: [{ accountType: "checking", currencyCode: "ECO", balance: 1 }],
        attendance: { status: "not_configured", today: mode.today }, availableActions: ["dashboard.view"],
      } });
    }
    if (path === "/players/me/capabilities") {
      return route.fulfill({ json: {
        ok: true, schemaVersion: 1, manifestVersion: "attendance-fixture",
        service: "classroom-api", servingService: "player-api",
        capabilities: { routes: { dashboard: true, profile: true }, actions: {} }, endpoints: [
          { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
          { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        ],
      } });
    }
    if (path === "/players/me/game/dashboard") {
      return route.fulfill({ json: { gameSession, me: { ...player, countryCode: "ECO" }, public: {} } });
    }
    return route.fulfill({ status: 404, json: {} });
  });

  await page.goto("/?api=1#profile");
  const profile = page.locator('[data-page="profile"]');
  const country = profile.getByText("Assigned country", { exact: true }).locator("..");
  await expect(country).toContainText("Northreach · Frostgate");
  await expect(profile.getByText("Game Code", { exact: true })).toHaveCount(0);
  const timestamp = profile.locator("time");
  await expect(timestamp).toHaveAttribute("datetime", instant);
  await expect(timestamp).toContainText(/오전 01:03:04.*Asia\/Seoul/);
  await expect(profile).toContainText("Attendance · 2026-07-19");
  const todayAttendance = profile.getByText("Attendance · 2026-07-19", { exact: true }).locator("..");
  await expect(todayAttendance).toContainText("Late");
  await expect(todayAttendance).toContainText("Attendance recorded at");
  await timestamp.scrollIntoViewIfNeeded();
  await expect.poll(() => timestamp.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const lines = [...range.getClientRects()];
    return lines.length > 0 && lines.every(({ left, right, top, bottom }) =>
      left >= 0 && right <= document.documentElement.clientWidth &&
      element.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)));
  })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("profile-attendance.png") });

  mode.today = { state: "recorded", ...classDay, status: "excused", clockedInAt: null };
  mode.countryAssignment = null;
  await profile.getByRole("button", { name: "Refresh this section" }).click();
  await expect(todayAttendance).toContainText("Excused");
  await expect(country).toContainText("No country assigned");
  await expect(todayAttendance.locator("time")).toHaveCount(0);
  await expect(todayAttendance).not.toContainText("Attendance recorded at");

  mode.today = { state: "not_recorded", ...classDay, recentCheckIn: {
    attendanceDate: "2026-07-18", clockedInAt: instant,
  } };
  delete mode.countryAssignment;
  await profile.getByRole("button", { name: "Refresh this section" }).click();
  await expect(profile).toContainText("No attendance recorded for this class day");
  await expect(country).toContainText("Country assignment unavailable");
  const checkIn = profile.getByText("Recent recorded check-in", { exact: true }).locator("..");
  await expect(checkIn).toContainText("Attendance date 2026-07-18");
  await expect(checkIn.locator("time")).toHaveAttribute("datetime", instant);
  await expect(checkIn.locator("time")).toContainText(/오전 01:03:04.*Asia\/Seoul/);
  await checkIn.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("profile-attendance-cross-date.png") });

  mode.today = { state: "not_recorded", ...classDay };
  await profile.getByRole("button", { name: "Refresh this section" }).click();
  await expect(profile).toContainText("No attendance recorded");
  await expect(timestamp).toHaveCount(0);
  await expect(checkIn).toHaveCount(0);
  mode.today = { state: "unavailable" };
  await profile.getByRole("button", { name: "Refresh this section" }).click();
  await expect(profile).toContainText("Attendance unavailable");
  await expect(timestamp).toHaveCount(0);
  delete mode.today;
  await profile.getByRole("button", { name: "Refresh this section" }).click();
  await expect(profile.getByText("Attendance", { exact: true })).toHaveCount(0);
  await expect(profile.getByRole("heading", { name: "Your account" })).toBeVisible();
  expect(sessionReads.length).toBeGreaterThanOrEqual(5);
  expect(methods.every((method) => method === "GET")).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain("econovaria_player_session");
});
