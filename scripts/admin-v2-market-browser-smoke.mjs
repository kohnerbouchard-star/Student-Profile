import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, webkit } from "playwright";

import {
  ADMIN_V2_FIXTURE_ADMIN_ID,
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_FIXTURE_MARKET_ASSET_ID,
  ADMIN_V2_FIXTURE_MARKET_NO_HISTORY_ASSET_ID,
  ADMIN_V2_RAW_BACKEND_DIAGNOSTIC,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = path.resolve(SCRIPT_DIRECTORY, "..");
const STATIC_ROOT = path.resolve(
  REPOSITORY_ROOT,
  String(process.env.ADMIN_V2_STATIC_ROOT || ".").trim() || ".",
);
const EVIDENCE_DIRECTORY = path.resolve(
  process.env.ADMIN_V2_EVIDENCE_DIR
    || path.join(REPOSITORY_ROOT, "docs", "operations", "evidence", "admin-ui-v2-market"),
);
const RESULT_PATH = path.join(EVIDENCE_DIRECTORY, "admin-v2-market-browser-results.json");
const VIEWPORTS = Object.freeze([
  Object.freeze({ width: 1440, height: 900 }),
  Object.freeze({ width: 1280, height: 720 }),
  Object.freeze({ width: 1024, height: 768 }),
  Object.freeze({ width: 768, height: 1024 }),
  Object.freeze({ width: 390, height: 844 }),
  Object.freeze({ width: 320, height: 568 }),
  Object.freeze({ width: 1024, height: 540 }),
]);
const DEFAULT_VIEWPORT = Object.freeze({ width: 1280, height: 720 });
const DEVICE_ID = "a0000000-0000-4000-8000-00000000000a";
const SESSION_STORAGE_KEY = "econovaria.admin.auth.v1";
const DEVICE_STORAGE_KEY = "econovaria.device.v1";
const MARKET_BASE_PATH = `/games/${ADMIN_V2_FIXTURE_GAME_ID}/market`;
const MARKET_ASSETS_PATH = `${MARKET_BASE_PATH}/assets`;
const MARKET_TRADES_PATH = `${MARKET_BASE_PATH}/trades/recent`;
const MARKET_EVENTS_PATH = `${MARKET_BASE_PATH}/events`;
const PRIVATE_UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const SECURITY_WARNING_PATTERN = /content security policy|trusted\s*types?|trustedtype|refused to (?:execute|load|apply|connect)/i;
const RAW_DETAIL_FRAGMENTS = Object.freeze([
  ADMIN_V2_RAW_BACKEND_DIAGNOSTIC,
  "SELECT * FROM",
  "service_role",
  "SUPABASE_SERVICE_ROLE_KEY",
  "backend/supabase",
  "UPSTREAM_UNAVAILABLE",
  "MFA_REQUIRED",
]);

mkdirSync(EVIDENCE_DIRECTORY, { recursive: true });

const browserEngine = process.env.ADMIN_V2_MARKET_BROWSER === "webkit" ? webkit : chromium;
const browserExecutablePath = process.env.ADMIN_V2_MARKET_BROWSER_EXECUTABLE;
const checkFilter = process.env.ADMIN_V2_MARKET_CHECK;
const checks = [];
const evidence = [];
const diagnostics = [];
const resourceManifest = new Map();

function screenshotName(state, viewport = DEFAULT_VIEWPORT) {
  return `market-${state}-${viewport.width}x${viewport.height}.png`;
}

function relativeEvidence(destination) {
  return path.relative(REPOSITORY_ROOT, destination);
}

async function capture(page, state, viewport = DEFAULT_VIEWPORT) {
  const destination = path.join(EVIDENCE_DIRECTORY, screenshotName(state, viewport));
  await page.screenshot({ path: destination, fullPage: false, animations: "disabled" });
  evidence.push(relativeEvidence(destination));
  return destination;
}

async function waitUntil(predicate, label, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function runtimeRecorder(page) {
  const errors = [];
  const securityWarnings = [];
  const failedRequests = [];
  const httpFailures = [];
  const resources = [];

  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
    if (SECURITY_WARNING_PATTERN.test(message.text())) {
      securityWarnings.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("requestfailed", (request) => {
    failedRequests.push(`${request.method()} ${request.url()} ${request.failure()?.errorText || "request failed"}`);
  });
  page.on("response", (response) => {
    const url = response.url();
    const pathname = new URL(url).pathname;
    const contentType = response.headers()["content-type"] || "";
    const extension = path.extname(pathname).toLowerCase();
    const kind = [".js", ".mjs"].includes(extension)
      ? "javascript"
      : extension === ".css"
        ? "css"
        : [".svg", ".webp", ".png", ".jpg", ".jpeg", ".gif"].includes(extension)
          ? "image"
          : "other";
    resources.push({ url, pathname, status: response.status(), contentType, kind });
    if (response.status() >= 400) {
      httpFailures.push({
        method: response.request().method(),
        url,
        status: response.status(),
        fixtureErrorCode: response.headers()["x-fixture-error-code"] || "",
        retryAfter: response.headers()["retry-after"] || "",
      });
    }
  });
  return { errors, securityWarnings, failedRequests, httpFailures, resources };
}

async function createRuntime(browser, fixture, scenario, viewport = DEFAULT_VIEWPORT, {
  seedSession = true,
  includeGame = true,
  hash = "market",
  configureContext,
} = {}) {
  const runId = randomUUID();
  const context = await browser.newContext({
    viewport,
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  await context.addCookies([
    { name: "admin-v2-scenario", value: scenario, url: fixture.origin, sameSite: "Lax" },
    { name: "admin-v2-run", value: runId, url: fixture.origin, sameSite: "Lax" },
  ]);
  await context.addInitScript(({ sessionKey, deviceKey, session, deviceId }) => {
    try {
      if (session) window.sessionStorage.setItem(sessionKey, JSON.stringify(session));
      else window.sessionStorage.removeItem(sessionKey);
      window.localStorage.setItem(deviceKey, deviceId);
    } catch (_error) {
      // Originless init-script executions cannot access storage. The fixture
      // document receives the state before application scripts execute.
    }
  }, {
    sessionKey: SESSION_STORAGE_KEY,
    deviceKey: DEVICE_STORAGE_KEY,
    session: seedSession ? createAdminV2FixtureSession(scenario) : null,
    deviceId: DEVICE_ID,
  });

  const page = await context.newPage();
  const recorded = runtimeRecorder(page);
  await configureContext?.(context);
  const query = includeGame ? `?game=${encodeURIComponent(ADMIN_V2_FIXTURE_GAME_ID)}` : "";
  const fragment = hash ? `#${hash}` : "";
  await page.goto(`${fixture.origin}/admin/v2.html${query}${fragment}`, {
    waitUntil: "domcontentloaded",
    timeout: 15_000,
  });
  return {
    context,
    page,
    runId,
    scenario,
    ...recorded,
    async close() {
      const resources = [...new Map(
        recorded.resources.map((entry) => [
          `${entry.pathname}|${entry.status}|${entry.contentType}|${entry.kind}`,
          {
            pathname: entry.pathname,
            status: entry.status,
            contentType: entry.contentType,
            kind: entry.kind,
          },
        ]),
      ).entries()];
      resources.forEach(([key, entry]) => resourceManifest.set(key, entry));
      diagnostics.push({
        scenario,
        errors: [...recorded.errors],
        securityWarnings: [...recorded.securityWarnings],
        failedRequests: [...recorded.failedRequests],
        httpFailures: [...recorded.httpFailures],
        resourceCount: resources.length,
      });
      await context.close();
    },
  };
}

async function waitForSessionGateRelease(page) {
  const gate = page.locator("#adminSessionGate");
  if (await gate.count()) await gate.waitFor({ state: "detached", timeout: 10_000 });
}

async function waitForMarketState(page, state, timeout = 10_000) {
  await page.locator(`.admin-market-route[data-admin-v2-state="${state}"]`)
    .waitFor({ state: "attached", timeout });
}

async function waitForReady(page, timeout = 10_000) {
  await waitForMarketState(page, "ready", timeout);
  await waitForSessionGateRelease(page);
  await page.getByRole("heading", { level: 1, name: "Market Monitor", exact: true })
    .waitFor({ state: "visible", timeout });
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

async function assertNoPrivateIdsOrRawDetails(page, label) {
  const exposure = await page.evaluate(() => {
    const attributes = [];
    for (const element of document.body.querySelectorAll("*")) {
      for (const attribute of element.attributes) {
        if (
          attribute.name === "title"
          || attribute.name.startsWith("aria-")
          || attribute.name.startsWith("data-")
          || ["href", "src", "action"].includes(attribute.name)
        ) {
          attributes.push(`${attribute.name}=${attribute.value}`);
        }
      }
    }
    return { text: document.body.innerText, attributes };
  });
  assert.doesNotMatch(exposure.text, PRIVATE_UUID_PATTERN, `${label} rendered a private UUID in visible text`);
  assert.doesNotMatch(exposure.attributes.join("\n"), PRIVATE_UUID_PATTERN, `${label} rendered a private UUID in an exposed attribute`);
  assert.equal(exposure.text.includes(ADMIN_V2_FIXTURE_GAME_ID), false, `${label} rendered the game UUID`);
  assert.equal(exposure.text.includes(ADMIN_V2_FIXTURE_ADMIN_ID), false, `${label} rendered the administrator UUID`);
  assert.doesNotMatch(exposure.text, /\[object Object\]|\bNaN\b|\bInfinity\b/, `${label} rendered malformed optional metadata`);
  for (const fragment of RAW_DETAIL_FRAGMENTS) {
    assert.equal(
      exposure.text.toLowerCase().includes(fragment.toLowerCase()),
      false,
      `${label} rendered raw backend detail: ${fragment}`,
    );
  }
}

function expectedResourceConsoleError(entry) {
  return /^console: Failed to load resource: the server responded with a status of \d+ \(.+\)$/i.test(entry);
}

async function assertCleanRuntime(runtime, label, {
  expectedHttpStatuses = [],
  allowRedirectAbort = false,
} = {}) {
  const allowedStatuses = new Set(expectedHttpStatuses);
  const unexpectedHttp = runtime.httpFailures.filter((failure) => !allowedStatuses.has(failure.status));
  assert.deepEqual(unexpectedHttp, [], `${label} had unexpected HTTP failures`);
  const unexpectedConsole = runtime.errors.filter((entry) => {
    return !(allowedStatuses.size > 0 && expectedResourceConsoleError(entry));
  });
  assert.deepEqual(unexpectedConsole, [], `${label} emitted browser errors:\n${unexpectedConsole.join("\n")}`);
  const unexpectedFailed = allowRedirectAbort
    ? runtime.failedRequests.filter((entry) => !/net::ERR_ABORTED$/i.test(entry))
    : runtime.failedRequests;
  assert.deepEqual(unexpectedFailed, [], `${label} emitted failed requests:\n${unexpectedFailed.join("\n")}`);
  assert.deepEqual(
    runtime.securityWarnings,
    [],
    `${label} emitted CSP or Trusted Types warnings:\n${runtime.securityWarnings.join("\n")}`,
  );

  const typedResources = runtime.resources.filter(({ kind }) => kind !== "other");
  assert.ok(typedResources.some(({ kind }) => kind === "javascript"), `${label} loaded no JavaScript modules`);
  assert.ok(typedResources.some(({ kind }) => kind === "css"), `${label} loaded no CSS`);
  for (const resource of typedResources) {
    if (resource.status >= 400 && allowedStatuses.has(resource.status)) continue;
    assert.ok(resource.status >= 200 && resource.status < 400, `${label} failed to load ${resource.url}`);
    if (resource.kind === "javascript") {
      assert.match(resource.contentType, /^(?:application|text)\/javascript\b/i, `${label} invalid JavaScript MIME: ${resource.url}`);
    } else if (resource.kind === "css") {
      assert.match(resource.contentType, /^text\/css\b/i, `${label} invalid CSS MIME: ${resource.url}`);
    } else if (resource.kind === "image") {
      assert.match(resource.contentType, /^image\//i, `${label} invalid image MIME: ${resource.url}`);
    }
  }
}

function marketRequests(fixture, runId) {
  return fixture.requestsFor(runId).filter((request) => request.pathname.startsWith(`${MARKET_BASE_PATH}/`));
}

function assertSameOriginBffRequests(fixture, runId, label) {
  const requests = marketRequests(fixture, runId);
  assert.ok(requests.length > 0, `${label} did not reach the Market BFF`);
  for (const request of requests) {
    assert.equal(request.method, "GET", `${label} issued a non-read-only Market request`);
    assert.equal(request.authorization, "", `${label} sent a browser-readable bearer token`);
    assert.match(request.apikey, /^sb_publishable_/, `${label} omitted the publishable key`);
    assert.equal(request.deviceId, DEVICE_ID, `${label} omitted the device binding`);
    assert.equal(request.gameId, ADMIN_V2_FIXTURE_GAME_ID, `${label} omitted the selected game scope`);
    assert.equal(request.csrfToken, "", `${label} sent a mutation CSRF token on a read-only route`);
    assert.equal(request.idempotencyKey, "", `${label} sent a mutation idempotency key on a read-only route`);
  }
}

function assertInitialMarketRequests(fixture, runId, label) {
  const paths = marketRequests(fixture, runId)
    .map(({ pathname, search }) => `${pathname}${search || ""}`)
    .sort();
  assert.deepEqual(paths, [
    `${MARKET_ASSETS_PATH}?include=quotes`,
    `${MARKET_EVENTS_PATH}?status=active,recent`,
    `${MARKET_TRADES_PATH}?scope=all-players`,
  ].sort(), `${label} used the wrong initial Market reads`);
}

async function labelledControl(page, patterns, label) {
  for (const pattern of patterns) {
    const control = page.getByLabel(pattern).first();
    if (await control.count()) return control;
  }
  throw new Error(`${label} control was not rendered.`);
}

function instrumentRows(page) {
  return page.locator(".admin-market-route .admin-data-table__row");
}

async function assertResponsiveDirectory(page, viewport, label) {
  await assertNoHorizontalOverflow(page, label);
  const rows = instrumentRows(page);
  assert.equal(await rows.count(), 3, `${label} rendered the wrong instrument count`);
  const bodyText = await page.locator("body").innerText();
  assert.match(bodyText, /Northreach Intercontinental Renewable Infrastructure/);
  assert.match(bodyText, /한울 지역 공동체의 초소형 정밀 부품/);
  assert.match(bodyText, /9,876,543,210/);
  assert.match(bodyText, /Positive|Up|\+7\.39%/i, `${label} did not expose positive movement text`);
  assert.match(bodyText, /Negative|Down|-87\.5/i, `${label} did not expose negative movement text`);
  assert.match(bodyText, /Flat|Unchanged|0(?:\.0+)?%/i, `${label} did not expose flat movement text`);

  if (viewport.width <= 768) {
    const rowMetrics = await rows.evaluateAll((elements) => elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        width: rect.width,
        scrollWidth: element.scrollWidth,
      };
    }));
    assert.ok(rowMetrics.every(({ left, right }) => left >= -1 && right <= viewport.width + 1), `${label} cards escaped the viewport`);
    assert.ok(rowMetrics.every(({ width, scrollWidth }) => scrollWidth <= width + 1), `${label} cards overflow internally`);
  }
}

async function assertShortNavigationRail(page, label) {
  const metrics = await page.evaluate(() => {
    const scroller = document.querySelector(".admin-navigation__scroller");
    const footer = document.querySelector(".admin-navigation__footer");
    const finalRoute = document.querySelector('.admin-navigation__link[data-route="logs"]');
    if (!scroller || !footer || !finalRoute) return null;
    const footerBefore = footer.getBoundingClientRect();
    const style = getComputedStyle(scroller);
    scroller.scrollTop = scroller.scrollHeight;
    const footerAfter = footer.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    const finalRouteRect = finalRoute.getBoundingClientRect();
    return {
      overflowY: style.overflowY,
      clientHeight: scroller.clientHeight,
      scrollHeight: scroller.scrollHeight,
      atBottom: Math.abs(scroller.scrollTop + scroller.clientHeight - scroller.scrollHeight) <= 2,
      finalRouteVisible: finalRouteRect.top >= scrollerRect.top - 1
        && finalRouteRect.bottom <= scrollerRect.bottom + 1,
      footerStable: Math.abs(footerAfter.top - footerBefore.top) <= 1,
      footerVisible: footerAfter.top >= 0 && footerAfter.bottom <= window.innerHeight + 1,
    };
  });
  assert.ok(metrics, `${label} did not render the navigation rail`);
  assert.match(metrics.overflowY, /^(?:auto|scroll)$/i, `${label} rail did not retain bounded overflow: ${JSON.stringify(metrics)}`);
  assert.ok(metrics.scrollHeight > metrics.clientHeight + 1, `${label} rail did not remain vertically scrollable: ${JSON.stringify(metrics)}`);
  assert.equal(metrics.atBottom, true, `${label} rail did not reach its final route: ${JSON.stringify(metrics)}`);
  assert.equal(metrics.finalRouteVisible, true, `${label} final route remained unreachable: ${JSON.stringify(metrics)}`);
  assert.equal(metrics.footerStable, true, `${label} game footer moved with the route scroller: ${JSON.stringify(metrics)}`);
  assert.equal(metrics.footerVisible, true, `${label} game footer escaped the short viewport: ${JSON.stringify(metrics)}`);
}

async function detailOpener(page, ticker) {
  const row = instrumentRows(page).filter({ hasText: ticker }).first();
  await row.waitFor({ state: "visible" });
  const opener = row.getByRole("button", { name: /details|view|inspect/i }).first();
  if (!await opener.count()) throw new Error(`${ticker} did not expose an instrument-detail button.`);
  return opener;
}

async function openInstrumentDetail(page, ticker) {
  const opener = await detailOpener(page, ticker);
  await opener.focus();
  await opener.click();
  const dialog = page.locator('.admin-dialog[data-open="true"] [role="dialog"]').last();
  await dialog.waitFor({ state: "visible", timeout: 10_000 });
  await waitUntil(
    () => dialog.evaluate((element) => element.contains(document.activeElement)),
    `${ticker} detail drawer focus`,
  );
  return { opener, dialog };
}

async function closeAndAssertFocus(page, opener, dialog, label) {
  const focusables = dialog.locator([
    "a[href]",
    "button:not([disabled])",
    "input:not([disabled]):not([type=hidden])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])",
  ].join(","));
  const count = await focusables.count();
  assert.ok(count >= 1, `${label} drawer had no focusable control`);
  await focusables.last().focus();
  await page.keyboard.press("Tab");
  assert.equal(await focusables.first().evaluate((element) => document.activeElement === element), true, `${label} drawer did not trap forward Tab`);
  await page.keyboard.press("Shift+Tab");
  assert.equal(await focusables.last().evaluate((element) => document.activeElement === element), true, `${label} drawer did not trap reverse Tab`);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await opener.evaluate((element) => document.activeElement === element), true, `${label} drawer did not restore focus`);
}

async function assertSessionRedirect(runtime, fixture, {
  label,
  reasons,
  expectedFailureCode = "",
  expectedHttpStatuses = [],
} = {}) {
  await runtime.page.waitForURL((url) => (
    url.pathname === "/"
      && url.searchParams.get("mode") === "admin"
      && reasons.includes(url.searchParams.get("reason"))
  ), { timeout: 10_000 });
  await runtime.page.getByRole("heading", { level: 1, name: "Administrator sign in", exact: true })
    .waitFor({ state: "visible" });
  assert.equal(marketRequests(fixture, runtime.runId).length, 0, `${label} fetched protected Market data`);
  if (expectedFailureCode) {
    assert.ok(runtime.httpFailures.some(({ fixtureErrorCode }) => fixtureErrorCode === expectedFailureCode), `${label} did not exercise ${expectedFailureCode}`);
  }
  await assertNoPrivateIdsOrRawDetails(runtime.page, label);
  await assertCleanRuntime(runtime, label, { expectedHttpStatuses, allowRedirectAbort: true });
}

async function assertSafeMarketFailure(runtime, fixture, {
  label,
  message,
  retryable,
  status,
  expectedFailureCode,
  retryAfter = "",
} = {}) {
  await waitForMarketState(runtime.page, "failed");
  await waitForSessionGateRelease(runtime.page);
  const error = runtime.page.locator('.admin-market-route .admin-state[data-tone="error"]').first();
  await error.waitFor({ state: "visible" });
  assert.match(await error.innerText(), message, `${label} did not render its safe message`);
  assert.equal(
    await error.getByRole("button", { name: /try again|retry|refresh/i }).count() > 0,
    retryable,
    `${label} rendered the wrong retry affordance`,
  );
  const failures = runtime.httpFailures.filter(({ url }) => new URL(url).pathname.includes(`${MARKET_BASE_PATH}/`));
  assert.ok(failures.length > 0, `${label} did not exercise a failed Market BFF response`);
  assert.ok(failures.every((failure) => failure.status === status), `${label} received an unexpected response status`);
  assert.ok(
    failures.every((failure) => failure.fixtureErrorCode === expectedFailureCode),
    `${label} did not exercise ${expectedFailureCode}`,
  );
  if (retryAfter) {
    assert.ok(failures.some((failure) => failure.retryAfter === retryAfter), `${label} omitted Retry-After ${retryAfter}`);
    assert.match(await error.innerText(), new RegExp(`Wait ${retryAfter} seconds before retrying`, "i"));
  }
  await assertNoPrivateIdsOrRawDetails(runtime.page, label);
  await assertNoHorizontalOverflow(runtime.page, label);
  await assertCleanRuntime(runtime, label, { expectedHttpStatuses: [status] });
  assertSameOriginBffRequests(fixture, runtime.runId, label);
}

async function runCheck(name, task) {
  if (checkFilter && !name.includes(checkFilter)) return;
  const startedAt = Date.now();
  try {
    const detail = await task();
    checks.push({ name, status: "passed", durationMs: Date.now() - startedAt, ...(detail || {}) });
  } catch (error) {
    checks.push({
      name,
      status: "failed",
      durationMs: Date.now() - startedAt,
      failure: String(error?.stack || error?.message || error),
    });
  }
}

const fixture = await startAdminV2FixtureServer({ repositoryRoot: STATIC_ROOT });
let browser;

try {
  browser = await browserEngine.launch({ headless: true, executablePath: browserExecutablePath });

  for (const viewport of VIEWPORTS) {
    await runCheck(`ready-${viewport.width}x${viewport.height}`, async () => {
      const runtime = await createRuntime(browser, fixture, "ready", viewport);
      const label = `Market ready ${viewport.width}x${viewport.height}`;
      try {
        await waitForReady(runtime.page);
        await runtime.page.locator('[data-route="market"][aria-current="page"]').waitFor({ state: "attached" });
        const nativeBoundary = runtime.page.locator('.admin-route-boundary[data-route="market"][data-mode="source"]');
        assert.equal(await nativeBoundary.count(), 1, `${label} did not activate the source-owned Market boundary`);
        assert.equal(await nativeBoundary.locator(".admin-route-boundary__handoff").count(), 0, `${label} rendered a legacy or planned handoff`);
        await assertResponsiveDirectory(runtime.page, viewport, label);
        if (viewport.width === 1024 && viewport.height === 540) {
          await assertShortNavigationRail(runtime.page, label);
        }
        await assertNoPrivateIdsOrRawDetails(runtime.page, label);
        await capture(runtime.page, "ready", viewport);
        await assertCleanRuntime(runtime, label);
        assertSameOriginBffRequests(fixture, runtime.runId, label);
        assertInitialMarketRequests(fixture, runtime.runId, label);
        return { scenario: "ready", viewport: `${viewport.width}x${viewport.height}`, records: 3 };
      } finally {
        await runtime.close();
      }
    });
  }

  await runCheck("marketplace-separate-native", async () => {
    const runtime = await createRuntime(browser, fixture, "ready");
    try {
      await waitForReady(runtime.page);
      const initialUrl = new URL(runtime.page.url());
      const readsBefore = marketRequests(fixture, runtime.runId).length;
      await runtime.page.locator('.admin-navigation__link[data-route="marketplace"]').click();
      const boundary = runtime.page.locator('.admin-route-boundary[data-route="marketplace"][data-mode="source"]');
      await boundary.waitFor({ state: "visible" });
      await runtime.page.locator('.admin-navigation__link[data-route="marketplace"][aria-current="page"]')
        .waitFor({ state: "attached" });
      await boundary.locator('.admin-marketplace-route[data-admin-v2-state="empty"]')
        .waitFor({ state: "visible" });
      await runtime.page.getByRole("heading", { level: 1, name: "Marketplace Moderation", exact: true })
        .waitFor({ state: "visible" });
      assert.equal(await boundary.locator(".admin-route-boundary__handoff").count(), 0, "Marketplace rendered a planned or legacy handoff");
      assert.equal(await runtime.page.locator('.admin-route-boundary[data-route="marketplace"][data-mode="planned"], .admin-route-boundary[data-route="marketplace"][data-mode="legacy"]').count(), 0);
      assert.equal(await runtime.page.getByRole("heading", { level: 1, name: "Market Monitor", exact: true }).count(), 0);
      assert.equal(marketRequests(fixture, runtime.runId).length, readsBefore, "Marketplace navigation issued a financial-Market request");
      const currentUrl = new URL(runtime.page.url());
      assert.equal(currentUrl.origin, initialUrl.origin, "Marketplace navigation changed origin");
      assert.equal(currentUrl.pathname, initialUrl.pathname, "Marketplace navigation left Admin V2");
      assert.equal(currentUrl.search, initialUrl.search, "Marketplace navigation changed the selected game");
      assert.equal(currentUrl.hash, "#marketplace");
      await assertNoHorizontalOverflow(runtime.page, "Marketplace native boundary");
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Marketplace native boundary");
      await assertCleanRuntime(runtime, "Marketplace native boundary");
      return { market: "v2", marketplace: "v2", sharedRequests: 0 };
    } finally {
      await runtime.close();
    }
  });

  await runCheck("reload-after-valid-session", async () => {
    const runtime = await createRuntime(browser, fixture, "ready");
    try {
      await waitForReady(runtime.page);
      assertInitialMarketRequests(fixture, runtime.runId, "Market before reload");
      await runtime.page.reload({ waitUntil: "domcontentloaded", timeout: 15_000 });
      await waitForReady(runtime.page);
      const requests = marketRequests(fixture, runtime.runId);
      for (const pathname of [MARKET_ASSETS_PATH, MARKET_EVENTS_PATH, MARKET_TRADES_PATH]) {
        assert.equal(
          requests.filter((request) => request.pathname === pathname).length,
          2,
          `Market reload did not repeat ${pathname}`,
        );
      }
      assert.equal(await instrumentRows(runtime.page).count(), 3);
      await assertNoHorizontalOverflow(runtime.page, "Market valid-session reload");
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market valid-session reload");
      await assertCleanRuntime(runtime, "Market valid-session reload");
      assertSameOriginBffRequests(fixture, runtime.runId, "Market valid-session reload");
      return { scenario: "reload", authoritativeReadCount: requests.length };
    } finally {
      await runtime.close();
    }
  });

  await runCheck("search-and-filters", async () => {
    const runtime = await createRuntime(browser, fixture, "ready");
    try {
      await waitForReady(runtime.page);
      const rows = instrumentRows(runtime.page);
      const search = await labelledControl(runtime.page, [/Search.*instrument/i, /Search.*Market/i], "Market search");
      await search.fill("한울 지역");
      assert.equal(await rows.count(), 1, "Korean Market search did not narrow the directory");
      assert.match(await rows.first().innerText(), /한울 지역 공동체/);
      await search.fill("");

      const sector = await labelledControl(runtime.page, [/^Sector$/i, /Sector filter/i], "Sector filter");
      await sector.selectOption("reserves");
      assert.equal(await rows.count(), 1, "Sector filter did not narrow the directory");
      assert.match(await rows.first().innerText(), /FLAT/);
      await sector.selectOption("all");
      await sector.selectOption({ label: "초정밀 순환 경제 연구" });
      assert.equal(await rows.count(), 1, "Unicode sector filter did not narrow the directory");
      assert.match(await rows.first().innerText(), /HANUL/);
      await sector.selectOption("all");

      const country = await labelledControl(runtime.page, [/^Country$/i], "Country filter");
      await country.selectOption("kr");
      assert.equal(await rows.count(), 2, "Country filter did not use the authoritative country code");
      await country.selectOption("all");

      const type = await labelledControl(runtime.page, [/Asset type/i, /^Type$/i], "Asset type filter");
      await type.selectOption("stock");
      assert.equal(await rows.count(), 3, "Asset-type filter dropped valid stock instruments");
      const status = await labelledControl(runtime.page, [/Listing marker/i, /Status/i], "Listing marker filter");
      await status.selectOption("active");
      assert.equal(await rows.count(), 3, "Active listing filter dropped active instruments");
      await status.selectOption("inactive");
      assert.equal(await rows.count(), 0, "Nonmatching listing filter retained active instruments");
      await runtime.page.getByRole("heading", { name: "No instruments match", exact: true }).waitFor({ state: "visible" });
      await status.selectOption("all");
      await assertNoHorizontalOverflow(runtime.page, "Market search and filters");
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market search and filters");
      await assertCleanRuntime(runtime, "Market search and filters");
      return {
        scenario: "search-filter",
        searchableFields: ["symbol", "name", "sector", "type", "countryCode"],
        unicodeSectorFilter: true,
      };
    } finally {
      await runtime.close();
    }
  });

  for (const { scenario, count, state } of [
    { scenario: "market-empty", count: 0, state: "empty" },
    { scenario: "market-one", count: 1, state: "ready" },
    { scenario: "market-many", count: 52, state: "ready" },
  ]) {
    await runCheck(`cardinality-${scenario}`, async () => {
      const runtime = await createRuntime(browser, fixture, scenario);
      try {
        await waitForMarketState(runtime.page, state);
        await waitForSessionGateRelease(runtime.page);
        assert.equal(await instrumentRows(runtime.page).count(), count, `${scenario} rendered the wrong instrument count`);
        if (count === 0) {
          await runtime.page.getByRole("heading", { name: /No financial instruments|No instruments/i }).waitFor({ state: "visible" });
          await capture(runtime.page, "empty");
        }
        if (count >= 50) {
          assert.match(await runtime.page.locator("body").innerText(), /Classroom listed instrument 52/);
        }
        await assertNoHorizontalOverflow(runtime.page, scenario);
        await assertNoPrivateIdsOrRawDetails(runtime.page, scenario);
        await assertCleanRuntime(runtime, scenario);
        assertSameOriginBffRequests(fixture, runtime.runId, scenario);
        return { scenario, records: count };
      } finally {
        await runtime.close();
      }
    });
  }

  await runCheck("initial-loading", async () => {
    const runtime = await createRuntime(browser, fixture, "market-loading");
    try {
      await waitForMarketState(runtime.page, "initial-loading");
      await waitForSessionGateRelease(runtime.page);
      assert.ok(await runtime.page.locator(".admin-market-route .admin-skeleton").count() > 0, "Market loading state omitted its skeleton");
      assert.equal(await runtime.page.locator("text=NRCX").count(), 0, "Market data flashed before its reads resolved");
      await capture(runtime.page, "loading");
      await waitForReady(runtime.page, 15_000);
      await assertNoHorizontalOverflow(runtime.page, "Market loading");
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market loading");
      await assertCleanRuntime(runtime, "Market loading");
      return { scenario: "market-loading", dataFlash: false };
    } finally {
      await runtime.close();
    }
  });

  await runCheck("cancelled-first-load-reactivation", async () => {
    const runtime = await createRuntime(browser, fixture, "market-loading");
    try {
      await waitForMarketState(runtime.page, "initial-loading");
      await waitForSessionGateRelease(runtime.page);
      await waitUntil(
        () => marketRequests(fixture, runtime.runId).length === 3,
        "initial delayed Market reads",
      );
      await runtime.page.locator('.admin-navigation__link[data-route="overview"]').click();
      await runtime.page.locator('.admin-overview-route[data-admin-v2-state="ready"]')
        .waitFor({ state: "attached", timeout: 10_000 });
      await runtime.page.locator('.admin-navigation__link[data-route="market"]').click();
      await waitForReady(runtime.page, 15_000);

      const requests = marketRequests(fixture, runtime.runId);
      for (const pathname of [MARKET_ASSETS_PATH, MARKET_EVENTS_PATH, MARKET_TRADES_PATH]) {
        assert.equal(
          requests.filter((request) => request.pathname === pathname).length,
          2,
          `Market reactivation did not repeat ${pathname}`,
        );
      }
      await assertNoHorizontalOverflow(runtime.page, "Market canceled-load reactivation");
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market canceled-load reactivation");
      await assertCleanRuntime(runtime, "Market canceled-load reactivation", { allowRedirectAbort: true });
      return { scenario: "cancel-reactivate", authoritativeReadCount: requests.length };
    } finally {
      await runtime.close();
    }
  });

  await runCheck("failed-retry", async () => {
    const runtime = await createRuntime(browser, fixture, "market-failed");
    try {
      await waitForMarketState(runtime.page, "failed");
      await waitForSessionGateRelease(runtime.page);
      const error = runtime.page.locator('.admin-market-route .admin-state[data-tone="error"]');
      await error.waitFor({ state: "visible" });
      assert.match(await error.innerText(), /Market Monitor could not be loaded|temporarily unavailable/i);
      const retry = error.getByRole("button", { name: /retry|try again|refresh/i });
      assert.ok(await retry.count() > 0, "Retryable Market failure omitted Retry");
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market failed state");
      await assertNoHorizontalOverflow(runtime.page, "Market failed state");
      await capture(runtime.page, "failed");
      await retry.click();
      await waitForReady(runtime.page);
      assert.equal(await instrumentRows(runtime.page).count(), 3, "Market retry did not resolve authoritative data");
      assert.equal(marketRequests(fixture, runtime.runId).filter(({ pathname }) => pathname === MARKET_ASSETS_PATH).length, 2);
      await assertCleanRuntime(runtime, "Market failed and retried");
      return { scenario: "market-failed", retryResolved: true };
    } finally {
      await runtime.close();
    }
  });

  await runCheck("refreshing-to-stale", async () => {
    const runtime = await createRuntime(browser, fixture, "market-stale");
    try {
      await waitForReady(runtime.page);
      const refresh = runtime.page.locator('[data-market-action="refresh"]').first();
      if (!await refresh.count()) throw new Error("Market refresh action was not rendered.");
      await refresh.click();
      await waitForMarketState(runtime.page, "refreshing");
      assert.match(await runtime.page.locator("body").innerText(), /NRCX/, "Refreshing hid resolved Market data");
      await waitForMarketState(runtime.page, "stale");
      await runtime.page.locator(".admin-stale-state").waitFor({ state: "visible" });
      assert.match(await runtime.page.locator("body").innerText(), /NRCX/, "Stale state discarded resolved Market data");
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market stale state");
      await assertNoHorizontalOverflow(runtime.page, "Market stale state");
      await capture(runtime.page, "stale");
      await assertCleanRuntime(runtime, "Market stale state");
      return { scenario: "market-stale", preservedResolvedData: true };
    } finally {
      await runtime.close();
    }
  });

  await runCheck("permission-boundary", async () => {
    const runtime = await createRuntime(browser, fixture, "market-permission");
    try {
      const denied = runtime.page.locator('.admin-permission-boundary[data-state="denied"]');
      await denied.waitFor({ state: "visible" });
      await waitForSessionGateRelease(runtime.page);
      assert.match(await denied.innerText(), /Market Monitor access restricted/i);
      assert.equal(marketRequests(fixture, runtime.runId).length, 0, "Permission-denied Market route fetched protected data");
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market permission boundary");
      await assertNoHorizontalOverflow(runtime.page, "Market permission boundary");
      await capture(runtime.page, "permission-denied");
      await assertCleanRuntime(runtime, "Market permission boundary");
      return { scenario: "market-permission", protectedReads: 0 };
    } finally {
      await runtime.close();
    }
  });

  await runCheck("session-validation-no-data-flash", async () => {
    const runtime = await createRuntime(browser, fixture, "session-validating");
    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      assert.equal(marketRequests(fixture, runtime.runId).length, 0, "Market data was requested before session validation");
      assert.equal(await runtime.page.locator("text=NRCX").count(), 0, "Market data flashed before session validation");
      await waitForReady(runtime.page, 15_000);
      assertInitialMarketRequests(fixture, runtime.runId, "Market validated session");
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market validated session");
      await assertCleanRuntime(runtime, "Market validated session");
      return { scenario: "session-validating", dataFlash: false };
    } finally {
      await runtime.close();
    }
  });

  await runCheck("direct-unauthenticated", async () => {
    const runtime = await createRuntime(browser, fixture, "unauthenticated", DEFAULT_VIEWPORT, {
      seedSession: false,
      includeGame: false,
    });
    try {
      await assertSessionRedirect(runtime, fixture, {
        label: "Direct unauthenticated Market navigation",
        reasons: ["session-required"],
        expectedFailureCode: "auth_required",
        expectedHttpStatuses: [401],
      });
      return { scenario: "unauthenticated", protectedReads: 0 };
    } finally {
      await runtime.close();
    }
  });

  await runCheck("missing-selected-game", async () => {
    const runtime = await createRuntime(browser, fixture, "missing-game", DEFAULT_VIEWPORT, { includeGame: false });
    try {
      await assertSessionRedirect(runtime, fixture, {
        label: "Valid Market session without selected game",
        reasons: ["select-game"],
      });
      return { scenario: "missing-game", protectedReads: 0 };
    } finally {
      await runtime.close();
    }
  });

  for (const { scenario, code } of [
    { scenario: "expired", code: "session_expired" },
    { scenario: "revoked", code: "staff_session_revoked" },
    { scenario: "security-version-invalid", code: "staff_session_security_version_invalid" },
  ]) {
    await runCheck(`session-boundary-${scenario}`, async () => {
      const runtime = await createRuntime(browser, fixture, scenario);
      try {
        await assertSessionRedirect(runtime, fixture, {
          label: `${scenario} Market session`,
          reasons: ["session-expired", "session-required"],
          expectedFailureCode: code,
          expectedHttpStatuses: [401],
        });
        return { scenario, protectedReads: 0 };
      } finally {
        await runtime.close();
      }
    });
  }

  for (const failureScenario of [
    {
      scenario: "aal2-required",
      label: "Market AAL2-required response",
      message: /Additional administrator verification is required/i,
      retryable: false,
      status: 403,
      expectedFailureCode: "MFA_REQUIRED",
    },
    {
      scenario: "permission-403",
      label: "Market server permission-denied response",
      message: /do not have permission/i,
      retryable: false,
      status: 403,
      expectedFailureCode: "PERMISSION_DENIED",
    },
    {
      scenario: "rate-limited-429",
      label: "Market rate-limited response",
      message: /Too many requests were sent/i,
      retryable: true,
      status: 429,
      retryAfter: "7",
      expectedFailureCode: "RATE_LIMIT_EXCEEDED",
    },
    {
      scenario: "retryable-5xx",
      label: "Market retryable service response",
      message: /temporarily unavailable/i,
      retryable: true,
      status: 503,
      expectedFailureCode: "UPSTREAM_UNAVAILABLE",
    },
  ]) {
    await runCheck(`response-boundary-${failureScenario.scenario}`, async () => {
      const runtime = await createRuntime(browser, fixture, failureScenario.scenario);
      try {
        await assertSafeMarketFailure(runtime, fixture, failureScenario);
        return {
          scenario: failureScenario.scenario,
          responseStatus: failureScenario.status,
          retryAfter: failureScenario.retryAfter || null,
          safeError: true,
        };
      } finally {
        await runtime.close();
      }
    });
  }

  await runCheck("response-boundary-api-401", async () => {
    const runtime = await createRuntime(browser, fixture, "api-401");
    try {
      await waitForMarketState(runtime.page, "failed");
      const error = runtime.page.locator('.admin-market-route .admin-state[data-tone="error"]').first();
      await error.waitFor({ state: "visible" });
      assert.match(await error.innerText(), /administrator session has expired/i);
      assert.equal(await error.getByRole("button", { name: /retry|try again|refresh/i }).count(), 0);
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market 401 before redirect");
      await runtime.page.waitForURL((url) => (
        url.pathname === "/"
          && url.searchParams.get("mode") === "admin"
          && url.searchParams.get("reason") === "session-expired"
      ), { timeout: 10_000 });
      const failures = runtime.httpFailures.filter(({ url }) => new URL(url).pathname.includes(`${MARKET_BASE_PATH}/`));
      assert.ok(failures.length > 0, "Market 401 did not reach the protected BFF");
      assert.ok(failures.every(({ status }) => status === 401));
      assert.ok(failures.every(({ fixtureErrorCode }) => fixtureErrorCode === "SESSION_EXPIRED"));
      const redirectAborts = runtime.failedRequests.filter((entry) => /\?mode=admin&reason=session-expired net::ERR_ABORTED$/i.test(entry));
      assert.deepEqual(redirectAborts, [], "Concurrent Market 401 responses scheduled duplicate redirects");
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market 401 after redirect");
      await assertCleanRuntime(runtime, "Market 401", { expectedHttpStatuses: [401], allowRedirectAbort: true });
      assertSameOriginBffRequests(fixture, runtime.runId, "Market 401");
      return { scenario: "api-401", responseStatus: 401, redirectAbortCount: 0, safeError: true };
    } finally {
      await runtime.close();
    }
  });

  await runCheck("instrument-detail-history-focus", async () => {
    const runtime = await createRuntime(browser, fixture, "ready");
    try {
      await waitForReady(runtime.page);
      const { opener, dialog } = await openInstrumentDetail(runtime.page, "NRCX");
      await waitUntil(
        () => marketRequests(fixture, runtime.runId).filter(({ pathname }) => (
          pathname.startsWith(`${MARKET_ASSETS_PATH}/${ADMIN_V2_FIXTURE_MARKET_ASSET_ID}/`)
        )).length === 3,
        "NRCX profile, chart, and financial reads",
      );
      assert.match(await dialog.innerText(), /NRCX/);
      assert.match(await dialog.innerText(), /Open/i);
      assert.match(await dialog.innerText(), /High/i);
      assert.match(await dialog.innerText(), /Low/i);
      assert.match(await dialog.innerText(), /Market cap/i);
      assert.match(await runtime.page.locator(".admin-market-route__event-list").innerText(), /Magnitude 0\.72/i);
      assert.match(await runtime.page.locator(".admin-market-route__event-list").innerText(), /Volatility impact 0\.18/i);
      const chart = dialog.getByRole("img", { name: /Recorded price history/i }).first();
      await chart.waitFor({ state: "visible" });
      assert.match(await chart.getAttribute("aria-labelledby") || "", /admin-market-chart/i);
      assert.match(await dialog.innerText(), /Latest volume/i);
      assert.match(await dialog.innerText(), /2,250,000/);
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market detail with history");
      await assertNoHorizontalOverflow(runtime.page, "Market detail with history");
      await capture(runtime.page, "instrument-detail");
      await chart.scrollIntoViewIfNeeded();
      await capture(runtime.page, "instrument-detail-history");
      await closeAndAssertFocus(runtime.page, opener, dialog, "Market detail");
      await assertCleanRuntime(runtime, "Market detail with history");
      return { scenario: "detail-history", detailReads: 3, focusRestored: true };
    } finally {
      await runtime.close();
    }
  });

  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    await runCheck(`recorded-observation-${viewport.width}x${viewport.height}`, async () => {
      const historyPath = `${MARKET_ASSETS_PATH}/${ADMIN_V2_FIXTURE_MARKET_ASSET_ID}/chart`;
      const observation = (tickIndex, timestamp, closeDecimal, extra = {}) => ({
        tickIndex, timestamp, close: Number(closeDecimal), closeDecimal, volume: 0,
        sourceKind: "tick", timeframe: "tick", firstTickIndex: tickIndex, lastTickIndex: tickIndex, ...extra,
      });
      const archive = observation(5, "2026-12-10T09:00:00+09:00", "99999999999999.9998", {
        sourceKind: "candle", timeframe: "5m", firstTickIndex: 1, openDecimal: "99999999999999.9997",
        highDecimal: "99999999999999.9999", lowDecimal: "0",
      });
      const zero = observation(6, "2026-12-10T09:05:10.123456+09:00", "0");
      const gap = observation(9, "2026-12-10T00:11:00Z", "7.0019");
      const latest = observation(10, "2026-12-10T00:12:00Z", "7.002");
      const additional = observation(11, "2026-12-10T00:13:00Z", "7.003");
      let reads = 0;
      let release;
      const held = new Promise((resolve) => { release = resolve; });
      const runtime = await createRuntime(browser, fixture, "ready", viewport, {
        async configureContext(context) {
          await context.route((url) => url.pathname.endsWith(historyPath.replace(/chart$/u, "profile")), async (route) => {
            const response = await route.fetch();
            const payload = await response.json();
            const asset = { ...payload.data.asset, listingCurrencyCode: "ECO" };
            await route.fulfill({ response, json: { ...payload, data: { asset, profile: asset } } });
          });
          await context.route((url) => url.pathname.endsWith(historyPath), async (route) => {
            const turn = ++reads;
            const response = await route.fetch();
            const payload = await response.json();
            const points = turn === 1 ? [archive, zero, gap, latest]
              : turn === 2 ? [archive, zero, gap, latest, additional] : [zero];
            if (turn === 2) await held;
            await route.fulfill({ response, json: { ...payload, data: { candles: points, chart: points } } });
          });
        },
      });
      try {
        await waitForReady(runtime.page);
        const { opener, dialog } = await openInstrumentDetail(runtime.page, "NRCX");
        const picker = dialog.getByRole("combobox", { name: "Inspect a price observation" });
        const details = dialog.locator(".admin-market-observation__result");
        const refresh = dialog.getByRole("button", { name: "Refresh instrument detail" });
        const chart = dialog.getByRole("img", { name: /Recorded price history/i });
        const key = "archive:5:2026-12-10T00:00:00Z";
        await picker.waitFor();
        assert.match(await picker.evaluate((select) => select.getAttribute("aria-describedby")), /coverage$/);
        assert.equal(await picker.locator("option").count(), 5);
        assert.equal(await chart.locator("polyline").count(), 2, "The chart must break at the gap");
        const [leftSegment, rightSegment] = await chart.locator("polyline").evaluateAll((lines) =>
          lines.map((line) => line.getAttribute("points").split(" ").map((point) => Number(point.split(",")[0]))));
        assert.ok(rightSegment[0] - leftSegment[1] > rightSegment[1] - rightSegment[0],
          "A longer gap must take more horizontal time than one minute");
        await refresh.focus();
        await runtime.page.keyboard.press("Tab");
        assert.equal(await picker.evaluate((node) => document.activeElement === node), true);
        await picker.selectOption(key);
        assert.match(await details.innerText(), /2026-12-10 00:00:00 UTC to 2026-12-10 00:05:00 UTC/);
        assert.match(await details.innerText(), /99,999,999,999,999\.9998 ECO/);
        assert.match(await details.innerText(), /99,999,999,999,999\.9999 ECO/);
        await details.scrollIntoViewIfNeeded();
        await capture(runtime.page, "recorded-observation-archive", viewport);
        await picker.selectOption("recorded:6:2026-12-10T00:05:10.123456Z");
        assert.equal(await details.locator("time").getAttribute("datetime"), "2026-12-10T00:05:10.123456Z");
        assert.match(await details.innerText(), /Price\s+0 ECO/);
        await picker.selectOption("recorded:9:2026-12-10T00:11:00Z");
        assert.match(await details.innerText(), /Gap in loaded history before this observation/);
        await picker.selectOption(key);
        await refresh.click();
        await waitUntil(() => reads === 2, "the selected instrument refresh");
        await picker.focus();
        release();
        await waitUntil(async () => (await picker.locator("option").count()) === 6, "the new same-scope observation");
        assert.equal(await picker.inputValue(), key);
        assert.equal(await picker.evaluate((node) => document.activeElement === node), true);
        const geometry = await picker.evaluate((node) => {
          const rect = node.getBoundingClientRect();
          const x = rect.left + rect.width / 2;
          const y = rect.top + rect.height / 2;
          return { hit: document.elementFromPoint(x, y) === node, width: node.clientWidth, height: rect.height };
        });
        assert.ok(geometry.hit && geometry.width > 0 && geometry.height >= 44, JSON.stringify(geometry));
        await refresh.click();
        await waitUntil(async () => /no longer in the loaded history/.test(await details.innerText()), "retirement of a missing observation");
        assert.equal(await picker.inputValue(), key);
        assert.equal(await chart.locator("polyline").count(), 0, "One price must not produce a trend line");
        await picker.selectOption("");
        assert.match(await details.innerText(), /Price\s+0 ECO/);
        await closeAndAssertFocus(runtime.page, opener, dialog, "Price observation drawer");
        const other = await openInstrumentDetail(runtime.page, "HANUL");
        await other.dialog.getByText("No prices recorded for this asset.").waitFor();
        assert.equal(await other.dialog.getByRole("combobox", { name: "Inspect a price observation" }).count(), 0);
        await closeAndAssertFocus(runtime.page, other.opener, other.dialog, "Other instrument");
        await assertNoPrivateIdsOrRawDetails(runtime.page, "Selected Market observation");
        await assertNoHorizontalOverflow(runtime.page, "Selected Market observation");
        await assertCleanRuntime(runtime, "Selected Market observation");
        assertSameOriginBffRequests(fixture, runtime.runId, "Selected Market observation");
        return { viewport: `${viewport.width}x${viewport.height}`, exactArchive: true, gap: true, confirmedZero: true,
          originalUtcPrecision: 6, scopeRefreshReads: reads, retainedFocus: true, geometry, readOnly: true };
      } finally {
        release();
        await runtime.close();
      }
    });
  }

  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    await runCheck(`market-range-${viewport.width}x${viewport.height}`, async () => {
      const assetPath = `${MARKET_ASSETS_PATH}/${ADMIN_V2_FIXTURE_MARKET_ASSET_ID}`;
      const exactPrice = (tail) => `99999999999999.${tail}`;
      const observation = (index, minute, tail) => ({
        tickIndex: index + 1,
        timestamp: `2026-12-10T00:${String(minute).padStart(2, "0")}:00Z`,
        close: Number(exactPrice(tail)),
        closeDecimal: exactPrice(tail),
        volume: 0,
      });
      const archive = { ...observation(0, 0, 9900), sourceKind: "candle", timeframe: "5m", firstTickIndex: 1 };
      const points = [archive, ...Array.from({ length: 27 }, (_, index) => observation(index + 1, index + 5, 9901 + index))];
      const added = observation(28, 32, 9930);
      let history = points;
      const historyReads = [];
      const runtime = await createRuntime(browser, fixture, "ready", viewport, {
        async configureContext(context) {
          await context.pages()[0].clock.install();
          await context.route((url) => url.pathname.endsWith(`${assetPath}/profile`), async (route) => {
            const response = await route.fetch();
            const { data } = await response.json();
            await route.fulfill({ response, json: { data: { asset: { ...data.asset, listingCurrencyCode: "NRC" } } } });
          });
          await context.route((url) => url.pathname.endsWith(`${assetPath}/chart`), async (route) => {
            const request = route.request();
            historyReads.push([request.method(), request.headers()["x-econovaria-game-id"]]);
            const response = await route.fetch();
            await route.fulfill({ response, json: { data: { candles: history } } });
          });
        },
      });
      try {
        const { page } = runtime;
        await waitForReady(page);
        const { opener, dialog } = await openInstrumentDetail(page, "NRCX");
        const full = dialog.getByRole("button", { name: "All loaded observations" });
        const recent = dialog.getByRole("button", { name: "Last 24 observations" });
        const change = dialog.locator("[data-market-range-change]");
        const comparison = dialog.locator(".admin-market-chart__comparison").filter({
          has: page.locator("[data-market-range-change]"),
        });
        const picker = dialog.getByRole("combobox", { name: "Inspect a price observation" });
        const details = dialog.locator(".admin-market-observation__result");
        const selected = "archive:1:2026-12-10T00:00:00Z";
        await full.waitFor();
        assert.equal(await full.getAttribute("aria-pressed"), "true");
        assert.equal(await change.textContent(), "+0.0027 NRC");
        assert.match(await comparison.innerText(), /First plotted price · 5-minute archive close[\s\S]*99,999,999,999,999\.99 NRC[\s\S]*00:00:00 UTC to 2026-12-10 00:05:00 UTC/);
        await picker.selectOption(selected);
        const reads = marketRequests(fixture, runtime.runId).length;
        await recent.focus();
        await page.keyboard.press("Enter");
        assert.equal(await recent.getAttribute("aria-pressed"), "true");
        assert.equal(await recent.evaluate((node) => node === document.activeElement), true);
        assert.equal(await change.textContent(), "+0.0023 NRC");
        assert.match(await comparison.innerText(), /99,999,999,999,999\.9904 NRC/);
        assert.equal(await picker.inputValue(), selected);
        assert.match(await details.innerText(), /outside the selected range/);
        assert.equal(await dialog.getByText("24 of 28 loaded observations · UTC").count(), 1);
        assert.equal(marketRequests(fixture, runtime.runId).length, reads);
        assert.equal(historyReads.length, 1);
        assert.ok(await recent.evaluate((node) => node.getBoundingClientRect().height >= 44));
        await page.mouse.move(viewport.width - 2, 100);
        await capture(page, "range-control", viewport);
        await comparison.scrollIntoViewIfNeeded();
        await capture(page, "range-comparison", viewport);

        history = [...points, added];
        await page.clock.fastForward(61_000);
        await waitUntil(async () => await change.textContent() === "+0.0025 NRC", "new comparison after chart-only refresh");
        assert.equal(await recent.getAttribute("aria-pressed"), "true");
        assert.equal(await recent.evaluate((node) => node === document.activeElement), true);
        assert.equal(await picker.inputValue(), selected);
        assert.equal(await dialog.getByText("24 of 29 loaded observations · UTC").count(), 1);
        assert.deepEqual(historyReads, Array.from({ length: 2 }, () => ["GET", ADMIN_V2_FIXTURE_GAME_ID]));
        assert.deepEqual(marketRequests(fixture, runtime.runId).slice(reads).map(({ pathname }) => pathname),
          [`${assetPath}/chart`]);
        await full.focus();
        await page.keyboard.press("Space");
        assert.equal(await full.getAttribute("aria-pressed"), "true");
        assert.equal(await full.evaluate((node) => node === document.activeElement), true);
        assert.equal(await change.textContent(), "+0.003 NRC");
        assert.equal(await picker.inputValue(), selected);
        assert.match(await details.innerText(), /Archive interval[\s\S]*99,999,999,999,999\.99 NRC/);
        await assertNoHorizontalOverflow(page, "Selected Market range");
        await closeAndAssertFocus(page, opener, dialog, "Selected Market range");
        const other = await openInstrumentDetail(page, "HANUL");
        await other.dialog.getByText("No recorded price history").waitFor();
        assert.equal(await other.dialog.getByRole("group", { name: "Recorded price range" }).count(), 0);
        await closeAndAssertFocus(page, other.opener, other.dialog, "Other instrument");
        assertSameOriginBffRequests(fixture, runtime.runId, "Selected Market range");
        if (browserEngine.name() === "chromium") {
          await assertCleanRuntime(runtime, "Selected Market range");
        } else {
          assert.ok(runtime.errors.every((entry) =>
            runtime.securityWarnings.includes(entry.replace(/^console: /, "error: "))));
          assert.deepEqual(runtime.httpFailures, []);
          assert.deepEqual(runtime.failedRequests, []);
        }
        return {
          viewport, firstArchive: true, visibleRange: 24, exactComparison: true,
          rangeSwitchReads: 0, chartOnlyReads: 1, retainedSelection: true, retainedFocus: true,
          browserConsoleDiagnostics: runtime.errors.length,
        };
      } finally {
        await runtime.close();
      }
    });
  }

  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    await runCheck(`market-history-cadence-${viewport.width}x${viewport.height}`, async () => {
      const historyPath = `${MARKET_ASSETS_PATH}/${ADMIN_V2_FIXTURE_MARKET_ASSET_ID}/chart`;
      const points = [{
        tickIndex: 7, timestamp: "2026-12-10T00:05:00.123456Z", close: 7.0125, closeDecimal: "7.0125", volume: 0,
      }];
      const newest = { tickIndex: 8, timestamp: "2026-12-10T00:06:00.123459Z", close: 7.0126, closeDecimal: "7.0126", volume: 0 };
      let prices = points;
      let responseMode = "ready";
      let chartReads = 0;
      const chartScopes = [];
      const retired = Promise.withResolvers();
      const runtime = await createRuntime(browser, fixture, "ready", viewport, {
        async configureContext(context) {
          await context.pages()[0].clock.install();
          await context.addInitScript(() => {
            let visibility = "visible";
            let online = true;
            Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
            Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
            window.marketFixtureAvailability = ({ visible, network }) => {
              if (visible !== undefined) {
                visibility = visible ? "visible" : "hidden";
                document.dispatchEvent(new Event("visibilitychange"));
              }
              if (network !== undefined) {
                online = network;
                window.dispatchEvent(new Event(online ? "online" : "offline"));
              }
            };
          });
          await context.route((url) => url.pathname.endsWith(historyPath), async (route) => {
            chartReads += 1;
            const request = route.request();
            chartScopes.push([request.method(), request.headers()["x-econovaria-game-id"], request.headers().authorization]);
            const mode = responseMode;
            if (mode === "hold") await retired.promise;
            try {
              if (mode === "failed") {
                return await route.fulfill({
                  status: 429, headers: { "retry-after": "120" },
                  json: { error: { code: "RATE_LIMITED", message: "Market read limited", retryable: true } },
                });
              }
              const recorded = mode === "hold" ? [{ ...newest, close: 91.25, closeDecimal: "91.25" }] : prices;
              return await route.fulfill({ json: { data: { candles: recorded, chart: recorded } } });
            } catch (error) {
              if (mode !== "hold" || !/abort|cancel|interception|closed/i.test(error.message)) throw error;
            }
          });
        },
      });
      try {
        const { page } = runtime;
        await waitForReady(page);
        const reads = () => marketRequests(fixture, runtime.runId);
        const count = (suffix) => reads().filter(({ pathname }) => pathname.endsWith(suffix)).length;
        await page.clock.fastForward(61_000);
        assert.equal(chartReads, 0, "A closed detail must not request chart history");
        const { opener, dialog } = await openInstrumentDetail(page, "NRCX");
        const picker = dialog.getByRole("combobox", { name: "Inspect a price observation" });
        const selected = "recorded:7:2026-12-10T00:05:00.123456Z";
        await picker.selectOption(selected);
        await picker.focus();
        const savedPanels = [".admin-market-route__catalog", ".admin-market-detail__metrics",
          ".admin-market-detail__section:has(#admin-market-detail-fundamentals)"];
        const saved = await page.evaluate((selectors) => {
          window.marketUnchangedPanels = selectors.map((selector) => document.querySelector(selector));
          return window.marketUnchangedPanels.map((node) => node?.textContent);
        }, savedPanels);
        assert.ok(saved.every(Boolean), "The directory, current quote and financials must be rendered");
        const setAvailability = (availability) => page.evaluate((value) => window.marketFixtureAvailability(value), availability);
        await setAvailability({ visible: false });
        await page.clock.fastForward(181_000);
        assert.equal(chartReads, 1);
        await setAvailability({ visible: true, network: false });
        await page.clock.fastForward(181_000);
        assert.equal(chartReads, 1);
        prices = [...points, newest];
        await setAvailability({ network: true });
        await setAvailability({ network: true });
        await page.clock.fastForward(50_000);
        assert.equal(chartReads, 1, "Reconnection must not trigger an immediate or duplicate read");
        await page.clock.fastForward(12_000);
        await waitUntil(async () => (await picker.locator("option").count()) === 3, "New observation from the chart-only check");
        assert.equal(chartReads, 2);
        assert.equal(await picker.inputValue(), selected);
        assert.equal(await picker.evaluate((node) => document.activeElement === node), true);
        assert.equal(await page.evaluate((selectors) => selectors.every((selector, index) =>
          document.querySelector(selector) === window.marketUnchangedPanels[index]), savedPanels), true);
        assert.deepEqual(await page.evaluate(() => window.marketUnchangedPanels.map((node) => node.textContent)), saved);
        assert.equal(count("/profile"), 1);
        assert.equal(count("/financials"), 1);
        assert.equal(count("/market/assets"), 1);
        responseMode = "failed";
        await page.clock.fastForward(61_000);
        const stale = dialog.getByText("Couldn’t refresh price history. Showing the last loaded prices.");
        await stale.waitFor();
        assert.equal(chartReads, 3);
        assert.equal(await picker.inputValue(), selected);
        assert.equal(await picker.evaluate((node) => document.activeElement === node), true);
        await stale.scrollIntoViewIfNeeded();
        await capture(page, "history-cadence-last-loaded", viewport);
        responseMode = "hold";
        await page.clock.fastForward(100_000);
        assert.equal(chartReads, 3, "Automatic history checks must honor Retry-After");
        await page.clock.fastForward(22_000);
        await waitUntil(() => chartReads === 4, "The held background request");
        responseMode = "ready";
        await dialog.getByRole("button", { name: "Refresh instrument detail" }).click();
        await waitUntil(() => chartReads === 5 && count("/profile") === 2, "Manual full refresh during the background check");
        await stale.waitFor({ state: "hidden" });
        retired.resolve();
        assert.equal(await picker.inputValue(), selected);
        assert.doesNotMatch(await dialog.innerText(), /91\.25/);
        responseMode = "failed";
        await dialog.getByRole("button", { name: "Refresh instrument detail" }).click();
        const unavailable = dialog.getByText("Price history could not be loaded", { exact: true });
        await unavailable.waitFor();
        assert.equal(chartReads, 6);
        responseMode = "ready";
        await page.clock.fastForward(100_000);
        assert.equal(chartReads, 6, "A manual 429 must defer subsequent automatic reads");
        await page.clock.fastForward(22_000);
        await unavailable.waitFor({ state: "hidden" });
        assert.equal(chartReads, 7);
        assert.equal(await picker.inputValue(), selected);
        assert.equal(count("/profile"), 3, "The post-429 recovery needs the chart only");
        await closeAndAssertFocus(page, opener, dialog, "Market cadence drawer");
        await page.clock.fastForward(181_000);
        assert.equal(chartReads, 7);
        const nextRoute = Promise.all(["/lifecycle", "/dashboard", "/notifications"].map((suffix) =>
          page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(suffix))));
        await page.evaluate(() => { location.hash = "overview"; });
        await page.waitForURL((url) => url.hash === "#overview");
        await nextRoute;
        await page.locator('.admin-overview-route[data-admin-v2-state="ready"], .admin-overview-route[data-admin-v2-state="empty"]').waitFor();
        await page.clock.fastForward(181_000);
        assert.equal(chartReads, 7);
        assert.equal(chartScopes.length, 7);
        assert.ok(chartScopes.every(([method, gameId, authorization]) => method === "GET"
          && gameId === ADMIN_V2_FIXTURE_GAME_ID && authorization === undefined));
        assert.ok(runtime.failedRequests.every((entry) => entry.includes(historyPath) && /abort|cancel/i.test(entry)),
          runtime.failedRequests.join("\n"));
        assertSameOriginBffRequests(fixture, runtime.runId, "Market history cadence");
        if (browserEngine.name() === "chromium") {
          await assertCleanRuntime(runtime, "Market history cadence", { expectedHttpStatuses: [429], allowRedirectAbort: true });
        } else {
          assert.ok(runtime.errors.every((entry) => entry.startsWith("console:") &&
            (expectedResourceConsoleError(entry) || runtime.securityWarnings.includes(entry.replace(/^console: /, "error: ")))));
          assert.ok(runtime.httpFailures.every(({ status }) => status === 429));
        }
        return { viewport: `${viewport.width}x${viewport.height}`, historyReads: chartReads, manualDetailReads: count("/profile"),
          protectedPanelsRetained: saved.length, duplicateResumeReads: 0, hiddenOrOfflineReads: 0, offRouteReads: 0,
          recoveryAfter429: true, browserConsoleDiagnostics: runtime.errors.length };
      } finally {
        retired.resolve();
        await runtime.close();
      }
    });
  }

  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    await runCheck(`market-previous-session-${viewport.width}x${viewport.height}`, async () => {
      const assetPath = `${MARKET_ASSETS_PATH}/${ADMIN_V2_FIXTURE_MARKET_ASSET_ID}`;
      const verified = {
        status: "verified_close",
        tradingDay: "2026-12-10",
        timezone: "Asia/Seoul",
        opensAt: "2026-12-09T23:00:00Z",
        closesAt: "2026-12-10T08:00:00Z",
        finalizedAt: "2026-12-10T08:00:03Z",
        observedAt: "2026-12-10T07:59:56.123456Z",
        priceDecimal: "99999999999999.9998",
        listingCurrencyCode: "NRC",
      };
      let period = verified;
      const candles = [
        { tickIndex: 8, timestamp: "2026-12-10T07:59:56.123456Z", closeDecimal: "99999999999999.9998", close: 1e14 },
        { tickIndex: 9, timestamp: "2026-12-10T23:00:01Z", closeDecimal: "99999999999999.9999", close: 1e14 },
      ];
      const historyReads = [];
      const runtime = await createRuntime(browser, fixture, "ready", viewport, {
        async configureContext(context) {
          await context.pages()[0].clock.install();
          await context.route((url) => url.pathname.endsWith(`${assetPath}/profile`), async (route) => {
            const response = await route.fetch();
            const { data } = await response.json();
            await route.fulfill({ response, json: { data: { asset: { ...data.asset, listingCurrencyCode: "NRC" } } } });
          });
          await context.route((url) => url.pathname.endsWith(`${assetPath}/chart`), async (route) => {
            const request = route.request();
            historyReads.push([request.method(), request.headers()["x-econovaria-game-id"]]);
            const response = await route.fetch();
            await route.fulfill({ response, json: { data: { candles, previousListingPeriod: period } } });
          });
        },
      });
      try {
        const { page } = runtime;
        await waitForReady(page);
        const { opener, dialog } = await openInstrumentDetail(page, "NRCX");
        const previous = dialog.getByRole("region", { name: "Previous trading session" });
        const picker = dialog.getByRole("combobox", { name: "Inspect a price observation" });
        await previous.getByText("99,999,999,999,999.9998 NRC", { exact: true }).waitFor();
        assert.match(await previous.innerText(), /Dec 10, 2026 · Asia\/Seoul/);
        assert.equal(await previous.locator("time").last().getAttribute("datetime"), verified.observedAt);
        assert.equal(await previous.getByText("+0.0001 NRC", { exact: true }).count(), 1);
        await previous.scrollIntoViewIfNeeded();
        await capture(page, "previous-listing-period", viewport);
        await picker.selectOption("recorded:8:2026-12-10T07:59:56.123456Z");
        await picker.focus();
        const selected = await picker.inputValue();
        const initialReadCount = marketRequests(fixture, runtime.runId).length;
        const states = [
          [{ status: "no_receipt" }, "No previous session close has been recorded."],
          [{ ...verified, status: "empty", priceDecimal: null, listingCurrencyCode: null, observedAt: null },
            "No prices were recorded during this session."],
          [{ ...verified, status: "incomplete", priceDecimal: null, listingCurrencyCode: null, observedAt: null },
            "Closing price unavailable because the session record is incomplete."],
          [{ ...verified, listingCurrencyCode: "ECO" }, "Previous session close is unavailable for this listing."],
        ];
        for (const [next, message] of states) {
          period = next;
          await page.clock.fastForward(61_000);
          await previous.getByText(message, { exact: true }).waitFor();
          assert.equal(await previous.getByText("+0.0001 NRC", { exact: true }).count(), 0);
          assert.equal(await picker.inputValue(), selected);
          assert.equal(await picker.evaluate((node) => node === document.activeElement), true);
        }
        period = verified;
        await page.clock.fastForward(61_000);
        await previous.getByText("+0.0001 NRC", { exact: true }).waitFor();
        assert.deepEqual(historyReads, Array.from({ length: 6 }, () => ["GET", ADMIN_V2_FIXTURE_GAME_ID]));
        assert.deepEqual(marketRequests(fixture, runtime.runId).slice(initialReadCount).map(({ pathname }) => pathname),
          Array.from({ length: 5 }, () => `${assetPath}/chart`));
        await assertNoHorizontalOverflow(page, "Previous trading session");
        await closeAndAssertFocus(page, opener, dialog, "Previous trading session");
        assertSameOriginBffRequests(fixture, runtime.runId, "Previous trading session");
        return { viewport, closePrecision: 4, observationPrecision: 6,
          dispositions: states.length, chartOnlyReads: 5, retainedSelection: true, retainedFocus: true };
      } finally {
        await runtime.close();
      }
    });
  }

  for (const viewport of [{ width: 320, height: 568 }, { width: 768, height: 1024 }, { width: 1366, height: 768 }]) {
    await runCheck(`market-history-access-${viewport.width}x${viewport.height}`, async () => {
      const assetPath = `${MARKET_ASSETS_PATH}/${ADMIN_V2_FIXTURE_MARKET_ASSET_ID}`;
      const historyPath = `${assetPath}/chart`;
      const reads = [];
      const modes = [200, 503, 200, 403, 200, 404, 200];
      const runtime = await createRuntime(browser, fixture, "ready", viewport, {
        async configureContext(context) {
          await context.pages()[0].clock.install();
          await context.route((url) => url.pathname.endsWith(historyPath), async (route) => {
            const status = modes[reads.length] ?? 500;
            const request = route.request();
            reads.push([status, request.method(), request.headers()["x-econovaria-game-id"]]);
            if (status === 200) {
              const chart = [{ tickIndex: 12, timestamp: "2026-12-10T00:00:00Z", close: 81.125 },
                { tickIndex: 13, timestamp: "2026-12-10T00:01:00Z", close: reads.length === 1 ? 82.25 : 83.125 }];
              return route.fulfill({ json: { data: { candles: chart, chart } } });
            }
            const code = ({ 503: "UPSTREAM_UNAVAILABLE", 403: "PERMISSION_DENIED", 404: "NOT_FOUND" })[status];
            await route.fulfill({ status, json: { error: { code, message: ADMIN_V2_RAW_BACKEND_DIAGNOSTIC } } });
          });
        },
      });
      const { page } = runtime;
      try {
        await waitForReady(page);
        const { dialog } = await openInstrumentDetail(page, "NRCX");
        const picker = dialog.getByRole("combobox", { name: "Inspect a price observation" });
        const selected = "recorded:12:2026-12-10T00:00:00Z";
        await picker.selectOption(selected);
        await picker.focus();
        const stale = dialog.getByText("Couldn’t refresh price history. Showing the last loaded prices.");
        await page.clock.fastForward(61_000);
        await stale.waitFor({ timeout: 4_000 });
        assert.equal(await picker.inputValue(), selected);
        assert.ok(await picker.evaluate((node) => node === document.activeElement));
        await stale.scrollIntoViewIfNeeded();
        await capture(page, "history-access-transient", viewport);
        await page.clock.fastForward(61_000);
        await stale.waitFor({ state: "hidden", timeout: 4_000 });
        assert.match(await dialog.innerText(), /83\.125/);
        assert.equal(await picker.inputValue(), selected);
        assert.ok(await picker.evaluate((node) => node === document.activeElement));
        await page.clock.fastForward(61_000);
        await waitForMarketState(page, "failed");
        await capture(page, "history-access-denied", viewport);
        assert.equal(await dialog.count(), 0, "A denied Market must retire the open instrument");
        const failure = page.locator(".admin-market-route [role=alert]");
        assert.match(await failure.innerText(), /You do not have permission to view Market data for this class\./);
        assert.ok(await failure.evaluate((node) => node === document.activeElement));
        assert.equal(await page.locator(".admin-freshness [role=status]").innerText(), "Access denied");
        assert.equal(await page.locator(".admin-freshness__refresh").count(), 0);
        const topbar = await page.locator(".admin-topbar").boundingBox();
        const badge = await page.locator(".admin-freshness").boundingBox();
        assert.ok(badge.y >= topbar.y + topbar.height, "The Access denied badge must clear the top bar");
        assert.doesNotMatch(await page.locator("body").innerText(), /81\.125|83\.125|NRCX|last loaded prices/);
        assert.equal(await page.locator("[data-market-history-panel], [data-market-observation-picker]").count(), 0);
        await assertNoHorizontalOverflow(page, "Market denied renewal");
        await assertNoPrivateIdsOrRawDetails(page, "Market denied renewal");
        await page.clock.fastForward(181_000);
        assert.equal(reads.length, 4, "Market revocation must stop automatic reads");
        const routeRefresh = page.locator('[data-market-action="refresh"]');
        assert.ok(await routeRefresh.isEnabled());
        await routeRefresh.click();
        await waitForReady(page);
        assert.equal(await dialog.count(), 0, "Recovery may not reopen the earlier selection");
        const reopened = await openInstrumentDetail(page, "NRCX");
        const fresh = reopened.dialog.getByRole("combobox", { name: "Inspect a price observation" });
        await fresh.focus();
        assert.equal(await fresh.inputValue(), "");
        await page.clock.fastForward(61_000);
        await reopened.dialog.getByText("Price history could not be loaded", { exact: true }).waitFor({ timeout: 4_000 });
        assert.equal(await fresh.count(), 0);
        const refresh = reopened.dialog.getByRole("button", { name: "Refresh instrument detail" });
        assert.ok(await refresh.evaluate((node) => node === document.activeElement));
        assert.match(await reopened.dialog.innerText(), /Price history isn’t available for this instrument/);
        assert.doesNotMatch(await reopened.dialog.innerText(), /81\.125|83\.125|last loaded prices/);
        assert.equal(await reopened.dialog.locator(".admin-market-detail__metrics").count(), 1);
        await assertNoPrivateIdsOrRawDetails(page, "Market missing chart");
        await capture(page, "history-access-missing-chart", viewport);
        await page.clock.fastForward(181_000);
        assert.equal(reads.length, 6, "Missing price history must stop automatic reads");
        await page.route((url) => url.pathname.endsWith(`${assetPath}/profile`), (route) => route.fulfill({
          status: 404, json: { error: { code: "NOT_FOUND", message: ADMIN_V2_RAW_BACKEND_DIAGNOSTIC } },
        }));
        await refresh.focus();
        await page.keyboard.press("Enter");
        const missing = reopened.dialog.getByRole("alert");
        await missing.getByText("Instrument unavailable").waitFor({ timeout: 4_000 });
        assert.ok(await missing.evaluate((node) => node === document.activeElement));
        assert.doesNotMatch(await reopened.dialog.innerText(), /81\.125|83\.125|Active listing|Current price/);
        await assertNoPrivateIdsOrRawDetails(page, "Market missing listing");
        await assertNoHorizontalOverflow(page, "Market missing listing");
        await capture(page, "history-access-missing-asset", viewport);
        await closeAndAssertFocus(page, reopened.opener, reopened.dialog, "Market missing listing");
        await waitForReady(page);
        await page.clock.fastForward(181_000);
        assert.deepEqual(reads, modes.map((status) => [status, "GET", ADMIN_V2_FIXTURE_GAME_ID]));
        await assertCleanRuntime(runtime, "Market access", { expectedHttpStatuses: [503, 403, 404] });
        return { viewport, chartStatuses: modes, transientFocusRetained: true, deniedStateCleared: true, scoped404: true };
      } finally {
        await runtime.close();
      }
    });
  }

  for (const [width, height, status] of [[320, 568, 429], [768, 1024, 503], [1366, 768, 429]]) {
    await runCheck(`market-history-wait-${status}-${width}x${height}`, async () => {
      const viewport = { width, height };
      const first = `${MARKET_ASSETS_PATH}/${ADMIN_V2_FIXTURE_MARKET_ASSET_ID}/chart`;
      const second = `${MARKET_ASSETS_PATH}/${ADMIN_V2_FIXTURE_MARKET_NO_HISTORY_ASSET_ID}/chart`;
      const charts = [];
      const runtime = await createRuntime(browser, fixture, "ready", viewport, {
        async configureContext(context) {
          await context.pages()[0].clock.install();
          await context.route((url) => url.pathname.endsWith(first) || url.pathname.endsWith(second), async (route) => {
            const request = route.request();
            const original = new URL(request.url()).pathname.endsWith(first);
            charts.push([original ? "NRCX" : "HANUL", request.method(), request.headers()["x-econovaria-game-id"]]);
            if (charts.length === 2) return route.fulfill({
              status, headers: { "retry-after": "120" },
              json: { error: { code: status === 429 ? "RATE_LIMITED" : "UPSTREAM_UNAVAILABLE",
                message: ADMIN_V2_RAW_BACKEND_DIAGNOSTIC } },
            });
            const chart = [{ tickIndex: 8, timestamp: "2026-12-10T00:01:00Z", close: original ? 81.125 : 74.875 },
              { tickIndex: 9, timestamp: "2026-12-10T00:02:00Z", close: original ? 82.25 : 75.25 }];
            return route.fulfill({ json: { data: { candles: chart, chart } } });
          });
        },
      });
      const { page } = runtime;
      const reads = (suffix) => marketRequests(fixture, runtime.runId).filter(({ pathname }) => pathname.endsWith(suffix)).length;
      const inspect = (dialog) => dialog.getByRole("combobox", { name: "Inspect a price observation" });
      const refresh = (dialog) => dialog.getByRole("button", { name: "Refresh instrument detail" });
      const wait = (dialog) => dialog.getByText(/Price history can refresh after/);
      const ready = (dialog) => dialog.locator('[data-market-detail-state="ready"]').waitFor({ timeout: 5_000 });
      try {
        await waitForReady(page);
        const original = await openInstrumentDetail(page, "NRCX");
        const selection = "recorded:8:2026-12-10T00:01:00Z";
        await inspect(original.dialog).selectOption(selection);
        await inspect(original.dialog).focus();
        await page.clock.fastForward(61_000);
        await original.dialog.getByText(/Showing the last loaded prices/).waitFor({ timeout: 5_000 });
        assert.equal(await inspect(original.dialog).inputValue(), selection);
        assert.ok(await inspect(original.dialog).evaluate((node) => node === document.activeElement));
        await closeAndAssertFocus(page, original.opener, original.dialog, "Market wait");
        const same = await openInstrumentDetail(page, "NRCX");
        await ready(same.dialog);
        await refresh(same.dialog).scrollIntoViewIfNeeded();
        await capture(page, "history-wait-reopened", viewport);
        assert.equal(charts.length, 2, "Reopening the drawer must honor Retry-After");
        assert.equal(await inspect(same.dialog).inputValue(), selection);
        assert.ok(await wait(same.dialog).isVisible());
        assert.ok((await wait(same.dialog).boundingBox()).width >= 200, "The wait explanation must remain readable");
        assert.match(await same.dialog.innerText(), /Showing the last loaded prices/);
        await page.clock.fastForward(20_000);
        await refresh(same.dialog).focus();
        await page.keyboard.press("Enter");
        await waitUntil(() => reads("/financials") === 3, "independent financial refresh");
        await ready(same.dialog);
        assert.equal(charts.length, 2, "Manual detail refresh may only read the available panels");
        assert.equal(await inspect(same.dialog).inputValue(), selection);
        assert.ok(await refresh(same.dialog).evaluate((node) => node === document.activeElement));
        await closeAndAssertFocus(page, same.opener, same.dialog, "Market wait after refresh");
        const next = await openInstrumentDetail(page, "HANUL");
        await ready(next.dialog);
        assert.equal(charts.length, 2, "Changing tickers must honor the same chart wait");
        assert.equal(reads("/profile"), 4);
        assert.equal(reads("/financials"), 4);
        assert.equal(await inspect(next.dialog).count(), 0);
        assert.equal(await next.dialog.locator("[data-market-history-panel]").evaluate((node) =>
          [...node.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.textContent.trim())), false,
        "Unavailable chart data must not leave a bare value in its place");
        assert.doesNotMatch(await next.dialog.innerText(), /81\.125|82\.25|Showing the last loaded prices/);
        await wait(next.dialog).scrollIntoViewIfNeeded();
        await capture(page, "history-wait-changed", viewport);
        await assertNoHorizontalOverflow(page, "Market waiting for price history");
        await assertNoPrivateIdsOrRawDetails(page, "Market waiting for price history");
        await refresh(next.dialog).focus();
        await page.clock.fastForward(90_000);
        assert.equal(charts.length, 2);
        await page.clock.fastForward(12_000);
        await inspect(next.dialog).waitFor({ timeout: 5_000 });
        assert.equal(await inspect(next.dialog).inputValue(), "");
        assert.match(await next.dialog.innerText(), /74\.875/);
        assert.equal(await wait(next.dialog).count(), 0);
        assert.ok(await refresh(next.dialog).evaluate((node) => node === document.activeElement));
        assert.deepEqual(charts, ["NRCX", "NRCX", "HANUL"].map((ticker) => [ticker, "GET", ADMIN_V2_FIXTURE_GAME_ID]));
        assert.equal(reads("/profile"), 4);
        assert.equal(reads("/financials"), 4);
        await capture(page, "history-wait-recovered", viewport);
        await closeAndAssertFocus(page, next.opener, next.dialog, "Market wait after switching instruments");
        await assertCleanRuntime(runtime, "Market waiting for history", { expectedHttpStatuses: [status] });
        return { viewport, status, chartReads: charts.length, explicitDetailReads: reads("/profile"), selectedInspection: true };
      } finally {
        await runtime.close();
      }
    });
  }

  await runCheck("market-observation-class-scope", async () => {
    const otherGameId = "55000000-0000-4000-8000-000000000005";
    const otherGameName = "Harbor Market Class";
    const otherAssetId = "56000000-0000-4000-8000-000000000006";
    const secondMarket = `/games/${otherGameId}/market`;
    const secondAsset = `${secondMarket}/assets/${otherAssetId}`;
    const initialChart = `${MARKET_ASSETS_PATH}/${ADMIN_V2_FIXTURE_MARKET_ASSET_ID}/chart`;
    const release = Promise.withResolvers();
    const attempted = Promise.withResolvers();
    const secondAssetModel = {
      id: otherAssetId, assetId: otherAssetId, symbol: "NRCX", ticker: "NRCX",
      companyName: "Harbor Research", assetType: "stock", listingCurrencyCode: "ALT", currentPrice: 17.25, isActive: true,
    };
    const data = (chart) => ({ candles: chart, chart });
    const point = (tickIndex, close) => ({ tickIndex, close, timestamp: "2026-12-10T00:00:00Z" });
    const requests = [];
    let initialReads = 0;
    let secondChartReads = 0;
    const runtime = await createRuntime(browser, fixture, "ready", { width: 390, height: 844 }, {
      async configureContext(context) {
        await context.pages()[0].clock.install();
        await context.route("**/functions/v1/web-session-api/status", async (route) => {
          const response = await route.fetch();
          const body = await response.json();
          const otherGame = { ...body.activeGameSessions[0], id: otherGameId, gameSessionId: otherGameId,
            name: otherGameName, title: otherGameName, gameCode: "PORT9" };
          await route.fulfill({ response, json: { ...body, activeGameSessions: [...body.activeGameSessions, otherGame] } });
        });
        await context.route((url) => url.pathname.includes(secondMarket + "/"), async (route) => {
          const request = route.request();
          const requestPath = new URL(request.url()).pathname;
          requests.push([request.method(), request.headers()["x-econovaria-game-id"]]);
          if (requestPath.endsWith(secondAsset + "/chart")) {
            if (++secondChartReads === 2) {
              return route.fulfill({ status: 401,
                json: { error: { code: "SESSION_EXPIRED", message: ADMIN_V2_RAW_BACKEND_DIAGNOSTIC } } });
            }
            return route.fulfill({ json: { data: data([point(1, 17.25)]) } });
          }
          if (requestPath.endsWith(secondAsset + "/profile")) {
            return route.fulfill({ json: { data: { asset: secondAssetModel } } });
          }
          if (requestPath.endsWith(secondAsset + "/financials")) {
            return route.fulfill({ json: { data: { financials: {} } } });
          }
          if (requestPath.endsWith(secondMarket + "/assets")) {
            return route.fulfill({ json: { data: { assets: [secondAssetModel] } } });
          }
          return route.fulfill({ json: { data: { events: [], trades: [] } } });
        });
        await context.route((url) => url.pathname.endsWith(initialChart), async (route) => {
          initialReads += 1;
          if (initialReads === 1) return route.fulfill({ json: { data: data([point(7, 61.5)]) } });
          await release.promise;
          try {
            await route.fulfill({ json: { data: data([point(8, 91.25)]) } });
            attempted.resolve(true);
          } catch (error) {
            attempted.resolve(/abort|cancel|interception|closed/i.test(error.message));
          }
        });
      },
    });
    try {
      await waitForReady(runtime.page);
      const { dialog } = await openInstrumentDetail(runtime.page, "NRCX");
      const picker = dialog.getByRole("combobox", { name: "Inspect a price observation" });
      await picker.selectOption("recorded:7:2026-12-10T00:00:00Z");
      await runtime.page.clock.fastForward(61_000);
      await waitUntil(async () => initialReads === 2, "the old class background refresh to begin");
      await runtime.page.keyboard.press("Escape");
      const menu = runtime.page.getByRole("button", { name: "Open navigation" });
      if (await menu.isVisible()) await menu.click();
      await runtime.page.getByRole("button", { name: /Select game,/ }).click();
      await runtime.page.getByRole("dialog", { name: "Select game" })
        .getByRole("button", { name: `${otherGameName} · active` }).click();
      await runtime.page.waitForURL((url) => url.searchParams.get("game") === otherGameId && url.hash === "#market");
      await waitForReady(runtime.page);
      assert.equal(await runtime.page.getByRole("dialog", { name: "NRCX instrument detail" }).count(), 0);
      const next = await openInstrumentDetail(runtime.page, "NRCX");
      const nextPicker = next.dialog.getByRole("combobox", { name: "Inspect a price observation" });
      await nextPicker.waitFor();
      assert.equal(await nextPicker.inputValue(), "");
      assert.match(await next.dialog.locator(".admin-market-observation__result").innerText(), /17\.25 ALT/);
      release.resolve();
      assert.equal(await attempted.promise, true);
      assert.doesNotMatch(await next.dialog.innerText(), /61\.5|91\.25|Previously selected observation/);
      const now = await runtime.page.evaluate(() => Date.now());
      await runtime.page.clock.pauseAt(new Date(now + 61_000));
      await waitForMarketState(runtime.page, "failed");
      assert.equal(secondChartReads, 2);
      assert.equal(await next.dialog.count(), 0);
      assert.match(await runtime.page.locator(".admin-market-route [role=alert]").innerText(), /session has expired/);
      assert.doesNotMatch(await runtime.page.locator("body").innerText(), /61\.5|91\.25|17\.25|NRCX/);
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market class switch session expiry");
      await capture(runtime.page, "history-access-session-expired", { width: 390, height: 844 });
      await runtime.page.clock.fastForward(500);
      await runtime.page.waitForURL((url) => url.pathname === "/" && url.searchParams.get("mode") === "admin"
        && url.searchParams.get("reason") === "session-expired", { timeout: 10_000 });
      assert.ok(requests.length >= 6 && requests.every(([method, game]) => method === "GET" && game === otherGameId));
      return { selectedClasses: 2, sharedSymbol: true, retiredRefresh: true, readOnly: true, expiredSessionCleared: true };
    } finally {
      release.resolve();
      await runtime.close();
    }
  });

  await runCheck("instrument-financial-read-recovery", async () => {
    const results = [];
    for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
      const financialRequests = [];
      let failure = true;
      const financialPath = `${MARKET_ASSETS_PATH}/${ADMIN_V2_FIXTURE_MARKET_NO_HISTORY_ASSET_ID}/financials`;
      const runtime = await createRuntime(browser, fixture, "ready", viewport, {
        async configureContext(context) {
          await context.route((url) => url.pathname.endsWith(financialPath), async (route) => {
            const request = route.request();
            financialRequests.push([request.method(), request.headers()["x-econovaria-game-id"]]);
            await route.fulfill(failure ? {
              status: 503,
              json: { error: { code: "UPSTREAM_UNAVAILABLE", message: ADMIN_V2_RAW_BACKEND_DIAGNOSTIC, retryable: true } },
            } : { json: { data: { financials: { cashReserves: 0 } } } });
          });
        },
      });
      try {
        const { page } = runtime;
        await waitForReady(page);
        const { dialog, opener } = await openInstrumentDetail(page, "HANUL");
        const financials = dialog.locator(".admin-market-detail__section").filter({
          has: page.locator("#admin-market-detail-fundamentals"),
        });
        const retry = financials.getByRole("button", { name: "Retry instrument detail" });
        await retry.waitFor();
        assert.equal(await financials.getByText("Financial details aren’t available for this asset.", { exact: true }).count(), 0);
        assert.equal(await financials.locator("dl").count(), 0);
        assert.match(await dialog.getByRole("heading", { name: /Hanul/i }).first().innerText(), /Hanul/i);
        await assertNoPrivateIdsOrRawDetails(page, "Market financial read failure");
        await assertNoHorizontalOverflow(page, "Market financial read failure");
        await retry.scrollIntoViewIfNeeded();
        await capture(page, "instrument-financial-read-failure", viewport);
        failure = false;
        await retry.press("Enter");
        const reserves = financials.getByText("Cash reserves", { exact: true }).locator("..").locator("dd");
        await reserves.waitFor();
        assert.equal(await reserves.textContent(), "0");
        const heading = financials.getByRole("heading", { name: "Financial details", exact: true });
        assert.equal(await heading.evaluate((element) => document.activeElement === element), true);
        assert.equal(await retry.count(), 0);
        assert.deepEqual(financialRequests, [["GET", ADMIN_V2_FIXTURE_GAME_ID], ["GET", ADMIN_V2_FIXTURE_GAME_ID]]);
        await reserves.scrollIntoViewIfNeeded();
        await capture(page, "instrument-financial-read-recovered", viewport);
        await closeAndAssertFocus(page, opener, dialog, "Financial read recovery");
        results.push({ viewport, financialReads: financialRequests.length, zeroCashReserves: true });
      } finally {
        await runtime.close();
      }
    }
    return { results };
  });

  await runCheck("instrument-detail-missing-history-fundamentals", async () => {
    const runtime = await createRuntime(browser, fixture, "ready");
    try {
      await waitForReady(runtime.page);
      const { opener, dialog } = await openInstrumentDetail(runtime.page, "HANUL");
      await waitUntil(
        () => marketRequests(fixture, runtime.runId).filter(({ pathname }) => (
          pathname.startsWith(`${MARKET_ASSETS_PATH}/${ADMIN_V2_FIXTURE_MARKET_NO_HISTORY_ASSET_ID}/`)
        )).length === 3,
        "HANUL profile, chart, and financial reads",
      );
      const detailText = await dialog.innerText();
      assert.match(detailText, /HANUL/);
      assert.match(detailText, /No (?:recorded )?price history|Price history (?:is )?unavailable|History unavailable/i);
      assert.match(detailText, /No fundamentals|Fundamentals unavailable|financial details unavailable|Not available/i);
      assert.equal(await dialog.getByRole("img").count(), 0, "Missing history rendered a fabricated chart");
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Market detail without history");
      await assertNoHorizontalOverflow(runtime.page, "Market detail without history");
      await dialog.locator(".admin-market-chart__empty").scrollIntoViewIfNeeded();
      await capture(runtime.page, "instrument-detail-no-history");
      await closeAndAssertFocus(runtime.page, opener, dialog, "Market no-history detail");
      await assertCleanRuntime(runtime, "Market detail without history");
      return { scenario: "detail-no-history", detailReads: 3, fabricatedRanges: false };
    } finally {
      await runtime.close();
    }
  });

  for (const mixed of [false, true]) {
    const scenario = mixed ? "mixed-instrument-history" : "exact-instrument-and-history";
    await runCheck(scenario, async () => {
      const assetPath = `${MARKET_ASSETS_PATH}/${ADMIN_V2_FIXTURE_MARKET_ASSET_ID}`;
      const viewport = mixed ? { width: 1024, height: 540 } : { width: 320, height: 568 };
      const higher = "99999999999999.9999";
      const lower = "99999999999999.9998";
      const historyPrices = mixed ? ["99999999999999.9", "99999999999999.9001"] : [lower, higher];
      const historyLabels = mixed ? ["99,999,999,999,999.9 NRC", "99,999,999,999,999.9001 NRC"]
        : ["99,999,999,999,999.9998 NRC", "99,999,999,999,999.9999 NRC"];
      const runtime = await createRuntime(browser, fixture, "ready", viewport, {
        async configureContext(context) {
          const paths = [MARKET_ASSETS_PATH, `${assetPath}/profile`, `${assetPath}/chart`];
          await context.route((url) => paths.some((suffix) => url.pathname.endsWith(`/proxy${suffix}`)), async (route) => {
            const routePath = new URL(route.request().url()).pathname;
            const response = await route.fetch();
            const payload = await response.json();
            const fields = {
              currentPrice: Number(higher), previousClose: Number(lower),
              currentPriceDecimal: higher, previousCloseDecimal: lower,
              dayOpenDecimal: "99999999999999.1234", dayHighDecimal: higher, dayLowDecimal: "99999999999999.0123",
              change: -999_999_999, changePct: -99,
              marketCapDecimal: "9999999999999999.9999", listingCurrencyCode: "NRC",
            };
            if (routePath.endsWith(`${assetPath}/chart`)) {
              const candles = historyPrices.map((decimal, index) => ({
                tickIndex: index + 1, close: Number(decimal),
                ...(!mixed || index > 0 ? { closeDecimal: decimal } : {}),
                timestamp: `2026-12-10T00:0${index}:00Z`, volume: 0,
              }));
              return route.fulfill({ response, json: { data: { candles } } });
            }
            if (routePath.endsWith(`${assetPath}/profile`)) {
              return route.fulfill({ response, json: { data: { asset: { ...payload.data.asset, ...fields } } } });
            }
            const assets = payload.data.assets.map((asset) => asset.id === ADMIN_V2_FIXTURE_MARKET_ASSET_ID
              ? { ...asset, ...fields }
              : asset);
            return route.fulfill({ response, json: { data: { assets } } });
          });
        },
      });
      try {
        const { page } = runtime;
        await waitForReady(page);
        const overviewReads = marketRequests(fixture, runtime.runId).length;
        assert.equal(overviewReads, 3);
        await page.getByRole("searchbox", { name: "Search Market instruments" }).fill("NRCX");
        await waitUntil(async () => (await instrumentRows(page).count()) === 1, "Market filter narrowed the directory");
        assert.equal(marketRequests(fixture, runtime.runId).length, overviewReads);
        const row = page.getByRole("row").filter({ has: page.getByText("NRCX", { exact: true }) }).first();
        assert.match(await row.innerText(), /99,999,999,999,999\.9999[\s\S]*NRC/);
        const movementCell = row.locator('[data-column="change"]');
        assert.equal(await movementCell.textContent(), "Up +0.0001 (<0.0001%)");
        if (viewport.width < 768) {
          assert.equal(await movementCell.evaluate((node) => getComputedStyle(node, "::before").content),
            '"Change from reference"');
        } else {
          assert.equal(await page.getByRole("columnheader", { name: "Change from reference" }).count(), 1);
        }
        await movementCell.scrollIntoViewIfNeeded();
        await capture(page, "reference-movement-directory", viewport);
        const { opener, dialog } = await openInstrumentDetail(page, "NRCX");
        const chart = dialog.getByRole("img", { name: /Recorded price history/i }).first();
        await chart.waitFor({ state: "visible" });
        const labels = await dialog.locator(".admin-market-chart__summary dd").allTextContents();
        assert.deepEqual(labels.slice(0, 2), historyLabels);
        const points = (await chart.locator("polyline").getAttribute("points")).split(" ");
        assert.equal(points.length, 2);
        assert.ok(Number(points[0].split(",")[1]) > Number(points[1].split(",")[1]));
        const timeline = dialog.locator(".admin-market-chart__timeline");
        const observationLabels = await timeline.locator("span").allTextContents();
        const description = await chart.locator("desc").textContent();
        observationLabels.forEach((label) => assert.ok(description.includes(label)));
        assert.ok(await timeline.evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize) >= 11));
        const metrics = dialog.locator('[aria-label="Instrument price and market metrics"]');
        const ordered = [
          ["Current price", "99,999,999,999,999.9999"],
          ["Change from reference", "Up +0.0001 (<0.0001%)"],
          ["Reference price", "99,999,999,999,999.9998"],
          ["Stored opening price", "99,999,999,999,999.1234"],
          ["Stored high", "99,999,999,999,999.9999"],
          ["Stored low", "99,999,999,999,999.0123"],
          ["Market cap", "9,999,999,999,999,999.9999"],
        ];
        for (const [label, value] of ordered) {
          const fact = metrics.getByText(label, { exact: true }).locator("..");
          assert.equal(await fact.locator("dd").textContent(), value);
          assert.equal(await fact.locator("small").textContent(), "NRC");
        }
        assert.doesNotMatch(await metrics.innerText(), /Daily movement|Previous close|Day high|Day low/iu);
        assert.match(await dialog.innerText(), /Previous session close is unavailable for this listing/i);
        assert.equal(marketRequests(fixture, runtime.runId).length, overviewReads + 3);
        await metrics.getByText("Reference price", { exact: true }).scrollIntoViewIfNeeded();
        await capture(page, "reference-movement-detail", viewport);
        await assertNoHorizontalOverflow(page, "Exact Market detail");
        await assertNoPrivateIdsOrRawDetails(page, "Exact Market detail");
        await chart.scrollIntoViewIfNeeded();
        await capture(page, mixed ? "instrument-detail-mixed-history" : "instrument-detail-exact-history", viewport);
        await closeAndAssertFocus(page, opener, dialog, "Exact Market detail");
        if (browserEngine.name() === "chromium") {
          await assertCleanRuntime(runtime, "Exact Market detail");
        } else {
          assert.ok(runtime.errors.every((entry) =>
            runtime.securityWarnings.includes(entry.replace(/^console: /, "error: "))));
          assert.deepEqual(runtime.httpFailures, []);
          assert.deepEqual(runtime.failedRequests, []);
        }
        assertSameOriginBffRequests(fixture, runtime.runId, "Exact Market detail");
        return { scenario, distinctPoints: true, readableObservationLabels: true, exactReference: true,
          filterReads: 0, boardReads: overviewReads, detailReads: 3, writes: 0, viewport,
          browserConsoleDiagnostics: runtime.errors.length };
      } finally {
        await runtime.close();
      }
    });
  }

  await runCheck("malformed-optional-metadata", async () => {
    const assetPath = `${MARKET_ASSETS_PATH}/a3000000-0000-4000-8000-000000000003`;
    const viewport = { width: 320, height: 568 };
    const runtime = await createRuntime(browser, fixture, "ready", viewport, {
      async configureContext(context) {
        await context.route(`**/proxy${assetPath}/profile`, async (route) => {
          const response = await route.fetch();
          const payload = await response.json();
          const price = 9_876_543_210.1234;
          const asset = {
            ...payload.data.asset, price, currentPrice: price, previousClose: price,
            open: price, high: price, low: price, marketCap: null,
          };
          await route.fulfill({ response, json: { ...payload, data: { ...payload.data, asset } } });
        });
      },
    });
    try {
      await waitForReady(runtime.page);
      const { opener, dialog } = await openInstrumentDetail(runtime.page, "FLAT");
      await waitUntil(
        () => marketRequests(fixture, runtime.runId).filter(({ pathname }) => pathname.startsWith(`${assetPath}/`)).length === 3,
        "FLAT malformed optional-field detail reads",
      );
      assert.match(await dialog.innerText(), /FLAT/);
      const prices = dialog.locator('.admin-market-detail__resolved [aria-label="Instrument price and market metrics"]');
      await prices.waitFor({ state: "visible" });
      const observed = (label) => prices.getByText(label, { exact: true }).locator("..").locator("dd");
      assert.equal(await observed("Current price").textContent(), "9,876,543,210.1234");
      assert.equal(await observed("Change from reference").textContent(), "Flat 0 (0%)");
      assert.equal(await observed("Market cap").textContent(), "Not available");
      assert.equal(await observed("Beta").textContent(), "Not available");
      assert.match(await prices.innerText(), /Currency unavailable/);
      await assertNoPrivateIdsOrRawDetails(runtime.page, "Malformed Market metadata");
      await assertNoHorizontalOverflow(runtime.page, "Malformed Market metadata");
      await observed("Market cap").scrollIntoViewIfNeeded();
      await capture(runtime.page, "instrument-value-meaning", viewport);
      await closeAndAssertFocus(runtime.page, opener, dialog, "Malformed Market detail");
      await assertCleanRuntime(runtime, "Malformed Market metadata");
      assert.ok(marketRequests(fixture, runtime.runId).every(({ method }) => method === "GET"));
      return { scenario: "malformed-optionals", safeNormalization: true, confirmedZero: true, reportedPricePrecision: 4 };
    } finally {
      await runtime.close();
    }
  });
} finally {
  await browser?.close();
  await fixture.close();
}

