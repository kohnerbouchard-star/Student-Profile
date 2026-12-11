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
const deliveryHistory = (deliveries, nextCursor = null) => ({ ok: true, deliveries, nextCursor });
const cashHistory = (cash, nextCursor = null) => ({ ok: true, cash, nextCursor });
const routeHistory = (routes, nextCursor = null) => ({ ok: true, routes, nextCursor });
const locationHistory = (locations, nextCursor = null) => ({ ok: true, locations, nextCursor });
const linkedHistory = (linked) => ({ ok: true, linked, nextCursor: null });
const fxHistory = (fx, nextCursor = null) => ({ ok: true, fx, nextCursor });
const bulletinHistory = (bulletins, nextCursor = null) => ({ ok: true, bulletins, nextCursor });
const recentDelivery = {
  deliveryId: `ndl_${"a".repeat(32)}`, title: "The river briefing is ready",
  summary: "Council delegates gathered by the harbour.", deliveredAt: instant, seenAt: "2026-12-11T01:01:01.123457Z",
  acknowledgedAt: "2026-12-11T01:01:01.123458Z", dismissedAt: "2026-12-11T01:01:01.123459Z",
  requiresAcknowledgement: true, awaitingAcknowledgement: false,
};
const requiredDelivery = {
  deliveryId: `ndl_${"b".repeat(32)}`, title: "Earlier harbour safety briefing",
  summary: "항구 안전 수칙을 확인해 주세요. " + "HarbourSafetyBriefingForAllClassroomTeams".repeat(8),
  deliveredAt: olderInstant, seenAt: null, acknowledgedAt: null, dismissedAt: null,
  requiresAcknowledgement: true, awaitingAcknowledgement: true,
};
const oldestDelivery = {
  ...requiredDelivery, deliveryId: `ndl_${"c".repeat(32)}`, title: "Oldest decision briefing",
  summary: "One briefing is still awaiting acknowledgement.", deliveredAt: "2026-12-10T23:15:30.000001Z",
};
const currentRoute = {
  receiptId: `wrc_${"a".repeat(32)}`, routeId: "rte_harbour_pass", fromLocationId: "loc_harbour", toLocationId: "loc_pass",
  fromLocationName: "Harbour Landing", toLocationName: "Southridge Pass", appliedStatus: "restricted", reason: "meridian_disruption",
  costMultiplierBasisPoints: 12501, durationMultiplierBasisPoints: 20000, appliedAt: instant, effectState: "current",
};
const closedLocation = {
  receiptId: `wlc_${"a".repeat(32)}`, locationId: "loc_northreach_pier", locationName: "Northreach Pier",
  appliedAvailability: "closed", appliedAt: instant, effectState: "current",
};
const queuedFx = {
  receiptId: `fxs_${"a".repeat(32)}`, authorizedAt: instant, eligibleAt: "2026-12-11T23:59:00.000009Z",
  currencyCodes: ["NRC", "YRC"], fixing: null,
};
const includedFx = {
  ...queuedFx, fixing: { publicId: `fxf_${"a".repeat(32)}`, effectiveAt: "2026-12-11T23:59:00.000010Z",
    localDate: "2026-12-12", timeZone: "Asia/Seoul" },
};
const newerFx = {
  ...includedFx, receiptId: `fxs_${"b".repeat(32)}`, eligibleAt: "2026-12-12T23:59:00.000009Z", currencyCodes: ["SLV"],
  fixing: { ...includedFx.fixing, publicId: `fxf_${"b".repeat(32)}`, effectiveAt: "2026-12-12T23:59:00.000010Z", localDate: "2026-12-13" },
};
const firstBulletin = {
  receiptId: `mnb_${"a".repeat(64)}`, headline: "Northreach supply forecast · 북부 보급 전망",
  explanation: "The class confirmed its updated harbour supply schedule.\n다음 보급 일정은 오늘 확정되었습니다.",
  postedAt: instant,
};
const laterPageBulletin = {
  receiptId: `mnb_${"b".repeat(64)}`, headline: "Earlier harbour market notice",
  explanation: "Public information recorded in the original bulletin.", postedAt: olderInstant,
};
const internalBulletinId = "00000000-0000-4000-8000-000000000701";
const failure = { status: 500, json: { error: { code: "fixture_unavailable" } } };

async function frameChronicleElement(host, selector) {
  await host.evaluate((element, selector) => {
    element.scrollIntoView({ block: "center" });
    const target = selector ? element.querySelector(selector) : element;
    const nav = document.querySelector(".player-terminal-mobile-nav")?.getBoundingClientRect();
    const safeBottom = nav?.height ? nav.top : globalThis.innerHeight;
    const excess = target.getBoundingClientRect().bottom - safeBottom + 12;
    if (excess > 0) globalThis.scrollBy({ top: excess, behavior: "instant" });
  }, selector);
  const target = selector ? host.locator(selector) : host;
  await expect.poll(() => target.evaluate((element) => {
    const nav = document.querySelector(".player-terminal-mobile-nav")?.getBoundingClientRect();
    return element.getBoundingClientRect().bottom <= (nav?.height ? nav.top : globalThis.innerHeight);
  })).toBe(true);
}

function hold() {
  let release;
  const result = new Promise(resolve => { release = resolve; });
  return { result, release };
}

function waitForChronicleContinuation(page, cursor) {
  return page.waitForRequest((request) => {
    const url = new URL(request.url());
    return request.method() === "GET" && url.pathname.endsWith("/proxy/players/me/story-chronicle") &&
      url.searchParams.get("cursor") === cursor;
  });
}

async function fixture(page, baseURL, { routeName = "chronicle", noChronicle = false, contracts = [], respond, story = null }) {
  const player = { playerIdentifier: "CARD-42", displayName: "Fixture student", currencyCode: "ECO", status: "active" };
  const gameSession = { name: "Chronicle fixture", status: "active" };
  const expiresAt = "2099-08-28T03:00:00.000Z";
  const fixtureCookie = "v1.chronicle-fixture.http-only-envelope";
  const observed = { history: [], requests: [], contracts: 0, methods: [], paths: [], storyWrites: [] };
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
    observed.paths.push(path);
    if (path === "/players/me") return route.fulfill({ json: {
      ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [],
    } });
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "chronicle-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, profile: true, contracts: true, ...(!noChronicle && { chronicle: true }) },
        actions: story ? { storyDeliveryState: true } : {} },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "contracts", operations: [{ method: "GET", pathTemplate: "/players/me/contracts" }] },
        ...(!noChronicle ? [{ key: "storyChronicle", operations: [{ method: "GET", pathTemplate: "/players/me/story-chronicle" }] }] : []),
        ...(story ? [
          { key: "storyDeliveries", operations: [{ method: "GET", pathTemplate: "/players/me/story-deliveries" }] },
          { key: "storyDeliveryState", operations: [{ method: "POST", pathTemplate: "/players/me/story-deliveries/:deliveryId/state" }] },
        ] : []),
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession, me: player, public: {} } });
    if (path === "/players/me/contracts") {
      observed.contracts++;
      expect(request.method()).toBe("GET");
      expect([...url.searchParams]).toEqual([]);
      const response = typeof contracts === "function" ? contracts() : contracts[observed.contracts - 1] || failure;
      return route.fulfill(await response).catch(() => {});
    }
    if (story && path === "/players/me/story-deliveries") {
      return route.fulfill({ json: { ok: true, items: await story.list() } });
    }
    if (story && path === `/players/me/story-deliveries/${story.deliveryId}/state`) {
      expect(request.method()).toBe("POST");
      expect((await request.allHeaders())["x-econovaria-csrf-token"]).toBe("C".repeat(43));
      const body = request.postDataJSON();
      observed.storyWrites.push(body);
      return route.fulfill({ json: story.confirm(body) });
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
      const section = url.searchParams.get("section");
      const filter = url.searchParams.get("filter");
      const delivery = url.searchParams.get("delivery");
      expect([...url.searchParams.keys()]).toEqual([
        ...(section ? ["section"] : []), ...(filter ? ["filter"] : []), ...(delivery ? ["delivery"] : []), ...(cursor ? ["cursor"] : []),
      ]);
      const query = { section, filter, cursor, ...(delivery ? { delivery } : {}) };
      observed.history.push(cursor);
      observed.requests.push(query);
      const response = await respond(cursor, observed.history.length, query);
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
  await Promise.all([
    waitForChronicleContinuation(page, "olderCursor"),
    chronicle.getByRole("button", { name: "Load more decisions" }).click(),
  ]);
  await page.evaluate(() => window.Econovaria.playerTerminal.navigate("contracts"));
  await expect(page).toHaveURL(/#contracts$/);
  await expect(page.getByRole("heading", { name: "This section could not be loaded" })).toBeVisible();
  await page.evaluate(() => window.Econovaria.playerTerminal.navigate("chronicle"));
  await expect(chronicle.getByText("No Story decisions have been recorded yet.")).toBeVisible();
  slow.release();
  await expect(chronicle.getByRole("listitem")).toHaveCount(0);
  await expect.poll(() => state.history).toEqual([null, "olderCursor", null]);
});

