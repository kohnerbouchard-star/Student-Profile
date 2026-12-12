import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const gameSession = { name: "Story reply class", status: "active" };
const player = { playerIdentifier: "CARD-42", displayName: "Story fixture player", currencyCode: "NRC", status: "active" };
const csrf = "S".repeat(43);
const expiresAt = "2099-08-25T01:03:00.000Z";
const deliveredAt = "2026-12-10T01:00:00.000Z";
const respondBy = "2026-12-10T01:18:00.123456Z";
const storyPath = "/players/me/story-deliveries";
const notificationsPath = "/players/me/notifications";
const key = (prefix, digit) => prefix + "_" + digit.repeat(32);
const first = {
  deliveryId: key("ndl", "1"), notificationId: key("ntf", "1"), category: "story",
  title: "Review the winter supply plan · 겨울 물자 계획", summary: "Check the new delivery schedule with your classroom team.",
  priority: "major", displayMode: "modal_immediate", publishedAt: deliveredAt, deliveredAt,
  seenAt: deliveredAt, acknowledgedAt: null, requiresAcknowledgement: true,
  content: { videoAssetKey: "fixture-text-briefing", posterAssetKey: null, tone: "briefing", act: 1, sequence: 1 },
};
const next = { ...first, deliveryId: key("ndl", "2"), notificationId: key("ntf", "2"), title: "Next class briefing" };
const firstStatePath = storyPath + "/" + first.deliveryId + "/state";

function latch() {
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  return { wait, release };
}

function endpoint(key, pathTemplate, method = "GET") {
  return { key, operations: [{ method, pathTemplate }] };
}

function responseState(item, action) {
  return {
    deliveryId: item.deliveryId, notificationId: item.notificationId,
    deliveredAt, seenAt: deliveredAt, requiresAcknowledgement: item.requiresAcknowledgement,
    acknowledgedAt: action === "acknowledged" ? deliveredAt : null,
    dismissedAt: action === "dismissed" ? deliveredAt : null,
  };
}

