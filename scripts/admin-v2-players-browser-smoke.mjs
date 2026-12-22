import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import {
  ADMIN_V2_FIXTURE_CSRF,
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_FIXTURE_LONG_GAME_NAME,
  ADMIN_V2_FIXTURE_PERMISSIONS,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STATIC_ROOT = path.resolve(ROOT, process.env.ADMIN_V2_STATIC_ROOT || ".");
const EVIDENCE = path.resolve(process.env.ADMIN_V2_EVIDENCE_DIR || path.join(ROOT, "docs/operations/evidence/admin-ui-v2-players"));
const RESULT = path.join(EVIDENCE, "admin-v2-players-browser-results.json");
const GAME = ADMIN_V2_FIXTURE_GAME_ID;
const PLAYERS = `/games/${GAME}/players`;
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

function assertMutation(request) {
  const h = request.headers();
  assert.equal(h.authorization || "", "");
  assert.match(h.apikey || "", /^sb_publishable_/);
  assert.equal(h["x-econovaria-device-id"], DEVICE);
  assert.equal(h["x-econovaria-game-id"], GAME);
  assert.equal(h["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
  assert.match(h["idempotency-key"] || "", /^admin\.players\./);
}

async function runtime(browser, fixture, scenario = "ready", viewport = { width: 1280, height: 720 }, permission = true) {
  const context = await browser.newContext({ viewport, colorScheme: "dark", reducedMotion: "reduce" });
  const session = createAdminV2FixtureSession("ready");
  const storedSession = permission
    ? session
    : {
        ...session,
        permissions: session.permissions.filter((value) => value !== "players.manage"),
      };
  const roster = rosterFor(scenario);
  const calls = [];
  let reads = 0;
  const denial = Promise.withResolvers();
  await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin, sameSite: "Lax" }]);
  await context.addInitScript(({ session, device }) => {
    sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
    localStorage.setItem("econovaria.device.v1", device);
  }, { session: storedSession, device: DEVICE });
  await context.route("**/functions/v1/web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const upstream = upstreamPath(request.url());
    if (!permission && upstream === "/session/bootstrap") {
      await json(route, 200, envelope({
        admin: session.user, activeGame: session.activeGameSessions[0], games: session.activeGameSessions,
        permissions: ADMIN_V2_FIXTURE_PERMISSIONS.filter((p) => p !== "players.manage"), roles: session.roles, adminRole: session.adminRole,
      }, "permission"));
      return;
    }
    if (upstream !== PLAYERS && !upstream.startsWith(`${PLAYERS}/`)) return route.continue();
    calls.push({ method: request.method(), upstream, body: request.postData() || "" });
    if (request.method() === "GET" && upstream === PLAYERS) {
      reads += 1;
      if (scenario === "loading" && reads === 1) await new Promise((r) => setTimeout(r, 700));
      if (scenario === "failed" || (scenario === "stale" && reads > 1)) return json(route, 503, failed(), { "x-request-id": "players-failed" });
      if (scenario === "mounted-denial" && reads === 2) {
        await denial.promise;
        return json(route, 403, failed("staff_permission_denied"));
      }
      return json(route, 200, envelope({ players: roster, roster, totalPlayers: roster.length }));
    }
    assertMutation(request);
    const body = JSON.parse(request.postData() || "{}");
    if (request.method() === "POST" && upstream === `${PLAYERS}/imports/csv`) {
      assert.deepEqual(Object.keys(body), ["studentNames"]);
      const students = body.studentNames.map((displayName, index) => {
        const student = { ...player(roster.length + 10), displayName, status: "active" };
        roster.push(student);
        return {
          row: index + 1,
          displayName,
          playerIdentifier: `STU-${(index + 1).toString(16).toUpperCase().padStart(24, "A")}`,
          accessCode: (index + 1).toString(16).toUpperCase().padStart(32, "B"),
        };
      });
      return json(route, 201, envelope({ createdCount: students.length, replayed: false, credentialsAvailable: true, students }));
    }
    if (request.method() === "POST" && upstream === PLAYERS) {
      assert.deepEqual(Object.keys(body).sort(), ["accessCode", "displayName", "playerIdentifier", "rosterLabel"].sort());
      const created = { ...player(roster.length + 50), displayName: body.displayName, rosterLabel: body.rosterLabel, status: "active", countryName: "Unassigned", sessionStatus: "offline", online: false };
      roster.push(created);
      return json(route, 201, { ok: true, player: { id: created.id, displayName: created.displayName, rosterLabel: created.rosterLabel, playerIdentifier: body.playerIdentifier, status: "active" }, accessCode: { studentCode: body.accessCode, status: "active" } });
    }
    if (request.method() === "PATCH" && upstream.endsWith("/settings")) {
      assert.deepEqual(Object.keys(body), ["settings"]);
      return json(route, 200, envelope({ saved: true, settings: { settings: body.settings } }));
    }
    if (request.method() === "POST" && upstream.endsWith("/access-code/reset")) {
      assert.ok(Object.keys(body).every((key) => ["playerIdentifier", "accessCode"].includes(key)));
      return json(route, 200, { ok: true, player: { displayName: "Player", rosterLabel: "A", playerIdentifier: body.playerIdentifier || "PROTECTED", status: "active" }, accessCode: { studentCode: body.accessCode || null, status: body.accessCode ? "active" : "unchanged" } });
    }
    return json(route, 404, failed("NOT_FOUND"));
  });
  const page = await context.newPage();
  await page.goto(`${fixture.origin}/admin/v2.html?game=${GAME}#players`, { waitUntil: "domcontentloaded", timeout: 15_000 });
  return { page, context, calls, roster, releaseDenial: denial.resolve };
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

