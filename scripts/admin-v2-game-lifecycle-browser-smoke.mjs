import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, webkit } from "playwright";
import { ADMIN_V2_FIXTURE_GAME_ID as GAME, ADMIN_V2_FIXTURE_CSRF as CSRF,
  ADMIN_V2_FIXTURE_LONG_GAME_NAME as GAME_NAME, createAdminV2FixtureSession, startAdminV2FixtureServer } from "./admin-v2-browser-fixture-server.mjs";

const OUT = process.env.ADMIN_V2_LIFECYCLE_EVIDENCE_DIR || "/tmp/admin-v2-lifecycle-evidence";
mkdirSync(OUT, { recursive: true });
const fixture = await startAdminV2FixtureServer({ repositoryRoot: process.env.ADMIN_V2_STATIC_ROOT });
const browser = await chromium.launch({ headless: true });
const results = [];
const pickerDiagnostics = [];
const actions = { draft: ["start", "revoke_sessions"], active: ["pause", "end", "revoke_sessions"], paused: ["resume", "end", "revoke_sessions"], ended: ["archive", "revoke_sessions"], archived: [] };
const nextState = { start: "active", pause: "paused", resume: "active", end: "ended", archive: "archived" };
const json = (route, status, data) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });

async function runtime({ initial = "active", mode = "ready", onNotifications, permissions, operationalStatus, joinCodeStatus, configure, viewport = { width: 1280, height: 720 }, engine = browser } = {}) {
  const context = await engine.newContext({ viewport, reducedMotion: "reduce", colorScheme: "dark" });
  const session = createAdminV2FixtureSession("ready");
  if (permissions) session.permissions = permissions;
  await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }, { name: "admin-v2-run", value: randomUUID(), url: fixture.origin }]);
  await context.addInitScript(({ session }) => {
    sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
    localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
  }, { session });
  const page = await context.newPage(); const errors = []; const writes = []; const reads = []; let state = initial; let version = 1; let activeSessions = mode === "already-current" ? 0 : 2; let rejected = false;
  let release; const gate = new Promise((r) => { release = r; }); const applied = new Map();
  const model = () => ({
    state,
    operationalStatus: operationalStatus ?? (state === "active" ? "active" : ["ended", "archived"].includes(state) ? "archived" : "disabled"),
    version,
    joinCodeStatus: joinCodeStatus ?? (state === "draft" ? "pending" : ["ended", "archived"].includes(state) ? "revoked" : "active"),
    allowedActions: actions[state],
    activePlayerSessions: activeSessions,
    privateOwnerId: GAME,
    serverCredential: "private-lifecycle-canary",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  if (onNotifications) await page.route("**/notifications*", onNotifications);
  if (mode === "hold-dashboard") await page.route("**/games/*/dashboard*", async (route) => { await gate; return route.fallback(); });
  if (mode === "loan-notice") await page.route("**/notifications*", (route) => json(route, 200, {
    data: { implementationStatus: "available", notificationCount: 1, notifications: [{
      kind: "loan_application_review", applicationId: "lna_" + "c".repeat(32), title: "Loan application",
      message: "Review Avery Jean-Baptiste-Wojciechowski 국제 교류반’s loan application.", createdAt: "2026-08-06T08:30:00Z",
    }] },
  }));
  if (permissions) await page.route("**/functions/v1/web-session-api/proxy/session/bootstrap", (route) => json(route, 200, { data: { admin: session.user, activeGame: session.activeGameSessions[0], games: session.activeGameSessions, permissions: session.permissions, roles: session.roles, adminRole: session.adminRole } }));
  await page.route("**/functions/v1/web-session-api/proxy/games/*/**", async (route) => {
    const req = route.request(); const suffix = new URL(req.url()).pathname.split(`/games/${GAME}/`)[1];
    if (!(suffix === "lifecycle" || suffix?.startsWith("lifecycle/") || suffix === "sessions/revoke")) return route.fallback();
    if (req.method() === "GET") {
      reads.push(suffix);
      return json(route, 200, { data: { lifecycle: mode === "malformed" ? { ...model(), version: 0 } : model() } });
    }
    const action = suffix === "sessions/revoke" ? "revoke_sessions" : suffix.split("/").at(-1);
    const body = req.postDataJSON(); const headers = req.headers(); writes.push({ action, body, headers });
    assert.equal(headers["x-econovaria-csrf-token"], CSRF); assert.equal(headers["x-econovaria-game-id"], GAME);
    assert.equal(headers.authorization, undefined); assert.equal(headers["idempotency-key"], body.idempotencyKey);
    assert.deepEqual(Object.keys(body).sort(), ["expectedVersion", "idempotencyKey"]);
    if (mode === "hold") await gate;
    if (mode === "denied") return json(route, 403, { error: { code: "PERMISSION_DENIED", message: "private SQL diagnostic" } });
    if (mode === "conflict" && !rejected) {
      rejected = true; version += 1;
      return json(route, 409, { error: { code: "game_lifecycle_version_conflict", message: "private SQL lifecycle diagnostic" } });
    }
    if (applied.has(body.idempotencyKey)) return json(route, 200, { data: { ...applied.get(body.idempotencyKey), outcome: "replayed" } });
    assert.equal(body.expectedVersion, version); assert(actions[state].includes(action));
    if (mode === "already-current") {
      return json(route, 200, { data: { action, outcome: "already_current", lifecycle: model() } });
    }
    state = nextState[action] || state; version += 1;
    if (["end", "revoke_sessions"].includes(action)) activeSessions = 0;
    const data = { action, outcome: "applied", lifecycle: model() }; applied.set(body.idempotencyKey, data);
    if (mode === "ambiguous" && !rejected) { rejected = true; return json(route, 503, { error: { code: "UPSTREAM_UNAVAILABLE", message: "private SQL lifecycle diagnostic" } }); }
    return json(route, 200, { data });
  });
  await configure?.(page, session);
  await page.goto(`${fixture.origin}/admin/v2.html?game=${GAME}#overview`, { waitUntil: "domcontentloaded" });
  if (!permissions || permissions.includes("game.read")) await page.getByRole("heading", { name: "Overview", exact: true, level: 1 }).waitFor();
  else await page.getByText("Overview access restricted", { exact: true }).waitFor();
  const panel = page.getByRole("region", { name: "Game status", exact: true });
  if (!permissions || permissions.includes("game.read")) await panel.locator('[aria-label="Game status actions"]').waitFor({ state: "attached" });
  const ready = () => page.waitForFunction(() => document.querySelector('[aria-label="Game status"]')?.dataset.lifecycleState === "ready");
  if (mode !== "malformed" && (!permissions || permissions.includes("game.read"))) await ready();
  return { page, panel, writes, reads, errors, release, ready, async close() { release(); await context.close(); } };
}
async function check(name, callback) {
  try { await callback(); results.push({ name, status: "pass" }); }
  catch (e) { results.push({ name, status: "fail", error: e.stack }); throw e; }
}
async function perform(r, label, { phrase, trigger = label, description, keyboard = false } = {}) {
  await r.panel.getByRole("button", { name: trigger, exact: true }).click();
  const dialog = r.page.getByRole("alertdialog", { name: label, exact: true });
  const confirm = dialog.getByRole("button", { name: label, exact: true });
  if (description) await dialog.getByText(description, { exact: true }).waitFor();
  if (phrase) {
    assert.equal(await confirm.isDisabled(), true);
    await dialog.getByLabel(`Type ${phrase} to confirm`, { exact: true }).fill("wrong"); assert.equal(await confirm.isDisabled(), true);
    await dialog.getByLabel(`Type ${phrase} to confirm`, { exact: true }).fill(phrase);
  }
  if (keyboard) await confirm.press("Enter");
  else await confirm.click();
  await dialog.waitFor({ state: "detached" });
}

async function assertFocusedAndVisible(control) {
  assert.equal(await control.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return document.activeElement === node && node.contains(hit) &&
      box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight;
  }), true, "Keyboard focus must remain visible and unobscured");
}