async function mountStory(page, baseURL, testInfo, scenario) {
  const isDismissal = scenario === "lost-dismissal";
  const exactStatus = ["exact-acknowledgement", "restricted-check", "exact-missing", "seen-conflict"].includes(scenario);
  const delivery = { ...first, requiresAcknowledgement: !isDismissal,
    ...(scenario === "expired" ? { respondBy } : {}),
    ...(scenario === "seen-conflict" ? { seenAt: null } : {}),
  };
  let prerequisitesMet = false;
  const historyRead = latch();
  await page.setViewportSize(testInfo.project.name.includes("mobile")
    ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: "econovaria_player_session", value: "v1.story-response-fixture.http-only-envelope", url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
    csrfToken: csrf, gameSession, player, storedAt: new Date().toISOString() });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript", body: "window.__ECONOVARIA_RUNTIME_CONFIG__ = " + JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_story_recovery_fixture",
    }) + ";",
  }));
  const calls = [];
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split("/proxy")[1];
    const method = request.method();
    const body = request.postDataJSON();
    const status = url.searchParams.get("status");
    calls.push({ method, path, body, status });
    if (path === "/players/me") return route.fulfill({ json: {
      ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [],
    } });
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "story-recovery-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true }, actions: { storyDeliveryState: true } },
      endpoints: [
        endpoint("bootstrap", "/players/me"),
        endpoint("dashboard", "/players/me/game/dashboard"),
        endpoint("countries", "/players/me/world/countries"),
        endpoint("notifications", notificationsPath),
        endpoint("storyDeliveries", storyPath),
        endpoint("storyDeliveryState", storyPath + "/:deliveryId/state", "POST"),
        ...(exactStatus ? [endpoint("storyDeliveryStatus", storyPath + "/:deliveryId/state")] : []),
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession, me: player, public: {} } });
    if (path === "/players/me/world/countries") return route.fulfill({ json: { countries: [] } });
    if (path === storyPath) {
      const pending = [delivery, next].filter((item) => {
        const responded = calls.some((call) => call.method === "POST" && call.path === `${storyPath}/${item.deliveryId}/state`);
        return !responded || (item === delivery && scenario === "prerequisite_pending" && prerequisitesMet);
      });
      return route.fulfill({ json: { ok: true, admission: "active_session", items: pending } });
    }
    if (path === notificationsPath) {
      const all = status === "all";
      const readCount = calls.filter((call) => call.path === path && call.status === "all").length;
      if (all) {
        expect(url.searchParams.get("limit")).toBe("50");
        expect(method).toBe("GET");
        expect(request.postData()).toBeNull();
      }
      if (all && readCount > 1) await historyRead.wait;
      const expectedAction = isDismissal ? "dismissed" : "acknowledged";
      const notification = (item, action) => ({
        ...responseState(item, action), notificationType: "story_cutscene",
      });
      const items = !all ? [] : readCount === 1 ? [
        notification(next, expectedAction),
        { ...notification(delivery, expectedAction), notificationId: key("ntf", "9") },
      ] : [notification(delivery, expectedAction)];
      return route.fulfill({ json: {
        ok: true, page: { returned: items.length, hasMore: false, nextCursor: null }, summary: { unreadCount: 0 }, items,
      } });
    }
    if (method === "GET" && path === firstStatePath && exactStatus) {
      expect(url.search).toBe("");
      expect(request.postData()).toBeNull();
      const headers = await request.allHeaders();
      expect(headers.authorization).toBeUndefined();
      expect(headers["x-player-session-token"]).toBeUndefined();
      expect(headers["x-game-session-id"]).toBeUndefined();
      const reads = calls.filter((call) => call.path === path && call.method === "GET").length;
      if (reads > 1) await historyRead.wait;
      if (scenario === "seen-conflict") return route.fulfill({ json: { ok: true,
        delivery: { ...responseState(delivery, "seen"), seenAt: null, eligibility: "available" },
      } });
      if (scenario === "exact-missing" && reads === 1) return route.fulfill({ status: 404, json: { error: {
        code: "player_story_delivery_not_found", message: "Raw fixture missing delivery", retryable: false,
      } } });
      const recorded = responseState(delivery, "acknowledged");
      const exact = scenario === "restricted-check"
        ? { ...(reads === 1 ? responseState(delivery, "seen") : recorded), eligibility: "expired" }
        : reads === 1 && scenario === "exact-acknowledgement" ? { ...recorded, notificationId: next.notificationId } : recorded;
      return route.fulfill({ json: { ok: true, delivery: exact } });
    }
    if (path === firstStatePath || path === storyPath + "/" + next.deliveryId + "/state") {
      expect(method).toBe("POST");
      const headers = await request.allHeaders();
      if (page.context().browser()?.browserType().name() !== "webkit" || headers.cookie) {
        expect(headers.cookie).toContain("econovaria_player_session=");
      }
      expect(headers.authorization).toBeUndefined();
      expect(headers["x-econovaria-csrf-token"]).toBe(csrf);
      const item = path === firstStatePath ? delivery : next;
      const attempt = calls.filter((call) => call.path === path && call.method === "POST").length;
      if (item === delivery && attempt === 1) {
        if (["expired", "prerequisite_pending", "seen-conflict"].includes(scenario)) return route.fulfill({ status: 409, json: { error: {
          code: `player_story_delivery_${scenario === "seen-conflict" ? "conflict" : scenario}`,
          message: "Raw fixture conflict", retryable: false,
        } } });
        if (scenario === "rejected") return route.fulfill({ status: 400, json: { error: {
          code: "invalid_player_story_delivery_request", message: "raw fixture rejection", retryable: false,
        } } });
        if (scenario === "lost-dismissal") return route.fulfill({ json: {
          ok: true, action: body.action, delivery: responseState(delivery, "seen"),
        } });
        return route.fulfill({ status: 503, json: { error: {
          code: "player_story_delivery_service_unavailable", message: "raw fixture unavailable", retryable: true,
        } } });
      }
      return route.fulfill({ json: { ok: true, action: body.action, delivery: responseState(item, body.action) } });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  return { calls, historyRead, releasePrerequisite: () => { prerequisitesMet = true; } };
}

