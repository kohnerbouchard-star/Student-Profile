import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { chromium } from "playwright";

import {
  ADMIN_V2_FIXTURE_ADMIN_ID,
  ADMIN_V2_FIXTURE_LONG_GAME_NAME,
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_FIXTURE_PERMISSIONS,
  ADMIN_V2_FIXTURE_SECOND_GAME_ID,
  ADMIN_V2_FIXTURE_SECOND_GAME_NAME,
  ADMIN_V2_RAW_BACKEND_DIAGNOSTIC,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EVIDENCE_DIR = path.resolve(
  process.env.ADMIN_V2_EVIDENCE_DIR || path.join(ROOT, "docs", "operations", "evidence", "admin-ui-v2-logs"),
);
const RESULT_PATH = path.join(EVIDENCE_DIR, "admin-v2-logs-browser-results.json");
const DEVICE_ID = "d0000000-0000-4000-8000-00000000000d";
const SESSION_STORAGE_KEY = "econovaria.admin.auth.v1";
const DEVICE_STORAGE_KEY = "econovaria.device.v1";
const LOG_PATH = `/games/${ADMIN_V2_FIXTURE_GAME_ID}/logs`;
const PRIVATE_UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const INTERNAL_OPAQUE_PATTERN = /ownership-record-opaque-123456/i;
const SECRET_PATTERN = /service[_-]?role|supabase_service_role_key|access[_-]?token|refresh[_-]?token|bearer\s|authorization\s*:|select\s+\*\s+from|backend\/.*:\d+|\beyJ[A-Za-z0-9_-]{10,}\.|\bsk-(?:proj-)?[A-Za-z0-9_-]{8,}|postgres(?:ql)?:\/\/|-----BEGIN .*PRIVATE KEY-----/i;

function auditRows({ many = false, korean = true } = {}) {
  const base = [
    {
      id: "21000000-0000-4000-8000-000000000001",
      eventId: "21000000-0000-4000-8000-000000000001",
      actorType: "staff",
      actorId: ADMIN_V2_FIXTURE_ADMIN_ID,
      action: "store.item.updated",
      targetType: "store_item",
      targetId: "22000000-0000-4000-8000-000000000002",
      metadata: {
        category: "store",
        status: "completed",
        reason: korean ? "교실 상점 가격 정책 검토 완료" : "Store policy reviewed",
        count: 3,
        itemKey: "beta-nort-sensor-board",
        ownerId: "ownership-record-opaque-123456",
        correlation: "018f4d2a-7c9b-7abc-bdef-1234567890ab",
        access_token: "Bearer test-auth-material-not-for-display",
        service_role: "service_role",
        apiKey: "sk-proj-test-secret-material-123456789",
        diagnosticNote: "postgresql://audit:secret-password@example.invalid/private",
        raw_sql: ADMIN_V2_RAW_BACKEND_DIAGNOSTIC,
        stack_trace: "Error: hidden\n    at handler (backend/index.ts:99:1)",
        malformed: { nested: true },
      },
      createdAt: "2026-08-07T05:12:00.000Z",
    },
    {
      id: "23000000-0000-4000-8000-000000000003",
      actorType: "player",
      actorId: "24000000-0000-4000-8000-000000000004",
      action: "attendance.scan.recorded",
      targetType: "attendance",
      targetId: "25000000-0000-4000-8000-000000000005",
      metadata: { success: true, source: "scanner", note: "정상 출석 처리" },
      createdAt: "2026-08-07T05:11:00.000Z",
    },
    {
      id: "26000000-0000-4000-8000-000000000006",
      actorType: "system",
      actorId: null,
      action: "progression.review.completed",
      targetType: "achievement",
      targetId: "27000000-0000-4000-8000-000000000007",
      metadata: { result: "approved", count: 1 },
      createdAt: "2026-08-07T05:10:00.000Z",
    },
  ];
  if (!many) return base;
  const rows = [...base];
  for (let index = rows.length; index < 200; index += 1) {
    rows.push({
      id: `28000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      actorType: index % 2 ? "staff" : "system",
      action: index % 3 ? `market.quote.observed.${index}` : `attendance.review.${index}`,
      targetType: index % 3 ? "market_asset" : "attendance",
      metadata: { status: index % 4 ? "completed" : "failed", count: index },
      createdAt: new Date(Date.UTC(2026, 7, 7, 4, 0, index % 60)).toISOString(),
    });
  }
  return rows;
}

function pagePayload(url, rows, { total = rows.length } = {}) {
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const pageSize = Math.max(1, Number(url.searchParams.get("pageSize") || 50));
  const search = String(url.searchParams.get("search") || "").toLowerCase();
  const action = String(url.searchParams.get("action") || "");
  const actorType = String(url.searchParams.get("actorType") || "");
  const targetType = String(url.searchParams.get("targetType") || "");
  const startAt = url.searchParams.get("startAt");
  const endAt = url.searchParams.get("endAt");
  let filtered = rows;
  if (search) filtered = filtered.filter((row) => String(row.action || "").toLowerCase().includes(search));
  if (action) filtered = filtered.filter((row) => row.action === action);
  if (actorType) filtered = filtered.filter((row) => row.actorType === actorType);
  if (targetType) filtered = filtered.filter((row) => row.targetType === targetType);
  if (startAt) filtered = filtered.filter((row) => Date.parse(row.createdAt) >= Date.parse(startAt));
  if (endAt) filtered = filtered.filter((row) => Date.parse(row.createdAt) <= Date.parse(endAt));
  const filteredTotal = search || action || actorType || targetType || startAt || endAt ? filtered.length : total;
  const start = (page - 1) * pageSize;
  const visible = filtered.slice(start, start + pageSize);
  const totalPages = Math.max(1, Math.ceil(filteredTotal / pageSize));
  return {
    data: {
      logs: visible,
      auditLogs: visible,
      total: filteredTotal,
      pagination: {
        page,
        pageSize,
        total: filteredTotal,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
      reviewStaffId: ADMIN_V2_FIXTURE_ADMIN_ID,
    },
  };
}

async function installSession(context, permissions, scenario) {
  const session = { ...createAdminV2FixtureSession(scenario), permissions: [...permissions] };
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
}

async function openLogs(browser, fixture, {
  viewport = { width: 1280, height: 720 },
  textScale = 100,
  rows = auditRows(),
  permissions = ADMIN_V2_FIXTURE_PERMISSIONS,
  mode = "ready",
} = {}) {
  const context = await browser.newContext({ viewport, colorScheme: "dark", reducedMotion: "reduce" });
  const runId = randomUUID();
  const scenario = mode === "two-classes" ? "overview-leaderboard" : "ready";
  await context.addCookies([
    { name: "admin-v2-scenario", value: scenario, url: fixture.origin, sameSite: "Lax" },
    { name: "admin-v2-run", value: runId, url: fixture.origin, sameSite: "Lax" },
  ]);
  await installSession(context, permissions, scenario);
  const logRequests = [];
  let readCount = 0;
  let changedFilterFailed = false;

  if (!permissions.includes("audit.read")) {
    await context.route("**/functions/v1/web-session-api/proxy/session/bootstrap", async (route) => {
      const session = createAdminV2FixtureSession("ready");
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: {
          admin: session.user,
          activeGame: session.activeGameSessions[0],
          games: session.activeGameSessions,
          permissions: permissions,
          roles: ["game_admin"],
          adminRole: "game_admin",
        } }),
      });
    });
  }

  await context.route(`**/functions/v1/web-session-api/proxy${LOG_PATH}**`, async (route) => {
    readCount += 1;
    const request = route.request();
    const url = new URL(request.url());
    logRequests.push({ method: request.method(), url: request.url(), headers: request.headers() });
    const failChangedFilter = mode === "changed-filter" && !changedFilterFailed
      && url.searchParams.get("search") === "attendance";
    if (mode === "failed" || mode === "stale" && readCount > 1 || failChangedFilter) {
      if (failChangedFilter) changedFilterFailed = true;
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        headers: { "x-request-id": `logs-${mode}`, "retry-after": "3" },
        body: JSON.stringify({
          error: { code: "UPSTREAM_UNAVAILABLE", message: ADMIN_V2_RAW_BACKEND_DIAGNOSTIC, retryable: true },
          diagnostic: ADMIN_V2_RAW_BACKEND_DIAGNOSTIC,
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(pagePayload(url, rows, { total: mode === "many" ? 200 : rows.length })),
    });
  });

  const page = await context.newPage();
  if (textScale === 200) {
    await page.route("**/admin/v2/styles/routes/logs.css", async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: `${await response.text()}\nhtml { font-size: 200%; }` });
    });
  }
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text());
  });
  await page.goto(`${fixture.origin}/admin/v2.html?game=${encodeURIComponent(ADMIN_V2_FIXTURE_GAME_ID)}#logs`, {
    waitUntil: "domcontentloaded",
    timeout: 15_000,
  });
  await page.locator("#adminSessionGate").waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
  return { context, page, errors, logRequests, getReadCount: () => readCount };
}

async function waitForState(page, state) {
  await page.locator(`.admin-logs-route[data-admin-v2-state="${state}"]`).waitFor({ state: "attached", timeout: 10_000 });
}

async function exposure(page) {
  return page.evaluate(() => {
    const attrs = [];
    for (const element of document.body.querySelectorAll("*")) {
      for (const attribute of element.attributes) {
        if (attribute.name.startsWith("data-") || attribute.name.startsWith("aria-") || ["href", "title"].includes(attribute.name)) {
          attrs.push(`${attribute.name}=${attribute.value}`);
        }
      }
    }
    return { text: document.body.innerText, attrs: attrs.join("\n") };
  });
}

async function assertNoLeakage(page, label) {
  const rendered = await exposure(page);
  assert.doesNotMatch(rendered.text, PRIVATE_UUID_PATTERN, `${label} visible UUID leak`);
  assert.doesNotMatch(rendered.attrs, PRIVATE_UUID_PATTERN, `${label} attribute UUID leak`);
  assert.doesNotMatch(rendered.text, INTERNAL_OPAQUE_PATTERN, `${label} visible opaque ownership identifier leak`);
  assert.doesNotMatch(rendered.attrs, INTERNAL_OPAQUE_PATTERN, `${label} attribute opaque ownership identifier leak`);
  assert.doesNotMatch(rendered.text, SECRET_PATTERN, `${label} secret/diagnostic leak`);
  assert.doesNotMatch(rendered.attrs, SECRET_PATTERN, `${label} secret/diagnostic attribute leak`);
  assert.doesNotMatch(rendered.text, /\[object Object\]|\bNaN\b|\bInfinity\b/, `${label} malformed metadata rendering`);
}

async function assertNoDocumentOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  assert.ok(metrics.document <= metrics.viewport + 1, `${label} document overflow: ${JSON.stringify(metrics)}`);
  assert.ok(metrics.body <= metrics.viewport + 1, `${label} body overflow: ${JSON.stringify(metrics)}`);
}

export async function verifyChangedLogsFilterRecovery(browser, fixture) {
  const runtime = await openLogs(browser, fixture, { rows: auditRows({ many: true }), mode: "changed-filter" });
  try {
    await waitForState(runtime.page, "ready");
    const logs = runtime.page.locator(".admin-logs-route");
    const rows = logs.locator(".admin-data-table__row");
    const summary = logs.getByRole("region", { name: "Audit log summary" });
    const pagination = logs.getByRole("navigation", { name: "Audit log pagination" });
    const filter = logs.getByRole("form", { name: "Audit log filters" });
    const search = filter.getByLabel("Search action text");
    const actor = filter.getByLabel("Actor type");
    const pageSize = filter.getByLabel("Rows per page");
    assert.equal(await rows.count(), 50);
    assert.equal(await summary.locator("output").first().textContent(), "200");
    assert.match(await pagination.innerText(), /Page 1 of 4/);

    await search.fill("attendance");
    await actor.selectOption("player");
    await pageSize.selectOption("25");
    await filter.getByRole("button", { name: "Apply filters", exact: true }).click();
    await waitForState(runtime.page, "failed");
    await logs.getByText("Audit logs are unavailable", { exact: true }).waitFor({ state: "visible" });
    assert.equal(await rows.count(), 0);
    assert.equal(await summary.count(), 0);
    assert.equal(await pagination.count(), 0);
    assert.equal(await search.inputValue(), "attendance");
    assert.equal(await actor.inputValue(), "player");
    assert.equal(await pageSize.inputValue(), "25");
    await assertNoLeakage(runtime.page, "changed-filter-failed");

    await logs.getByRole("button", { name: "Retry logs", exact: true }).click();
    await waitForState(runtime.page, "ready");
    assert.equal(await rows.count(), 1);
    assert.match(await rows.first().innerText(), /attendance\.scan\.recorded/);
    assert.equal(await summary.locator("output").first().textContent(), "1");
    assert.match(await pagination.innerText(), /Page 1 of 1/);
    const narrowed = runtime.logRequests
      .map(({ method, url }) => ({ method, query: Object.fromEntries(new URL(url).searchParams) }))
      .filter(({ query }) => query.search === "attendance");
    const query = { page: "1", pageSize: "25", search: "attendance", actorType: "player" };
    assert.deepEqual(narrowed, [{ method: "GET", query }, { method: "GET", query }]);
    assert.deepEqual(runtime.errors, []);
    await assertNoLeakage(runtime.page, "changed-filter-recovered");
    return { scenario: "changed-filter-failure-and-retry", passed: true };
  } finally {
    await runtime.context.close();
  }
}

function denseAuditRows() {
  const rows = auditRows({ many: true });
  rows[0].metadata.reason += ` · ${"KoreanEnglishClassroomOperationalRecord".repeat(5)}`;
  rows[0].metadata.status = `Completed ${"긴교실운영기록결과".repeat(8)}`;
  return rows;
}

async function verifyLogsLayout(runtime, { width, textScale, reflowed, capture }) {
  const { page, logRequests } = runtime;
  await waitForState(page, "ready");
  const logs = page.locator(".admin-logs-route");
  const table = logs.locator(".admin-data-table__scroll");
  const form = logs.getByRole("form", { name: "Audit log filters" });
  const dateStart = form.getByLabel("From", { exact: true });
  const dateEnd = form.getByLabel("To", { exact: true });
  const apply = form.getByRole("button", { name: "Apply filters", exact: true });
  const clear = form.getByRole("button", { name: "Clear filters", exact: true });
  const sort = logs.getByRole("button", { name: "Sort by Timestamp, ascending" });
  const focusIsOn = (control) => control.evaluate((element) => element === document.activeElement);
  const longRow = logs.getByRole("row").filter({ hasText: "교실 상점 가격 정책 검토 완료" });
  const metadata = longRow.locator('[data-column="metadata"]');
  const outcome = longRow.locator(".admin-logs-route__status");

  assert.equal(await page.locator(".admin-page-frame__eyebrow").textContent(), ADMIN_V2_FIXTURE_LONG_GAME_NAME);
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), `${16 * textScale / 100}px`);
  await assertNoDocumentOverflow(page, "Logs reflow");
  assert.equal(await table.evaluate((element) => element.scrollWidth <= element.clientWidth + 1), true);
  assert.equal(await longRow.evaluate((element) => getComputedStyle(element).display), reflowed ? "grid" : "table-row");
  assert.match(await metadata.innerText(), /KoreanEnglishClassroomOperationalRecord/);
  assert.equal(await metadata.evaluate((element) => element.scrollWidth <= element.clientWidth + 1), true);
  assert.equal(await outcome.evaluate((element) => element.scrollWidth <= element.clientWidth + 1), true);
  assert.equal(await form.evaluate((element) => element.scrollWidth <= element.clientWidth + 1), true);

  await form.getByLabel("Rows per page", { exact: true }).focus();
  await page.keyboard.press("Tab");
  assert.equal(await focusIsOn(apply), true);
  await capture?.("filters");
  await page.keyboard.press("Tab");
  assert.equal(await focusIsOn(clear), true);
  await page.keyboard.press("Tab");
  assert.equal(await focusIsOn(sort), true);
  await page.keyboard.press("Enter");
  assert.equal(await focusIsOn(logs.getByRole("button", { name: "Sort by Timestamp, descending" })), true);
  await longRow.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await capture?.("rows");
  await metadata.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await capture?.("metadata");

  const detailButton = longRow.getByRole("button", { name: "View details", exact: true });
  await detailButton.focus();
  const position = () => detailButton.evaluate((node) => node.getBoundingClientRect().top);
  const beforeDetail = await position();
  const readsBeforeDetail = logRequests.length;
  await page.keyboard.press("Enter");
  const detail = page.getByRole("dialog", { name: "Activity details" });
  await detail.waitFor();
  const detailText = await detail.innerText();
  assert.match(detailText, /store\.item\.updated/);
  assert.match(detailText, /교실 상점 가격 정책 검토 완료/);
  assert.match(detailText, /KoreanEnglishClassroomOperationalRecord/);
  assert.doesNotMatch(detailText, PRIVATE_UUID_PATTERN);
  assert.doesNotMatch(detailText, SECRET_PATTERN);
  const close = detail.getByRole("button", { name: "Close dialog" });
  await detail.evaluate(async (panel) => {
    await Promise.allSettled(panel.getAnimations().map(({ finished }) => finished));
  });
  const closeBounds = await close.boundingBox();
  assert.ok(closeBounds && closeBounds.x >= -1 && closeBounds.x + closeBounds.width <= width + 1 && closeBounds.y >= 0, JSON.stringify({ width, textScale, closeBounds }));
  assert.equal(await detail.locator(".admin-dialog__body").evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true);
  if (width === 390 && textScale === 200) {
    const body = detail.getByRole("region", { name: "Recorded activity" });
    await body.focus();
    assert.equal(await focusIsOn(body), true);
    await body.press("End");
    await page.waitForFunction(() => {
      const panel = document.querySelector(".admin-logs-drawer .admin-dialog__body");
      return panel && panel.scrollHeight - panel.scrollTop <= panel.clientHeight + 2;
    });
    assert.ok(await close.isVisible());
  }
  await capture?.("detail");
  await page.keyboard.press("Escape");
  await detail.waitFor({ state: "detached" });
  assert.equal(await focusIsOn(detailButton), true);
  assert.ok(Math.abs(await position() - beforeDetail) <= 1);
  assert.equal(logRequests.length, readsBeforeDetail);

  const initialReadCount = logRequests.length;
  await dateStart.fill("2026-08-02T09:00");
  await dateEnd.fill("2026-08-01T09:00");
  await apply.press("Enter");
  assert.equal(await focusIsOn(dateEnd), true);
  assert.equal(await dateEnd.getAttribute("aria-invalid"), "true");
  assert.equal(logRequests.length, initialReadCount);

  await dateEnd.fill("2026-08-03T09:00");
  const instants = await Promise.all([dateStart, dateEnd].map((control) => (
    control.evaluate((element) => new Date(element.value).toISOString())
  )));
  await apply.press("Enter");
  await waitForState(page, "empty");
  await logs.getByText("No activity matches these filters", { exact: true }).waitFor();
  assert.equal(await focusIsOn(apply), true);
  const query = Object.fromEntries(new URL(logRequests.at(-1).url).searchParams);
  assert.deepEqual([query.startAt, query.endAt], instants);

  await clear.press("Enter");
  await waitForState(page, "ready");
  assert.equal(await focusIsOn(clear), true);
  assert.equal(new URL(logRequests.at(-1).url).searchParams.has("startAt"), false);
  assert.equal(logRequests.every(({ method }) => method === "GET"), true);
  await assertNoLeakage(page, "Logs reflow");
  assert.deepEqual(runtime.errors, []);
  return table.evaluate((element) => ({
    documentWidth: document.documentElement.scrollWidth,
    tableWidth: element.clientWidth,
    tableScrollWidth: element.scrollWidth,
  }));
}