async function assertNotificationBadge(page) {
  assert.equal(await page.locator("button.admin-topbar__notification").evaluate((button) => {
    const bounds = button.getBoundingClientRect();
    const badge = button.querySelector(".admin-topbar__notification-count").getBoundingClientRect();
    return badge.width > 0 && badge.height > 0 && badge.left >= bounds.left && badge.right <= bounds.right
      && badge.top >= bounds.top && badge.bottom <= bounds.bottom
      && [...button.querySelectorAll(".admin-icon, .admin-topbar__action-label")].every((item) => {
        const box = item.getBoundingClientRect();
        return !box.width || box.right <= badge.left || box.left >= badge.right;
      });
  }), true, "The notification count must fit inside its button without covering the bell or label");
}

async function observePicker(page, scenario) {
  const engine = page.context().browser();
  const trace = { scenario, engine: engine.browserType().name(), version: engine.version(), viewport: page.viewportSize(),
    messages: [], pageErrors: [], httpErrors: [], documents: [], styles: [], violations: [] };
  pickerDiagnostics.push(trace);
  page.on("console", (message) => trace.messages.push({ type: message.type(), text: message.text(), url: message.location().url }));
  page.on("pageerror", (error) => trace.pageErrors.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) trace.httpErrors.push([response.url(), response.status()]);
    if (response.request().resourceType() === "document") {
      trace.documents.push({ url: response.url(), reportOnly: response.headers()["content-security-policy-report-only"] });
    }
  });
  await page.exposeFunction("recordPickerPolicy", (entry) => {
    if (typeof entry === "string") trace.styles.push(entry);
    else trace.violations.push(entry);
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const { disposition, effectiveDirective, blockedURI, documentURI, sourceFile, lineNumber } = event;
      window.recordPickerPolicy({ disposition, effectiveDirective, blockedURI, documentURI, sourceFile, lineNumber });
    });
    new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node.localName === "style") window.recordPickerPolicy(node.textContent);
      }
    }).observe(document, { subtree: true, childList: true });
  });
  return trace;
}

function assertNoPickerViolations(trace) {
  assert.deepEqual(trace.pageErrors, []);
  assert.deepEqual(trace.violations, []);
  assert.deepEqual(trace.styles, []);
}

const enforcedPolicy = (page) => page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");

async function pickerPolicyControl(engine, viewport) {
  const page = await engine.newPage({ viewport });
  try {
    const trace = await observePicker(page, "policy control");
    const url = `${fixture.origin}/admin/v2.html?picker-policy-control`;
    // Use the fixture's actual document headers and enforcing meta tag without loading any app code.
    await page.route(url, async (route) => {
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      const [meta] = (await response.text()).match(/<meta http-equiv="Content-Security-Policy"[^>]*>/i);
      await route.fulfill({ response, body: `<!doctype html>${meta}<title>Policy control</title>` });
    });
    await page.goto(url);
    assert.equal(await page.locator("script").count(), 0);
    trace.enforced = await enforcedPolicy(page);
    assert.match(trace.enforced, /style-src 'self';/);
    assert.equal(trace.documents.length, 1);
    const [{ reportOnly }] = trace.documents;
    assert.match(reportOnly, /frame-ancestors 'none'/);
    const startup = trace.messages.slice();
    if (startup.length) {
      assert.equal(trace.engine, "webkit");
      assert.equal(startup.length, 2);
      assert.match(startup[0].text, /'frame-ancestors' is ignored when delivered in a report-only policy/);
      assert.ok(startup[1].text.includes(`'${reportOnly}' was delivered in report-only mode, but does not specify a 'report-to'`));
    }
    assertNoPickerViolations(trace);
    trace.messagesBeforeScreenshot = startup.length;
    // Playwright's WebKit screenshot helper may briefly insert a style even on this script-free document.
    await page.screenshot();
    await page.evaluate(() => new Promise(requestAnimationFrame));
    const captureMessages = trace.messages.slice(startup.length);
    if (trace.violations.length) {
      assert.equal(trace.engine, "webkit");
      assert.deepEqual(trace.styles, ["body {}"]);
      assert.equal(trace.violations[0].documentURI, url);
      assert.deepEqual(trace.violations.map((event) => [event.disposition, event.effectiveDirective, event.blockedURI]),
        [["enforce", "style-src-elem", "inline"]]);
      assert.equal(captureMessages.length, 1);
      assert.match(captureMessages[0].text, /^Refused to apply a stylesheet/);
    } else {
      assert.deepEqual(captureMessages, []);
      assertNoPickerViolations(trace);
    }
    assert.deepEqual(trace.pageErrors, []);
    assert.deepEqual(trace.httpErrors, []);
    return { startup, reportOnly, enforced: trace.enforced };
  } finally { await page.close(); }
}

async function webkitPickerFrame(page, name) {
  const frame = Promise.withResolvers();
  await page.screencast.start({ size: page.viewportSize(), quality: 92, onFrame: ({ data }) => frame.resolve(data) });
  const timeout = setTimeout(() => frame.reject(new Error("No WebKit picker frame")), 5000);
  try {
    writeFileSync(path.join(OUT, `webkit-${name}.jpg`), await frame.promise);
  } finally { clearTimeout(timeout); await page.screencast.stop(); }
}