for (const scenario of ["rejected", "lost-acknowledgement", "lost-dismissal", "exact-acknowledgement"]) {
  test("installed Story response recovery distinguishes " + scenario, async ({ page, baseURL }, testInfo) => {
    const { calls, historyRead } = await mountStory(page, baseURL, testInfo, scenario);
    const activate = async (control) => {
      if (testInfo.project.use.hasTouch) {
        await control.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
        await control.tap();
      } else {
        await control.focus();
        await control.press("Enter");
      }
    };
    const writes = () => calls.filter(({ method }) => method === "POST").map(({ path, body }) => ({ path, body }));
    const pageReads = () => calls.filter(({ path, status }) => path === notificationsPath && status === "all");
    const recoveryReads = scenario === "exact-acknowledgement"
      ? () => calls.filter(({ path, method }) => path === firstStatePath && method === "GET")
      : pageReads;
    const action = scenario === "lost-dismissal" ? "dismissed" : "acknowledged";
    const actionPost = { path: firstStatePath, body: { action } };
    const dialog = page.locator(".player-story-cutscene-modal");
    const firstAction = dialog.locator('.player-terminal-modal-footer [data-player-story-action="' + action + '"]');
    const check = dialog.getByRole("button", { name: "Check response status" });
    await page.goto("/?api=1#dashboard");
    await expect(dialog.getByRole("heading", { name: first.title })).toBeVisible();
    await activate(firstAction);
    if (scenario === "rejected") {
      await expect(dialog.getByRole("alert")).toHaveText("Your response wasn’t accepted.");
      await expect(firstAction).toBeEnabled();
      await expect(firstAction).toBeFocused();
      await expect(check).toHaveCount(0);
      expect(recoveryReads()).toHaveLength(0);
      expect(writes()).toEqual([actionPost]);
      await activate(firstAction);
      await expect(dialog.getByRole("heading", { name: next.title })).toBeVisible();
      expect(writes()).toEqual([actionPost, actionPost]);
    } else {
      await expect(dialog.getByRole("alert")).toHaveText("We couldn’t confirm your response. Check its status before continuing.");
      await expect(dialog.getByRole("heading", { name: first.title })).toBeVisible();
      await expect(check).toBeFocused();
      await expect(dialog.locator("[data-player-story-action]")).toHaveCount(0);
      expect(recoveryReads()).toHaveLength(1);
      await expect(page.locator("[data-player-recovery-region]")).toHaveCount(0);
      expect(writes()).toEqual([actionPost]);
      await page.keyboard.press("Escape");
      await expect(dialog.getByRole("heading", { name: first.title })).toBeVisible();
      await expect(check).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(dialog.getByRole("region", { name: "Briefing content" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(check).toBeFocused();
      const geometry = await check.evaluate((node) => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return { viewport: [innerWidth, innerHeight], document: document.documentElement.scrollWidth, x, y, width, height };
      });
      expect(geometry.document).toBe(geometry.viewport[0]);
      expect(geometry.x + geometry.width).toBeLessThanOrEqual(geometry.viewport[0]);
      expect(geometry.y + geometry.height).toBeLessThanOrEqual(geometry.viewport[1]);
      expect(geometry.height).toBeGreaterThanOrEqual(44);
      await writeFile(testInfo.outputPath("story-response-layout.json"), JSON.stringify(geometry));
      await page.screenshot({ path: testInfo.outputPath("story-response-unconfirmed.png"), scale: "css" });
      await activate(check);
      await expect(dialog).toHaveAttribute("aria-busy", "true");
      const checking = dialog.getByRole("button", { name: "Checking status…" });
      await expect(checking).toBeDisabled();
      await expect(checking).toBeFocused();
      await page.keyboard.press("Enter");
      expect(writes()).toEqual([actionPost]);
      await expect.poll(() => recoveryReads().length).toBe(2);
      historyRead.release();
      await expect(dialog.getByRole("heading", { name: next.title })).toBeVisible();
      await expect(dialog.locator('[data-player-story-action="acknowledged"]')).toBeFocused();
      await expect(page.locator("[data-player-recovery-region]")).toHaveCount(0);
      expect(writes()).toEqual([actionPost]);
    }
    if (scenario === "exact-acknowledgement") expect(pageReads()).toHaveLength(0);
    await activate(dialog.locator('[data-player-story-action="acknowledged"]'));
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("#player-main-content")).toBeFocused();
    expect(writes().at(-1)).toEqual({ path: storyPath + "/" + next.deliveryId + "/state", body: { action: "acknowledged" } });
  });
}

for (const [scenario, message] of [
  ["expired", "This briefing has expired."],
  ["prerequisite_pending", "This briefing’s requirements haven’t been met yet."],
]) {
  test(`installed Story protects a response rejected as ${scenario}`, async ({ page, baseURL }, testInfo) => {
    await page.clock.install();
    const { calls, releasePrerequisite } = await mountStory(page, baseURL, testInfo, scenario);
    const writes = () => calls.filter(({ method }) => method === "POST");
    const dialog = page.locator(".player-story-cutscene-modal");
    const acknowledge = dialog.getByRole("button", { name: "Acknowledge and continue" });
    const continueReading = dialog.getByRole("button", { name: "Continue without responding" });
    await page.goto("/?api=1#dashboard");
    await expect(dialog.getByRole("heading", { name: first.title })).toBeVisible();
    await expect(acknowledge).toBeEnabled();
    if (scenario === "expired") {
      await expect(dialog.locator("time")).toHaveAttribute("datetime", respondBy);
      await expect(dialog.locator("time")).toContainText("UTC");
    }
    await expect(acknowledge).toBeFocused();
    await acknowledge.press("Enter");
    await expect(dialog.getByRole("status")).toHaveText(message);
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await expect(dialog.locator("[data-player-story-action]")).toHaveCount(0);
    await expect(dialog.getByText(/requires acknowledgement before you continue/)).toHaveCount(0);
    await expect(continueReading).toBeFocused();
    await expect(page.locator("[data-player-recovery-region]")).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath(`story-${scenario}.png`), animations: "disabled", scale: "css" });
    expect(writes().map(({ path, body }) => [path, body.action])).toEqual([[firstStatePath, "acknowledged"]]);
    if (scenario === "expired") await continueReading.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog.getByRole("heading", { name: next.title })).toBeVisible();
    await expect(acknowledge).toBeFocused();
    expect(writes()).toHaveLength(1);
    if (scenario === "prerequisite_pending") releasePrerequisite();
    await acknowledge.press("Enter");
    await expect(dialog).toHaveCount(0);
    await page.clock.fastForward(10_100);
    await expect.poll(() => calls.filter(({ path }) => path === storyPath).length).toBeGreaterThanOrEqual(2);
    if (scenario === "expired") await expect(dialog).toHaveCount(0);
    else {
      await expect(dialog.getByRole("heading", { name: first.title })).toBeVisible();
      await expect(acknowledge).toBeEnabled();
      await expect(dialog.getByRole("status")).toHaveCount(0);
    }
    expect(writes()).toHaveLength(2);
  });
}

