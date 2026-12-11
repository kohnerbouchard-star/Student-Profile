import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { originalStoryPresentation, storyContractKey } from "../fixtures/story-presentation.mjs";

const instant = "2026-12-11T01:01:01.123456Z";
const olderInstant = "2026-12-11T01:01:01.123455Z";
const heading = originalStoryPresentation.sceneTitle;
const original = {
  decisionKey: originalStoryPresentation.decisionKey,
  contractKey: storyContractKey,
  optionKey: "multilateral",
  version: 1,
  decidedAt: instant,
  explanation: "공동 의사 결정이 적합합니다. " + "SharedGovernanceReviewInTheClassroom".repeat(20),
  presentation: originalStoryPresentation,
  reviewState: "approved",
  feedback: "Show which region chairs the council.",
  rewardIssuedAt: "2026-12-11T01:02:00.000005Z",
  trustAdjustmentRecorded: true,
};
const older = {
  ...original,
  decisionKey: "unavailable_legacy_scene",
  optionKey: "private_looking_option_key",
  decidedAt: olderInstant,
  explanation: "This is the explanation saved with the original choice.",
  presentation: null,
  reviewState: "revision_requested",
  feedback: null,
  rewardIssuedAt: null,
  trustAdjustmentRecorded: false,
};

const history = (choices, nextCursor = null) => ({ ok: true, choices, nextCursor });
const failure = { status: 500, json: { error: { code: "fixture_unavailable" } } };

function hold() {
  let release;
  const result = new Promise(resolve => { release = resolve; });
  return { result, release };
}

async function fixture(page, baseURL, { routeName = "chronicle", noChronicle = false, contracts = [], respond }) {
  const player = { playerIdentifier: "CARD-42", displayName: "Fixture student", currencyCode: "ECO", status: "active" };
  const gameSession = { name: "Chronicle fixture", status: "active" };
  const expiresAt = "2099-08-28T03:00:00.000Z";
  const fixtureCookie = "v1.chronicle-fixture.http-only-envelope";
  const observed = { history: [], contracts: 0, methods: [] };
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: "econovaria_player_session", value: fixtureCookie, url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript(session => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
    csrfToken: "C".repeat(43), player, gameSession, storedAt: expiresAt });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", route => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", route => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_chronicle_fixture",
    })};`,
  }));
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split("/proxy")[1];
    observed.methods.push(request.method());
    if (path === "/players/me") return route.fulfill({ json: {
      ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [],
    } });
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "chronicle-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, profile: true, contracts: true, ...(!noChronicle && { chronicle: true }) }, actions: {} },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "contracts", operations: [{ method: "GET", pathTemplate: "/players/me/contracts" }] },
        ...(!noChronicle ? [{ key: "storyChronicle", operations: [{ method: "GET", pathTemplate: "/players/me/story-chronicle" }] }] : []),
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession, me: player, public: {} } });
    if (path === "/players/me/contracts") {
      observed.contracts++;
      return route.fulfill(contracts[observed.contracts - 1] || failure);
    }
    if (path === "/players/me/story-chronicle") {
      const headers = await request.allHeaders();
      expect(headers.authorization).toBeUndefined();
      expect(headers["x-player-session-token"]).toBeUndefined();
      // WebKit can send HttpOnly cookies without exposing them to interception.
      const sessionCookie = (await page.context().cookies(url.href)).find((cookie) => cookie.name === "econovaria_player_session");
      expect(sessionCookie).toMatchObject({ value: fixtureCookie, httpOnly: true, sameSite: "Strict" });
      if (page.context().browser()?.browserType().name() !== "webkit") {
        expect(headers.cookie).toContain("econovaria_player_session=");
      }
      const cursor = url.searchParams.get("cursor");
      expect([...url.searchParams.keys()]).toEqual(cursor ? ["cursor"] : []);
      observed.history.push(cursor);
      const response = await respond(cursor, observed.history.length);
      // A late response can complete after the real fetch aborts on route exit.
      return route.fulfill(response).catch(() => {});
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto(`/?api=1#${routeName}`);
  return observed;
}