async function responsive(browser, fixture) {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 320, height: 568 }]) {
    const r = await runtime(browser, fixture, viewport.width <= 390 ? "many" : "ready", viewport);
    try {
      await state(r.page, "ready");
      const roster = r.page.getByRole("region", { name: "Player roster" });
      const first = roster.locator("tbody tr").first();
      for (const size of [100, 200]) {
        await r.page.evaluate((size) => { document.documentElement.style.fontSize = size + "%"; }, size);
        const dimensions = await roster.evaluate((region) => {
          const elements = [region, ...region.querySelectorAll(".admin-data-table__scroll, tbody tr, tbody td, tbody th")];
          return {
            page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            roster: Math.max(...elements.map((el) => el.scrollWidth - el.clientWidth)),
          };
        });
        assert.ok(dimensions.page <= 1 && dimensions.roster <= 1,
          `Horizontal overflow at ${viewport.width}px and ${size}% text: ${JSON.stringify(dimensions)}`);
        assert.equal(await first.locator("th, td").count(), 7);
        const splitLabels = await roster.locator("thead .admin-data-table__sort").evaluateAll((buttons) => {
          const range = new Range();
          return buttons.flatMap((button) => {
            const text = [...button.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
            if (!text) return [];
            return [...text.textContent.matchAll(/\S+/g)].flatMap((word) => {
              range.setStart(text, word.index);
              range.setEnd(text, word.index + word[0].length);
              return range.getClientRects().length > 1 ? [word[0]] : [];
            });
          });
        });
        assert.deepEqual(splitLabels, [], `Sort labels at ${viewport.width}px and ${size}% text`);
        const view = first.getByRole("button", { name: "View", exact: true });
        await view.scrollIntoViewIfNeeded();
        await view.focus();
        assert.equal(await view.evaluate((button) => {
          const rect = button.getBoundingClientRect();
          return button === document.activeElement
            && button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        }), true);
      }
      assert.equal(await r.page.locator(".admin-page-frame__eyebrow").textContent(), ADMIN_V2_FIXTURE_LONG_GAME_NAME);
      const sort = roster.getByRole("button", { name: "Sort by Player, ascending" });
      await sort.press("Enter");
      const sorted = roster.getByRole("button", { name: "Sort by Player, descending" });
      assert.equal(await sorted.evaluate((node) => node === document.activeElement), true);
      assert.match(await first.innerText(), /Alexandria/);
      await safeDom(r.page);
      if (viewport.width === 1280 || viewport.width === 390) {
        await shot(r.page, `zoom-${viewport.width}`);
        await r.page.evaluate(() => { document.documentElement.style.fontSize = ""; });
        await first.evaluate((row) => row.scrollIntoView({ block: "center" }));
        await shot(r.page, `ready-${viewport.width}`);
      }
    } finally { await r.context.close(); }
  }
  checks.push("responsive-desktop-tablet-mobile");
}

