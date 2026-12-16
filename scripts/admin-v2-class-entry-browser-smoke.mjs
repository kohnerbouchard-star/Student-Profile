import assert from "node:assert/strict";
import path from "node:path";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { startAdminV2FixtureServer, ADMIN_V2_FIXTURE_GAME_ID as gameId } from "./admin-v2-browser-fixture-server.mjs";

const output = process.env.ADMIN_ENTRY_CAPTURE_DIR;
if (output) await mkdir(output, { recursive: true });
const fixture = await startAdminV2FixtureServer();
const { origin } = fixture;

async function check(browser, viewport, scenario) {
  const page = await browser.newPage({ viewport, hasTouch: viewport.width < 1000, reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  const errors = [], scopes = [], writes = [], reads = [];
  const held = Promise.withResolvers(), release = Promise.withResolvers();
  let statusCount = 0;
  const cycle = () => page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    if (!document.querySelector("#adminPreview[hidden][inert]")) throw Error("Uncovered class");
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  const passwordEntry = ["password-exit", "password-create", "missing-list"].includes(scenario);
  const delayedExit = scenario.startsWith("exit-held-");
  const revoked = scenario === "resume-draft-revoked";
  const draft = revoked || scenario === "resume-draft";
  const resume = scenario.startsWith("resume-");
  const creation = scenario.startsWith("created-");
  const retry = scenario.startsWith("created-retry-");
  const attempts = [];
  const lateDenial = scenario === "last-page-denied";
  const denied = scenario === "denied" || lateDenial;
  page.on("pageerror", error => errors.push(error.message));
  async function capture(name) {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.doesNotMatch(await page.locator("body").innerText(), /PRIVATE_FIXTURE_DETAIL/);
    if (output) await page.screenshot({ path: path.join(output, `${viewport.width}-${name}.png`) });
  }
  await page.route("**/*", async route => {
    const req = route.request();
    const { pathname, origin: host } = new URL(req.url());
    if (host !== origin) return route.abort();
    if (pathname === "/functions/v1/web-session-api/logout" && req.method() === "POST") {
      writes.push(pathname);
      if (scenario === "password-exit") {
        assert.equal(req.headers()["x-econovaria-csrf-token"], "C".repeat(43));
        return route.fulfill({ json: { ok: true, code: "signed_out" } });
      }
      if (delayedExit) {
        held.resolve();
        await release.promise;
      }
      if (scenario === "exit-ok" || scenario === "exit-held-ok") return route.fulfill({ json: { ok: true, code: "signed_out" } });
      if (scenario === "exit-invalid") return route.fulfill({ json: {} });
      return route.fulfill({ status: 502, json: { error: { message: "PRIVATE_FIXTURE_DETAIL" } } });
    }
    if (pathname.endsWith("/admin-logout-override.js") && new URL(req.frame().url()).pathname === "/admin/") {
      errors.push("V2 loaded the login-only sign-out helper");
    }
    if (passwordEntry && pathname === "/functions/v1/web-session-api/login" && req.method() === "POST") {
      writes.push(pathname);
      return route.fulfill({ json: { ok: true, session: { authenticated: true } } });
    }
    if ((creation || scenario === "password-create") && pathname.endsWith("/proxy/games") && req.method() === "POST") {
      writes.push(pathname);
      assert.equal(req.headers()["x-econovaria-csrf-token"], "C".repeat(43));
      assert.match(req.headers()["x-idempotency-key"], /^game:/);
      assert.equal(req.postDataJSON().gameName, "Seventh class");
      attempts.push({ key: req.headers()["x-idempotency-key"], body: req.postDataJSON() });
      if (retry && attempts.length === 1) {
        if (scenario === "created-retry-lost") return route.abort();
        const code = scenario === "created-retry-access" ? "staff_onboarding_completion_failed" : "unavailable";
        return route.fulfill({ status: 503, json: { error: { code, message: "PRIVATE_FIXTURE_DETAIL" } } });
      }
      return route.fulfill({ status: 201, json: { ok: true, data: { game: { id: gameId, name: "Seventh class" } } } });
    }
    if (req.method() !== "GET") {
      writes.push(pathname);
      return route.abort();
    }
    if (pathname === "/admin/") {
      // Serve the installed V2 document through the local launcher's entry path.
      return route.fulfill({ response: await route.fetch({ url: origin + "/admin/v2.html" }) });
    }
    if (pathname === "/api/health") return route.fulfill({ json: { ok: true, status: "ready" } });
    if (pathname === "/functions/v1/web-session-api/status") {
      statusCount++;
      // The sign-in page rechecks the same expired session after navigation.
      if (scenario === "resume-expired" && statusCount >= 3) {
        return route.fulfill({ status: 401, json: { ok: false, code: "session_expired" } });
      }
      if (resume && statusCount === 3) {
        if (scenario === "resume-retry" || draft) return route.fulfill({ status: 503, json: { ok: false, message: "PRIVATE_FIXTURE_DETAIL" } });
        if (scenario === "resume-staff" || scenario === "resume-removed") {
          const payload = await (await route.fetch()).json();
          if (scenario === "resume-staff") payload.user.id = "another-teacher";
          else payload.activeGameSessions = [];
          return route.fulfill({ json: payload });
        }
      }
      if (creation || scenario === "pages" || lateDenial || scenario === "missing-list") {
        const payload = await (await route.fetch()).json();
        if (scenario === "missing-list") delete payload.activeGameSessions;
        else payload.activeGameSessions = Array.from({ length: 7 }, (_, i) => ({
          id: i === 6 ? gameId : "classfixturelong" + i, name: "Class " + (i + 1) + " · Northreach International Cooperative Classroom Economy Extended Cohort",
          status: "active",
        }));
        if (creation) {
          if (statusCount === 1 || scenario === "created-delayed") payload.activeGameSessions.pop();
          else if (scenario === "created-offline") {
            return route.fulfill({ status: 503, json: { ok: false, error: { message: "PRIVATE_FIXTURE_DETAIL" } } });
          } else if (scenario === "created-unavailable") delete payload.activeGameSessions;
          else payload.activeGameSessions[6].name = "Seventh class";
        }
        if (lateDenial && statusCount > 2) payload.activeGameSessions = payload.activeGameSessions.slice(1, 5);
        return route.fulfill({ json: payload });
      }
      if (scenario === "expired" && statusCount > 1) {
        return route.fulfill({ status: 401, json: { ok: false, code: "session_expired" } });
      }
      if (scenario.startsWith("late-login") && statusCount === 1) {
        held.resolve();
        await release.promise;
        if (scenario === "late-login-mfa") {
          const response = await route.fetch();
          const payload = await response.json();
          payload.session.assuranceLevel = "aal1";
          return route.fulfill({ response, json: payload });
        }
      }
      if (scenario === "removed" && statusCount > 1) {
        const response = await route.fetch();
        return route.fulfill({ response, json: { ...await response.json(), activeGameSessions: [] } });
      }
    }
    if (pathname.endsWith("/web-session-api/mfa")) {
      errors.push("Retired login started a challenge");
      return route.abort();
    }
    if (pathname.endsWith("/proxy/session/bootstrap")) {
      scopes.push(req.headers()["x-econovaria-game-id"]);
      if (scenario === "resume-late" && scopes.length === 2) {
        held.resolve();
        await release.promise;
      }
      if ((revoked || scenario === "resume-permissions") && scopes.length === 2) {
        const payload = await (await route.fetch()).json();
        payload.data.permissions = payload.data.permissions.filter(key => key !== "market.manage");
        return route.fulfill({ json: payload });
      }
      if (scenario === "changed") {
        held.resolve();
        await release.promise;
      }
      if (scenario === "unavailable" || denied) {
        return route.fulfill({ status: denied ? 403 : 503,
          json: { error: { code: "fixture", message: "PRIVATE_FIXTURE_DETAIL" } } });
      }
      if (scenario === "fallback") {
        const response = await route.fetch();
        const payload = await response.json();
        const other = { id: "differentclassfixture", name: "Unselected class" };
        return route.fulfill({ response, json: { ...payload, data: { ...payload.data, activeGame: other, games: [other] } } });
      }
    } else if (pathname.includes("/proxy/")) reads.push(pathname);
    return route.continue();
  });
  try {
    await page.goto(origin + (passwordEntry ? "/" : "/?mode=admin"), { waitUntil: "domcontentloaded" });
    if (passwordEntry) {
      await page.locator('[data-mode="admin"].mode-tab').click();
      await page.locator("#adminEmail").fill("teacher@example.test");
      await page.locator("#adminAccessCode").fill("fixture-password");
      await page.locator("#adminAccessCode").press("Enter");
      if (scenario !== "missing-list") {
        await page.locator("#adminGameList .game-row").first().waitFor();
        assert.equal(await page.locator("#adminAccessCode").inputValue(), "");
        assert.equal(await page.evaluate(() => sessionStorage.getItem("econovaria.admin.auth.v1")), null);
      }
    }
    if (scenario === "password-exit") {
      await page.locator("#backToAdminLogin").press("Enter");
      await page.waitForSelector("#adminEmail:focus");
      assert.match(await page.locator("#adminMessage").innerText(), /signed out/i);
      assert.equal(await page.evaluate(() => window.readSafeAdminState()), null);
      assert.deepEqual(writes, ["/functions/v1/web-session-api/login", "/functions/v1/web-session-api/logout"]);
    } else if (creation || scenario === "password-create") {
      await page.locator("#createNewAdminGame").press("Enter");
      await page.locator("#adminNewLicenseCode").fill("FAKE-CLASS-CODE");
      await page.locator("#adminNewGameName").fill("Seventh class");
      await page.locator("#adminNewGameTimeZone").selectOption("Asia/Seoul");
      await page.locator("#adminNewGameDifficulty").selectOption("easy");
      await page.locator("#adminCreateGameForm button[type=submit]").press("Enter");
      if (retry) {
        const message = page.locator("#adminNewGameMessage:focus");
        assert.match(await message.innerText(), scenario === "created-retry-access" ? /Game created.*access/ : /couldn’t confirm/);
        assert.match(await message.innerText(), /Keep the same details/);
        assert.equal(await page.locator("#adminNewLicenseCode").inputValue(), "FAKE-CLASS-CODE");
        await capture(scenario + "-recover");
        assert.equal(attempts.length, 1);
        assert.equal(statusCount, 1);
        await page.locator("#adminCreateGameForm button[type=submit]").press("Enter");
      }
      await page.waitForSelector("#adminCreateGameStep.hidden", { state: "attached" });
      if (retry) assert.deepEqual(attempts[1], attempts[0]);
      if (scenario === "password-create") {
        assert.deepEqual(writes, ["/functions/v1/web-session-api/login", "/functions/v1/web-session-api/proxy/games"]);
        assert.match(await page.locator("#selectedGameMessage").innerText(), /Game created/);
      } else if (retry || scenario === "created-listed") {
        assert.equal(await page.locator("#adminGamePageLabel").innerText(), "3 / 3");
        assert.equal(await page.locator("#adminGameList .game-row:focus").getAttribute("data-game-id"), gameId);
        assert.match(await page.locator("#selectedGameMessage").innerText(), /Game created/);
      } else {
        await page.waitForSelector("#adminEmail:focus");
        assert.match(await page.locator("#adminMessage").innerText(), /Game created.*Sign in again/);
        assert.equal(await page.locator("#adminGameList .game-row").count(), 0);
        assert.equal(await page.evaluate(() => sessionStorage.getItem("econovaria.admin.auth.v1")), null);
      }
      assert.equal(await page.locator("#adminNewLicenseCode").inputValue(), "");
      assert.equal(writes.length, retry || passwordEntry ? 2 : 1);
      assert.equal(statusCount, 2);
      assert.deepEqual(scopes, []);
      assert.deepEqual(reads, []);
    } else if (scenario === "missing-list") {
      await page.waitForSelector("#adminEmail:focus");
      assert.match(await page.locator("#adminMessage").innerText(), /couldn’t load your games/);
      assert.equal(await page.locator("#adminAccessCode").inputValue(), "");
      assert.equal(await page.locator("#adminGamesStep").isVisible(), false);
      assert.equal(await page.evaluate(() => sessionStorage.getItem("econovaria.admin.auth.v1")), null);
      assert.deepEqual(writes, ["/functions/v1/web-session-api/login"]);
    } else if (scenario === "pages") {
      const rows = page.locator("#adminGameList .game-row");
      await rows.first().waitFor();
      const savedSession = await page.evaluate(() => JSON.parse(sessionStorage.getItem("econovaria.admin.auth.v1")));
      assert.equal(Object.hasOwn(savedSession, "csrfToken"), false);
      for (const [direction, first] of [["next", 4], ["next", 7], ["previous", 4], ["previous", 1]]) {
        await page.locator("#" + direction + "AdminGames").press("Enter");
        await capture("page-" + direction + first);
        assert.ok(await rows.first().evaluate(row => {
          const list = row.closest("#adminGameList");
          const pane = list.closest(".mode-pane");
          return getComputedStyle(list).overflowY === "auto" && pane && getComputedStyle(pane).overflowY === "visible"
            && pane.scrollTop === 0;
        }), "Only the game list should scroll inside the sign-in panel");
        assert.ok(await rows.evaluateAll(items => items.every(el => el.scrollHeight <= el.clientHeight + 1)),
          "Long names and session labels must fit inside each row");
        assert.ok(await page.locator(".panel-footer").evaluate(el => el.getBoundingClientRect().bottom <= innerHeight),
          "Paging must leave the footer on screen");
        assert.match(await rows.first().innerText(), new RegExp("class " + first, "i"));
        assert.ok(await rows.first().evaluate(el => {
          const box = el.getBoundingClientRect();
          return document.activeElement === el && el.contains(document.elementFromPoint(box.x + 10, box.y + 10))
            && box.bottom <= document.querySelector("#adminGamePagination").getBoundingClientRect().top;
        }), "The first game must be focused and visible above pagination");
        for (let index = 1; index < await rows.count(); index++) {
          // macOS WebKit uses Option–Tab to include buttons with default keyboard settings.
          const optionTab = process.platform === "darwin" && browser.browserType().name() === "webkit";
          await page.keyboard.press(optionTab ? "Alt+Tab" : "Tab");
          assert.ok(await rows.nth(index).evaluate(el => {
            const rect = el.getBoundingClientRect();
            return document.activeElement === el && el.contains(document.elementFromPoint(rect.x + 10, rect.bottom - 8));
          }), "Tab must reveal every game in the scrollable list");
        }
      }
      assert.deepEqual(reads, []);
      assert.equal(statusCount, 1);
    } else if (scenario.startsWith("late-login")) {
      await held.promise;
      await page.locator('[data-mode="player"].mode-tab').click();
      const response = page.waitForResponse(r => r.url().endsWith("/web-session-api/status"));
      release.resolve();
      await (await response).finished();
      await page.locator('[data-mode="admin"].mode-tab').click();
      await page.waitForSelector("#adminLoginStep:not(.hidden)");
      assert.equal(await page.locator("#adminGameList .game-row").count(), 0);
      assert.equal(await page.evaluate(() => sessionStorage.getItem("econovaria.admin.auth.v1")), null);
    } else {
      if (scenario === "exit-list") {
        assert.equal(await page.locator("script[data-econovaria-admin-logout-override]").count(), 1);
        await page.locator("#backToAdminLogin").press("Enter");
      } else {
        if (lateDenial) {
          const next = page.locator("#nextAdminGames");
          await next.press("Enter");
          await next.press("Enter");
          assert.equal(await page.locator("#adminGamePageLabel").innerText(), "3 / 3");
          assert.equal(await page.locator("#adminGameList .game-row:focus").getAttribute("data-game-id"), gameId);
        }
        await page.locator("#adminGameList .game-row").first().press("Enter");
      }
      if (scenario === "changed") {
        await held.promise;
        await page.evaluate(() => window.EconovariaAdminGameSelection.write("differentclassfixture"));
        release.resolve();
      }
      if (scenario.startsWith("exit-")) {
        if (scenario !== "exit-list") {
          await page.locator('.admin-freshness[data-state="ready"]').waitFor();
          await page.locator(".admin-topbar__identity").click();
          page.once("dialog", dialog => dialog.accept());
          await page.getByRole("button", { name: "Sign out", exact: true }).press("Enter");
        }
        if (delayedExit) {
          await held.promise;
          await cycle();
          await page.keyboard.press("Escape");
          await page.getByText("Signing out…", { exact: true }).waitFor();
          assert.equal(await page.locator("[data-admin-v2-composition-root]").count(), 0);
          await capture(scenario);
          if (scenario === "exit-held-timeout") {
            await page.waitForSelector("#adminEmail:focus", { timeout: 15000 });
          }
          release.resolve();
        }
        await page.waitForSelector("#adminEmail:focus");
        const message = await page.locator("#adminMessage").innerText();
        assert.match(message, ["exit-ok", "exit-held-ok"].includes(scenario) ? /signed out/i : /couldn’t confirm sign-out/);
        assert.equal(await page.locator("#adminGameList .game-row").count(), 0);
        assert.equal(await page.evaluate(() => sessionStorage.getItem("econovaria.admin.auth.v1")), null);
        assert.equal(statusCount, scenario === "exit-list" ? 1 : 2);
        assert.deepEqual(writes, ["/functions/v1/web-session-api/logout"]);
      } else if (resume) {
        await page.locator('.admin-freshness[data-state="ready"]').waitFor();
        const reward = page.getByLabel("Present reward", { exact: true });
        const drawer = page.getByRole("dialog", { name: "Notifications", exact: true });
        if (draft) {
          await page.evaluate(() => { location.hash = "settings"; });
          await reward.fill("7.25");
          await page.getByRole("button", { name: /open notifications/i }).press("Enter");
          await drawer.waitFor();
          await page.waitForFunction(() => document.activeElement.closest('[role="dialog"]'));
        } else await page.locator(".admin-topbar__identity").focus();
        await page.evaluate(() => { window.originalRoot = document.querySelector("[data-admin-v2-composition-root]"); });
        await cycle();
        if (scenario === "resume-late") {
          await held.promise;
          await page.evaluate(() => {
            window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
            window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
          });
          release.resolve();
        }
        if (scenario === "resume-expired") {
          await page.waitForSelector("#adminEmail:focus");
          assert.equal(await page.locator("#adminGameList .game-row").count(), 0);
          assert.match(await page.locator("#adminMessage").innerText(), /Sign in again/);
        } else if (scenario === "resume-removed") {
          await page.waitForSelector("#adminGameList .game-row:focus");
          assert.match(await page.locator("#selectedGameMessage").innerText(), /no longer available|couldn’t open/i);
        } else {
          if (scenario !== "resume-late") {
            const button = page.locator("dialog.admin-session-gate button:focus");
            await button.waitFor();
            await page.keyboard.press("Escape");
            assert.equal(await page.locator("#adminPreview").isVisible(), false);
            assert.equal(await button.innerText(), scenario === "resume-retry" || draft ? "Try again" : "Back to games");
            assert.equal(await page.locator("[data-admin-v2-composition-root]").count(), scenario === "resume-retry" || draft ? 1 : 0);
            await capture(scenario);
            await page.keyboard.press("Enter");
          }
          if (revoked) {
            const back = page.locator("dialog.admin-session-gate button:focus");
            await back.filter({ hasText: "Back to games" }).waitFor();
            assert.equal(await back.innerText(), "Back to games");
            assert.equal(await reward.count(), 0);
            assert.equal(await drawer.count(), 0);
            assert.equal(await page.locator("[data-admin-v2-composition-root]").count(), 0);
            assert.deepEqual(writes, []);
            await capture("revoked-after-retry");
            await page.keyboard.press("Enter");
            await page.waitForSelector("#adminGameList .game-row:focus");
          } else if (scenario === "resume-retry" || draft || scenario === "resume-late") {
            if (draft) {
              await drawer.waitFor();
              await page.waitForFunction(() => document.activeElement.closest('[role="dialog"]'));
              assert.ok(await page.locator("#adminPreview").evaluate(el => el.inert));
              await page.keyboard.press("Escape");
              await drawer.waitFor({ state: "hidden" });
              assert.equal(await reward.inputValue(), "7.25");
              assert.ok(await reward.isEditable());
            } else await page.waitForSelector(".admin-topbar__identity:focus");
            assert.ok(await page.evaluate(() => window.originalRoot === document.querySelector("[data-admin-v2-composition-root]")));
            assert.equal(statusCount, 4);
          } else await page.waitForSelector("#adminGameList .game-row:focus");
        }
        assert.deepEqual(scopes, Array(scenario === "resume-expired" ? 1 : scenario === "resume-late" ? 3 : 2).fill(gameId));
      } else if (scenario === "ready") {
        await page.locator('.admin-freshness[data-state="ready"]').waitFor();
        await page.getByRole("heading", { name: "Overview", level: 1, exact: true }).waitFor();
        assert.ok(reads.some(p => p.includes(gameId)));
      } else if (scenario === "expired") {
        await page.waitForSelector("#adminEmail:focus");
        assert.match(await page.locator("#adminMessage").innerText(), /Sign in again/);
        assert.equal(await page.locator("#adminGameList .game-row").count(), 0);
      } else if (scenario === "unavailable" || denied) {
        const gate = page.locator("#adminSessionGate.is-error");
        await gate.waitFor();
        assert.match(await gate.innerText(), denied ? /permission/i : /couldn’t check/i);
        await page.waitForSelector("#adminSessionGate button:focus");
        await capture(scenario);
        await gate.getByRole("button", { name: "Back to games" }).press("Enter");
        await page.waitForSelector("#adminGameList .game-row:focus");
        if (lateDenial) {
          assert.equal(statusCount, 3);
          const games = page.locator("#adminGameList .game-row");
          assert.equal(await page.locator("#adminGamePageLabel").innerText(), "1 / 2");
          assert.equal(await games.first().getAttribute("data-game-id"), "classfixturelong1");
          assert.deepEqual(await games.evaluateAll(rows => rows.map(row => row.dataset.gameId)),
            ["classfixturelong1", "classfixturelong2", "classfixturelong3"]);
          await capture("changed-membership");
          await page.locator("#nextAdminGames").press("Enter");
          assert.equal(await games.count(), 1);
          assert.equal(await games.first().getAttribute("data-game-id"), "classfixturelong4");
          assert.ok(await games.first().evaluate(el => document.activeElement === el));
          assert.equal(await page.locator("#nextAdminGames").isDisabled(), true);
        }
      } else {
        await page.waitForFunction(() => document.querySelector("#adminPreview:not([hidden])") ||
          new URLSearchParams(location.search).get("reason") === "game-unavailable");
        assert.equal(new URL(page.url()).searchParams.get("reason"), "game-unavailable");
        await page.waitForSelector(scenario === "removed" ? "#createNewAdminGame:focus" : "#adminGameList .game-row:focus");
        assert.match(await page.locator("#selectedGameMessage").innerText(), /no longer available|couldn’t open/i);
      }
      if (!resume) assert.deepEqual(scopes, ["expired", "exit-list"].includes(scenario) ? [] : [gameId]);
      if (!resume && scenario !== "ready" && !scenario.startsWith("exit-")) {
        assert.deepEqual(reads, []);
        assert.equal(await page.locator("[data-admin-v2-composition-root]").count(), 0);
      }
    }
    if (await page.locator("#adminGamesStep").isVisible()) {
      const layout = await page.locator("#adminGamesStep").evaluate(step => {
        const footer = document.querySelector(".panel-footer").getBoundingClientRect();
        const panel = step.closest(".login-panel").getBoundingClientRect();
        const buttons = [...step.querySelectorAll("button")].filter(el => el.offsetHeight);
        return buttons.every(el => el.offsetHeight >= 44 && el.scrollWidth <= el.clientWidth + 1)
          && footer.bottom <= panel.bottom + 1 && step.getBoundingClientRect().bottom <= footer.top + 1;
      });
      assert.ok(layout, "The game picker must keep the controls usable and the footer visible");
    }
    await capture(scenario + "-result");
    if (!creation && !scenario.startsWith("exit-") && !passwordEntry) assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
    console.log(viewport.width, scenario, "passed");
  } finally {
    release.resolve();
    await page.close();
  }
}

try {
  for (const [width, height] of [[320, 568], [768, 1024], [1366, 768]]) {
    const tablet = width === 768 && process.env.ADMIN_ENTRY_WEBKIT;
    const browser = tablet ? await webkit.launch({ executablePath: process.env.ADMIN_ENTRY_WEBKIT }) : await chromium.launch();
    try {
      console.log(browser.browserType().name(), browser.version());
      for (const scenario of ["password-exit", "password-create", "resume-draft-revoked", "resume-draft", "exit-held-ok", "exit-held-failed", "exit-held-timeout", "resume-retry", "resume-late", "resume-expired", "resume-permissions", "resume-staff", "resume-removed", "created-retry-lost", "created-retry-access", "created-retry-service", "created-offline", "created-listed", "created-delayed", "created-unavailable", "last-page-denied", "pages", "missing-list", "exit-failed", "exit-ok", "exit-invalid", "exit-list", "fallback", "removed", "changed", "expired", "denied", "unavailable", "late-login", "late-login-mfa", "ready"]) {
        await check(browser, { width, height }, scenario);
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await fixture.close();
}
