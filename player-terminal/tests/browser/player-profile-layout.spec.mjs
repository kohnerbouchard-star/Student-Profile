import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const player = {
  playerIdentifier: "CARD-200",
  displayName: "서울 연구팀 · InternationalClassroomMarketResearchRepresentative",
  currencyCode: "LUM",
  status: "active",
};
const gameSession = { name: "UrbanEconomyAndSustainableClassroomTradeSpringSemester", status: "active" };
const expiresAt = "2099-08-28T03:00:00.000Z";
const authKey = "econovaria.player.auth.v1";
const csrf = "C".repeat(43);

function deferred() {
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  return { wait, release };
}

async function installProfile(page, baseURL) {
  const mode = { player, beforeSessionRead: null, failedRead: false, beforeLogout: null, writes: [] };
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: "econovaria_player_session", value: "v1.profile-fixture.http-only-envelope",
    url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript(({ key, session }) => {
    if (location.hash === "#profile") sessionStorage.setItem(key, JSON.stringify(session));
  }, { key: authKey, session: { authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
    csrfToken: csrf, gameSession, player, storedAt: new Date().toISOString() } });

  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({
    contentType: "application/javascript", body: runtimeConfig,
  }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_profile_fixture",
    })};`,
  }));
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split("/proxy")[1];
    if (path === "/players/me") {
      expect(request.method()).toBe("GET");
      await mode.beforeSessionRead;
      if (mode.failedRead) return route.fulfill({ status: 503, json: {
        error: { code: "player_session_bootstrap_failed", message: "Profile fixture unavailable", retryable: false },
      } });
      return route.fulfill({ json: {
        ok: true, gameSession, player: mode.player, session: { status: "active", expiresAt }, balances: [],
      } });
    }
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "profile-fixture",
      service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, profile: true }, actions: { logout: true } },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "logout", operations: [{ method: "POST", pathTemplate: "/players/me/session/logout" }] },
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession, me: player, public: {} } });
    if (request.method() !== "GET") mode.writes.push(path);
    return route.fulfill({ status: 404, json: {} });
  });
  await page.route("**/functions/v1/player-web-session-api/logout", async (route) => {
    const request = route.request();
    const headers = await request.allHeaders();
    mode.writes.push("/logout");
    expect(request.method()).toBe("POST");
    expect(headers["x-econovaria-csrf-token"]).toBe(csrf);
    expect(headers.cookie).toContain("econovaria_player_session=");
    await mode.beforeLogout;
    return route.fulfill({ json: { ok: true } });
  });
  await page.route("**/*reason=logged-out", (route) => route.fulfill({ body: "Player sign-in" }));
  await page.goto("/?api=1#profile");
  return mode;
}

function accountFact(profile, label) {
  return profile.getByText(label, { exact: true }).locator("..").locator("dd");
}

test("Profile presents signed-in account details and actions without sideways scrolling", async ({ page, baseURL }, testInfo) => {
  const mode = await installProfile(page, baseURL);
  const profile = page.locator('[data-page="profile"]');
  await expect(profile.getByRole("heading", { name: player.displayName })).toBeVisible();

  await expect(accountFact(profile, "Player ID")).toHaveText(player.playerIdentifier);
  await expect(accountFact(profile, "Class")).toHaveText(gameSession.name);
  await expect(accountFact(profile, "Currency")).toHaveText("LUM");
  await expect(accountFact(profile, "Assigned country")).toHaveText("Unavailable");
  await expect(profile.getByText("Game Code", { exact: true })).toHaveCount(0);
  await expect(profile.getByText("Ask your teacher to update your Player ID or reset your Access Code.")).toBeVisible();
  await expect(profile.getByText("API ADAPTER")).toHaveCount(0);
  await expect(profile.locator("form, input")).toHaveCount(0);
  const actions = profile.getByRole("region", { name: "This device" });

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const zoom of [100, 200]) {
      await page.evaluate((size) => { document.documentElement.style.fontSize = `${size}%`; }, zoom);
      expect(await profile.evaluate((node) => {
        const elements = [document.documentElement, node, ...node.querySelectorAll("section, h3, dt, dd, p, button")];
        return elements.filter((element) => element.scrollWidth > element.clientWidth + 1)
          .map((element) => ({ tag: element.tagName, className: element.className, scroll: element.scrollWidth, width: element.clientWidth }));
      }), `Profile at ${width}px / ${zoom}%`).toEqual([]);
      const refresh = actions.getByRole("button", { name: "Refresh account details" });
      const signOut = actions.getByRole("button", { name: "Sign out" });
      await refresh.focus();
      await page.keyboard.press("Tab");
      await expect(signOut).toBeFocused();
      await signOut.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
      await expect(signOut).toBeInViewport({ ratio: 1 });
      if (testInfo.project.name === "chromium-desktop" && zoom === 100 && [360, 1440].includes(width)) {
        await profile.screenshot({ path: testInfo.outputPath(`${width}-profile-after.png`), scale: "css", animations: "disabled" });
      }
    }
  }
  expect(mode.writes).toEqual([]);
});

test("Profile refresh shows pending and failed reads and returns keyboard focus after retry", async ({ page, baseURL }) => {
  const mode = await installProfile(page, baseURL);
  const refresh = page.getByRole("button", { name: "Refresh account details" });
  await expect(refresh).toBeVisible();
  const pending = deferred();
  mode.beforeSessionRead = pending.wait;
  mode.failedRead = true;
  try {
    await refresh.press("Enter");
    await expect(page.getByRole("status", { name: "Loading account details" })).toBeVisible();
    await expect(page.getByRole("heading", { name: player.displayName })).toHaveCount(0);
  } finally { pending.release(); }
  await expect(page.getByRole("heading", { name: "Couldn’t load your account details" })).toBeVisible();
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeFocused();
  mode.failedRead = false;
  mode.player = { ...player, playerIdentifier: "CARD-201" };
  await retry.press("Enter");
  await expect(accountFact(page.locator('[data-page="profile"]'), "Player ID")).toHaveText("CARD-201");
  await expect(refresh).toBeFocused();
  expect(mode.writes).toEqual([]);
});

test("Profile Sign out uses the existing confirmed session exit", async ({ page, baseURL }) => {
  const mode = await installProfile(page, baseURL);
  const pending = deferred();
  mode.beforeLogout = pending.wait;
  try {
    await page.locator('[data-page="profile"]').getByRole("button", { name: "Sign out" }).press("Enter");
    await expect(page.getByText("Signing out…")).toBeVisible();
    await expect.poll(() => mode.writes).toEqual(["/logout"]);
  } finally { pending.release(); }
  await expect(page).toHaveURL(/reason=logged-out/u);
  expect(await page.evaluate((key) => sessionStorage.getItem(key), authKey)).toBeNull();
});