async function cardinality(browser, fixture) {
  for (const [scenario, expected] of [["empty", 0], ["one", 1], ["many", 48]]) {
    const r = await runtime(browser, fixture, scenario);
    try {
      await state(r.page, expected ? "ready" : "empty");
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

async function mutations(browser, fixture) {
  const r = await runtime(browser, fixture);
  try {
    await state(r.page, "ready");
    await r.page.locator(".admin-data-table__row").first().getByRole("button", { name: "View" }).click();
    const drawer = r.page.locator(".admin-players-drawer[data-open='true']");
    await drawer.waitFor();
    assert.match(await drawer.innerText(), /Player ID and Access Code are protected/);
    await drawer.getByRole("button", { name: "Edit admin metadata" }).click();
    const profile = r.page.locator(".admin-players-dialog[data-open='true']");
    await profile.getByLabel("Staff display label").fill("김하늘 — Reviewed");
    await profile.getByRole("button", { name: "Save profile" }).click();
    await profile.waitFor({ state: "hidden" });
    await state(r.page, "ready");
    assert.ok(r.calls.some((c) => c.upstream === `${PLAYERS}/${player(0).id}/settings`));

    await r.page.locator(".admin-data-table__row").first().getByRole("button", { name: "View" }).click();
    await r.page.locator(".admin-players-drawer[data-open='true']").getByRole("button", { name: "Update credentials" }).click();
    const credentials = r.page.locator(".admin-players-dialog[data-open='true']");
    assert.equal(await credentials.getByLabel("New Player ID / RFID card").inputValue(), "");
    assert.equal(await credentials.getByLabel("New Access Code").inputValue(), "");
    await credentials.getByLabel("New Access Code").fill("NEW-CODE-77");
    await credentials.getByRole("button", { name: "Update credentials" }).click();
    await credentials.waitFor({ state: "hidden" });
    assert.deepEqual(JSON.parse(r.calls.find((c) => c.upstream === `${PLAYERS}/${player(0).id}/access-code/reset`).body), { accessCode: "NEW-CODE-77" });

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

async function lifecycle(browser, fixture) {
  const loading = await runtime(browser, fixture, "loading");
  try { await state(loading.page, "initial-loading", 5_000); await state(loading.page, "ready"); } finally { await loading.context.close(); }
  const failedRun = await runtime(browser, fixture, "failed");
  try { await state(failedRun.page, "failed"); await safeDom(failedRun.page); await failedRun.page.getByRole("button", { name: "Try again" }).waitFor(); await shot(failedRun.page, "failed"); } finally { await failedRun.context.close(); }
  const stale = await runtime(browser, fixture, "stale");
  try { await state(stale.page, "ready"); await stale.page.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true }).click(); await state(stale.page, "stale"); await safeDom(stale.page); } finally { await stale.context.close(); }
  const denied = await runtime(browser, fixture, "ready", { width: 1280, height: 720 }, false);
  try {
    await denied.page.getByRole("heading", { name: "Players access restricted" }).waitFor();
    assert.equal(denied.calls.length, 0, "permission denied issued protected Players request");
  } finally { await denied.context.close(); }
  checks.push("loading-refreshing-stale-failed-retry-permission-denied");
}

async function detailDrawerReflow(browser, fixture) {
  for (const viewport of [{ width: 320, height: 568 }, { width: 768, height: 1024 }, { width: 1024, height: 540 }]) {
    const run = await runtime(browser, fixture, "many", viewport);
    try {
      const { page } = run;
      await state(page, "ready");
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await page.getByLabel("Search Players").fill("Alexandria");
      const roster = page.getByRole("region", { name: "Player roster" });
      const opener = roster.getByRole("button", { name: "View", exact: true });
      const name = await roster.locator('tbody [data-column="displayName"] strong').innerText();
      await opener.press("Enter");
      const drawer = page.getByRole("dialog", { name, exact: true });
      await drawer.waitFor();
      await drawer.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
      const body = drawer.getByRole("region", { name: "Player details", exact: true });
      assert.equal(await body.getByText(name, { exact: true }).count(), 1);
      assert.equal(await drawer.evaluate((panel) => {
        const bounds = panel.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight &&
          [panel, ...panel.querySelectorAll(".admin-dialog__header, .admin-dialog__body, .admin-dialog__footer")]
            .every((part) => part.scrollWidth <= part.clientWidth + 1) &&
          panel.querySelector(".admin-dialog__body").clientHeight >= 180;
      }), true, `Player drawer fits at ${viewport.width} × ${viewport.height}`);
      for (const label of ["Close dialog", "Edit admin metadata", "Update credentials"]) {
        const button = drawer.getByRole("button", { name: label, exact: true });
        await button.focus();
        assert.equal(await button.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return document.activeElement === node && box.left >= 0 && box.right <= innerWidth &&
            box.top >= 0 && box.bottom <= innerHeight &&
            node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        }), true, `${label} remains visible at ${viewport.width} CSS px`);
      }
      await shot(page, `detail-reflow-${viewport.width}-200`);
      const rosterLabel = player(1).rosterLabel;
      for (const action of ["Edit admin metadata", "Update credentials"]) {
        const trigger = drawer.getByRole("button", { name: action, exact: true });
        await trigger.press("Enter");
        const editor = page.locator('.admin-players-dialog[data-open="true"]');
        const target = editor.getByRole("region", { name: "Editing player", exact: true });
        assert.equal(await target.getByText(name, { exact: true }).count(), 1);
        assert.equal(await target.getByText(ADMIN_V2_FIXTURE_LONG_GAME_NAME, { exact: true }).count(), 1);
        assert.equal(await target.getByText(`Roster label: ${rosterLabel}`, { exact: true }).count(), 1);
        assert.equal(await target.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true);
        await safeDom(page);
        const cancel = editor.getByRole("button", { name: "Cancel", exact: true });
        await editor.locator(".admin-dialog__panel").evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
        assert.ok(await editor.locator(".admin-dialog__body").evaluate((node) => node.clientHeight >= 180));
        const save = editor.getByRole("button", { name: action === "Update credentials" ? action : "Save profile", exact: true });
        for (const button of [cancel, save]) {
          assert.equal(await button.evaluate((node) => {
            const box = node.getBoundingClientRect();
            return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight
              && node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
          }), true);
        }
        const playerName = target.getByText(name, { exact: true });
        assert.ok(await playerName.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return document.activeElement === node &&
            node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + 1));
        }), `Opening ${action} focuses the visible player name at ${viewport.width} CSS px`);
        if (viewport.width === 320 && action === "Update credentials") await shot(page, "credential-target-phone-200");
        await page.keyboard.press("Tab");
        const firstField = editor.getByLabel(action === "Update credentials" ? "New Player ID / RFID card" : "Staff display label");
        assert.ok(await firstField.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return document.activeElement === node &&
            node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        }), `Tab reaches the visible first field in ${action} at ${viewport.width} CSS px`);
        await cancel.press("Enter");
        await editor.waitFor({ state: "hidden" });
        assert.equal(await trigger.evaluate((node) => document.activeElement === node), true);
      }
      assert.equal(run.calls.filter(({ method }) => method !== "GET").length, 0);
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      assert.equal(await opener.evaluate((node) => document.activeElement === node), true);
    } finally { await run.context.close(); }
  }
  checks.push("player-detail-drawer-long-name-phone-tablet-short-laptop-200");
}

