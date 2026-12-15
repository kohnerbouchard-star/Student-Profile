import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";
import { verifyCompactPlayerDetail, verifyWebKitPlayerDetail } from "./admin-v2-player-detail-browser-check.mjs";
import { mountNoticeWorkspaceFixture } from "./admin-v2-notice-workspace-browser-check.mjs";
import { verifyPlayerSignInReview } from "./admin-v2-player-sign-in-browser-check.mjs";
import {
  ADMIN_V2_FIXTURE_CSRF,
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_FIXTURE_PERMISSIONS,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STATIC_ROOT = path.resolve(ROOT, process.env.ADMIN_V2_STATIC_ROOT || ".");
const EVIDENCE = path.resolve(process.env.ADMIN_V2_EVIDENCE_DIR || path.join(ROOT, "docs/operations/evidence/admin-ui-v2-players"));
const RESULT = path.join(EVIDENCE, "admin-v2-players-browser-results.json");
const GAME = ADMIN_V2_FIXTURE_GAME_ID;
const SECOND_GAME = "10000000-0000-4000-8000-000000000002";
const PLAYERS = `/games/${GAME}/players`;
const SECOND_PLAYERS = `/games/${SECOND_GAME}/players`;
const CHRONICLE_PLAYER = `sch_${"a".repeat(64)}`;
const CHRONICLE_SECOND_PLAYER = `sch_${"b".repeat(64)}`;
const CHRONICLE_OTHER_CLASS = `sch_${"c".repeat(64)}`;
const DEVICE = "a0000000-0000-4000-8000-00000000000a";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const RAW = "SELECT * FROM private.players; SUPABASE_SERVICE_ROLE_KEY; service_role";
const checks = [];
const screenshots = [];
mkdirSync(EVIDENCE, { recursive: true });

function player(index) {
  const n = index + 1;
  const id = `40000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  return {
    id, playerId: id,
    displayName: index === 0 ? "김하늘 — 국제 경제 시뮬레이션 연구 프로젝트 참가자" : index === 1 ? "Alexandria Montgomery-Rivera-Wojciechowski — Cooperative Economic Systems Fellowship Participant" : `Player ${n}`,
    rosterLabel: index === 0 ? "국제경제 A반" : `Cohort ${n}`,
    status: index % 7 === 0 ? "inactive" : "active",
    countryName: index % 2 ? "Northreach" : "한울공화국",
    sessionStatus: index % 3 === 0 ? "online" : index % 3 === 1 ? "recently_active" : "offline",
    online: index % 3 === 0,
    flagCount: index % 9 === 0 ? 2 : 0,
    flagged: index % 9 === 0,
    lastActiveAt: "2026-08-07T03:00:00.000Z",
    adminSettings: index === 0 ? { displayName: "김하늘 — Admin label", status: "review", countryAssignment: "한울 advisory", adminNote: "Follow up." } : {},
  };
}

const rosterFor = (scenario) => scenario === "empty" ? [] : scenario === "one" ? [player(0)] : scenario === "many" ? Array.from({ length: 48 }, (_, i) => player(i)) : [player(0), player(1), player(2)];
const envelope = (data, requestId = "players-browser") => ({ data, error: null, meta: { requestId } });
const failed = (code = "UPSTREAM_UNAVAILABLE") => ({ data: null, error: { code, message: RAW, retryable: true, requestId: "players-failed" }, diagnostic: RAW });
const upstreamPath = (url) => new URL(url).pathname.replace(/^\/functions\/v1\/web-session-api\/proxy/, "") || "/";

async function json(route, status, body, headers = {}) {
  await route.fulfill({ status, contentType: "application/json; charset=utf-8", headers, body: JSON.stringify(body) });
}

function assertMutation(request, gameId = GAME) {
  const h = request.headers();
  assert.equal(h.authorization || "", "");
  assert.match(h.apikey || "", /^sb_publishable_/);
  assert.equal(h["x-econovaria-device-id"], DEVICE);
  assert.equal(h["x-econovaria-game-id"], gameId);
  assert.equal(h["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
  assert.match(h["idempotency-key"] || "", /^admin\.players\./);
}

async function runtime(browser, fixture, scenario = "ready", viewport = { width: 1280, height: 720 }, {
  hasTouch = false, permission = true, noticeApplicationId, chronicle, contractsPermission = true, twoClasses = false, metadataReadback,
} = {}) {
  const context = await browser.newContext({ viewport, hasTouch, colorScheme: "dark", reducedMotion: "reduce" });
  const session = createAdminV2FixtureSession("ready");
  const permitted = (value) => (permission || value !== "players.manage") && (contractsPermission || value !== "contracts.manage");
  const storedSession = { ...session, permissions: session.permissions.filter(permitted) };
  if (twoClasses) storedSession.activeGameSessions = [
    ...session.activeGameSessions,
    { ...session.activeGameSessions[0], id: SECOND_GAME, name: "Second class", gameCode: "SECOND7" },
  ];
  const roster = rosterFor(scenario);
  if (chronicle) {
    roster[0].storyHistoryRef = CHRONICLE_PLAYER;
    roster[1].storyHistoryRef = CHRONICLE_SECOND_PLAYER;
  }
  const calls = [];
  let reads = 0;
  let metadataWrites = 0;
  await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin, sameSite: "Lax" }]);
  await context.addInitScript(({ session, device }) => {
    sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
    localStorage.setItem("econovaria.device.v1", device);
  }, { session: storedSession, device: DEVICE });
  if (metadataReadback) {
    await context.route("**/functions/v1/web-session-api/status", (route) => json(route, 200, {
      ok: true,
      session: {
        authenticated: true, expiresAt: session.expiresAt, absoluteExpiresAt: session.absoluteExpiresAt,
        assuranceLevel: session.assuranceLevel, mfaRequired: session.mfaRequired,
      },
      user: session.user, activeGameSessions: storedSession.activeGameSessions, csrfToken: session.csrfToken,
    }));
  }
  await context.route("**/functions/v1/web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const upstream = upstreamPath(request.url());
    if ((!permission || !contractsPermission || twoClasses) && upstream === "/session/bootstrap") {
      await json(route, 200, envelope({
        admin: session.user,
        activeGame: storedSession.activeGameSessions.find(({ id }) => id === request.headers()["x-econovaria-game-id"]) || storedSession.activeGameSessions[0],
        games: storedSession.activeGameSessions,
        permissions: ADMIN_V2_FIXTURE_PERMISSIONS.filter(permitted), roles: session.roles, adminRole: session.adminRole,
      }, "permission"));
      return;
    }
    const secondRoster = twoClasses && upstream === SECOND_PLAYERS;
    const secondSettings = metadataReadback && upstream.startsWith(`${SECOND_PLAYERS}/`);
    const chronicleMatch = upstream.match(/^\/games\/([^/]+)\/players\/(sch_[a-f0-9]{64})\/story-chronicle$/u);
    if (upstream !== PLAYERS && !upstream.startsWith(`${PLAYERS}/`) && !secondRoster && !secondSettings && !chronicleMatch) return route.continue();
    calls.push({ method: request.method(), upstream, body: request.postData() || "" });
    if (secondRoster && metadataReadback) {
      assert.equal(request.method(), "GET");
      assert.equal(request.headers()["x-econovaria-game-id"], SECOND_GAME);
      if (metadataWrites && await metadataReadback(route, metadataWrites)) return;
      return json(route, 200, envelope({ players: roster }));
    }
    if (secondRoster) {
      return json(route, 200, envelope({ players: [{ ...player(1), displayName: "Second class player", storyHistoryRef: CHRONICLE_OTHER_CLASS }] }));
    }
    if (chronicleMatch && chronicle) {
      const [, gameId, playerRef] = chronicleMatch;
      const headers = request.headers();
      const query = new URL(request.url()).searchParams;
      assert.equal(request.method(), "GET");
      assert.equal(request.postData(), null);
      assert.equal(headers.authorization || "", "");
      assert.equal(headers["x-econovaria-game-id"], gameId);
      assert.equal(headers["x-econovaria-device-id"], DEVICE);
      assert.equal(headers["idempotency-key"], undefined);
      if (query.get("section") === "pending") {
        assert.deepEqual([...query], [["section", "pending"]]);
      } else if (query.get("section") === "linked") {
        assert.deepEqual([...query], [["section", "linked"], ["delivery", query.get("delivery")]]);
      } else {
        assert.equal(query.get("limit"), "12");
      }
      const scope = { gameId, playerRef, cursor: query.get("cursor") };
      if (query.has("section")) scope.section = query.get("section");
      if (query.has("filter")) scope.filter = query.get("filter");
      if (query.has("delivery")) scope.delivery = query.get("delivery");
      return chronicle(route, scope);
    }
    if (request.method() === "GET" && upstream === PLAYERS) {
      reads += 1;
      if (scenario === "loading" && reads === 1) await new Promise((r) => setTimeout(r, 700));
      if (scenario === "failed" || (scenario === "stale" && reads > 1)) return json(route, 503, failed(), { "x-request-id": "players-failed" });
      const current = metadataReadback ? [{ ...player(0), displayName: "First class fixture Student" }] : roster;
      return json(route, 200, envelope({ players: current, roster: current, totalPlayers: current.length }));
    }
    assertMutation(request, secondSettings ? SECOND_GAME : GAME);
    const body = JSON.parse(request.postData() || "{}");
    if (request.method() === "POST" && upstream === PLAYERS) {
      assert.deepEqual(Object.keys(body).sort(), ["accessCode", "displayName", "playerIdentifier", "rosterLabel"].sort());
      const created = { ...player(roster.length + 50), displayName: body.displayName, rosterLabel: body.rosterLabel, status: "active", countryName: "Unassigned", sessionStatus: "offline", online: false };
      roster.push(created);
      return json(route, 201, { ok: true, player: { id: created.id, displayName: created.displayName, rosterLabel: created.rosterLabel, playerIdentifier: body.playerIdentifier, status: "active" }, accessCode: { studentCode: body.accessCode, status: "active" } });
    }
    if (request.method() === "PATCH" && upstream.endsWith("/settings")) {
      assert.deepEqual(Object.keys(body), ["settings"]);
      if (metadataReadback) {
        const index = roster.findIndex(({ id }) => upstream === `${SECOND_PLAYERS}/${id}/settings`);
        assert.notEqual(index, -1);
        const [target] = roster.splice(index, 1);
        roster.unshift({ ...target, adminSettings: body.settings });
        metadataWrites += 1;
      }
      return json(route, 200, envelope({ saved: true, settings: { settings: body.settings } }));
    }
    if (request.method() === "POST" && upstream.endsWith("/access-code/reset")) {
      assert.ok(Object.keys(body).every((key) => ["playerIdentifier", "accessCode"].includes(key)));
      return json(route, 200, { ok: true, player: { displayName: "Player", rosterLabel: "A", playerIdentifier: body.playerIdentifier || "PROTECTED", status: "active" }, accessCode: { studentCode: body.accessCode || null, status: body.accessCode ? "active" : "unchanged" } });
    }
    return json(route, 404, failed("NOT_FOUND"));
  });
  const page = await context.newPage();
  const notices = noticeApplicationId ? await mountNoticeWorkspaceFixture(page, fixture.origin, {
    applicationId: noticeApplicationId,
  }) : null;
  await page.goto(`${fixture.origin}/admin/v2.html?game=${GAME}#players`, { waitUntil: "domcontentloaded", timeout: 15_000 });
  return { page, context, calls, roster, notices };
}

async function state(page, name, timeout = 10_000) {
  await page.locator(`.admin-players-route[data-admin-v2-state="${name}"]`).waitFor({ state: "attached", timeout });
}

async function safeDom(page) {
  const text = await page.locator("body").innerText();
  assert.doesNotMatch(text, UUID);
  assert.doesNotMatch(text, /SELECT \* FROM|service_role|SUPABASE_SERVICE_ROLE_ROLE_KEY|SUPABASE_SERVICE_ROLE_KEY/i);
  const attrs = await page.evaluate(() => [...document.querySelectorAll("*")].flatMap((el) => [...el.attributes].filter((a) => a.name.startsWith("data-") || a.name.startsWith("aria-") || ["title", "href", "value"].includes(a.name)).map((a) => a.value)).join("\n"));
  assert.doesNotMatch(attrs, UUID);
}

async function shot(page, name) {
  const file = path.join(EVIDENCE, `players-${name}.png`);
  await page.screenshot({ path: file, fullPage: false, animations: "disabled" });
  screenshots.push(path.relative(ROOT, file));
}

async function assertVisibleFocus(control) {
  assert.equal(await control.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return element === document.activeElement && element.matches(":focus-visible")
      && rect.left >= 0 && rect.right <= innerWidth + 1
      && rect.top >= 0 && rect.bottom <= innerHeight + 1
      && element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
  }), true, "Focused control is visible and unobstructed");
}

async function verifyResponsiveRoster(run, { reflowed, capture }) {
  const { page, calls } = run;
  await state(page, "ready");
  const roster = page.locator(".admin-players-route__roster");
  const rows = roster.locator("tbody tr");
  const scroll = roster.locator(".admin-data-table__scroll");
  const layout = await scroll.evaluate((element) => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
    tableWidth: element.clientWidth,
    tableScrollWidth: element.scrollWidth,
    rowDisplay: getComputedStyle(element.querySelector("tbody tr")).display,
    headerClip: getComputedStyle(element.querySelector("thead")).clipPath,
  }));
  assert.equal(layout.documentWidth, layout.viewportWidth);
  assert.equal(layout.tableScrollWidth, layout.tableWidth);
  assert.equal(layout.rowDisplay, reflowed ? "grid" : "table-row");
  assert.equal(layout.headerClip, "none");
  assert.equal(await scroll.getAttribute("aria-label"), "Players in the current game");

  await page.getByLabel("Session presence", { exact: true }).focus();
  assert.match(await rows.first().innerText(), /김하늘/);
  await page.keyboard.press("Tab");
  await assertVisibleFocus(roster.getByRole("button", { name: "Sort by Player, ascending", exact: true }));
  await page.keyboard.press("Enter");
  await assertVisibleFocus(roster.getByRole("button", { name: "Sort by Player, descending", exact: true }));
  assert.match(await rows.first().innerText(), /Alexandria/);
  await capture?.("sort");
  for (const label of ["Roster", "Country", "Presence", "Status", "Flags"]) {
    await page.keyboard.press("Tab");
    await assertVisibleFocus(roster.getByRole("button", { name: `Sort by ${label}, ascending`, exact: true }));
  }

  const view = rows.first().getByRole("button", { name: "View", exact: true });
  await page.keyboard.press("Tab");
  await assertVisibleFocus(view);
  assert.equal(await view.evaluate((button) => {
    const label = document.createRange();
    label.selectNodeContents(button.lastChild);
    return label.getClientRects().length;
  }), 1, "View label stays on one line");
  await page.keyboard.press("Enter");
  const drawer = page.locator(".admin-players-drawer[data-open='true']");
  await drawer.waitFor();
  assert.match(await drawer.innerText(), /Alexandria/);
  await page.keyboard.press("Escape");
  await drawer.waitFor({ state: "hidden" });
  await assertVisibleFocus(view);
  await capture?.("view");
  assert.deepEqual(calls.map(({ method }) => method), ["GET"]);
  await safeDom(page);
  return layout;
}