async function interruptedClassSelection(viewport, engine, control, { many = false, normalSize } = {}) {
  const enlarged = normalSize !== undefined;
  const other = "10000000-0000-4000-8000-000000000002";
  const name = "Harbor Economics · 오후 수업";
  const longName = "IntercontinentalCooperativeClassroomEconomicsExchange · 국제 경제 공동 연구반";
  const middleNames = many ? [...Array.from({ length: 29 }, (_, i) => `Economics · 교실 ${i + 1}`), longName] : [];
  const storePath = `/functions/v1/web-session-api/proxy/games/${other}/store/items`;
  const storeReplies = [];
  const retired = Promise.withResolvers();
  const delivered = Promise.withResolvers();
  const unavailable = Promise.withResolvers();
  const reads = [];
  const writes = [];
  let trace;
  const r = await runtime({ engine, viewport, mode: "hold-dashboard", async configure(page, session) {
    trace = await observePicker(page, enlarged ? "32 classes at 200%" : many ? "32 classes" : "2 classes");
    // A class switch navigates to a new document. Keep the text preference in both from first render.
    if (enlarged) await page.addInitScript(() => {
      document.addEventListener("readystatechange", () => { document.documentElement.style.fontSize = "200%"; }, { once: true });
    });
    const second = { ...session.activeGameSessions[0], id: other, gameSessionId: other, name, title: name, status: "paused",
      gameCode: "PORT2", joinCode: "PORT2" };
    const classes = middleNames.map((title, index) => {
      const id = `10000000-0000-4000-8000-${String(index + 3).padStart(12, "0")}`;
      const code = `CLASS${index + 1}`;
      return { ...session.activeGameSessions[0], id, gameSessionId: id, name: title, title, gameCode: code, joinCode: code };
    });
    page.on("response", (response) => {
      if (new URL(response.url()).pathname === storePath) storeReplies.push(response.status());
    });
    await page.route("**/functions/v1/web-session-api/status", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      return route.fulfill({ response, json: { ...body, activeGameSessions: [...body.activeGameSessions, ...classes, second] } });
    });
    await page.route("**/functions/v1/web-session-api/proxy/**", async (route) => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      const selected = request.headers()["x-econovaria-game-id"];
      if (request.method() !== "GET") {
        writes.push(request.method());
        return route.abort();
      }
      if (pathname.endsWith("/session/bootstrap")) reads.push(selected);
      if (pathname.endsWith("/proxy/games")) {
        return json(route, 200, { data: { games: [...session.activeGameSessions, ...classes, second] } });
      }
      if (!pathname.includes(`/games/${other}/`)) return route.fallback();
      assert.equal(selected, other);
      if (pathname === storePath) {
        assert.equal(new URL(request.url()).search, "?include=stock,prices,purchaseStats");
        return json(route, 200, { data: { storeItems: [], items: [] } });
      }
      if (pathname.endsWith("/dashboard")) return json(route, 200, { data: {
        game: second, totalPlayers: 3, attendance: [], leaderboard: [],
      } });
      if (pathname.endsWith("/lifecycle")) return json(route, 200, { data: { lifecycle: {
        state: "paused", operationalStatus: "disabled", version: 5, joinCodeStatus: "active",
        allowedActions: actions.paused, activePlayerSessions: 0,
      } } });
      if (pathname.endsWith("/notifications")) return json(route, 200, { data: {
        implementationStatus: "available", notificationCount: 0, notifications: [],
      } });
      return route.fallback();
    });
  } });
  const { page, panel } = r;
  const selector = page.getByRole("button", { name: /^Select game,/ });
  const drawer = page.getByRole("dialog", { name: "Select game", exact: true });
  const capture = async (step) => {
    if (many && step !== "resolved" && !enlarged) return;
    if (enlarged) {
      const focus = await page.evaluate(() => {
        const node = document.activeElement;
        const { top, bottom } = node.getBoundingClientRect();
        const body = node.closest(".admin-dialog__body");
        const bounds = body?.getBoundingClientRect();
        return { top, bottom, role: node.getAttribute("role") || node.tagName, text: node.getAttribute("aria-label") || node.innerText,
          listTop: bounds?.top, listBottom: bounds?.bottom, scrollTop: body?.scrollTop };
      });
      (trace.focus ??= {})[step] = focus;
      if (["choosing", "resolved", "unavailable"].includes(step)) {
        assert.ok(focus.top >= focus.listTop && focus.bottom <= focus.listBottom, `Clipped picker focus at ${step}`);
        assert.equal(await list.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true);
      }
    }
    const filename = `class-${many ? "many-" : ""}${enlarged ? "200-" : ""}${step}-${viewport.width}`;
    if (trace.engine === "webkit") return webkitPickerFrame(page, filename);
    return page.screenshot({ path: path.join(OUT, `${filename}.png`) });
  };
  const gameButton = (title) => drawer.getByRole("button", { name: `${title} · ${title === name ? "paused" : "active"}`, exact: true });
  const longOption = gameButton(longName);
  const list = drawer.locator(".admin-dialog__body");
  const close = drawer.getByRole("button", { name: "Close dialog" });
  async function openChooser(choice, { walk = false } = {}) {
    const menu = page.getByRole("button", { name: "Open navigation", exact: true });
    if (await menu.isVisible()) {
      await menu.press("Enter");
      await page.waitForFunction(() => document.activeElement.closest(".admin-navigation"));
    }
    await selector.press("Enter");
    await drawer.waitFor();
    await drawer.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
    await assertFocusedAndVisible(close);
    assert.equal(await close.evaluate((node) => {
      const { width, height } = node.getBoundingClientRect();
      return Math.min(width, height) >= 44;
    }), true, "The picker close button needs a full touch target");
    assert.equal(await drawer.getByRole("heading", { name: "Select game", exact: true }).count(), 1);
    assert.equal(await drawer.locator(".admin-dialog__description").innerText(), "Choose a game to manage.");
    assert.equal(await list.getByRole("button").count(), many ? 32 : 2);
    const current = drawer.locator('button[aria-current="true"]');
    const fontSize = await current.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
    (trace.textSizes ??= []).push(fontSize);
    if (enlarged) assert.ok(Math.abs(fontSize - 2 * normalSize) < 0.1, "Class names must render at twice their normal text size");
    assert.equal(await current.isDisabled(), true);
    assert.equal(await current.getAttribute("aria-label"), choice === name ? `${GAME_NAME} · active` : `${name} · paused`);
    assert.match(await current.innerText(), /Current game/);
    if (walk) {
      for (const title of middleNames) {
        await page.keyboard.press("Tab");
        const button = gameButton(title);
        await assertFocusedAndVisible(button);
        assert.equal(await button.evaluate((node) => {
          const box = node.getBoundingClientRect();
          const bounds = node.closest(".admin-dialog__body").getBoundingClientRect();
          return box.top >= bounds.top && box.bottom <= bounds.bottom;
        }), true, "The drawer must scroll the whole focused choice into view");
      }
    }
    const option = gameButton(choice);
    await page.keyboard.press(many && choice === name && !walk ? "Shift+Tab" : "Tab");
    await assertFocusedAndVisible(option);
    return option;
  }
  async function closeChooser({ afterDenial = false } = {}) {
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    await assertFocusedAndVisible(selector);
    if (afterDenial) {
      assert.ok((await selector.getAttribute("aria-label")).includes(name));
      assert.equal(new URL(page.url()).searchParams.get("game"), other);
      if (enlarged) await capture("returned");
    }
    const menu = page.locator('[data-admin-navigation-toggle][aria-label="Close navigation"]');
    if (await menu.isVisible()) await page.keyboard.press("Escape");
  }
  try {
    const controls = panel.locator('[aria-label="Game status actions"] button:enabled');
    trace.enforced = await enforcedPolicy(page);
    assert.equal(trace.enforced, control.enforced);
    assert.equal(await controls.count(), 0, "The first class name is still loading");
    const option = await openChooser(name);
    if (many) {
      await page.keyboard.press("Shift+Tab");
      await assertFocusedAndVisible(longOption);
    }
    const position = await list.evaluate((body) => body.scrollTop);
    await capture("choosing");
    r.release();
    await page.locator('.admin-freshness[data-state="ready"]').waitFor();
    await capture("resolved");
    if (many) {
      await assertFocusedAndVisible(longOption);
      assert.ok(position > 0, "The focused game is beyond the first page");
      assert.equal(await list.evaluate((body) => body.scrollTop), position);
      assert.equal(await list.evaluate((body) => body.scrollWidth <= body.clientWidth &&
        [...body.querySelectorAll("button")].every((button) => button.scrollWidth <= button.clientWidth
          && button.getBoundingClientRect().height >= 44)), true, "All class labels must fit in comfortable touch targets");
      await page.keyboard.press("Tab");
    }
    await assertFocusedAndVisible(option);
    await page.keyboard.press(many ? "Tab" : "Shift+Tab");
    await assertFocusedAndVisible(close);
    await page.keyboard.press("Shift+Tab");
    await assertFocusedAndVisible(option);
    await page.keyboard.press("Tab");
    await assertFocusedAndVisible(close);
    await page.keyboard.press("Tab");
    await assertFocusedAndVisible(many ? gameButton(middleNames[0]) : option);
    await closeChooser();
    const oldPath = `/games/${GAME}/dashboard`;
    await page.route((url) => url.pathname.endsWith(oldPath), async (route) => {
      await retired.promise;
      try { await json(route, 200, { data: { game: { name: "Retired class" }, totalPlayers: 91 } }); }
      catch (error) { if (!/abort|closed|interception|cancel/i.test(error.message)) throw error; }
      finally { delivered.resolve(); }
    });
    await Promise.all([
      page.waitForRequest((request) => new URL(request.url()).pathname.endsWith(oldPath)),
      page.getByRole("button", { name: "Refresh overview" }).press("Enter"),
    ]);
    await openChooser(name, { walk: many });
    assertNoPickerViolations(trace);
    assert.deepEqual(trace.messages, control.startup);
    const [cancelled] = await Promise.all([
      page.waitForEvent("requestfailed", { predicate: (request) => new URL(request.url()).pathname.endsWith(oldPath) }),
      page.waitForURL((url) => url.searchParams.get("game") === other && url.hash === "#overview"),
      page.keyboard.press("Enter"),
    ]);
    assert.match(cancelled.failure()?.errorText, /abort|cancel/i);
    await page.locator('.admin-freshness[data-state="ready"]').waitFor();
    await r.ready();
    retired.resolve();
    await delivered.promise;
    const resume = panel.getByRole("button", { name: "Resume game", exact: true });
    if (enlarged) {
      await resume.scrollIntoViewIfNeeded();
      await resume.focus();
      await assertFocusedAndVisible(resume);
    }
    await resume.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "Resume game", exact: true });
    await dialog.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
    await assertFocusedAndVisible(dialog.getByRole("button", { name: "Cancel", exact: true }));
    assert.ok((await dialog.innerText()).includes(name));
    assert.ok(!(await dialog.innerText()).includes(GAME_NAME));
    assert.doesNotMatch(await page.locator("main").innerText(), /Retired class/);
    await capture("current-review");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await assertFocusedAndVisible(resume);
    await openChooser(GAME_NAME);
    assert.equal(await drawer.getByRole("button", { name: `${name} · paused`, exact: true }).isDisabled(), true);
    await closeChooser();
    assert.ok((await selector.getAttribute("aria-label")).includes(name));
    await page.route("**/proxy/games", async (route) => {
      await unavailable.promise;
      return json(route, 403, { error: { code: "PERMISSION_DENIED", message: "private list canary" } });
    });
    await Promise.all([
      page.waitForRequest("**/proxy/games"),
      page.getByRole("button", { name: "Refresh overview" }).press("Enter"),
    ]);
    await openChooser(GAME_NAME);
    if (many) {
      await page.keyboard.press("Shift+Tab");
      await assertFocusedAndVisible(close);
      await page.keyboard.press("Shift+Tab");
      await assertFocusedAndVisible(longOption);
    }
    // Both real app documents must match the script-free control before the deliberate denial.
    assert.equal(await enforcedPolicy(page), control.enforced);
    assert.deepEqual(trace.documents.map((document) => document.reportOnly), [control.reportOnly, control.reportOnly]);
    assert.deepEqual(trace.messages, [...control.startup, ...control.startup]);
    assertNoPickerViolations(trace);
    trace.messagesBeforeDenial = trace.messages.length;
    unavailable.resolve();
    const alert = drawer.getByRole("alert");
    await alert.waitFor();
    await assertFocusedAndVisible(alert);
    assert.equal(await alert.getByRole("heading", { name: "Game list is unavailable", exact: true }).count(), 1);
    assert.match(await alert.innerText(), /You don’t have permission to view the game list\./);
    assert.equal(await drawer.getByRole("button", { name: / · active$| · paused$/ }).count(), 0);
    assert.doesNotMatch(await drawer.innerText(), /private list canary/);
    await capture("unavailable");
    await page.keyboard.press("Tab");
    await assertFocusedAndVisible(close);
    await closeChooser({ afterDenial: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    assert.deepEqual(reads, [GAME, other]);
    assert.ok(storeReplies.length > 0 && storeReplies.every((status) => status === 200),
      `Expected the selected game's Store reads to succeed, got ${JSON.stringify(storeReplies)}`);
    assert.deepEqual(writes, []);
    assert.deepEqual(r.writes, []);
    assert.deepEqual(r.errors, []);
    assertNoPickerViolations(trace);
    const games = `${fixture.origin}/functions/v1/web-session-api/proxy/games`;
    assert.deepEqual(trace.httpErrors, [[games, 403]]);
    assert.deepEqual(trace.messages.slice(trace.messagesBeforeDenial), [
      { type: "error", url: games, text: "Failed to load resource: the server responded with a status of 403 (Forbidden)" },
    ]);
    return trace.textSizes[0];
  } finally { retired.resolve(); unavailable.resolve(); await r.close(); }
}

