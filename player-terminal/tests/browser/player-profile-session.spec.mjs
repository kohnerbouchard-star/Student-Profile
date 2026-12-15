import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const PLAYER_ID = "INTERNATIONALCLASSROOMMARKETRESEARCHSTUDENTCARDIDENTIFIER20261210";
const PLAYER_NAME = "International classroom market research coordinator · 국제 교실 경제 연구 담당 학생";
const REFRESHED_NAME = "Refreshed profile for the same player · 같은 학생의 새 프로필";
const PRIVATE_ID = "00000000-0000-4000-8000-000000000042";
const GAME = { name: "Classroom trade and environmental economics · 교실 무역 및 환경 경제 수업", status: "active" };
const CSRF = "P".repeat(43);
const EXPIRES = "2099-08-28T03:00:00.000Z";

async function mountProfile(page, baseURL, { expiresAt = EXPIRES, failedRevocation = false } = {}) {
  let name = PLAYER_NAME;
  let refresh;
  let sessionStatus = 200;
  const logout = Promise.withResolvers();
  const requests = [];
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: "econovaria_player_session", value: "v1.profile-fixture.http-only-envelope",
    url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  const player = { playerIdentifier: PLAYER_ID, displayName: PLAYER_NAME, id: PRIVATE_ID, currencyCode: "ECO", status: "active" };
  await page.addInitScript(({ gameSession, player, expiresAt, csrfToken }) => {
    if (new URLSearchParams(location.search).has("api")) {
      sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify({
        authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
        csrfToken, gameSession, player, storedAt: new Date().toISOString(),
      }));
    }
  }, { gameSession: GAME, player, expiresAt, csrfToken: CSRF });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_profile_fixture",
    })};`,
  }));
  await page.route((url) => ["logged-out", "sign-out-unconfirmed"].includes(url.searchParams.get("reason")), (route) => route.fulfill({
    contentType: "text/html", body: "<!doctype html><h1>Player sign in</h1>",
  }));
  await page.route("**/functions/v1/player-web-session-api/**", async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname.replace("/functions/v1/player-web-session-api", "");
    requests.push({ method: request.method(), path: pathname, headers: await request.allHeaders(), body: request.postDataJSON() });
    if (pathname === "/proxy/players/me") {
      if (refresh) {
        const pending = refresh;
        refresh = null;
        await pending.promise;
      }
      if (sessionStatus === 503) return route.fulfill({ status: 503, json: { error: { code: "SERVICE_UNAVAILABLE" } } });
      return route.fulfill({ json: {
        ok: true, player: { ...player, displayName: name }, gameSession: GAME,
        session: { status: "active", expiresAt },
        balances: [{ accountType: "checking", currencyCode: "ECO", balance: 1 }],
      } });
    }
    if (pathname === "/proxy/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "profile-session-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, profile: true }, actions: { logout: true } },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "logout", operations: [{ method: "POST", pathTemplate: "/players/me/session/logout" }] },
      ],
    } });
    if (pathname === "/proxy/players/me/game/dashboard") return route.fulfill({ json: {
      gameSession: GAME, me: { ...player, countryCode: "ECO" }, public: {},
    } });
    if (pathname === "/logout") {
      await logout.promise;
      if (failedRevocation) return route.fulfill({
        status: 502, json: { ok: false, error: { code: "player_session_revocation_failed" } },
        headers: { "set-cookie": "econovaria_player_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0" },
      });
      return route.fulfill({
        json: { ok: true },
        headers: { "set-cookie": "econovaria_player_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0" },
      });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/?api=1#profile");
  return {
    requests, logout,
    holdRefresh() {
      refresh = Promise.withResolvers();
      return refresh;
    },
    setDisplayName(value) { name = value; },
    setSessionStatus(value) { sessionStatus = value; },
  };
}

test("installed compact Profile refreshes read-only details and signs out", async ({ page, baseURL, browserName }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const fixture = await mountProfile(page, baseURL);
  const profile = page.locator('[data-page="profile"]');
  const identity = profile.locator(".player-terminal-profile-identity");
  await expect(identity.getByRole("heading", { name: PLAYER_NAME })).toBeVisible();
  await expect(profile).not.toContainText(PRIVATE_ID);
  await expect(profile).not.toContainText("Connection configuration");
  await expect(profile.locator("input, select, textarea, [contenteditable='true']")).toHaveCount(0);
  const playerId = identity.getByText(PLAYER_ID, { exact: true });
  await expect(playerId).toBeVisible();
  const geometry = await playerId.evaluate((label) => {
    const panel = label.closest("section");
    const bounds = panel.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(label);
    const idEnd = Math.max(...Array.from(range.getClientRects(), (rect) => rect.right));
    const name = panel.querySelector("h3");
    range.setStart(name.firstChild, 0);
    range.setEnd(name.firstChild, "International".length);
    return { viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth,
      panel: [bounds.left, bounds.right], idEnd, nameWidth: name.clientWidth, firstNameWordLines: range.getClientRects().length };
  });
  const refresh = profile.getByRole("button", { name: "Refresh this section" });
  const signOut = profile.getByRole("button", { name: "Sign out", exact: true });
  const actionSizes = () => profile.locator(".player-terminal-session-actions").evaluate((panel) =>
    Array.from(panel.querySelectorAll("button"), (button) => {
      const { width, height } = button.getBoundingClientRect();
      return [width, height];
    }));
  expect(geometry.viewport).toBe(geometry.page);
  expect(geometry.idEnd).toBeLessThanOrEqual(geometry.panel[1]);
  expect(geometry.firstNameWordLines).toBe(1);
  await expect.poll(async () => (await actionSizes()).map((bounds) =>
    bounds.every((dimension) => dimension >= 44))).toEqual([true, true]);
  const actions = await actionSizes();
  await playerId.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("profile-identity.png"), scale: "css", animations: "disabled" });
  await writeFile(testInfo.outputPath("profile-layout.json"), JSON.stringify({ geometry, actions }));

  const beforeRefresh = fixture.requests.length;
  const pendingRefresh = fixture.holdRefresh();
  fixture.setDisplayName(REFRESHED_NAME);
  if (mobile) await refresh.tap();
  else await refresh.press("Enter");
  await expect.poll(() => fixture.requests.length).toBeGreaterThan(beforeRefresh);
  pendingRefresh.resolve();
  await expect(identity.getByRole("heading", { name: REFRESHED_NAME })).toBeVisible();
  // Some touch browsers intentionally leave focus on the document after tapping a button.
  if (!mobile || browserName === "chromium") await expect(refresh).toBeFocused();
  expect(fixture.requests.slice(beforeRefresh).map(({ method, path }) => [method, path])).toEqual([
    ["GET", "/proxy/players/me"],
    ["GET", "/proxy/players/me/capabilities"],
  ]);
  await signOut.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await signOut.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("profile-session.png"), scale: "css", animations: "disabled" });
  if (!mobile) {
    await page.keyboard.press(browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab");
    await expect(signOut).toBeFocused();
  }
  if (mobile) await signOut.tap();
  else await signOut.press("Enter");
  await expect(page.locator("#playerTerminal")).toHaveAttribute("data-player-session-exiting", "true");
  await expect(page.getByRole("status")).toContainText("Please wait while we sign you out.");
  await expect(page.locator("#playerTerminal")).toBeEmpty();
  await expect.poll(() => fixture.requests.filter(({ path }) => path === "/logout").length).toBe(1);
  await expect(profile).toHaveCount(0);
  fixture.logout.resolve();
  await expect(page.getByRole("heading", { name: "Player sign in" })).toBeVisible();
  const writes = fixture.requests.filter(({ method }) => method === "POST");
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ path: "/logout", body: {}, headers: { "x-econovaria-csrf-token": CSRF } });
  expect(writes[0].headers.authorization).toBeUndefined();
  expect(writes[0].headers["x-player-session-token"]).toBeUndefined();
  expect(await page.evaluate(() => sessionStorage.getItem("econovaria.player.auth.v1"))).toBeNull();
  expect((await page.context().cookies(baseURL)).some(({ name }) => name === "econovaria_player_session")).toBe(false);
});

for (const failedRevocation of [true, false]) {
  const reason = failedRevocation ? "sign-out-unconfirmed" : "logged-out";
  test(`Player sign-out owns the redirect past expiry for ${reason}`, async ({ page, baseURL }) => {
    const deadline = Date.now() + 60_000;
    await page.clock.install();
    const fixture = await mountProfile(page, baseURL, { expiresAt: new Date(deadline).toISOString(), failedRevocation });
    const signOut = page.getByRole("button", { name: "Sign out", exact: true });
    await expect(signOut).toBeVisible();
    await page.clock.pauseAt(new Date(deadline - 1000));
    const navigations = [];
    page.on("request", request => {
      if (request.isNavigationRequest()) navigations.push(new URL(request.url()).searchParams.get("reason"));
    });
    await signOut.press("Enter");
    const writes = () => fixture.requests.filter(request => request.method === "POST");
    await expect.poll(() => writes().length).toBe(1);
    await page.clock.runFor(1400);
    await expect(page.getByRole("status")).toContainText("Signing out");
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(navigations).toEqual([]);
    fixture.logout.resolve();
    await page.clock.resume();
    await expect(page.getByRole("heading", { name: "Player sign in" })).toBeVisible();
    expect(navigations).toEqual([reason]);
    expect(writes().map(request => request.path)).toEqual(["/logout"]);
    expect(await page.evaluate(() => sessionStorage.getItem("econovaria.player.auth.v1"))).toBeNull();
  });
}

test("Profile returns keyboard focus to the existing retry control and back after recovery", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const fixture = await mountProfile(page, baseURL);
  const refresh = page.getByRole("button", { name: "Refresh this section" });
  fixture.setSessionStatus(503);
  await refresh.press("Enter");
  await expect(page.getByRole("heading", { name: "This section could not be loaded" })).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry this section" });
  await expect(retry).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath("profile-retry.png"), scale: "css", animations: "disabled" });
  fixture.setSessionStatus(200);
  await page.keyboard.press("Enter");
  await expect(refresh).toBeFocused();
  await expect(page.getByRole("heading", { name: PLAYER_NAME })).toBeVisible();
  expect(fixture.requests.every(({ method }) => method === "GET")).toBe(true);
});