test("older capability manifests do not call Chronicle", async ({ page, baseURL }) => {
  const state = await fixture(page, baseURL, { noChronicle: true });
  await expect(page.locator('[data-page="dashboard"]')).toBeVisible();
  expect(state.history).toEqual([]);
});

const pendingStory = {
  contractKey: storyContractKey, title: "Pending Meridian choice", status: "active", storyPresentation: originalStoryPresentation,
};
const ordinaryContract = { contractKey: "fixture.ordinary.mission.v1", title: "Ordinary mission", status: "active" };
const unacceptedStory = { ...pendingStory, contractKey: "contract.meridian.belonging-long-term-status-decision.v1", title: "Available Story offer" };
const pendingProgress = { contractKey: storyContractKey, status: "in_progress", submittedAt: null, evidencePayload: {} };
const contractPage = (contracts, progress = []) => ({ json: { ok: true, contracts, progress } });

const linkedPending = {
  contractKey: storyContractKey, title: "Linked Meridian recommendation", state: "pending", choice: null,
  storyContractRef: `scl_${"a".repeat(64)}`, deadlineAt: "2026-12-20T05:31:22.111111Z", expiresAt: "2026-12-21T05:31:22.222222Z",
};
const linkedSaved = {
  contractKey: unacceptedStory.contractKey, title: "Recorded agreement on the river", state: "saved",
  choice: { ...original, contractKey: unacceptedStory.contractKey, explanation: "The regions share authority and retain a record of the safeguards." },
  storyContractRef: `scl_${"b".repeat(64)}`, deadlineAt: null, expiresAt: null,
};

