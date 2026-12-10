import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const GAME = { name: "Compact Progression class", status: "active" };
const PLAYER = { playerIdentifier: "CARD-42", displayName: "Fixture student · 교실 연구 학생", currencyCode: "ECO", status: "active" };
const CSRF = "G".repeat(43);
const EXPIRES = "2099-08-28T03:00:00.000Z";
const PROGRESSION = "/players/me/progression";
const WORKSHOP = "skl_workshop_basics_v1";
const QUALITY = "skl_quality_control_v1";
const UNLOCK = `${PROGRESSION}/skills/${WORKSHOP}/unlock`;
const TITLE = "Workshop Basics and classroom material planning · 교실 제작 재료 계획과 작업장 기초";
const TIME = "2026-12-10T02:15:00.000Z";
const UNLOCK_ID = `pun_${"d".repeat(32)}`;

async function mountProgression(page, baseURL, { allowUnlock = true } = {}) {
  const writes = [];
  const pending = Promise.withResolvers();
  let reads = 0;
  let unlocked = false;
  const workshop = {
    id: WORKSHOP, category: "Production", track: "production", tier: 1, name: TITLE, cost: 1, minimumLevel: 2,
    prerequisiteSkillId: null, capability: "progression.production.basics", effectBasisPoints: 100, icon: "crafting",
    description: `Review workshop material planning · 제작 재료 계획. Resource: ${"WorkshopMaterialPlanningReference".repeat(4)}`,
  };
  const quality = {
    ...workshop, id: QUALITY, tier: 2, name: "Quality control · 품질 관리", cost: 2, minimumLevel: 6,
    prerequisiteSkillId: WORKSHOP, capability: "progression.production.quality", effectBasisPoints: 150,
    description: "Read quality guidance after the required level and Workshop Basics.",
  };
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: "econovaria_player_session", value: "v1.progression-fixture.http-only-envelope",
    url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: EXPIRES, absoluteExpiresAt: EXPIRES,
    csrfToken: CSRF, gameSession: GAME, player: PLAYER, storedAt: new Date().toISOString() });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_progression_fixture",
    })};`,
  }));
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split("/proxy")[1];
    if (path === "/players/me") return route.fulfill({ json: {
      ok: true, player: PLAYER, gameSession: GAME, session: { status: "active", expiresAt: EXPIRES }, balances: [],
    } });
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "compact-progression-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, progression: true }, actions: { progressionUnlock: allowUnlock } },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "progression", operations: [{ method: "GET", pathTemplate: PROGRESSION }] },
        ...(allowUnlock ? [{ key: "progressionUnlock", operations: [{ method: "POST", pathTemplate: `${PROGRESSION}/skills/:skillId/unlock` }] }] : []),
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession: GAME, me: PLAYER, public: {} } });
    if (path === PROGRESSION && request.method() === "GET") {
      reads++;
      return route.fulfill({ json: { ok: true, data: {
        playerName: PLAYER.displayName, title: "Fixture apprenticeship · 교실 실습", summary: "See the available skills and requirements.",
        level: 3, xp: 250, currentLevelXp: 225, nextLevelXp: 360, skillPoints: unlocked ? 2 : 3,
        reputation: [], milestones: [], achievements: [],
        skills: [{ ...workshop, unlocked, unlockId: unlocked ? UNLOCK_ID : null }, { ...quality, unlocked: false, unlockId: null }],
        licenses: unlocked ? [{
          id: WORKSHOP, name: TITLE, issuer: "Fixture course", description: "Workshop material guidance", status: "Active",
          capability: workshop.capability, icon: workshop.icon,
        }] : [],
      } } });
    }
    if (request.method() === "POST") {
      writes.push({ path, body: request.postDataJSON(), headers: await request.allHeaders() });
      if (allowUnlock && path === UNLOCK) {
        await pending.promise;
        unlocked = true;
        return route.fulfill({ json: {
          ok: true, outcome: "applied", commandId: `pcd_${"e".repeat(32)}`, unlockId: UNLOCK_ID,
          skillId: WORKSHOP, remainingSkillPoints: 2, unlockedAt: TIME,
        } });
      }
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/?api=1#progression");
  return { writes, pending, reads: () => reads };
}

test("installed compact Progression reviews and unlocks an eligible skill once", async ({ page, baseURL, browserName }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  const viewport = mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 };
  await page.setViewportSize(viewport);
  const fixture = await mountProgression(page, baseURL);
  const skillsTab = page.getByRole("tab", { name: "Skills", exact: true });
  if (mobile) await skillsTab.tap();
  else await skillsTab.press("Enter");
  const panel = page.getByRole("tabpanel", { name: "Progression skills" });
  const skillTitle = panel.getByRole("heading", { name: TITLE, exact: true });
  await expect(skillTitle).toBeVisible();
  const skill = skillTitle.locator("xpath=ancestor::article[1]");
  const unlock = skill.locator(`[data-player-skill-unlock="${WORKSHOP}"]`);
  const blocked = panel.locator(`[data-player-skill-unlock="${QUALITY}"]`);
  await expect(blocked).toBeDisabled();
  await expect(panel.getByText(/No guaranteed economic return/).first()).toBeVisible();
  if (!mobile || browserName === "chromium") await expect(skillsTab).toBeFocused();
  const geometry = await skill.evaluate((card) => {
    const measure = (element) => [element.clientWidth, element.scrollWidth, Math.round(element.getBoundingClientRect().height)];
    return {
      viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth,
      panel: measure(card.closest('[role="tabpanel"]')), card: measure(card), copy: measure(card.querySelector("p")),
      submit: measure(card.querySelector("button")),
    };
  });
  expect(geometry.document).toBe(viewport.width);
  for (const [client, scroll] of [geometry.panel, geometry.card, geometry.copy, geometry.submit]) {
    expect(scroll).toBeLessThanOrEqual(client + 1);
  }
  expect(geometry.submit[2]).toBeGreaterThanOrEqual(44);
  expect(fixture.writes).toEqual([]);
  await unlock.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("progression-skill.png"), scale: "css", animations: "disabled" });
  if (mobile) await unlock.tap();
  else await unlock.press("Enter");
  await expect(unlock).toHaveAttribute("aria-busy", "true");
  await expect(unlock).toBeDisabled();
  if (!mobile || browserName === "chromium") await expect(skillTitle).toBeFocused();
  await expect.poll(() => fixture.writes.length).toBe(1);
  await unlock.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  const buttonCenter = await unlock.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
  if (mobile) await page.touchscreen.tap(buttonCenter.x, buttonCenter.y);
  else await page.keyboard.press("Enter");
  expect(fixture.writes).toHaveLength(1);
  const [{ path, body, headers }] = fixture.writes;
  expect(path).toBe(UNLOCK);
  expect(body).toEqual({ idempotencyKey: expect.any(String) });
  expect(headers["idempotency-key"]).toBe(body.idempotencyKey);
  expect(headers["x-econovaria-csrf-token"]).toBe(CSRF);
  expect(headers.authorization).toBeUndefined();
  expect(headers["x-player-session-token"]).toBeUndefined();
  await page.screenshot({ path: testInfo.outputPath("progression-pending.png"), scale: "css", animations: "disabled" });
  fixture.pending.resolve();
  await expect(unlock).toHaveText("Unlocked");
  await expect(panel.getByText("2 points available")).toBeVisible();
  await expect(unlock).toBeDisabled();
  if (!mobile || browserName === "chromium") await expect(skillTitle).toBeFocused();
  expect(fixture.reads()).toBe(2);
  await writeFile(testInfo.outputPath("progression-layout.json"), JSON.stringify(geometry));
  await page.locator(".player-terminal-toast").waitFor({ state: "hidden" });
  await unlock.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("progression-unlocked.png"), scale: "css", animations: "disabled" });
  const licenses = page.getByRole("tab", { name: "Licenses", exact: true });
  if (mobile) await licenses.tap();
  else await licenses.press("Enter");
  const access = page.getByRole("tabpanel", { name: "Progression access skills" });
  await expect(access.getByText(TITLE, { exact: true })).toBeVisible();
  await expect(access.getByText("Active", { exact: true })).toBeVisible();
  expect(fixture.writes).toHaveLength(1);
});

test("compact Progression shows skill requirements without offering an unadvertised command", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const fixture = await mountProgression(page, baseURL, { allowUnlock: false });
  const skillsTab = page.getByRole("tab", { name: "Skills", exact: true });
  if (mobile) await skillsTab.tap();
  else await skillsTab.press("Enter");
  const panel = page.getByRole("tabpanel", { name: "Progression skills" });
  const workshop = panel.getByRole("heading", { name: TITLE, exact: true }).locator("xpath=ancestor::article[1]");
  await expect(workshop).toContainText("No prerequisite skill");
  await expect(workshop).toContainText("No guaranteed economic return");
  const blocked = workshop.getByRole("button", { name: "Unlock", exact: true });
  await expect(blocked).toBeDisabled();
  await expect(blocked).toHaveAttribute("aria-disabled", "true");
  expect(fixture.writes).toHaveLength(0);
});
