import { readFile } from "node:fs/promises";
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
const REWARD = `rwd_${"a".repeat(32)}`;
const CLAIM = `${PROGRESSION}/rewards/${REWARD}/claim`;
const ACHIEVEMENT = "CrossClassroomTradeAndProductionAchievement · 교실 제작";
const UNLOCK_ID = `pun_${"d".repeat(32)}`;

async function mountProgression(page, baseURL, { allowUnlock = true, points = 3 } = {}) {
  const writes = [];
  const unlockRequest = Promise.withResolvers();
  let unlocked = false;
  let claimed = false;
  let rejected = false;
  const workshop = {
    id: WORKSHOP, category: "Production", track: "production", tier: 1, name: TITLE, cost: 1, minimumLevel: 2,
    prerequisiteSkillId: null, capability: "progression.production.basics", benefitAvailable: true, effectBasisPoints: 0, icon: "crafting",
    description: `Review workshop material planning · 제작 재료 계획. Resource: ${"WorkshopMaterialPlanningReference".repeat(4)}`,
  };
  const quality = {
    ...workshop, id: QUALITY, tier: 2, name: "Quality control · 품질 관리", cost: 2, minimumLevel: 6,
    prerequisiteSkillId: WORKSHOP, capability: "progression.production.quality", effectBasisPoints: 150,
    description: "No connected effect.", benefitAvailable: false,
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
      capabilities: { routes: { dashboard: true, progression: true, crafting: true }, actions: { progressionUnlock: allowUnlock, progressionClaim: true } },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "crafting", operations: [{ method: "GET", pathTemplate: "/players/me/crafting" }] },
        { key: "progressionClaim", operations: [{ method: "POST", pathTemplate: `${PROGRESSION}/rewards/:rewardId/claim` }] },
        { key: "progression", operations: [{ method: "GET", pathTemplate: PROGRESSION }] },
        ...(allowUnlock ? [{ key: "progressionUnlock", operations: [{ method: "POST", pathTemplate: `${PROGRESSION}/skills/:skillId/unlock` }] }] : []),
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession: GAME, me: PLAYER, public: {} } });
    if (path === PROGRESSION && request.method() === "GET") {
      return route.fulfill({ json: { ok: true, data: {
        playerName: PLAYER.displayName, title: "Fixture apprenticeship · 교실 실습", summary: "See the available skills and requirements.",
        level: 3, xp: 250, currentLevelXp: 225, nextLevelXp: 360, skillPoints: points - Number(unlocked) + Number(claimed),
        reputation: [], milestones: [], achievements: [{
          id: "ach_progression_fixture_v1", name: ACHIEVEMENT, description: "Complete a verified workshop job.",
          currentValue: 1, threshold: 1, progressText: "1 / 1", complete: true, completedAt: TIME,
          claimable: !claimed, rewardId: REWARD, rewardKind: "skill_points", rewardAmount: 1,
        }],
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
        await unlockRequest.promise;
        unlocked = true;
        return route.fulfill({ json: {
          ok: true, outcome: "applied", commandId: `pcd_${"e".repeat(32)}`,
          unlock: { id: UNLOCK_ID, skillId: WORKSHOP, remainingSkillPoints: 2, unlockedAt: TIME },
        } });
      }
      if (path === CLAIM) {
        if (!rejected) {
          rejected = true;
          return route.fulfill({ status: 409, json: { error: { code: "progression_reward_unavailable", message: "Reward could not be claimed.", retryable: false } } });
        }
        claimed = true;
        return route.fulfill({ json: { ok: true, outcome: "applied", commandId: `pcd_${"f".repeat(32)}`,
          claim: { rewardId: REWARD, rewardKind: "skill_points", amount: 1, claimedAt: TIME },
        } });
      }
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/?api=1#progression");
  return { writes, unlockRequest };
}

async function expectFocusAfterRefresh(page, heading) {
  // A background publication can follow the command's own refresh.
  const state = await page.evaluate(async () => {
    const result = await globalThis.Econovaria.playerTerminal.refreshResources(["progression"]);
    return result.resourceStatus.progression.state;
  });
  expect(state).toBe("ready");
  await expect(heading).toBeFocused();
  // A shell redraw can also replace the record without a store update.
  await page.evaluate(() => globalThis.Econovaria.playerTerminal.requestRender());
  await expect(heading).toBeFocused();
}

test("Progression explains available and unavailable skills and unlocks Workshop Basics once", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  const fixture = await mountProgression(page, baseURL);
  const overview = page.getByRole("tab", { name: "Overview" });
  const skillsTab = page.getByRole("tab", { name: "Skills" });
  await expect(page.getByText("250 XP", { exact: true })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Level progress" })).toHaveAttribute("aria-valuenow", "19");
  await overview.press("ArrowRight");
  await expect(skillsTab).toBeFocused();
  const panel = page.getByRole("tabpanel", { name: "Skills" });
  const heading = panel.getByRole("heading", { name: TITLE, exact: true });
  const skill = heading.locator("xpath=ancestor::article[1]");
  const unlock = skill.locator(`[data-player-skill-unlock="${WORKSHOP}"]`);
  const unavailable = panel.getByRole("heading", { name: /Quality control/ }).locator("xpath=ancestor::article[1]");
  await expect(unavailable.getByText("Benefit unavailable", { exact: true })).toBeVisible();
  await expect(unavailable.getByRole("button")).toHaveCount(0);
  await expect(skill).toContainText("Unlocks material-planning guidance in Crafting.");
  await expect(skill).toContainText("Required level 2");
  await expect(skill).toContainText("1 skill point");
  await expect(skill.getByRole("link")).toHaveCount(0);

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const zoom of [100, 200]) {
      await page.evaluate((size) => { document.documentElement.style.fontSize = `${size}%`; }, zoom);
      expect(await panel.evaluate((node) => [
        document.documentElement, node, ...node.querySelectorAll("article, h3, li, p, button"),
      ].filter((item) => item.scrollWidth > item.clientWidth + 1)
        .map((item) => ({ tag: item.tagName, name: item.className, width: item.clientWidth, scroll: item.scrollWidth }))),
      `Skills at ${width}px / ${zoom}%`).toEqual([]);
      await unlock.scrollIntoViewIfNeeded();
      await expect(unlock).toBeInViewport({ ratio: 1 });
      if (!mobile && zoom === 100 && [360, 1440].includes(width)) {
        await panel.screenshot({ path: testInfo.outputPath(`${width}-progression-skills.png`), scale: "css", animations: "disabled" });
      }
    }
  }
  await page.setViewportSize({ width: mobile ? 390 : 1440, height: 900 });
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  try {
    if (mobile) await unlock.tap();
    else await unlock.press("Enter");
    await expect(unlock).toBeDisabled();
    await expect(unlock).toHaveAttribute("aria-busy", "true");
    await expect(heading).toBeFocused();
    await expect.poll(() => fixture.writes.length).toBe(1);
    await page.keyboard.press("Enter");
    expect(fixture.writes).toHaveLength(1);
  } finally { fixture.unlockRequest.resolve(); }
  await expect(skill.getByText("Unlocked", { exact: true })).toBeVisible();
  await expect(skill.getByRole("link", { name: "Open Crafting" })).toHaveAttribute("href", "#crafting");
  await expect(panel.getByText("2 points available")).toBeVisible();
  await expect(heading).toBeFocused();
  await expectFocusAfterRefresh(page, heading);
  expect(fixture.writes).toHaveLength(1);
  const [{ path, body, headers }] = fixture.writes;
  expect(path).toBe(UNLOCK);
  expect(body).toEqual({ idempotencyKey: expect.any(String) });
  expect(headers["x-econovaria-csrf-token"]).toBe(CSRF);
  expect(headers["idempotency-key"]).toBe(body.idempotencyKey);
  await skillsTab.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Achievements" })).toBeFocused();
});

test("A rejected reward stays claimable until the updated read records the claim", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize({ width: testInfo.project.name.includes("mobile") ? 360 : 1440, height: 900 });
  const fixture = await mountProgression(page, baseURL);
  await page.getByRole("tab", { name: "Achievements" }).press("Enter");
  const panel = page.getByRole("tabpanel", { name: "Achievements" });
  const heading = panel.getByRole("heading", { name: ACHIEVEMENT });
  const card = heading.locator("xpath=ancestor::article[1]");
  const claim = card.getByRole("button", { name: "Claim reward" });
  await expect(card.getByText("Reward ready", { exact: true })).toBeVisible();
  await expect(card.getByText("1 skill point", { exact: true })).toBeVisible();
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  expect(await card.evaluate((node) => [node, ...node.querySelectorAll("h3, button")].every((item) =>
    item.scrollWidth <= item.clientWidth + 1))).toBe(true);
  await claim.press("Enter");
  await expect.poll(() => fixture.writes.length).toBe(1);
  await expect(claim).toBeEnabled();
  await expect(claim).toBeFocused();
  await expect(card.getByText("Reward ready", { exact: true })).toBeVisible();
  // Force the next read to publish before the shell's queued focus frame.
  await page.clock.install({ time: new Date(Date.parse(TIME) - 60_000) });
  await page.clock.pauseAt(new Date(TIME));
  try {
    await claim.press("Enter");
    await expect(card.getByText("Reward claimed", { exact: true })).toBeVisible();
    await expect(claim).toHaveCount(0);
    await expect(heading).toBeFocused();
    await expectFocusAfterRefresh(page, heading);
  } finally {
    await page.clock.resume();
  }
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await expect(heading).toBeFocused();
  expect(fixture.writes.map(({ path }) => path)).toEqual([CLAIM, CLAIM]);
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  if (testInfo.project.name.includes("mobile")) {
    await panel.screenshot({ path: testInfo.outputPath("phone-progression-reward.png"), scale: "css", animations: "disabled" });
  }
});

test("An available benefit offers no unlock when the game does not advertise that action", async ({ page, baseURL }) => {
  const fixture = await mountProgression(page, baseURL, { allowUnlock: false });
  await page.getByRole("tab", { name: "Skills" }).press("Enter");
  const skill = page.getByRole("heading", { name: TITLE }).locator("xpath=ancestor::article[1]");
  await expect(skill.getByText("Unlock unavailable", { exact: true })).toBeVisible();
  await expect(skill).toContainText("Unlocks material-planning guidance in Crafting.");
  await expect(skill.getByRole("button")).toHaveCount(0);
  expect(fixture.writes).toEqual([]);
});

test("A real benefit remains locked when the player has no points to spend", async ({ page, baseURL }) => {
  const fixture = await mountProgression(page, baseURL, { points: 0 });
  await page.getByRole("tab", { name: "Skills" }).press("Enter");
  const skill = page.getByRole("heading", { name: TITLE }).locator("xpath=ancestor::article[1]");
  await expect(skill.getByText("Locked", { exact: true })).toBeVisible();
  await expect(skill.getByText("1 skill point (not enough points)")).toBeVisible();
  await expect(skill.getByRole("button")).toHaveCount(0);
  expect(fixture.writes).toEqual([]);
});