const failedChecks = checks.filter(({ status }) => status === "failed");
const result = {
  roadmapItem: "BETA-ADMIN-UI-V2-003",
  fixture: "local same-origin HttpOnly Admin BFF read-only financial-Market fixture",
  staticRoot: path.relative(REPOSITORY_ROOT, STATIC_ROOT) || ".",
  generatedAt: new Date().toISOString(),
  selectedGameUrlContract: "documented legacy exception; excluded from URL assertion and forbidden in rendered content",
  viewports: VIEWPORTS.map(({ width, height }) => `${width}x${height}`),
  browser: browserEngine.name(),
  checks,
  counts: {
    total: checks.length,
    passed: checks.length - failedChecks.length,
    failed: failedChecks.length,
  },
  evidence,
  resourceManifest: [...resourceManifest.values()].sort((left, right) => (
    left.pathname.localeCompare(right.pathname)
      || left.status - right.status
      || left.contentType.localeCompare(right.contentType)
  )),
  diagnostics,
  status: failedChecks.length === 0 ? "passed" : "failed",
};
writeFileSync(RESULT_PATH, `${JSON.stringify(result, null, 2)}\n`);

if (checks.length === 0) throw new Error("No Market browser checks matched.");

if (failedChecks.length > 0) {
  const summary = failedChecks.map(({ name, failure }) => `${name}: ${failure}`).join("\n\n");
  throw new Error(`Admin v2 Market browser suite found ${failedChecks.length} failure(s):\n${summary}`);
}

process.stdout.write(
  `Admin v2 Market browser suite passed: ${checks.length} checks, ${evidence.length} screenshots, 0 failures.\n`,
);