async function responsive(browser, fixture) {
  const layouts = [];
  for (const viewport of [
    { width: 1440, height: 900 }, { width: 1024, height: 540 }, { width: 768, height: 1024 },
    { width: 390, height: 844 }, { width: 320, height: 568 },
  ]) {
    const r = await runtime(browser, fixture, "many", viewport);
    try {
      const layout = await verifyResponsiveRoster(r, {
        reflowed: viewport.width < 1440,
        capture: (section) => shot(r.page, `${section}-${viewport.width}x${viewport.height}`),
      });
      layouts.push({ viewport, ...layout });
    } finally { await r.context.close(); }
  }
  checks.push("responsive-keyboard-sort-and-view");
  return layouts;
}

async function cardinality(browser, fixture) {
  for (const [scenario, expected] of [["empty", 0], ["one", 1], ["many", 48]]) {
    const r = await runtime(browser, fixture, scenario);
    try {
      await state(r.page, expected ? "ready" : "empty");
      const invitation = r.page.getByText("Add your first player to this class.", { exact: true });
      assert.equal(await invitation.count(), expected ? 0 : 1);
      if (expected) assert.equal(await r.page.locator(".admin-data-table__row").count(), expected);
      else await r.page.getByRole("heading", { name: "No Players yet" }).waitFor();
      await safeDom(r.page);
    } finally { await r.context.close(); }
  }
  const r = await runtime(browser, fixture, "many");
  try {
    await state(r.page, "ready");
    await r.page.getByLabel("Search Players").fill("김하늘");
    assert.equal(await r.page.locator(".admin-data-table__row").count(), 1);
    await r.page.getByLabel("Search Players").fill("");
    await r.page.getByLabel("Account status").selectOption("inactive");
    assert.ok(await r.page.locator(".admin-data-table__row").count() > 0);
    await r.page.getByLabel("Account status").selectOption("all");
    await r.page.getByLabel("Session presence").selectOption("online");
    assert.ok(await r.page.locator(".admin-data-table__row").count() > 0);
  } finally { await r.context.close(); }
  checks.push("0-1-48-long-korean-search-filter");
}

async function verifyFilteredSelectionDuringNotice(browser, fixture) {
  const results = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const run = await runtime(browser, fixture, "many", viewport, { noticeApplicationId: "lna_0123456789abcdef0123456789abcdef" });
    const { page, notices } = run;
    const browserErrors = [];
    page.setDefaultTimeout(8_000);
    page.on("pageerror", (error) => browserErrors.push(error.message));
    try {
      await state(page, "ready");
      const workspace = page.locator('[data-route="players"][data-mode="source"]');
      const search = workspace.getByLabel("Search Players");
      const status = workspace.getByLabel("Account status", { exact: true });
      const presence = workspace.getByLabel("Session presence", { exact: true });
      await status.selectOption("inactive");
      await presence.selectOption("online");
      await search.fill("김하늘");
      const rows = workspace.locator("tbody tr");
      assert.equal(await rows.count(), 1);
      const input = await search.elementHandle();
      const row = await rows.first().elementHandle();
      const workspaceNode = await workspace.elementHandle();
      await notices.begin();
      const view = rows.getByRole("button", { name: "View", exact: true });
      await view.press("Enter");
      const drawer = page.locator(".admin-players-drawer[data-open='true']");
      const name = run.roster[0].displayName;
      await drawer.getByRole("heading", { name, exact: true }).waitFor();
      await drawer.evaluate(async (layer) => {
        await Promise.allSettled(layer.getAnimations({ subtree: true }).map((animation) => animation.finished));
      });
      const drawerNode = await drawer.elementHandle();
      const close = drawer.getByRole("button", { name: "Close dialog" });
      const focused = await close.elementHandle();
      const detailBody = drawer.locator(".admin-dialog__body");
      const detailScrollTop = await detailBody.evaluate((node) => {
        node.scrollTop = 80;
        return node.scrollTop;
      });
      assert.ok(detailScrollTop > 0);
      await assertVisibleFocus(close);
      await notices.publish();
      assert.equal(await focused.evaluate((node) => node.isConnected && node === document.activeElement), true);
      assert.equal(await drawer.evaluate((node, previous) => node === previous, drawerNode), true);
      assert.equal(await drawer.getByRole("heading", { name, exact: true }).isVisible(), true);
      assert.equal(await detailBody.evaluate((node) => node.scrollTop), detailScrollTop);
      await assertVisibleFocus(close);
      await shot(page, `filtered-detail-notice-${viewport.width}x${viewport.height}`);
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await assertVisibleFocus(view);
      assert.equal(await workspace.evaluate((node, previous) => node === previous, workspaceNode), true);
      assert.equal(await search.evaluate((node, previous) => node === previous && node.value === "김하늘", input), true);
      assert.equal(await status.inputValue(), "inactive");
      assert.equal(await presence.inputValue(), "online");
      assert.equal(await rows.count(), 1);
      assert.equal(await rows.first().evaluate((node, previous) => node === previous, row), true);
      assert.equal(new URL(page.url()).searchParams.get("game"), GAME);
      const requests = notices.traffic();
      assert.deepEqual(requests, ["GET /session/bootstrap", `GET ${PLAYERS}`, ...Array(2).fill(`GET /games/${GAME}/notifications`)]);
      assert.deepEqual(browserErrors, []);
      await safeDom(page);
      results.push({ viewport, filters: { query: "김하늘", status: "inactive", presence: "online" }, rows: 1,
        noticeCounts: [1, 2], retainedNodes: ["workspace", "search", "row", "drawer", "focus"], detailScrollTop, requests, writes: 0 });
    } finally {
      notices.release();
      await run.context.close();
    }
  }
  checks.push("scoped-notice-preserves-filtered-roster-and-detail");
  return results;
}

async function mutations(browser, fixture) {
  const r = await runtime(browser, fixture);
  try {
    await state(r.page, "ready");
    await r.page.locator(".admin-data-table__row").first().getByRole("button", { name: "View" }).click();
    const drawer = r.page.locator(".admin-players-drawer[data-open='true']");
    await drawer.waitFor();
    assert.match(await drawer.innerText(), /You can change them only for active players/);
    assert.ok(await drawer.getByRole("button", { name: "Update credentials" }).isDisabled());
    await drawer.getByRole("button", { name: "Edit staff labels" }).click();
    const profile = r.page.locator(".admin-players-dialog[data-open='true']");
    await profile.getByLabel("Staff display label").fill("김하늘 — Reviewed");
    await profile.getByRole("button", { name: "Save staff labels" }).click();
    await profile.waitFor({ state: "hidden" });
    await state(r.page, "ready");
    assert.ok(r.calls.some((c) => c.upstream.endsWith("/settings")));

    await r.page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    const target = player(1);
    await r.page.getByRole("row").filter({ hasText: target.displayName }).getByRole("button", { name: "View" }).click();
    await drawer.waitFor();
    assert.match(await drawer.innerText(), /The roster hides the Player ID or RFID card number and the access code/);
    await drawer.getByRole("button", { name: "Update credentials", exact: true }).press("Enter");
    const credentials = r.page.getByRole("dialog", { name: "Sign-in details", exact: true });
    const [selectedClass] = createAdminV2FixtureSession("ready").activeGameSessions;
    assert.equal(await credentials.evaluate((element) => (
      document.getElementById(element.getAttribute("aria-describedby"))?.textContent
    )), `${target.displayName} in ${selectedClass.name}. Roster label ${target.rosterLabel}.`);
    const playerId = credentials.getByLabel("New Player ID / RFID card");
    const accessCode = credentials.getByLabel("New Access Code");
    await assertVisibleFocus(playerId);
    assert.equal(await playerId.inputValue(), "");
    assert.equal(await accessCode.inputValue(), "");
    assert.equal(await accessCode.getAttribute("type"), "password");
    assert.match(await credentials.innerText(), /Setting a new one signs this player out of this class on all devices/);
    assert.equal(r.calls.some((c) => c.upstream.endsWith("/access-code/reset")), false);
    await accessCode.fill("NEW-CODE-77");
    assert.doesNotMatch(await credentials.innerText(), /NEW-CODE-77/);
    await credentials.getByRole("button", { name: "Update credentials", exact: true }).press("Enter");
    await credentials.waitFor({ state: "hidden" });
    const update = r.calls.find((c) => c.upstream.endsWith("/access-code/reset"));
    assert.equal(update.upstream, `${PLAYERS}/${target.id}/access-code/reset`);
    assert.deepEqual(JSON.parse(update.body), { accessCode: "NEW-CODE-77" });
    await drawer.getByText("Sign-in details updated", { exact: true }).waitFor();
    assert.doesNotMatch(await drawer.innerText(), /NEW-CODE-77|PROTECTED/);
    await r.page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });

    await r.page.getByRole("button", { name: "Add Player" }).first().click();
    const create = r.page.locator(".admin-players-dialog[data-open='true']");
    await create.getByLabel("Player name").fill("새로운 학생");
    await create.getByLabel("Roster label").fill("경제 B반");
    await create.getByLabel("Player ID / RFID card").fill("rfid-77");
    await create.getByLabel("Access Code").fill("join-77");
    await create.getByRole("button", { name: "Create Player" }).click();
    await create.waitFor({ state: "hidden" });
    const createCall = r.calls.find((c) => c.method === "POST" && c.upstream === PLAYERS);
    assert.deepEqual(JSON.parse(createCall.body), { displayName: "새로운 학생", rosterLabel: "경제 B반", playerIdentifier: "RFID-77", accessCode: "JOIN-77" });
    await safeDom(r.page);
  } finally { await r.context.close(); }
  checks.push("selection-detail-create-admin-edit-credential-edit");
}

async function verifyCompactCreationDetail(browser, fixture) {
  const name = "학생 하늘 박 · Sky Park — international classroom representative";
  const results = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const { page, context, calls } = await runtime(browser, fixture, "one", viewport);
    try {
      await state(page, "ready");
      await page.getByRole("button", { name: "Add Player", exact: true }).first().press("Enter");
      const form = page.getByRole("dialog", { name: "Add Player", exact: true });
      await assertVisibleFocus(form.getByLabel("Player name"));
      await form.getByLabel("Player name").fill(name);
      await form.getByLabel("Roster label").fill("경제 B반 · Economics discussion group");
      await form.getByLabel("Player ID / RFID card").fill("NEW-PLAYER-91");
      await form.getByLabel("Access Code").fill("JOIN-91");
      await form.getByRole("button", { name: "Create Player", exact: true }).press("Enter");
      await form.waitFor({ state: "hidden" });
      const view = page.getByRole("row").filter({ has: page.getByText(name, { exact: true }) })
        .getByRole("button", { name: "View", exact: true });
      await view.press("Enter");
      const detail = page.getByRole("dialog", { name, exact: true });
      const heading = detail.getByRole("heading", { name, exact: true });
      const close = detail.getByRole("button", { name: "Close dialog", exact: true });
      await detail.getByText("경제 B반 · Economics discussion group", { exact: true }).waitFor();
      await close.click({ trial: true, timeout: 1500 });
      for (const node of [heading, close]) {
        const hit = await node.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return element.contains(top) ? null : { target: element.tagName, obstruction: top?.className ?? null };
        });
        assert.equal(hit, null, `The selected Player heading and Close button are unobstructed (${JSON.stringify(hit)})`);
      }
      await shot(page, `created-player-detail-${viewport.width}x${viewport.height}`);
      await close.click();
      assert.equal(await view.evaluate((button) => button === document.activeElement), true);
      await view.press("Enter");
      await page.keyboard.press("Escape");
      await assertVisibleFocus(view);
      const confirmation = page.getByRole("status").filter({ hasText: /^Player created\.$/u });
      await confirmation.waitFor();
      assert.equal(await confirmation.evaluate((node) => Boolean(node.closest(".admin-players-route"))), true);
      assert.equal(calls.filter(({ method }) => method === "POST").length, 1);
      await safeDom(page);
      results.push({ viewport, pointerAndKeyboardClose: true, matchingPlayerFocus: true, singleWrite: true });
    } finally {
      await context.close();
    }
  }
  checks.push("compact-created-player-detail-and-confirmation");
  return results;
}

