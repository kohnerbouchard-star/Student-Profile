import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import {
  ADMIN_V2_FIXTURE_ADMIN_ID,
  ADMIN_V2_FIXTURE_CSRF,
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_RAW_BACKEND_DIAGNOSTIC,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = path.resolve(SCRIPT_DIRECTORY, "..");
const EVIDENCE_DIRECTORY = path.resolve(
  process.env.ADMIN_V2_EVIDENCE_DIR
    || path.join(REPOSITORY_ROOT, "docs", "operations", "evidence", "admin-ui-v2-news-events"),
);
const RESULT_PATH = path.join(EVIDENCE_DIRECTORY, "admin-v2-news-events-browser-results.json");
const SESSION_STORAGE_KEY = "econovaria.admin.auth.v1";
const DEVICE_STORAGE_KEY = "econovaria.device.v1";
const DEVICE_ID = "a0000000-0000-4000-8000-00000000000a";
const OTHER_GAME_ID = "10000000-0000-4000-8000-000000000002";
const DUE_CHECKPOINT = "2026-08-08T03:00:00.000Z";
const FAILED_EFFECT_ID = "cec_0123456789abcdef0123456789abcdef";
const COMPLETED_EFFECT_ID = "cec_11111111111111111111111111111111";
const POSTED_AT = "2026-08-07T02:40:30.654321Z";
const HEADLINE_UNAVAILABLE = "The headline and story text aren’t available here.";
const BULLETIN_HEADLINE = "Ports reopen for scheduled freight deliveries · 항만 화물 운송 안내";
const BULLETIN_EXPLANATION = "Rail and truck services resume at published times after the regional port repairs.\n\n"
  + "지역 항만 보수가 끝났습니다. 최신 운송 시간표와 화물 인수 일정을 확인하세요.\n\n"
  + "Reference shipment label: " + "NorthreachRegionalLogistics".repeat(16);
const LONG_FAILED_DEFINITION = "news.".padEnd(128, "crossregioneconomicsrecoveryreview");
const PRIVATE_UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const VIEWPORTS = Object.freeze([
  Object.freeze({ width: 1440, height: 900 }),
  Object.freeze({ width: 1024, height: 768 }),
  Object.freeze({ width: 390, height: 844 }),
  Object.freeze({ width: 320, height: 568 }),
]);
const DEFAULT_VIEWPORT = Object.freeze({ width: 1280, height: 720 });
const RECOVERY_VIEWPORTS = [VIEWPORTS.at(-1), { width: 1024, height: 540 }];

mkdirSync(EVIDENCE_DIRECTORY, { recursive: true });

function envelope(data) {
  return { data, error: null, meta: { requestId: "news-events-browser-fixture" } };
}

function recoveryReceipt(effectId, outcome = "recovered", status = "pending", attemptCount = 3) {
  return envelope({ outcome: {
    recovery_outcome: outcome, command_id: effectId, command_status: status,
    attempt_count: attemptCount, recovered_at: "2026-08-07T02:45:00+00:00",
  }, operation: "campaign effect recovery" });
}

function campaign(overrides = {}) {
  return {
    public_id: "cmp_0123456789abcdef0123456789abcdef",
    status: "active",
    current_phase: "shortage",
    revision: 9,
    event_sequence: 14,
    scheduled_at: "2099-08-08T03:00:00.000Z",
    updated_at: "2026-08-07T03:00:00.000Z",
    ...overrides,
  };
}

function historyEvent(index = 0, overrides = {}) {
  return {
    public_id: `evt_shortage_${String(index + 14).padStart(3, "0")}`,
    event_key: index === 0
      ? "shortage.logistics.disruption"
      : `shortage.regional.update.${String(index + 1).padStart(2, "0")}`,
    trigger_key: `scheduled.shortage.${String(index + 14).padStart(3, "0")}`,
    from_phase: index % 2 ? "shortage" : "rivalry",
    to_phase: "shortage",
    sequence: index + 14,
    actor_type: "system",
    reason: index === 0
      ? "항만 혼잡과 공급 제약으로 물류 비용이 증가했습니다. 매우 긴 한국어 사건 설명과 반응형 줄바꿈을 검증합니다."
      : `Regional event ${index + 1} records authoritative campaign history without exposing internal ownership identifiers.`,
    occurred_at: new Date(Date.UTC(2026, 7, 7, 2, 30 - Math.min(index, 29))).toISOString(),
    created_at: "2026-08-07T02:30:00.000Z",
    ...overrides,
  };
}

function newsEffect(status, id, index = 0, overrides = {}) {
  return {
    public_id: id,
    effect_kind: "publish_news",
    payload: {
      newsDefinitionId: status === "failed"
        ? "news.failed.regional_update"
        : `news.${status}.regional_update_${index + 1}`,
      audience: index % 2 ? "affected_locations" : "all_players",
    },
    status,
    attempt_count: status === "failed" ? 3 : 1,
    last_error_code: status === "failed" ? "campaign_news_delivery_failed" : null,
    claimed_at: status === "pending" ? null : "2026-08-07T02:40:00.000Z",
    completed_at: status === "completed" ? "2026-08-07T02:41:00.000Z" : null,
    created_at: "2026-08-07T02:00:00.000Z",
    updated_at: "2026-08-07T02:45:00.000Z",
    ...overrides,
  };
}

function dataForScenario(scenario) {
  if (scenario === "empty") {
    return { campaigns: [], scheduler: { due: 0 }, history: [], effects: [] };
  }
  if (scenario === "due") {
    return { campaigns: [campaign({ scheduled_at: DUE_CHECKPOINT })], scheduler: { due: 1 }, history: [], effects: [] };
  }
  const history = scenario === "many"
    ? Array.from({ length: 28 }, (_, index) => historyEvent(index))
    : [historyEvent()];
  const effects = [
    newsEffect("pending", "cec_33333333333333333333333333333333", 0),
    newsEffect("processing", "cec_44444444444444444444444444444444", 1),
    newsEffect("completed", COMPLETED_EFFECT_ID, 2),
    scenario === "compact-recovery"
      ? newsEffect("failed", FAILED_EFFECT_ID, 3, {
        payload: { newsDefinitionId: LONG_FAILED_DEFINITION, audience: "affected_locations" },
      })
      : newsEffect("failed", FAILED_EFFECT_ID, 3),
    {
      public_id: "cec_22222222222222222222222222222222",
      effect_kind: "apply_market_shock",
      payload: { marketShockDefinitionId: "market.shortage", magnitudeBasisPoints: -400 },
      status: "completed",
      attempt_count: 1,
    },
  ];
  if (scenario === "many") {
    for (let index = 0; index < 24; index += 1) {
      effects.push(newsEffect(index % 3 === 0 ? "pending" : "completed", `cec_${(index + 100).toString(16).padStart(32, "0")}`, index + 4));
    }
  }
  return { campaigns: [campaign()], scheduler: { due: 0 }, history, effects };
}

function jsonRoute(route, status, body, headers = {}) {
  return route.fulfill({
    status,
    contentType: "application/json; charset=utf-8",
    headers,
    body: JSON.stringify(body),
  });
}

function recordedBulletin(effectId, overrides = {}) {
  return {
    effectId,
    state: "recorded",
    bulletinRef: `mnb_${"1".repeat(64)}`,
    headline: BULLETIN_HEADLINE,
    explanation: BULLETIN_EXPLANATION,
    postedAt: POSTED_AT,
    playerAvailable: true,
    ...overrides,
  };
}

async function installOtherClass(page, session) {
  const otherGame = {
    ...session.activeGameSessions[0],
    id: OTHER_GAME_ID,
    gameSessionId: OTHER_GAME_ID,
    name: "Regional Trade Lab",
    title: "Regional Trade Lab",
    gameCode: "REGION2",
  };
  await page.route("**/functions/v1/web-session-api/status", async (route) => {
    const response = await route.fetch();
    const status = await response.json();
    return route.fulfill({ response, json: { ...status, activeGameSessions: [...status.activeGameSessions, otherGame] } });
  });
  const gamePath = `/functions/v1/web-session-api/proxy/games/${OTHER_GAME_ID}/`;
  const overviewReads = {
    lifecycle: { lifecycle: { state: "active", operationalStatus: "active", version: 1,
      joinCodeStatus: "active", allowedActions: [], activePlayerSessions: 0 } },
    notifications: { notifications: [], notificationCount: 0, notificationPreferences: {} },
    dashboard: { game: otherGame, totalPlayers: 0, attendance: [], leaderboard: [], contracts: [], notifications: [], notificationCount: 0 },
    "store/items": { items: [], storeItems: [] },
  };
  await page.route(`**${gamePath}**`, async (route) => {
    const request = route.request();
    const resource = new URL(request.url()).pathname.slice(gamePath.length);
    if (!Object.hasOwn(overviewReads, resource)) return route.fallback();
    assert.equal(request.method(), "GET");
    assert.equal((await request.allHeaders())["x-econovaria-game-id"], OTHER_GAME_ID);
    return jsonRoute(route, 200, envelope(overviewReads[resource]));
  });
}

async function selectOtherClass(page) {
  const menu = page.getByRole("button", { name: "Open navigation" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: /Select game,/ }).click();
  const selector = page.getByRole("dialog", { name: "Select game" });
  await selector.getByRole("button", { name: "Regional Trade Lab · active" }).click();
  await page.waitForURL((url) => url.searchParams.get("game") === OTHER_GAME_ID);
}

async function installWorldContract(page, scenario, mutationCalls) {
  const counts = new Map();
  const prefix = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world/campaign`;
  await page.route(`**${prefix}**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const pathname = url.pathname;
    const count = (counts.get(pathname) || 0) + 1;
    counts.set(pathname, count);

    if (scenario === "failed" || scenario === "stale" && count > 1) {
      return route.fulfill({
        status: 200,
        contentType: "text/plain; charset=utf-8",
        body: ADMIN_V2_RAW_BACKEND_DIAGNOSTIC,
      });
    }

    const recoveryMatch = pathname.match(/\/world\/campaign\/effects\/(cec_[0-9a-f]{32})\/recover$/i);
    if (recoveryMatch) {
      assert.equal(request.method(), "POST");
      const headers = await request.allHeaders();
      assert.equal(headers["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
      assert.match(String(headers["idempotency-key"] || ""), /^[A-Za-z0-9][A-Za-z0-9._:-]{7,159}$/);
      const body = JSON.parse(request.postData() || "{}");
      assert.deepEqual(Object.keys(body).sort(), ["expectedAttemptCount", "reason", "requestId"]);
      assert.equal(body.expectedAttemptCount, 3);
      assert.equal(body.requestId, headers["idempotency-key"]);
      assert.match(body.reason, /reviewed/i);
      mutationCalls.push({ effectId: recoveryMatch[1], body, headers });
      return jsonRoute(route, 200, recoveryReceipt(recoveryMatch[1]));
    }

    assert.equal(request.method(), "GET");
    const data = dataForScenario(scenario);
    if (pathname === prefix) {
      return jsonRoute(route, 200, envelope({ campaigns: data.campaigns, scheduler: data.scheduler }));
    }
    if (pathname === `${prefix}/history`) {
      assert.equal(url.searchParams.get("limit"), "250");
      return jsonRoute(route, 200, envelope({ history: data.history }));
    }
    if (pathname === `${prefix}/effects`) {
      assert.equal(url.searchParams.get("status"), "all");
      assert.equal(url.searchParams.get("limit"), "250");
      const recovered = mutationCalls.length > 0;
      const effects = recovered ? data.effects.map((effect) => (
        effect.public_id === FAILED_EFFECT_ID
          ? { ...effect, status: "pending", last_error_code: null }
          : effect
      )) : data.effects;
      return jsonRoute(route, 200, envelope({
        effects,
        summary: { pending: recovered ? 2 : 1, processing: 1, completed: 1, failed: recovered ? 0 : 1 },
      }));
    }
    return route.abort("failed");
  });
}

async function createRuntime(browser, fixture, scenario, viewport = DEFAULT_VIEWPORT, configurePage) {
  const runId = randomUUID();
  const context = await browser.newContext({
    viewport,
    colorScheme: "dark",
    reducedMotion: "reduce",
    hasTouch: scenario === "compact-recovery" && viewport.width === 320,
  });
  await context.addCookies([
    { name: "admin-v2-scenario", value: "ready", url: fixture.origin, sameSite: "Lax" },
    { name: "admin-v2-run", value: runId, url: fixture.origin, sameSite: "Lax" },
  ]);
  const session = createAdminV2FixtureSession("ready");
  await context.addInitScript(({ sessionKey, deviceKey, sessionValue, deviceId }) => {
    try {
      window.sessionStorage.setItem(sessionKey, JSON.stringify(sessionValue));
      window.localStorage.setItem(deviceKey, deviceId);
    } catch (_error) {}
  }, {
    sessionKey: SESSION_STORAGE_KEY,
    deviceKey: DEVICE_STORAGE_KEY,
    sessionValue: session,
    deviceId: DEVICE_ID,
  });
  const page = await context.newPage();
  const browserErrors = [];
  page.on("pageerror", (error) => browserErrors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push(`console: ${message.text()}`);
  });
  const mutationCalls = [];
  await installWorldContract(page, scenario, mutationCalls);
  await configurePage?.(page, session);
  await page.goto(`${fixture.origin}/admin/v2.html?game=${encodeURIComponent(ADMIN_V2_FIXTURE_GAME_ID)}#news-events`, {
    waitUntil: "domcontentloaded",
    timeout: 15_000,
  });
  return { context, page, runId, browserErrors, mutationCalls };
}