async function importAndReturn(browser, fixture) {
  const r = await runtime(browser, fixture, "many", { width: 390, height: 844 });
  const importedName = `김하늘 ${"IndependentClassroomEconomicsExchange".repeat(3)}`;
  const generatedId = `STU-${"A".repeat(23)}1`;
  const generatedCode = `${"B".repeat(31)}1`;
  try {
    await state(r.page, "ready");
    await r.page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    const search = r.page.getByLabel("Search Players");
    await search.fill("Alexandria");
    const roster = r.page.getByRole("region", { name: "Player roster" });
    const view = roster.getByRole("button", { name: "View", exact: true });
    await r.page.evaluate(() => document.fonts.ready.then(() => {}));
    await view.scrollIntoViewIfNeeded();
    const position = await view.evaluate((node) => node.getBoundingClientRect().top);
    await view.press("Enter");
    const detail = r.page.getByRole("dialog", { name: /Alexandria/ });
    const body = detail.getByRole("region", { name: "Player details" });
    await body.focus();
    await body.press("End");
    await r.page.waitForFunction(() => {
      const body = document.querySelector(".admin-players-drawer .admin-dialog__body");
      return body && body.scrollHeight - body.scrollTop <= body.clientHeight + 2;
    });
    await r.page.keyboard.press("Escape");
    await detail.waitFor({ state: "hidden" });
    assert.equal(await view.evaluate((node) => node === document.activeElement), true);
    assert.ok(Math.abs(await view.evaluate((node) => node.getBoundingClientRect().top) - position) <= 1);
    assert.equal(await search.inputValue(), "Alexandria");

    await r.page.getByRole("button", { name: "Import roster CSV" }).click();
    const review = r.page.getByRole("dialog", { name: "Import roster CSV" });
    await review.getByLabel("Roster CSV file").setInputFiles({
      name: "fixture-classroom.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(`Student name\n${importedName}\n`),
    });
    const confirm = review.getByRole("checkbox");
    await confirm.waitFor();
    assert.equal(r.calls.filter(({ method }) => method !== "GET").length, 0);
    await confirm.check();
    await review.getByRole("button", { name: "Create students", exact: true }).click();
    const receipt = review.getByRole("table", { name: "New student sign-in details. Keep private." });
    await receipt.getByText(generatedId, { exact: true }).waitFor();
    await receipt.getByText(generatedCode, { exact: true }).waitFor();
    assert.equal(await receipt.locator("tbody tr").count(), 1);
    assert.equal(await receipt.locator("tbody th, tbody td").count(), 4);
    assert.equal(await receipt.evaluate((node) => [node, ...node.querySelectorAll("th, td")]
      .every((part) => part.scrollWidth <= part.clientWidth + 1)), true);
    const imports = r.calls.filter(({ method, upstream }) => method === "POST" && upstream.endsWith("/imports/csv"));
    assert.deepEqual(imports.map(({ body }) => JSON.parse(body)), [{ studentNames: [importedName] }]);

    await review.getByRole("button", { name: "Close", exact: true }).click();
    await review.waitFor({ state: "hidden" });
    await state(r.page, "ready");
    assert.equal(await search.inputValue(), "Alexandria");
    await search.fill(importedName);
    await roster.getByText(importedName, { exact: true }).waitFor();
    assert.ok(!(await r.page.locator("body").innerText()).includes(generatedCode));
    assert.ok(!(await r.page.locator("body").innerText()).includes(generatedId));
    await safeDom(r.page);
  } finally { await r.context.close(); }
  checks.push("phone-filtered-detail-return-and-generated-import-receipt");
}

