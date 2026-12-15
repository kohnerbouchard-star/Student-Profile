import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { originalStoryPresentation, storyContractKey } from "../fixtures/story-presentation.mjs";

const storyPath = "/players/me/story-deliveries";
const csrfToken = "S".repeat(43);
const expiresAt = "2099-08-28T03:00:00.000Z";
const at = "2026-12-11T01:01:01.123456Z";
const cookieName = "econovaria_player_session";
const explanation = "공동으로 검토합니다. The regional delegates will share the oversight work and record every decision.";
const gameSession = { name: "Story delivery fixture", status: "active" };
const player = { playerIdentifier: "STORY-PLAYER", displayName: "Story fixture player", currencyCode: "ECO", status: "active" };
const contract = { contractKey: storyContractKey, title: "A decision on the river", status: "active", storyPresentation: originalStoryPresentation };
const choice = { optionKey: "multilateral", rationale: explanation, presentationVersion: originalStoryPresentation.presentationVersion };
const submitPath = `/players/me/contracts/${storyContractKey}/submit`;

function delivery(digit, title, sequence, displayMode = "modal_immediate") {
  return { deliveryId: `ndl_${digit.repeat(32)}`, notificationId: `ntf_${digit.repeat(32)}`, title,
    summary: "The river delegates agreed to meet again before the next supply convoy. 강을 지나는 다음 보급품은 검토 후 보내세요.",
    priority: "major", displayMode, publishedAt: at, deliveredAt: at, seenAt: null, acknowledgedAt: null,
    requiresAcknowledgement: true, content: { videoAssetKey: "story-fixture-text", act: 3, sequence },
  };
}

const first = delivery("1", "Safe passage briefing · 안전 통행", 1);
const second = delivery("2", "The second river briefing", 2);
const nextLogin = delivery("3", "Next-login briefing", 0, "modal_on_next_login");
const late = delivery("4", "A late response from the old Player", 3);

const endpoint = (key, pathTemplate, method = "GET") => ({ key, operations: [{ method, pathTemplate }] });
const dialog = (page) => page.locator('[aria-labelledby="storyCutsceneTitle"]');