async function enlargedOverview(r) {
  const { page, panel } = r;
  const signOut = panel.getByRole("button", { name: "Sign out Players", exact: true });
  const search = page.getByRole("searchbox", { name: "Filter leaderboard" });
  const notice = page.getByRole("button", { name: "Review loan application", exact: true });
  await notice.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await search.fill("Avery");
  const original = await signOut.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await page.waitForFunction((size) => {
    const button = document.querySelector('[aria-label="Game status actions"] button');
    return Math.abs(parseFloat(getComputedStyle(button).fontSize) - 2 * size) < 0.1;
  }, original);
  const route = page.locator('.admin-route-boundary[data-route="overview"]');
  for (const viewport of [{ width: 320, height: 568 }, { width: 768, height: 1024 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(viewport);
    await page.locator('.admin-freshness[data-state="ready"]').waitFor();
    // Let the responsive shell finish switching between the drawer and rail before measuring.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const overflow = await route.evaluate((root) => [root, ...root.querySelectorAll(
      ".admin-overview-route__panel, .admin-overview-route__panel-head, .admin-overview-route__metric, .admin-overview-route__action, .admin-field__control-frame"
    )].filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.className));
    assert.deepEqual(overflow, [], `Clipped Overview content at ${viewport.width}`);
    await assertNotificationBadge(page);
    assert.equal(await search.inputValue(), "Avery");
    await page.getByRole("rowheader", { name: /^Avery/ }).waitFor();
    for (const [name, control] of [["filter", search], ["loan", notice], ["teacher", signOut]]) {
      await control.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
      await control.focus();
      await assertFocusedAndVisible(control);
      await page.screenshot({ path: path.join(OUT, `overview-${name}-200-${viewport.width}.png`) });
    }
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "Sign out Players", exact: true });
    const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
    await cancel.waitFor();
    await dialog.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
    assert.equal(await dialog.evaluate((node) => node.scrollHeight <= node.clientHeight + 1), true);
    await assertFocusedAndVisible(cancel);
    assert.match(await dialog.evaluate((node) => document.getElementById(node.getAttribute("aria-describedby"))?.textContent), /Sign out all Players/);
    await page.keyboard.press("Shift+Tab");
    const phrase = dialog.getByLabel("Type REVOKE to confirm", { exact: true });
    await assertFocusedAndVisible(phrase);
    await page.screenshot({ path: path.join(OUT, `overview-phrase-200-${viewport.width}.png`) });
    await phrase.fill("REVOKE");
    await page.keyboard.press("Tab");
    await assertFocusedAndVisible(cancel);
    await page.keyboard.press("Tab");
    await assertFocusedAndVisible(dialog.getByRole("button", { name: "Sign out Players", exact: true }));
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await assertFocusedAndVisible(signOut);
  }
  assert.equal(r.writes.length, 0);
  assert.deepEqual(r.errors, []);
}