test("Chronicle pending choices retry and open the exact Contract after a fresh GET", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const jump = hold();
  const laterJump = hold();
  const ordinaryProgress = { contractKey: ordinaryContract.contractKey, status: "in_progress", submittedAt: null };
  const available = contractPage([ordinaryContract, pendingStory, unacceptedStory], [ordinaryProgress, pendingProgress]);
  let contractResponse = available;
  const observed = await fixture(page, baseURL, {
    routeName: "contracts",
    contracts: () => contractResponse,
    respond: async () => ({ json: history([]) }),
  });
  const detail = page.locator(".player-terminal-contract-detail");
  await expect(detail.getByRole("heading", { name: ordinaryContract.title })).toBeVisible();
  await page.getByRole("button", { name: /Pending Meridian choice/ }).click();
  await expect(detail.getByText(originalStoryPresentation.question, { exact: true })).toBeVisible();
  const firstContractsReads = observed.contracts;
  await page.getByRole("button", { name: "View Chronicle" }).click();
  const chronicle = page.locator('[data-page="chronicle"]');
  await expect(chronicle.getByText("No Story decisions have been recorded yet.")).toBeVisible();
  expect(observed.contracts).toBe(firstContractsReads);
  contractResponse = failure;
  await chronicle.getByRole("button", { name: "Pending choices", exact: true }).click();
  const retry = chronicle.getByRole("button", { name: "Retry this section" });
  await expect(chronicle.getByRole("alert")).toContainText("Pending Story choices could not be loaded.");
  contractResponse = available;
  await retry.click();
  const records = chronicle.getByRole("list", { name: "Pending Story choices" });
  const open = records.getByRole("button", { name: "Continue Pending Meridian choice in Contracts" });
  await expect(records.getByRole("listitem")).toHaveCount(1);
  await expect(chronicle.getByText(unacceptedStory.title)).toHaveCount(0);
  await expect(chronicle.getByText(ordinaryContract.title)).toHaveCount(0);
  await expect(records.locator("form")).toHaveCount(0);
  await open.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("chronicle-pending-story-choices.png"), animations: "disabled", scale: "css" });
  const beforeJump = observed.contracts;
  contractResponse = jump.result;
  await open.focus();
  await open.press("Enter");
  await expect.poll(() => observed.contracts).toBeGreaterThan(beforeJump);
  await expect(page).toHaveURL(/#contracts$/);
  await expect(page.locator('[data-player-form="contract-submit"]')).toHaveCount(0);
  jump.release(available);
  await expect(detail.getByRole("heading", { name: pendingStory.title })).toBeVisible();
  await expect(detail.getByText(originalStoryPresentation.question, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "View Chronicle" }).click();
  await expect(chronicle.getByText("No Story decisions have been recorded yet.")).toBeVisible();
  await chronicle.getByRole("button", { name: "Pending choices", exact: true }).click();
  await expect(open).toBeVisible();
  const beforeLaterJump = observed.contracts;
  contractResponse = laterJump.result;
  await open.click();
  await expect.poll(() => observed.contracts).toBeGreaterThan(beforeLaterJump);
  await expect(detail.locator("form")).toHaveCount(0);
  laterJump.release(contractPage([ordinaryContract], [ordinaryProgress]));
  await expect(detail.getByRole("heading", { name: "This Story choice is no longer pending" })).toBeVisible();
  await expect(detail.locator("form")).toHaveCount(0);
  await expect(detail.getByRole("heading", { name: ordinaryContract.title })).toHaveCount(0);
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("Chronicle retires a held pending read and distinguishes empty from unavailable Story wording", async ({ page, baseURL }) => {
  const held = hold();
  const unsupported = contractPage([{ ...pendingStory, storyPresentation: null }], [pendingProgress]);
  const revision = { ...pendingProgress, submittedAt: instant, evidencePayload: { storyDecision: { optionKey: "multilateral", rationale: "This original response is already recorded." } } };
  const observed = await fixture(page, baseURL, {
    contracts: [held.result, unsupported, contractPage([pendingStory, unacceptedStory], [revision])],
    respond: async (_cursor, _count, { section }) => ({ json: section === "deliveries" ? deliveryHistory([requiredDelivery]) : history([]) }),
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  await expect(chronicle.getByText("No Story decisions have been recorded yet.")).toBeVisible();
  const pending = chronicle.getByRole("button", { name: "Pending choices", exact: true });
  await pending.click();
  await expect.poll(() => observed.contracts).toBe(1);
  await expect(chronicle.getByRole("status", { name: "Loading pending Story choices" })).toBeVisible();
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).click();
  await expect(chronicle.getByText("Awaiting acknowledgement")).toBeVisible();
  held.release(contractPage([pendingStory], [pendingProgress]));
  await expect(chronicle.getByText(pendingStory.title)).toHaveCount(0);
  await pending.click();
  await expect(chronicle.getByText("Some accepted Story choices could not be loaded.")).toBeVisible();
  await chronicle.getByRole("button", { name: "Retry this section" }).click();
  await expect(chronicle.getByText("No accepted Story choices await a first response.")).toBeVisible();
  expect(observed.contracts).toBe(3);
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("Chronicle related Story choices keep the saved result and open only the same linked Contract", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const firstJump = hold();
  const staleJump = hold();
  const matching = { ...pendingStory, storyContractRef: linkedPending.storyContractRef };
  const replacement = { ...matching, storyContractRef: `scl_${"f".repeat(64)}`,
    title: "Same-key replacement from a different Story", storyPresentation: { ...originalStoryPresentation, question: "Replacement question must not be shown." } };
  const ordinaryProgress = { contractKey: ordinaryContract.contractKey, status: "in_progress", submittedAt: null };
  let contractResponse = firstJump.result;
  const observed = await fixture(page, baseURL, {
    contracts: () => contractResponse,
    respond: async (_cursor, _count, query) => {
      if (!query.section) return { json: history([]) };
      if (query.section === "deliveries") return { json: deliveryHistory([recentDelivery]) };
      expect(query).toEqual({ section: "linked", filter: null, delivery: recentDelivery.deliveryId, cursor: null });
      return { json: linkedHistory([linkedPending, linkedSaved]) };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  const linked = chronicle.locator('[data-chronicle-effect="linked"]');
  const open = linked.getByRole("button", { name: "Continue Linked Meridian recommendation in Contracts" });
  const getLinkedRequests = () => observed.requests.filter(({ section }) => section === "linked");

  async function showDelivery() {
    await expect(chronicle.getByText("No Story decisions have been recorded yet.")).toBeVisible();
    await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).click();
    await expect(chronicle.getByRole("heading", { name: recentDelivery.title })).toBeVisible();
  }

  await showDelivery();
  expect(getLinkedRequests()).toHaveLength(0);
  expect(observed.contracts).toBe(0);
  await linked.getByText("Related Story choices", { exact: true }).press("Enter");
  const choices = linked.getByRole("list", { name: "Related Story choices" });
  const saved = choices.getByRole("listitem").filter({ has: page.getByRole("heading", { name: linkedSaved.title }) });
  await expect(choices.getByRole("listitem")).toHaveCount(2);
  await expect(open).toBeVisible();
  await expect(linked.getByText("Awaiting first choice")).toBeVisible();
  await expect(linked.getByText(/^Due /).locator("time")).toHaveAttribute("datetime", linkedPending.deadlineAt);
  await expect(linked.getByText(/^Expires /).locator("time")).toHaveAttribute("datetime", linkedPending.expiresAt);
  await expect(saved).toContainText("Multilateral governance");
  await expect(saved).toContainText(linkedSaved.choice.explanation);
  await expect(saved).toContainText(linkedSaved.choice.feedback);
  await expect(saved).toContainText("Trust adjustment recorded");
  await expect(saved.getByText(/^Decided /).locator("time")).toHaveAttribute("datetime", instant);
  await expect(saved.getByText(/^Reward issued /).locator("time")).toHaveAttribute("datetime", original.rewardIssuedAt);
  await expect(saved.getByRole("button")).toHaveCount(0);
  expect(await chronicle.evaluate((node) => node.scrollWidth)).toBeLessThanOrEqual(await chronicle.evaluate((node) => node.clientWidth));
  await frameChronicleElement(open);
  await expect(open).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("chronicle-linked-pending.png"), animations: "disabled", scale: "css" });
  await frameChronicleElement(saved.getByText("Multilateral governance"));
  await page.screenshot({ path: testInfo.outputPath("chronicle-linked-saved.png"), animations: "disabled", scale: "css" });
  await frameChronicleElement(saved.getByText(linkedSaved.choice.feedback, { exact: true }));
  await page.screenshot({ path: testInfo.outputPath("chronicle-linked-review.png"), animations: "disabled", scale: "css" });

  const detail = page.locator(".player-terminal-contract-detail");
  await open.press("Enter");
  await expect.poll(() => observed.contracts).toBeGreaterThan(0);
  await expect(page).toHaveURL(/#contracts$/);
  await expect(page.locator('[data-player-form="contract-submit"]')).toHaveCount(0);
  firstJump.release(contractPage([ordinaryContract, matching], [ordinaryProgress, pendingProgress]));
  await expect(detail.getByRole("heading", { name: matching.title })).toBeVisible();
  await expect(detail.getByText(originalStoryPresentation.question, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "View Chronicle" }).click();
  await showDelivery();
  await linked.getByText("Related Story choices", { exact: true }).press("Enter");
  await expect(open).toBeVisible();
  const beforeStaleJump = observed.contracts;
  contractResponse = staleJump.result;
  await open.press("Enter");
  await expect.poll(() => observed.contracts).toBeGreaterThan(beforeStaleJump);
  await expect(page.locator('[data-player-form="contract-submit"]')).toHaveCount(0);
  staleJump.release(contractPage([ordinaryContract, replacement], [ordinaryProgress, pendingProgress]));
  await expect(detail.getByRole("heading", { name: "This linked Story choice is no longer available" })).toBeVisible();
  await expect(detail.getByText(replacement.storyPresentation.question)).toHaveCount(0);
  await expect(detail.getByRole("heading", { name: ordinaryContract.title })).toHaveCount(0);
  await expect(detail.locator("form")).toHaveCount(0);
  expect(getLinkedRequests()).toHaveLength(2);
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("Chronicle related choices keep repaint focus, retire late reads, and distinguish retry from empty", async ({ page, baseURL }) => {
  const first = hold();
  const leaving = hold();
  let phase = "held";
  const observed = await fixture(page, baseURL, {
    respond: async (_cursor, _count, query) => {
      if (!query.section) return { json: history([]) };
      if (query.section === "deliveries") return { json: deliveryHistory(query.filter ? [requiredDelivery] : [recentDelivery]) };
      expect(query.section).toBe("linked");
      if (query.delivery === requiredDelivery.deliveryId) return { json: linkedHistory([]) };
      if (phase === "held") { await first.result; return { json: linkedHistory([linkedPending]) }; }
      if (phase === "unavailable") return failure;
      if (phase === "leaving") { await leaving.result; return { json: linkedHistory([linkedPending]) }; }
      return { json: linkedHistory([]) };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  await expect(chronicle.getByText("No Story decisions have been recorded yet.")).toBeVisible();
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).press("Enter");
  const linked = chronicle.locator('[data-chronicle-effect="linked"]');
  const summary = linked.locator("summary");
  const seen = () => observed.requests.filter(({ section }) => section === "linked");
  await summary.evaluate((node) => { node.click(); window.Econovaria.playerTerminal.requestRender(); });
  await expect(linked.getByRole("status")).toHaveText("Loading related Story choices…");
  await expect.poll(() => seen().length).toBe(1);
  await summary.press("Space");
  await expect(summary).toBeFocused();
  first.release();
  await expect(chronicle.getByText(linkedPending.title)).toHaveCount(0);

  phase = "unavailable";
  await summary.press("Enter");
  await expect(linked.getByRole("status")).toHaveText("Related Story choices are unavailable.");
  phase = "empty";
  await linked.getByRole("button", { name: "Retry related choices" }).press("Enter");
  await expect(linked.getByText("No pending or saved Story choices are recorded for this delivery.")).toBeVisible();
  await expect(summary).toBeFocused();

  await summary.press("Space");
  phase = "leaving";
  const beforeExit = seen().length;
  await summary.press("Enter");
  await expect.poll(() => seen().length).toBeGreaterThan(beforeExit);
  const required = chronicle.getByRole("button", { name: "Acknowledgement required" });
  await required.press("Enter");
  await expect(chronicle.getByRole("heading", { name: requiredDelivery.title })).toBeVisible();
  leaving.release();
  await expect(required).toBeFocused();
  await summary.press("Enter");
  await expect(linked.getByText("No pending or saved Story choices are recorded for this delivery.")).toBeVisible();
  await expect(chronicle.getByText("Awaiting acknowledgement")).toBeVisible();
  await expect(chronicle.getByText(linkedPending.title)).toHaveCount(0);
  expect(seen().at(-1)).toMatchObject({ delivery: requiredDelivery.deliveryId, cursor: null, filter: null });
  expect(observed.contracts).toBe(0);
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("Chronicle delivery history separates recorded receipt times from pending acknowledgements", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  let failRequired = true;
  let failAllContinuation = true;
  const observed = await fixture(page, baseURL, {
    respond: async (cursor, _count, query) => {
      if (!query.section) return failure;
      if (query.filter === "required") {
        if (failRequired) return failure;
        if (cursor === "olderRequired") return { json: deliveryHistory([oldestDelivery]) };
        return { json: deliveryHistory([requiredDelivery], "olderRequired") };
      }
      if (cursor === "olderAll") return failAllContinuation ? failure : { json: deliveryHistory([requiredDelivery]) };
      return { json: deliveryHistory([recentDelivery], "olderAll") };
    },
  });

  const chronicle = page.locator('[data-page="chronicle"]');
  const choices = chronicle.getByRole("button", { name: "Saved choices" });
  const deliveries = chronicle.getByRole("button", { name: "Story deliveries", exact: true });
  const all = chronicle.getByRole("button", { name: "All deliveries" });
  const required = chronicle.getByRole("button", { name: "Acknowledgement required" });
  const loadMore = chronicle.getByRole("button", { name: "Load more deliveries" });
  await expect(chronicle.getByRole("heading", { name: "This section could not be loaded" })).toBeVisible();
  await deliveries.click();
  const receiptCard = chronicle.getByRole("listitem").first();
  await expect(receiptCard.getByRole("heading", { name: recentDelivery.title })).toBeVisible();
  for (const [label, field] of [
    ["Delivered", "deliveredAt"], ["Seen", "seenAt"], ["Acknowledged", "acknowledgedAt"], ["Dismissed", "dismissedAt"],
  ]) {
    await expect(receiptCard.getByText(new RegExp(`^${label} `)).locator("time")).toHaveAttribute("datetime", recentDelivery[field]);
  }
  await expect(receiptCard.getByText("Awaiting acknowledgement")).toHaveCount(0);
  await expect(chronicle.getByRole("heading", { name: requiredDelivery.title })).toHaveCount(0);
  await receiptCard.scrollIntoViewIfNeeded();
  const dismissal = receiptCard.getByText(/^Dismissed /);
  await dismissal.evaluate((element) => {
    const nav = document.querySelector(".player-terminal-mobile-nav")?.getBoundingClientRect();
    const viewportBottom = nav?.height ? nav.top : globalThis.innerHeight;
    const excess = element.getBoundingClientRect().bottom - viewportBottom + 12;
    if (excess > 0) globalThis.scrollBy({ top: excess, behavior: "instant" });
  });
  await expect.poll(() => dismissal.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
  })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("chronicle-delivery-times.png"), animations: "disabled", scale: "css" });

  await required.click();
  await expect(chronicle.getByRole("alert")).toContainText("Story deliveries could not be loaded.");
  await choices.click();
  await expect(chronicle.getByRole("alert")).toContainText("Story decisions could not be loaded.");
  await deliveries.click();
  await expect(required).toHaveAttribute("aria-pressed", "true");
  failRequired = false;
  await chronicle.getByRole("button", { name: "Retry this section" }).click();
  const pendingTitle = chronicle.getByRole("heading", { name: requiredDelivery.title });
  await expect(pendingTitle).toBeVisible();
  await expect(chronicle.getByText("Awaiting acknowledgement")).toHaveCount(1);
  await expect(chronicle.locator("time")).toHaveCount(1);
  await expect(chronicle.locator("time")).toHaveAttribute("datetime", requiredDelivery.deliveredAt);
  await expect(chronicle.getByRole("button", { name: "Acknowledge", exact: true })).toHaveCount(0);
  await expect(chronicle.locator("form")).toHaveCount(0);
  expect(await chronicle.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(await chronicle.evaluate((element) => element.clientWidth));
  await pendingTitle.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("chronicle-required-delivery.png"), animations: "disabled", scale: "css" });
  await loadMore.click();
  const oldest = chronicle.getByRole("heading", { name: oldestDelivery.title });
  await expect(oldest).toBeFocused();
  await expect(chronicle.getByRole("listitem")).toHaveCount(2);

  await all.click();
  await expect(chronicle.getByRole("heading", { name: recentDelivery.title })).toBeVisible();
  await expect(oldest).toHaveCount(0);
  await loadMore.click();
  await expect(chronicle.getByRole("status")).toHaveText("More deliveries could not be loaded. Try again.");
  await expect(loadMore).toBeFocused();
  await expect(chronicle.getByRole("heading", { name: recentDelivery.title })).toBeVisible();
  failAllContinuation = false;
  await loadMore.click();
  await expect(pendingTitle).toBeFocused();
  await expect(chronicle.getByRole("listitem")).toHaveCount(2);

  expect(observed.requests.filter(({ section }) => !section)).toHaveLength(2);
  expect(observed.requests.filter(({ cursor }) => cursor === "olderRequired")).toEqual([
    { section: "deliveries", filter: "required", cursor: "olderRequired" },
  ]);
  expect(observed.requests.filter(({ cursor }) => cursor === "olderAll")).toEqual(Array(3).fill({
    section: "deliveries", filter: null, cursor: "olderAll",
  }));
  expect(observed.requests.filter(({ section, filter, cursor }) => section && !filter && !cursor)).toHaveLength(1);
  expect(observed.methods.every(method => method === "GET")).toBe(true);
});

test("Chronicle reads exact posted cash only when a delivery disclosure is opened", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const first = { receiptId: `schc_${"e".repeat(32)}`, signedAmount: "99999999999999.9999", currencyCode: "ECO", postedAt: instant };
  const second = { receiptId: `schc_${"f".repeat(32)}`, signedAmount: "-0.0001", currencyCode: "WORLDCOIN10", postedAt: olderInstant };
  const firstRead = hold();
  const loadMore = hold();
  let failInitial = true;
  let failContinuation = true;
  const observed = await fixture(page, baseURL, {
    respond: async (cursor, _count, query) => {
      if (!query.section) return { json: history([original]) };
      if (query.section === "deliveries") return { json: deliveryHistory([recentDelivery, requiredDelivery]) };
      if (query.delivery === requiredDelivery.deliveryId) return { json: cashHistory([]) };
      expect(query.delivery).toBe(recentDelivery.deliveryId);
      if (cursor) {
        expect(cursor).toBe("olderCash");
        if (failContinuation) return failure;
        await loadMore.result;
        return { json: cashHistory([second]) };
      }
      if (failInitial) { await firstRead.result; return failure; }
      return { json: cashHistory([first], "olderCash") };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  const cashReads = () => observed.requests.filter(({ section }) => section === "cash");
  const deliveries = chronicle.getByRole("button", { name: "Story deliveries", exact: true });
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  await deliveries.click();
  const card = chronicle.locator("article").filter({ has: page.getByRole("heading", { name: recentDelivery.title }) });
  const secondCard = chronicle.locator("article").filter({ has: page.getByRole("heading", { name: requiredDelivery.title }) });
  const summary = card.getByText("Posted Story cash", { exact: true });
  await expect(summary).toHaveText("Posted Story cash");
  expect(cashReads()).toEqual([]);
  await summary.focus();
  await summary.press("Enter");
  await expect(card.getByRole("status")).toHaveText("Loading posted Story cash…");
  await expect.poll(() => cashReads()).toEqual([{ section: "cash", filter: null, delivery: recentDelivery.deliveryId, cursor: null }]);
  firstRead.release();
  await expect(card.getByRole("status")).toHaveText("Posted Story cash is unavailable.");
  failInitial = false;
  const retry = card.getByRole("button", { name: "Retry posted cash" });
  await retry.click();
  const receipts = card.getByRole("list", { name: "Posted cash receipts" });
  const positive = receipts.getByRole("listitem").first();
  await expect(positive).toBeFocused();
  await expect(positive).toContainText("+99999999999999.9999 ECO");
  await expect(positive.locator("time")).toHaveAttribute("datetime", instant);
  await expect(positive.locator("time")).toHaveText("2026-12-11 01:01:01.123456 UTC");

  const more = card.getByRole("button", { name: "Load more posted cash" });
  await more.click();
  await expect(retry).toBeFocused();
  await expect(card.getByRole("status")).toHaveText("More posted Story cash could not be loaded.");
  await expect(receipts.getByRole("listitem")).toHaveCount(1);
  failContinuation = false;
  await retry.click();
  await expect.poll(() => cashReads().filter(({ cursor }) => cursor === "olderCash").length).toBe(3);
  await summary.focus();
  loadMore.release();
  const negative = receipts.getByRole("listitem").last();
  await expect(negative).toContainText("-0.0001 WORLDCOIN10");
  await expect(negative.locator("time")).toHaveAttribute("datetime", olderInstant);
  await expect(summary).toBeFocused();
  await expect(more).toHaveCount(0);
  expect(await chronicle.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(await chronicle.evaluate((element) => element.clientWidth));
  await (mobile ? summary : card).evaluate((node) => node.scrollIntoView({ block: "center" }));
  await expect(positive).toBeInViewport();
  await expect(negative).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("chronicle-posted-story-cash.png"), animations: "disabled", scale: "css" });

  await secondCard.getByText("Posted Story cash", { exact: true }).click();
  await expect(secondCard.getByText("No posted Story cash activity for this delivery.")).toBeVisible();
  await expect(secondCard.getByText("Awaiting acknowledgement")).toBeVisible();
  await expect(receipts.getByRole("listitem")).toHaveCount(2);
  await expect(card.getByText(/^Dismissed /).locator("time")).toHaveAttribute("datetime", recentDelivery.dismissedAt);
  await chronicle.getByRole("button", { name: "Saved choices" }).click();
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  expect(observed.requests.filter(({ section }) => !section)).toHaveLength(1);
  expect(cashReads().filter(({ delivery }) => delivery === requiredDelivery.deliveryId)).toHaveLength(1);
  expect(observed.methods.every(method => method === "GET")).toBe(true);
});

test("Chronicle retires held cash reads when their disclosure closes or the delivery view changes", async ({ page, baseURL }) => {
  const first = hold();
  const second = hold();
  const receipt = { receiptId: `schc_${"e".repeat(32)}`, signedAmount: "1.2300", currencyCode: "ECO", postedAt: instant };
  let cashReads = 0;
  const observed = await fixture(page, baseURL, {
    respond: async (_cursor, _count, query) => {
      if (!query.section) return { json: history([original]) };
      if (query.section === "deliveries") return { json: deliveryHistory(query.filter ? [requiredDelivery] : [recentDelivery]) };
      if (++cashReads === 1) await first.result;
      else if (cashReads === 2) await second.result;
      else return { json: cashHistory([]) };
      return { json: cashHistory([receipt]) };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  const summary = chronicle.getByText("Posted Story cash", { exact: true });
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).click();
  await summary.click();
  await expect.poll(() => cashReads).toBe(1);
  await summary.click();
  await expect(chronicle.locator("details[open]")).toHaveCount(0);
  first.release();
  await expect(chronicle.getByText("+1.2300 ECO")).toHaveCount(0);
  await summary.click();
  await expect.poll(() => cashReads).toBe(2);
  const required = chronicle.getByRole("button", { name: "Acknowledgement required" });
  await required.click();
  await expect(chronicle.getByRole("heading", { name: requiredDelivery.title })).toBeVisible();
  second.release();
  await expect(chronicle.getByText("+1.2300 ECO")).toHaveCount(0);
  await expect(required).toBeFocused();
  await summary.click();
  await expect(chronicle.getByText("No posted Story cash activity for this delivery.")).toBeVisible();
  expect(observed.requests.filter(({ section }) => section === "cash").map(({ delivery }) => delivery)).toEqual([
    recentDelivery.deliveryId, recentDelivery.deliveryId, requiredDelivery.deliveryId,
  ]);
});

test("Chronicle keeps cash disclosure activation across an immediate shell render", async ({ page, baseURL }) => {
  const observed = await fixture(page, baseURL, {
    respond: async (_cursor, _count, query) => {
      if (!query.section) return { json: history([original]) };
      if (query.section === "deliveries") return { json: deliveryHistory([recentDelivery]) };
      return { json: cashHistory([]) };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).click();
  const summary = chronicle.getByText("Posted Story cash", { exact: true });
  await summary.evaluate((element) => {
    element.click();
    window.Econovaria.playerTerminal.requestRender();
  });
  await expect(chronicle.getByText("No posted Story cash activity for this delivery.")).toBeVisible();
  expect(observed.requests.filter(({ section }) => section === "cash")).toHaveLength(1);
  await summary.focus();
  await summary.press("Space");
  await expect(chronicle.locator("details[open]")).toHaveCount(0);
  await expect(summary).toBeFocused();
});

test("Chronicle shows recorded class route effects and distinguishes current, superseded, and unknown states", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const earlier = { ...currentRoute, receiptId: `wrc_${"b".repeat(32)}`, reason: "shortage",
    costMultiplierBasisPoints: 1000, appliedStatus: "closed", appliedAt: olderInstant, effectState: "superseded" };
  const unknown = { ...currentRoute, receiptId: `wrc_${"c".repeat(32)}`, routeId: "rte_bay_pier", fromLocationId: "loc_bay",
    toLocationId: "loc_pier", fromLocationName: null, toLocationName: "Northreach Pier", appliedStatus: "open",
    reason: "recovery", appliedAt: oldestDelivery.deliveredAt, effectState: "unknown" };
  const firstRead = hold();
  const continuation = hold();
  let failInitial = true;
  const observed = await fixture(page, baseURL, {
    respond: async (cursor, _count, query) => {
      if (!query.section) return { json: history([original]) };
      if (query.section === "deliveries") return { json: deliveryHistory([recentDelivery]) };
      if (query.section === "cash") return { json: cashHistory([]) };
      expect(query.delivery).toBe(recentDelivery.deliveryId);
      if (cursor) {
        expect(cursor).toBe("olderRoute");
        await continuation.result;
        return { json: routeHistory([earlier, unknown]) };
      }
      if (failInitial) { await firstRead.result; return failure; }
      return { json: routeHistory([currentRoute], "olderRoute") };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).click();
  const routes = chronicle.locator('[data-chronicle-effect="routes"]');
  const routeSummary = routes.getByText("Class route effects", { exact: true });
  const cash = chronicle.locator('[data-chronicle-effect="cash"]');
  await expect(routeSummary).toBeVisible();
  expect(observed.requests.filter(({ section }) => ["cash", "routes"].includes(section))).toEqual([]);
  await routeSummary.focus();
  await routeSummary.press("Enter");
  await expect(routes.getByRole("status")).toHaveText("Loading class route effects…");
  const cashSummary = cash.getByText("Posted Story cash", { exact: true });
  await cashSummary.focus();
  await cashSummary.press("Enter");
  await expect(cash.getByText("No posted Story cash activity for this delivery.")).toBeVisible();
  firstRead.release();
  await expect(routes.getByRole("status")).toHaveText("Class route effects are unavailable.");
  failInitial = false;
  await routes.getByRole("button", { name: "Retry route effects" }).click();
  const receipts = routes.getByRole("list", { name: "Recorded class route effects" });
  const current = receipts.getByRole("listitem").first();
  await expect(current).toBeFocused();
  await expect(current.getByRole("heading", { name: "Harbour Landing to Southridge Pass" })).toBeVisible();
  await expect(current).toContainText("Still in effect when checked");
  await expect(current).toContainText("Restricted");
  await expect(current).toContainText("Meridian disruption");
  await expect(current).toContainText("×1.2501");
  await expect(current).toContainText("×2");
  await expect(current.locator("time")).toHaveAttribute("datetime", instant);
  await frameChronicleElement(current, "time");
  await page.screenshot({ path: testInfo.outputPath("chronicle-route-current.png"), animations: "disabled", scale: "css" });
  await routes.getByRole("button", { name: "Load more route effects" }).click();
  await expect.poll(() => observed.requests.some(({ cursor }) => cursor === "olderRoute")).toBe(true);
  await routeSummary.focus();
  continuation.release();
  await expect(receipts.getByRole("listitem")).toHaveCount(3);
  await expect(routeSummary).toBeFocused();
  const superseded = receipts.getByRole("listitem").nth(1);
  await expect(superseded).toContainText("Superseded");
  await expect(superseded).toContainText("Closed");
  await expect(superseded).toContainText("×0.1");
  await expect(superseded.locator("time")).toHaveAttribute("datetime", olderInstant);
  const unavailable = receipts.getByRole("listitem").last();
  await expect(unavailable.getByRole("heading", { name: "Unknown origin to Northreach Pier" })).toBeVisible();
  await expect(unavailable).toContainText("Current state unavailable");
  await expect(unavailable).toContainText("Open");
  await expect(unavailable).not.toContainText(unknown.routeId);
  await expect(unavailable).not.toContainText(unknown.fromLocationId);
  await expect(unavailable.locator("time")).toHaveAttribute("datetime", unknown.appliedAt);
  expect(await chronicle.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(await chronicle.evaluate((element) => element.clientWidth));
  await frameChronicleElement(unavailable, "time");
  await page.screenshot({ path: testInfo.outputPath("chronicle-route-unknown.png"), animations: "disabled", scale: "css" });

  await expect(cash.getByText("No posted Story cash activity for this delivery.")).toBeVisible();
  await expect(chronicle.getByText(/^Acknowledged /).locator("time")).toHaveAttribute("datetime", recentDelivery.acknowledgedAt);
  await chronicle.getByRole("button", { name: "Saved choices" }).click();
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  expect(observed.requests.filter(({ section }) => !section)).toHaveLength(1);
  expect(observed.requests.filter(({ section }) => section === "cash")).toHaveLength(1);
  expect(observed.methods.every(method => method === "GET")).toBe(true);
});

test("Chronicle preserves recorded class location availability after a later change", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const labelWithMarkup = '<em data-location-probe>항구 창고</em> ' + "WarehouseAvailabilityReport".repeat(4);
  const shortage = { ...closedLocation, receiptId: `wlc_${"b".repeat(32)}`, locationId: "loc_southridge_warehouse",
    locationName: labelWithMarkup, appliedAvailability: "shortage", appliedAt: olderInstant, effectState: "current" };
  const unverified = { ...closedLocation, receiptId: `wlc_${"c".repeat(32)}`, locationId: "loc_estuary",
    locationName: "4750d739-442d-4fd6-a10b-e25d92e30754", appliedAvailability: "conflict",
    appliedAt: oldestDelivery.deliveredAt, effectState: "unknown" };
  let laterChange = false;
  let failContinuation = true;
  const observed = await fixture(page, baseURL, {
    respond: (cursor, _count, query) => {
      if (!query.section) return { json: history([original]) };
      if (query.section === "deliveries") return { json: deliveryHistory([recentDelivery]) };
      expect(query).toEqual({ section: "locations", filter: null, cursor, delivery: recentDelivery.deliveryId });
      if (cursor) {
        expect(cursor).toBe("olderLocations");
        return failContinuation ? failure : { json: locationHistory([shortage, unverified]) };
      }
      const receipt = laterChange ? { ...closedLocation, effectState: "superseded", currentAvailability: "normal" } : closedLocation;
      return { json: locationHistory([receipt], "olderLocations") };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).press("Enter");
  await expect(chronicle.getByRole("heading", { name: recentDelivery.title })).toBeVisible();
  const effects = chronicle.locator('[data-chronicle-effect="locations"]');
  const summary = effects.locator("summary");
  await expect(summary).toHaveText("Class location effects");
  expect(observed.requests.some(({ section }) => section === "locations")).toBe(false);
  await summary.press("Enter");
  const receipts = effects.getByRole("list", { name: "Recorded class location effects" }).getByRole("listitem");
  const record = receipts.first();
  await expect(record.getByRole("heading", { name: closedLocation.locationName })).toBeVisible();
  await expect(record).toContainText("Still in effect when checked");
  await expect(record).toContainText("Recorded availability Closed");
  await expect(record.locator("time")).toHaveAttribute("datetime", closedLocation.appliedAt);
  const originalElementId = await record.getAttribute("id");
  await frameChronicleElement(effects, "li");
  await expect(summary).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("chronicle-location-current.png"), animations: "disabled", scale: "css" });

  await summary.press("Space");
  laterChange = true;
  await summary.press("Enter");
  await expect(record).toContainText("Superseded");
  await expect(record).toContainText("Recorded availability Closed");
  await expect(record).not.toContainText(/normal|loc_northreach_pier/i);
  await expect(record).toHaveAttribute("id", originalElementId);
  await expect(record.locator("time")).toHaveAttribute("datetime", closedLocation.appliedAt);
  await frameChronicleElement(effects, "li");
  await expect(summary).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("chronicle-location-superseded.png"), animations: "disabled", scale: "css" });

  await effects.getByRole("button", { name: "Load more location effects" }).press("Enter");
  await expect(effects.getByRole("status")).toHaveText("More class location effects could not be loaded.");
  const retry = effects.getByRole("button", { name: "Retry location effects" });
  await expect(retry).toBeFocused();
  await expect(record).toContainText("Recorded availability Closed");
  failContinuation = false;
  await retry.press("Enter");
  await expect(receipts).toHaveCount(3);
  const earlier = receipts.nth(1);
  await expect(earlier).toBeFocused();
  await expect(earlier.getByRole("heading", { name: labelWithMarkup, exact: true })).toBeVisible();
  await expect(effects.locator("[data-location-probe]")).toHaveCount(0);
  await expect(earlier).toContainText("Recorded availability Shortage");
  await expect(earlier.locator("time")).toHaveAttribute("datetime", shortage.appliedAt);
  const unknown = receipts.last();
  await expect(unknown.getByRole("heading", { name: "Unknown location" })).toBeVisible();
  await expect(unknown).toContainText("Recorded availability Conflict");
  await expect(unknown).toContainText("Current state unavailable");
  await expect(unknown.locator("time")).toHaveAttribute("datetime", unverified.appliedAt);
  await expect(unknown).not.toContainText(unverified.locationName);
  await expect(unknown).not.toContainText(unverified.locationId);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientWidth));
  await frameChronicleElement(unknown);
  await page.screenshot({ path: testInfo.outputPath("chronicle-location-unknown.png"), animations: "disabled", scale: "css" });

  await chronicle.getByRole("button", { name: "Saved choices" }).press("Enter");
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  expect(observed.requests.map(({ section }) => section).filter((section) => section !== "locations")).toEqual([null, "deliveries"]);
  expect(observed.contracts).toBe(0);
  const expectedPaths = new Set(["/players/me", "/players/me/capabilities", "/players/me/game/dashboard", "/players/me/story-chronicle"]);
  expect(observed.paths.filter((path) => !expectedPaths.has(path))).toEqual([]);
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("Chronicle location effects retry and discard held reads from a closed disclosure or retired delivery", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const heldClose = hold();
  const heldFilter = hold();
  let phase = "close";
  const observed = await fixture(page, baseURL, {
    respond: async (_cursor, _count, query) => {
      if (!query.section) return { json: history([]) };
      if (query.section === "deliveries") return { json: deliveryHistory(query.filter ? [requiredDelivery] : [recentDelivery]) };
      expect(query).toMatchObject({ section: "locations", filter: null, cursor: null });
      if (query.delivery === requiredDelivery.deliveryId) return { json: locationHistory([]) };
      expect(query.delivery).toBe(recentDelivery.deliveryId);
      if (phase === "close") { await heldClose.result; return { json: locationHistory([closedLocation]) }; }
      if (phase === "unavailable") return failure;
      if (phase === "leaving") { await heldFilter.result; return { json: locationHistory([closedLocation]) }; }
      return { json: locationHistory([]) };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  await expect(chronicle.getByText("No Story decisions have been recorded yet.")).toBeVisible();
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).press("Enter");
  await expect(chronicle.getByRole("heading", { name: recentDelivery.title })).toBeVisible();
  const effects = chronicle.locator('[data-chronicle-effect="locations"]');
  const summary = effects.locator("summary");
  const reads = () => observed.requests.filter(({ section }) => section === "locations");
  await summary.evaluate((node) => { node.click(); window.Econovaria.playerTerminal.requestRender(); });
  await expect(effects.getByRole("status")).toHaveText("Loading class location effects…");
  await expect.poll(() => reads().length).toBe(1);
  await summary.press("Space");
  heldClose.release();
  await expect(summary).toBeFocused();
  await expect(effects).not.toHaveAttribute("open");
  await expect(effects.getByRole("listitem")).toHaveCount(0);

  phase = "unavailable";
  await summary.press("Enter");
  await expect(effects.getByRole("status")).toHaveText("Class location effects are unavailable.");
  const empty = effects.getByText("No class location effects are recorded for this delivery.");
  await expect(empty).toHaveCount(0);
  phase = "empty";
  await effects.getByRole("button", { name: "Retry location effects" }).press("Enter");
  await expect(empty).toBeVisible();
  await expect(summary).toBeFocused();

  await summary.press("Space");
  phase = "leaving";
  const beforeExit = reads().length;
  await summary.press("Enter");
  await expect.poll(() => reads().length).toBeGreaterThan(beforeExit);
  const required = chronicle.getByRole("button", { name: "Acknowledgement required" });
  await required.press("Enter");
  await expect(chronicle.getByRole("heading", { name: requiredDelivery.title })).toBeVisible();
  heldFilter.release();
  await expect(required).toBeFocused();
  await expect(effects).not.toHaveAttribute("open");
  await summary.press("Enter");
  await expect(empty).toBeVisible();
  await expect(chronicle.getByText("Awaiting acknowledgement")).toBeVisible();
  await expect(effects.getByRole("listitem")).toHaveCount(0);
  expect(reads().at(-1)).toEqual({ section: "locations", filter: null, cursor: null, delivery: requiredDelivery.deliveryId });
  expect(observed.contracts).toBe(0);
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("Chronicle reads queued and included Story FX fixing effects without replacing the old receipt", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  let phase = "queued";
  let failureOnContinuation = true;
  const observed = await fixture(page, baseURL, {
    respond: (cursor, _count, query) => {
      if (!query.section) return { json: history([original]) };
      if (query.section === "deliveries") return { json: deliveryHistory([recentDelivery]) };
      expect(query).toEqual({ section: "fx", filter: null, delivery: recentDelivery.deliveryId, cursor });
      if (cursor) {
        expect(cursor).toBe("olderFx");
        return failureOnContinuation ? failure : { json: fxHistory([includedFx]) };
      }
      if (phase === "queued") return { json: fxHistory([queuedFx]) };
      if (phase === "included") return { json: fxHistory([{
        ...includedFx, adjustmentsBasisPoints: { NRC: 250 }, fixing: { ...includedFx.fixing, rate: "9.87654321" },
      }]) };
      return { json: fxHistory([newerFx], "olderFx") };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).press("Enter");
  await expect(chronicle.getByRole("heading", { name: recentDelivery.title })).toBeVisible();
  const fx = chronicle.locator('[data-chronicle-effect="fx"]');
  const summary = fx.locator("summary");
  await expect(summary).toHaveText("Class FX fixing effects");
  expect(observed.requests.some(({ section }) => section === "fx")).toBe(false);
  await summary.press("Enter");
  const list = fx.getByRole("list", { name: "Story FX fixing receipts" });
  const first = list.getByRole("listitem").first();
  await expect(first.getByRole("heading", { name: "Queued for an eligible FX fixing" })).toBeVisible();
  const receiptElementId = await first.getAttribute("id");
  await expect(first).toContainText("NRC, YRC");
  await expect(first.locator("time").nth(0)).toHaveAttribute("datetime", queuedFx.authorizedAt);
  await expect(first.locator("time").nth(1)).toHaveAttribute("datetime", queuedFx.eligibleAt);
  await expect(first.locator("time")).toHaveCount(2);
  await expect(first).not.toContainText("Class fixing date");
  await frameChronicleElement(fx, "li");
  await expect(summary).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("chronicle-fx-queued.png"), animations: "disabled", scale: "css" });

  await summary.press("Space");
  phase = "included";
  await summary.press("Enter");
  const includedHeading = "Included in the class FX fixing";
  await expect(first.getByRole("heading", { name: includedHeading })).toBeVisible();
  await expect(first).toHaveAttribute("id", receiptElementId);
  await expect(first).toContainText("2026-12-12 · Asia/Seoul");
  await expect(first.locator("time").nth(2)).toHaveAttribute("datetime", includedFx.fixing.localDate);
  await expect(first.locator("time").nth(3)).toHaveAttribute("datetime", includedFx.fixing.effectiveAt);
  await expect(first).toContainText("23:59:00.000010 UTC");
  await expect(first).not.toContainText(/9\.87654321|\b250\b|\b(?:fxs|fxf)_/);
  await frameChronicleElement(fx, "li");
  await expect(summary).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("chronicle-fx-included.png"), animations: "disabled", scale: "css" });

  await summary.press("Space");
  phase = "newer";
  await summary.press("Enter");
  await expect(first).toContainText(newerFx.fixing.localDate);
  await fx.getByRole("button", { name: "Load more FX fixing effects" }).press("Enter");
  await expect(fx.getByRole("status")).toHaveText("More class FX fixing effects could not be loaded.");
  await expect(first).toContainText(newerFx.fixing.localDate);
  failureOnContinuation = false;
  await fx.getByRole("button", { name: "Retry FX fixing effects" }).press("Enter");
  const historical = list.getByRole("listitem").last();
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(historical).toHaveAttribute("id", receiptElementId);
  await expect(historical).toBeFocused();
  await expect(historical.locator("time").last()).toHaveAttribute("datetime", includedFx.fixing.effectiveAt);
  await expect(first.locator("time").last()).toHaveAttribute("datetime", newerFx.fixing.effectiveAt);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientWidth));

  await chronicle.getByRole("button", { name: "Saved choices" }).press("Enter");
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  expect(observed.requests.filter(({ section }) => !section)).toHaveLength(1);
  expect(observed.contracts).toBe(0);
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("Chronicle retires held FX fixing reads when a disclosure closes or its delivery view changes", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const closeRead = hold();
  const filterRead = hold();
  let phase = "held";
  const observed = await fixture(page, baseURL, {
    respond: async (_cursor, _count, query) => {
      if (!query.section) return { json: history([]) };
      if (query.section === "deliveries") return { json: deliveryHistory(query.filter ? [requiredDelivery] : [recentDelivery]) };
      expect(query).toMatchObject({ section: "fx", cursor: null, filter: null });
      if (query.delivery === requiredDelivery.deliveryId) return { json: fxHistory([]) };
      expect(query.delivery).toBe(recentDelivery.deliveryId);
      if (phase === "held") { await closeRead.result; return { json: fxHistory([queuedFx]) }; }
      if (phase === "unavailable") return failure;
      if (phase === "leaving") { await filterRead.result; return { json: fxHistory([includedFx]) }; }
      return { json: fxHistory([]) };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  await expect(chronicle.getByText("No Story decisions have been recorded yet.")).toBeVisible();
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).press("Enter");
  await expect(chronicle.getByRole("heading", { name: recentDelivery.title })).toBeVisible();
  const fx = chronicle.locator('[data-chronicle-effect="fx"]');
  const summary = fx.locator("summary");
  const seenFx = () => observed.requests.filter(({ section }) => section === "fx");
  await summary.evaluate((node) => { node.click(); window.Econovaria.playerTerminal.requestRender(); });
  await expect(fx.getByRole("status")).toHaveText("Loading class FX fixing effects…");
  await expect.poll(() => seenFx().length).toBe(1);
  await summary.press("Space");
  await expect(summary).toBeFocused();
  closeRead.release();
  await expect(fx).not.toHaveAttribute("open");
  await expect(fx.getByRole("listitem")).toHaveCount(0);

  phase = "unavailable";
  await summary.press("Enter");
  await expect(fx.getByRole("status")).toHaveText("Class FX fixing effects are unavailable.");
  phase = "empty";
  await fx.getByRole("button", { name: "Retry FX fixing effects" }).press("Enter");
  const empty = fx.getByText("No class FX fixing effects are recorded for this delivery.");
  await expect(empty).toBeVisible();
  await expect(summary).toBeFocused();

  await summary.press("Space");
  phase = "leaving";
  const beforeExit = seenFx().length;
  await summary.press("Enter");
  await expect.poll(() => seenFx().length).toBeGreaterThan(beforeExit);
  const required = chronicle.getByRole("button", { name: "Acknowledgement required" });
  await required.press("Enter");
  await expect(chronicle.getByRole("heading", { name: requiredDelivery.title })).toBeVisible();
  filterRead.release();
  await expect(required).toBeFocused();
  await expect(fx).not.toHaveAttribute("open");
  await summary.press("Enter");
  await expect(empty).toBeVisible();
  await expect(chronicle.getByText("Awaiting acknowledgement")).toBeVisible();
  await expect(fx.getByRole("listitem")).toHaveCount(0);
  expect(seenFx().at(-1)).toEqual({ section: "fx", delivery: requiredDelivery.deliveryId, cursor: null, filter: null });
  expect(observed.contracts).toBe(0);
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("Chronicle keeps route activation through shell repaint and discards another delivery's late result", async ({ page, baseURL }) => {
  const initialChoices = hold();
  const oldRead = hold();
  const observed = await fixture(page, baseURL, {
    respond: async (_cursor, _count, query) => {
      if (!query.section) {
        await initialChoices.result;
        return { json: history([original]) };
      }
      if (query.section === "deliveries") return { json: deliveryHistory(query.filter ? [requiredDelivery] : [recentDelivery]) };
      if (query.delivery === recentDelivery.deliveryId) {
        await oldRead.result;
        return { json: routeHistory([currentRoute]) };
      }
      return { json: routeHistory([]) };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  const deliveries = chronicle.getByRole("button", { name: "Story deliveries", exact: true });
  await expect.poll(() => observed.requests.filter(({ section }) => !section)).toHaveLength(1);
  await deliveries.click();
  await expect(chronicle.getByRole("heading", { name: recentDelivery.title })).toBeVisible();
  initialChoices.release();
  await expect(deliveries).toHaveAttribute("aria-pressed", "true");
  await expect(chronicle.getByRole("heading", { name: heading })).toHaveCount(0);
  const routes = chronicle.locator('[data-chronicle-effect="routes"]');
  const summary = routes.locator("summary");
  await summary.evaluate((element) => {
    element.click();
    window.Econovaria.playerTerminal.requestRender();
  });
  await expect(routes.getByRole("status")).toHaveText("Loading class route effects…");
  await expect.poll(() => observed.requests.filter(({ section }) => section === "routes").map(({ delivery }) => delivery)).toEqual([
    recentDelivery.deliveryId,
  ]);
  const required = chronicle.getByRole("button", { name: "Acknowledgement required" });
  await required.click();
  await expect(chronicle.getByRole("heading", { name: requiredDelivery.title })).toBeVisible();
  oldRead.release();
  await expect(chronicle.getByText("Still in effect when checked")).toHaveCount(0);
  await expect(required).toBeFocused();
  await summary.focus();
  await summary.press("Space");
  await expect(routes.getByText("No class route effects are recorded for this delivery.")).toBeVisible();
  await expect(chronicle.getByText("Awaiting acknowledgement")).toBeVisible();
  await expect(summary).toBeFocused();
  expect(observed.requests.filter(({ section }) => section === "routes").map(({ delivery }) => delivery)).toEqual([
    recentDelivery.deliveryId, requiredDelivery.deliveryId,
  ]);
});

test("Chronicle cancels held delivery sections and continuations without disturbing saved choices", async ({ page, baseURL }) => {
  const firstAll = hold();
  const continuation = hold();
  let allReads = 0;
  const observed = await fixture(page, baseURL, {
    respond: async (cursor, _count, query) => {
      if (!query.section) return { json: history([original]) };
      if (query.filter === "required") return { json: deliveryHistory([]) };
      if (cursor) {
        await continuation.result;
        return { json: deliveryHistory([oldestDelivery]) };
      }
      if (++allReads === 1) {
        await firstAll.result;
        return { json: deliveryHistory([oldestDelivery]) };
      }
      return { json: deliveryHistory([recentDelivery], "olderAll") };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  const deliveries = chronicle.getByRole("button", { name: "Story deliveries", exact: true });
  const required = chronicle.getByRole("button", { name: "Acknowledgement required" });
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  await deliveries.click();
  await expect.poll(() => allReads).toBe(1);
  await required.press("Enter");
  await expect(required).toHaveAttribute("aria-pressed", "true");
  await expect(chronicle.getByText("No Story deliveries await acknowledgement.")).toBeVisible();
  firstAll.release();
  await expect(chronicle.getByRole("heading", { name: oldestDelivery.title })).toHaveCount(0);
  await expect(required).toHaveAttribute("aria-pressed", "true");

  await chronicle.getByRole("button", { name: "All deliveries" }).click();
  await expect(chronicle.getByRole("heading", { name: recentDelivery.title })).toBeVisible();
  await Promise.all([
    waitForChronicleContinuation(page, "olderAll"),
    chronicle.getByRole("button", { name: "Load more deliveries" }).click(),
  ]);
  await chronicle.getByRole("button", { name: "Saved choices" }).click();
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  continuation.release();
  await expect(chronicle.getByRole("heading", { name: oldestDelivery.title })).toHaveCount(0);
  await expect.poll(() => observed.requests.filter(({ cursor }) => cursor === "olderAll")).toEqual([
    { section: "deliveries", filter: null, cursor: "olderAll" },
  ]);
  expect(observed.requests.filter(({ section }) => !section)).toHaveLength(1);
  expect(observed.methods.every(method => method === "GET")).toBe(true);
});

test("Chronicle keeps exact public Market bulletins and their own continuation", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const cursor = Buffer.from(JSON.stringify([firstBulletin.postedAt, firstBulletin.receiptId, recentDelivery.deliveryId])).toString("base64url");
  expect(cursor).toHaveLength(188);
  let failContinuation = true;
  const observed = await fixture(page, baseURL, {
    respond: (position, _count, query) => {
      if (!query.section) return { json: history([original]) };
      if (query.section === "deliveries") return { json: deliveryHistory([recentDelivery]) };
      if (query.section === "cash") return { json: cashHistory([]) };
      expect(query).toEqual({ section: "bulletins", filter: null, cursor: position, delivery: recentDelivery.deliveryId });
      if (position) {
        expect(position).toBe(cursor);
        return failContinuation ? failure : { json: bulletinHistory([laterPageBulletin]) };
      }
      return { json: bulletinHistory([{ ...firstBulletin, shockId: internalBulletinId }], cursor) };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).press("Enter");
  await expect(chronicle.getByRole("heading", { name: recentDelivery.title })).toBeVisible();
  const cash = chronicle.locator('[data-chronicle-effect="cash"]');
  await cash.locator("summary").press("Enter");
  await expect(cash.getByText("No posted Story cash activity for this delivery.")).toBeVisible();
  const detail = chronicle.locator('[data-chronicle-effect="bulletins"]');
  const summary = detail.locator("summary");
  await expect(summary).toHaveText("Market bulletins");
  expect(observed.requests.some(({ section }) => section === "bulletins")).toBe(false);
  await summary.press("Enter");
  const list = detail.getByRole("list", { name: "Posted Market bulletins" });
  const record = list.getByRole("listitem").first();
  await expect(record.getByRole("heading", { name: firstBulletin.headline })).toBeVisible();
  await expect(record.locator(".player-terminal-chronicle-bulletin-copy")).toHaveJSProperty("textContent", firstBulletin.explanation);
  await expect(record.locator("time")).toHaveAttribute("datetime", firstBulletin.postedAt);
  await expect(record.locator("time")).toContainText("01:01:01.123456 UTC");
  await expect(record).not.toContainText(internalBulletinId);
  await expect(record).not.toContainText(firstBulletin.receiptId);
  await frameChronicleElement(detail, "li");
  await expect(summary).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("chronicle-market-bulletin.png"), animations: "disabled", scale: "css" });

  await detail.getByRole("button", { name: "Load more Market bulletins" }).press("Enter");
  await expect(detail.getByRole("status")).toHaveText("Older Market bulletins couldn’t load.");
  const retry = detail.getByRole("button", { name: "Retry Market bulletins" });
  await expect(retry).toBeFocused();
  await expect(record.getByRole("heading", { name: firstBulletin.headline })).toBeVisible();
  await expect(cash.getByText("No posted Story cash activity for this delivery.")).toBeVisible();
  failContinuation = false;
  await retry.press("Enter");
  await expect(list.getByRole("listitem")).toHaveCount(2);
  const olderRecord = list.getByRole("listitem").last();
  await expect(olderRecord).toBeFocused();
  await expect(olderRecord.getByRole("heading", { name: laterPageBulletin.headline })).toBeVisible();
  await expect(olderRecord.locator("time")).toHaveAttribute("datetime", laterPageBulletin.postedAt);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientWidth));
  await frameChronicleElement(olderRecord);
  await page.screenshot({ path: testInfo.outputPath("chronicle-market-bulletin-continuation.png"), animations: "disabled", scale: "css" });
  await chronicle.getByRole("button", { name: "Saved choices" }).press("Enter");
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  expect(observed.requests.map(({ section }) => section).filter((section) => section !== "bulletins")).toEqual([null, "deliveries", "cash"]);
  expect(observed.contracts).toBe(0);
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("Chronicle Market bulletins reject malformed rows and retire held delivery reads", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const heldClose = hold();
  const heldFilter = hold();
  let phase = "close";
  const observed = await fixture(page, baseURL, {
    respond: async (_cursor, _count, query) => {
      if (!query.section) return { json: history([]) };
      if (query.section === "deliveries") return { json: deliveryHistory(query.filter ? [requiredDelivery] : [recentDelivery]) };
      expect(query).toMatchObject({ section: "bulletins", filter: null, cursor: null });
      if (query.delivery === requiredDelivery.deliveryId) return { json: bulletinHistory([]) };
      expect(query.delivery).toBe(recentDelivery.deliveryId);
      if (phase === "close") { await heldClose.result; return { json: bulletinHistory([firstBulletin]) }; }
      if (phase === "malformed") return { json: bulletinHistory([{ ...firstBulletin, receiptId: internalBulletinId }]) };
      if (phase === "leaving") { await heldFilter.result; return { json: bulletinHistory([firstBulletin]) }; }
      return { json: bulletinHistory([]) };
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  await expect(chronicle.getByText("No Story decisions have been recorded yet.")).toBeVisible();
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).press("Enter");
  await expect(chronicle.getByRole("heading", { name: recentDelivery.title })).toBeVisible();
  const detail = chronicle.locator('[data-chronicle-effect="bulletins"]');
  const summary = detail.locator("summary");
  const reads = () => observed.requests.filter(({ section }) => section === "bulletins");
  await summary.evaluate((node) => { node.click(); window.Econovaria.playerTerminal.requestRender(); });
  await expect(detail.getByRole("status")).toHaveText("Loading Market bulletins…");
  await expect.poll(() => reads().length).toBe(1);
  await summary.press("Space");
  heldClose.release();
  await expect(summary).toBeFocused();
  await expect(detail).not.toHaveAttribute("open");
  await expect(detail.getByRole("listitem")).toHaveCount(0);

  phase = "malformed";
  await summary.press("Enter");
  await expect(detail.getByRole("status")).toHaveText("Market bulletins couldn’t load.");
  const empty = detail.getByText("No public Market bulletins to show for this delivery.");
  await expect(empty).toHaveCount(0);
  await expect(detail).not.toContainText(firstBulletin.headline);
  await expect(detail).not.toContainText(internalBulletinId);
  phase = "empty";
  await detail.getByRole("button", { name: "Retry Market bulletins" }).press("Enter");
  await expect(empty).toBeVisible();
  await expect(summary).toBeFocused();

  await summary.press("Space");
  phase = "leaving";
  const beforeExit = reads().length;
  await summary.press("Enter");
  await expect.poll(() => reads().length).toBeGreaterThan(beforeExit);
  const required = chronicle.getByRole("button", { name: "Acknowledgement required" });
  await required.press("Enter");
  await expect(chronicle.getByRole("heading", { name: requiredDelivery.title })).toBeVisible();
  heldFilter.release();
  await expect(required).toBeFocused();
  await expect(detail).not.toHaveAttribute("open");
  await summary.press("Enter");
  await expect(empty).toBeVisible();
  await expect(chronicle.getByText("Awaiting acknowledgement")).toBeVisible();
  await expect(detail.getByRole("listitem")).toHaveCount(0);
  expect(reads().at(-1)).toEqual({ section: "bulletins", filter: null, cursor: null, delivery: requiredDelivery.deliveryId });
  expect(observed.contracts).toBe(0);
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("a confirmed Story briefing response rereads Chronicle's selected delivery lane", async ({ page, baseURL }) => {
  const openStory = hold();
  const recordedHistory = hold();
  const briefing = {
    ...requiredDelivery, notificationId: `ntf_${"b".repeat(32)}`, displayMode: "modal_immediate",
    publishedAt: requiredDelivery.deliveredAt, seenAt: requiredDelivery.deliveredAt,
    content: { videoAssetKey: "fixture-text-briefing", posterAssetKey: null },
  };
  const accepted = {
    ...requiredDelivery, seenAt: briefing.seenAt, acknowledgedAt: recentDelivery.acknowledgedAt, awaitingAcknowledgement: false,
  };
  let acknowledged = false;
  let fromAnotherSession = false;
  let confirmedReads = 0;
  const observed = await fixture(page, baseURL, {
    respond: async (_cursor, _count, query) => {
      if (!query.section) return { json: history([original]) };
      if (!acknowledged) return { json: deliveryHistory([requiredDelivery]) };
      if (query.filter === "required") {
        if (++confirmedReads === 1) await recordedHistory.result;
        return { json: deliveryHistory(fromAnotherSession ? [oldestDelivery] : []) };
      }
      return { json: deliveryHistory(fromAnotherSession ? [accepted, oldestDelivery] : [accepted]) };
    },
    story: {
      deliveryId: briefing.deliveryId,
      async list() { await openStory.result; return [briefing]; },
      confirm(body) {
        expect(body).toEqual({ action: "acknowledged" });
        acknowledged = true;
        return { ok: true, action: "acknowledged", delivery: {
          ...accepted, notificationId: briefing.notificationId,
        } };
      },
    },
  });
  const chronicle = page.locator('[data-page="chronicle"]');
  const title = chronicle.getByRole("heading", { name: requiredDelivery.title });
  const required = chronicle.getByRole("button", { name: "Acknowledgement required" });
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).click();
  await expect(title).toBeVisible();
  await required.click();
  await expect(required).toHaveAttribute("aria-pressed", "true");
  await expect(chronicle.getByText("Awaiting acknowledgement")).toBeVisible();
  await required.focus();

  openStory.release();
  const overlay = page.getByRole("dialog");
  await expect(overlay).toBeVisible();
  const acknowledge = overlay.getByRole("button", { name: /acknowledge/i });
  await acknowledge.click();
  await expect(overlay).toHaveCount(0);
  await expect(chronicle.getByRole("status")).toHaveText("Refreshing history…");
  await expect(title).toBeVisible();
  await expect(required).toBeFocused();
  expect(observed.storyWrites).toEqual([{ action: "acknowledged" }]);
  expect(observed.requests.filter(({ section }) => !section)).toHaveLength(1);

  recordedHistory.release();
  await expect(chronicle.getByText("No Story deliveries await acknowledgement.")).toBeVisible();
  await expect(title).toHaveCount(0);
  await chronicle.getByRole("button", { name: "All deliveries" }).click();
  await expect(title).toBeVisible();
  await expect(chronicle.getByText(/^Acknowledged /).locator("time")).toHaveAttribute("datetime", accepted.acknowledgedAt);
  await expect(chronicle.getByText("Awaiting acknowledgement")).toHaveCount(0);

  fromAnotherSession = true;
  await chronicle.getByRole("button", { name: "Refresh this section" }).click();
  await expect(chronicle.getByRole("heading", { name: oldestDelivery.title })).toBeVisible();
  await required.click();
  await expect(chronicle.getByRole("heading", { name: oldestDelivery.title })).toBeVisible();
  await expect(title).toHaveCount(0);
  await chronicle.getByRole("button", { name: "Saved choices" }).click();
  await expect(chronicle.getByRole("heading", { name: heading })).toBeVisible();
  expect(observed.requests.filter(({ section }) => !section)).toHaveLength(1);
  expect(observed.storyWrites).toEqual([{ action: "acknowledged" }]);
});