async function waitForState(page, state) {
  await page.locator(`.admin-news-events[data-news-events-state="${state}"]`).waitFor({ state: "attached", timeout: 10_000 });
  await page.getByRole("heading", { level: 1, name: "News & Event Monitor", exact: true }).waitFor({ state: "visible", timeout: 10_000 });
}

async function assertNoHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  assert.ok(metrics.document <= metrics.viewport + 1, `${label} document overflow: ${JSON.stringify(metrics)}`);
  assert.ok(metrics.body <= metrics.viewport + 1, `${label} body overflow: ${JSON.stringify(metrics)}`);
}

async function assertNoPrivateIds(page, label) {
  const exposure = await page.evaluate(() => {
    const attributes = [];
    for (const element of document.body.querySelectorAll("*")) {
      for (const attribute of element.attributes) {
        if (attribute.name === "title" || attribute.name.startsWith("aria-") || attribute.name.startsWith("data-")) {
          attributes.push(`${attribute.name}=${attribute.value}`);
        }
      }
    }
    return { text: document.body.innerText, attributes };
  });
  assert.doesNotMatch(exposure.text, PRIVATE_UUID_PATTERN, `${label} rendered a private UUID`);
  assert.doesNotMatch(exposure.attributes.join("\n"), PRIVATE_UUID_PATTERN, `${label} exposed a private UUID attribute`);
  assert.equal(exposure.text.includes(ADMIN_V2_FIXTURE_GAME_ID), false);
  assert.equal(exposure.text.includes(ADMIN_V2_FIXTURE_ADMIN_ID), false);
  assert.equal(exposure.text.includes(FAILED_EFFECT_ID), false);
  assert.equal(exposure.text.includes(ADMIN_V2_RAW_BACKEND_DIAGNOSTIC), false);
}

async function responsiveScenario(browser, fixture, viewport) {
  const runtime = await createRuntime(browser, fixture, "many", viewport);
  try {
    await waitForState(runtime.page, "ready");
    await assertNoHorizontalOverflow(runtime.page, `responsive ${viewport.width}x${viewport.height}`);
    await assertNoPrivateIds(runtime.page, `responsive ${viewport.width}x${viewport.height}`);
    const body = await runtime.page.locator("body").innerText();
    assert.match(body, /항만 혼잡과 공급 제약/);
    assert.match(body, /Read-only publication monitor/);
    assert.doesNotMatch(body, /Create news|Create event|Schedule event|Edit news/i);
    assert.deepEqual(runtime.browserErrors, [], `responsive ${viewport.width}x${viewport.height} emitted browser errors`);
  } finally {
    await runtime.context.close();
  }
}

function timelineRows(page) {
  return page.locator(".admin-news-events__timeline .admin-data-table__row");
}

function timelineSearch(page) {
  return page.getByRole("searchbox", { name: "Search News & Events" });
}

async function filtersAndRecoveryScenario(browser, fixture) {
  const runtime = await createRuntime(browser, fixture, "ready");
  try {
    await waitForState(runtime.page, "ready");
    const search = runtime.page.getByLabel("Search News & Events");
    await search.fill("공급 제약");
    await runtime.page.waitForTimeout(50);
    assert.equal(await runtime.page.locator(".admin-news-events .admin-data-table__row").count(), 1);
    await search.fill("");
    await runtime.page.getByLabel("Lifecycle", { exact: true }).selectOption("failed");
    await runtime.page.waitForTimeout(50);
    const rows = runtime.page.locator(".admin-news-events .admin-data-table__row");
    assert.equal(await rows.count(), 1);
    const failedRow = rows.first();
    assert.match(await failedRow.innerText(), /Class news/);
    assert.doesNotMatch(await failedRow.innerText(), /news\.failed\.regional_update/);
    await failedRow.getByRole("button", { name: "View details" }).click();
    await runtime.page.getByRole("heading", { name: "News publication detail" }).waitFor({ state: "visible" });
    await runtime.page.getByLabel("Recovery reason").fill("Reviewed after authoritative worker delivery recovered.");
    await runtime.page.getByRole("button", { name: "Recover failed publication" }).click();
    await runtime.page.waitForFunction(() => document.body.innerText.includes("Recovery queued"));
    assert.equal(runtime.mutationCalls.length, 1);
    assert.equal(runtime.mutationCalls[0].effectId, FAILED_EFFECT_ID);
    await assertNoPrivateIds(runtime.page, "recovery");
    assert.deepEqual(runtime.browserErrors, [], "recovery emitted browser errors");
  } finally {
    await runtime.context.close();
  }
}