test("Chronicle reads without Contracts, keeps earlier pages on retry and shows only recorded outcomes", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const initial = hold();
  let failInitial = true;
  let failContinuation = true;
  const state = await fixture(page, baseURL, {
    routeName: "contracts",
    contracts: [{ json: { ok: true, contracts: [], progress: [] } }],
    respond: async (cursor) => {
      if (cursor) return failContinuation ? failure : { json: history([older]) };
      if (failInitial) { await initial.result; return failure; }
      return { json: history([original], "olderCursor") };
    },
  });
  await expect(page.locator('[data-page="contracts"]')).toBeVisible();
  expect(state.history).toEqual([]);
  await page.getByRole("button", { name: "View Chronicle" }).click();
  await expect(page.locator('[data-skeleton-route="chronicle"]')).toBeVisible();
  initial.release();
  await expect(page.getByRole("heading", { name: "This section could not be loaded" })).toBeVisible();
  expect(state.history).toEqual([null, null]);
  failInitial = false;
  await page.getByRole("button", { name: "Retry this section" }).click();

  const chronicle = page.locator('[data-page="chronicle"]');
  const first = chronicle.getByRole("listitem").first();
  await expect(first.getByRole("heading", { name: heading })).toBeVisible();
  await expect(first.getByText("Multilateral governance")).toBeVisible();
  await expect(first.getByText("Trust adjustment recorded")).toBeVisible();
  await expect(first.getByText(/Reward issued/)).toBeVisible();
  await expect(first.locator("time").first()).toHaveAttribute("datetime", instant);
  await expect(first.locator("time").last()).toHaveAttribute("datetime", original.rewardIssuedAt);
  await chronicle.evaluate((section) => section.scrollIntoView({ block: "start" }));
  await expect(chronicle.getByRole("heading", { name: "Chronicle", exact: true })).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("chronicle-first-page.png"), animations: "disabled", scale: "css" });
  await first.getByText("Recorded details").click();
  await expect(first.getByText(original.feedback)).toBeVisible();
  await expect(first.getByText(/공동 의사/)).toBeVisible();
  await expect(first.getByText("Give each participating region a seat on the council.")).toBeVisible();
  const loadMore = chronicle.getByRole("button", { name: "Load more decisions" });
  await loadMore.click();
  await expect(chronicle.getByRole("status")).toHaveText("More decisions could not be loaded. Try again.");
  await expect(first.getByText(original.feedback)).toBeVisible();
  await expect(loadMore).toBeFocused();
  failContinuation = false;
  await loadMore.click();
  const legacyTitle = chronicle.getByRole("heading", { name: "Saved Story decision" });
  await expect(legacyTitle).toBeFocused();
  await expect(chronicle.getByText("Revision requested")).toBeVisible();
  await expect(chronicle.getByText("The original choice wording is unavailable. Your choice remains recorded.")).toBeVisible();
  await expect(first.getByText(original.feedback)).toBeVisible();
  await expect(chronicle.locator("time").last()).toHaveAttribute("datetime", olderInstant);
  await expect(chronicle).not.toContainText(older.optionKey);
  await expect(chronicle.locator("form")).toHaveCount(0);
  await expect(loadMore).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientWidth));
  await legacyTitle.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("chronicle-saved-choices.png") });
  const legacy = chronicle.getByRole("listitem").last();
  await legacy.getByText("Recorded details").click();
  await expect(legacy.getByText(older.explanation)).toBeVisible();

  await page.reload();
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  expect(state.contracts).toBe(1);
  expect(state.history).toEqual([null, null, null, "olderCursor", "olderCursor", "olderCursor", null]);
  expect(state.methods.every(method => method === "GET")).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain("econovaria_player_session");
});

test("Chronicle preserves newer focus and recovers focus when the final page is empty", async ({ page, baseURL }) => {
  const failed = hold();
  const succeeded = hold();
  let failAppend = true;
  const state = await fixture(page, baseURL, {
    respond: async (cursor) => {
      if (cursor === "lastCursor") return { json: history([]) };
      if (cursor) {
        if (failAppend) { await failed.result; return failure; }
        await succeeded.result;
        return { json: history([older], "lastCursor") };
      }
      return { json: history([original], "olderCursor") };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  const loadMore = chronicle.getByRole("button", { name: "Load more decisions" });
  const summary = chronicle.getByText("Recorded details", { exact: true }).first();
  const refresh = chronicle.getByRole("button", { name: "Refresh this section" });
  await loadMore.click();
  await expect.poll(() => state.history).toEqual([null, "olderCursor"]);
  await summary.focus();
  failed.release();
  await expect(chronicle.getByRole("status")).toHaveText("More decisions could not be loaded. Try again.");
  await expect(summary).toBeFocused();

  failAppend = false;
  await loadMore.click();
  await expect.poll(() => state.history.length).toBe(4);
  await refresh.focus();
  succeeded.release();
  const olderTitle = chronicle.getByRole("heading", { name: "Saved Story decision" });
  await expect(olderTitle).toBeVisible();
  await expect(refresh).toBeFocused();

  await loadMore.click();
  await expect(chronicle.getByRole("status")).toHaveText("All saved decisions are shown.");
  await expect(loadMore).toHaveCount(0);
  await expect(olderTitle).toBeFocused();
});

test("Chronicle retires a held continuation when the Player leaves the route", async ({ page, baseURL }) => {
  const slow = hold();
  const state = await fixture(page, baseURL, {
    respond: async (cursor, count) => {
      if (cursor) {
        await slow.result;
        return { json: history([older]) };
      }
      return { json: history(count === 1 ? [original] : [], count === 1 ? "olderCursor" : null) };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  await chronicle.getByRole("button", { name: "Load more decisions" }).click();
  await expect.poll(() => state.history).toEqual([null, "olderCursor"]);
  await page.evaluate(() => window.Econovaria.playerTerminal.navigate("contracts"));
  await expect(page).toHaveURL(/#contracts$/);
  await expect(page.getByRole("heading", { name: "This section could not be loaded" })).toBeVisible();
  await page.evaluate(() => window.Econovaria.playerTerminal.navigate("chronicle"));
  await expect(chronicle.getByText("No Story decisions have been recorded yet.")).toBeVisible();
  slow.release();
  await expect(chronicle.getByRole("listitem")).toHaveCount(0);
  expect(state.history).toEqual([null, "olderCursor", null]);
});

test("older capability manifests do not call Chronicle", async ({ page, baseURL }) => {
  const state = await fixture(page, baseURL, { noChronicle: true });
  await expect(page.locator('[data-page="dashboard"]')).toBeVisible();
  expect(state.history).toEqual([]);
});