async function verifySelectedPlayerDuringMetadataRefresh(browser, fixture) {
  const results = [];
  const target = player(46);
  const label = "새로운 교사용 표기 — international classroom review";
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const held = Promise.withResolvers();
    const entered = Promise.withResolvers();
    const run = await runtime(browser, fixture, "many", viewport, {
      twoClasses: true,
      async metadataReadback(route, writes) {
        if (writes === 1) {
          entered.resolve();
          await held.promise;
          return false;
        }
        await json(route, 503, failed());
        return true;
      },
    });
    try {
      const { page, calls, roster } = run;
      await page.getByText("First class fixture Student", { exact: true }).waitFor();
      const navigation = page.getByRole("button", { name: "Open navigation", exact: true });
      if (await navigation.isVisible()) await navigation.press("Enter");
      await page.getByRole("button", { name: /^Select game,/ }).press("Enter");
      await page.getByRole("dialog", { name: "Select game" }).getByRole("button", { name: /^Second class ·/ }).press("Enter");
      await page.waitForURL((url) => url.searchParams.get("game") === SECOND_GAME);
      await state(page, "ready");
      await page.getByLabel("Search Players").fill("Player");
      await page.getByLabel("Account status").selectOption("active");
      const rosterSection = page.getByRole("region", { name: "Player roster" });
      await rosterSection.getByRole("button", { name: "Sort by Player, ascending", exact: true }).press("Enter");
      const row = rosterSection.getByRole("row").filter({ has: page.getByText(target.displayName, { exact: true }) });
      const view = row.getByRole("button", { name: "View", exact: true });
      await view.press("Enter");
      const drawer = page.getByRole("dialog", { name: target.displayName, exact: true });
      const detailNode = await drawer.elementHandle();
      const action = drawer.getByRole("button", { name: "Edit staff labels", exact: true });
      const editor = page.getByRole("dialog", { name: "Edit staff labels", exact: true });
      await action.press("Enter");
      await editor.getByLabel("Staff display label").fill(label);
      await editor.getByRole("button", { name: "Save staff labels", exact: true }).press("Enter");
      await entered.promise;
      await drawer.getByText("Refreshing Player details…", { exact: true }).waitFor();
      await drawer.getByText("Staff labels saved", { exact: true }).waitFor();
      assert.equal(await action.evaluate((button) => button === document.activeElement), true);
      assert.equal(await drawer.getByText(label, { exact: true }).count(), 0, "No unverified label during readback");
      held.resolve();
      await drawer.getByText(label, { exact: true }).waitFor();
      assert.equal(await drawer.evaluate((node, original) => node === original, detailNode), true);
      assert.equal(await action.evaluate((button) => button === document.activeElement), true);
      assert.equal(await drawer.getByText("Refreshing Player details…", { exact: true }).count(), 0);
      assert.equal(roster[0].id, target.id, "Synthetic authoritative roster reordered");
      await safeDom(page);
      await drawer.getByText(label, { exact: true }).scrollIntoViewIfNeeded();
      await shot(page, `metadata-readback-${viewport.width}`);

      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await row.getByText(`Staff label: ${label}`, { exact: true }).waitFor();
      assert.equal(await page.getByLabel("Search Players").inputValue(), "Player");
      assert.equal(await page.getByLabel("Account status").inputValue(), "active");
      assert.equal(await rosterSection.getByRole("columnheader", { name: "Sort by Player, descending" }).getAttribute("aria-sort"), "ascending");
      await assertVisibleFocus(view);

      await page.keyboard.press("Enter");
      await action.press("Enter");
      assert.equal(await editor.getByLabel("Staff display label").inputValue(), label);
      await editor.getByLabel("Staff display label").fill("Saved while the roster is unavailable");
      await editor.getByRole("button", { name: "Save staff labels", exact: true }).press("Enter");
      await drawer.getByText(/Showing the last loaded Player details/).waitFor();
      await drawer.getByText(label, { exact: true }).waitFor();
      assert.equal(await drawer.getByText("Saved while the roster is unavailable", { exact: true }).count(), 0);
      await shot(page, `metadata-readback-stale-${viewport.width}`);
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await state(page, "stale");
      await assertVisibleFocus(view);
      const settings = `${SECOND_PLAYERS}/${target.id}/settings`;
      assert.deepEqual(calls.map(({ method, upstream }) => `${method} ${upstream}`), [
        `GET ${PLAYERS}`, `GET ${SECOND_PLAYERS}`, `PATCH ${settings}`, `GET ${SECOND_PLAYERS}`,
        `PATCH ${settings}`, `GET ${SECOND_PLAYERS}`,
      ]);
      results.push({ viewport, authorizedClassSelection: true, detailRetained: true, exactRosterFocus: true,
        filtersRetained: true, sortRetained: true, staleReadbackRetained: true, scopedSettingsWrites: 2 });
    } finally {
      held.resolve();
      await run.context.close();
    }
  }
  checks.push("selected-player-metadata-readback-preserves-filter-sort-and-keyboard-context");
  return results;
}

async function lifecycle(browser, fixture) {
  const loading = await runtime(browser, fixture, "loading");
  try { await state(loading.page, "initial-loading", 5_000); await state(loading.page, "ready"); } finally { await loading.context.close(); }
  const failedRun = await runtime(browser, fixture, "failed");
  try { await state(failedRun.page, "failed"); await safeDom(failedRun.page); await failedRun.page.getByRole("button", { name: "Try again" }).waitFor(); await shot(failedRun.page, "failed"); } finally { await failedRun.context.close(); }
  const stale = await runtime(browser, fixture, "stale");
  try { await state(stale.page, "ready"); await stale.page.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true }).click(); await state(stale.page, "stale"); await safeDom(stale.page); } finally { await stale.context.close(); }
  const denied = await runtime(browser, fixture, "ready", { width: 1280, height: 720 }, { permission: false });
  try {
    await denied.page.getByRole("heading", { name: "Players access restricted" }).waitFor();
    assert.equal(denied.calls.length, 0, "permission denied issued protected Players request");
  } finally { await denied.context.close(); }
  checks.push("loading-refreshing-stale-failed-retry-permission-denied");
}

const CHOICE = {
  decisionKey: "private_decision_key",
  contractKey: "private_contract_key",
  optionKey: "private_option_key",
  version: 1,
  decidedAt: "2026-08-07T05:01:02.987654Z",
  explanation: "공급 변화와 공동체의 대응을 비교합니다. ".repeat(15) + "InternationalClassroomEvidence".repeat(7),
  presentation: {
    presentationVersion: `stp_${"d".repeat(64)}`,
    decisionKey: "private_decision_key",
    sceneTitle: "The classroom’s original decision",
    question: "What should the class prioritize after the disruption?",
    options: [{ optionKey: "private_option_key", label: "Improve cross-market coordination" }],
  },
  reviewState: "revision_requested",
  feedback: "Compare the two dates. 두 날짜를 비교하세요.",
  rewardIssuedAt: "2026-08-07T10:05:00Z",
  trustAdjustmentRecorded: true,
};
const chroniclePage = (choices, nextCursor = null) => envelope({ ok: true, choices, nextCursor });
const deliveryPage = (deliveries, nextCursor = null) => envelope({ ok: true, deliveries, nextCursor });
const ACKNOWLEDGED_DELIVERY = {
  deliveryId: `ndl_${"a".repeat(32)}`,
  title: "Opening classroom briefing",
  summary: "Review the class schedule. 새 수업 일정을 확인하세요.",
  deliveredAt: "2026-08-07T05:01:02.000002Z",
  seenAt: "2026-08-07T05:01:02.000003Z",
  acknowledgedAt: "2026-08-07T05:01:02.000004Z",
  dismissedAt: "2026-08-07T05:01:02.000005Z",
  requiresAcknowledgement: true,
  awaitingAcknowledgement: false,
};
const OUTSTANDING_DELIVERY = {
  deliveryId: `ndl_${"b".repeat(32)}`,
  title: "An older classroom briefing",
  summary: "공급 변화와 공동체의 대응을 비교합니다. ".repeat(8) + "InternationalClassroomDelivery".repeat(5),
  deliveredAt: "2026-08-07T05:01:02.000001Z",
  seenAt: null,
  acknowledgedAt: null,
  dismissedAt: null,
  requiresAcknowledgement: true,
  awaitingAcknowledgement: true,
};

async function openStoryHistory(run, index = 0) {
  const opener = run.page.getByRole("button", { name: "View", exact: true }).nth(index);
  await opener.press("Enter");
  const drawer = run.page.locator(".admin-players-drawer[data-open='true']");
  const history = drawer.getByRole("region", { name: "Story choice history" });
  return { opener, drawer, history };
}

async function verifyStoryHistory(browser, fixture) {
  const results = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const pages = [];
    const run = await runtime(browser, fixture, "ready", viewport, {
      chronicle(route, scope) {
        pages.push(scope);
        if (!scope.cursor) return json(route, 200, chroniclePage([CHOICE], "story-page-older"));
        if (pages.length === 2) return json(route, 503, failed());
        return json(route, 200, chroniclePage([{
          ...CHOICE, decisionKey: "legacy_decision", presentation: null,
          feedback: null, rewardIssuedAt: null, trustAdjustmentRecorded: false, reviewState: "unknown",
        }]));
      },
    });
    try {
      const { page } = run;
      await state(page, "ready");
      const { opener, drawer, history } = await openStoryHistory(run);
      assert.equal(pages.length, 0);
      await history.getByRole("button", { name: "Show history" }).press("Enter");
      await history.getByText("Improve cross-market coordination", { exact: false }).waitFor();
      await history.getByText("Trust adjustment recorded", { exact: true }).waitFor();
      await history.getByText("Revision requested", { exact: true }).waitFor();
      await drawer.getByRole("dialog", { name: run.roster[0].displayName, exact: true }).waitFor();
      assert.equal(await history.locator('time').first().getAttribute("datetime"), CHOICE.decidedAt);
      assert.match(await history.locator("time").first().innerText(), /UTC/);
      const scroll = drawer.locator(".admin-dialog__body");
      assert.equal(await scroll.evaluate((node) => node.scrollWidth === node.clientWidth), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), true);
      assert.doesNotMatch(await history.innerText(), /private_(decision|contract|option)_key|sch_|stp_/u);
      if (viewport.width === 320) {
        await history.getByRole("heading", { name: "Story choice history" }).evaluate((heading) => heading.scrollIntoView({ block: "start" }));
        await shot(page, "story-history-first-choice-320x568");
      }
      await history.getByRole("button", { name: "Load older choices" }).press("Enter");
      await history.getByRole("alert").getByText(/temporarily unavailable/i).waitFor();
      assert.equal(await history.getByRole("listitem").count(), 1);
      await assertVisibleFocus(history.getByRole("button", { name: "Retry history" }));
      await page.keyboard.press("Enter");
      const legacy = history.getByRole("heading", { name: "Recorded Story choice", exact: true });
      await legacy.waitFor();
      await assertVisibleFocus(legacy);
      await history.getByText("Original wording unavailable", { exact: true }).waitFor();
      assert.equal(await history.getByRole("button", { name: "Load older choices" }).count(), 0);
      await shot(page, `story-history-${viewport.width}x${viewport.height}`);
      assert.deepEqual(pages, [null, "story-page-older", "story-page-older"]
        .map((cursor) => ({ gameId: GAME, playerRef: CHRONICLE_PLAYER, cursor })));
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await assertVisibleFocus(opener);
      await safeDom(page);
      assert.ok(run.calls.every(({ method }) => method === "GET"));
      results.push({ viewport, historyReads: pages.length, retainedOnFailure: true, focusRestored: true, writes: 0 });
    } finally {
      await run.context.close();
    }
  }

  for (const contractsPermission of [false, true]) {
    const run = await runtime(browser, fixture, "ready", undefined, {
      contractsPermission,
      chronicle(route) { return json(route, 200, chroniclePage([])); },
    });
    try {
      await state(run.page, "ready");
      const index = contractsPermission ? 2 : 0;
      const { drawer, history } = await openStoryHistory(run, index);
      await history.getByText(contractsPermission ? "Story choice history is unavailable for this player."
        : "Contracts permission is required to view this history.", { exact: true }).waitFor();
      assert.equal(await history.getByRole("button").count(), 0);
      assert.equal(await drawer.getByRole("region", { name: /Pending Story choices|Story delivery history/u }).count(), 0);
      assert.equal(run.calls.filter(({ upstream }) => upstream.endsWith("/story-chronicle")).length, 0);
    } finally {
      await run.context.close();
    }
  }
  checks.push("story-history-paging-retry-compact-keyboard-and-permission");
  return results;
}

async function verifyStoryHistoryIsolation(browser, fixture) {
  let hold;
  const run = await runtime(browser, fixture, "ready", { width: 1024, height: 540 }, {
    twoClasses: true,
    async chronicle(route, scope) {
      if (scope.gameId === GAME && scope.playerRef === CHRONICLE_PLAYER) {
        const gate = hold;
        gate.started.resolve();
        await gate.release.promise;
        try {
          await json(route, 200, chroniclePage([CHOICE]));
        } catch (error) {
          if (!/closed|cancel|interception/i.test(error.message)) throw error;
        } finally {
          gate.finished.resolve();
        }
      } else {
        assert.equal(scope.playerRef, scope.gameId === GAME ? CHRONICLE_SECOND_PLAYER : CHRONICLE_OTHER_CLASS);
        await json(route, 200, chroniclePage([]));
      }
    },
  });
  try {
    const { page } = run;
    await state(page, "ready");
    for (const scope of ["drawer", "route", "class"]) {
      hold = { started: Promise.withResolvers(), release: Promise.withResolvers(), finished: Promise.withResolvers() };
      const old = await openStoryHistory(run);
      await old.history.getByRole("button", { name: "Show history" }).press("Enter");
      await hold.started.promise;
      const cancelled = page.waitForEvent("requestfailed", (request) =>
        request.url().includes(`/players/${CHRONICLE_PLAYER}/story-chronicle`));
      if (scope === "drawer") {
        await page.keyboard.press("Escape");
      } else if (scope === "route") {
        await page.evaluate(() => { location.hash = "#overview"; });
        await page.getByRole("heading", { level: 1, name: "Overview", exact: true }).waitFor();
        await page.evaluate(() => { location.hash = "#players"; });
      } else {
        await page.goto(`${fixture.origin}/admin/v2.html?game=${SECOND_GAME}#players`);
      }
      assert.equal((await cancelled).failure().errorText, "net::ERR_ABORTED");
      await old.drawer.waitFor({ state: "hidden" });
      await state(page, "ready");
      const current = await openStoryHistory(run, scope === "class" ? 0 : 1);
      await current.history.getByRole("button", { name: "Show history" }).press("Enter");
      await current.history.getByText("No Story choices have been recorded for this player.", { exact: true }).waitFor();
      hold.release.resolve();
      await hold.finished.promise;
      assert.equal(await current.history.getByRole("listitem").count(), 0);
      await page.keyboard.press("Escape");
      await current.drawer.waitFor({ state: "hidden" });
    }
    assert.ok(run.calls.every(({ method }) => method === "GET"));
    checks.push("story-history-aborts-when-drawer-route-or-class-changes");
  } finally {
    hold?.release.resolve();
    await run.context.close();
  }
}