for (const scenario of ["restricted-check", "exact-missing"]) {
  test(`installed Story exact lookup distinguishes ${scenario} from a recorded response`, async ({ page, baseURL }, testInfo) => {
    const { calls, historyRead } = await mountStory(page, baseURL, testInfo, scenario);
    const dialog = page.locator(".player-story-cutscene-modal");
    const check = dialog.getByRole("button", { name: "Check response status" });
    const writes = () => calls.filter(({ method }) => method === "POST");
    await page.goto("/?api=1#dashboard");
    await dialog.getByRole("button", { name: "Acknowledge and continue" }).press("Enter");
    await expect(check).toBeFocused();
    await expect(dialog.locator("[data-player-story-action]")).toHaveCount(0);
    if (scenario === "restricted-check") {
      await expect(dialog.getByRole("status")).toHaveText("This briefing has expired.");
      await expect(dialog.getByRole("alert")).toHaveText("We couldn’t confirm your earlier response.");
      await expect(dialog.getByRole("button", { name: "Continue without responding" })).toBeEnabled();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(testInfo.project.name.includes("mobile") ? 320 : 1024);
      await page.screenshot({ path: testInfo.outputPath("restricted-check.png"), animations: "disabled", scale: "css" });
    } else {
      await expect(dialog.getByRole("status")).toHaveCount(0);
      await expect(dialog.getByRole("alert")).toHaveText("We couldn’t confirm your response. Check its status before continuing.");
      await expect(dialog.getByRole("button", { name: "Continue without responding" })).toHaveCount(0);
    }
    try {
      await check.press("Enter");
      await expect(dialog.getByRole("button", { name: "Checking status…" })).toBeDisabled();
      expect(writes()).toHaveLength(1);
    } finally {
      historyRead.release();
    }
    await expect(dialog.getByRole("heading", { name: next.title })).toBeVisible();
    await expect(page.getByText("This briefing was acknowledged.", { exact: true })).toBeVisible();
    expect(writes().map(({ path, body }) => [path, body.action])).toEqual([[firstStatePath, "acknowledged"]]);
    expect(calls.filter(({ method, path }) => method === "GET" && path === firstStatePath)).toHaveLength(2);
    expect(calls.filter(({ path, status }) => path === notificationsPath && status === "all")).toHaveLength(0);
  });
}

test("installed Story does not repeat a conflicting automatic seen command", async ({ page, baseURL }, testInfo) => {
  const { calls } = await mountStory(page, baseURL, testInfo, "seen-conflict");
  const dialog = page.locator(".player-story-cutscene-modal");
  await page.goto("/?api=1#dashboard");
  await expect(dialog.getByRole("alert")).toHaveText("We couldn’t confirm that this briefing was marked as seen.");
  await expect(dialog.getByRole("heading", { name: first.title })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Acknowledge and continue" })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Check response status" })).toHaveCount(0);
  expect(calls.filter(({ method, path }) => method === "GET" && path === firstStatePath)).toHaveLength(1);
  expect(calls.filter(({ method }) => method === "POST").map(({ body }) => body.action)).toEqual(["seen"]);
  expect(calls.filter(({ path }) => path === storyPath)).toHaveLength(1);
});