async function mountStory(page, baseURL, routeName, { authoritative = false } = {}) {
  const state = { reads: 0, readsFinished: 0, writes: [], bootstraps: 0, list: () => [], deliveries: [first, second, nextLogin, late], progress: {
    contractKey: storyContractKey, status: "in_progress", submittedAt: null, evidencePayload: {},
  } };
  const initialCookie = "v1.story-active-fixture.http-only";
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{ name: cookieName, value: initialCookie, url: baseURL, httpOnly: true, sameSite: "Strict" }]);
  await page.addInitScript((session) => {
    if (new URLSearchParams(location.search).has("api")) sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, csrfToken, player, gameSession, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt, storedAt: expiresAt });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({ contentType: "application/javascript", body:
    `window.__ECONOVARIA_RUNTIME_CONFIG__=${JSON.stringify({ environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL, supabasePublishableKey: "sb_publishable_story_fixture" })};` }));
  await page.route((url) => ["logged-out", "sign-out-unconfirmed"].includes(url.searchParams.get("reason")), (route) => route.fulfill({
    contentType: "text/html", body: "<!doctype html><h1>Player sign in</h1>",
  }));

  await page.route("**/functions/v1/player-web-session-api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split("/player-web-session-api")[1];
    const respond = (json) => route.fulfill({ json });
    if (path === "/proxy/players/me") {
      state.bootstraps++;
      return respond({ ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [] });
    }
    if (path === "/proxy/players/me/capabilities") return respond({
      ok: true, schemaVersion: 1, manifestVersion: "story-active-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { contracts: true, dashboard: true, profile: true }, actions: { storyDeliveryState: true, contractSubmit: true, logout: true } },
      endpoints: [endpoint("bootstrap", "/players/me"), endpoint("dashboard", "/players/me/game/dashboard"),
        endpoint("storyDeliveries", storyPath), endpoint("storyDeliveryState", `${storyPath}/:deliveryId/state`, "POST"),
        endpoint("contracts", "/players/me/contracts"), endpoint("contractSubmit", "/players/me/contracts/:contractKey/submit", "POST"),
        endpoint("logout", "/players/me/session/logout", "POST")],
    });
    if (path === "/proxy/players/me/game/dashboard") return respond({ gameSession, me: player, public: {} });
    if (path === "/proxy/players/me/contracts") return respond({ ok: true, contracts: [contract], progress: [state.progress] });
    if (path === `/proxy${storyPath}`) {
      expect(request.method()).toBe("GET");
      expect(url.search).toBe("");
      const headers = await request.allHeaders();
      expect(headers.authorization).toBeUndefined();
      expect(headers["x-player-session-token"]).toBeUndefined();
      expect(headers["x-game-session-id"]).toBeUndefined();
      const cookies = await page.context().cookies(baseURL);
      expect(cookies).toContainEqual(expect.objectContaining({ name: cookieName, value: initialCookie, httpOnly: true }));
      state.reads++;
      const items = await state.list();
      await respond({ ok: true, ...(authoritative ? { admission: "active_session" } : {}), items }).catch(() => {});
      state.readsFinished++;
      return;
    }
    if (request.method() === "POST") {
      expect((await request.allHeaders())["x-econovaria-csrf-token"]).toBe(csrfToken);
      const body = request.postDataJSON();
      state.writes.push({ path, body });
      if (path === "/logout") {
        await state.logout?.promise;
        return route.fulfill({ json: { ok: true }, headers: { "set-cookie": `${cookieName}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` } });
      }
      if (path === `/proxy${submitPath}`) {
        expect(body).toEqual({ evidencePayload: { storyDecision: choice } });
        await state.submit.promise;
        state.progress = { ...state.progress, status: "submitted", submittedAt: at,
          evidencePayload: body.evidencePayload, recordedStoryPresentation: originalStoryPresentation };
        return respond({ ok: true, progress: state.progress });
      }
      const target = state.deliveries.find(({ deliveryId }) => path === `/proxy${storyPath}/${deliveryId}/state`);
      expect(target).toBeDefined();
      const { deliveryId, notificationId } = target;
      return respond({ ok: true, action: body.action, delivery: { deliveryId, notificationId, deliveredAt: at, seenAt: at,
        dismissedAt: null, acknowledgedAt: body.action === "acknowledged" ? at : null } });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto(`/?api=1#${routeName}`);
  await expect.poll(() => state.readsFinished).toBe(1);
  return state;
}

test.describe.configure({ timeout: 60_000 });
test.beforeEach(async ({ page }, testInfo) => {
  await page.clock.install();
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
});

test("an active Story arrives in recorded order after the current choice and ignores duplicate and next-login rows", async ({ page, baseURL }, testInfo) => {
  const state = await mountStory(page, baseURL, "contracts");
  await expect(dialog(page)).toHaveCount(0);
  const form = page.locator(".player-terminal-story-decision");
  const response = form.getByRole("textbox", { name: "Your explanation" });
  await form.getByRole("radio", { name: /Multilateral governance/ }).check();
  await response.fill(explanation);
  await response.focus();
  state.list = () => [nextLogin, second, first, first];
  await page.clock.fastForward(10_050);
  await expect.poll(() => state.readsFinished).toBe(2);
  await expect(dialog(page)).toHaveCount(0);
  await expect(response).toHaveValue(explanation);
  await expect(response).toBeFocused();
  expect(state.writes).toEqual([]);

  state.submit = Promise.withResolvers();
  const save = form.getByRole("button", { name: "Save choice" });
  try {
    await save.press("Enter");
    await expect.poll(() => state.writes.filter(({ path }) => path === `/proxy${submitPath}`).length).toBe(1);
    await expect(form.locator('button[type="submit"]')).toBeDisabled();
    await expect(form.getByText("Saving your choice…", { exact: true })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await expect(response).toHaveValue(explanation);
  } finally { state.submit.resolve(); }
  const conversation = page.getByRole("dialog", { name: "Story conversation" });
  await expect(conversation).toContainText("Your choice was saved.");
  await expect(dialog(page)).toHaveCount(0);
  await conversation.getByRole("button", { name: "Continue", exact: true }).press("Enter");

  await expect(dialog(page).getByRole("heading", { name: first.title })).toBeVisible();
  await expect(dialog(page)).toHaveCSS("background-color", /^rgb\(/u);
  await expect(dialog(page).getByText(first.summary, { exact: true })).toBeVisible();
  const acknowledge = dialog(page).getByRole("button", { name: "Acknowledge and continue", exact: true });
  await expect(acknowledge).toBeEnabled();
  await expect(acknowledge).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath("active-story-first-briefing.png"), animations: "disabled", scale: "css" });
  await acknowledge.press("Enter");
  await expect(dialog(page).getByRole("heading", { name: second.title })).toBeVisible();
  await expect(acknowledge).toBeEnabled();
  await acknowledge.press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await page.clock.fastForward(10_050);
  await expect.poll(() => state.readsFinished).toBeGreaterThanOrEqual(3);
  await expect(dialog(page)).toHaveCount(0);
  expect(state.writes.filter(({ path }) => path.includes(storyPath)).map(({ path, body }) => [path.split("/").at(-2), body.action])).toEqual([
    [first.deliveryId, "seen"], [first.deliveryId, "acknowledged"], [second.deliveryId, "seen"], [second.deliveryId, "acknowledged"],
  ]);
  expect(state.writes.filter(({ path }) => path === `/proxy${submitPath}`)).toHaveLength(1);
  expect(state.bootstraps).toBe(1);
});

test("full Story batches keep previously admitted required briefings behind the protected choice", async ({ page, baseURL }, testInfo) => {
  const state = await mountStory(page, baseURL, "contracts");
  const backlogRow = (sequence) => ({
    ...delivery("0", `Required river briefing ${sequence}`, sequence),
    deliveryId: `ndl_${(100 + sequence).toString(16).padStart(32, "0")}`,
    notificationId: `ntf_${(100 + sequence).toString(16).padStart(32, "0")}`,
  });
  const admitted = Array.from({ length: 10 }, (_, index) => backlogRow(index + 21));
  const later = Array.from({ length: 10 }, (_, index) => backlogRow(index + 11));
  state.deliveries.push(...admitted, ...later);

  const form = page.locator(".player-terminal-story-decision");
  const response = form.getByRole("textbox", { name: "Your explanation" });
  await form.getByRole("radio", { name: /Multilateral governance/ }).check();
  await response.fill(explanation);
  await response.focus();
  const publish = async (items, expectedRead) => {
    state.list = () => items;
    await page.clock.fastForward(10_100);
    await expect.poll(() => state.readsFinished).toBe(expectedRead);
    await expect(dialog(page)).toHaveCount(0);
  };
  await publish([...admitted].reverse(), 2);
  await publish([{ ...admitted[0], seenAt: at }, ...later.slice(0, 9)], 3);
  await publish([...later].reverse(), 4);
  await expect(response).toBeFocused();
  await expect(response).toHaveValue(explanation);
  expect(state.writes).toEqual([]);

  state.submit = Promise.withResolvers();
  const save = form.getByRole("button", { name: "Save choice" });
  try {
    await save.press("Enter");
    await expect.poll(() => state.writes.filter(({ path }) => path === `/proxy${submitPath}`).length).toBe(1);
    await expect(form.locator('button[type="submit"]')).toBeDisabled();
    await expect(form.getByText("Saving your choice…", { exact: true })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
  } finally { state.submit.resolve(); }
  const conversation = page.getByRole("dialog", { name: "Story conversation" });
  await expect(conversation).toContainText("Your choice was saved.");
  await expect(dialog(page)).toHaveCount(0);
  await conversation.getByRole("button", { name: "Continue", exact: true }).press("Enter");

  const acknowledgement = dialog(page).getByRole("button", { name: "Acknowledge and continue", exact: true });
  for (const [index, record] of admitted.entries()) {
    await expect(dialog(page).getByRole("heading", { name: record.title, exact: true })).toBeVisible();
    await expect(acknowledgement).toBeEnabled();
    if (index === 0) {
      await expect(acknowledgement).toBeFocused();
      await page.screenshot({ path: testInfo.outputPath("admitted-required-briefing-after-choice.png"), animations: "disabled", scale: "css" });
    }
    await acknowledgement.press("Enter");
  }
  await expect(dialog(page)).toHaveCount(0);
  const storyWrites = () => state.writes.filter(({ path }) => path.includes(storyPath))
    .map(({ path, body }) => [path.split("/").at(-2), body.action]);
  expect(storyWrites()).toEqual(admitted.flatMap(({ deliveryId }, index) => [
    ...(index ? [[deliveryId, "seen"]] : []), [deliveryId, "acknowledged"],
  ]));
  expect(state.writes.filter(({ path }) => path === `/proxy${submitPath}`)).toHaveLength(1);
  expect(state.bootstraps).toBe(1);

  state.list = () => [admitted[0], ...later.slice(0, 9)];
  await page.clock.fastForward(10_100);
  await expect.poll(() => state.readsFinished).toBe(5);
  await expect(dialog(page).getByRole("heading", { name: later[0].title, exact: true })).toBeVisible();
  await expect(acknowledgement).toBeEnabled();
  expect(storyWrites().at(-1)).toEqual([later[0].deliveryId, "seen"]);
});

test("a full authorized batch refills promptly and reopens an owed next-login briefing after reload", async ({ page, baseURL }, testInfo) => {
  const state = await mountStory(page, baseURL, "dashboard", { authoritative: true });
  const firstBatch = Array.from({ length: 10 }, (_, index) => delivery(index.toString(16), `River briefing ${index}`, index));
  const previouslyDeferred = delivery("a", "Earlier Northreach briefing · 이전 공지", 10, "modal_on_next_login");
  const deferredForAnotherLogin = delivery("b", "Newly deferred briefing", 11, "modal_on_next_login");
  const eligibleForCurrentSession = [...firstBatch, previouslyDeferred];
  state.deliveries = [...eligibleForCurrentSession, deferredForAnotherLogin];
  const actions = (record) => state.writes.filter(({ path }) => path.includes(record.deliveryId)).map(({ body }) => body.action);
  const pending = () => eligibleForCurrentSession.filter((record) => !actions(record).includes("acknowledged"))
    .slice(0, 10).map((record) => ({ ...record, seenAt: actions(record).includes("seen") ? at : null }));
  state.list = pending;
  await page.clock.fastForward(10_100);
  await expect.poll(() => state.readsFinished).toBe(2);
  await page.clock.setFixedTime(await page.evaluate(() => Date.now()));

  const heldRefill = Promise.withResolvers();
  state.list = () => heldRefill.promise;
  const acknowledge = dialog(page).getByRole("button", { name: "Acknowledge and continue" });
  try {
    for (const record of firstBatch) {
      await expect(dialog(page).getByRole("heading", { name: record.title, exact: true })).toBeVisible();
      await expect(acknowledge).toBeEnabled();
      expect(state.reads).toBe(2);
      await acknowledge.press("Enter");
    }
    await expect.poll(() => state.reads).toBe(3);
    expect(state.readsFinished).toBe(2);
    expect(firstBatch.map(actions)).toEqual(firstBatch.map(() => ["seen", "acknowledged"]));
    await expect(dialog(page)).toHaveCount(0);
  } finally {
    state.list = pending;
    heldRefill.resolve(pending());
  }

  const olderHeading = dialog(page).getByRole("heading", { name: previouslyDeferred.title });
  await expect(olderHeading).toBeVisible();
  await expect(acknowledge).toBeEnabled();
  expect(actions(previouslyDeferred)).toEqual(["seen"]);
  await page.reload();
  await expect(olderHeading).toBeVisible();
  await expect(acknowledge).toBeEnabled();
  await expect(acknowledge).toBeFocused();
  expect(actions(previouslyDeferred)).toEqual(["seen"]);
  expect(actions(deferredForAnotherLogin)).toEqual([]);
  expect(state.bootstraps).toBe(2);
  expect(state.readsFinished).toBe(4);
  await page.screenshot({ path: testInfo.outputPath("owed-next-login-briefing-after-reload.png"), animations: "disabled", scale: "css" });
  await acknowledge.press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  expect(actions(previouslyDeferred)).toEqual(["seen", "acknowledged"]);
  expect(actions(deferredForAnotherLogin)).toEqual([]);
  expect(state.reads).toBe(4);
});

for (const reason of ["logged-out", "sign-out-unconfirmed"]) {
  test(`duplicate signals share one Story read and sign-out retires its held result for ${reason}`,
    async ({ page, baseURL }) => signOutWithHeldStory(page, baseURL, reason));
}

async function signOutWithHeldStory(page, baseURL, reason) {
  const state = await mountStory(page, baseURL, "profile");
  await page.evaluate(() => {
    let visibility = "hidden";
    Object.defineProperty(document, "visibilityState", { get: () => visibility });
    globalThis.setStoryFixtureVisibility = (next) => {
      visibility = next;
      document.dispatchEvent(new Event("visibilitychange"));
    };
    globalThis.signalStoryFixture = (gameSessionId) => dispatchEvent(new CustomEvent("econovaria:player-resources-invalidated", {
      detail: { gameSessionId, resources: ["storyDeliveries", "storyDeliveries"] },
    }));
    setStoryFixtureVisibility("hidden");
    signalStoryFixture("");
  });
  await page.clock.fastForward(30_000);
  expect(state.reads).toBe(1);
  const held = Promise.withResolvers();
  state.list = () => held.promise;
  try {
    await page.evaluate(() => {
      setStoryFixtureVisibility("visible");
      signalStoryFixture("unbound-class");
      signalStoryFixture("");
      signalStoryFixture("");
    });
    await expect.poll(() => state.reads).toBe(2);
    await page.clock.fastForward(10_050);
    expect(state.reads).toBe(2);
    await expect(dialog(page)).toHaveCount(0);
    state.logout = Promise.withResolvers();
    await page.getByRole("button", { name: "Sign out", exact: true }).press("Enter");
    await expect.poll(() => state.writes.map(({ path }) => path)).toEqual(["/logout"]);
    held.resolve([late]);
    await expect.poll(() => state.readsFinished).toBe(2);
    // Cross the 15-second request timeout only in the unconfirmed case.
    if (reason === "sign-out-unconfirmed") {
      await page.clock.fastForward(20_000);
      await page.waitForURL(url => url.searchParams.get("reason") === reason);
    } else {
      await page.clock.fastForward(10_000);
      await expect(page.getByRole("status")).toContainText("Signing out");
    }
    expect(state.reads).toBe(2);
    await expect(dialog(page)).toHaveCount(0);
  } finally {
    held.resolve([]);
    state.logout?.resolve();
  }
  await expect(page.getByRole("heading", { name: "Player sign in" })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("reason")).toBe(reason);
  expect(state.writes.map(({ path }) => path)).toEqual(["/logout"]);
}