async function verifyStoryDeliveryHistory(browser, fixture) {
  const results = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const pages = [];
    let firstPageReads = 0;
    const run = await runtime(browser, fixture, "ready", viewport, {
      chronicle(route, scope) {
        pages.push(scope);
        if (scope.section !== "deliveries") return json(route, 200, chroniclePage([CHOICE]));
        if (scope.filter === "required") return json(route, 200, deliveryPage([OUTSTANDING_DELIVERY]));
        if (scope.cursor === "older-delivery") return json(route, 200, deliveryPage([OUTSTANDING_DELIVERY]));
        firstPageReads += 1;
        if (firstPageReads === 2) return json(route, 503, failed());
        return json(route, 200, deliveryPage([ACKNOWLEDGED_DELIVERY], "older-delivery"));
      },
    });
    try {
      const { page } = run;
      await state(page, "ready");
      const { opener, drawer, history: choices } = await openStoryHistory(run);
      const deliveries = drawer.getByRole("region", { name: "Story delivery history" });
      assert.equal(pages.length, 0);
      await choices.getByRole("button", { name: "Show history" }).press("Enter");
      await choices.getByRole("heading", { name: CHOICE.presentation.sceneTitle }).waitFor();
      await deliveries.getByRole("button", { name: "Show deliveries" }).press("Enter");
      const entry = deliveries.getByRole("listitem").first();
      await entry.getByRole("heading", { name: ACKNOWLEDGED_DELIVERY.title }).waitFor();
      for (const [label, instant] of [
        ["Delivered", ACKNOWLEDGED_DELIVERY.deliveredAt], ["Seen", ACKNOWLEDGED_DELIVERY.seenAt],
        ["Acknowledged", ACKNOWLEDGED_DELIVERY.acknowledgedAt], ["Dismissed", ACKNOWLEDGED_DELIVERY.dismissedAt],
      ]) {
        const timestamp = entry.getByText(label + " " + instant.slice(0, 10) + " " + instant.slice(11, -1) + " UTC", { exact: true });
        await timestamp.waitFor();
        assert.equal(await timestamp.locator("time").getAttribute("datetime"), instant);
      }
      assert.doesNotMatch(await entry.innerText(), /Awaiting acknowledgement|Acknowledgement was required/u);
      if (viewport.width === 320) {
        await entry.evaluate((node) => node.scrollIntoView({ block: "start" }));
        await shot(page, "story-delivery-states-320x568");
      }
      await deliveries.getByRole("button", { name: "Load older deliveries" }).press("Enter");
      const older = deliveries.getByRole("heading", { name: OUTSTANDING_DELIVERY.title, exact: true });
      await assertVisibleFocus(older);
      await deliveries.getByText("Awaiting acknowledgement", { exact: true }).waitFor();
      assert.equal(await deliveries.getByRole("listitem").count(), 2);

      await deliveries.getByRole("button", { name: "Refresh deliveries" }).press("Enter");
      await deliveries.getByText("Delivery history could not refresh. Showing the last loaded deliveries.", { exact: true }).waitFor();
      assert.equal(await deliveries.getByRole("listitem").count(), 2);
      assert.equal(await choices.getByRole("listitem").count(), 1);
      await assertVisibleFocus(deliveries.getByRole("button", { name: "Retry deliveries" }));
      await page.keyboard.press("Enter");
      await deliveries.getByRole("button", { name: "Load older deliveries" }).waitFor();
      assert.equal(await deliveries.getByRole("listitem").count(), 1);
      const filter = deliveries.getByRole("combobox", { name: "Delivery filter", exact: true });
      await filter.selectOption("required");
      await older.waitFor();
      assert.equal(await deliveries.getByRole("listitem").count(), 1);
      assert.equal(await deliveries.getByRole("heading", { name: ACKNOWLEDGED_DELIVERY.title }).count(), 0);
      assert.equal(await choices.getByRole("listitem").count(), 1);
      assert.equal(await drawer.locator(".admin-dialog__body").evaluate((node) => node.scrollWidth === node.clientWidth), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), true);
      assert.doesNotMatch(await deliveries.innerText(), /ndl_/u);
      if (viewport.width === 1024) {
        await deliveries.getByRole("heading", { name: "Story delivery history" }).evaluate((heading) => heading.scrollIntoView({ block: "start" }));
        await shot(page, "story-delivery-required-1024x540");
      }
      assert.deepEqual(pages.map(({ section, filter, cursor }) => [section || "choices", filter || "all", cursor]), [
        ["choices", "all", null], ["deliveries", "all", null], ["deliveries", "all", "older-delivery"],
        ["deliveries", "all", null], ["deliveries", "all", null], ["deliveries", "required", null],
      ]);
      assert.ok(pages.every(({ gameId, playerRef }) => gameId === GAME && playerRef === CHRONICLE_PLAYER));
      await filter.focus();
      await page.keyboard.press("Tab");
      await assertVisibleFocus(deliveries.getByRole("button", { name: "Refresh deliveries" }));
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await assertVisibleFocus(opener);
      await safeDom(page);
      assert.ok(run.calls.every(({ method }) => method === "GET"));
      results.push({ viewport, deliveryReads: 5, choiceReads: 1, exactTimestamps: 4, writes: 0 });
    } finally {
      await run.context.close();
    }
  }
  checks.push("story-delivery-exact-states-older-required-filter-and-stale-retry");
  return results;
}

async function verifyStoryDeliveryFilterRetirement(browser, fixture) {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const retired = Promise.withResolvers();
  let allReads = 0;
  const run = await runtime(browser, fixture, "ready", { width: 320, height: 568 }, {
    async chronicle(route, scope) {
      assert.equal(scope.section, "deliveries");
      if (scope.filter === "required") return json(route, 200, deliveryPage([]));
      allReads += 1;
      if (allReads > 1) return json(route, 200, deliveryPage([]));
      started.resolve();
      await release.promise;
      try {
        await json(route, 200, deliveryPage([ACKNOWLEDGED_DELIVERY]));
      } catch (error) {
        if (!/closed|cancel|interception/i.test(error.message)) throw error;
      } finally {
        retired.resolve();
      }
    },
  });
  try {
    const { page } = run;
    await state(page, "ready");
    const { drawer } = await openStoryHistory(run);
    const deliveries = drawer.getByRole("region", { name: "Story delivery history" });
    await deliveries.getByRole("button", { name: "Show deliveries" }).press("Enter");
    await started.promise;
    const cancelled = page.waitForEvent("requestfailed", (request) => request.url().includes("section=deliveries"));
    const filter = deliveries.getByRole("combobox", { name: "Delivery filter" });
    await filter.selectOption("required");
    assert.equal((await cancelled).failure().errorText, "net::ERR_ABORTED");
    await deliveries.getByText("No deliveries are awaiting required acknowledgement.", { exact: true }).waitFor();
    release.resolve();
    await retired.promise;
    assert.equal(await deliveries.getByRole("listitem").count(), 0);
    await filter.selectOption("all");
    await deliveries.getByText("No Story deliveries have been recorded for this player.", { exact: true }).waitFor();
    assert.ok(run.calls.every(({ method }) => method === "GET"));
  } finally {
    release.resolve();
    await run.context.close();
  }
  checks.push("story-delivery-filter-retires-interrupted-page");
}

async function verifyPostedStoryCash(browser, fixture) {
  const results = [];
  const first = {
    receiptId: `schc_${"1".repeat(32)}`, signedAmount: "99999999999999.9998",
    currencyCode: "NRC", postedAt: "2026-08-07T05:01:02.000004Z",
  };
  const adjacent = {
    receiptId: `schc_${"3".repeat(32)}`, signedAmount: "99999999999999.9999",
    currencyCode: "NRC", postedAt: "2026-08-07T05:01:02.000003Z",
  };
  const older = {
    receiptId: `schc_${"2".repeat(32)}`, signedAmount: "-0.0001",
    currencyCode: "KRC", postedAt: "2026-08-07T05:01:02.000002Z",
  };
  const cashPage = (cash, nextCursor = null) => envelope({ ok: true, cash, nextCursor });
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const held = Promise.withResolvers();
    const release = Promise.withResolvers();
    const retired = Promise.withResolvers();
    const reads = [];
    let otherReads = 0;
    const run = await runtime(browser, fixture, "ready", viewport, {
      async chronicle(route, scope) {
        if (scope.section === "deliveries") return json(route, 200, deliveryPage([ACKNOWLEDGED_DELIVERY, OUTSTANDING_DELIVERY]));
        if (scope.section !== "cash") return json(route, 200, chroniclePage([CHOICE]));
        reads.push(scope);
        if (scope.delivery === ACKNOWLEDGED_DELIVERY.deliveryId) {
          if (scope.cursor) return json(route, 200, cashPage([older]));
          if (reads.length === 1) return json(route, 503, failed());
          return json(route, 200, cashPage([first, adjacent], "older-cash"));
        }
        assert.equal(scope.delivery, OUTSTANDING_DELIVERY.deliveryId);
        otherReads += 1;
        if (otherReads > 1) return json(route, 200, cashPage([]));
        held.resolve();
        await release.promise;
        try {
          await json(route, 200, cashPage([older]));
        } catch (error) {
          if (!/closed|cancel|interception/i.test(error.message)) throw error;
        } finally {
          retired.resolve();
        }
      },
    });
    try {
      const { page } = run;
      await state(page, "ready");
      const { opener, drawer, history: choices } = await openStoryHistory(run);
      await choices.getByRole("button", { name: "Show history" }).press("Enter");
      const deliveries = drawer.getByRole("region", { name: "Story delivery history" });
      await deliveries.getByRole("button", { name: "Show deliveries" }).press("Enter");
      const cashFor = (delivery) => deliveries.getByRole("heading", { name: delivery.title, exact: true }).locator("..")
        .getByRole("region", { name: "Posted cash activity", exact: true });
      const posted = cashFor(ACKNOWLEDGED_DELIVERY);
      assert.equal(reads.length, 0);
      await posted.getByRole("button", { name: "Show posted cash activity" }).press("Enter");
      await posted.getByRole("alert").getByText(/Posted cash activity could not load/).waitFor();
      await posted.getByRole("button", { name: "Retry cash activity" }).press("Enter");
      const credit = posted.getByRole("heading", { name: `+${first.signedAmount} ${first.currencyCode}`, exact: true });
      await assertVisibleFocus(credit);
      assert.equal(await credit.locator("..").locator("time").getAttribute("datetime"), first.postedAt);
      await posted.getByRole("heading", { name: `+${adjacent.signedAmount} ${adjacent.currencyCode}`, exact: true }).waitFor();
      await posted.getByText("Posted 2026-08-07 05:01:02.000003 UTC", { exact: true }).waitFor();
      if (viewport.width === 320) await shot(page, "story-cash-adjacent-320x568");
      await posted.getByRole("button", { name: "Load older cash entries" }).press("Enter");
      await assertVisibleFocus(posted.getByRole("heading", { name: `${older.signedAmount} ${older.currencyCode}`, exact: true }));
      assert.equal(await posted.getByRole("listitem").count(), 3);
      assert.equal(await choices.getByRole("listitem").count(), 1);
      await deliveries.getByText("Awaiting acknowledgement", { exact: true }).waitFor();
      assert.equal(await drawer.locator(".admin-dialog__body").evaluate((node) => node.scrollWidth === node.clientWidth), true);
      assert.doesNotMatch(await posted.innerText(), /schc_|ndl_/u);
      await shot(page, `story-cash-${viewport.width}x${viewport.height}`);

      const unposted = cashFor(OUTSTANDING_DELIVERY);
      await unposted.getByRole("button", { name: "Show posted cash activity" }).press("Enter");
      await held.promise;
      await unposted.getByText("Loading posted cash activity…", { exact: true }).waitFor();
      const abort = page.waitForEvent("requestfailed", (request) => request.url().includes("section=cash"));
      await deliveries.getByRole("button", { name: "Hide deliveries", exact: true }).press("Enter");
      assert.equal((await abort).failure().errorText, "net::ERR_ABORTED");
      await deliveries.getByRole("button", { name: "Show deliveries", exact: true }).press("Enter");
      await unposted.getByRole("button", { name: "Show posted cash activity" }).press("Enter");
      await unposted.getByText("No posted cash activity was recorded for this delivery.", { exact: true }).waitFor();
      release.resolve();
      await retired.promise;
      assert.equal(await unposted.getByRole("listitem").count(), 0);
      assert.deepEqual(reads.map(({ delivery, cursor }) => [delivery, cursor]), [
        [ACKNOWLEDGED_DELIVERY.deliveryId, null], [ACKNOWLEDGED_DELIVERY.deliveryId, null], [ACKNOWLEDGED_DELIVERY.deliveryId, "older-cash"],
        [OUTSTANDING_DELIVERY.deliveryId, null], [OUTSTANDING_DELIVERY.deliveryId, null],
      ]);
      assert.ok(reads.every(({ gameId, playerRef, filter }) => gameId === GAME && playerRef === CHRONICLE_PLAYER && filter === undefined));
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await assertVisibleFocus(opener);
      assert.ok(run.calls.every(({ method }) => method === "GET"));
      results.push({ viewport, cashReads: reads.length, retiredReads: 1, writes: 0 });
    } finally {
      release.resolve();
      await run.context.close();
    }
  }
  checks.push("story-cash-exact-scoped-paging-retry-and-retirement");
  return results;
}

const ROUTE_EFFECT = {
  receiptId: `wrc_${"1".repeat(32)}`, routeId: "rte_estuary_harbor", fromLocationId: "loc_estuary", toLocationId: "loc_harbor",
  fromLocationName: "North Estuary Cooperative Freight Terminal", toLocationName: "한울공화국 국제화물 공동항구",
  appliedStatus: "restricted", reason: "meridian_disruption", costMultiplierBasisPoints: 12345, durationMultiplierBasisPoints: 15001,
  appliedAt: "2026-08-07T05:01:02.000006Z", effectState: "current",
};
const OLDER_ROUTE_EFFECT = {
  ...ROUTE_EFFECT, receiptId: `wrc_${"2".repeat(32)}`, routeId: "rte_city_harbor", fromLocationId: "loc_city",
  fromLocationName: "City Market", toLocationName: null, appliedStatus: "open", reason: "recovery",
  appliedAt: "2026-08-07T05:01:02.000005Z", effectState: "unknown",
};
const routeEffectsPage = (routes, nextCursor = null) => envelope({ ok: true, routes, nextCursor });
const deliveryDetailFor = (deliveries, delivery, name) => deliveries.getByRole("heading", { name: delivery.title, exact: true })
  .locator("..").getByRole("region", { name, exact: true });