async function publicationEvidenceScenario(browser, fixture, viewport) {
  const reads = [];
  const release = Promise.withResolvers();
  let mode = "active";
  const pathPrefix = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world/campaign/effects`;
  const runtime = await createRuntime(browser, fixture, "ready", viewport, async (page) => {
    await page.route(`**${pathPrefix}/*/publication`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      assert.equal(url.pathname, `${pathPrefix}/${COMPLETED_EFFECT_ID}/publication`);
      assert.equal(url.search, "");
      assert.equal(request.method(), "GET");
      assert.equal(request.postData(), null);
      assert.equal((await request.allHeaders())["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
      reads.push(mode);
      if (reads.length === 1) await release.promise;
      if (mode === "failed") {
        return jsonRoute(route, 503, { code: "campaign_publication_unavailable", message: ADMIN_V2_RAW_BACKEND_DIAGNOSTIC, retryable: true });
      }
      const publication = mode === "absent" ? { effectId: COMPLETED_EFFECT_ID, state: "unavailable" }
        : recordedBulletin(COMPLETED_EFFECT_ID, { playerAvailable: mode === "active" });
      return jsonRoute(route, 200, envelope({ ok: true, publication }));
    });
  });
  const { page } = runtime;
  try {
    await waitForState(page, "ready");
    assert.deepEqual(reads, []);
    const search = timelineSearch(page);
    await search.fill("shortage.logistics.disruption");
    const event = timelineRows(page);
    assert.equal(await event.count(), 1);
    await event.getByText("Rivalry → Shortage", { exact: true }).waitFor();
    assert.doesNotMatch(await event.innerText(), /shortage\.logistics\.disruption/i);
    const eventOpener = event.getByRole("button", { name: "View details", exact: true });
    await eventOpener.press("Enter");
    const eventDrawer = page.getByRole("dialog", { name: "World event detail", exact: true });
    const eventReference = eventDrawer.locator("details");
    const eventKey = eventReference.getByText("shortage.logistics.disruption", { exact: true });
    await eventKey.waitFor({ state: "hidden" });
    await eventReference.locator("summary").press("Enter");
    await eventKey.waitFor();
    await eventReference.getByText("scheduled.shortage.014", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await eventDrawer.waitFor({ state: "detached" });
    assert.equal(await eventOpener.evaluate((control) => control === document.activeElement), true);

    for (const [record, status] of [
      ["news.pending.regional_update_1", "Queued for publication"],
      ["news.processing.regional_update_2", "Publishing"],
      ["news.completed.regional_update_3", "Published"],
      ["news.failed.regional_update", "Publication attempt failed"],
    ]) {
      await search.fill(record);
      const row = timelineRows(page);
      assert.equal(await row.count(), 1);
      await row.getByRole("cell", { name: status, exact: true }).waitFor();
      await row.getByText("Class news", { exact: true }).waitFor();
      assert.equal((await row.innerText()).includes(record), false);
    }
    await search.fill("news.pending.regional_update_1");
    await timelineRows(page).getByRole("button", { name: "View details", exact: true }).press("Enter");
    const queuedDrawer = page.getByRole("dialog", { name: "News publication detail", exact: true });
    await queuedDrawer.getByText(HEADLINE_UNAVAILABLE, { exact: true }).waitFor();
    assert.equal(await queuedDrawer.getByRole("region", { name: "Stored class bulletin" }).count(), 0);
    await page.keyboard.press("Escape");
    await queuedDrawer.waitFor({ state: "detached" });
    assert.deepEqual(reads, []);

    await search.fill("news.completed.regional_update_3");
    const opener = timelineRows(page).getByRole("button", { name: "View details", exact: true });
    await opener.press("Enter");
    const drawer = page.getByRole("dialog", { name: "News publication detail", exact: true });
    const publication = drawer.locator("dt").filter({ hasText: /^Publication status$/ }).locator("..");
    await publication.getByText("Published", { exact: true }).waitFor();
    assert.equal(await drawer.locator(".admin-dialog__description").isVisible(), false);
    const reference = drawer.locator("details").filter({ hasText: "Reference details" });
    const definition = reference.getByText("news.completed.regional_update_3", { exact: true });
    assert.equal(await reference.evaluate((details) => details.open), false);
    await definition.waitFor({ state: "hidden" });
    const delivery = drawer.locator("dt").filter({ hasText: "Player delivery, acknowledgements and decisions" }).locator("..");
    assert.equal(await delivery.locator("dd").textContent(), "Unavailable in this view");
    assert.equal(await delivery.evaluate((node) => {
      const { top, bottom } = node.getBoundingClientRect();
      const body = node.closest(".admin-dialog__body").getBoundingClientRect();
      return top >= body.top && bottom <= body.bottom;
    }), true);
    assert.equal(await drawer.getByRole("button", { name: "Recover failed publication" }).count(), 0);
    const bulletin = drawer.getByRole("region", { name: "Stored class bulletin" });
    await bulletin.getByText("Loading stored bulletin…", { exact: true }).waitFor({ timeout: 10_000 });
    release.resolve();
    const headline = bulletin.getByRole("heading", { name: BULLETIN_HEADLINE, exact: true });
    await headline.waitFor();
    assert.equal(await bulletin.locator("time").getAttribute("datetime"), POSTED_AT);
    assert.equal(await bulletin.locator("time").textContent(), "2026-08-07 02:40:30.654321 UTC");
    assert.equal(await bulletin.locator(".admin-news-events__bulletin-body").textContent(), BULLETIN_EXPLANATION);
    await bulletin.getByText("Included in the active Player News feed when checked.", { exact: true }).waitFor();
    assert.equal(await drawer.locator(".admin-dialog__body").evaluate((body) => body.scrollWidth <= body.clientWidth + 1), true);
    await assertNoHorizontalOverflow(page, "published news detail");
    await assertNoPrivateIds(page, "published news detail");
    assert.doesNotMatch(await drawer.innerText(), /cec_[0-9a-f]{32}|mnb_[0-9a-f]{64}/);
    const screenshots = [];
    const capture = async (state, target) => {
      const file = `news-publication-${state}-${viewport.width}x${viewport.height}.png`;
      await target.evaluate((element) => element.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, file), animations: "disabled" });
      screenshots.push(file);
    };
    await capture("recorded", headline);

    mode = "failed";
    await bulletin.getByRole("button", { name: "Check publication again" }).press("Enter");
    const stale = bulletin.getByText("Couldn’t refresh the bulletin. Showing the last checked content and feed status.", { exact: true });
    await stale.waitFor();
    assert.equal(await headline.count(), 1);
    const retry = bulletin.getByRole("button", { name: "Retry loading bulletin" });
    assert.equal(await retry.evaluate((button) => button === document.activeElement), true);
    await capture("stale", stale);

    mode = "inactive";
    await retry.press("Enter");
    await bulletin.getByText("Outside the active Player News feed when checked.", { exact: true }).waitFor();
    assert.equal(await headline.count(), 1);
    await capture("inactive", bulletin.locator("time"));

    const referenceSummary = reference.locator("summary");
    await referenceSummary.press("Enter");
    await definition.waitFor({ state: "visible" });
    await referenceSummary.press("Enter");
    await definition.waitFor({ state: "hidden" });
    assert.doesNotMatch(await drawer.innerText(), /news\.completed\.regional_update_3/);

    mode = "absent";
    await bulletin.getByRole("button", { name: "Check publication again" }).press("Enter");
    const unavailable = bulletin.getByText(HEADLINE_UNAVAILABLE, { exact: true });
    await unavailable.waitFor();
    await capture("headline-unavailable", unavailable);
    assert.equal(await headline.count(), 0);
    assert.equal(await bulletin.locator("time").count(), 0);
    assert.equal(await retry.count(), 0);
    assert.equal(await publication.getByText("Published", { exact: true }).count(), 1);
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "detached" });
    assert.equal(await opener.evaluate((control) => control === document.activeElement), true);

    mode = "failed";
    await opener.press("Enter");
    const unavailableRead = drawer.getByText("We couldn’t load the headline and story text.", { exact: true });
    await unavailableRead.waitFor();
    await retry.waitFor();
    assert.equal((await drawer.innerText()).includes("news.completed.regional_update_3"), false);
    await capture("headline-read-failed", unavailableRead);
    assert.equal(await headline.count(), 0);
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "detached" });
    assert.equal(await opener.evaluate((control) => control === document.activeElement), true);
    assert.deepEqual(reads, ["active", "failed", "inactive", "absent", "failed"]);
    assert.deepEqual(runtime.mutationCalls, []);
    assert.deepEqual(runtime.browserErrors, Array(2).fill("console: Failed to load resource: the server responded with a status of 503 (Service Unavailable)"));
    return { viewport, publication: "Published", deliveryAndDecisionDetails: "unavailable", referenceDisclosure: true, reads, postedAt: POSTED_AT, writes: 0, screenshots };
  } finally {
    release.resolve();
    await runtime.context.close();
  }
}

async function publicationScopeScenario(browser, fixture, viewport) {
  const originalTitle = "news.completed.reviewed";
  const otherEffectId = "cec_55555555555555555555555555555555";
  const otherClassEffectId = "cec_66666666666666666666666666666666";
  const otherClassHeadline = "Regional Trade Lab freight update";
  const effect = (id, title) => newsEffect("completed", id, 0, { payload: { newsDefinitionId: title, audience: "all_players" } });
  const original = effect(COMPLETED_EFFECT_ID, originalTitle);
  const other = effect(otherEffectId, "news.completed.other");
  const otherClass = effect(otherClassEffectId, originalTitle);
  const prefix = (gameId) => `/functions/v1/web-session-api/proxy/games/${gameId}/world/campaign`;
  const effectsPath = `${prefix(ADMIN_V2_FIXTURE_GAME_ID)}/effects`;
  const publicationPath = `${effectsPath}/${COMPLETED_EFFECT_ID}/publication`;
  const reads = [];
  const heldReads = [];
  const refreshing = Promise.withResolvers();
  const refreshStarted = Promise.withResolvers();
  let effectsReads = 0;
  const runtime = await createRuntime(browser, fixture, "ready", viewport, async (page, session) => {
    await installOtherClass(page, session);
    await page.route(`**${effectsPath}?*`, async (route) => {
      effectsReads += 1;
      if (effectsReads === 2) {
        refreshStarted.resolve();
        await refreshing.promise;
      }
      const effects = effectsReads === 1 ? [original, other] : [other, original];
      return jsonRoute(route, 200, envelope({ effects, summary: {} }));
    });
    await page.route(`**${prefix(OTHER_GAME_ID)}**`, async (route) => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      assert.equal(request.method(), "GET");
      assert.equal((await request.allHeaders())["x-econovaria-game-id"], OTHER_GAME_ID);
      if (pathname === `${prefix(OTHER_GAME_ID)}/history`) return jsonRoute(route, 200, envelope({ history: [] }));
      if (pathname === `${prefix(OTHER_GAME_ID)}/effects`) return jsonRoute(route, 200, envelope({ effects: [otherClass], summary: {} }));
      if (pathname === prefix(OTHER_GAME_ID)) return jsonRoute(route, 200, envelope({ campaigns: [], scheduler: {} }));
      assert.equal(pathname, `${prefix(OTHER_GAME_ID)}/effects/${otherClassEffectId}/publication`);
      reads.push({ gameId: OTHER_GAME_ID, effectId: otherClassEffectId });
      return jsonRoute(route, 200, envelope({ ok: true, publication: recordedBulletin(otherClassEffectId, { headline: otherClassHeadline }) }));
    });
    await page.route(`**${effectsPath}/*/publication`, async (route) => {
      const request = route.request();
      assert.equal(request.method(), "GET");
      assert.equal(new URL(request.url()).pathname, publicationPath, "retain the reviewed effect through reorder");
      assert.equal((await request.allHeaders())["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
      reads.push({ gameId: ADMIN_V2_FIXTURE_GAME_ID, effectId: COMPLETED_EFFECT_ID });
      const hold = heldReads.at(-1);
      if (hold) {
        hold.started.resolve();
        await hold.release.promise;
      }
      return jsonRoute(route, 200, envelope({ ok: true, publication: recordedBulletin(COMPLETED_EFFECT_ID) }));
    });
  });
  try {
    const { page } = runtime;
    const opener = timelineRows(page).getByRole("button", { name: "View details", exact: true });
    const drawer = page.getByRole("dialog", { name: "News publication detail", exact: true });
    const focusRestored = () => opener.evaluate((button) => button === document.activeElement);
    await waitForState(page, "ready");
    await timelineSearch(page).fill(originalTitle);
    assert.equal(await timelineRows(page).count(), 1);
    const before = await opener.getAttribute("data-news-events-detail-opener");
    await page.locator(".admin-news-events").getByRole("button", { name: "Refresh", exact: true }).click();
    await refreshStarted.promise;
    await opener.press("Enter");
    const headline = drawer.getByRole("heading", { name: BULLETIN_HEADLINE, exact: true });
    await headline.waitFor();
    refreshing.resolve();
    await page.locator('.admin-news-events[data-news-events-state="ready"]').waitFor({ state: "attached" });
    assert.equal(await timelineRows(page).count(), 1);
    const currentButton = timelineRows(page).locator("[data-news-events-detail-opener]");
    assert.notEqual(await currentButton.getAttribute("data-news-events-detail-opener"), before);
    await drawer.getByRole("button", { name: "Check publication again" }).press("Enter");
    await drawer.getByText("Stored bulletin checked.", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "detached" });
    assert.equal(await focusRestored(), true);

    const holdNextRead = () => {
      const hold = { started: Promise.withResolvers(), release: Promise.withResolvers() };
      heldReads.push(hold);
      return hold;
    };
    const waitForAbort = () => page.waitForEvent("requestfailed", {
      predicate: (request) => new URL(request.url()).pathname === publicationPath && /ABORTED/i.test(request.failure()?.errorText),
      timeout: 10_000,
    });
    const closeRead = holdNextRead();
    await opener.press("Enter");
    await closeRead.started.promise;
    await drawer.getByText("Loading stored bulletin…", { exact: true }).waitFor();
    const closeAbort = waitForAbort();
    await page.keyboard.press("Escape");
    await closeAbort;
    closeRead.release.resolve();
    assert.equal(await focusRestored(), true);

    const routeRead = holdNextRead();
    await opener.press("Enter");
    await routeRead.started.promise;
    const routeAbort = waitForAbort();
    await page.evaluate(() => { window.location.hash = "#overview"; });
    await routeAbort;
    await drawer.waitFor({ state: "detached" });
    await selectOtherClass(page);
    routeRead.release.resolve();
    await page.evaluate(() => { window.location.hash = "#news-events"; });
    await waitForState(page, "ready");
    await opener.press("Enter");
    await drawer.getByRole("heading", { name: otherClassHeadline, exact: true }).waitFor();
    assert.equal(await headline.count(), 0);
    assert.deepEqual(reads, [
      ...Array.from({ length: 4 }, () => ({ gameId: ADMIN_V2_FIXTURE_GAME_ID, effectId: COMPLETED_EFFECT_ID })),
      { gameId: OTHER_GAME_ID, effectId: otherClassEffectId },
    ]);
    assert.deepEqual(runtime.mutationCalls, []);
    assert.deepEqual(runtime.browserErrors, []);
    return { viewport, effectsReads, exactReads: reads.length, abortedReads: heldReads.length, writes: 0 };
  } finally {
    refreshing.resolve();
    heldReads.forEach(({ release }) => release.resolve());
    await runtime.context.close();
  }
}

async function publicationClassHandoffScenario(browser, fixture, viewport) {
  const firstClass = ADMIN_V2_FIXTURE_GAME_ID;
  const firstEffect = COMPLETED_EFFECT_ID;
  const nextEffect = "cec_77777777777777777777777777777777";
  const definition = "news.class-switch.reviewed-freight";
  const nextExplanation = "Freight schedules for Regional Trade Lab · 지역 실습반 화물 시간표";
  const nextHeadline = "Regional Trade Lab class bulletin · 지역 실습반 공지";
  const classPath = (gameId) => `/functions/v1/web-session-api/proxy/games/${gameId}/world/campaign`;
  const firstPublication = `${classPath(firstClass)}/effects/${firstEffect}/publication`;
  const nextPublication = `${classPath(OTHER_GAME_ID)}/effects/${nextEffect}/publication`;
  const focalEffect = (effectId) => newsEffect("completed", effectId, 0, {
    payload: { newsDefinitionId: definition, audience: "all_players" },
  });
  const longEffects = Array.from({ length: 22 }, (_, index) => newsEffect(
    "completed", `cec_${(index + 300).toString(16).padStart(32, "0")}`, index, {
      payload: {
        newsDefinitionId: `news.class-switch.freight.${index + 1}.${"classroom-regional-distribution".repeat(3)}`,
        audience: "all_players",
      },
      completed_at: "2026-08-08T02:41:00.000Z",
    },
  ));
  const oldRead = { started: Promise.withResolvers(), release: Promise.withResolvers(), finished: Promise.withResolvers() };
  const currentRead = { started: Promise.withResolvers(), release: Promise.withResolvers() };
  const publicationReads = [];
  const bootstrapClasses = [];
  const writes = [];
  const runtime = await createRuntime(browser, fixture, "many", viewport, async (page, session) => {
    await installOtherClass(page, session);
    await page.route("**/functions/v1/web-session-api/proxy/session/bootstrap", (route) => {
      bootstrapClasses.push(route.request().headers()["x-econovaria-game-id"]);
      return route.fallback();
    });
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/functions/v1/web-session-api/proxy/games/")
          && !["GET", "HEAD"].includes(request.method())) writes.push(request.method());
    });
    await page.route((url) => [firstClass, OTHER_GAME_ID].some((id) =>
      url.pathname === classPath(id) || url.pathname.startsWith(`${classPath(id)}/`)), async (route) => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      const game = pathname.startsWith(classPath(firstClass)) ? firstClass : OTHER_GAME_ID;
      const suffix = pathname.slice(classPath(game).length);
      assert.equal(request.method(), "GET");
      assert.equal((await request.allHeaders())["x-econovaria-game-id"], game);
      if (!suffix) return jsonRoute(route, 200, envelope({ campaigns: [], scheduler: { due: 0 } }));
      if (suffix === "/history") return jsonRoute(route, 200, envelope({ history: game === firstClass ? [historyEvent()] : [] }));
      if (suffix === "/effects") {
        const effects = game === firstClass ? [focalEffect(firstEffect), ...longEffects] : [focalEffect(nextEffect)];
        return jsonRoute(route, 200, envelope({ effects, summary: {} }));
      }
      assert.equal(pathname, game === firstClass ? firstPublication : nextPublication);
      publicationReads.push(pathname);
      if (game === OTHER_GAME_ID) {
        currentRead.started.resolve();
        await currentRead.release.promise;
        const publication = recordedBulletin(nextEffect, {
          bulletinRef: `mnb_${"7".repeat(64)}`, headline: nextHeadline, explanation: nextExplanation,
        });
        return jsonRoute(route, 200, envelope({ ok: true, publication }));
      }
      const response = envelope({ ok: true, publication: recordedBulletin(firstEffect) });
      if (publicationReads.length === 1) return jsonRoute(route, 200, response);
      oldRead.started.resolve();
      await oldRead.release.promise;
      try {
        await jsonRoute(route, 200, response);
        oldRead.finished.resolve("response offered");
      } catch (error) {
        oldRead.finished.resolve(error.message);
      }
    });
  });
  try {
    const { page } = runtime;
    const opener = page.locator('[data-news-events-detail-opener="news-publication-1"]');
    const drawer = page.getByRole("dialog", { name: "News publication detail", exact: true });
    const search = page.getByRole("searchbox", { name: "Search News & Events" });
    const scope = page.getByRole("combobox", { name: "Scope / audience" });
    const scrollOffset = () => page.evaluate(() => Math.max(window.scrollY, document.querySelector(".admin-shell__main").scrollTop));
    const hasFocus = (locator) => locator.evaluate((node) => node === document.activeElement);
    const images = [];
    const capture = async (state) => {
      const file = `news-class-handoff-${state}-${viewport.width}x${viewport.height}.png`;
      await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, file), animations: "disabled" });
      images.push(file);
    };
    await waitForState(page, "ready");
    await search.fill("class-switch");
    await scope.selectOption("all_players");
    assert.equal(await page.locator(".admin-news-events .admin-data-table__row").count(), longEffects.length + 1);
    const rowKey = await opener.getAttribute("data-news-events-detail-opener");
    await opener.scrollIntoViewIfNeeded();
    await opener.press("Enter");
    const initialOffset = await scrollOffset();
    assert.ok(initialOffset > viewport.height, `Open from the deep timeline: ${initialOffset}`);
    await drawer.getByRole("heading", { name: BULLETIN_HEADLINE, exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "detached" });
    assert.equal(await hasFocus(opener), true);
    assert.ok(Math.abs(await scrollOffset() - initialOffset) <= 2);
    assert.equal(await search.inputValue(), "class-switch");
    assert.equal(await scope.inputValue(), "all_players");

    await opener.press("Enter");
    await oldRead.started.promise;
    await drawer.getByText("Loading stored bulletin…", { exact: true }).waitFor();
    const isolatedOpener = page.locator(`[data-news-events-detail-opener="${rowKey}"]`);
    assert.equal(await isolatedOpener.evaluate((button) => !!button.closest("[inert]")), true);
    await capture("outgoing-held");
    const retired = page.waitForEvent("requestfailed", {
      predicate: (request) => new URL(request.url()).pathname === firstPublication,
      timeout: 10_000,
    });
    const selected = new URL(page.url());
    selected.searchParams.set("game", OTHER_GAME_ID);
    // The modal isolates the shell picker. Following an authorized class URL exercises the real rebootstrap with the drawer still open.
    await page.goto(selected.href, { waitUntil: "domcontentloaded" });
    const retiredRead = (await retired).failure()?.errorText;
    assert.ok(retiredRead);
    await waitForState(page, "ready");
    assert.equal(await search.inputValue(), "");
    assert.equal(await scope.inputValue(), "all");
    assert.ok(await scrollOffset() < viewport.height, "New class begins at its own route entry");
    assert.equal(await drawer.count(), 0);
    assert.equal(await opener.getAttribute("data-news-events-detail-opener"), rowKey);

    await opener.press("Enter");
    await currentRead.started.promise;
    await drawer.getByText("Loading stored bulletin…", { exact: true }).waitFor();
    oldRead.release.resolve();
    const lateResponse = await oldRead.finished.promise;
    assert.equal(lateResponse, "response offered");
    await drawer.getByText("Loading stored bulletin…", { exact: true }).waitFor();
    assert.equal(await page.getByText(BULLETIN_HEADLINE, { exact: true }).count(), 0);
    currentRead.release.resolve();
    const selectedHeadline = drawer.getByRole("heading", { name: nextHeadline, exact: true });
    await selectedHeadline.waitFor();
    await drawer.getByText(nextExplanation, { exact: true }).waitFor();
    assert.equal(await page.getByText(BULLETIN_HEADLINE, { exact: true }).count(), 0);
    await assertNoPrivateIds(page, "publication class handoff");
    await assertNoHorizontalOverflow(page, "publication class handoff");
    await selectedHeadline.scrollIntoViewIfNeeded();
    await capture("selected-publication");
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "detached" });
    assert.equal(await hasFocus(opener), true);
    assert.deepEqual(bootstrapClasses, [firstClass, OTHER_GAME_ID]);
    assert.deepEqual(publicationReads, [firstPublication, firstPublication, nextPublication]);
    assert.deepEqual(writes, []);
    assert.deepEqual(runtime.mutationCalls, []);
    assert.deepEqual(runtime.browserErrors, []);
    return { viewport, timelineRows: longEffects.length + 1, initialOffset, retiredRead, lateResponse,
      filtersRetainedOnClose: true, filtersResetOnClassChange: true, exactReads: publicationReads.length, writes: writes.length, images };
  } finally {
    oldRead.release.resolve();
    currentRead.release.resolve();
    await runtime.context.close();
  }
}

async function recoveryTargetAfterRefreshScenario(browser, fixture, viewport, removed) {
  const original = newsEffect("failed", FAILED_EFFECT_ID, 0, {
    payload: { newsDefinitionId: "news.failed.reviewed_bulletin", audience: "all_players" },
  });
  const other = newsEffect("failed", "cec_44444444444444444444444444444444", 0, {
    payload: { newsDefinitionId: "news.failed.other_bulletin", audience: "all_players" },
  });
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const posts = [];
  let effectsReads = 0;
  const prefix = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world/campaign/effects`;
  const runtime = await createRuntime(browser, fixture, "ready", viewport, async (page) => {
    await page.route(`**${prefix}?*`, async (route) => {
      effectsReads += 1;
      if (effectsReads === 2) {
        started.resolve();
        await release.promise;
      }
      const changed = posts.length ? { ...original, status: "pending" } : original;
      const effects = effectsReads === 1 ? [original, other] : removed ? [other] : [other, changed];
      return jsonRoute(route, 200, envelope({ effects, summary: {
        pending: posts.length, processing: 0, completed: 0,
        failed: effects.filter(({ status }) => status === "failed").length,
      } }));
    });
    await page.route(`**${prefix}/*/recover`, async (route) => {
      const request = route.request();
      assert.equal(request.method(), "POST");
      const body = JSON.parse(request.postData());
      const headers = await request.allHeaders();
      assert.equal(headers["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
      assert.equal(body.requestId, headers["idempotency-key"]);
      posts.push({
        effectId: new URL(request.url()).pathname.split("/").at(-2),
        reason: body.reason,
      });
      return jsonRoute(route, 200, recoveryReceipt(posts.at(-1).effectId));
    });
  });
  try {
    const { page } = runtime;
    await waitForState(page, "ready");
    const monitor = page.locator(".admin-news-events");
    await monitor.getByRole("button", { name: "Refresh", exact: true }).click();
    await started.promise;
    await waitForState(page, "refreshing");
    const title = original.payload.newsDefinitionId;
    await timelineSearch(page).fill(title);
    await timelineRows(page).getByRole("button", { name: "View details" }).press("Enter");
    const drawer = page.getByRole("dialog", { name: "News publication detail" });
    const reference = drawer.locator("details");
    const definition = reference.getByText(title, { exact: true });
    await definition.waitFor({ state: "hidden" });
    const reason = "Reviewed the failed publication of the original class bulletin.";
    await drawer.getByLabel("Recovery reason").fill(reason);
    release.resolve();
    await monitor.and(page.locator('[data-news-events-state="ready"]')).waitFor({ state: "attached" });
    await reference.locator("summary").press("Enter");
    await definition.waitFor();
    await reference.locator("summary").press("Enter");
    await definition.waitFor({ state: "hidden" });
    await drawer.getByRole("button", { name: "Recover failed publication" }).press("Enter");
    if (removed) {
      await page.getByText("Recovery unavailable", { exact: true }).waitFor();
      assert.deepEqual(posts, []);
      assert.equal(await drawer.getByLabel("Recovery reason").inputValue(), reason);
    } else {
      await page.getByText("Recovery queued", { exact: true }).waitFor();
      await drawer.waitFor({ state: "detached" });
      assert.deepEqual(posts, [{ effectId: FAILED_EFFECT_ID, reason }]);
    }
    return { viewport, removed, effectsReads, fixturePosts: posts.length };
  } finally {
    release.resolve();
    await runtime.context.close();
  }
}

async function recoveryReceiptScenario(browser, fixture, viewport) {
  const effectsPath = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world/campaign/effects`;
  const recoveryPath = `${effectsPath}/${FAILED_EFFECT_ID}/recover`;
  const release = Promise.withResolvers();
  const writes = [];
  let failRead = false;
  let omitPublication = false;
  let currentStatus = "failed";
  const runtime = await createRuntime(browser, fixture, "compact-recovery", viewport, async (page) => {
    await page.route(`**${recoveryPath}?*`, (route) => {
      const request = route.request();
      assert.equal(request.method(), "GET");
      assert.equal(new URL(request.url()).searchParams.get("requestId"), writes[0]?.requestId);
      const receipt = writes.length < 3 ? null : {
        command_id: FAILED_EFFECT_ID, command_status: currentStatus, attempt_count: 3,
        recovered_attempt_count: 3, recovered_at: POSTED_AT,
      };
      return jsonRoute(route, 200, envelope({ receipt }));
    });
    await page.route(`**${effectsPath}?*`, (route) => {
      assert.equal(route.request().method(), "GET");
      if (failRead) return jsonRoute(route, 503, { code: "UPSTREAM_UNAVAILABLE", retryable: true });
      const effects = omitPublication ? [] : [newsEffect(currentStatus, FAILED_EFFECT_ID, 0, {
        payload: { newsDefinitionId: LONG_FAILED_DEFINITION, audience: "all_players" },
      })];
      return jsonRoute(route, 200, envelope({ effects, summary: {} }));
    });
    await page.route(`**${recoveryPath}`, async (route) => {
      const request = route.request();
      const headers = await request.allHeaders();
      assert.equal(request.method(), "POST");
      assert.equal(headers["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
      assert.equal(headers["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
      const body = request.postDataJSON();
      assert.equal(body.requestId, headers["idempotency-key"]);
      writes.push(body);
      if (writes.length === 1) {
        await release.promise;
        return jsonRoute(route, 503, { code: "UPSTREAM_UNAVAILABLE" });
      }
      if (writes.length === 2) return jsonRoute(route, 403, { code: "staff_mfa_required" });
      assert.equal(writes.length, 3);
      failRead = true;
      return jsonRoute(route, 200, recoveryReceipt(FAILED_EFFECT_ID, "replayed"));
    });
  });
  try {
    const { page } = runtime;
    const opener = timelineRows(page).filter({ has: page.getByRole("cell", { name: "News publication", exact: true }) })
      .getByRole("button", { name: "View details" });
    const drawer = page.getByRole("dialog", { name: "News publication detail" });
    const reason = drawer.getByRole("textbox", { name: "Recovery reason" });
    const recover = drawer.getByRole("button", { name: "Recover failed publication", exact: true });
    const check = drawer.getByRole("button", { name: "Check recovery receipt", exact: true });
    const resend = drawer.getByRole("button", { name: "Resend same recovery request", exact: true });
    const unconfirmed = drawer.getByText(/We couldn’t confirm that the recovery request was queued\./);
    const unavailable = drawer.getByText(/The latest status of this publication could not be checked\./);
    const images = [];
    const capture = async (state, control) => {
      const file = `news-recovery-${state}-${viewport.width}x${viewport.height}.png`;
      await control.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, file), animations: "disabled" });
      images.push(file);
    };

    await waitForState(page, "ready");
    await opener.press("Enter");
    await drawer.locator('.admin-news-events__recovery[data-recovery-state="idle"]').waitFor();
    const reviewedReason = "Reviewed this class bulletin after the outage · 교실 공지 재시도 검토";
    await reason.fill(reviewedReason);
    const started = page.waitForRequest((request) => new URL(request.url()).pathname === recoveryPath);
    await recover.press("Enter");
    await started;
    await drawer.getByText("Sending the recovery request…", { exact: true }).waitFor();
    await drawer.locator('.admin-news-events__recovery[data-recovery-state="sending"]').waitFor();
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "detached" });
    await opener.press("Enter");
    await drawer.getByText("Sending the recovery request…", { exact: true }).waitFor();
    release.resolve();
    await unconfirmed.waitFor();
    await drawer.locator('.admin-news-events__recovery[data-recovery-state="unconfirmed"]').waitFor();
    await drawer.getByText("Publication status when opened", { exact: true }).waitFor();
    assert.equal(await reason.inputValue(), reviewedReason);
    assert.equal(await reason.getAttribute("readonly"), "");
    assert.equal(await recover.count(), 0);
    assert.equal(await resend.isDisabled(), true);
    assert.equal(writes.length, 1);

    failRead = true;
    if (viewport.width === 320) await check.tap();
    else await check.press("Enter");
    await unavailable.waitFor();
    assert.equal(await resend.isDisabled(), true);
    assert.equal(writes.length, 1);
    await capture("unconfirmed", unavailable);

    failRead = false;
    omitPublication = true;
    await check.press("Enter");
    await drawer.getByText(/This publication wasn’t in the latest monitor results\./).waitFor();
    assert.equal(await resend.isDisabled(), true);
    assert.equal(writes.length, 1);
    omitPublication = false;
    await check.press("Enter");
    await drawer.getByText(/Latest publication status is “Publication attempt failed”/).waitFor();
    assert.equal(await resend.isEnabled(), true);
    assert.equal(writes.length, 1);
    const denied = page.waitForResponse((response) => new URL(response.url()).pathname === recoveryPath && response.status() === 403);
    await resend.press("Enter");
    await denied;
    await unconfirmed.waitFor();
    assert.equal(await reason.inputValue(), reviewedReason);
    assert.equal(writes.length, 2);
    assert.equal(await resend.isDisabled(), true);
    await check.press("Enter");
    await drawer.getByText(/Latest publication status is “Publication attempt failed”/).waitFor();

    await resend.press("Enter");
    const queued = drawer.getByText(/Recovery queued\. Publication and Player delivery have separate statuses\./);
    await queued.waitFor();
    await unavailable.waitFor();
    await drawer.locator('.admin-news-events__recovery[data-recovery-state="confirmed"]').waitFor();
    assert.equal(await drawer.getByRole("button", { name: "Close dialog", exact: true }).evaluate((button) => {
      const { left, right, top, bottom } = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
    }), true);
    assert.equal(await resend.count(), 0);
    assert.equal(await recover.count(), 0);
    await capture("queued-read-unavailable", queued);
    assert.deepEqual(writes, Array(3).fill(writes[0]));
    assert.equal(writes[0].reason, reviewedReason);

    currentStatus = "processing";
    failRead = false;
    await check.press("Enter");
    await drawer.getByText(/Latest publication status is “Publishing”/).waitFor();
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "detached" });
    await page.getByText("Publishing", { exact: true }).waitFor();
    await assertNoHorizontalOverflow(page, "publication recovery receipt");
    await assertNoPrivateIds(page, "publication recovery receipt");
    assert.deepEqual(runtime.browserErrors.toSorted(), [
      "console: Failed to load resource: the server responded with a status of 403 (Forbidden)",
      ...Array(3).fill("console: Failed to load resource: the server responded with a status of 503 (Service Unavailable)"),
    ].toSorted());
    assert.deepEqual(runtime.mutationCalls, []);
    return { viewport, syntheticSends: writes.length, distinctKeys: new Set(writes.map(({ requestId }) => requestId)).size, images };
  } finally {
    release.resolve();
    await runtime.context.close();
  }
}

async function durableRecoveryScenario(browser, fixture, viewport, scenario) {
  const selectedAttempt = scenario === "retry" ? 0 : 3;
  const reasonText = "Reviewed this class publication after the outage · 학급 공지 재시도 검토";
  const effectsPath = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world/campaign/effects`;
  const recoveryPath = `${effectsPath}/${FAILED_EFFECT_ID}/recover`;
  const posts = [];
  const reads = [];
  const expectedErrors = [];
  let reloaded = false;
  let showCompleted = false;
  const runtime = await createRuntime(browser, fixture, "compact-recovery", viewport, async (page) => {
    await page.route(`**${effectsPath}?*`, (route) => {
      assert.equal(route.request().method(), "GET");
      const attempt_count = reloaded && (scenario === "advanced" || showCompleted) ? selectedAttempt + 1 : selectedAttempt;
      const status = showCompleted ? "completed" : posts.length > 1 ? "pending" : "failed";
      const effects = reloaded && scenario === "confirmed" && !showCompleted ? [] : [newsEffect(status, FAILED_EFFECT_ID, 0, {
        attempt_count, recovery_available: status === "failed",
        payload: { newsDefinitionId: LONG_FAILED_DEFINITION, audience: "all_players" },
      })];
      return jsonRoute(route, 200, envelope({ effects, summary: {} }));
    });
    await page.route(`**${recoveryPath}*`, async (route) => {
      const request = route.request();
      const { searchParams, pathname } = new URL(request.url());
      const headers = await request.allHeaders();
      assert.equal(pathname, recoveryPath);
      assert.equal(headers["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
      if (request.method() === "POST") {
        const post = request.postDataJSON();
        assert.deepEqual(post, { reason: reasonText, requestId: headers["idempotency-key"], expectedAttemptCount: selectedAttempt });
        assert.equal(headers["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
        assert.match(post.requestId, /^nrr_[a-f0-9]{32}$/);
        posts.push(post);
        if (posts.length === 1) {
          expectedErrors.push(503);
          return jsonRoute(route, 503, { code: "UPSTREAM_UNAVAILABLE" });
        }
        assert.equal(scenario, "retry");
        assert.equal(posts.length, 2);
        return jsonRoute(route, 200, recoveryReceipt(FAILED_EFFECT_ID, "recovered", "pending", selectedAttempt));
      }
      assert.equal(request.method(), "GET");
      assert.equal(headers["idempotency-key"], undefined);
      assert.deepEqual([...searchParams], [["requestId", posts[0].requestId]]);
      reads.push(posts[0].requestId);
      if (scenario === "retry" && reads.length === 1) {
        expectedErrors.push(503);
        return jsonRoute(route, 503, { code: "UPSTREAM_UNAVAILABLE" });
      }
      if (scenario === "advanced" && reads.length === 2) {
        return jsonRoute(route, 200, envelope({}));
      }
      return jsonRoute(route, 200, envelope({ receipt: scenario === "confirmed" ? {
        command_id: FAILED_EFFECT_ID, command_status: "completed", attempt_count: 4,
        recovered_attempt_count: selectedAttempt, recovered_at: POSTED_AT,
      } : null }));
    });
  });
  try {
    const { page } = runtime;
    const opener = timelineRows(page).filter({ has: page.getByRole("cell", { name: "News publication", exact: true }) })
      .getByRole("button", { name: "View details" });
    const ordinary = page.getByRole("dialog", { name: "News publication detail" });
    const recover = ordinary.getByRole("button", { name: "Recover failed publication", exact: true });
    await waitForState(page, "ready");
    await opener.press("Enter");
    await ordinary.getByLabel("Recovery reason").fill(reasonText);
    await recover.press("Enter");
    await ordinary.getByText(/We couldn’t confirm that the recovery request was queued/).waitFor();
    assert.equal(posts.length, 1);
    const journal = await page.evaluate(() => Object.entries(sessionStorage).filter(([key]) => key.startsWith("econovaria.admin.news.recovery.v1.")));
    assert.equal(journal.length, 1);
    const [record] = JSON.parse(journal[0][1]);
    assert.deepEqual(Object.keys(record).sort(), ["attemptCount", "effectId", "reasonDigest", "requestId"]);
    assert.equal(record.requestId, posts[0].requestId);
    assert.equal(record.effectId, FAILED_EFFECT_ID);
    assert.equal(record.attemptCount, selectedAttempt);
    assert.match(record.reasonDigest, /^[0-9a-f]{64}$/);
    assert.doesNotMatch(JSON.stringify(journal), new RegExp(reasonText));
    assert.equal(JSON.stringify(journal).includes(ADMIN_V2_FIXTURE_GAME_ID), false);
    assert.equal(JSON.stringify(journal).includes(ADMIN_V2_FIXTURE_ADMIN_ID), false);

    reloaded = true;
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForState(page, "ready");
    assert.equal(posts.length, 1);
    const saved = page.getByRole("button", { name: "Open saved recovery request", exact: true });
    if (scenario === "confirmed") await saved.press("Enter");
    else await opener.press("Enter");
    const drawer = scenario === "confirmed" ? page.getByRole("dialog", { name: "Saved publication recovery" }) : ordinary;
    const check = drawer.getByRole("button", { name: "Check recovery receipt", exact: true });
    const resend = drawer.getByRole("button", { name: "Resend same recovery request", exact: true });
    assert.equal(await resend.isDisabled(), true);
    assert.equal(reads.length, 0);
    if (viewport.width === 320) await check.tap();
    else await check.press("Enter");

    if (scenario === "confirmed") {
      await drawer.getByText(/The recovery request was confirmed/).waitFor();
      await drawer.locator('.admin-news-events__recovery[data-recovery-state="confirmed"]').waitFor();
      await drawer.getByText(/This publication wasn’t in the latest monitor results/).waitFor();
      assert.equal(await drawer.locator("time").getAttribute("datetime"), POSTED_AT);
      assert.equal(await resend.count(), 0);
      assert.equal(await drawer.getByRole("textbox").count(), 0);
      assert.equal(posts.length, 1);
      assert.equal(reads.length, 1);
      showCompleted = true;
      await check.press("Enter");
      await drawer.getByText(/Latest publication status is “Published”/).waitFor();
      assert.equal(await drawer.locator("time").getAttribute("datetime"), POSTED_AT);
      assert.equal(await drawer.locator("time").textContent(), POSTED_AT.replace("T", " ").replace(/Z$/, " UTC"));
      assert.equal(posts.length, 1);
      assert.equal(reads.length, 2);
    } else if (scenario === "retry") {
      await drawer.getByText(/The recovery receipt could not be checked/).waitFor();
      assert.equal(await resend.isDisabled(), true);
      await check.press("Enter");
      await drawer.getByText(/This check found no exact recovery receipt/).waitFor();
      assert.equal(await resend.isEnabled(), true);
      const reenter = drawer.getByLabel("Original recovery reason");
      assert.equal(await reenter.inputValue(), "");
      assert.equal(await reenter.evaluate((field) => field === document.activeElement), true);
      await reenter.fill("A different review reason for this publication.");
      await resend.press("Enter");
      await drawer.getByText("Enter the original recovery reason exactly as submitted.", { exact: true }).waitFor();
      assert.equal(await reenter.getAttribute("aria-invalid"), "true");
      assert.equal(await reenter.evaluate((field) => field === document.activeElement), true);
      assert.equal(posts.length, 1);
      await reenter.fill(reasonText);
      await resend.press("Enter");
      await drawer.waitFor({ state: "detached" });
      assert.deepEqual(posts, [posts[0], posts[0]]);
      assert.equal(reads.length, 2);
    } else {
      await drawer.getByText(/The recovery receipt could not be checked/).waitFor();
      await drawer.getByText(/The recorded attempt has changed/).waitFor();
      assert.equal(await resend.isDisabled(), true);
      assert.equal(posts.length, 1);
      await check.press("Enter");
      await drawer.getByText(/This recovery request closed before it was queued/).waitFor();
      assert.equal(await resend.count(), 0);
      assert.equal(posts.length, 1);
      assert.equal(reads.length, 4);
    }
    if (scenario === "retry") await opener.scrollIntoViewIfNeeded();
    else await drawer.getByRole("status").scrollIntoViewIfNeeded();
    const image = `news-durable-recovery-${scenario}-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, image), animations: "disabled" });
    if (scenario !== "retry") {
      await drawer.getByRole("button", { name: "Close dialog", exact: true }).press("Escape");
      await drawer.waitFor({ state: "detached" });
      assert.equal(await opener.evaluate((button) => button === document.activeElement), true);
      if (scenario === "advanced") {
        await opener.press("Enter");
        await recover.waitFor();
        assert.equal(posts.length, 1);
      }
    }
    await assertNoPrivateIds(page, "durable News recovery");
    await assertNoHorizontalOverflow(page, "durable News recovery");
    assert.deepEqual(runtime.browserErrors, expectedErrors.map(() =>
      "console: Failed to load resource: the server responded with a status of 503 (Service Unavailable)"));
    return { scenario, viewport, oldAttempt: selectedAttempt, syntheticSends: posts.length, receiptReads: reads.length, image };
  } finally {
    await runtime.context.close();
  }
}

async function compactRecoveryScenario(browser, fixture, viewport) {
  for (const lifecycle of ["all", "failed"]) {
    const { page, context, mutationCalls, browserErrors } = await createRuntime(browser, fixture, "compact-recovery", viewport);
    const label = `${viewport.width}x${viewport.height} ${lifecycle}`;
    try {
      await waitForState(page, "ready");
      const status = page.getByLabel("Lifecycle", { exact: true });
      await status.selectOption(lifecycle);
      await timelineSearch(page).fill(LONG_FAILED_DEFINITION);
      const failedRow = timelineRows(page);
      assert.equal(await failedRow.count(), 1);
      const opener = failedRow.getByRole("button", { name: "View details" });
      await opener.focus();
      await page.keyboard.press("Enter");
      const drawer = page.getByRole("dialog", { name: "News publication detail" });
      const close = drawer.getByRole("button", { name: "Close dialog" });
      await drawer.waitFor();
      const layout = await drawer.evaluate(async (panel) => {
        await Promise.allSettled(panel.getAnimations().map((animation) => animation.finished));
        const body = panel.querySelector(".admin-dialog__body");
        const closeButton = panel.querySelector(".admin-dialog__close");
        const { left, right, top, bottom } = closeButton.getBoundingClientRect();
        return {
          panelContained: panel.scrollWidth <= panel.clientWidth + 1,
          bodyContained: body.scrollWidth <= body.clientWidth + 1,
          closeReachable: left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight
            && closeButton.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)),
        };
      });
      assert.deepEqual(layout, { panelContained: true, bodyContained: true, closeReachable: true }, label);
      assert.equal(await close.evaluate((button) => button === document.activeElement), true, label);
      await drawer.getByText(HEADLINE_UNAVAILABLE, { exact: true }).waitFor();
      const reference = drawer.locator("details");
      await reference.getByText(LONG_FAILED_DEFINITION, { exact: true }).waitFor({ state: "hidden" });
      assert.equal((await drawer.innerText()).includes(LONG_FAILED_DEFINITION), false, label);
      if (viewport.width === 320 && lifecycle === "all") await close.tap();
      else await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "detached" });
      assert.equal(await opener.evaluate((button) => button === document.activeElement), true, label);
      assert.equal(mutationCalls.length, 0);

      await page.keyboard.press("Enter");
      const reason = drawer.getByLabel("Recovery reason");
      const recover = drawer.getByRole("button", { name: "Recover failed publication" });
      await drawer.getByText("Tell us why you’re retrying this event (12–1,000 characters).", { exact: true }).waitFor();
      await reason.fill("too short");
      await recover.press("Enter");
      await drawer.getByText("Enter a reason between 12 and 1,000 characters.", { exact: true }).waitFor();
      assert.equal(await reason.evaluate((textarea) => textarea === document.activeElement), true, label);
      assert.equal(mutationCalls.length, 0);

      const reviewedReason = "Reviewed the delivery history · 한국어를 포함한 교실용 복구 설명";
      await reason.fill(reviewedReason);
      await recover.scrollIntoViewIfNeeded();
      const action = await recover.boundingBox();
      assert.ok(action && action.x >= 0 && action.x + action.width <= viewport.width
        && action.y >= 0 && action.y + action.height <= viewport.height, label);
      await recover.press("Enter");
      await page.getByText("Recovery queued", { exact: true }).waitFor();
      await drawer.waitFor({ state: "detached" });
      await waitForState(page, "ready");
      assert.equal(await status.inputValue(), lifecycle, label);
      assert.equal(await status.evaluate((field) => field === document.activeElement), true, label);
      assert.equal(mutationCalls.length, 1, label);
      assert.equal(mutationCalls[0].effectId, FAILED_EFFECT_ID);
      assert.equal(mutationCalls[0].body.reason, reviewedReason);
      assert.equal(mutationCalls[0].headers.authorization, undefined);
      if (lifecycle === "all") assert.match(await failedRow.innerText(), /Queued for publication/, label);
      else assert.equal(await failedRow.count(), 0, label);
      await assertNoHorizontalOverflow(page, label);
      await assertNoPrivateIds(page, label);
      assert.deepEqual(browserErrors, [], label);
    } finally {
      await context.close();
    }
  }
}

async function filteredSavedRecoveryScenario(browser, fixture, viewport) {
  const effectsPath = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world/campaign/effects`;
  const recoveryPath = `${effectsPath}/${FAILED_EFFECT_ID}/recover`;
  const otherDefinition = "news.classroom.separate_bulletin";
  const recordedAt = viewport.width === 320 ? "2026-08-08T00:10:30.654321+09:00" : "2026-08-07T09:25:30.123456-05:45";
  const displayedAt = viewport.width === 320 ? "2026-08-07 15:10:30.654321 UTC" : "2026-08-07 15:10:30.123456 UTC";
  const effects = [
    newsEffect("failed", FAILED_EFFECT_ID, 0, {
      payload: { newsDefinitionId: LONG_FAILED_DEFINITION, audience: "all_players" },
    }),
    newsEffect("failed", COMPLETED_EFFECT_ID, 1, {
      payload: { newsDefinitionId: otherDefinition, audience: "affected_locations" },
    }),
  ];
  const posts = [], reads = [], replies = [];
  const runtime = await createRuntime(browser, fixture, "compact-recovery", viewport, async (page) => {
    page.on("response", (response) => {
      if (new URL(response.url()).pathname === recoveryPath) {
        replies.push([response.request().method(), response.status()]);
      }
    });
    await page.route(`**${effectsPath}?*`, (route) =>
      jsonRoute(route, 200, envelope({ effects, summary: { failed: effects.length } })));
    await page.route(`**${recoveryPath}`, async (route) => {
      const request = route.request();
      assert.equal(request.method(), "POST");
      const body = request.postDataJSON();
      const headers = await request.allHeaders();
      assert.equal(body.requestId, headers["idempotency-key"]);
      assert.equal(headers["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
      assert.equal(headers["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
      posts.push(body);
      return jsonRoute(route, 503, { code: "UPSTREAM_UNAVAILABLE" });
    });
    await page.route(`**${recoveryPath}?*`, (route) => {
      const request = route.request();
      assert.equal(request.method(), "GET");
      const params = new URL(request.url()).searchParams;
      assert.deepEqual([...params], [["requestId", posts[0].requestId]]);
      reads.push(params.get("requestId"));
      if (reads.length === 1) return jsonRoute(route, 503, { code: "UPSTREAM_UNAVAILABLE" });
      effects[0] = { ...effects[0], status: "processing", attempt_count: 4 };
      return jsonRoute(route, 200, envelope({ receipt: {
        command_id: FAILED_EFFECT_ID, command_status: "processing", attempt_count: 4,
        recovered_attempt_count: 3, recovered_at: recordedAt,
      } }));
    });
  });
  try {
    const { page } = runtime;
    await waitForState(page, "ready");
    const search = timelineSearch(page);
    const opener = page.getByRole("button", { name: "Open saved recovery request", exact: true });
    const details = timelineRows(page).getByRole("button", { name: "View details", exact: true });
    const initial = page.getByRole("dialog", { name: "News publication detail" });
    assert.equal(await opener.count(), 0);
    await search.fill(LONG_FAILED_DEFINITION);
    await details.press("Enter");
    await initial.getByLabel("Recovery reason").fill("Reviewed the original class bulletin after an uncertain response.");
    await initial.getByRole("button", { name: "Recover failed publication", exact: true }).press("Enter");
    await initial.getByText(/We couldn’t confirm that the recovery request was queued/).waitFor();
    await page.keyboard.press("Escape");
    await initial.waitFor({ state: "detached" });
    assert.equal(await details.evaluate((button) => document.activeElement === button), true);
    await search.fill(otherDefinition);
    assert.equal(await timelineRows(page).count(), 1);
    await opener.waitFor();
    const panel = page.getByRole("region", { name: "Saved publication recovery", exact: true });
    const nextPanel = page.locator(".admin-news-events__summary");
    const [panelBounds, nextBounds] = await Promise.all([panel.boundingBox(), nextPanel.boundingBox()]);
    assert.ok(nextBounds.y - panelBounds.y - panelBounds.height >= 12);
    await opener.press("Enter");
    const saved = page.getByRole("dialog", { name: "Saved publication recovery", exact: true });
    const check = saved.getByRole("button", { name: "Check recovery receipt", exact: true });
    const resend = saved.getByRole("button", { name: "Resend same recovery request", exact: true });
    assert.equal(await resend.isDisabled(), true);
    assert.deepEqual(reads, []);
    await check.press("Enter");
    await saved.getByText(/The recovery receipt could not be checked/).waitFor();
    assert.equal(await resend.isDisabled(), true);
    await page.keyboard.press("Escape");
    await saved.waitFor({ state: "detached" });
    assert.equal(await opener.evaluate((button) => document.activeElement === button), true);
    assert.equal(await search.inputValue(), otherDefinition);
    await opener.scrollIntoViewIfNeeded();
    const image = `news-filtered-saved-recovery-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, image), animations: "disabled" });

    await opener.press("Enter");
    await check.press("Enter");
    await saved.getByText(/The recovery request was confirmed/).waitFor();
    const recordedTime = saved.locator("time");
    assert.equal(await recordedTime.getAttribute("datetime"), recordedAt);
    assert.equal(await recordedTime.textContent(), displayedAt);
    assert.equal(await resend.count(), 0);
    await recordedTime.scrollIntoViewIfNeeded();
    const receiptImage = `news-filtered-saved-receipt-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, receiptImage), animations: "disabled" });
    await page.keyboard.press("Escape");
    await saved.waitFor({ state: "detached" });
    assert.equal(await search.inputValue(), otherDefinition);
    assert.equal(await search.evaluate((field) => document.activeElement === field), true);
    assert.equal(await timelineRows(page).count(), 1);
    assert.equal(await opener.count(), 0);
    assert.equal(posts.length, 1);
    assert.deepEqual(reads, [posts[0].requestId, posts[0].requestId]);
    await assertNoPrivateIds(page, "Filtered saved News recovery");
    await assertNoHorizontalOverflow(page, "Filtered saved News recovery");
    assert.deepEqual(replies, [["POST", 503], ["GET", 503], ["GET", 200]]);
    assert.deepEqual(runtime.browserErrors.filter((error) => error.startsWith("pageerror:")), []);
    return { viewport, syntheticSends: posts.length, receiptReads: reads.length, filterRetained: true, image, receiptImage };
  } finally {
    await runtime.context.close();
  }
}

async function selectedClassSwitchScenario(browser, fixture, viewport) {
  const otherGameId = OTHER_GAME_ID;
  const initialEvent = "Class one current fixture event";
  const retiredEvent = "Class one retired fixture event";
  const currentEvent = "Class two current fixture event";
  const suffixes = ["/world/campaign", "/world/campaign/history", "/world/campaign/effects"];
  const scopedPath = (gameId, suffix) => `/functions/v1/web-session-api/proxy/games/${gameId}${suffix}`;
  const classReads = [];
  const bootstraps = [];
  const refreshReads = [];
  const failedReads = [];
  const writes = [];
  const release = Promise.withResolvers();
  const refreshStarted = Promise.withResolvers();
  let refreshing = false;
  const runtime = await createRuntime(browser, fixture, "ready", viewport, async (page, session) => {
    await installOtherClass(page, session);
    await page.route("**/functions/v1/web-session-api/proxy/session/bootstrap", async (route) => {
      const gameId = route.request().headers()["x-econovaria-game-id"];
      assert.ok([ADMIN_V2_FIXTURE_GAME_ID, otherGameId].includes(gameId));
      bootstraps.push(gameId);
      return route.fallback();
    });
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/functions/v1/web-session-api/proxy/games/")
        && !["GET", "HEAD"].includes(request.method())) writes.push(request.method());
    });
    page.on("requestfailed", (request) => {
      const resource = new URL(request.url()).pathname;
      if (refreshReads.includes(resource)) failedReads.push(resource);
    });
    await page.route((url) => [ADMIN_V2_FIXTURE_GAME_ID, otherGameId].some((gameId) =>
      suffixes.some((suffix) => url.pathname === scopedPath(gameId, suffix))), async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const pathParts = url.pathname.match(/\/games\/([^/]+)(\/world\/campaign.*)$/);
      const [, scopedGame, suffix] = pathParts;
      const headers = await request.allHeaders();
      assert.equal(headers["x-econovaria-game-id"], scopedGame);
      assert.equal(request.method(), "GET");
      classReads.push({ game: scopedGame, suffix });
      const isRetiredRead = scopedGame === ADMIN_V2_FIXTURE_GAME_ID && refreshing;
      const reason = scopedGame === otherGameId ? currentEvent : isRetiredRead ? retiredEvent : initialEvent;
      if (isRetiredRead) {
        refreshReads.push(url.pathname);
        if (refreshReads.length === suffixes.length) refreshStarted.resolve();
        await release.promise;
      }
      const data = suffix.endsWith("/history")
        ? { history: [historyEvent(0, { reason })] }
        : suffix.endsWith("/effects") ? { effects: [] } : { campaigns: [], scheduler: { due: 0 } };
      await jsonRoute(route, 200, envelope(data));
    });
  });
  const { context, page } = runtime;
  try {
    await waitForState(page, "ready");
    await page.getByRole("row").filter({ hasText: initialEvent }).waitFor();
    await page.getByLabel("Lifecycle", { exact: true }).selectOption("past");
    assert.deepEqual(classReads.map(({ game }) => game), Array(3).fill(ADMIN_V2_FIXTURE_GAME_ID));

    refreshing = true;
    const heldRequests = suffixes.map((suffix) => page.waitForRequest((request) =>
      new URL(request.url()).pathname === scopedPath(ADMIN_V2_FIXTURE_GAME_ID, suffix)));
    await page.getByRole("button", { name: "Refresh", exact: true }).first().click();
    await Promise.all(heldRequests);
    const timeout = new AbortController();
    try {
      await Promise.race([
        refreshStarted.promise,
        wait(10_000, undefined, { signal: timeout.signal }).then(() => {
          throw new Error("The three outgoing News reads did not reach their fixture gates.");
        }),
      ]);
    } finally {
      timeout.abort();
    }
    await selectOtherClass(page);
    await page.waitForURL((url) => url.searchParams.get("game") === otherGameId && url.hash === "#news-events");
    await waitForState(page, "ready");
    await page.getByRole("row").filter({ hasText: currentEvent }).waitFor();
    release.resolve();

    assert.equal(await page.getByLabel("Lifecycle", { exact: true }).inputValue(), "all");
    const route = page.locator(".admin-news-events");
    assert.doesNotMatch(await route.innerText(), /Class one (?:current|retired) fixture event/);
    assert.deepEqual(bootstraps, [ADMIN_V2_FIXTURE_GAME_ID, otherGameId]);
    assert.deepEqual(classReads.map(({ game }) => game),
      [...Array(6).fill(ADMIN_V2_FIXTURE_GAME_ID), ...Array(3).fill(otherGameId)]);
    assert.deepEqual(failedReads.sort(), refreshReads.sort());
    assert.equal(failedReads.length, 3);
    assert.deepEqual(writes, []);
    assert.deepEqual(runtime.browserErrors, []);
    await assertNoPrivateIds(page, "News class switch");
    await assertNoHorizontalOverflow(page, "News class switch");
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, `news-selected-class-${viewport.width}x${viewport.height}.png`) });
    return { viewport, initialReads: 3, retiredReads: failedReads.length, selectedReads: 3 };
  } finally {
    release.resolve();
    await context.close();
  }
}

async function emptyScenario(browser, fixture) {
  const runtime = await createRuntime(browser, fixture, "empty");
  try {
    await waitForState(runtime.page, "empty");
    const body = await runtime.page.locator("body").innerText();
    assert.match(body, /No authoritative news or events yet/);
    await assertNoHorizontalOverflow(runtime.page, "empty");
    await assertNoPrivateIds(runtime.page, "empty");
    assert.deepEqual(runtime.browserErrors, [], "empty emitted browser errors");
  } finally {
    await runtime.context.close();
  }
}

async function partialAvailabilityScenario(browser, fixture, viewport) {
  const prefix = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world/campaign`;
  const dimensions = `${viewport.width}x${viewport.height}`;
  const unavailableReads = [];
  let mode = "partial";
  const runtime = await createRuntime(browser, fixture, "ready", viewport, async (page) => {
    await page.route(`**${prefix}**`, (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      assert.equal(request.method(), "GET");
      if (mode === "stale" || mode !== "empty" && path === `${prefix}/effects` ||
          mode === "schedule-only" && path === `${prefix}/history`) {
        unavailableReads.push({ mode, path: path.slice(prefix.length) });
        return jsonRoute(route, 503, { error: { code: "UPSTREAM_UNAVAILABLE", retryable: true } });
      }
      if (path === prefix) {
        const campaigns = mode === "empty" ? [] : [campaign({ scheduled_at: DUE_CHECKPOINT })];
        return jsonRoute(route, 200, envelope({ campaigns, scheduler: { due: campaigns.length } }));
      }
      if (path === `${prefix}/history`) {
        return jsonRoute(route, 200, envelope({ history: mode === "partial" ? [historyEvent()] : [] }));
      }
      assert.equal(path, `${prefix}/effects`);
      return jsonRoute(route, 200, envelope({ effects: [], summary: { pending: 0, processing: 0, completed: 0, failed: 0 } }));
    });
  });
  try {
    const { page } = runtime;
    const monitor = page.locator(".admin-news-events");
    const timeline = page.getByRole("region", { name: "Event & publication timeline" });
    const schedule = page.getByRole("region", { name: "Campaign checkpoints" });
    const search = page.getByRole("searchbox", { name: "Search News & Events" });
    const retry = monitor.locator(".admin-news-events__warnings").getByRole("button", { name: "Retry", exact: true }).first();
    const goodRow = timeline.getByRole("row").filter({ hasText: "Rivalry → Shortage" });
    const metrics = () => monitor.locator("[data-news-events-metric] output").allTextContents();
    const partialCounts = ["1", "Unavailable", "Unavailable", "Unavailable", "Unavailable"];
    const images = [];
    const capture = async (name, focus) => {
      const file = `news-${name}-${dimensions}.png`;
      await focus.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, file), animations: "disabled" });
      images.push(file);
    };

    await waitForState(page, "ready");
    await goodRow.waitFor();
    assert.deepEqual(await metrics(), partialCounts);
    assert.equal(await schedule.locator("time").getAttribute("datetime"), DUE_CHECKPOINT);
    assert.equal(await schedule.locator("[data-news-events-due]").textContent(), "1");
    await timeline.getByText("1 record from the available feed", { exact: true }).waitFor();
    await assertNoHorizontalOverflow(page, "partial counts");
    await assertNoPrivateIds(page, "partial counts");
    await capture("partial-counts", monitor.locator('[data-news-events-metric="news"]'));

    await search.fill("no matching event");
    await timeline.getByText("Change the filters to search the records that loaded.", { exact: true }).waitFor();
    await search.fill("logistics");
    await goodRow.waitFor();
    mode = "stale";
    await retry.press("Enter");
    await waitForState(page, "stale");
    await goodRow.waitFor();
    assert.equal(await search.inputValue(), "logistics");
    assert.deepEqual(await metrics(), partialCounts);
    await timeline.getByText("1 record from the available feed", { exact: true }).waitFor();
    await capture("partial-stale", monitor.getByText(/Showing the most recently resolved News & Events data/i));

    mode = "partial-empty";
    await retry.press("Enter");
    await waitForState(page, "ready");
    await timeline.getByText("No records in the available feed", { exact: true }).waitFor();
    assert.deepEqual(await metrics(), ["0", ...partialCounts.slice(1)]);
    assert.equal(await search.inputValue(), "logistics");
    await capture("partial-empty", timeline.getByText("No records in the available feed", { exact: true }));

    mode = "schedule-only";
    await retry.press("Enter");
    await timeline.getByText("Timeline unavailable", { exact: true }).waitFor();
    assert.deepEqual(await metrics(), Array(5).fill("Unavailable"));
    assert.equal(await schedule.locator("[data-news-events-due]").textContent(), "1");

    mode = "empty";
    await retry.press("Enter");
    await waitForState(page, "empty");
    await timeline.getByText("No authoritative news or events yet", { exact: true }).waitFor();
    assert.deepEqual(await metrics(), Array(5).fill("0"));
    assert.equal(await retry.count(), 0);
    assert.deepEqual(runtime.mutationCalls, []);
    await assertNoHorizontalOverflow(page, "partial availability");
    await assertNoPrivateIds(page, "partial availability");
    assert.deepEqual(unavailableReads.map(({ mode, path }) => `${mode}:${path}`).sort(), [
      "partial-empty:/effects", "partial:/effects", "schedule-only:/effects", "schedule-only:/history",
      "stale:", "stale:/effects", "stale:/history",
    ].sort());
    assert.deepEqual(runtime.browserErrors, unavailableReads.map(() => (
      "console: Failed to load resource: the server responded with a status of 503 (Service Unavailable)"
    )), "partial availability emitted unexpected browser errors");
    return { viewport, partialCounts, confirmedZero: true, unavailableReads, writes: runtime.mutationCalls.length, images };
  } finally {
    await runtime.context.close();
  }
}

async function retainedScopeScenario(browser, fixture, viewport) {
  const effectsPath = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world/campaign/effects`;
  let effectsReads = 0;
  const runtime = await createRuntime(browser, fixture, "compact-recovery", viewport, async (page) => {
    await page.route(`**${effectsPath}?*`, (route) => {
      assert.equal(route.request().method(), "GET");
      effectsReads += 1;
      if (effectsReads === 2) {
        return jsonRoute(route, 503, { error: { code: "UPSTREAM_UNAVAILABLE", retryable: true } });
      }
      if (effectsReads === 3) {
        return jsonRoute(route, 200, envelope({
          effects: [newsEffect("processing", "cec_44444444444444444444444444444444", 1)],
          summary: { pending: 0, processing: 1, completed: 0, failed: 0 },
        }));
      }
      return route.fallback();
    });
  });
  try {
    const { page } = runtime;
    const monitor = page.locator(".admin-news-events");
    const timeline = page.getByRole("region", { name: "Event & publication timeline" });
    const scope = timeline.getByRole("combobox", { name: "Scope / audience" });
    const refresh = monitor.getByRole("button", { name: "Refresh", exact: true });
    const retry = monitor.locator(".admin-news-events__warnings").getByRole("button", { name: "Retry", exact: true });
    const worldEvent = timeline.getByRole("row").filter({ hasText: "Rivalry → Shortage" });
    const publication = timeline.getByRole("row").filter({ has: page.getByRole("cell", { name: "Published", exact: true }) });
    await waitForState(page, "ready");
    await scope.selectOption("all_players");
    await publication.waitFor();
    assert.equal(await worldEvent.count(), 0);

    await refresh.press("Enter");
    await retry.waitFor();
    await timeline.getByText("Change the filters to search the records that loaded.", { exact: true }).waitFor();
    assert.equal(await scope.inputValue(), "all_players");
    assert.equal(await worldEvent.count(), 0);
    await assertNoHorizontalOverflow(page, "retained audience with incomplete feed");
    const image = `news-scope-retained-${viewport.width}x${viewport.height}.png`;
    await scope.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, image), animations: "disabled" });

    if (viewport.width === 320) await retry.tap();
    else await retry.press("Enter");
    await timeline.getByText("Change the News & Events filters to view other authoritative records.", { exact: true }).waitFor();
    assert.equal(await scope.inputValue(), "all_players");
    assert.equal(await worldEvent.count(), 0);
    assert.equal(await retry.count(), 0);

    await refresh.press("Enter");
    await publication.waitFor();
    assert.equal(await scope.inputValue(), "all_players");
    assert.equal(await worldEvent.count(), 0);
    await timeline.getByRole("combobox", { name: "Lifecycle" }).press("Tab");
    assert.equal(await scope.evaluate((element) => document.activeElement === element), true);
    await scope.selectOption("all");
    await worldEvent.waitFor();
    assert.equal(await scope.inputValue(), "all");
    assert.equal(await scope.evaluate((element) => document.activeElement === element), true);
    await assertNoPrivateIds(page, "retained audience");
    assert.equal(effectsReads, 4);
    assert.deepEqual(runtime.browserErrors, ["console: Failed to load resource: the server responded with a status of 503 (Service Unavailable)"]);
    assert.deepEqual(runtime.mutationCalls, []);
    return { viewport, effectsReads, scopeKeyboardReachable: true, clearedExplicitly: true, writes: runtime.mutationCalls.length, image };
  } finally {
    await runtime.context.close();
  }
}