async function verifyLogsClassSwitch(browser, fixture) {
  const runtime = await openLogs(browser, fixture, { mode: "two-classes" });
  const { context, page, logRequests } = runtime;
  const secondPath = `/games/${ADMIN_V2_FIXTURE_SECOND_GAME_ID}/logs`;
  const secondRead = Promise.withResolvers();
  const allowSecondRead = Promise.withResolvers();
  try {
    await context.route(`**/functions/v1/web-session-api/proxy${secondPath}**`, async (route) => {
      const request = route.request();
      logRequests.push({ method: request.method(), url: request.url(), headers: request.headers() });
      secondRead.resolve();
      await allowSecondRead.promise;
      const secondRow = { ...auditRows()[0], action: "southbank.attendance.reviewed", metadata: { reason: "Second classroom record" } };
      await route.fulfill({ json: pagePayload(new URL(request.url()), [secondRow]) });
    });
    await waitForState(page, "ready");
    const logs = page.locator(".admin-logs-route");
    assert.equal(await logs.locator(".admin-page-frame__eyebrow").textContent(), ADMIN_V2_FIXTURE_LONG_GAME_NAME);
    await logs.getByText("store.item.updated", { exact: true }).waitFor();
    await page.getByRole("button", { name: /^Select game,/ }).press("Enter");
    await page.getByRole("dialog", { name: "Select game" })
      .getByRole("button", { name: new RegExp(ADMIN_V2_FIXTURE_SECOND_GAME_NAME) }).press("Enter");
    await page.waitForURL((url) => url.searchParams.get("game") === ADMIN_V2_FIXTURE_SECOND_GAME_ID && url.hash === "#logs");
    await waitForState(page, "initial-loading");
    assert.equal(await logs.getByText("store.item.updated", { exact: true }).count(), 0);
    assert.equal(await logs.locator(".admin-page-frame__eyebrow").textContent(), ADMIN_V2_FIXTURE_SECOND_GAME_NAME);
    allowSecondRead.resolve();
    await secondRead.promise;
    await waitForState(page, "ready");
    await logs.getByText("southbank.attendance.reviewed", { exact: true }).waitFor();
    assert.equal(await logs.getByText("store.item.updated", { exact: true }).count(), 0);
    await logs.getByRole("button", { name: "View details", exact: true }).press("Enter");
    const drawer = page.getByRole("dialog", { name: "Activity details" });
    await drawer.getByText("Second classroom record", { exact: true }).waitFor();
    assert.equal(await drawer.getByText("교실 상점 가격 정책 검토 완료", { exact: true }).count(), 0);
    const first = logRequests[0], last = logRequests.at(-1);
    assert.ok(new URL(first.url).pathname.endsWith(LOG_PATH));
    assert.ok(new URL(last.url).pathname.endsWith(secondPath));
    assert.equal(first.headers["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
    assert.equal(last.headers["x-econovaria-game-id"], ADMIN_V2_FIXTURE_SECOND_GAME_ID);
    assert.ok(logRequests.every(({ method }) => method === "GET"));
    assert.deepEqual(runtime.errors, []);
    return { scenario: "class-switch-isolation", passed: true };
  } finally {
    allowSecondRead.resolve();
    await context.close();
  }
}

async function runStandaloneLogsSmoke() {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const results = [];
  const fixture = await startAdminV2FixtureServer({ repositoryRoot: ROOT });
  const browser = await chromium.launch({ headless: true });
  try {
    {
      const runtime = await openLogs(browser, fixture);
      await waitForState(runtime.page, "ready");
      await runtime.page.getByRole("heading", { level: 1, name: "Logs", exact: true }).waitFor({ state: "visible" });
      assert.equal(await runtime.page.locator(".admin-logs-route .admin-data-table__row").count(), 3);
      assert.match(await runtime.page.locator("body").innerText(), /교실 상점 가격 정책 검토 완료/);
      assert.match(await runtime.page.locator("body").innerText(), /Activity records are read-only/);
      assert.equal(runtime.logRequests.every((request) => request.method === "GET"), true);
      assert.equal(runtime.logRequests.every((request) => !request.headers.authorization), true);
      assert.equal(runtime.logRequests.every((request) => !request.headers["idempotency-key"]), true);
      await assertNoLeakage(runtime.page, "ready");
      assert.deepEqual(runtime.errors, []);
      await runtime.page.screenshot({ path: path.join(EVIDENCE_DIR, "logs-ready-1280x720.png"), animations: "disabled" });
      results.push({ scenario: "ready", passed: true });
      await runtime.context.close();
    }

    {
      const runtime = await openLogs(browser, fixture, { rows: [] });
      await waitForState(runtime.page, "empty");
      assert.match(await runtime.page.locator("body").innerText(), /No activity recorded/);
      await assertNoLeakage(runtime.page, "empty");
      results.push({ scenario: "empty", passed: true });
      await runtime.context.close();
    }

    {
      const runtime = await openLogs(browser, fixture, { rows: auditRows({ many: true }), mode: "many" });
      await waitForState(runtime.page, "ready");
      assert.equal(await runtime.page.locator(".admin-logs-route .admin-data-table__row").count(), 50);
      await runtime.page.getByLabel("Search action text").fill("attendance");
      await runtime.page.getByLabel("Rows per page", { exact: true }).selectOption("100");
      await runtime.page.getByRole("button", { name: "Apply filters" }).click();
      await waitForState(runtime.page, "ready");
      const query = new URL(runtime.logRequests.at(-1).url).searchParams;
      assert.equal(query.get("search"), "attendance");
      assert.equal(query.get("pageSize"), "100");
      await runtime.page.waitForFunction(() => document.querySelectorAll(".admin-logs-route .admin-data-table__row").length === 67);
      assert.ok((await runtime.page.locator('.admin-logs-route td[data-column="action"] code').allTextContents())
        .every((action) => action.startsWith("attendance.")));
      await assertNoLeakage(runtime.page, "filtering");
      await runtime.page.getByRole("button", { name: "Clear filters", exact: true }).click();
      await runtime.page.getByText("Page 1 of 2", { exact: true }).waitFor();
      await runtime.page.getByRole("button", { name: "Next", exact: true }).click();
      await runtime.page.getByText("Page 2 of 2", { exact: true }).waitFor();
      assert.equal(new URL(runtime.logRequests.at(-1).url).searchParams.get("page"), "2");
      assert.equal(runtime.logRequests.every(({ method }) => method === "GET"), true);
      results.push({ scenario: "filtering-large-volume", passed: true });
      await runtime.context.close();
    }

    {
      const runtime = await openLogs(browser, fixture, { mode: "stale" });
      await waitForState(runtime.page, "ready");
      await runtime.page.locator(".admin-logs-route").getByRole("button", { name: "Refresh", exact: true }).click();
      await waitForState(runtime.page, "stale");
      assert.match(await runtime.page.locator("body").innerText(), /Showing the last activity records loaded/);
      assert.equal(await runtime.page.locator(".admin-logs-route .admin-data-table__row").count(), 3);
      await assertNoLeakage(runtime.page, "stale");
      results.push({ scenario: "stale-safe-error", passed: true });
      await runtime.context.close();
    }

    results.push(await verifyChangedLogsFilterRecovery(browser, fixture));
    results.push(await verifyLogsClassSwitch(browser, fixture));

    {
      const permissions = ADMIN_V2_FIXTURE_PERMISSIONS.filter((permission) => permission !== "audit.read");
      const runtime = await openLogs(browser, fixture, { permissions });
      await runtime.page.getByText("Logs access restricted", { exact: true }).waitFor({ state: "visible", timeout: 10_000 });
      assert.equal(runtime.getReadCount(), 0);
      assert.equal(await runtime.page.locator(".admin-logs-route").count(), 0);
      results.push({ scenario: "permission-denied", passed: true });
      await runtime.context.close();
    }

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 1024, height: 540 },
      { width: 768, height: 960 },
      { width: 390, height: 844 },
      { width: 360, height: 844 },
      { width: 320, height: 568 },
    ]) {
      const scales = [320, 1024].includes(viewport.width) ? [100] : [100, 200];
      for (const textScale of scales) {
        const size = `${viewport.width}x${viewport.height}-${textScale}`;
        const runtime = await openLogs(browser, fixture, { viewport, textScale, rows: denseAuditRows(), mode: "many" });
        try {
          const widths = await verifyLogsLayout(runtime, {
            width: viewport.width,
            textScale,
            reflowed: viewport.width < 1440 || textScale === 200,
            capture: textScale === 100 ? (section) => runtime.page.screenshot({
              path: path.join(EVIDENCE_DIR, `logs-${section}-${size}.png`),
              animations: "disabled",
            }) : null,
          });
          results.push({ scenario: `layout-${size}`, passed: true, widths });
        } finally {
          await runtime.context.close();
        }
      }
    }
  } finally {
    await browser.close();
    await fixture.close();
  }

  writeFileSync(RESULT_PATH, `${JSON.stringify({ passed: true, results }, null, 2)}\n`);
  console.log(`Admin V2 Logs browser smoke passed (${results.length} scenarios).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await runStandaloneLogsSmoke();
}