const routeEffectsFor = (deliveries, delivery) => deliveryDetailFor(deliveries, delivery, "Class route effects");

async function verifyStoryRouteEffects(browser, fixture) {
  const results = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const reads = [];
    let firstPageReads = 0;
    const run = await runtime(browser, fixture, "ready", viewport, {
      chronicle(route, scope) {
        if (scope.section === "deliveries") return json(route, 200, deliveryPage([ACKNOWLEDGED_DELIVERY, OUTSTANDING_DELIVERY]));
        if (scope.section === "cash") return json(route, 200, envelope({ ok: true, cash: [], nextCursor: null }));
        if (scope.section !== "routes") return json(route, 200, chroniclePage([CHOICE]));
        reads.push(scope);
        if (scope.delivery === OUTSTANDING_DELIVERY.deliveryId) return json(route, 200, routeEffectsPage([]));
        assert.equal(scope.delivery, ACKNOWLEDGED_DELIVERY.deliveryId);
        if (scope.cursor) {
          assert.equal(scope.cursor, "older-routes");
          return json(route, 200, routeEffectsPage([OLDER_ROUTE_EFFECT]));
        }
        firstPageReads += 1;
        if ([1, 3].includes(firstPageReads)) return json(route, 503, failed());
        const effectState = firstPageReads === 2 ? "current" : "superseded";
        return json(route, 200, routeEffectsPage([{ ...ROUTE_EFFECT, effectState }], "older-routes"));
      },
    });
    try {
      const { page } = run;
      await state(page, "ready");
      const { opener, drawer, history: choices } = await openStoryHistory(run);
      await choices.getByRole("button", { name: "Show history", exact: true }).press("Enter");
      const deliveries = drawer.getByRole("region", { name: "Story delivery history" });
      await deliveries.getByRole("button", { name: "Show deliveries", exact: true }).press("Enter");
      const posted = deliveries.getByRole("heading", { name: ACKNOWLEDGED_DELIVERY.title, exact: true }).locator("..")
        .getByRole("region", { name: "Posted cash activity", exact: true });
      await posted.getByRole("button", { name: "Show posted cash activity", exact: true }).press("Enter");
      const noCash = posted.getByText("No posted cash activity was recorded for this delivery.", { exact: true });
      await noCash.waitFor();
      assert.equal(reads.length, 0);

      const routes = routeEffectsFor(deliveries, ACKNOWLEDGED_DELIVERY);
      await routes.getByRole("button", { name: "Show class route effects", exact: true }).press("Enter");
      await routes.getByRole("alert").getByText(/Class route effects could not load/).waitFor();
      assert.equal(await routes.getByText("No class route effects were recorded for this delivery.", { exact: true }).count(), 0);
      await routes.getByRole("button", { name: "Retry route effects", exact: true }).press("Enter");
      const heading = routes.getByRole("heading", { name: `${ROUTE_EFFECT.fromLocationName} to ${ROUTE_EFFECT.toLocationName}`, exact: true });
      const entry = heading.locator("..");
      const current = entry.getByText("Still in effect at last check", { exact: true });
      await current.waitFor();
      await assertVisibleFocus(heading);
      const recorded = entry.getByText("Recorded as restricted · Meridian disruption", { exact: true });
      await recorded.waitFor();
      await entry.getByText("Applied travel cost 123.45% of normal", { exact: true }).waitFor();
      await entry.getByText("Applied travel time 150.01% of normal", { exact: true }).waitFor();
      const time = entry.locator("time");
      assert.equal(await time.getAttribute("datetime"), ROUTE_EFFECT.appliedAt);
      assert.equal(await time.innerText(), "2026-08-07 05:01:02.000006 UTC");
      assert.equal(await drawer.locator(".admin-dialog__body").evaluate((node) => node.scrollWidth === node.clientWidth), true);
      await shot(page, `story-route-current-${viewport.width}x${viewport.height}`);

      await routes.getByRole("button", { name: "Load older route effects", exact: true }).press("Enter");
      const older = routes.getByRole("heading", { name: "City Market to unknown destination", exact: true });
      await older.locator("..").getByText("Current state unavailable", { exact: true }).waitFor();
      await assertVisibleFocus(older);
      assert.equal(await routes.getByRole("listitem").count(), 2);

      const refresh = routes.getByRole("button", { name: "Refresh route effects", exact: true });
      await refresh.press("Enter");
      await routes.getByRole("alert").getByText(/Status reflects the last successful check/).waitFor();
      await current.waitFor();
      const retry = routes.getByRole("button", { name: "Retry route refresh", exact: true });
      await assertVisibleFocus(retry);
      await retry.press("Enter");
      const superseded = entry.getByText("Superseded at last check", { exact: true });
      await superseded.waitFor();
      await assertVisibleFocus(refresh);
      await recorded.waitFor();
      assert.equal(await current.count(), 0);
      assert.equal(await routes.getByRole("listitem").count(), 1);
      assert.equal(await routes.getByRole("alert").innerText(), "");
      assert.doesNotMatch(await routes.innerText(), /\b(?:wrc|ndl|rte|loc)_|expires|your route/iu);
      await entry.evaluate((node) => node.scrollIntoView({ block: "start" }));
      await shot(page, `story-route-superseded-${viewport.width}x${viewport.height}`);

      await routes.getByRole("button", { name: "Hide class route effects", exact: true }).press("Enter");
      await routes.getByRole("button", { name: "Show class route effects", exact: true }).press("Enter");
      await superseded.waitFor();
      const other = routeEffectsFor(deliveries, OUTSTANDING_DELIVERY);
      await other.getByRole("button", { name: "Show class route effects", exact: true }).press("Enter");
      await other.getByText("No class route effects were recorded for this delivery.", { exact: true }).waitFor();
      await noCash.waitFor();
      await deliveries.getByText("Awaiting acknowledgement", { exact: true }).waitFor();
      await choices.getByRole("heading", { name: CHOICE.presentation.sceneTitle }).waitFor();
      assert.deepEqual(reads.map(({ delivery, cursor }) => [delivery, cursor]), [
        [ACKNOWLEDGED_DELIVERY.deliveryId, null], [ACKNOWLEDGED_DELIVERY.deliveryId, null],
        [ACKNOWLEDGED_DELIVERY.deliveryId, "older-routes"], [ACKNOWLEDGED_DELIVERY.deliveryId, null],
        [ACKNOWLEDGED_DELIVERY.deliveryId, null], [ACKNOWLEDGED_DELIVERY.deliveryId, null], [OUTSTANDING_DELIVERY.deliveryId, null],
      ]);
      assert.ok(reads.every(({ gameId, playerRef, filter }) => gameId === GAME && playerRef === CHRONICLE_PLAYER && filter === undefined));
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await assertVisibleFocus(opener);
      assert.ok(run.calls.every(({ method }) => method === "GET"));
      results.push({ viewport, routeReads: reads.length, writes: 0 });
    } finally {
      await run.context.close();
    }
  }
  checks.push("story-routes-scoped-paging-verified-status-refresh-and-retry");
  return results;
}

async function verifyClassEffectRetirement(browser, fixture, {
  section, title, pageFor, effect, controlTitle = title[0].toLowerCase() + title.slice(1),
  empty = `No ${controlTitle} were recorded for this delivery.`,
}) {
  let hold;
  const reads = [];
  const run = await runtime(browser, fixture, "ready", { width: 320, height: 568 }, {
    twoClasses: true,
    async chronicle(route, scope) {
      assert.equal(scope.cursor, null);
      const original = scope.gameId === GAME && scope.playerRef === CHRONICLE_PLAYER;
      const delivery = original ? ACKNOWLEDGED_DELIVERY : OUTSTANDING_DELIVERY;
      if (scope.section === "deliveries") return json(route, 200, deliveryPage([delivery]));
      assert.equal(scope.section, section);
      assert.equal(scope.delivery, delivery.deliveryId);
      reads.push([scope.gameId, scope.playerRef, scope.delivery]);
      if (!original) return json(route, 200, pageFor([]));
      const gate = hold;
      gate.started.resolve();
      await gate.release.promise;
      try {
        await json(route, 200, pageFor([effect]));
      } catch (error) {
        if (!/closed|cancel|interception/i.test(error.message)) throw error;
      } finally {
        gate.retired.resolve();
      }
    },
  });
  try {
    const { page } = run;
    await state(page, "ready");
    const openDetail = async (index, delivery) => {
      const { drawer } = await openStoryHistory(run, index);
      const deliveries = drawer.getByRole("region", { name: "Story delivery history" });
      await deliveries.getByRole("button", { name: "Show deliveries", exact: true }).press("Enter");
      const detail = deliveryDetailFor(deliveries, delivery, title);
      await detail.getByRole("button", { name: `Show ${controlTitle}`, exact: true }).press("Enter");
      return { drawer, detail };
    };
    for (const nextScope of ["player", "class"]) {
      hold = { started: Promise.withResolvers(), release: Promise.withResolvers(), retired: Promise.withResolvers() };
      const old = await openDetail(0, ACKNOWLEDGED_DELIVERY);
      await hold.started.promise;
      await old.detail.getByText(`Loading ${controlTitle}…`, { exact: true }).waitFor();
      const cancelled = page.waitForEvent("requestfailed", (request) => new URL(request.url()).searchParams.get("section") === section);
      if (nextScope === "player") {
        await page.keyboard.press("Escape");
        await old.drawer.waitFor({ state: "hidden" });
      } else {
        await page.goto(`${fixture.origin}/admin/v2.html?game=${SECOND_GAME}#players`);
        await state(page, "ready");
      }
      assert.equal((await cancelled).failure().errorText, "net::ERR_ABORTED");
      const current = await openDetail(nextScope === "player" ? 1 : 0, OUTSTANDING_DELIVERY);
      await current.detail.getByText(empty, { exact: true }).waitFor();
      hold.release.resolve();
      await hold.retired.promise;
      assert.equal(await current.detail.getByRole("listitem").count(), 0);
      await page.keyboard.press("Escape");
      await current.drawer.waitFor({ state: "hidden" });
    }
    assert.deepEqual(reads, [
      [GAME, CHRONICLE_PLAYER, ACKNOWLEDGED_DELIVERY.deliveryId],
      [GAME, CHRONICLE_SECOND_PLAYER, OUTSTANDING_DELIVERY.deliveryId],
      [GAME, CHRONICLE_PLAYER, ACKNOWLEDGED_DELIVERY.deliveryId],
      [SECOND_GAME, CHRONICLE_OTHER_CLASS, OUTSTANDING_DELIVERY.deliveryId],
    ]);
    assert.ok(run.calls.every(({ method }) => method === "GET"));
  } finally {
    hold?.release.resolve();
    await run.context.close();
  }
  checks.push(`story-${section}-retire-held-reads-on-player-and-class-change`);
}

const PENDING_CHOICE = {
  contractKey: "contract.meridian.compare-financing-governance.v1",
  title: "Compare Meridian financing and international governance · 국제 자금 조달과 경제 거버넌스 비교",
  deadlineAt: "2026-12-10T08:02:03.000000Z",
  expiresAt: "2027-01-07T08:03:04.000000Z",
};
const SECOND_PENDING_CHOICE = {
  contractKey: "contract.meridian.belonging-long-term-status-decision.v1",
  title: "Decide on long-term residency status",
  deadlineAt: null,
  expiresAt: null,
};
const pendingChoicePage = (pending) => envelope({ ok: true, pending, nextCursor: null });
const pendingStoryRegion = (drawer) => drawer.getByRole("region", { name: "Pending Story choices", exact: true });