async function campaignTimingScenario(browser, fixture, viewport) {
  const prefix = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world/campaign`;
  const recordedTime = "2099-08-08T03:00:00.000Z";
  const reads = [];
  let mode = "due";
  const runtime = await createRuntime(browser, fixture, "compact-recovery", viewport, async (page) => {
    await page.route(`**${prefix}**`, async (route) => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      const suffix = pathname.slice(prefix.length);
      assert.ok(["", "/history", "/effects"].includes(suffix));
      assert.equal(request.method(), "GET");
      assert.equal((await request.allHeaders())["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
      reads.push({ mode, suffix });
      if (mode === "stale" || (mode === "failed" && suffix === "")) {
        return jsonRoute(route, 503, { code: "UPSTREAM_UNAVAILABLE", retryable: true });
      }
      if (suffix === "/history") return jsonRoute(route, 200, envelope({ history: [historyEvent()] }));
      if (suffix === "/effects") return jsonRoute(route, 200, envelope({
        effects: [newsEffect("pending", FAILED_EFFECT_ID)], summary: { pending: 1 },
      }));
      const status = mode === "paused" || mode === "missing" ? "paused" : "active";
      return jsonRoute(route, 200, envelope({
        campaigns: [campaign({ status, scheduled_at: mode === "missing" ? null : recordedTime })],
        scheduler: { due: mode === "due" ? 1 : 0 },
      }));
    });
  });
  try {
    const { page } = runtime;
    const monitor = page.locator(".admin-news-events");
    const schedule = page.getByRole("region", { name: "Campaign checkpoints" });
    const refresh = monitor.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true });
    const banner = monitor.getByText(/Showing the most recently resolved News & Events data/);
    const queued = monitor.locator('[data-news-events-metric="queued"] output');
    const due = schedule.locator("[data-news-events-due]");
    const future = schedule.locator("[data-news-events-future]");
    const images = [];
    const assertCounts = async (dueText, futureText) => {
      assert.equal(await due.textContent(), dueText);
      assert.equal(await future.textContent(), futureText);
      assert.equal(await queued.textContent(), "1");
    };
    const load = async (next) => {
      mode = next;
      await refresh.press("Enter");
      await waitForState(page, mode === "stale" ? "stale" : "ready");
    };
    const capture = async (name, target) => {
      const file = `news-campaign-timing-${name}-${viewport.width}x${viewport.height}.png`;
      await target.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, file), animations: "disabled" });
      images.push(file);
    };
    await waitForState(page, "ready");
    assert.equal(await page.evaluate((value) => Date.parse(value) > Date.now(), recordedTime), true);
    await assertCounts("1", "0");
    assert.deepEqual(await schedule.locator("li [data-status]").allTextContents(), ["Active"]);
    assert.equal(await schedule.locator("time").getAttribute("datetime"), recordedTime);
    assert.match(await schedule.locator("time").textContent(), /UTC/);
    await capture("server-due", schedule.getByRole("status"));

    await load("future");
    await assertCounts("0", "1");
    await load("stale");
    await banner.waitFor();
    await assertCounts("0", "1");
    assert.equal(await schedule.locator("time").getAttribute("datetime"), recordedTime);

    await load("paused");
    await assertCounts("0", "0");
    assert.deepEqual(await schedule.locator("li [data-status]").allTextContents(), ["Paused"]);
    assert.equal(await schedule.locator("time").getAttribute("datetime"), recordedTime);

    await load("missing");
    await assertCounts("0", "0");
    await schedule.getByText("No checkpoint time recorded", { exact: true }).waitFor();
    assert.deepEqual(await schedule.locator("li [data-status]").allTextContents(), ["Paused"]);
    assert.equal(await schedule.locator("time").count(), 0);
    await capture("paused-no-time", schedule.getByText("No checkpoint time recorded", { exact: true }));

    await load("failed");
    await monitor.getByText("Campaign schedule status is unavailable", { exact: true }).waitFor();
    await assertCounts("Not available", "Not available");
    assert.equal(await schedule.locator("li").count(), 0);
    await capture("schedule-unavailable", schedule.getByRole("status"));
    await assertNoHorizontalOverflow(page, "campaign timing");
    await assertNoPrivateIds(page, "campaign timing");
    assert.deepEqual(runtime.mutationCalls, []);
    assert.deepEqual(runtime.browserErrors, Array(4).fill(
      "console: Failed to load resource: the server responded with a status of 503 (Service Unavailable)"));
    assert.deepEqual(reads.map(({ mode, suffix }) => `${mode}:${suffix}`).sort(),
      ["due", "future", "stale", "paused", "missing", "failed"].flatMap((stage) =>
        ["", "/effects", "/history"].map((suffix) => `${stage}:${suffix}`)).sort());
    return { viewport, reads: reads.length, serverDeterminesTiming: true, writes: runtime.mutationCalls.length, images };
  } finally {
    await runtime.context.close();
  }
}

async function dueCheckpointScenario(browser, fixture) {
  const runtime = await createRuntime(browser, fixture, "due", VIEWPORTS.at(-1));
  try {
    await waitForState(runtime.page, "ready");
    const schedule = runtime.page.getByRole("region", { name: "Campaign checkpoints" });
    assert.match(await schedule.getByRole("status").innerText(), /Due checkpoints 1 · Future checkpoints 0/);
    assert.equal(await schedule.locator("time").getAttribute("datetime"), DUE_CHECKPOINT);
    assert.deepEqual(await schedule.locator("li [data-status]").allTextContents(), ["Active"]);
    assert.match(await runtime.page.locator("body").innerText(), /No authoritative news or events yet/);
    assert.deepEqual(runtime.mutationCalls, []);
    await assertNoHorizontalOverflow(runtime.page, "due checkpoint");
    await assertNoPrivateIds(runtime.page, "due checkpoint");
    assert.deepEqual(runtime.browserErrors, [], "due checkpoint emitted browser errors");
  } finally {
    await runtime.context.close();
  }
}

async function staleScenario(browser, fixture) {
  const runtime = await createRuntime(browser, fixture, "stale");
  try {
    await waitForState(runtime.page, "ready");
    await runtime.page.getByRole("button", { name: "Refresh", exact: true }).first().click();
    await waitForState(runtime.page, "stale");
    assert.match(await runtime.page.locator("body").innerText(), /most recently resolved News & Events data/i);
    await assertNoPrivateIds(runtime.page, "stale");
    assert.deepEqual(runtime.browserErrors, [], "stale emitted browser errors");
  } finally {
    await runtime.context.close();
  }
}

async function failedScenario(browser, fixture) {
  const runtime = await createRuntime(browser, fixture, "failed");
  try {
    await waitForState(runtime.page, "failed");
    const body = await runtime.page.locator("body").innerText();
    assert.match(body, /News & Event Monitor could not be loaded/);
    assert.equal(body.includes(ADMIN_V2_RAW_BACKEND_DIAGNOSTIC), false);
    await assertNoHorizontalOverflow(runtime.page, "failed");
    await assertNoPrivateIds(runtime.page, "failed");
    assert.deepEqual(runtime.browserErrors, [], "failed emitted browser errors");
  } finally {
    await runtime.context.close();
  }
}

const fixture = await startAdminV2FixtureServer();
const browser = await chromium.launch({ headless: true });
const checks = [];
const classSwitches = [];
const publicationEvidence = [];
const publicationScope = [];
const publicationHandoffs = [];
const recoveryTargets = [];
const recoveryReceipts = [];
const durableRecoveries = [];
const filteredSavedRecoveries = [];
const partialAvailability = [];
const retainedScopes = [];
const campaignTiming = [];
try {
  for (const viewport of VIEWPORTS) {
    await responsiveScenario(browser, fixture, viewport);
    checks.push(`responsive-${viewport.width}x${viewport.height}`);
  }
  await filtersAndRecoveryScenario(browser, fixture);
  checks.push("filters-detail-recovery");
  for (const viewport of RECOVERY_VIEWPORTS) {
    publicationEvidence.push(await publicationEvidenceScenario(browser, fixture, viewport));
    checks.push(`publication-distinct-from-delivery-and-decision-${viewport.width}x${viewport.height}`);
    publicationScope.push(await publicationScopeScenario(browser, fixture, viewport));
    checks.push(`publication-exact-target-and-retirement-${viewport.width}x${viewport.height}`);
    publicationHandoffs.push(await publicationClassHandoffScenario(browser, fixture, viewport));
    checks.push(`publication-class-handoff-${viewport.width}x${viewport.height}`);
    await compactRecoveryScenario(browser, fixture, viewport);
    checks.push(`compact-recovery-${viewport.width}x${viewport.height}`);
    recoveryReceipts.push(await recoveryReceiptScenario(browser, fixture, viewport));
    checks.push(`publication-recovery-receipt-${viewport.width}x${viewport.height}`);
    filteredSavedRecoveries.push(await filteredSavedRecoveryScenario(browser, fixture, viewport));
    checks.push(`filtered-saved-recovery-${viewport.width}x${viewport.height}`);
    for (const scenario of ["confirmed", "retry", "advanced"]) {
      durableRecoveries.push(await durableRecoveryScenario(browser, fixture, viewport, scenario));
      checks.push(`durable-recovery-${scenario}-${viewport.width}x${viewport.height}`);
    }
    for (const removed of [false, true]) {
      recoveryTargets.push(await recoveryTargetAfterRefreshScenario(browser, fixture, viewport, removed));
      checks.push(`reviewed-recovery-${removed ? "removed" : "reordered"}-${viewport.width}x${viewport.height}`);
    }
  }
  for (const viewport of RECOVERY_VIEWPORTS) {
    classSwitches.push(await selectedClassSwitchScenario(browser, fixture, viewport));
    checks.push(`class-switch-${viewport.width}x${viewport.height}`);
    partialAvailability.push(await partialAvailabilityScenario(browser, fixture, viewport));
    checks.push(`partial-availability-${viewport.width}x${viewport.height}`);
    retainedScopes.push(await retainedScopeScenario(browser, fixture, viewport));
    checks.push(`retained-scope-${viewport.width}x${viewport.height}`);
    campaignTiming.push(await campaignTimingScenario(browser, fixture, viewport));
    checks.push(`server-campaign-timing-${viewport.width}x${viewport.height}`);
  }
  await emptyScenario(browser, fixture);
  checks.push("empty");
  await dueCheckpointScenario(browser, fixture);
  checks.push("stored-due-checkpoint-without-outcomes");
  await staleScenario(browser, fixture);
  checks.push("stale");
  await failedScenario(browser, fixture);
  checks.push("failed-safe-errors");
} finally {
  await browser.close();
  await fixture.close();
}

const result = {
  generatedAt: new Date().toISOString(),
  route: "#news-events",
  viewports: VIEWPORTS,
  recoveryViewports: RECOVERY_VIEWPORTS,
  classSwitches,
  publicationEvidence,
  publicationScope,
  publicationHandoffs,
  recoveryTargets,
  recoveryReceipts,
  durableRecoveries,
  filteredSavedRecoveries,
  partialAvailability,
  retainedScopes,
  campaignTiming,
  checks,
  mutationBoundary: "failed publish_news recovery only",
  rawBackendDetailExposed: false,
  privateUuidExposed: false,
};
writeFileSync(RESULT_PATH, `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