async function notificationUpdates(viewport) {
  // An exact count can exceed both the server page and the smaller Overview panel.
  const notices = Array.from({ length: 25 }, (_, i) => ({
    kind: "loan_application_review", applicationId: "lna_" + i.toString(16).padStart(32, "0"),
    title: "Loan application needs review",
    description: "Review this application in Loans. " + GAME_NAME + " · 국제 교류반",
    createdAt: "2026-08-06T08:30:00.000Z",
  }));
  const available = (notifications, notificationCount) => ({ data: { implementationStatus: "available", notifications, notificationCount } });
  let response = available(notices, 31);
  const release = Promise.withResolvers();
  const reads = [];
  const r = await runtime({ viewport, onNotifications: async (route) => {
    const req = route.request();
    reads.push([req.method(), req.headers()["x-econovaria-game-id"], new URL(req.url()).pathname.endsWith(`/games/${GAME}/notifications`)]);
    const reply = await response;
    return json(route, reply.status || 200, reply.body || reply);
  } });
  const { page } = r;
  const metric = page.locator(".admin-overview-route__metric").filter({ hasText: "Alerts" });
  const panel = page.getByRole("region", { name: "Administrator notifications", exact: true });
  const bell = page.locator("button.admin-topbar__notification");
  const drawer = page.getByRole("dialog", { name: "Notifications", exact: true });
  const open = async () => {
    await bell.press("Enter");
    await drawer.waitFor();
    await drawer.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
  };
  const close = async () => { await page.keyboard.press("Escape"); await drawer.waitFor({ state: "hidden" }); };
  const capture = (name) => page.screenshot({ path: path.join(OUT, `notice-${name}-${viewport.width}.png`) });
  try {
    await panel.locator("[data-loan-review]").first().waitFor();
    assert.equal(await metric.locator("output").innerText(), "31");
    assert.equal(await metric.getByRole("status", { name: "Class notifications, 31", exact: true }).count(), 1);
    assert.equal(await panel.locator("[data-loan-review]").count(), 5);
    assert.match(await panel.innerText(), /Showing 5 of 31 notifications/);
    assert.doesNotMatch(await panel.innerText(), /Normal Priority|lna_/);
    await panel.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
    await capture("panel");
    await assertNotificationBadge(page);
    const filter = page.getByRole("searchbox", { name: "Filter leaderboard" });
    await filter.fill("Avery");
    response = release.promise;
    await open();
    const original = drawer.locator(`[data-loan-review="${notices[0].applicationId}"]`);
    assert.equal(await drawer.locator("[data-loan-review]").count(), 25);
    assert.match(await drawer.innerText(), /Showing 25 of 31 notifications/);
    assert.equal(await drawer.getByRole("button", { name: "Review loan application, notification 1 of 31", exact: true }).count(), 1);
    await original.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await original.focus();
    await assertFocusedAndVisible(original);
    release.resolve(available([...notices.slice(1), notices[0]], 30));
    await drawer.getByRole("button", { name: "Review loan application, notification 25 of 30", exact: true }).waitFor();
    await assertFocusedAndVisible(original);
    assert.equal(await original.evaluate((button) => document.getElementById(button.getAttribute("aria-describedby"))?.getAttribute("datetime")), notices[0].createdAt);
    await capture("reordered");
    await close();
    assert.equal(await filter.inputValue(), "Avery");
    assert.equal(await metric.locator("output").innerText(), "30");
    assert.match(await metric.locator("output").ariaSnapshot(), /status "Class notifications, 30"/);

    response = { data: { implementationStatus: "unavailable" } };
    await open();
    const retry = drawer.getByRole("button", { name: "Retry notifications", exact: true });
    await retry.waitFor();
    assert.match(await metric.innerText(), /Last confirmed/);
    assert.equal(await drawer.locator("[data-loan-review]").count(), 25);
    assert.equal(await retry.evaluate((node) => {
      const box = node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    }), true, "The stale warning must be visible when reopening a scrolled drawer");
    await capture("stale");
    response = available([], 3);
    await retry.press("Enter");
    const missing = drawer.getByRole("alert", { name: "Notification details unavailable" });
    await missing.waitFor();
    assert.doesNotMatch(await drawer.innerText(), /No administrator notifications/);
    await assertFocusedAndVisible(missing.getByRole("heading"));
    await capture("missing");
    response = available([], 0);
    await retry.press("Enter");
    const empty = drawer.getByRole("heading", { name: "No administrator notifications" });
    await empty.waitFor();
    await assertFocusedAndVisible(empty);
    assert.doesNotMatch(await drawer.innerText(), /administrator scope/);
    await close();
    assert.equal(await metric.locator("output").innerText(), "0");
    assert.equal(await metric.getByRole("status", { name: "Class notifications, 0", exact: true }).count(), 1);
    response = { data: { implementationStatus: "not_configured", notifications: [], notificationCount: 0 } };
    await open();
    await drawer.getByText("Notifications aren’t available here", { exact: true }).waitFor();
    await close();
    assert.equal(await metric.locator("output").innerText(), "—");
    assert.equal(await bell.getAttribute("aria-label"), "Open notifications, unavailable here");
    response = available([notices[0], { ...notices[1], applicationId: GAME }], 2);
    await open();
    await original.waitFor();
    assert.equal(await drawer.locator("[data-loan-review]").count(), 1);
    assert.ok(!(await drawer.innerText()).includes(GAME));
    await close();
    response = { status: 403, body: { error: { code: "PERMISSION_DENIED" } } };
    await open();
    await drawer.getByRole("alert", { name: "We couldn’t load notifications" }).waitFor();
    assert.equal(await drawer.locator("[data-loan-review]").count(), 0);
    assert.equal(await drawer.getByRole("button", { name: "Retry notifications" }).count(), 0);
    await close();
    assert.equal(await panel.locator("[data-loan-review]").count(), 0);
    assert.equal(await metric.locator("output").innerText(), "—");
    assert.ok(reads.every(([method, game, scoped]) => method === "GET" && game === GAME && scoped));
    assert.deepEqual(r.errors, []);
    assert.equal(r.writes.length, 0);
  } finally { release.resolve(available([], 0)); await r.close(); }
}

