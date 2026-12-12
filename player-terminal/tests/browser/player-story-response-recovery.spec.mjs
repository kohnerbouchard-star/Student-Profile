import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const gameSession = { name: "Story reply class", status: "active" };
const player = { playerIdentifier: "CARD-42", displayName: "Story fixture player", currencyCode: "NRC", status: "active" };
const csrf = "S".repeat(43);
const expiresAt = "2099-08-25T01:03:00.000Z";
const deliveredAt = "2026-12-10T01:00:00.000Z";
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
  const exactStatus = scenario === "exact-acknowledgement";
  const delivery = { ...first, requiresAcknowledgement: !isDismissal };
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
    if (path === storyPath) return route.fulfill({ json: { ok: true, items: [delivery, next] } });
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
      const recorded = responseState(delivery, "acknowledged");
      return route.fulfill({ json: { ok: true, delivery: reads === 1 ? { ...recorded, notificationId: next.notificationId } : recorded } });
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
  return { calls, historyRead };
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
