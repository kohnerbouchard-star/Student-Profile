import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const instant = "2026-07-18T16:03:04.123456+00:00";
const classDay = { attendanceDate: "2026-07-19", timezone: "Asia/Seoul" };
const gameSession = { name: "Fixture class", status: "active" };
const player = { playerIdentifier: "CARD-200", displayName: "Fixture student", currencyCode: "ECO", status: "active" };
const expiresAt = "2099-08-28T03:00:00.000Z";

test.use({ locale: "ko-KR", timezoneId: "America/Los_Angeles" });

for (const tablet of [false, true]) {
  test(`Profile presents scoped class-day attendance ${tablet ? "on tablet" : "at the primary device width"}`, async ({ page, baseURL, browserName }, testInfo) => {
    const mobile = testInfo.project.name.includes("mobile");
    test.skip(tablet && !mobile, "One tablet case uses the touch project");
    await page.setViewportSize(tablet ? { width: 768, height: 950 } : mobile ? { width: 320, height: 568 } : { width: 1024, height: 650 });
    await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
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
      today: { state: "not_recorded", ...classDay },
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
          ok: true, player, gameSession,
          session: { status: "active", expiresAt }, balances: [{ accountType: "checking", currencyCode: "ECO", balance: 1 }],
          attendance: { status: "not_configured", today: mode.today }, availableActions: ["dashboard.view"],
        } });
      }
      if (path === "/players/me/capabilities") {
        return route.fulfill({ json: {
          ok: true, schemaVersion: 1, manifestVersion: "attendance-fixture",
          service: "classroom-api", servingService: "player-api",
          capabilities: { routes: { dashboard: true, profile: true, banking: true }, actions: {} }, endpoints: [
            { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
            { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
            { key: "banking", operations: [{ method: "GET", pathTemplate: "/players/me/ledger" }] },
          ],
        } });
      }
      if (path === "/players/me/game/dashboard") {
        return route.fulfill({ json: { gameSession, me: { ...player, countryCode: "ECO" }, public: {} } });
      }
      if (path === "/players/me/ledger") {
        return route.fulfill({ json: {
          ok: true,
          currentBalances: [{ accountKey: "bac_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", accountKind: "checking",
            currencyCode: "ECO", postedAmount: 12.75, heldAmount: 0, availableAmount: 12.75 }],
          ledgerEntries: [{ entryKey: "ledger_1", accountType: "checking", amount: 2.75, currencyCode: "ECO",
            entryType: "credit", sourceDomain: "attendance", sourceAction: "staff_scan_reward", createdAt: instant }],
        } });
      }
      return route.fulfill({ status: 404, json: {} });
    });

    await page.goto("/?api=1#profile");
    const profile = page.locator('[data-page="profile"]');
    await expect(profile.getByText("Game Code", { exact: true })).toHaveCount(0);
    const todayAttendance = profile.getByText("Attendance · 2026-07-19", { exact: true }).locator("..");
    await expect(todayAttendance).toContainText("No attendance recorded for this class day");
    const refresh = profile.getByRole("button", { name: "Refresh account details" });
    mode.today = { state: "recorded", ...classDay, status: "late", clockedInAt: instant };
    await refresh.press("Enter");
    await expect(refresh).toBeFocused();
    const timestamp = profile.locator("time");
    await expect(timestamp).toHaveAttribute("datetime", instant);
    await expect(timestamp).toContainText(/오전 01:03:04.*Asia\/Seoul/);
    await expect(todayAttendance).toContainText("Late");
    await expect(todayAttendance).toContainText("Attendance recorded at");
    await todayAttendance.evaluate(element => element.scrollIntoView({ block: "center", inline: "nearest" }));
    await expect.poll(() => timestamp.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const lines = [...range.getClientRects()];
      return lines.length > 0 && lines.every(({ left, right, top, bottom }) =>
        left >= 0 && right <= document.documentElement.clientWidth &&
        element.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)));
    })).toBe(true);
    await expect.poll(() => profile.evaluate(element => Math.max(
      element.scrollWidth - element.clientWidth,
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ))).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath("profile-attendance.png"), scale: "css" });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await expect.poll(() => profile.evaluate(element => Math.max(
      element.scrollWidth - element.clientWidth,
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ))).toBeLessThanOrEqual(1);
    await refresh.scrollIntoViewIfNeeded();
    await expect.poll(() => refresh.evaluate(element => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    })).toBe(true);
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });


    mode.today = { state: "recorded", ...classDay, status: "excused", clockedInAt: null };
    await refresh.click();
    await expect(todayAttendance).toContainText("Excused");
    await expect(todayAttendance.locator("time")).toHaveCount(0);
    await expect(todayAttendance).not.toContainText("Attendance recorded at");

    mode.today = { state: "not_recorded", ...classDay, recentCheckIn: {
      attendanceDate: "2026-07-18", clockedInAt: instant,
    } };
    await refresh.click();
    await expect(profile).toContainText("No attendance recorded for this class day");
    const checkIn = profile.getByText("Recent recorded check-in", { exact: true }).locator("..");
    await expect(checkIn).toContainText("Attendance date 2026-07-18");
    await expect(checkIn.locator("time")).toHaveAttribute("datetime", instant);
    await expect(checkIn.locator("time")).toContainText(/오전 01:03:04.*Asia\/Seoul/);
    await checkIn.evaluate(element => element.scrollIntoView({ block: "center", inline: "nearest" }));
    await page.screenshot({ path: testInfo.outputPath("profile-attendance-cross-date.png") });

    mode.today = { state: "not_recorded", ...classDay };
    await refresh.click();
    await expect(profile).toContainText("No attendance recorded");
    await expect(timestamp).toHaveCount(0);
    await expect(checkIn).toHaveCount(0);
    mode.today = { state: "unavailable" };
    await refresh.click();
    await expect(profile).toContainText("Attendance unavailable");
    await expect(timestamp).toHaveCount(0);
    delete mode.today;
    await refresh.click();
    await expect(profile.getByText("Attendance", { exact: true })).toHaveCount(0);
    await expect(profile.getByRole("heading", { name: "Your account" })).toBeVisible();
    await page.goto("/?api=1#banking");
    const banking = page.locator('[data-page="banking"]');
    const reward = banking.locator(".player-terminal-transaction-row").filter({ hasText: "Attendance reward" });
    await expect(reward).toHaveCount(1);
    await expect(reward).toContainText("+ECO 2.75");
    await expect(reward).toContainText("Posted");
    await expect(banking.locator('[data-player-banking-balance="checking:ECO"]')).toContainText("ECO 12.75");
    await reward.scrollIntoViewIfNeeded();
    await expect(reward).toBeInViewport({ ratio: 1 });
    await expect.poll(() => reward.evaluate(element => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return element.scrollWidth - element.clientWidth <= 1
        && element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    })).toBe(true);
    await reward.screenshot({ path: testInfo.outputPath("banking-attendance-reward.png"), scale: "css" });
    expect(sessionReads.length).toBeGreaterThanOrEqual(5);
    expect(methods.every((method) => method === "GET")).toBe(true);
    expect(await page.evaluate(() => document.cookie)).not.toContain("econovaria_player_session");
  });
}