async function mountedDenial(browser, fixture) {
  const r = await runtime(browser, fixture, "mounted-denial");
  const drawer = r.page.locator(".admin-players-drawer");
  try {
    await state(r.page, "ready");
    await r.page.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true }).click();
    await state(r.page, "refreshing");
    await r.page.getByLabel("Search Players").fill("김하늘");
    await r.page.locator(".admin-data-table__row").first().getByRole("button", { name: "View" }).click();
    await drawer.getByText("Follow up.", { exact: true }).waitFor();
    r.releaseDenial();
    await state(r.page, "failed");
    assert.equal(await drawer.count(), 0);
    assert.equal(await r.page.locator(".admin-data-table__row").count(), 0);
    assert.equal(await r.page.getByRole("button", { name: "Add Player" }).count(), 0);
    assert.equal(await r.page.getByLabel("Search Players").count(), 0);
    assert.doesNotMatch(await r.page.locator("body").innerText(), /Follow up\.|김하늘/);
    await safeDom(r.page);
  } finally {
    r.releaseDenial();
    await r.context.close();
  }
  checks.push("mounted-resource-denial-clears-open-detail-and-roster");
}

const fixture = await startAdminV2FixtureServer({ repositoryRoot: STATIC_ROOT });
const browser = await chromium.launch({ headless: true });
try {
  await responsive(browser, fixture);
  await cardinality(browser, fixture);
  await mutations(browser, fixture);
  await lifecycle(browser, fixture);
  await mountedDenial(browser, fixture);
  await detailDrawerReflow(browser, fixture);
  await importAndReturn(browser, fixture);
} finally {
  await browser.close();
  await fixture.close();
}
writeFileSync(RESULT, `${JSON.stringify({ generatedAt: new Date().toISOString(), passed: true, checks, screenshots }, null, 2)}\n`);
process.stdout.write(`Admin v2 Players browser smoke passed ${checks.length} groups.\n`);