async function checkPicker(engine, viewport) {
  const prefix = engine === browser ? "" : "WebKit ";
  let control;
  await check(`${prefix}picker policy without app scripts at ${viewport.width}px`, async () => {
    control = await pickerPolicyControl(engine, viewport);
  });
  await check(`${prefix}class selection survives a Dashboard reply and retires the previous class at ${viewport.width}px`,
    () => interruptedClassSelection(viewport, engine, control));
  let normalSize;
  await check(`${prefix}long class list preserves a distant choice during refresh and denial at ${viewport.width}px`, async () => {
    normalSize = await interruptedClassSelection(viewport, engine, control, { many: true });
    assert.ok(normalSize > 0);
  });
  await check(`${prefix}200% text keeps the long picker, denial and return to the current class visible at ${viewport.width}px`,
    () => interruptedClassSelection(viewport, engine, control, { many: true, normalSize }));
}

try {
  const viewports = [{ width: 320, height: 568 }, { width: 768, height: 1024 }, { width: 1366, height: 768 }];
  if (process.argv.includes("--with-webkit-picker")) {
    const additional = await webkit.launch({ headless: true });
    try { for (const viewport of viewports) await checkPicker(additional, viewport); }
    finally { await additional.close(); }
  }
  for (const viewport of viewports) {
    await checkPicker(browser, viewport);
    await check(`notification counts, selected review and recovery stay clear at ${viewport.width}px`, () => notificationUpdates(viewport));
  }
  await check("an unnamed or denied Dashboard cannot open a destructive review", async () => {
    const r = await runtime({ mode: "hold-dashboard", viewport: { width: 320, height: 568 } });
    try {
      const actions = r.panel.locator('[aria-label="Game status actions"] button:enabled');
      assert.equal(await actions.count(), 0, "Lifecycle arrived before the selected class name");
      await r.panel.getByText("The class name must load before you can make changes.", { exact: true }).waitFor();
      r.release();
      await r.page.locator('.admin-freshness[data-state="ready"]').waitFor();
      await r.panel.getByRole("button", { name: "End game", exact: true }).press("Enter");
      const dialog = r.page.getByRole("alertdialog", { name: "End game" });
      const description = await dialog.evaluate((node) => node.getAttribute("aria-describedby").split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent).join(" "));
      assert.ok(description.includes(GAME_NAME));
      assert.match(description, /Play ends permanently/);
      await r.page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      await r.page.route("**/games/*/dashboard*", (route) => json(route, 403, { error: { code: "PERMISSION_DENIED" } }));
      await r.page.getByRole("button", { name: "Refresh overview" }).press("Enter");
      const denied = r.page.locator('.admin-freshness[data-state="unavailable"]');
      await denied.waitFor();
      assert.equal(await denied.getByRole("status").innerText(), "Access denied");
      assert.equal(await denied.getByRole("button").count(), 0);
      assert.equal(await denied.locator("[title]").count(), 0);
      for (const width of [320, 768, 1366]) {
        await r.page.setViewportSize({ width, height: width === 320 ? 568 : width === 768 ? 1024 : 768 });
        await denied.scrollIntoViewIfNeeded();
        await r.page.screenshot({ path: path.join(OUT, `overview-denied-${width}.png`) });
        assert.equal(await r.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      }
      await r.ready();
      assert.equal(await actions.count(), 0, "Dashboard denial must retire the previous identity");
      assert.equal(r.writes.length, 0);
      assert.deepEqual(r.errors, []);
    } finally { await r.close(); }
  });
  await check("a pending keyboard action and the confirmed outcome keep focus through Dashboard refresh", async () => {
    const r = await runtime({ mode: "hold", viewport: { width: 320, height: 568 } });
    try {
      await r.panel.getByRole("button", { name: "Pause game", exact: true }).press("Enter");
      const dialog = r.page.getByRole("alertdialog", { name: "Pause game" });
      await dialog.getByRole("button", { name: "Pause game", exact: true }).press("Enter");
      await r.page.waitForFunction(() => document.querySelector('[role="alertdialog"]')?.getAttribute("aria-busy") === "true");
      assert.equal(await dialog.evaluate((node) => node.contains(document.activeElement)), true, "Pending review lost focus");
      await assertFocusedAndVisible(dialog.getByRole("status").filter({ hasText: "Applying change" }));
      for (const key of ["Tab", "Shift+Tab"]) {
        await r.page.keyboard.press(key);
        assert.equal(await dialog.evaluate((node) => node.contains(document.activeElement)), true);
      }
      await r.page.keyboard.press("Escape");
      assert.equal(await dialog.isVisible(), true);
      await r.page.screenshot({ path: path.join(OUT, "class-change-pending.png") });
      r.release();
      await dialog.waitFor({ state: "detached" });
      await r.page.locator('.admin-freshness[data-state="ready"]').waitFor();
      await assertFocusedAndVisible(r.panel.getByText("Change confirmed.", { exact: true }));
      await r.page.screenshot({ path: path.join(OUT, "class-change-confirmed.png") });
      assert.equal(r.writes.length, 1);
      assert.deepEqual(r.errors, []);
    } finally { await r.close(); }
  });
  await check("200% text keeps class controls, leaderboard and loan review reachable after resize", async () => {
    const r = await runtime({ mode: "loan-notice" });
    try { await enlargedOverview(r); } finally { await r.close(); }
  });
  await check("Overview refresh stays in the page header and stale data keeps a working retry", async () => {
    const r = await runtime({ viewport: { width: 820, height: 1180 } });
    try {
      const status = r.page.locator('.admin-route-boundary[data-route="overview"] .admin-freshness');
      const refresh = r.page.getByRole("button", { name: "Refresh overview", exact: true });
      await status.locator('[role="status"]').waitFor();
      await r.page.locator('.admin-freshness[data-state="ready"]').waitFor();
      assert.equal(await status.getByRole("button").count(), 0);
      assert.equal(await refresh.count(), 1);
      const dashboard = "**/games/*/dashboard*";
      const contract = r.page.locator("article.admin-overview-route__contract").first();
      const deadline = contract.locator("time");
      assert.equal(await deadline.getAttribute("datetime"), "2026-08-14T15:00:00.000Z");
      assert.match(await deadline.innerText(), /UTC$/u);
      assert.doesNotMatch(await contract.innerText(), /T15:00:00/u);
      await r.page.route(dashboard, (route) => json(route, 503, {
        error: { code: "UPSTREAM_UNAVAILABLE", message: "Temporarily unavailable", retryable: true },
      }));
      await refresh.press("Enter");
      const retry = status.getByRole("button", { name: "Retry", exact: true });
      await retry.waitFor({ timeout: 6000 });
      assert.match(await status.innerText(), /Showing last confirmed data/);
      await r.page.unroute(dashboard);
      await retry.press("Enter");
      await r.page.locator('.admin-freshness[data-state="ready"]').waitFor();
      assert.equal(await status.getByRole("button").count(), 0);
      for (const viewport of [{ width: 320, height: 568 }, { width: 820, height: 1180 }, { width: 1366, height: 768 }]) {
        await r.page.setViewportSize(viewport);
        await status.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await r.page.screenshot({ path: path.join(OUT, `overview-ready-${viewport.width}.png`) });
        const activity = r.page.locator(".admin-overview-route__panel").last();
        await activity.evaluate((el) => el.scrollIntoView({ block: "end", behavior: "instant" }));
        const indicatorBottom = await status.evaluate((el) => el.getBoundingClientRect().bottom);
        const headingTop = await r.page.getByRole("heading", { level: 1, name: "Overview" })
          .evaluate((el) => el.getBoundingClientRect().top);
        assert.ok(indicatorBottom <= headingTop, "The ready indicator must stay above the Overview heading");
        await r.page.screenshot({ path: path.join(OUT, `overview-scroll-${viewport.width}.png`) });
      }
      await r.page.route(dashboard, async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        body.data.contracts[0].deadlineAt = "2026-02-30T15:00:00Z";
        await route.fulfill({ response, json: body });
      });
      await refresh.press("Enter");
      await contract.getByText("Deadline unavailable", { exact: true }).waitFor({ timeout: 6000 });
      assert.equal(await deadline.count(), 0);
      assert.equal(r.writes.length, 0);
      assert.deepEqual(r.errors, []);
    } finally { await r.close(); }
  });
  await check("start, pause and resume use reviewed server versions; Cancel and Escape send nothing", async () => {
    const r = await runtime({ initial: "draft" });
    try {
      await r.page.screenshot({ path: path.join(OUT, "lifecycle-desktop.png"), fullPage: false });
      await r.panel.getByRole("button", { name: "Start game", exact: true }).click();
      await r.page.getByRole("alertdialog").getByRole("button", { name: "Cancel", exact: true }).click();
      assert.equal(r.writes.length, 0);
      await r.panel.getByRole("button", { name: "Start game", exact: true }).click(); await r.page.keyboard.press("Escape");
      assert.equal(await r.page.getByRole("alertdialog").count(), 0); assert.equal(r.writes.length, 0);
      await perform(r, "Start game");
      await perform(r, "Pause game", { description: "Players can’t sign in or use this game while it’s paused. Their saved progress is kept." });
      await r.panel.getByText("Paused · Play unavailable · Join code active", { exact: true }).waitFor();
      await r.panel.getByText("Change confirmed.", { exact: true }).waitFor();
      await perform(r, "Resume game", { description: "Reopen this game for play. Players who sign in will need an active join code." });
      await r.panel.getByText("Open · Play available · Join code active", { exact: true }).waitFor();
      assert.deepEqual(r.writes.map((w) => w.action), ["start", "pause", "resume"]);
      assert.deepEqual(r.writes.map((w) => w.body.expectedVersion), [1, 2, 3]); assert.deepEqual(r.errors, []);
    } finally { await r.close(); }
  });
  await check("destructive controls require phrases and terminal state exposes no new transitions", async () => {
    const r = await runtime(); try {
      await perform(r, "Sign out Players", {
        phrase: "REVOKE",
        description: "Sign out all Players currently signed in to this game. They can sign in again with an active join code while the game is open.",
      });
      await r.panel.getByText("Open · Play available · Join code active", { exact: true }).waitFor();
      await r.panel.getByText("0 active sign-in sessions", { exact: true }).waitFor();
      await perform(r, "End game", {
        phrase: "END",
        description: "Play ends permanently. Players are signed out and the current join code stops working. Game records are kept.",
      });
      await r.panel.getByText("Ended · Play unavailable · Join code turned off", { exact: true }).waitFor();
      await perform(r, "Archive game", { phrase: "ARCHIVE" });
      assert.deepEqual(r.writes.map((w) => w.action), ["revoke_sessions", "end", "archive"]);
      assert.equal(await r.panel.locator('[aria-label="Game status actions"] button').count(), 0);
      assert.match(await r.panel.innerText(), /Archived/);
      assert(!/private-lifecycle-canary|10000000-0000/.test(await r.panel.innerText()));
    } finally { await r.close(); }
  });
  await check("lost acknowledgment retries one exact idempotent transition after renewed review", async () => {
    const r = await runtime({ mode: "ambiguous" }); try {
      await perform(r, "Sign out Players", { phrase: "REVOKE", keyboard: true });
      assert.match(await r.panel.innerText(), /We couldn’t confirm the change/);
      await assertFocusedAndVisible(r.panel.getByRole("alert"));
      await r.page.screenshot({ path: path.join(OUT, "class-change-unconfirmed.png") });
      assert.equal(await r.panel.getByRole("button", { name: "End game", exact: true }).count(), 0);
      await perform(r, "Sign out Players", { trigger: "Retry same request", phrase: "REVOKE" });
      assert.deepEqual(r.writes[0].body, r.writes[1].body);
      assert.match(await r.panel.innerText(), /previously requested change is confirmed/);
      assert(!/private SQL/.test(await r.page.locator("body").innerText()));
    } finally { await r.close(); }
  });
  await check("an already-current result confirms the request without claiming a change", async () => {
    const r = await runtime({ mode: "already-current" });
    try {
      await perform(r, "Sign out Players", { phrase: "REVOKE" });
      await r.panel.getByText("This game already matched your request.", { exact: true }).waitFor();
      assert.equal(await r.panel.getByText("Change confirmed.", { exact: true }).count(), 0);
      await r.panel.getByText("0 active sign-in sessions", { exact: true }).waitFor();
      assert.equal(r.writes.length, 1);
    } finally { await r.close(); }
  });
  await check("version conflict blocks stale actions until refresh and new review", async () => {
    const r = await runtime({ mode: "conflict" }); try {
      await perform(r, "Pause game", { keyboard: true }); assert.match(await r.panel.innerText(), /game changed/);
      await assertFocusedAndVisible(r.panel.getByRole("alert"));
      assert.equal(await r.panel.locator('[aria-label="Game status actions"] button').count(), 0);
      await r.panel.getByRole("button", { name: "Refresh status", exact: true }).click(); await r.ready();
      await perform(r, "Pause game");
      assert.equal(r.writes[1].body.expectedVersion, 2);
      assert.notEqual(r.writes[0].body.idempotencyKey, r.writes[1].body.idempotencyKey);
    } finally { await r.close(); }
  });
  await check("pending write serializes clicks and survives route departure without leaving an orphan dialog", async () => {
    const r = await runtime({ mode: "hold" }); try {
      await r.panel.getByRole("button", { name: "Pause game", exact: true }).click();
      await r.page.getByRole("alertdialog").getByRole("button", { name: "Pause game", exact: true }).evaluate((b) => { b.click(); b.click(); });
      await r.page.waitForFunction(() => document.querySelector('[aria-label="Game status"]')?.dataset.lifecycleState === "saving");
      assert.equal(r.writes.length, 1);
      await r.page.evaluate(() => { location.hash = "players"; });
      await r.page.getByRole("alertdialog").waitFor({ state: "detached" });
      await r.page.goBack(); await r.panel.waitFor();
      assert.equal(await r.panel.getByRole("button", { name: "Refresh status", exact: true }).isDisabled(), true);
      r.release(); await r.ready(); assert.match(await r.panel.innerText(), /Paused/); assert.equal(r.writes.length, 1);
      await r.page.goForward(); await r.page.getByRole("heading", { level: 1, name: "Players", exact: true }).waitFor();
      assert.equal(await r.page.getByRole("alertdialog").count(), 0);
    } finally { await r.close(); }
  });
  await check("navigation dismisses an unsubmitted review without sending a transition", async () => {
    const r = await runtime(); try {
      await r.panel.getByRole("button", { name: "End game", exact: true }).click();
      await r.page.evaluate(() => { location.hash = "players"; }); await r.page.getByRole("alertdialog").waitFor({ state: "detached" });
      await r.page.goBack(); await r.panel.waitFor(); assert.equal(r.writes.length, 0);
      assert.equal(await r.page.locator("[inert]").count(), 0);
    } finally { await r.close(); }
  });
  await check("read-only permission displays state without write controls", async () => {
    const r = await runtime({ permissions: ["account.read", "game.read"] }); try {
      assert.match(await r.panel.innerText(), /don’t have permission to change/); assert.equal(await r.panel.locator('[aria-label="Game status actions"] button').count(), 0); assert.equal(r.writes.length, 0);
    } finally { await r.close(); }
  });
  await check("missing read authority never requests lifecycle state", async () => {
    const r = await runtime({ permissions: ["account.read"] }); try {
      assert.equal(r.reads.length, 0); assert.equal(r.writes.length, 0); assert.equal(await r.panel.count(), 0);
    } finally { await r.close(); }
  });
  await check("server write denial clears available actions and shows only safe diagnostics", async () => {
    const r = await runtime({ mode: "denied" }); try {
      await perform(r, "Pause game");
      assert.match(await r.panel.innerText(), /do not have permission/);
      assert.equal(await r.panel.locator('[aria-label="Game status actions"] button').count(), 0);
      assert(!/private SQL/.test(await r.panel.innerText())); assert.equal(r.writes.length, 1);
    } finally { await r.close(); }
  });
  await check("invalid lifecycle response fails closed without revealing payload fields", async () => {
    const r = await runtime({ mode: "malformed" }); try {
      await r.panel.getByRole("alert").waitFor(); assert.equal(await r.panel.locator('[aria-label="Game status actions"] button').count(), 0);
      assert(!/private-lifecycle-canary|10000000-0000/.test(await r.panel.innerText()));
    } finally { await r.close(); }
  });
  await check("an active lifecycle with unavailable access does not say the game is open", async () => {
    const r = await runtime({ operationalStatus: "disabled" });
    try {
      await r.panel.getByText("Active · Play unavailable · Join code active", { exact: true }).waitFor();
      assert.equal(await r.panel.getByText(/^Open ·/u).count(), 0);
      assert.equal(r.writes.length, 0);
    } finally { await r.close(); }
  });
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 820, height: 1180 }]) {
    const dimensions = `${viewport.width}x${viewport.height}`;
    await check(`status and keyboard review stay usable at ${dimensions}`, async () => {
      const r = await runtime({ viewport, joinCodeStatus: "pending" });
      try {
        assert.equal(await r.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
        await r.panel.getByText("Open · Play available · Join code pending", { exact: true }).waitFor();
        assert.doesNotMatch(await r.panel.innerText(), /mutations|administrator service|lifecycle version/iu);
        const support = r.panel.getByText("Support details", { exact: true });
        const revision = r.panel.getByText("Class revision 1", { exact: true });
        assert.equal(await revision.isVisible(), false);
        await support.press("Enter");
        await revision.waitFor();
        await support.press("Enter");
        assert.equal(await revision.isVisible(), false);
        await r.panel.screenshot({ path: path.join(OUT, `game-status-${dimensions}.png`) });
        for (const action of ["Pause game", "End game", "Sign out Players"]) {
          await r.panel.getByRole("button", { name: action, exact: true }).press("Enter");
          const dialog = r.page.getByRole("alertdialog", { name: action, exact: true });
          assert.equal(await dialog.getByRole("button", { name: "Cancel", exact: true })
            .evaluate((button) => button === document.activeElement), true);
          if (action === "End game") {
            await dialog.screenshot({ path: path.join(OUT, `confirm-end-${dimensions}.png`) });
            for (let i = 0; i < 10; i += 1) { await r.page.keyboard.press("Tab"); assert.equal(await r.page.evaluate(() => Boolean(document.activeElement.closest('[role="alertdialog"]'))), true); }
          }
          await r.page.keyboard.press("Escape");
          await dialog.waitFor({ state: "detached" });
        }
        assert.equal(r.writes.length, 0);
        assert.deepEqual(r.errors, []);
      } finally { await r.close(); }
    });
  }
} finally {
  writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 2));
  writeFileSync(path.join(OUT, "picker-diagnostics.json"), JSON.stringify(pickerDiagnostics, null, 2));
  await browser.close(); await fixture.close();
}
console.log(JSON.stringify({ status: "pass", checks: results.length, evidence: OUT }));