async function verifyPendingStoryChoices(browser, fixture) {
  const results = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const pendingReads = [];
    const otherReads = [];
    const run = await runtime(browser, fixture, "ready", viewport, {
      chronicle(route, scope) {
        if (scope.section === "pending") {
          pendingReads.push(scope);
          if ([1, 3].includes(pendingReads.length)) return json(route, 503, failed());
          return json(route, 200, pendingChoicePage(pendingReads.length === 2 ? [PENDING_CHOICE, SECOND_PENDING_CHOICE] : []));
        }
        otherReads.push(scope.section || "choices");
        if (scope.section === "deliveries") return json(route, 200, deliveryPage([OUTSTANDING_DELIVERY]));
        if (scope.section === "cash") return json(route, 200, envelope({ ok: true, cash: [], nextCursor: null }));
        assert.equal(scope.section, undefined);
        return json(route, 200, chroniclePage([CHOICE]));
      },
    });
    try {
      const { page } = run;
      await state(page, "ready");
      const { opener, drawer, history } = await openStoryHistory(run);
      const pending = pendingStoryRegion(drawer);
      const open = pending.getByRole("button", { name: "Show pending choices", exact: true });
      assert.equal(await open.getAttribute("aria-expanded"), "false");
      assert.equal(pendingReads.length, 0);
      await history.getByRole("button", { name: "Show history", exact: true }).press("Enter");
      await history.getByRole("heading", { name: CHOICE.presentation.sceneTitle }).waitFor();
      const deliveries = drawer.getByRole("region", { name: "Story delivery history", exact: true });
      await deliveries.getByRole("button", { name: "Show deliveries", exact: true }).press("Enter");
      await deliveries.getByText("Awaiting acknowledgement", { exact: true }).waitFor();
      const posted = deliveries.getByRole("region", { name: "Posted cash activity", exact: true });
      await posted.getByRole("button", { name: "Show posted cash activity", exact: true }).press("Enter");
      await posted.getByText("No posted cash activity was recorded for this delivery.", { exact: true }).waitFor();
      assert.equal(pendingReads.length, 0);

      await open.press("Enter");
      await pending.getByRole("alert").getByText(/Pending Story choices could not load/).waitFor();
      const empty = pending.getByText("No Story choices are pending.", { exact: true });
      assert.equal(await empty.count(), 0);
      const retry = pending.getByRole("button", { name: "Retry pending choices", exact: true });
      await retry.press("Enter");
      const first = pending.getByRole("heading", { name: PENDING_CHOICE.title, exact: true }).locator("..");
      const second = pending.getByRole("heading", { name: SECOND_PENDING_CHOICE.title, exact: true }).locator("..");
      await first.waitFor();
      const refresh = pending.getByRole("button", { name: "Refresh pending choices", exact: true });
      await assertVisibleFocus(refresh);
      for (const [label, value] of [["Deadline", PENDING_CHOICE.deadlineAt], ["Available until", PENDING_CHOICE.expiresAt]]) {
        const line = first.locator("p").filter({ hasText: new RegExp(`^${label} .+UTC$`, "u") });
        assert.equal(await line.locator("time").getAttribute("datetime"), value);
      }
      assert.equal(await second.locator("time").count(), 0);
      assert.equal(await pending.getByRole("listitem").count(), 2);
      assert.equal(await pending.getByRole("link").count(), 0);
      assert.equal(await pending.getByRole("button").count(), 2);
      assert.doesNotMatch(await pending.innerText(), /contract\.meridian\.|Submission received|Awaiting acknowledgement/u);
      assert.equal(await drawer.locator(".admin-dialog__body").evaluate((node) => node.scrollWidth === node.clientWidth), true);
      if (viewport.width === 320) {
        await pending.evaluate((node) => node.scrollIntoView({ block: "start" }));
        await shot(page, "story-pending-controls-320x568");
      }
      await first.evaluate((node) => node.scrollIntoView({ block: "start" }));
      await shot(page, `story-pending-${viewport.width}x${viewport.height}`);

      const hide = pending.getByRole("button", { name: "Hide pending choices", exact: true });
      await hide.focus();
      await page.keyboard.press("Tab");
      await assertVisibleFocus(refresh);
      await page.keyboard.press("Enter");
      await pending.getByRole("alert").getByText(/Showing the last successful check/).waitFor();
      assert.equal(await pending.getByRole("listitem").count(), 2);
      await assertVisibleFocus(retry);
      await retry.press("Enter");
      await empty.waitFor();
      await assertVisibleFocus(refresh);
      assert.equal(await pending.getByRole("listitem").count(), 0);
      await hide.press("Enter");
      await open.press("Enter");
      await empty.waitFor();
      assert.equal(await history.getByRole("listitem").count(), 1);
      await deliveries.getByText("Awaiting acknowledgement", { exact: true }).waitFor();
      assert.deepEqual(otherReads, ["choices", "deliveries", "cash"]);
      assert.deepEqual(pendingReads, Array.from({ length: 5 }, () => ({
        gameId: GAME, playerRef: CHRONICLE_PLAYER, cursor: null, section: "pending",
      })));
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await assertVisibleFocus(opener);
      assert.ok(run.calls.every(({ method }) => method === "GET"));
      results.push({ viewport, pendingReads: pendingReads.length, writes: 0 });
    } finally {
      await run.context.close();
    }
  }
  checks.push("pending-story-choices-bounded-scoped-independent-refresh-and-retry");
  return results;
}

async function verifyPendingStoryChoiceRetirement(browser, fixture) {
  let hold;
  const reads = [];
  const run = await runtime(browser, fixture, "ready", { width: 320, height: 568 }, {
    twoClasses: true,
    async chronicle(route, scope) {
      assert.equal(scope.section, "pending");
      reads.push([scope.gameId, scope.playerRef]);
      if (scope.gameId !== GAME || scope.playerRef !== CHRONICLE_PLAYER) return json(route, 200, pendingChoicePage([]));
      const gate = hold;
      gate.started.resolve();
      await gate.release.promise;
      try {
        await json(route, 200, pendingChoicePage([PENDING_CHOICE]));
      } catch (error) {
        if (!/closed|cancel|interception/i.test(error.message)) throw error;
      } finally {
        gate.retired.resolve();
      }
    },
  });
  try {
    const { page } = run;
    await state(page, "ready");
    async function openPending(index) {
      const { drawer } = await openStoryHistory(run, index);
      const pending = pendingStoryRegion(drawer);
      await pending.getByRole("button", { name: "Show pending choices", exact: true }).press("Enter");
      return { drawer, pending };
    }
    for (const nextScope of ["player", "class"]) {
      hold = { started: Promise.withResolvers(), release: Promise.withResolvers(), retired: Promise.withResolvers() };
      const old = await openPending(0);
      await hold.started.promise;
      await old.pending.getByText("Loading pending Story choices…", { exact: true }).waitFor();
      const cancelled = page.waitForEvent("requestfailed", (request) => request.url().includes("section=pending"));
      if (nextScope === "player") {
        await page.keyboard.press("Escape");
        await old.drawer.waitFor({ state: "hidden" });
      } else {
        await page.goto(`${fixture.origin}/admin/v2.html?game=${SECOND_GAME}#players`);
        await state(page, "ready");
      }
      assert.equal((await cancelled).failure().errorText, "net::ERR_ABORTED");
      const current = await openPending(nextScope === "player" ? 1 : 0);
      await current.pending.getByText("No Story choices are pending.", { exact: true }).waitFor();
      hold.release.resolve();
      await hold.retired.promise;
      assert.equal(await current.pending.getByRole("listitem").count(), 0);
      await page.keyboard.press("Escape");
      await current.drawer.waitFor({ state: "hidden" });
    }
    assert.deepEqual(reads, [[GAME, CHRONICLE_PLAYER], [GAME, CHRONICLE_SECOND_PLAYER], [GAME, CHRONICLE_PLAYER], [SECOND_GAME, CHRONICLE_OTHER_CLASS]]);
    assert.ok(run.calls.every(({ method }) => method === "GET"));
  } finally {
    hold?.release.resolve();
    await run.context.close();
  }
  checks.push("pending-story-choices-retire-held-reads-on-player-and-class-change");
}

const LINKED_PENDING = { ...PENDING_CHOICE, state: "pending", storyContractRef: `scl_${"1".repeat(64)}`, choice: null };
const LINKED_SAVED = {
  ...SECOND_PENDING_CHOICE,
  title: "A newly authored scene title",
  state: "saved",
  storyContractRef: `scl_${"2".repeat(64)}`,
  choice: {
    ...CHOICE,
    contractKey: SECOND_PENDING_CHOICE.contractKey,
    explanation: "I chose coordinated aid to protect disrupted supply routes. 공급망을 보호하기 위해 공동 지원을 선택했습니다.",
  },
};
const linkedChoicePage = (linked) => envelope({ ok: true, linked, nextCursor: null });
const linkedChoicesFor = (deliveries, delivery) => deliveryDetailFor(deliveries, delivery, "Related Story choices");

async function verifyLinkedStoryChoices(browser, fixture) {
  const results = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const reads = [];
    let attempts = 0;
    const run = await runtime(browser, fixture, "ready", viewport, {
      chronicle(route, scope) {
        reads.push(scope);
        if (scope.section === "pending") return json(route, 200, pendingChoicePage([PENDING_CHOICE]));
        if (scope.section === "deliveries") return json(route, 200, deliveryPage([OUTSTANDING_DELIVERY, ACKNOWLEDGED_DELIVERY]));
        if (scope.section === "cash") return json(route, 200, envelope({ ok: true, cash: [], nextCursor: null }));
        if (scope.section === "routes") return json(route, 200, routeEffectsPage([ROUTE_EFFECT]));
        if (scope.section === undefined) return json(route, 200, chroniclePage([LINKED_SAVED.choice]));
        assert.equal(scope.section, "linked");
        if (scope.delivery === ACKNOWLEDGED_DELIVERY.deliveryId) return json(route, 200, linkedChoicePage([]));
        assert.equal(scope.delivery, OUTSTANDING_DELIVERY.deliveryId);
        attempts += 1;
        if (attempts === 1) return json(route, 503, failed());
        return json(route, 200, linkedChoicePage([LINKED_PENDING, LINKED_SAVED]));
      },
    });
    try {
      const { page } = run;
      await state(page, "ready");
      const { opener, drawer, history } = await openStoryHistory(run);
      const pending = pendingStoryRegion(drawer);
      await pending.getByRole("button", { name: "Show pending choices", exact: true }).press("Enter");
      await pending.getByRole("heading", { name: PENDING_CHOICE.title }).waitFor();
      await history.getByRole("button", { name: "Show history", exact: true }).press("Enter");
      await history.getByRole("heading", { name: CHOICE.presentation.sceneTitle }).waitFor();
      const deliveries = drawer.getByRole("region", { name: "Story delivery history", exact: true });
      await deliveries.getByRole("button", { name: "Show deliveries", exact: true }).press("Enter");
      const entry = deliveries.getByRole("heading", { name: OUTSTANDING_DELIVERY.title, exact: true }).locator("..");
      await entry.getByText("Awaiting acknowledgement", { exact: true }).waitFor();
      const posted = entry.getByRole("region", { name: "Posted cash activity", exact: true });
      await posted.getByRole("button", { name: "Show posted cash activity", exact: true }).press("Enter");
      await posted.getByText("No posted cash activity was recorded for this delivery.", { exact: true }).waitFor();
      const routes = routeEffectsFor(deliveries, OUTSTANDING_DELIVERY);
      await routes.getByRole("button", { name: "Show class route effects", exact: true }).press("Enter");
      await routes.getByText("Still in effect at last check", { exact: true }).waitFor();
      assert.equal(reads.filter(({ section }) => section === "linked").length, 0);

      const linked = linkedChoicesFor(deliveries, OUTSTANDING_DELIVERY);
      const show = linked.getByRole("button", { name: "Show related Story choices", exact: true });
      assert.equal(await show.getAttribute("aria-expanded"), "false");
      await show.press("Enter");
      await linked.getByRole("alert").getByText(/Related Story choices could not load/).waitFor();
      const empty = "No related choices to show for this delivery.";
      assert.equal(await linked.getByText(empty, { exact: true }).count(), 0);
      await linked.getByRole("button", { name: "Retry related choices", exact: true }).press("Enter");
      const pendingRow = linked.getByRole("heading", { name: LINKED_PENDING.title, level: 5, exact: true }).locator("..");
      await pendingRow.getByText("Awaiting first choice", { exact: true }).waitFor();
      await assertVisibleFocus(linked.getByRole("button", { name: "Refresh related choices", exact: true }));
      for (const [label, value] of [["Deadline", LINKED_PENDING.deadlineAt], ["Available until", LINKED_PENDING.expiresAt]]) {
        const line = pendingRow.locator("p").filter({ hasText: new RegExp(`^${label} .+UTC$`, "u") });
        assert.equal(await line.locator("time").getAttribute("datetime"), value);
      }
      const saved = linked.getByRole("heading", { name: LINKED_SAVED.choice.presentation.sceneTitle, level: 5, exact: true }).locator("..");
      await saved.getByText("Recorded choice Improve cross-market coordination", { exact: true }).waitFor();
      await saved.getByText("Revision requested", { exact: true }).waitFor();
      await saved.getByText(`Saved explanation ${LINKED_SAVED.choice.explanation}`, { exact: true }).waitFor();
      await saved.getByText(`Review feedback ${LINKED_SAVED.choice.feedback}`, { exact: true }).waitFor();
      assert.equal(await saved.getByText(/Deadline|Available until/u).count(), 0);
      assert.equal(await linked.getByRole("button").count(), 2);
      assert.equal(await linked.getByRole("link").count(), 0);
      assert.doesNotMatch(await linked.innerHTML(), /scl_|ndl_|contract\.meridian\.|private_option_key|A newly authored scene title/u);
      assert.equal(await drawer.locator(".admin-dialog__body").evaluate((node) => node.scrollWidth === node.clientWidth), true);
      await linked.getByRole("button", { name: "Hide related Story choices", exact: true }).evaluate((node) => node.scrollIntoView({ block: "start" }));
      await shot(page, `story-linked-pending-${viewport.width}x${viewport.height}`);
      await saved.evaluate((node) => node.scrollIntoView({ block: "start" }));
      await shot(page, `story-linked-saved-${viewport.width}x${viewport.height}`);

      const other = linkedChoicesFor(deliveries, ACKNOWLEDGED_DELIVERY);
      await other.getByRole("button", { name: "Show related Story choices", exact: true }).press("Enter");
      await other.getByText(empty, { exact: true }).waitFor();
      assert.deepEqual(reads.map(({ section }) => section), ["pending", undefined, "deliveries", "cash", "routes", "linked", "linked", "linked"]);
      assert.deepEqual(reads.filter(({ section }) => section === "linked"), [
        OUTSTANDING_DELIVERY.deliveryId, OUTSTANDING_DELIVERY.deliveryId, ACKNOWLEDGED_DELIVERY.deliveryId,
      ].map((delivery) => ({ gameId: GAME, playerRef: CHRONICLE_PLAYER, cursor: null, section: "linked", delivery })));
      await entry.getByText("Awaiting acknowledgement", { exact: true }).waitFor();
      await pending.getByRole("heading", { name: PENDING_CHOICE.title }).waitFor();
      await history.getByRole("heading", { name: CHOICE.presentation.sceneTitle }).waitFor();
      await routes.getByText("Still in effect at last check", { exact: true }).waitFor();
      await posted.getByText("No posted cash activity was recorded for this delivery.", { exact: true }).waitFor();
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await assertVisibleFocus(opener);
      assert.ok(run.calls.every(({ method }) => method === "GET"));
      results.push({ viewport, linkedReads: 3, writes: 0 });
    } finally {
      await run.context.close();
    }
  }
  checks.push("linked-story-choices-scoped-pending-recorded-wording-and-retry");
  return results;
}

async function verifyLinkedStoryChoiceRetirement(browser, fixture) {
  let hold;
  const reads = [];
  const legacy = { ...LINKED_SAVED, choice: { ...LINKED_SAVED.choice, presentation: null } };
  const secondClassDelivery = { ...ACKNOWLEDGED_DELIVERY, deliveryId: `ndl_${"d".repeat(32)}`, title: "Second class briefing" };
  const run = await runtime(browser, fixture, "ready", { width: 320, height: 568 }, {
    twoClasses: true,
    async chronicle(route, scope) {
      const original = scope.gameId === GAME && scope.playerRef === CHRONICLE_PLAYER;
      const delivery = scope.gameId === SECOND_GAME ? secondClassDelivery : original ? OUTSTANDING_DELIVERY : ACKNOWLEDGED_DELIVERY;
      if (scope.section === "deliveries") return json(route, 200, deliveryPage([delivery]));
      assert.equal(scope.section, "linked");
      assert.equal(scope.delivery, delivery.deliveryId);
      reads.push([scope.gameId, scope.playerRef, scope.delivery]);
      if (!original) return json(route, 200, linkedChoicePage([legacy]));
      const gate = hold;
      gate.started.resolve();
      await gate.release.promise;
      try {
        await json(route, 200, linkedChoicePage([LINKED_PENDING]));
      } catch (error) {
        if (!/closed|cancel|interception/i.test(error.message)) throw error;
      } finally {
        gate.retired.resolve();
      }
    },
  });
  try {
    const { page } = run;
    await state(page, "ready");
    async function openLinked(index, delivery) {
      const { drawer } = await openStoryHistory(run, index);
      const deliveries = drawer.getByRole("region", { name: "Story delivery history", exact: true });
      await deliveries.getByRole("button", { name: "Show deliveries", exact: true }).press("Enter");
      const linked = linkedChoicesFor(deliveries, delivery);
      await linked.getByRole("button", { name: "Show related Story choices", exact: true }).press("Enter");
      return { drawer, linked };
    }
    for (const nextScope of ["player", "class"]) {
      hold = { started: Promise.withResolvers(), release: Promise.withResolvers(), retired: Promise.withResolvers() };
      const old = await openLinked(0, OUTSTANDING_DELIVERY);
      await hold.started.promise;
      await old.linked.getByText("Loading related Story choices…", { exact: true }).waitFor();
      const cancelled = page.waitForEvent("requestfailed", (request) => request.url().includes("section=linked"));
      if (nextScope === "player") {
        await page.keyboard.press("Escape");
        await old.drawer.waitFor({ state: "hidden" });
      } else {
        await page.goto(`${fixture.origin}/admin/v2.html?game=${SECOND_GAME}#players`);
        await state(page, "ready");
      }
      assert.equal((await cancelled).failure().errorText, "net::ERR_ABORTED");
      const current = nextScope === "player" ? await openLinked(1, ACKNOWLEDGED_DELIVERY) : await openLinked(0, secondClassDelivery);
      await current.linked.getByText("Original wording unavailable", { exact: true }).waitFor();
      hold.release.resolve();
      await hold.retired.promise;
      assert.equal(await current.linked.getByRole("listitem").count(), 1);
      assert.equal(await current.linked.getByText("Awaiting first choice", { exact: true }).count(), 0);
      await page.keyboard.press("Escape");
      await current.drawer.waitFor({ state: "hidden" });
    }
    assert.deepEqual(reads, [
      [GAME, CHRONICLE_PLAYER, OUTSTANDING_DELIVERY.deliveryId],
      [GAME, CHRONICLE_SECOND_PLAYER, ACKNOWLEDGED_DELIVERY.deliveryId],
      [GAME, CHRONICLE_PLAYER, OUTSTANDING_DELIVERY.deliveryId],
      [SECOND_GAME, CHRONICLE_OTHER_CLASS, secondClassDelivery.deliveryId],
    ]);
    assert.ok(run.calls.every(({ method }) => method === "GET"));
  } finally {
    hold?.release.resolve();
    await run.context.close();
  }
  checks.push("linked-story-choices-retire-on-player-and-class-change");
}

const FX_QUEUED = {
  receiptId: `fxs_${"1".repeat(32)}`, authorizedAt: "2026-12-10T08:02:03.000007Z", eligibleAt: "2026-12-10T08:02:03.000006Z",
  currencyCodes: ["NRC", "YRC"], fixing: null,
};
const FX_OLDER = {
  receiptId: `fxs_${"2".repeat(32)}`, authorizedAt: "2026-12-07T08:02:03.000002Z", eligibleAt: "2026-12-07T08:02:03.000001Z",
  currencyCodes: ["DRV", "THD"],
  fixing: { publicId: `fxf_${"3".repeat(32)}`, effectiveAt: "2026-12-07T23:00:00.000000Z", localDate: "2026-12-08", timeZone: "Asia/Seoul" },
};
const FX_LATER_FIXING = {
  ...FX_QUEUED,
  fixing: { publicId: `fxf_${"4".repeat(32)}`, effectiveAt: "2026-12-10T23:00:00.000000Z", localDate: "2026-12-11", timeZone: "Asia/Seoul" },
};
const fxEffectsPage = (fx, nextCursor = null) => envelope({ ok: true, fx, nextCursor });

async function verifyStoryFxEffects(browser, fixture) {
  const results = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const reads = [];
    let firstPageReads = 0;
    const run = await runtime(browser, fixture, "ready", viewport, {
      chronicle(route, scope) {
        if (scope.section === "deliveries") return json(route, 200, deliveryPage([OUTSTANDING_DELIVERY, ACKNOWLEDGED_DELIVERY]));
        assert.equal(scope.section, "fx");
        reads.push(scope);
        if (scope.delivery === ACKNOWLEDGED_DELIVERY.deliveryId) return json(route, 200, fxEffectsPage([]));
        assert.equal(scope.delivery, OUTSTANDING_DELIVERY.deliveryId);
        if (scope.cursor) {
          assert.equal(scope.cursor, "older-fx");
          return json(route, 200, fxEffectsPage([FX_OLDER]));
        }
        firstPageReads += 1;
        if (firstPageReads === 1) return json(route, 503, failed());
        return json(route, 200, fxEffectsPage([firstPageReads === 2 ? FX_QUEUED : FX_LATER_FIXING], "older-fx"));
      },
    });
    try {
      const { page } = run;
      await state(page, "ready");
      const { opener, drawer, history } = await openStoryHistory(run);
      const deliveries = drawer.getByRole("region", { name: "Story delivery history", exact: true });
      await deliveries.getByRole("button", { name: "Show deliveries", exact: true }).press("Enter");
      await deliveries.getByText("Awaiting acknowledgement", { exact: true }).waitFor();
      const fx = deliveryDetailFor(deliveries, OUTSTANDING_DELIVERY, "Class FX effects");
      const show = fx.getByRole("button", { name: "Show class FX effects", exact: true });
      assert.equal(await show.getAttribute("aria-expanded"), "false");
      assert.equal(reads.length, 0);
      await show.press("Enter");
      await fx.getByRole("alert").getByText(/Class FX effects could not load/).waitFor();
      const empty = "No class FX effects were recorded for this delivery.";
      assert.equal(await fx.getByText(empty, { exact: true }).count(), 0);
      await fx.getByRole("button", { name: "Retry FX effects", exact: true }).press("Enter");
      const queueHeading = fx.getByRole("heading", { name: "Queued for an eligible FX fixing", exact: true });
      await queueHeading.waitFor();
      await assertVisibleFocus(queueHeading);
      const queued = queueHeading.locator("..");
      await queued.getByText("Currencies NRC, YRC", { exact: true }).waitFor();
      for (const [label, value] of [["Authorized", FX_QUEUED.authorizedAt], ["Eligible from", FX_QUEUED.eligibleAt]]) {
        const line = queued.getByText(`${label} ${value.slice(0, 10)} ${value.slice(11, -1)} UTC`, { exact: true });
        assert.equal(await line.locator("time").getAttribute("datetime"), value);
      }
      assert.equal(await queued.getByText(/^Fixing date/u).count(), 0);
      assert.equal(await drawer.locator(".admin-dialog__body").evaluate((node) => node.scrollWidth === node.clientWidth), true);
      await shot(page, `story-fx-queued-${viewport.width}x${viewport.height}`);

      const olderButton = fx.getByRole("button", { name: "Load older FX effects", exact: true });
      await olderButton.press("Enter");
      const oldest = fx.getByRole("listitem").last();
      const olderHeading = oldest.getByRole("heading", { name: "Included in the class FX fixing", exact: true });
      await olderHeading.waitFor();
      await assertVisibleFocus(olderHeading);
      const historicDate = oldest.getByText("Fixing date 2026-12-08 · Asia/Seoul", { exact: true });
      const historicInstant = oldest.getByText("Fixing effective 2026-12-07 23:00:00.000000 UTC", { exact: true });
      assert.equal(await historicDate.locator("time").getAttribute("datetime"), FX_OLDER.fixing.localDate);
      assert.equal(await historicInstant.locator("time").getAttribute("datetime"), FX_OLDER.fixing.effectiveAt);
      await shot(page, `story-fx-included-${viewport.width}x${viewport.height}`);

      await fx.getByRole("button", { name: "Refresh FX effects", exact: true }).press("Enter");
      const latest = fx.getByRole("listitem").first();
      await latest.getByText("Fixing date 2026-12-11 · Asia/Seoul", { exact: true }).waitFor();
      assert.equal(await queueHeading.count(), 0);
      await olderButton.press("Enter");
      await historicDate.waitFor();
      await historicInstant.waitFor();
      assert.equal(await fx.getByRole("heading", { name: "Included in the class FX fixing", exact: true }).count(), 2);
      assert.doesNotMatch(await fx.innerHTML(), /\b(?:fxs|fxf|ndl)_|current fixing|expired|your rate|benefit/iu);

      const other = deliveryDetailFor(deliveries, ACKNOWLEDGED_DELIVERY, "Class FX effects");
      await other.getByRole("button", { name: "Show class FX effects", exact: true }).press("Enter");
      await other.getByText(empty, { exact: true }).waitFor();
      await deliveries.getByText("Awaiting acknowledgement", { exact: true }).waitFor();
      await history.getByRole("button", { name: "Show history", exact: true }).waitFor();
      for (const section of ["Related Story choices", "Posted cash activity", "Class route effects"]) {
        assert.equal(await deliveryDetailFor(deliveries, OUTSTANDING_DELIVERY, section).getByRole("button").count(), 1);
      }
      assert.deepEqual(reads, [
        [OUTSTANDING_DELIVERY, null], [OUTSTANDING_DELIVERY, null], [OUTSTANDING_DELIVERY, "older-fx"],
        [OUTSTANDING_DELIVERY, null], [OUTSTANDING_DELIVERY, "older-fx"], [ACKNOWLEDGED_DELIVERY, null],
      ].map(([delivery, cursor]) => ({ gameId: GAME, playerRef: CHRONICLE_PLAYER, section: "fx", delivery: delivery.deliveryId, cursor })));
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await assertVisibleFocus(opener);
      assert.ok(run.calls.every(({ method }) => method === "GET"));
      results.push({ viewport, fxReads: reads.length, writes: 0 });
    } finally {
      await run.context.close();
    }
  }
  checks.push("story-fx-scoped-queue-fixing-history-paging-and-retry");
  return results;
}

const LOCATION_EFFECT = {
  receiptId: `wlc_${"1".repeat(32)}`,
  locationId: "loc_meridian_supply_exchange_1",
  locationName: "Meridian Maritime Supply Exchange and Regional Distribution Centre · 메리디언 해양 공급 거래소 및 국제 공동 물류 센터",
  appliedAvailability: "shortage", appliedAt: "2026-12-10T08:02:03.000009Z", effectState: "current",
};
const LOCATION_OLDER = {
  receiptId: `wlc_${"2".repeat(32)}`,
  locationId: "loc_meridian_crossing_1",
  locationName: "Meridian Port Crossing and Coastal Market · 메리디언 항만 국경 교차로와 해안 시장",
  appliedAvailability: "conflict", appliedAt: "2026-12-10T08:02:03.000008Z", effectState: "unknown",
};
const LOCATION_UNNAMED = {
  receiptId: `wlc_${"3".repeat(32)}`, locationId: "loc_meridian_junction_1", locationName: null,
  appliedAvailability: "closed", appliedAt: "2026-12-10T08:02:03.000007Z", effectState: "superseded",
};
const locationEffectsPage = (locations, nextCursor = null) => envelope({ ok: true, locations, nextCursor });

async function verifyStoryLocationEffects(browser, fixture) {
  const results = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const reads = [];
    let primaryReads = 0;
    let emptyReads = 0;
    const run = await runtime(browser, fixture, "ready", viewport, {
      chronicle(route, scope) {
        if (scope.section === "deliveries") return json(route, 200, deliveryPage([OUTSTANDING_DELIVERY, ACKNOWLEDGED_DELIVERY]));
        assert.equal(scope.section, "locations");
        reads.push(scope);
        if (scope.delivery === ACKNOWLEDGED_DELIVERY.deliveryId) {
          return ++emptyReads === 1 ? json(route, 200, locationEffectsPage([])) : json(route, 503, failed());
        }
        assert.equal(scope.delivery, OUTSTANDING_DELIVERY.deliveryId);
        if (scope.cursor) {
          assert.equal(scope.cursor, "older-locations");
          return json(route, 200, locationEffectsPage([LOCATION_OLDER, LOCATION_UNNAMED]));
        }
        primaryReads += 1;
        if ([1, 3].includes(primaryReads)) return json(route, 503, failed());
        const effectState = primaryReads === 2 ? "current" : "superseded";
        return json(route, 200, locationEffectsPage([{ ...LOCATION_EFFECT, effectState }], "older-locations"));
      },
    });
    try {
      const { page } = run;
      await state(page, "ready");
      const { opener, drawer, history } = await openStoryHistory(run);
      const deliveries = drawer.getByRole("region", { name: "Story delivery history", exact: true });
      await deliveries.getByRole("button", { name: "Show deliveries", exact: true }).press("Enter");
      await deliveries.getByText("Awaiting acknowledgement", { exact: true }).waitFor();
      const detail = deliveryDetailFor(deliveries, OUTSTANDING_DELIVERY, "Class location effects");
      const show = detail.getByRole("button", { name: "Show class location effects", exact: true });
      assert.equal(await show.getAttribute("aria-expanded"), "false");
      assert.equal(reads.length, 0);
      await show.press("Enter");
      await detail.getByRole("alert").getByText(/Class location effects could not load/).waitFor();
      const empty = "No class location effects were recorded for this delivery.";
      assert.equal(await detail.getByText(empty, { exact: true }).count(), 0);
      const retry = detail.getByRole("button", { name: "Retry location effects", exact: true });
      await retry.press("Enter");
      const firstHeading = detail.getByRole("heading", { name: LOCATION_EFFECT.locationName, exact: true });
      await firstHeading.waitFor();
      await assertVisibleFocus(firstHeading);
      const firstEntry = firstHeading.locator("..");
      await firstEntry.getByText("Still in effect at last check", { exact: true }).waitFor();
      await firstEntry.getByText("Recorded availability · Shortage", { exact: true }).waitFor();
      const applied = firstEntry.getByText("Applied 2026-12-10 08:02:03.000009 UTC", { exact: true });
      assert.equal(await applied.locator("time").getAttribute("datetime"), LOCATION_EFFECT.appliedAt);
      assert.equal(await drawer.locator(".admin-dialog__body").evaluate((node) => node.scrollWidth === node.clientWidth), true);
      await shot(page, `story-locations-recorded-${viewport.width}x${viewport.height}`);

      const older = detail.getByRole("button", { name: "Load older location effects", exact: true });
      await older.press("Enter");
      const olderHeading = detail.getByRole("heading", { name: LOCATION_OLDER.locationName, exact: true });
      await olderHeading.waitFor();
      await assertVisibleFocus(olderHeading);
      const olderEntry = olderHeading.locator("..");
      await olderEntry.getByText("Current state unavailable", { exact: true }).waitFor();
      await olderEntry.getByText("Recorded availability · Conflict", { exact: true }).waitFor();
      const olderApplied = olderEntry.getByText("Applied 2026-12-10 08:02:03.000008 UTC", { exact: true });
      assert.equal(await olderApplied.locator("time").getAttribute("datetime"), LOCATION_OLDER.appliedAt);
      const unnamed = detail.getByRole("heading", { name: "Location name unavailable", exact: true }).locator("..");
      await unnamed.getByText("Recorded availability · Closed", { exact: true }).waitFor();
      assert.equal(await older.count(), 0);
      await shot(page, `story-locations-history-${viewport.width}x${viewport.height}`);

      await detail.getByRole("button", { name: "Refresh location effects", exact: true }).press("Enter");
      await detail.getByRole("alert").getByText("Class location effects could not refresh. Status reflects the last successful check.", { exact: true }).waitFor();
      await firstEntry.getByText("Still in effect at last check", { exact: true }).waitFor();
      await olderHeading.waitFor();
      const refreshRetry = detail.getByRole("button", { name: "Retry location refresh", exact: true });
      await assertVisibleFocus(refreshRetry);
      await refreshRetry.press("Enter");
      await firstEntry.getByText("Superseded at last check", { exact: true }).waitFor();
      await firstEntry.getByText("Recorded availability · Shortage", { exact: true }).waitFor();
      await applied.waitFor();
      assert.equal(await olderHeading.count(), 0);
      await older.press("Enter");
      await olderHeading.waitFor();
      await detail.getByRole("button", { name: "Hide class location effects", exact: true }).press("Enter");
      await show.press("Enter");
      await firstEntry.getByText("Superseded at last check", { exact: true }).waitFor();
      assert.equal(await olderHeading.count(), 0);
      assert.doesNotMatch(await detail.innerHTML(), /\b(?:wlc|loc|ndl)_|travel|price|per player/iu);

      const other = deliveryDetailFor(deliveries, ACKNOWLEDGED_DELIVERY, "Class location effects");
      await other.getByRole("button", { name: "Show class location effects", exact: true }).press("Enter");
      await other.getByText(empty, { exact: true }).waitFor();
      await other.getByRole("button", { name: "Refresh location effects", exact: true }).press("Enter");
      await other.getByRole("alert").getByText(/The last check found no recorded effects/).waitFor();
      await deliveries.getByText("Awaiting acknowledgement", { exact: true }).waitFor();
      await history.getByRole("button", { name: "Show history", exact: true }).waitFor();
      for (const section of ["Related Story choices", "Posted cash activity", "Class route effects", "Class FX effects"]) {
        assert.equal(await deliveryDetailFor(deliveries, OUTSTANDING_DELIVERY, section).getByRole("button").count(), 1);
      }
      assert.deepEqual(reads, [
        null, null, "older-locations", null, null, "older-locations", null, null, null,
      ].map((cursor, index) => ({
        gameId: GAME, playerRef: CHRONICLE_PLAYER, section: "locations",
        delivery: (index < 7 ? OUTSTANDING_DELIVERY : ACKNOWLEDGED_DELIVERY).deliveryId, cursor,
      })));
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await assertVisibleFocus(opener);
      assert.ok(run.calls.every(({ method }) => method === "GET"));
      results.push({ viewport, locationReads: reads.length, writes: 0 });
    } finally {
      await run.context.close();
    }
  }
  checks.push("story-location-scoped-history-and-current-state-recovery");
  return results;
}

const MARKET_BULLETIN = {
  receiptId: `mnb_${"1".repeat(64)}`,
  headline: "Meridian Maritime Supply Exchange and Regional Distribution Centre · 메리디언 해양 공급 거래소",
  explanation: "Port officials posted the public cargo schedule. <em>Open hours</em> follow the published timetable.",
  postedAt: "2026-12-10T08:02:03.000009Z",
};
const MARKET_BULLETIN_OLDER = {
  receiptId: `mnb_${"2".repeat(64)}`, headline: "Meridian Exchange Bulletin",
  explanation: "The exchange announced its public schedule.", postedAt: "2026-12-10T08:02:03.000008Z",
};
const bulletinPage = (bulletins, nextCursor = null) => envelope({ ok: true, bulletins, nextCursor });

async function verifyStoryMarketBulletins(browser, fixture) {
  const results = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    const reads = [];
    let firstReads = 0;
    let olderReads = 0;
    const cursor = "b".repeat(188);
    const run = await runtime(browser, fixture, "ready", viewport, {
      chronicle(route, scope) {
        if (scope.section === "deliveries") return json(route, 200, deliveryPage([OUTSTANDING_DELIVERY, ACKNOWLEDGED_DELIVERY]));
        assert.equal(scope.section, "bulletins");
        reads.push(scope);
        if (scope.delivery === ACKNOWLEDGED_DELIVERY.deliveryId) return json(route, 200, bulletinPage([]));
        assert.equal(scope.delivery, OUTSTANDING_DELIVERY.deliveryId);
        if (scope.cursor) {
          assert.equal(scope.cursor, cursor);
          return ++olderReads === 1 ? json(route, 503, failed()) : json(route, 200, bulletinPage([MARKET_BULLETIN_OLDER]));
        }
        return ++firstReads === 1 ? json(route, 503, failed()) : json(route, 200, bulletinPage([MARKET_BULLETIN], cursor));
      },
    });
    try {
      const { page } = run;
      await state(page, "ready");
      const { opener, drawer } = await openStoryHistory(run);
      const deliveries = drawer.getByRole("region", { name: "Story delivery history", exact: true });
      await deliveries.getByRole("button", { name: "Show deliveries", exact: true }).press("Enter");
      await deliveries.getByText("Awaiting acknowledgement", { exact: true }).waitFor();
      const detail = deliveryDetailFor(deliveries, OUTSTANDING_DELIVERY, "Market bulletins");
      assert.equal(reads.length, 0);
      await detail.getByRole("button", { name: "Show Market bulletins", exact: true }).press("Enter");
      await detail.getByRole("alert").getByText(/Market bulletins couldn’t load/).waitFor();
      const empty = "No public Market bulletins to show for this delivery.";
      assert.equal(await detail.getByText(empty, { exact: true }).count(), 0);
      await detail.getByRole("button", { name: "Retry Market bulletins", exact: true }).press("Enter");
      const firstHeading = detail.getByRole("heading", { name: MARKET_BULLETIN.headline, exact: true });
      await firstHeading.waitFor();
      await assertVisibleFocus(firstHeading);
      await detail.getByText(MARKET_BULLETIN.explanation, { exact: true }).waitFor();
      assert.equal(await detail.locator("em").count(), 0);
      const posted = detail.getByText("Posted 2026-12-10 08:02:03.000009 UTC", { exact: true });
      assert.equal(await posted.locator("time").getAttribute("datetime"), MARKET_BULLETIN.postedAt);
      assert.equal(await drawer.locator(".admin-dialog__body").evaluate((node) => node.scrollWidth === node.clientWidth), true);
      await shot(page, `story-market-bulletin-${viewport.width}x${viewport.height}`);

      await detail.getByRole("button", { name: "Load older bulletins", exact: true }).press("Enter");
      await detail.getByRole("alert").getByText(/Market bulletins couldn’t load/).waitFor();
      await firstHeading.waitFor();
      await detail.getByRole("button", { name: "Retry Market bulletins", exact: true }).press("Enter");
      const older = detail.getByRole("heading", { name: MARKET_BULLETIN_OLDER.headline, exact: true });
      await older.waitFor();
      await assertVisibleFocus(older);

      const other = deliveryDetailFor(deliveries, ACKNOWLEDGED_DELIVERY, "Market bulletins");
      await other.getByRole("button", { name: "Show Market bulletins", exact: true }).press("Enter");
      await other.getByText(empty, { exact: true }).waitFor();
      for (const section of ["Related Story choices", "Posted cash activity", "Class route effects", "Class FX effects", "Class location effects"]) {
        assert.equal(await deliveryDetailFor(deliveries, OUTSTANDING_DELIVERY, section).getByRole("button").count(), 1);
      }
      assert.deepEqual(reads, [null, null, cursor, cursor, null].map((value, index) => ({
        gameId: GAME, playerRef: CHRONICLE_PLAYER, section: "bulletins",
        delivery: (index < 4 ? OUTSTANDING_DELIVERY : ACKNOWLEDGED_DELIVERY).deliveryId, cursor: value,
      })));
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await assertVisibleFocus(opener);
      assert.ok(run.calls.every(({ method }) => method === "GET"));
      results.push({ viewport, bulletinReads: reads.length, writes: 0 });
    } finally {
      await run.context.close();
    }
  }
  checks.push("story-market-bulletin-scoped-publication-history");
  return results;
}

const fixture = await startAdminV2FixtureServer({ repositoryRoot: STATIC_ROOT });
const browser = await chromium.launch({ headless: true });
let layouts, noticeWorkspace, creationDetail, compactPlayerDetail, webkitPlayerDetail, metadataReadback, storyHistory, storyDeliveries, postedStoryCash, storyRouteEffects, pendingStoryChoices, linkedStoryChoices, storyFxEffects, storyLocationEffects, storyMarketBulletins;
try {
  layouts = await responsive(browser, fixture);
  noticeWorkspace = await verifyFilteredSelectionDuringNotice(browser, fixture);
  await cardinality(browser, fixture);
  await mutations(browser, fixture);
  await verifyPlayerSignInReview({ browser, fixture, runtime, state, shot, assertVisibleFocus, safeDom });
  checks.push("sign-in-scope-cancel-decline-and-lost-confirmation");
  creationDetail = await verifyCompactCreationDetail(browser, fixture);
  compactPlayerDetail = await verifyCompactPlayerDetail({ browser, fixture, runtime, state, shot, assertVisibleFocus, safeDom });
  checks.push("compact-player-identity-touch-and-keyboard-return");
  if (process.argv.includes("--with-webkit-player-detail")) {
    webkitPlayerDetail = await verifyWebKitPlayerDetail({
      webkit, fixture, runtime, state, assertVisibleFocus, safeDom,
      saveFrame(name, data) {
        const file = path.join(EVIDENCE, `players-webkit-${name}.jpg`);
        writeFileSync(file, data);
        screenshots.push(path.relative(ROOT, file));
      },
    });
    checks.push("webkit-compact-player-identity-and-keyboard-return");
  }
  metadataReadback = await verifySelectedPlayerDuringMetadataRefresh(browser, fixture);
  await lifecycle(browser, fixture);
  storyHistory = await verifyStoryHistory(browser, fixture);
  await verifyStoryHistoryIsolation(browser, fixture);
  storyDeliveries = await verifyStoryDeliveryHistory(browser, fixture);
  await verifyStoryDeliveryFilterRetirement(browser, fixture);
  postedStoryCash = await verifyPostedStoryCash(browser, fixture);
  storyRouteEffects = await verifyStoryRouteEffects(browser, fixture);
  await verifyClassEffectRetirement(browser, fixture, {
    section: "routes", title: "Class route effects", pageFor: routeEffectsPage, effect: ROUTE_EFFECT,
  });
  pendingStoryChoices = await verifyPendingStoryChoices(browser, fixture);
  await verifyPendingStoryChoiceRetirement(browser, fixture);
  linkedStoryChoices = await verifyLinkedStoryChoices(browser, fixture);
  await verifyLinkedStoryChoiceRetirement(browser, fixture);
  storyFxEffects = await verifyStoryFxEffects(browser, fixture);
  await verifyClassEffectRetirement(browser, fixture, {
    section: "fx", title: "Class FX effects", pageFor: fxEffectsPage, effect: FX_QUEUED,
  });
  storyLocationEffects = await verifyStoryLocationEffects(browser, fixture);
  await verifyClassEffectRetirement(browser, fixture, {
    section: "locations", title: "Class location effects", pageFor: locationEffectsPage, effect: LOCATION_EFFECT,
  });
  storyMarketBulletins = await verifyStoryMarketBulletins(browser, fixture);
  await verifyClassEffectRetirement(browser, fixture, {
    section: "bulletins", title: "Market bulletins", pageFor: bulletinPage, effect: MARKET_BULLETIN,
    controlTitle: "Market bulletins", empty: "No public Market bulletins to show for this delivery.",
  });
} finally {
  await browser.close();
  await fixture.close();
}
writeFileSync(RESULT, `${JSON.stringify({ generatedAt: new Date().toISOString(), passed: true, checks, layouts, noticeWorkspace, creationDetail, compactPlayerDetail, webkitPlayerDetail, metadataReadback, storyHistory, storyDeliveries, postedStoryCash, storyRouteEffects, pendingStoryChoices, linkedStoryChoices, storyFxEffects, storyLocationEffects, storyMarketBulletins, screenshots }, null, 2)}\n`);
process.stdout.write(`Admin v2 Players browser smoke passed ${checks.length} groups.\n`);
