import assert from "node:assert/strict";
import { verifyAccountControls } from "./admin-account-controls-browser-check.mjs";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";
import { verifyDepartingAdminModuleAborts } from "./admin-session-redirect-diagnostics.mjs";
import { buildVercelDeployment } from "./build-vercel-runtime-config.mjs";

import {
  ADMIN_V2_FIXTURE_ADMIN_ID,
  ADMIN_V2_FIXTURE_CSRF,
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_FIXTURE_GAME_UPDATED_AT,
  ADMIN_V2_FIXTURE_OPAQUE_GAME_ID,
  ADMIN_V2_FIXTURE_LONG_ADMIN_NAME,
  ADMIN_V2_FIXTURE_LONG_GAME_NAME,
  ADMIN_V2_FIXTURE_LONG_PLAYER_NAME,
  ADMIN_V2_RAW_BACKEND_DIAGNOSTIC,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";
import {
  ADMIN_NAVIGATION_GROUPS,
  ADMIN_NAVIGATION_ROUTES,
} from "../admin/v2/src/core/navigation-registry.js";

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = path.resolve(SCRIPT_DIRECTORY, "..");
const STATIC_ROOT = path.resolve(
  REPOSITORY_ROOT,
  String(process.env.ADMIN_V2_STATIC_ROOT || ".").trim() || ".",
);
const EVIDENCE_DIRECTORY = path.resolve(
  process.env.ADMIN_V2_EVIDENCE_DIR
    || path.join(REPOSITORY_ROOT, "docs", "operations", "evidence", "admin-ui-v2-store"),
);
const VIEWPORTS = Object.freeze([
  Object.freeze({ width: 1440, height: 900 }),
  Object.freeze({ width: 1280, height: 720 }),
  Object.freeze({ width: 1024, height: 768 }),
  Object.freeze({ width: 768, height: 1024 }),
  Object.freeze({ width: 390, height: 844 }),
  Object.freeze({ width: 320, height: 568 }),
]);
const DEFAULT_VIEWPORT = Object.freeze({ width: 1280, height: 720 });
const SHORT_DESKTOP_VIEWPORT = Object.freeze({ width: 1024, height: 540 });
const DEVICE_ID = "a0000000-0000-4000-8000-00000000000a";
const SESSION_STORAGE_KEY = "econovaria.admin.auth.v1";
const DEVICE_STORAGE_KEY = "econovaria.device.v1";
const FORBIDDEN_UI_DETAILS = Object.freeze([
  "SELECT * FROM",
  "service_role",
  "SUPABASE_SERVICE_ROLE_KEY",
  "backend/supabase",
  "stack",
]);
const UUID_IN_URL_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const SECURITY_WARNING_PATTERN = /content security policy|trusted\s*types?|trustedtype|refused to (?:execute|load|apply|connect)/i;
const LEGACY_NAVIGATION_DESTINATIONS = Object.freeze(
  ADMIN_NAVIGATION_ROUTES.filter((route) => route.migration === "legacy"),
);
const PLANNED_NAVIGATION_DESTINATIONS = Object.freeze(
  ADMIN_NAVIGATION_ROUTES.filter((route) => route.migration === "planned"),
);
// Preserves the eight previously accepted UUID-free URL assertions unchanged as
// deferred debt while the taxonomy correction changes route dispositions.
const DEFERRED_UUID_ROUTE_ASSERTION_IDS = Object.freeze([
  "players",
  "attendance",
  "contracts",
  "store",
  "marketplace",
  "world-management",
  "settings",
  "logs",
]);
const DEFERRED_UUID_ROUTE_ASSERTIONS = Object.freeze(
  DEFERRED_UUID_ROUTE_ASSERTION_IDS.map((routeId) =>
    ADMIN_NAVIGATION_ROUTES.find((route) => route.id === routeId)),
);
const runtimeDiagnostics = [];

mkdirSync(EVIDENCE_DIRECTORY, { recursive: true });

function screenshotName(state, viewport) {
  return `overview-${state}-${viewport.width}x${viewport.height}.png`;
}

function stateSelector(state) {
  return `[data-admin-v2-state="${state}"]`;
}

async function waitForState(page, state, timeout = 10_000) {
  await page.locator(stateSelector(state)).first().waitFor({ state: "attached", timeout });
}

async function waitForSessionGateRelease(page) {
  const gate = page.locator("#adminSessionGate");
  if (await gate.count()) {
    await gate.waitFor({ state: "detached", timeout: 10_000 });
  }
}

async function assertNoDocumentHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
  }));
  assert.ok(
    metrics.documentWidth <= metrics.viewportWidth + 1,
    `${label} has document horizontal overflow: ${metrics.documentWidth}px / ${metrics.viewportWidth}px`,
  );
  assert.ok(
    metrics.bodyWidth <= metrics.viewportWidth + 1,
    `${label} body has horizontal overflow: ${metrics.bodyWidth}px / ${metrics.viewportWidth}px`,
  );
}

async function assertNoRawBackendDetails(page, label) {
  const bodyText = await page.locator("body").textContent() || "";
  const rawFragments = [ADMIN_V2_RAW_BACKEND_DIAGNOSTIC, ...FORBIDDEN_UI_DETAILS];
  for (const fragment of rawFragments) {
    assert.equal(
      bodyText.toLowerCase().includes(fragment.toLowerCase()),
      false,
      `${label} rendered forbidden backend detail: ${fragment}`,
    );
  }
  assert.equal(bodyText.includes(ADMIN_V2_FIXTURE_GAME_ID), false, `${label} rendered the internal game UUID`);
  assert.equal(bodyText.includes(ADMIN_V2_FIXTURE_ADMIN_ID), false, `${label} rendered the internal administrator UUID`);
}

async function assertNoRuntimeErrors(runtime, label, {
  allowExpectedHttpConsoleError = false,
  allowExpectedRedirectAborts = false,
  expectedSessionRedirect = null,
} = {}) {
  const unexpectedErrors = allowExpectedHttpConsoleError && runtime.httpFailures.length > 0
    ? runtime.errors.filter((entry) => !/^console: Failed to load resource: the server responded with a status of \d+ \(.+\)$/i.test(entry))
    : runtime.errors;
  assert.deepEqual(unexpectedErrors, [], `${label} emitted browser errors:\n${unexpectedErrors.join("\n")}`);
  assert.deepEqual(
    runtime.securityWarnings,
    [],
    `${label} emitted CSP or Trusted Types warnings:\n${runtime.securityWarnings.join("\n")}`,
  );
  const verifiedModuleAborts = expectedSessionRedirect
    ? await verifyDepartingAdminModuleAborts(runtime.failedRequestDetails, expectedSessionRedirect, runtime.context.request)
    : new Set();
  runtime.verifiedRedirectModuleAborts.push(...[...verifiedModuleAborts].map((index) => runtime.failedRequestDetails[index]));
  const unexpectedFailedRequests = runtime.failedRequests.filter((entry, index) =>
    !verifiedModuleAborts.has(index)
      && !(allowExpectedRedirectAborts && /\?mode=admin&reason=session-expired net::ERR_ABORTED$/i.test(entry))
  );
  assert.deepEqual(
    unexpectedFailedRequests,
    [],
    `${label} emitted failed browser requests:\n${unexpectedFailedRequests.join("\n")}`,
  );
  const missingStatic = runtime.httpFailures.filter(({ url }) => {
    const pathname = new URL(url).pathname;
    return !pathname.startsWith("/functions/v1/web-session-api/");
  });
  assert.deepEqual(missingStatic, [], `${label} emitted missing or failed static requests`);

  assert.ok(runtime.resourceContentTypes.some(({ kind }) => kind === "javascript"), `${label} loaded no JavaScript`);
  assert.ok(runtime.resourceContentTypes.some(({ kind }) => kind === "css"), `${label} loaded no CSS`);
  for (const resource of runtime.resourceContentTypes) {
    if (resource.kind === "javascript") {
      assert.match(resource.contentType, /^(?:application|text)\/javascript\b/i, `${label} served invalid JavaScript MIME for ${resource.url}`);
    } else {
      assert.match(resource.contentType, /^text\/css\b/i, `${label} served invalid CSS MIME for ${resource.url}`);
    }
  }
}

async function assertClassRecordTime(page, label) {
  const card = page.getByRole("region", { name: "Current game", exact: true });
  const time = card.locator("time");
  assert.equal(await time.getAttribute("datetime"), ADMIN_V2_FIXTURE_GAME_UPDATED_AT, label);
  const formatted = await page.evaluate(() => new Intl.DateTimeFormat(undefined, {
    timeZone: "UTC", year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).format(new Date("2026-08-06T15:15:30Z")));
  assert.equal(await time.innerText(), formatted + " · UTC", label);
  assert.ok((await card.innerText()).includes("Class record updated " + formatted), label);
  assert.doesNotMatch(await card.innerText(), /\d{4}-\d{2}-\d{2}T/u, label);
}

async function assertMeaningfulOverview(page, label) {
  const heading = page.getByRole("heading", { level: 1, name: "Overview", exact: true });
  await heading.waitFor({ state: "visible" });
  await page.locator('[data-route="overview"][aria-current="page"]').waitFor({ state: "attached" });
  assert.equal(await page.locator('[data-route="world-management"]').count(), 1, `${label} omitted World Management`);
  assert.equal(
    (await page.locator('[data-route="world-management"]').textContent())?.trim(),
    "World Management",
  );
  assert.equal(await page.locator('[data-route="market"]').count(), 1, `${label} omitted Market`);
  assert.equal(await page.locator('[data-route="marketplace"]').count(), 1, `${label} omitted Marketplace`);
  assert.equal(
    await page.locator('[data-route="market"]').evaluate((element) => element === document.querySelector('[data-route="marketplace"]')),
    false,
    `${label} conflated Market and Marketplace`,
  );

  const bodyText = await page.locator("body").textContent() || "";
  assert.ok(bodyText.includes(ADMIN_V2_FIXTURE_LONG_GAME_NAME), `${label} omitted the long game name`);
  assert.ok(bodyText.includes(ADMIN_V2_FIXTURE_LONG_ADMIN_NAME), `${label} omitted the long administrator name`);
  assert.ok(bodyText.includes(ADMIN_V2_FIXTURE_LONG_PLAYER_NAME), `${label} omitted the long player name`);
  assert.doesNotMatch(bodyText, /\[object (?:HTML|Object)/i, `${label} stringified a DOM or data object into UI copy`);
  assert.match(
    await page.locator(".admin-topbar__identity").getAttribute("aria-label") || "",
    new RegExp(ADMIN_V2_FIXTURE_LONG_ADMIN_NAME.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    `${label} removed the long administrator's accessible name`,
  );
  await assertNoRawBackendDetails(page, label);
  await assertNoDocumentHorizontalOverflow(page, label);
}

async function verifyCanonicalNavigationLayout(page, label, { openMobile = false } = {}) {
  if (openMobile) {
    await page.getByRole("button", { name: "Open navigation", exact: true }).click();
    await page.locator('.admin-shell[data-mobile-navigation-open="true"]').waitFor({ state: "attached" });
  }

  const actual = await page.locator(".admin-navigation__group").evaluateAll((sections) => sections.map((section) => {
    const heading = section.querySelector(".admin-navigation__group-label");
    const sectionRect = section.getBoundingClientRect();
    return {
      group: heading?.textContent?.trim() || "",
      top: sectionRect.top,
      bottom: sectionRect.bottom,
      routes: [...section.querySelectorAll(".admin-navigation__link")].map((link) => {
        const routeLabel = link.querySelector(".admin-navigation__label");
        return {
          id: link.getAttribute("data-route"),
          label: routeLabel?.textContent?.trim() || "",
          accessibleName: link.getAttribute("aria-label"),
          hasIcon: Boolean(link.querySelector("svg path")),
          labelClientWidth: routeLabel?.clientWidth || 0,
          labelScrollWidth: routeLabel?.scrollWidth || 0,
          labelClientHeight: routeLabel?.clientHeight || 0,
          labelScrollHeight: routeLabel?.scrollHeight || 0,
        };
      }),
    };
  }));
  const expected = ADMIN_NAVIGATION_GROUPS.map((group) => ({
    group: group.label,
    routes: group.routes.map((route) => ({
      id: route.id,
      label: route.label,
      accessibleName: route.label,
    })),
  }));
  assert.deepEqual(
    actual.map((group) => ({
      group: group.group,
      routes: group.routes.map(({ id, label: routeLabel, accessibleName }) => ({ id, label: routeLabel, accessibleName })),
    })),
    expected,
    `${label} rendered a non-canonical navigation taxonomy`,
  );
  for (let index = 1; index < actual.length; index += 1) {
    assert.ok(
      actual[index].top >= actual[index - 1].bottom - 1,
      `${label} navigation groups ${actual[index - 1].group} and ${actual[index].group} collide`,
    );
  }
  for (const group of actual) {
    for (const route of group.routes) {
      assert.equal(route.hasIcon, true, `${label} route ${route.id} has no icon`);
      assert.ok(route.labelClientWidth > 0 && route.labelClientHeight > 0, `${label} route ${route.id} has no visible label`);
      assert.ok(
        route.labelScrollWidth <= route.labelClientWidth + 1,
        `${label} route ${route.id} truncates horizontally`,
      );
      assert.ok(
        route.labelScrollHeight <= route.labelClientHeight + 1,
        `${label} route ${route.id} clips vertically`,
      );
    }
  }

  if (openMobile) {
    await page.keyboard.press("Escape");
    await page.locator('.admin-shell[data-mobile-navigation-open="false"]').waitFor({ state: "attached" });
  }
}

function browserErrorRecorder(page) {
  const errors = [];
  const securityWarnings = [];
  const failedRequests = [];
  const failedRequestDetails = [];
  const requestDocuments = new WeakMap();
  const verifiedRedirectModuleAborts = [];
  const httpFailures = [];
  const resourceContentTypes = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
    if (SECURITY_WARNING_PATTERN.test(message.text())) {
      securityWarnings.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("request", (request) => {
    try { requestDocuments.set(request, { documentUrl: request.frame().url(), mainFrame: request.frame() === page.mainFrame() }); }
    catch { requestDocuments.set(request, { documentUrl: "", mainFrame: false }); }
  });
  page.on("requestfailed", (request) => {
    failedRequestDetails.push({ method: request.method(), url: request.url(),
      errorText: request.failure()?.errorText || "request failed", resourceType: request.resourceType(),
      navigation: request.isNavigationRequest(), ...requestDocuments.get(request) });
    failedRequests.push(`${request.method()} ${request.url()} ${request.failure()?.errorText || "request failed"}`);
  });
  page.on("response", (response) => {
    const url = response.url();
    const pathname = new URL(url).pathname;
    const contentType = response.headers()["content-type"] || "";
    if (response.status() >= 400) {
      httpFailures.push({
        method: response.request().method(),
        status: response.status(),
        url,
        retryAfter: response.headers()["retry-after"] || "",
        fixtureErrorCode: response.headers()["x-fixture-error-code"] || "",
      });
    }
    if (/\.(?:m?js)$/i.test(pathname)) {
      resourceContentTypes.push({ kind: "javascript", url, contentType });
    } else if (/\.css$/i.test(pathname)) {
      resourceContentTypes.push({ kind: "css", url, contentType });
    }
  });
  return { errors, securityWarnings, failedRequests, failedRequestDetails, verifiedRedirectModuleAborts, httpFailures, resourceContentTypes };
}

async function createScenarioRuntime(
  browser,
  fixture,
  scenario,
  viewport = DEFAULT_VIEWPORT,
  {
    seedSession = true,
    selectedGameId = scenario === "legacy-handoff"
      ? ADMIN_V2_FIXTURE_OPAQUE_GAME_ID
      : ADMIN_V2_FIXTURE_GAME_ID,
    includeGame = true,
    includeFixtureQuery = true,
    hash = "overview",
    entryPath = "/admin/v2.html",
    configureContext,
  } = {},
) {
  const runId = randomUUID();
  const context = await browser.newContext({
    viewport,
    reducedMotion: "reduce",
    colorScheme: "dark",
  });
  await context.addCookies([
    {
      name: "admin-v2-scenario",
      value: scenario,
      url: fixture.origin,
      sameSite: "Lax",
    },
    {
      name: "admin-v2-run",
      value: runId,
      url: fixture.origin,
      sameSite: "Lax",
    },
  ]);
  await context.addInitScript(({ sessionKey, deviceKey, session, deviceId }) => {
    try {
      if (session) window.sessionStorage.setItem(sessionKey, JSON.stringify(session));
      else window.sessionStorage.removeItem(sessionKey);
      window.localStorage.setItem(deviceKey, deviceId);
    } catch (_error) {
      // The init script also runs for originless documents; the fixture document
      // gets the seeded state before any application script executes.
    }
  }, {
    sessionKey: SESSION_STORAGE_KEY,
    deviceKey: DEVICE_STORAGE_KEY,
    session: seedSession ? createAdminV2FixtureSession(scenario) : null,
    deviceId: DEVICE_ID,
  });

  const page = await context.newPage();
  const diagnostics = browserErrorRecorder(page);
  const query = new URLSearchParams();
  if (includeGame) query.set("game", selectedGameId);
  if (includeFixtureQuery) query.set("fixture", scenario);
  const suffix = query.size ? `?${query}` : "";
  const url = `${fixture.origin}${entryPath}${suffix}${hash ? `#${hash}` : ""}`;
  try {
    await configureContext?.(context, runId);
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15_000 });
  } catch (error) {
    await context.close();
    throw error;
  }
  return {
    context,
    page,
    ...diagnostics,
    runId,
    scenario,
    selectedGameId,
    sourceUrl: url,
    async close() {
      runtimeDiagnostics.push({
        scenario,
        runId,
        errors: [...diagnostics.errors],
        securityWarnings: [...diagnostics.securityWarnings],
        failedRequests: [...diagnostics.failedRequests],
        failedRequestDetails: [...diagnostics.failedRequestDetails],
        verifiedRedirectModuleAborts: [...diagnostics.verifiedRedirectModuleAborts],
        httpFailures: [...diagnostics.httpFailures],
        resourceContentTypes: [...new Map(diagnostics.resourceContentTypes.map((entry) => [entry.url, entry])).values()],
      });
      await context.close();
    },
  };
}

function assertNoBearerRequests(fixture, runId, label) {
  const requests = fixture.requestsFor(runId);
  assert.ok(requests.length > 0, `${label} did not reach the same-origin session or Admin BFF boundary`);
  for (const request of requests) {
    assert.equal(request.authorization, "", `${label} sent a browser-readable bearer token to ${request.pathname}`);
    assert.match(request.apikey, /^sb_publishable_/, `${label} omitted the publishable API key`);
    assert.match(request.deviceId, /^[0-9a-f-]{36}$/i, `${label} omitted the device binding`);
  }
}

function overviewNotificationPath() {
  return STATIC_ROOT === REPOSITORY_ROOT
    ? `/games/${ADMIN_V2_FIXTURE_GAME_ID}/notifications`
    : "/notifications";
}

async function assertBffReadBoundary(fixture, runId, { notificationsOnly = false } = {}) {
  const overviewRequests = fixture.requestsFor(runId).filter((request) =>
    request.pathname === "/games"
      || request.pathname === overviewNotificationPath()
      || request.pathname.endsWith("/dashboard")
      || request.pathname.endsWith("/store/items")
  );
  assert.deepEqual(
    overviewRequests.map((request) => request.pathname).sort(),
    (notificationsOnly ? [overviewNotificationPath()] : [
      "/games",
      `/games/${ADMIN_V2_FIXTURE_GAME_ID}/dashboard`,
      `/games/${ADMIN_V2_FIXTURE_GAME_ID}/store/items`,
      overviewNotificationPath(),
    ]).sort(),
  );
  for (const request of overviewRequests) {
    assert.equal(request.method, "GET");
    assert.match(request.apikey, /^sb_publishable_/);
    assert.match(request.deviceId, /^[0-9a-f-]{36}$/i);
    assert.equal(request.gameId, ADMIN_V2_FIXTURE_GAME_ID);
    assert.equal(request.authorization, "");
  }
}

async function verifyInventoryReadOwnership(browser, fixture) {
  const path = `/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/inventory/redemptions`;
  const requestId = `red_${"a".repeat(32)}`;
  const row = {
    id: requestId, itemId: "fixture-voucher", quantity: 1, status: "pending",
    requestedAt: "2026-12-10T01:00:00Z", updatedAt: "2026-12-10T01:00:00Z",
    player: { reference: "P-01", displayName: "Fixture Recipient", rosterLabel: "Grade 10" },
    item: { id: "fixture-voucher", name: "Classroom voucher", category: "rewards" },
  };
  const queue = (redemptions) => ({
    redemptions, filters: { status: "pending" },
    pagination: { limit: 25, offset: 0, returned: redemptions.length, hasMore: false },
  });
  const gates = Array.from({ length: 5 }, () => Promise.withResolvers());
  const requests = [];
  const runtime = await createScenarioRuntime(browser, fixture, "ready", SHORT_DESKTOP_VIEWPORT, {
    hash: "inventory",
    async configureContext(context) {
      await context.route(`**${path}**`, async (route) => {
        const gate = gates[requests.length];
        requests.push(route.request());
        if (!gate) return route.abort();
        const data = await gate.promise;
        await route.fulfill({ json: { data } }).catch((error) => {
          if (!/closed|cancel|interception/i.test(error.message)) throw error;
        });
      });
    },
  });
  try {
    const { page } = runtime;
    const nextInventoryRequest = () => page.waitForRequest((request) => new URL(request.url()).pathname.includes(path));
    if (!requests.length) await nextInventoryRequest();
    await page.getByRole("link", { name: "Overview", exact: true }).first().click();
    await page.getByRole("heading", { name: "Overview", level: 1, exact: true }).waitFor();
    await Promise.all([nextInventoryRequest(), page.getByRole("link", { name: "Inventory", exact: true }).first().click()]);
    gates[1].resolve(queue([row]));
    const recipient = page.getByRole("rowheader", { name: /Fixture Recipient/ });
    await recipient.waitFor();
    gates[0].resolve(queue([]));

    const scopedAfterReview = [];
    page.on("request", (request) => {
      const pathname = new URL(request.url()).pathname;
      if (pathname.includes(`/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/`)) scopedAfterReview.push(pathname);
    });
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    const [command] = await Promise.all([
      nextInventoryRequest(), page.getByRole("button", { name: "Approve redemption", exact: true }).click(),
    ]);
    assert.equal(command.method(), "POST");
    assert.ok(new URL(command.url()).pathname.endsWith(`/inventory/redemptions/${requestId}/approve`));
    assert.match(command.postDataJSON().idempotencyKey, /^admin-inventory:approve:/);
    // Simulate a queued refresh while the modal owns user input and the command is pending.
    await Promise.all([nextInventoryRequest(), page.locator(".admin-inventory-route button")
      .filter({ hasText: /^Refresh$/ }).evaluate((button) => button.click())]);
    const refresh = nextInventoryRequest();
    gates[2].resolve({ outcome: "applied", action: "approve", redemption: { ...row, status: "approved" }, effectApplication: "not_automated" });
    await refresh;
    gates[4].resolve(queue([]));
    await page.getByText("No redemption records match", { exact: true }).waitFor();
    gates[3].resolve(queue([row]));
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await recipient.count(), 0);
    assert.deepEqual(requests.map((request) => request.method()), ["GET", "GET", "POST", "GET", "GET"]);
    for (const request of requests.filter((entry) => entry.method() === "GET")) {
      const params = new URL(request.url()).searchParams;
      assert.deepEqual([params.get("status"), params.get("offset"), params.get("limit")], ["pending", "0", "25"]);
    }
    assert.deepEqual(scopedAfterReview, requests.slice(2).map((request) => new URL(request.url()).pathname));
    const expectedAborts = new Set([requests[0], requests[3]].map((request) => `GET ${request.url()} net::ERR_ABORTED`));
    const failedRequests = runtime.failedRequests.filter((entry) => !expectedAborts.has(entry));
    assert.ok(runtime.failedRequests.length - failedRequests.length <= 2);
    await assertNoRuntimeErrors({ ...runtime, failedRequests }, "Inventory scoped read ownership");
  } finally {
    for (const gate of gates) gate.resolve({});
    await runtime.close();
  }
}

async function verifyMarketplaceReadOwnership(browser, fixture) {
  const path = `/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/marketplace`;
  const releaseFirst = Promise.withResolvers();
  const firstSettled = Promise.withResolvers();
  const requests = [];
  const listingTitle = "Current class listing 현재 학급 상품";
  const runtime = await createScenarioRuntime(browser, fixture, "ready", SHORT_DESKTOP_VIEWPORT, {
    hash: "marketplace",
    async configureContext(context) {
      await context.route(`**${path}`, async (route) => {
        requests.push(route.request());
        if (requests.length === 1) {
          await releaseFirst.promise;
          try {
            await route.fulfill({ status: 503, json: { error: { code: "REQUEST_FAILED" } } });
          } catch (error) {
            if (!/closed|cancel|interception/i.test(error.message)) throw error;
          } finally {
            firstSettled.resolve();
          }
          return;
        }
        await route.fulfill({ json: { data: {
          policy: {}, reservations: [], orders: [], disputes: [], audit: [], postings: [],
          listings: [{ id: `lst_${"a".repeat(32)}`, itemId: listingTitle, status: "active", version: 1 }],
        } } });
      });
    },
  });
  try {
    const { page } = runtime;
    const held = requests[0] || await page.waitForRequest((request) => new URL(request.url()).pathname.endsWith(path));
    await page.getByRole("link", { name: "Overview", exact: true }).first().click();
    await page.getByRole("heading", { name: "Overview", level: 1, exact: true }).waitFor();
    await page.locator('.admin-navigation__link[data-route="marketplace"]').click();
    const marketplace = page.locator('.admin-route-boundary[data-route="marketplace"]');
    const currentListing = marketplace.getByText(listingTitle, { exact: true });
    await currentListing.waitFor();
    releaseFirst.resolve();
    await firstSettled.promise;
    assert.equal(await currentListing.count(), 1);
    assert.equal(await marketplace.getByText(/showing the last successful marketplace snapshot/i).count(), 0);
    assert.deepEqual(requests.map((request) => request.method()), ["GET", "GET"]);
    const expectedAbort = `GET ${held.url()} net::ERR_ABORTED`;
    const failedRequests = runtime.failedRequests.filter((entry) => entry !== expectedAbort);
    assert.ok(runtime.failedRequests.length - failedRequests.length <= 1);
    await assertNoRuntimeErrors({ ...runtime, failedRequests }, "Marketplace scoped read ownership");
  } finally {
    releaseFirst.resolve();
    await runtime.close();
  }
}

async function verifyShortRail(page, { openMobile = false } = {}) {
  if (openMobile) {
    const toggle = page.getByRole("button", { name: "Open navigation", exact: true });
    await toggle.click();
    await page.locator('.admin-shell[data-mobile-navigation-open="true"]').waitFor({ state: "attached" });
  }
  const metrics = await page.evaluate(() => {
    const scroller = document.querySelector(".admin-navigation__scroller");
    const footer = document.querySelector(".admin-navigation__footer");
    const lastRoute = document.querySelector('[data-route="logs"]');
    if (!scroller || !footer || !lastRoute) return null;
    const footerBefore = footer.getBoundingClientRect();
    scroller.scrollTop = scroller.scrollHeight;
    const footerAfter = footer.getBoundingClientRect();
    const lastRouteRect = lastRoute.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    return {
      scrollable: scroller.scrollHeight > scroller.clientHeight + 1,
      atBottom: Math.abs(scroller.scrollTop + scroller.clientHeight - scroller.scrollHeight) <= 2,
      footerStable: Math.abs(footerAfter.top - footerBefore.top) <= 1,
      footerVisible: footerAfter.top >= 0 && footerAfter.bottom <= window.innerHeight + 1,
      lastRouteVisible: lastRouteRect.top >= scrollerRect.top - 1 && lastRouteRect.bottom <= scrollerRect.bottom + 1,
      footerTop: Math.round(footerAfter.top * 100) / 100,
      footerBottom: Math.round(footerAfter.bottom * 100) / 100,
      viewportHeight: window.innerHeight,
      scrollerClientHeight: scroller.clientHeight,
      scrollerScrollHeight: scroller.scrollHeight,
    };
  });
  assert.ok(metrics, "Short viewport did not render the navigation rail");
  const detail = JSON.stringify(metrics);
  assert.equal(metrics.scrollable, true, `Navigation routes do not scroll independently at short viewport height: ${detail}`);
  assert.equal(metrics.atBottom, true, `Navigation route scroller did not reach its last item: ${detail}`);
  assert.equal(metrics.footerStable, true, `Persistent game selector moved with the route scroller: ${detail}`);
  assert.equal(metrics.footerVisible, true, `Persistent game selector is outside the short viewport: ${detail}`);
  assert.equal(metrics.lastRouteVisible, true, `Last navigation route is not reachable by scrolling: ${detail}`);
  if (openMobile) {
    await page.keyboard.press("Escape");
    await page.locator('.admin-shell[data-mobile-navigation-open="false"]').waitFor({ state: "attached" });
  }
}

async function verifyNavigationKeyboardAndCollapsedLabels(page) {
  const overview = page.locator('.admin-navigation__link[data-route="overview"]');
  await overview.focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(
    await page.evaluate(() => document.activeElement?.getAttribute("data-route")),
    "players",
    "ArrowDown did not move focus to the next Admin route",
  );
  await page.keyboard.press("End");
  assert.equal(
    await page.evaluate(() => document.activeElement?.getAttribute("data-route")),
    "logs",
    "End did not move focus to the final Admin route",
  );
  await page.keyboard.press("Home");
  assert.equal(
    await page.evaluate(() => document.activeElement?.getAttribute("data-route")),
    "overview",
    "Home did not restore focus to Overview",
  );

  const collapse = page.getByRole("button", { name: "Collapse navigation", exact: true });
  await collapse.click();
  await page.locator('.admin-navigation[data-collapsed="true"]').waitFor({ state: "attached" });
  assert.equal(await overview.getAttribute("aria-label"), "Overview");
  assert.equal(
    await page.locator('.admin-navigation__link[data-route="world-management"]').getAttribute("aria-label"),
    "World Management",
  );
  await page.getByRole("button", { name: "Expand navigation", exact: true }).click();
}

async function verifyDialogFocusLifecycle(page) {
  const opener = page.getByRole("button", { name: /open notifications/i }).first();
  await opener.focus();
  await opener.click();
  const dialog = page.getByRole("dialog").last();
  await dialog.waitFor({ state: "visible" });
  assert.equal(await page.locator("#adminPreview").evaluate((element) => element.inert), true);
  assert.equal(await dialog.evaluate((element) => element.contains(document.activeElement)), true);

  const focusLoop = await dialog.evaluate((element) => {
    const selector = [
      "a[href]",
      "button:not([disabled])",
      "input:not([disabled]):not([type=hidden])",
      "select:not([disabled])",
      "textarea:not([disabled])",
      "[tabindex]:not([tabindex='-1'])",
    ].join(",");
    const candidates = [...element.querySelectorAll(selector)].filter((candidate) => {
      const style = getComputedStyle(candidate);
      return style.display !== "none" && style.visibility !== "hidden";
    });
    candidates.at(-1)?.focus();
    return {
      count: candidates.length,
      firstLabel: candidates[0]?.getAttribute("aria-label") || candidates[0]?.textContent?.trim() || "",
      lastLabel: candidates.at(-1)?.getAttribute("aria-label") || candidates.at(-1)?.textContent?.trim() || "",
    };
  });
  assert.ok(focusLoop.count >= 1, "Notification drawer has no focusable controls");
  await page.keyboard.press("Tab");
  assert.equal(
    await dialog.evaluate((element) => {
      const candidate = element.querySelector("a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])");
      return document.activeElement === candidate;
    }),
    true,
    `Tab did not loop from ${focusLoop.lastLabel} to ${focusLoop.firstLabel}`,
  );
  await page.keyboard.press("Shift+Tab");
  assert.equal(
    await dialog.evaluate((element) => {
      const candidates = [...element.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")]
        .filter((candidate) => {
          const style = getComputedStyle(candidate);
          return style.display !== "none" && style.visibility !== "hidden";
        });
      return document.activeElement === candidates.at(-1);
    }),
    true,
    `Shift+Tab did not loop from ${focusLoop.firstLabel} to ${focusLoop.lastLabel}`,
  );

  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await page.locator("#adminPreview").evaluate((element) => element.inert), false);
  assert.equal(await opener.evaluate((element) => document.activeElement === element), true, "Dialog did not restore opener focus");
}

async function assertNotificationSurface(page, { label, panelText, drawerText, count, captureDrawer }) {
  const panel = page.getByRole("region", { name: "Administrator notifications", exact: true });
  await panel.getByText(panelText, { exact: true }).waitFor({ state: "visible" });
  const metric = page.locator(".admin-overview-route__metric").filter({ hasText: "Alerts" });
  assert.equal(await metric.locator("output").innerText(), count ?? "—");

  const opener = page.getByRole("button", { name: label, exact: true });
  const badge = opener.locator(".admin-topbar__notification-count");
  if (count && count !== "0") assert.equal(await badge.innerText(), count);
  else assert.equal(await badge.isHidden(), true);
  await opener.click();
  const drawer = page.getByRole("dialog").last();
  await drawer.getByText(drawerText, { exact: true }).waitFor({ state: "visible" });
  await captureDrawer?.();
  await page.keyboard.press("Escape");
  await drawer.waitFor({ state: "hidden" });
}

async function verifyWorldMigratedBoundary(page, fixture, runId) {
  const initialUrl = new URL(page.url());
  const worldPath = `/games/${ADMIN_V2_FIXTURE_GAME_ID}/world/`;
  const resources = ["campaign", "campaign/history?limit=100", "campaign/effects?status=all&limit=100",
    "arrival-classes?limit=100", "geography", "travel?limit=100", "residency?limit=100"];
  const browserReads = [];
  const recordWorldRequest = (request) => {
    if (new URL(request.url()).pathname.includes("/world/")) browserReads.push(request);
  };
  page.on("request", recordWorldRequest);
  const responses = Promise.all(resources.map((resource) => page.waitForResponse(
    `${fixture.origin}/functions/v1/web-session-api/proxy${worldPath}${resource}`,
  )));
  await page.locator('.admin-navigation__link[data-route="world-management"]').click();
  await page.locator('.admin-navigation__link[data-route="world-management"][aria-current="page"]')
    .waitFor({ state: "attached" });
  for (const response of await responses) assert.equal(response.status(), 200, `World read failed: ${response.url()}`);
  page.off("request", recordWorldRequest);
  assert.deepEqual(browserReads.map((request) => request.url()).sort(), resources.map((resource) =>
    `${fixture.origin}/functions/v1/web-session-api/proxy${worldPath}${resource}`).sort(), "World bypassed the same-origin BFF");
  for (const request of browserReads) assert.equal(request.method(), "GET", "World attempted a browser mutation");
  const world = page.locator('.admin-world-route[data-admin-v2-state="ready"]');
  await world.waitFor({ state: "visible" });
  assert.match(page.url(), /\/admin\/v2\.html\?/i, "World Management bypassed the explicit v2 boundary");
  const currentUrl = new URL(page.url());
  assert.equal(currentUrl.origin, initialUrl.origin);
  assert.equal(currentUrl.pathname, initialUrl.pathname);
  assert.equal(currentUrl.search, initialUrl.search, "World navigation changed the selected game");
  assert.equal(currentUrl.hash, "#world-management");
  await page.getByRole("heading", { name: "World Management", exact: true }).waitFor({ state: "visible" });
  assert.equal(await page.locator('.admin-route-boundary[data-route="world-management"][data-mode="planned"], .admin-route-boundary[data-route="world-management"][data-mode="legacy"]').count(), 0);
  assert.equal(await page.getByRole("link", { name: "Open existing Admin", exact: true }).count(), 0);
  assert.equal(await world.locator('.admin-world-route__partial-error').count(), 0, "World hid failed panels behind ready state");
  const facts = await world.locator('#world-configuration .admin-world-route__facts > div').allTextContents();
  assert.ok(facts.some((text) => /Pack\s*admin-world-browser-fixture/.test(text)), "World omitted fixture pack");
  assert.ok(facts.some((text) => /World revision\s*19$/.test(text.trim())), "World omitted fixture revision");
  const sections = [["Configuration", "world-configuration"], ["Campaign", "world-campaign"],
    ["Effects", "world-effects"], ["Geography", "world-geography"], ["Travel & residency", "world-travel"]];
  const links = world.getByRole("navigation", { name: "World Management sections" }).getByRole("link");
  assert.deepEqual(await links.evaluateAll((nodes) => nodes.map((node) => [node.textContent.trim(), node.getAttribute("href")])),
    sections.map(([label, id]) => [label, `#${id}`]));
  for (const [, id] of sections) assert.equal(await world.locator(`[id="${id}"]`).count(), 1);
  const effects = world.locator("#world-effects");
  const unavailableEffect = effects.getByRole("row", { name: /Create Contract/i });
  await unavailableEffect.getByText("Campaign Contract creation is unavailable.", { exact: true }).waitFor({ state: "visible" });
  assert.equal(await unavailableEffect.getByRole("button", { name: "Recover", exact: true }).count(), 0);
  await effects.getByRole("row", { name: /Publish News/i }).getByRole("button", { name: "Recover", exact: true }).waitFor({ state: "visible" });
  assert.equal(await world.getByRole("link").count(), sections.length, "World exposed a non-section destination");
  const reads = fixture.requestsFor(runId).filter((request) => request.pathname.includes("/world/"));
  assert.deepEqual(reads.map((request) => request.pathname + request.search).sort(),
    resources.map((resource) => worldPath + resource).sort(), "World did not make exactly seven scoped reads");
  for (const request of reads) {
    assert.equal(request.method, "GET", "World navigation attempted a mutation");
    assert.equal(request.gameId, ADMIN_V2_FIXTURE_GAME_ID);
    assert.equal(request.apikey, "sb_publishable_admin_v2_browser_fixture");
    assert.equal(request.deviceId, DEVICE_ID);
    assert.equal(request.authorization, "");
  }
  await assertNoRawBackendDetails(page, "World migrated boundary");
  const group = page.locator('.admin-navigation__link[data-route="world-management"]')
    .locator("xpath=ancestor::section[contains(@class, 'admin-navigation__group')]");
  assert.equal(
    (await group.getByRole("heading", { name: "World", exact: true }).textContent())?.trim(),
    "World",
    "World Management is not a first-class item in the World navigation group",
  );
}

async function verifyCompactWorldEffectRecovery(browser, fixture, viewport) {
  const longEffect = "NorthreachRecoveryQueueDispatchAcknowledgementValidationPendingAfterRetry재시도";
  const reason = "현재 교실 캠페인에서 계약 효과를 복구할 수 없습니다. Northreach needs an administrator to review the previous event and its affected class.";
  const effectId = "cec_00000000000000000000000000000006";
  const worldPath = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world`;
  const effectsPath = worldPath + "/campaign/effects?status=all&limit=100";
  const recoveryPath = worldPath + `/campaign/effects/${effectId}/recover`;
  const writes = [];
  let queued = false;
  const runtime = await createScenarioRuntime(browser, fixture, "ready", viewport, {
    hash: "world-management",
    async configureContext(context) {
      await context.route(`${fixture.origin}${effectsPath}`, async (route) => {
        const response = await route.fetch();
        const json = await response.json();
        const [blocked, recoverable] = json.data.effects;
        blocked.recovery_unavailable_reason = reason;
        json.data.effects.push({ ...recoverable, public_id: "cec_00000000000000000000000000000007", effect_kind: longEffect });
        if (queued) Object.assign(recoverable, { status: "pending", last_error_code: null, recovery_available: false });
        json.data.summary.failed += 1;
        if (queued) Object.assign(json.data.summary, { pending: 1, failed: json.data.summary.failed - 1 });
        await route.fulfill({ response, json });
      });
      await context.route(`${fixture.origin}${recoveryPath}`, async (route) => {
        const request = route.request(), headers = await request.allHeaders(), body = request.postDataJSON();
        assert.equal(request.method(), "POST");
        assert.equal(headers["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
        assert.equal(headers["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
        assert.equal(headers.authorization, undefined);
        assert.deepEqual(Object.keys(body).sort(), ["reason", "requestId"]);
        assert.match(body.reason, /requested bounded recovery/);
        assert.match(body.requestId, /^admin\.world\.effect\.recover\.[0-9a-f-]{36}\.1$/u);
        assert.equal(headers["idempotency-key"], body.requestId);
        writes.push(request.method());
        queued = true;
        await route.fulfill({ json: { data: { operation: "campaign effect recovery", outcome: {
          recovery_outcome: "recovered", command_id: effectId, command_status: "pending", attempt_count: 1,
        } } } });
      });
    },
  });
  const { page } = runtime;
  try {
    const effects = page.locator("#world-effects");
    const blocked = effects.getByRole("row", { name: /Create Contract/i });
    await blocked.getByText(reason, { exact: true }).waitFor();
    assert.equal(await blocked.getByRole("button", { name: "Recover", exact: true }).count(), 0);
    const recover = effects.getByRole("row", { name: new RegExp(longEffect) }).getByRole("button", { name: "Recover", exact: true });
    await recover.scrollIntoViewIfNeeded();
    await recover.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "Recover failed World effect", exact: true });
    const message = dialog.getByText(`Retry the failed ${longEffect} effect?`, { exact: true });
    await message.waitFor();
    assert.equal(await message.evaluate((element) => {
      const body = element.closest(".admin-dialog__body");
      const bounds = body.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(element);
      return body.scrollWidth <= body.clientWidth + 1 && [...text.getClientRects()].every((rect) =>
        rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1,
      );
    }), true, "World review clipped the effect descriptor");
    const confirm = dialog.getByRole("button", { name: "Apply change", exact: true });
    assert.equal(await confirm.evaluate((button) => document.activeElement === button), true);
    for (const label of ["Close dialog", "Cancel", "Apply change"]) {
      await page.keyboard.press("Tab");
      assert.equal(await dialog.getByRole("button", { name: label, exact: true }).evaluate((button) => {
        const rect = button.getBoundingClientRect();
        return document.activeElement === button
          && button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }), true, `${label} could not be reached inside the World review`);
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await recover.evaluate((button) => document.activeElement === button), true);
    assert.deepEqual(writes, [], "Dismissing the effect review made a write");

    const reads = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (request.method() === "GET" && url.pathname.startsWith(worldPath + "/")) {
        reads.push(url.pathname + url.search);
      }
    });
    const configuration = page.locator("#world-configuration");
    const previousConfig = await configuration.textContent();
    const publishNews = effects.getByRole("row", { name: /Publish News/i });
    await publishNews.getByRole("button", { name: "Recover", exact: true }).click();
    await confirm.click();
    await publishNews.getByText("Pending", { exact: true }).waitFor();
    assert.deepEqual(writes, ["POST"]);
    assert.deepEqual(reads.splice(0), [effectsPath], "Committed recovery should reconcile only the effects queue");
    assert.equal(await configuration.textContent(), previousConfig);

    const resources = ["/campaign", "/campaign/history?limit=100", "/campaign/effects?status=all&limit=100",
      "/arrival-classes?limit=100", "/geography", "/travel?limit=100", "/residency?limit=100"];
    const fullRefresh = Promise.all(resources.map((resource) => page.waitForResponse(`${fixture.origin}${worldPath}${resource}`)));
    await page.locator('.admin-page-frame__actions [data-world-action="refresh"]').click();
    for (const response of await fullRefresh) assert.equal(response.status(), 200);
    assert.deepEqual(reads.sort(), resources.map((resource) => worldPath + resource).sort(), "Explicit Refresh should reread all World resources");
    await assertNoDocumentHorizontalOverflow(page, "compact World effect recovery");
    await assertNoRuntimeErrors(runtime, "compact World effect recovery");
  } finally {
    await runtime.close();
  }
}

async function verifyCompactCampaignAvailability(browser, fixture, viewport) {
  const worldPath = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world/`;
  const responses = {
    campaign: { campaigns: [], scheduler: { due: 0, active: 0, paused: 0, emergencyDisabled: 0 } },
    "campaign/history?limit=100": { history: [] },
    "campaign/effects?status=all&limit=100": { effects: [], summary: { pending: 0, processing: 0, completed: 0, failed: 0 } },
    "arrival-classes?limit=100": { assignments: [] },
    geography: { runtime: null, locations: [], routes: [] },
    "travel?limit=100": { states: [], journeys: [] },
    "residency?limit=100": { residency: [] },
  };
  const history = { history: [{
    public_id: `cev_${"f".repeat(32)}`, event_key: "market_evidence_checkpoint",
    from_phase: "arrival", to_phase: "shortage", sequence: 2, occurred_at: "2026-12-11T05:30:00Z",
  }] };
  const visibleCampaign = {
    campaigns: [{
      public_id: `cmp_${"e".repeat(32)}`, status: "active",
      current_phase: "shortage", revision: 4, scheduled_at: "2026-12-11T05:30:00Z",
    }],
    scheduler: { due: 1, active: 1, paused: 0, emergencyDisabled: 0 },
  };
  const held = Promise.withResolvers();
  let phase = "current-unavailable";
  const writes = [];
  const runtime = await createScenarioRuntime(browser, fixture, "ready", viewport, {
    hash: "world-management",
    async configureContext(context) {
      await context.route((url) => url.pathname.startsWith(worldPath), async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const resource = url.pathname.slice(worldPath.length) + url.search;
        const requestedPhase = phase;
        if (request.method() !== "GET") {
          writes.push(resource);
          return route.fulfill({ status: 409, json: { code: "CONFLICT" } });
        }
        if ((requestedPhase === "current-unavailable" && resource === "campaign")
          || (requestedPhase === "history-unavailable" && resource === "campaign/history?limit=100")) {
          return route.fulfill({ status: 503, json: { code: "SERVICE_UNAVAILABLE", retryable: true } });
        }
        if (requestedPhase === "history-unavailable" && resource === "campaign") {
          await held.promise;
          return route.fulfill({ json: { data: visibleCampaign } });
        }
        assert.ok(Object.hasOwn(responses, resource), resource);
        const hasHistory = ["current-unavailable", "history-only"].includes(requestedPhase)
          && resource === "campaign/history?limit=100";
        return route.fulfill({ json: { data: hasHistory ? history : responses[resource] } });
      });
    },
  });
  const { page } = runtime;
  try {
    const root = page.locator(".admin-world-route");
    const section = root.locator("#world-campaign");
    const refresh = page.locator('.admin-page-frame__actions [data-world-action="refresh"]');
    const retry = async () => {
      await refresh.focus();
      assert.equal(await refresh.evaluate((button) => button === document.activeElement), true);
      await page.keyboard.press("Enter");
    };
    const unavailable = section.getByRole("heading", { name: "Current campaign unavailable", exact: true });
    const event = section.getByRole("row", { name: /Market Evidence Checkpoint/ });
    await unavailable.waitFor();
    await event.waitFor();
    assert.equal(await section.getByText("Scheduler due", { exact: true }).count(), 0);
    assert.equal(await section.getByText("No time set", { exact: true }).count(), 0);
    assert.equal(await section.getByRole("button", { name: "Resume", exact: true }).count(), 0);
    await unavailable.scrollIntoViewIfNeeded();
    const currentScreenshot = await capture(page, screenshotName("campaign-current-unavailable", viewport));

    phase = "history-unavailable";
    await retry();
    await page.locator('.admin-world-route[data-admin-v2-state="refreshing"]').waitFor();
    await event.waitFor();
    assert.equal(await section.getByText("Scheduler due", { exact: true }).count(), 0);
    held.resolve();
    await section.getByRole("heading", { name: "Shortage · Active", exact: true }).waitFor();
    const historyUnavailable = section.getByText("Campaign history unavailable", { exact: true });
    await historyUnavailable.waitFor();
    await section.getByRole("button", { name: "Pause", exact: true }).waitFor();
    const due = section.locator(".admin-world-route__facts > div").filter({ hasText: "Scheduler due" }).locator("dd");
    assert.equal(await due.textContent(), "1");
    assert.equal(await section.getByText("No campaign history", { exact: true }).count(), 0);
    await historyUnavailable.scrollIntoViewIfNeeded();
    const historyScreenshot = await capture(page, screenshotName("campaign-history-unavailable", viewport));

    phase = "history-only";
    await retry();
    await section.getByRole("heading", { name: "No current campaign", exact: true }).waitFor();
    await event.waitFor();
    assert.equal(await due.textContent(), "0");
    assert.equal(await section.getByRole("button", { name: "Pause", exact: true }).count(), 0);

    phase = "empty";
    await retry();
    await root.getByText("World runtime is not initialized", { exact: true }).waitFor();
    assert.deepEqual(writes, []);
    await assertNoDocumentHorizontalOverflow(page, "compact Campaign read availability");
    await assertNoRawBackendDetails(page, "compact Campaign read availability");
    assert.deepEqual(runtime.httpFailures.map(({ url, status }) => [new URL(url).pathname, status]), [
      [worldPath + "campaign", 503],
      [worldPath + "campaign/history", 503],
    ]);
    await assertNoRuntimeErrors(runtime, "compact Campaign read availability", { allowExpectedHttpConsoleError: true });
    return [currentScreenshot, historyScreenshot];
  } finally {
    held.resolve();
    await runtime.close();
  }
}

async function verifyCompactCampaignReview(browser, fixture, viewport) {
  const worldPath = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world`;
  const current = `cmp_${"a".repeat(32)}`;
  const checkpointAt = "2026-08-07T08:00:00.123456Z";
  const replacementAt = "2031-04-08T14:30:00.000Z";
  const replacementReason = "다음 수업의 토론 이후로 조정합니다. Allow time to finish the class discussion.";
  const completed = {
    public_id: `cmp_${"b".repeat(32)}`, status: "completed", current_phase: "reconstruction",
    revision: 31, scheduled_at: null, completed_at: "2026-09-28T12:00:00Z",
  };
  let live = null;
  const writes = [];
  const actions = ["set_checkpoint", "pause", "resume", "emergency_disable"];
  const statuses = ["paused", "paused", "active", "emergency_disabled"];
  const runtime = await createScenarioRuntime(browser, fixture, "ready", viewport, {
    hash: "world-management",
    async configureContext(context) {
      await context.route(`${fixture.origin}${worldPath}/campaign`, async (route) => {
        assert.equal(route.request().method(), "GET");
        await route.fulfill({
          json: { data: { campaigns: [completed, live].filter(Boolean), scheduler: {
            due: Number(live?.status === "active" && Boolean(live.scheduled_at)),
            active: Number(live?.status === "active"), paused: Number(live?.status === "paused"),
            emergencyDisabled: Number(live?.status === "emergency_disabled"),
          } } },
        });
      });
      await context.route(`${fixture.origin}${worldPath}/campaign/control`, async (route) => {
        const request = route.request(), headers = await request.allHeaders(), body = request.postDataJSON();
        assert.equal(request.method(), "POST");
        assert.equal(headers["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
        assert.equal(headers["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
        assert.equal(headers.authorization, undefined);
        const index = writes.length;
        assert.equal(body.action, actions[index]);
        assert.match(headers["idempotency-key"], new RegExp(`^admin\\.world\\.campaign\\.${actions[index]}\\.[0-9a-f-]{36}\\.${index + 1}$`, "u"));
        assert.equal(body.campaignId, current);
        assert.equal(body.expectedRevision, 6 + index);
        if (body.action === "set_checkpoint") {
          assert.deepEqual(body, {
            action: "set_checkpoint", campaignId: current, expectedRevision: 6,
            scheduledAt: replacementAt, reason: replacementReason,
          });
        } else {
          assert.equal(body.correctedPhase, null);
        }
        writes.push(body.action);
        live = { ...live, status: statuses[index], revision: 7 + index,
          scheduled_at: body.action === "emergency_disable" ? null : body.scheduledAt || live.scheduled_at };
        await route.fulfill({ json: { data: { operation: "campaign control", outcome: {
          campaign_id: current, revision: live.revision, status: live.status, scheduled_at: live.scheduled_at,
        } } } });
      });
    },
  });
  const { page } = runtime;
  try {
    const section = page.locator("#world-campaign");
    const refresh = page.locator('.admin-page-frame__actions [data-world-action="refresh"]');
    const fact = async (label) => section.locator(".admin-world-route__facts > div").filter({ has: page.getByText(label, { exact: true }) }).locator("dd").innerText();
    const emergency = section.getByRole("button", { name: "Emergency disable", exact: true });
    await section.getByRole("heading", { name: "Reconstruction · Completed", exact: true }).waitFor();
    assert.equal(await section.getByRole("button").count(), 0);

    live = { public_id: current, status: "paused", current_phase: "shortage", revision: 6, scheduled_at: null };
    await refresh.click();
    await section.getByRole("heading", { name: "Shortage · Paused", exact: true }).waitFor();
    await section.getByRole("button", { name: "Resume", exact: true }).press("Enter");
    const resume = page.getByRole("alertdialog", { name: "Resume this class’s campaign?", exact: true });
    await section.getByText("No checkpoint time recorded", { exact: true }).waitFor();
    await resume.getByText(/Automatic scheduling needs a recorded time/).waitFor();
    await page.keyboard.press("Escape");
    await resume.waitFor({ state: "hidden" });
    assert.deepEqual(writes, []);

    const setTime = section.getByRole("button", { name: "Set checkpoint time", exact: true });
    await setTime.press("Enter");
    const checkpoint = page.getByRole("alertdialog", { name: "Set checkpoint time", exact: true });
    const time = checkpoint.getByLabel("Checkpoint time (UTC)", { exact: false });
    const reason = checkpoint.getByLabel("Reason", { exact: false });
    const save = checkpoint.getByRole("button", { name: "Save time", exact: true });
    const selectedClass = checkpoint.getByText(`${ADMIN_V2_FIXTURE_LONG_GAME_NAME} · Shortage`, { exact: true });
    await selectedClass.waitFor();
    await checkpoint.getByText("The campaign stays paused until you resume it.", { exact: true }).waitFor();
    assert.equal(await time.evaluate((element) => element === document.activeElement), true);
    assert.equal(await time.inputValue(), "");
    for (let step = 0; step < 10 && !await reason.evaluate((element) => element === document.activeElement); step += 1) {
      await page.keyboard.press("Tab");
    }
    assert.equal(await reason.evaluate((element) => element === document.activeElement), true);
    await save.press("Enter");
    await checkpoint.getByText("Enter a future date and time in UTC.", { exact: true }).waitFor();
    await checkpoint.getByText("Enter a reason of 12–1,000 characters.", { exact: true }).waitFor();
    assert.deepEqual(writes, []);
    await page.keyboard.press("Escape");
    await checkpoint.waitFor({ state: "hidden" });
    assert.equal(await setTime.evaluate((element) => element === document.activeElement), true);
    await setTime.press("Enter");
    await time.fill(replacementAt.slice(0, 16));
    await reason.fill(replacementReason);
    assert.equal(await selectedClass.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    }), true, "The class under review should remain visible alongside the completed form");
    const checkpointScreenshot = await capture(page, screenshotName("campaign-set-checkpoint-time", viewport));
    await reason.press("Tab");
    assert.equal(await checkpoint.getByRole("button", { name: "Cancel", exact: true }).evaluate((element) => element === document.activeElement), true);
    await page.keyboard.press("Tab");
    assert.equal(await save.evaluate((element) => element === document.activeElement), true);
    await page.keyboard.press("Enter");
    await setTime.waitFor({ state: "hidden" });
    await section.getByRole("heading", { name: "Shortage · Paused", exact: true }).waitFor();
    assert.match(await fact("Paused checkpoint"), /(?:02:30 PM|14:30).*UTC$/u);
    assert.equal(await fact("Scheduler due"), "0");
    assert.deepEqual(writes, ["set_checkpoint"]);

    live = { ...live, status: "active", revision: 7, scheduled_at: checkpointAt };
    await refresh.click();
    await section.getByRole("heading", { name: "Shortage · Active", exact: true }).waitFor();
    const initialCheckpoint = await fact("Next checkpoint");
    assert.match(initialCheckpoint, /08:00.*UTC$/u);
    assert.equal(await fact("Scheduler due"), "1");
    await section.getByRole("button", { name: "Pause", exact: true }).press("Enter");
    const pause = page.getByRole("alertdialog", { name: "Pause this class’s campaign?", exact: true });
    await pause.getByText(/next checkpoint keeps its scheduled time/).waitFor();
    await pause.getByRole("button", { name: "Pause campaign", exact: true }).press("Enter");
    await section.getByRole("heading", { name: "Shortage · Paused", exact: true }).waitFor();
    assert.equal(await fact("Paused checkpoint"), initialCheckpoint);
    assert.equal(await fact("Scheduler due"), "0");
    await section.getByRole("button", { name: "Resume", exact: true }).press("Enter");
    await resume.getByText(/next scheduler check if its time has passed/).waitFor();
    const pauseResumeScreenshot = await capture(page, screenshotName("campaign-resume-saved-checkpoint", viewport));
    const resumeTitle = resume.getByRole("heading", { name: "Resume this class’s campaign?", exact: true });
    assert.equal(await resumeTitle.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return element.contains(top);
    }), true, "The preceding Pause toast must not cover the Resume review title");
    await resume.getByRole("button", { name: "Resume campaign", exact: true }).press("Enter");
    await section.getByRole("heading", { name: "Shortage · Active", exact: true }).waitFor();
    assert.equal(await fact("Next checkpoint"), initialCheckpoint);
    assert.equal(await fact("Scheduler due"), "1");
    assert.equal(live.scheduled_at, checkpointAt);

    await emergency.scrollIntoViewIfNeeded();
    await emergency.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "Disable this class’s campaign?", exact: true });
    const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
    const apply = dialog.getByRole("button", { name: "Disable campaign", exact: true });
    await dialog.getByText(`${ADMIN_V2_FIXTURE_LONG_GAME_NAME} · Shortage`, { exact: true }).waitFor();
    await dialog.getByText("New campaign checkpoints will stop. Effects already queued can still run. Disabling removes the Resume option.", { exact: true }).waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent.trim() === "Cancel");
    assert.equal(await cancel.evaluate((control) => control === document.activeElement), true);
    const screenshot = await capture(page, screenshotName("campaign-emergency-review", viewport));
    await page.keyboard.press("Enter");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await emergency.evaluate((control) => control === document.activeElement), true);
    assert.deepEqual(writes, ["set_checkpoint", "pause", "resume"]);

    await emergency.press("Enter");
    await page.waitForFunction(() => document.activeElement?.textContent.trim() === "Cancel");
    await cancel.press("Tab");
    assert.equal(await apply.evaluate((control) => control === document.activeElement), true);
    await apply.press("Enter");
    await dialog.waitFor({ state: "hidden" });
    await section.getByRole("heading", { name: /Shortage · Emergency Disabled/i }).waitFor();
    assert.equal(await section.getByRole("button").count(), 0);
    await section.getByText("No time set", { exact: true }).waitFor();
    assert.deepEqual(writes, actions);
    await assertNoDocumentHorizontalOverflow(page, "Campaign emergency review");
    await assertNoRawBackendDetails(page, "Campaign emergency review");
    await assertNoRuntimeErrors(runtime, "Campaign emergency review");
    return { screenshot, pauseResumeScreenshot, checkpointScreenshot };
  } finally {
    await runtime.close();
  }
}

function adminDataRequests(fixture, runId) {
  return fixture.requestsFor(runId).filter((request) =>
    request.pathname === "/games"
      || request.pathname === overviewNotificationPath()
      || request.pathname.endsWith("/dashboard")
      || request.pathname.endsWith("/store/items")
  );
}

function assertBrowserUrlHasNoInternalId(url, label) {
  assert.doesNotMatch(url, UUID_IN_URL_PATTERN, `${label} exposed an internal UUID in the browser URL`);
  assert.equal(url.includes(ADMIN_V2_FIXTURE_ADMIN_ID), false, `${label} exposed the administrator UUID in the browser URL`);
  assert.equal(url.includes(ADMIN_V2_FIXTURE_GAME_ID), false, `${label} exposed the fixture game UUID in the browser URL`);
}

async function verifyLegacyHandoffContract(browser, fixture, destination) {
  const runtime = await createScenarioRuntime(browser, fixture, "legacy-handoff");
  const label = `${destination.label} legacy handoff`;
  const mainFrameNavigations = [];
  runtime.page.on("framenavigated", (frame) => {
    if (frame === runtime.page.mainFrame()) mainFrameNavigations.push(frame.url());
  });
  try {
    await waitForState(runtime.page, "ready");
    await waitForSessionGateRelease(runtime.page);

    const navigationLink = runtime.page.locator(`.admin-navigation__link[data-route="${destination.id}"]`);
    await navigationLink.waitFor({ state: "visible" });
    assert.equal((await navigationLink.textContent())?.trim(), destination.label, `${label} changed its visible destination label`);
    assert.equal(await navigationLink.getAttribute("aria-label"), destination.label, `${label} changed its accessible label`);

    if (destination.id === "world-management") {
      const group = navigationLink.locator("xpath=ancestor::section[contains(@class, 'admin-navigation__group')]");
      assert.equal(
        (await group.getByRole("heading", { name: "World", exact: true }).textContent())?.trim(),
        "World",
        "World Management is not a first-class item in the World navigation group",
      );
    }

    const startingHistoryLength = await runtime.page.evaluate(() => history.length);
    await navigationLink.click();
    const boundary = runtime.page.locator(`.admin-route-boundary[data-route="${destination.id}"][data-mode="legacy"]`);
    await boundary.waitFor({ state: "visible" });
    await runtime.page.locator(`.admin-navigation__link[data-route="${destination.id}"][aria-current="page"]`)
      .waitFor({ state: "attached" });
    assert.equal(
      await navigationLink.evaluate((element) => document.activeElement === element),
      true,
      `${label} did not retain focus on the activated navigation item`,
    );
    assert.match(await boundary.innerText(), new RegExp(`${destination.label} remains in the existing Admin`, "i"));
    assert.match(
      await boundary.innerText(),
      /Overview, Store, and Market are native Admin v2 routes/i,
      `${label} did not clearly identify its legacy status`,
    );

    const v2BoundaryUrl = runtime.page.url();
    const parsedBoundaryUrl = new URL(v2BoundaryUrl);
    assert.equal(parsedBoundaryUrl.pathname, "/admin/v2.html", `${label} bypassed the v2 boundary`);
    assert.equal(parsedBoundaryUrl.searchParams.get("game"), ADMIN_V2_FIXTURE_OPAQUE_GAME_ID, `${label} lost the opaque game context`);
    assert.equal(parsedBoundaryUrl.hash, `#${destination.id}`);
    assertBrowserUrlHasNoInternalId(v2BoundaryUrl, `${label} v2 boundary`);
    assert.equal(
      await runtime.page.evaluate((initialLength) => history.length >= initialLength + 1, startingHistoryLength),
      true,
      `${label} did not add a browser-history entry for route activation`,
    );

    const handoff = runtime.page.getByRole("link", { name: "Open existing Admin", exact: true });
    await handoff.focus();
    assert.equal(await handoff.evaluate((element) => document.activeElement === element), true, `${label} action cannot receive focus`);
    const handoffUrl = new URL(await handoff.getAttribute("href"), runtime.page.url());
    assert.equal(handoffUrl.pathname, "/admin/");
    assert.deepEqual([...handoffUrl.searchParams], [["game", ADMIN_V2_FIXTURE_OPAQUE_GAME_ID]]);
    assert.equal(handoffUrl.hash, `#${destination.legacyDestination.fragment}`);
    assertBrowserUrlHasNoInternalId(handoffUrl.href, `${label} target`);

    await runtime.page.goBack({ waitUntil: "domcontentloaded" });
    await runtime.page.locator('.admin-route-boundary[data-route="overview"][data-mode="source"]')
      .waitFor({ state: "visible" });
    assert.equal(new URL(runtime.page.url()).hash, "#overview", `${label} history Back did not return to Overview`);
    await runtime.page.goForward({ waitUntil: "domcontentloaded" });
    await boundary.waitFor({ state: "visible" });
    assert.equal(new URL(runtime.page.url()).hash, `#${destination.id}`, `${label} history Forward did not restore the boundary`);

    const navigationsBeforeHandoff = mainFrameNavigations.length;
    await Promise.all([
      runtime.page.waitForURL((url) => url.pathname === "/admin/" && url.hash === `#${destination.legacyDestination.fragment}`),
      runtime.page.getByRole("link", { name: "Open existing Admin", exact: true }).click(),
    ]);
    await runtime.page.getByRole("heading", { level: 1, name: "Existing Admin fixture target" }).waitFor({ state: "visible" });
    const legacyUrl = runtime.page.url();
    assertBrowserUrlHasNoInternalId(legacyUrl, `${label} actual navigation`);
    assert.equal(new URL(legacyUrl).searchParams.get("game"), ADMIN_V2_FIXTURE_OPAQUE_GAME_ID);
    await runtime.page.waitForTimeout(100);
    assert.equal(runtime.page.url(), legacyUrl, `${label} entered a navigation loop after the handoff`);
    assert.equal(
      mainFrameNavigations.slice(navigationsBeforeHandoff).filter((url) => new URL(url).pathname === "/admin/").length,
      1,
      `${label} navigated to the legacy destination more than once`,
    );

    await runtime.page.goBack({ waitUntil: "domcontentloaded" });
    await runtime.page.locator(`.admin-route-boundary[data-route="${destination.id}"][data-mode="legacy"]`)
      .waitFor({ state: "visible" });
    assert.equal(new URL(runtime.page.url()).pathname, "/admin/v2.html", `${label} could not return through browser history`);
    await assertNoRawBackendDetails(runtime.page, label);
    await assertNoRuntimeErrors(runtime, label);
    assertNoBearerRequests(fixture, runtime.runId, label);
  } finally {
    await runtime.close();
  }
}

async function verifyPlannedBoundaryContract(browser, fixture, destination) {
  const runtime = await createScenarioRuntime(browser, fixture, "legacy-handoff");
  const label = `${destination.label} planned boundary`;
  const mainFrameNavigations = [];
  runtime.page.on("framenavigated", (frame) => {
    if (frame === runtime.page.mainFrame()) mainFrameNavigations.push(frame.url());
  });
  try {
    await waitForState(runtime.page, "ready");
    await waitForSessionGateRelease(runtime.page);

    const navigationLink = runtime.page.locator(`.admin-navigation__link[data-route="${destination.id}"]`);
    await navigationLink.waitFor({ state: "visible" });
    assert.equal((await navigationLink.textContent())?.trim(), destination.label);
    assert.equal(await navigationLink.getAttribute("aria-label"), destination.label);

    const startingHistoryLength = await runtime.page.evaluate(() => history.length);
    await navigationLink.click();
    const boundary = runtime.page.locator(`.admin-route-boundary[data-route="${destination.id}"][data-mode="planned"]`);
    await boundary.waitFor({ state: "visible" });
    await runtime.page.locator(`.admin-navigation__link[data-route="${destination.id}"][aria-current="page"]`)
      .waitFor({ state: "attached" });
    assert.equal(
      await navigationLink.evaluate((element) => document.activeElement === element),
      true,
      `${label} did not retain focus on the activated navigation item`,
    );
    assert.match(await boundary.innerText(), new RegExp(`${destination.label} is planned for Admin v2`, "i"));
    assert.match(await boundary.innerText(), /part of the Admin product/i);
    assert.match(await boundary.innerText(), /No unrelated legacy page will be opened/i);
    assert.equal(await boundary.getByRole("link").count(), 0, `${label} exposed an unrelated legacy link`);
    assert.equal(await boundary.getByRole("button").count(), 0, `${label} exposed a non-functional action`);

    const plannedUrl = new URL(runtime.page.url());
    assert.equal(plannedUrl.pathname, "/admin/v2.html");
    assert.equal(plannedUrl.searchParams.get("game"), ADMIN_V2_FIXTURE_OPAQUE_GAME_ID);
    assert.equal(plannedUrl.hash, `#${destination.id}`);
    assertBrowserUrlHasNoInternalId(plannedUrl.href, label);
    assert.equal(
      await runtime.page.evaluate((initialLength) => history.length >= initialLength + 1, startingHistoryLength),
      true,
      `${label} did not add a browser-history entry`,
    );

    await runtime.page.waitForTimeout(100);
    assert.equal(new URL(runtime.page.url()).pathname, "/admin/v2.html", `${label} entered a navigation loop`);
    assert.equal(
      mainFrameNavigations.some((url) => new URL(url).pathname === "/admin/"),
      false,
      `${label} navigated to the legacy Admin`,
    );

    await runtime.page.goBack({ waitUntil: "domcontentloaded" });
    await runtime.page.locator('.admin-route-boundary[data-route="overview"][data-mode="source"]')
      .waitFor({ state: "visible" });
    assert.equal(new URL(runtime.page.url()).hash, "#overview", `${label} history Back did not return to Overview`);
    await runtime.page.goForward({ waitUntil: "domcontentloaded" });
    await boundary.waitFor({ state: "visible" });
    assert.equal(new URL(runtime.page.url()).hash, `#${destination.id}`, `${label} history Forward did not restore the boundary`);
    await assertNoRawBackendDetails(runtime.page, label);
    await assertNoRuntimeErrors(runtime, label);
    assertNoBearerRequests(fixture, runtime.runId, label);
  } finally {
    await runtime.close();
  }
}

async function auditAuthoritativeUuidHandoffExposure(browser, fixture) {
  const runtime = await createScenarioRuntime(browser, fixture, "ready");
  const findings = [];
  const routeReads = {
    players: ["players"], attendance: ["attendance/today"],
    // This fixture grants settings.manage: Contracts also reads its canonical game zone.
    contracts: ["contracts", "settings"], store: ["store/items?include=stock,prices,purchaseStats"],
    marketplace: ["marketplace"], settings: ["settings"], logs: ["logs?page=1&pageSize=50"],
    "world-management": ["campaign", "campaign/history?limit=100", "campaign/effects?status=all&limit=100",
      "arrival-classes?limit=100", "geography", "travel?limit=100", "residency?limit=100"].map((path) => `world/${path}`),
  };
  try {
    await waitForState(runtime.page, "ready");
    await waitForSessionGateRelease(runtime.page);
    for (const destination of DEFERRED_UUID_ROUTE_ASSERTIONS) {
      const before = fixture.requestsFor(runtime.runId).length;
      const paths = routeReads[destination.id].map((path) => `/games/${ADMIN_V2_FIXTURE_GAME_ID}/${path}`);
      const responses = Promise.all(paths.map((path) => runtime.page.waitForResponse(
        `${fixture.origin}/functions/v1/web-session-api/proxy${path}`,
      )));
      await runtime.page.locator(`.admin-navigation__link[data-route="${destination.id}"]`).click();
      const boundaryMode = destination.migrated ? "source" : destination.migration;
      await runtime.page.locator(`.admin-route-boundary[data-route="${destination.id}"][data-mode="${boundaryMode}"]`)
        .waitFor({ state: "visible" });
      for (const response of await responses) assert.equal(response.status(), 200, `Audit read failed: ${response.url()}`);
      const state = ["store", "world-management", "settings"].includes(destination.id) ? "ready" : "empty";
      if (destination.id === "settings") {
        await waitForState(runtime.page, "ready");
        await runtime.page.locator('.admin-route-boundary[data-route="settings"] form[aria-label="Game settings"]').waitFor({ state: "visible" });
      } else {
        await runtime.page.locator(`.admin-route-boundary[data-route="${destination.id}"] [data-admin-v2-state="${state}"]`).waitFor({ state: "visible" });
      }
      const reads = fixture.requestsFor(runtime.runId).slice(before);
      assert.deepEqual(reads.map((request) => request.pathname + request.search).sort(), paths.sort());
      for (const request of reads) {
        assert.equal(request.method, "GET", "UUID route audit attempted a mutation");
        assert.equal(request.gameId, ADMIN_V2_FIXTURE_GAME_ID);
        assert.equal(request.deviceId, DEVICE_ID);
        assert.equal(request.apikey, "sb_publishable_admin_v2_browser_fixture");
        assert.equal(request.authorization, "");
      }
      const browserUrl = runtime.page.url();
      const handoffHref = destination.migration === "legacy"
        ? await runtime.page.getByRole("link", { name: "Open existing Admin", exact: true }).getAttribute("href")
        : null;
      const handoffUrl = handoffHref ? new URL(handoffHref, browserUrl).href : null;
      const internalIdAbsent = !UUID_IN_URL_PATTERN.test(browserUrl)
        && (!handoffUrl || !UUID_IN_URL_PATTERN.test(handoffUrl));
      findings.push({
        scenario: "legacy-route-internal-id-contract",
        classification: "expected-legacy-contract-exception",
        debtStatus: "deferred-pending-public-game-handoff-contract",
        destination: destination.id,
        label: destination.label,
        ownership: destination.migration,
        selectedGame: "authoritative-current-uuid",
        assertion: "No internal UUID appears in the v2 boundary URL or an available legacy handoff URL.",
        assertionPassed: internalIdAbsent,
        internalIdAbsent,
        browserUrl: new URL(browserUrl).pathname + new URL(browserUrl).search + new URL(browserUrl).hash,
        handoffUrl: handoffUrl
          ? new URL(handoffUrl).pathname + new URL(handoffUrl).search + new URL(handoffUrl).hash
          : null,
        status: internalIdAbsent ? "passed" : "expected-exception",
        failure: internalIdAbsent
          ? null
          : "The authoritative selected-game contract is an internal UUID and is preserved in the v2 route URL and any available legacy handoff URL.",
      });
    }
    await assertNoRawBackendDetails(runtime.page, "authoritative UUID handoff audit");
    await assertNoRuntimeErrors(runtime, "authoritative UUID handoff audit");
    assertNoBearerRequests(fixture, runtime.runId, "authoritative UUID handoff audit");
    return findings;
  } finally {
    await runtime.close();
  }
}

async function assertRedirectedSessionBoundary(runtime, fixture, {
  label,
  expectedReasons,
  expectedFailureCode = "",
  requiresBoundaryRequest = true,
} = {}) {
  await runtime.page.waitForURL((url) =>
    url.pathname === "/"
      && url.searchParams.get("mode") === "admin"
      && expectedReasons.includes(url.searchParams.get("reason")),
  { timeout: 10_000 });
  await runtime.page.getByRole("heading", { level: 1, name: "Administrator sign in" }).waitFor({ state: "visible" });
  const finalUrl = new URL(runtime.page.url());
  assert.ok(expectedReasons.includes(finalUrl.searchParams.get("reason")), `${label} used an unexpected redirect reason`);
  assert.equal(adminDataRequests(fixture, runtime.runId).length, 0, `${label} fetched Admin data before session validation`);
  if (expectedFailureCode) {
    assert.ok(
      runtime.httpFailures.some((failure) => failure.fixtureErrorCode === expectedFailureCode),
      `${label} did not exercise ${expectedFailureCode}`,
    );
  }
  await assertNoRawBackendDetails(runtime.page, label);
  await assertNoRuntimeErrors(runtime, label, {
    allowExpectedHttpConsoleError: true,
    expectedSessionRedirect: { sourceUrl: runtime.sourceUrl, destinationUrl: finalUrl.href, expectedReasons },
  });
  if (requiresBoundaryRequest) {
    assertNoBearerRequests(fixture, runtime.runId, label);
  } else {
    assert.ok(
      fixture.requestsFor(runtime.runId).every((request) => request.authorization === ""),
      `${label} sent a browser-readable bearer token`,
    );
  }
}

async function assertSafeOverviewFailure(runtime, {
  label,
  message,
  retryable,
  status,
  expectedFailureCode,
  retryAfter = "",
} = {}) {
  await waitForState(runtime.page, "failed");
  await waitForSessionGateRelease(runtime.page);
  const error = runtime.page.locator('.admin-state[data-tone="error"]').first();
  await error.waitFor({ state: "visible" });
  assert.match(await error.innerText(), message, `${label} did not render the expected safe error message`);
  assert.equal(
    await error.getByRole("button", { name: /try again|retry|refresh/i }).count() > 0,
    retryable,
    `${label} rendered the wrong retry affordance`,
  );
  const failures = runtime.httpFailures.filter(({ url }) => new URL(url).pathname.includes("/functions/v1/web-session-api/proxy/"));
  assert.ok(failures.length > 0, `${label} did not exercise a failed same-origin BFF response`);
  assert.ok(failures.every((failure) => failure.status === status), `${label} received an unexpected response status`);
  assert.ok(
    failures.every((failure) => failure.fixtureErrorCode === expectedFailureCode),
    `${label} did not exercise ${expectedFailureCode}`,
  );
  if (retryAfter) {
    assert.ok(failures.some((failure) => failure.retryAfter === retryAfter), `${label} omitted Retry-After ${retryAfter}`);
    assert.match(await error.innerText(), new RegExp(`Wait ${retryAfter} seconds before retrying`, "i"), `${label} did not expose safe retry timing`);
  }
  await assertNoRawBackendDetails(runtime.page, label);
  await assertNoRuntimeErrors(runtime, label, { allowExpectedHttpConsoleError: true });
}

async function capture(page, filename) {
  const destination = path.join(EVIDENCE_DIRECTORY, filename);
  await page.screenshot({ path: destination, fullPage: false, animations: "disabled" });
  return destination;
}

async function verifyBuiltDirectAttendanceScanner(browser) {
  const temporaryRoot = await mkdtemp(path.join(tmpdir(), "econovaria-admin-scanner-browser-"));
  let builtFixture, runtime;
  try {
    const outputRoot = path.join(temporaryRoot, "dist");
    await buildVercelDeployment({
      repoRoot: REPOSITORY_ROOT, outputRoot,
      environment: {
        ECONOVARIA_ENVIRONMENT: "staging",
        ECONOVARIA_PROJECT_REF: "artifactfixture00001",
        ECONOVARIA_SUPABASE_URL: "https://artifactfixture00001.supabase.co",
        ECONOVARIA_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_artifact-fixture-only",
      },
    });
    builtFixture = await startAdminV2FixtureServer({ repositoryRoot: outputRoot });
    const scannerPath = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/attendance/scan`;
    const forbiddenScripts = new Set(["classroom-write-fallback.js", "create-action-adapter.js",
      "scanner-auto-refresh.js", "scanner-reward-localization.js"]);
    const paths = new Set(), writes = [], denied = [];
    const card = "SYNTHETIC-BUILT-CARD";
    runtime = await createScenarioRuntime(browser, builtFixture, "ready", DEFAULT_VIEWPORT, {
      entryPath: "/admin/index.html", hash: "attendance", includeFixtureQuery: false,
      async configureContext(context, runId) {
        await context.route("**/*", async (route) => {
          const request = route.request();
          const url = new URL(request.url());
          const method = request.method();
          paths.add(url.pathname);
          if (url.origin !== builtFixture.origin) {
            denied.push("off-origin request");
            return route.abort("blockedbyclient");
          }
          if (method === "GET" || method === "HEAD") return route.continue();
          if (method !== "POST" || url.pathname !== scannerPath || url.search) {
            denied.push("unexpected mutation");
            return route.abort("blockedbyclient");
          }
          const headers = await request.allHeaders();
          let body;
          try { body = request.postDataJSON(); } catch { body = null; }
          const bootstrapped = builtFixture.requestsFor(runId)
            .some((entry) => entry.method === "GET" && entry.pathname === "/session/bootstrap");
          const deviceTimezone = body?.deviceTimezone;
          const valid = bootstrapped && Object.keys(body || {}).sort().join(",") === "deviceTimezone,expectedAttendanceDate,playerId"
            && body.playerId === card && typeof deviceTimezone === "string" && deviceTimezone.length > 0
            && /^\d{4}-\d{2}-\d{2}$/u.test(body.expectedAttendanceDate)
            && headers["x-econovaria-game-id"] === ADMIN_V2_FIXTURE_GAME_ID
            && headers["x-econovaria-csrf-token"] === ADMIN_V2_FIXTURE_CSRF
            && headers["x-econovaria-device-id"] === DEVICE_ID
            && /^asr_[a-f0-9]{32}$/u.test(headers["idempotency-key"] || "")
            && !headers.authorization
            && (headers.cookie || "").split(/;\s*/u).includes(`admin-v2-run=${runId}`);
          writes.push({ method, path: url.pathname, valid });
          if (!valid || writes.length !== 1) {
            denied.push("invalid or duplicate scan");
            return route.abort("blockedbyclient");
          }
          return route.fulfill({ status: 200, json: { data: {
            player: { displayName: "Synthetic Player" },
            attendance: { status: "present", wasCreated: true, attendanceDate: body.expectedAttendanceDate,
              clockedInAt: new Date().toISOString(), timezone: body.deviceTimezone },
            reward: { amount: 4, currencyCode: "ECO" },
          } } });
        });
      },
    });
    await waitForSessionGateRelease(runtime.page);
    assert.equal(new URL(runtime.page.url()).pathname, "/admin/index.html");
    assert.equal(await runtime.page.locator('meta[name="econovaria-admin-ui-version"]').getAttribute("content"), "2");
    const scanner = runtime.page.getByRole("region", { name: "Attendance scanner", exact: true });
    const input = scanner.getByLabel("RFID / scanner input", { exact: true });
    await input.fill(card);
    await input.press("Enter");
    const status = scanner.getByRole("status");
    await status.getByText("Synthetic Player checked in.", { exact: true }).waitFor({ state: "visible" });
    assert.match(await status.innerText(), /present · Recorded .+ · Reward 4 ECO/);
    await scanner.locator("#adminAttendanceScannerInput:not(:disabled)").waitFor({ state: "visible" });
    assert.deepEqual(writes, [{ method: "POST", path: scannerPath, valid: true }]);
    assert.deepEqual(denied, []);
    for (const scriptPath of ["/admin/v2/src/main.js", "/admin/v2/src/routes/attendance/AttendanceScannerPanel.js"]) {
      assert.ok(paths.has(scriptPath), `Did not load ${scriptPath} from built output`);
    }
    assert.deepEqual([...paths].filter((scriptPath) => forbiddenScripts.has(path.posix.basename(scriptPath))), []);
    assertNoBearerRequests(builtFixture, runtime.runId, "built direct Attendance");
    await assertNoRuntimeErrors(runtime, "built direct Attendance");
  } finally {
    await runtime?.close();
    await builtFixture?.close();
    await rm(temporaryRoot, { recursive: true, force: true });
  }
}

async function verifySelectedWorkspaceRecovery(browser, fixture, viewport) {
  const gameId = ADMIN_V2_FIXTURE_GAME_ID;
  const otherGameId = "10000000-0000-4000-8000-000000000002";
  const session = createAdminV2FixtureSession("ready");
  const secondGame = {
    ...session.activeGameSessions[0],
    id: otherGameId, gameSessionId: otherGameId, name: "Regional Trade Lab", title: "Regional Trade Lab",
    gameCode: "REGION2", joinCode: "REGION2",
  };
  const proxy = "/functions/v1/web-session-api/proxy";
  const activeNoticeUrl = `${fixture.origin}${proxy}/games/${gameId}/notifications`;
  const releaseFirst = Promise.withResolvers();
  const releaseRetired = Promise.withResolvers();
  const retiredReleased = Promise.withResolvers();
  const noticeReads = [];
  const bootstrapReads = [];
  const writes = [];
  const runtime = await createScenarioRuntime(browser, fixture, "ready", viewport, {
    hash: "settings",
    async configureContext(context) {
      await context.route(`${fixture.origin}${proxy}/**`, async (route) => {
        const request = route.request();
        if (!["GET", "HEAD"].includes(request.method())) {
          writes.push([request.method(), new URL(request.url()).pathname]);
          return route.abort();
        }
        if (new URL(request.url()).pathname === `${proxy}/session/bootstrap`) {
          const selected = request.headers()["x-econovaria-game-id"];
          bootstrapReads.push(selected);
          const response = await route.fetch();
          const payload = await response.json();
          const games = [...payload.data.games, secondGame];
          const activeGame = games.find(game => game.id === selected);
          return route.fulfill({ response, json: { ...payload, data: { ...payload.data, games, activeGame } } });
        }
        return route.fallback();
      });
      await context.route(`${fixture.origin}/functions/v1/web-session-api/status`, async (route) => {
        const response = await route.fetch();
        const payload = await response.json();
        return route.fulfill({ response, json: { ...payload, activeGameSessions: [...payload.activeGameSessions, secondGame] } });
      });
      // Exercise a synchronous presentation failure through the normal route entry.
      await context.route(`${fixture.origin}/admin/v2/src/routes/logs/LogsController.js`, async (route) => {
        const response = await route.fetch();
        const source = await response.text();
        const anchor = "  function render() {";
        assert.ok(source.includes(anchor));
        return route.fulfill({
          response,
          body: source.replace(anchor, `${anchor}
    if (routeRenderFailures++ < 2) throw new Error("Synthetic private route diagnostic");`)
            .concat("\nlet routeRenderFailures = 0;\n"),
        });
      });
      await context.route(`${fixture.origin}${proxy}/games/${otherGameId}/settings`, async (route) => {
        assert.equal(route.request().method(), "GET");
        assert.equal(route.request().headers()["x-econovaria-game-id"], otherGameId);
        return route.fulfill({ json: { data: {
          difficultyBasePreset: "moderate", priceMultiplier: 1, incomeMultiplier: 1, shockFrequency: 1,
          shockSeverity: 1, recoverySupport: 1, tradeMultiplier: 1,
          attendanceWindow: { timezone: "Asia/Seoul", presentRewardAmount: 12, lateRewardAmount: 0, currencyMode: "player_country" },
        } } });
      });
      await context.route(`${fixture.origin}${proxy}/games/*/notifications`, async (route) => {
        const request = route.request();
        const activeGame = new URL(request.url()).pathname.split("/").at(-2);
        assert.equal(request.method(), "GET");
        assert.equal(request.headers()["x-econovaria-game-id"], activeGame);
        assert.equal(request.headers().authorization, undefined);
        noticeReads.push(activeGame);
        const retired = activeGame === gameId && noticeReads.length === 2;
        const title = retired ? "Retired class loan review" : activeGame === gameId
          ? "First class loan review" : "Current class loan review";
        if (activeGame === gameId) {
          await (retired ? releaseRetired.promise : releaseFirst.promise);
        }
        try {
          await route.fulfill({ json: { data: {
            notifications: [{
              title,
              kind: "loan_application_review",
              applicationId: "lna_0123456789abcdef0123456789abcdef",
              createdAt: "2026-12-13T02:15:30.236Z",
            }],
            notificationCount: 1, implementationStatus: "available",
          } } });
        } catch (error) {
          if (!retired || !/abort|cancel|interception|closed/i.test(error.message)) throw error;
        } finally {
          if (retired) retiredReleased.resolve();
        }
      });
    },
  });
  const { page } = runtime;
  try {
    const settings = page.getByRole("form", { name: "Game settings" });
    const reward = settings.getByLabel("Present reward", { exact: true });
    await reward.waitFor({ state: "visible" });
    await waitForSessionGateRelease(page);
    const route = await page.locator('[data-route="settings"][data-mode="source"]').elementHandle();
    const input = await reward.elementHandle();
    const shell = await page.locator("[data-admin-v2-root]").elementHandle();
    const bell = page.getByRole("button", { name: /open notifications/i });
    const drawer = page.getByRole("dialog", { name: "Notifications", exact: true });
    const openNavigation = async () => {
      const menu = page.getByRole("button", { name: "Open navigation" });
      if (await menu.isVisible()) await menu.click();
    };
    const navigate = async (id) => {
      await openNavigation();
      await page.locator(`.admin-navigation__link[data-route="${id}"]`).click();
      await page.waitForURL((url) => url.hash === `#${id}`);
    };
    const offset = fixture.requestsFor(runtime.runId).length;

    await reward.fill("7.25");
    await bell.click();
    await drawer.getByText("Loading notifications…", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    await reward.focus();
    releaseFirst.resolve();
    await page.getByRole("button", { name: "Open notifications, 1 notification", exact: true }).waitFor();
    assert.equal(await route.evaluate((node) => node.isConnected), true);
    assert.equal(await input.evaluate((node) => node.isConnected && node === document.activeElement && node.value === "7.25"), true);
    assert.deepEqual(fixture.requestsFor(runtime.runId).slice(offset), []);

    await navigate("logs");
    const failure = page.locator('[data-route="logs"][data-mode="source"]').getByRole("alert", { name: "Logs could not be displayed" });
    const retry = failure.getByRole("button", { name: "Retry", exact: true });
    await retry.waitFor({ state: "visible", timeout: 5000 });
    assert.equal(await settings.count(), 0);
    assert.equal(await shell.evaluate((node) => node.isConnected), true);
    assert.doesNotMatch(await page.locator("main").innerText(), /Synthetic private route diagnostic/);
    await retry.press("Enter");
    assert.equal(await retry.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return node === document.activeElement && rect.top >= 0 && rect.bottom <= innerHeight
        && rect.left >= 0 && rect.right <= innerWidth;
    }), true);
    const screenshot = await capture(page, `route-recovery-${viewport.width}x${viewport.height}.png`);
    assert.deepEqual(fixture.requestsFor(runtime.runId).slice(offset), []);
    await retry.press("Enter");
    await waitForState(page, "empty");
    assert.equal(await page.locator("main").evaluate((node) => node === document.activeElement), true);
    assert.deepEqual(fixture.requestsFor(runtime.runId).slice(offset).map(({ pathname }) => pathname), [`/games/${gameId}/logs`]);

    await navigate("settings");
    assert.equal(await reward.inputValue(), "7.25");
    assert.equal(await input.evaluate((node) => node.isConnected), true);
    await Promise.all([page.waitForRequest(activeNoticeUrl, { timeout: 10_000 }), bell.click()]);
    await drawer.getByText("First class loan review", { exact: true }).waitFor();
    const noticeAction = drawer.getByRole("button", { name: "Review loan application", exact: true });
    assert.equal(await noticeAction.count(), 1);
    const noticeTime = drawer.locator("time");
    assert.equal(await noticeTime.getAttribute("datetime"), "2026-12-13T02:15:30.236Z");
    assert.equal(await noticeAction.getAttribute("aria-describedby"), await noticeTime.getAttribute("id"));
    assert.match(await noticeTime.innerText(), /^Submitted .+11:15:30.*Asia\/Seoul$/);
    assert.doesNotMatch(await drawer.innerText(), /2026-12-13T02:15:30/);
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    await openNavigation();
    await page.getByRole("button", { name: /Select game,/ }).click();
    const gameDrawer = page.getByRole("dialog", { name: "Select game", exact: true });
    page.once("dialog", async (dialog) => {
      assert.match(dialog.message(), /Discard unsaved Settings changes and switch games/);
      await dialog.accept();
    });
    const [cancelledRequest] = await Promise.all([
      page.waitForEvent("requestfailed", { predicate: (request) => request.url() === activeNoticeUrl, timeout: 10_000 }),
      page.waitForURL((url) => url.searchParams.get("game") === otherGameId && url.hash === "#settings"),
      gameDrawer.getByRole("button", { name: "Regional Trade Lab · active", exact: true }).click(),
    ]);
    await reward.waitFor({ state: "visible" });
    assert.equal(await reward.inputValue(), "12");
    const cancellation = cancelledRequest.failure()?.errorText;
    assert.match(cancellation, /abort|cancel/i);
    releaseRetired.resolve();
    await retiredReleased.promise;
    await bell.click();
    await drawer.getByText("Current class loan review", { exact: true }).waitFor();
    assert.doesNotMatch(await drawer.innerText(), /(?:First|Retired) class loan review/);
    assert.deepEqual(bootstrapReads, [gameId, otherGameId]);
    assert.deepEqual(noticeReads, [gameId, gameId, otherGameId]);
    assert.deepEqual(writes, []);
    const expectedAbort = `GET ${activeNoticeUrl} ${cancellation}`;
    assert.equal(runtime.failedRequests.filter((entry) => entry === expectedAbort).length, 1);
    await assertNoRuntimeErrors({ ...runtime, failedRequests: runtime.failedRequests.filter((entry) => entry !== expectedAbort) }, "selected workspace recovery");
    return { screenshot, noticeReads: noticeReads.length, selectedClasses: bootstrapReads.length, cancellation, writes: writes.length };
  } finally {
    releaseFirst.resolve();
    releaseRetired.resolve();
    await runtime.close();
  }
}

const fixture = await startAdminV2FixtureServer({ repositoryRoot: STATIC_ROOT });
let browser;
const evidence = [];
const checks = [];

try {
  browser = await chromium.launch({ headless: true });

  if (STATIC_ROOT === REPOSITORY_ROOT) {
    for (const viewport of [{ width: 320, height: 568 }, SHORT_DESKTOP_VIEWPORT]) {
      const { screenshot, ...measurement } = await verifySelectedWorkspaceRecovery(browser, fixture, viewport);
      evidence.push(path.relative(REPOSITORY_ROOT, screenshot));
      checks.push({ scenario: "selected-workspace-notice-and-route-recovery", viewport: `${viewport.width}x${viewport.height}`, status: "passed", ...measurement });
    }
    await verifyInventoryReadOwnership(browser, fixture);
    checks.push({ scenario: "inventory-scoped-read-ownership", viewport: "1024x540", status: "passed" });
    await verifyMarketplaceReadOwnership(browser, fixture);
    checks.push({ scenario: "marketplace-scoped-read-ownership", viewport: "1024x540", status: "passed" });
    for (const viewport of [{ width: 320, height: 568 }, SHORT_DESKTOP_VIEWPORT]) {
      for (const capturePath of await verifyCompactCampaignAvailability(browser, fixture, viewport)) {
        evidence.push(path.relative(REPOSITORY_ROOT, capturePath));
      }
      checks.push({ scenario: "campaign-read-availability", viewport: `${viewport.width}x${viewport.height}`, status: "passed" });
      await verifyCompactWorldEffectRecovery(browser, fixture, viewport);
      checks.push({ scenario: "world-effect-recovery-review", viewport: `${viewport.width}x${viewport.height}`, status: "passed" });
      const { screenshot, pauseResumeScreenshot, checkpointScreenshot } = await verifyCompactCampaignReview(browser, fixture, viewport);
      for (const capturePath of [screenshot, pauseResumeScreenshot, checkpointScreenshot]) {
        evidence.push(path.relative(REPOSITORY_ROOT, capturePath));
      }
      checks.push({ scenario: "campaign-emergency-review", viewport: `${viewport.width}x${viewport.height}`, status: "passed" });
      checks.push({ scenario: "campaign-pause-resume-checkpoint", viewport: `${viewport.width}x${viewport.height}`, status: "passed" });
      checks.push({ scenario: "campaign-set-missing-checkpoint", viewport: `${viewport.width}x${viewport.height}`, status: "passed" });
    }
  }

  for (const viewport of VIEWPORTS) {
    const runtime = await createScenarioRuntime(browser, fixture, "ready", viewport);
    const label = `ready ${viewport.width}x${viewport.height}`;
    try {
      await waitForState(runtime.page, "ready");
      await waitForSessionGateRelease(runtime.page);
      await assertMeaningfulOverview(runtime.page, label);
      if (STATIC_ROOT === REPOSITORY_ROOT) await assertClassRecordTime(runtime.page, label);
      await verifyCanonicalNavigationLayout(runtime.page, label, { openMobile: viewport.width <= 760 });
      if (viewport.width === 320 && viewport.height === 568) {
        await verifyShortRail(runtime.page, { openMobile: true });
      }
      const destination = await capture(runtime.page, screenshotName("ready", viewport));
      evidence.push(path.relative(REPOSITORY_ROOT, destination));
      await assertNoRuntimeErrors(runtime, label);
      await assertBffReadBoundary(fixture, runtime.runId);
      if (STATIC_ROOT === REPOSITORY_ROOT && viewport.width === DEFAULT_VIEWPORT.width) {
        const offset = fixture.requestsFor(runtime.runId).length;
        const overview = await runtime.page.getByRole("region", { name: "Current game", exact: true }).elementHandle();
        const refresh = runtime.page.waitForResponse(response => new URL(response.url()).pathname.endsWith(overviewNotificationPath()));
        await assertNotificationSurface(runtime.page, {
          label: "Open notifications, 2 notifications",
          panelText: "Attendance review recommended",
          drawerText: "Contract submissions ready",
          count: "2",
        });
        await refresh;
        assert.equal(await overview.evaluate((node) => node.isConnected), true, "Notice refresh replaced the Overview");
        await assertBffReadBoundary({ requestsFor: () => fixture.requestsFor(runtime.runId).slice(offset) }, runtime.runId, {
          notificationsOnly: true,
        });
      }
      // The historical baseline intentionally retains its original assertions.
      if (STATIC_ROOT === REPOSITORY_ROOT) {
        let requestOffset = fixture.requestsFor(runtime.runId).length;
        await verifyAccountControls(runtime.page, async () => {
          const batch = fixture.requestsFor(runtime.runId).slice(requestOffset);
          await assertBffReadBoundary({ requestsFor: () => batch }, runtime.runId);
          requestOffset += batch.length;
        });
        await assertNoRuntimeErrors(runtime, `${label} account controls`);
        checks.push({ scenario: "account-controls", viewport: `${viewport.width}x${viewport.height}`, status: "passed" });
      }
      checks.push({ scenario: "ready", viewport: `${viewport.width}x${viewport.height}`, status: "passed" });
    } finally {
      await runtime.close();
    }
  }

  if (STATIC_ROOT === REPOSITORY_ROOT) {
    const dashboardStarted = Promise.withResolvers();
    const noticeStarted = Promise.withResolvers();
    const releaseDashboard = Promise.withResolvers();
    const releaseNotices = Promise.withResolvers();
    let noticeRequests = 0;
    const runtime = await createScenarioRuntime(browser, fixture, "ready", DEFAULT_VIEWPORT, {
      async configureContext(context) {
        await context.route(`**/games/${ADMIN_V2_FIXTURE_GAME_ID}/dashboard`, async (route) => {
          dashboardStarted.resolve();
          await releaseDashboard.promise;
          await route.continue();
        });
        await context.route(`**${overviewNotificationPath()}`, async (route) => {
          noticeRequests += 1;
          noticeStarted.resolve();
          await releaseNotices.promise;
          await route.continue();
        });
      },
    });
    try {
      await waitForState(runtime.page, "initial-loading");
      await waitForSessionGateRelease(runtime.page);
      await Promise.all([dashboardStarted.promise, noticeStarted.promise]);
      const bell = runtime.page.getByRole("button", { name: /open notifications/i });
      await bell.click();
      const drawer = runtime.page.getByRole("dialog", { name: "Notifications", exact: true });
      await drawer.getByText("Loading notifications…", { exact: true }).waitFor({ state: "visible" });
      releaseNotices.resolve();
      await drawer.getByText("Contract submissions ready", { exact: true }).waitFor({ state: "visible" });
      await waitForState(runtime.page, "initial-loading");
      assert.equal(await runtime.page.locator("button.admin-topbar__notification").getAttribute("aria-label"),
        "Open notifications, 2 notifications");
      assert.equal(noticeRequests, 1, "The bell duplicated the active notification read");
      releaseDashboard.resolve();
      await waitForState(runtime.page, "ready");
      await runtime.page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      const metric = runtime.page.locator(".admin-overview-route__metric").filter({ hasText: "Alerts" });
      assert.equal(await metric.locator("output").innerText(), "2");
      await assertBffReadBoundary(fixture, runtime.runId);
      checks.push({ scenario: "notifications-independent-of-dashboard", status: "passed" });
    } finally {
      releaseDashboard.resolve();
      releaseNotices.resolve();
      await runtime.close();
    }
  }

  {
    const runtime = await createScenarioRuntime(browser, fixture, "ready", SHORT_DESKTOP_VIEWPORT);
    try {
      await waitForState(runtime.page, "ready");
      await waitForSessionGateRelease(runtime.page);
      await assertMeaningfulOverview(runtime.page, "short desktop 1024x540");
      await verifyCanonicalNavigationLayout(runtime.page, "short desktop 1024x540");
      await verifyShortRail(runtime.page);
      const destination = await capture(runtime.page, screenshotName("short-desktop", SHORT_DESKTOP_VIEWPORT));
      evidence.push(path.relative(REPOSITORY_ROOT, destination));
      await assertNoRuntimeErrors(runtime, "short desktop 1024x540");
      checks.push({ scenario: "short-desktop-rail", viewport: "1024x540", status: "passed" });
    } finally {
      await runtime.close();
    }
  }

  {
    const runtime = await createScenarioRuntime(browser, fixture, "ready");
    try {
      await waitForState(runtime.page, "ready");
      await waitForSessionGateRelease(runtime.page);
      await runtime.page.reload({ waitUntil: "domcontentloaded", timeout: 15_000 });
      await waitForState(runtime.page, "ready");
      await waitForSessionGateRelease(runtime.page);
      await assertMeaningfulOverview(runtime.page, "direct reload 1280x720");
      await verifyNavigationKeyboardAndCollapsedLabels(runtime.page);
      await verifyDialogFocusLifecycle(runtime.page);
      await verifyWorldMigratedBoundary(runtime.page, fixture, runtime.runId);
      await assertNoDocumentHorizontalOverflow(runtime.page, "keyboard and dialog lifecycle");
      await assertNoRuntimeErrors(runtime, "keyboard and dialog lifecycle");
      checks.push({ scenario: "direct-reload-keyboard-dialog-legacy-boundary", viewport: "1280x720", status: "passed" });
    } finally {
      await runtime.close();
    }
  }

  for (const destination of LEGACY_NAVIGATION_DESTINATIONS) {
    await verifyLegacyHandoffContract(browser, fixture, destination);
    checks.push({
      scenario: "legacy-route-handoff",
      destination: destination.id,
      label: destination.label,
      ownership: "legacy",
      selectedGame: "opaque",
      focus: "navigation-item-then-handoff-action",
      history: "back-forward-and-return",
      status: "passed",
    });
  }

  for (const destination of PLANNED_NAVIGATION_DESTINATIONS) {
    await verifyPlannedBoundaryContract(browser, fixture, destination);
    checks.push({
      scenario: "planned-route-boundary",
      destination: destination.id,
      label: destination.label,
      ownership: "planned",
      legacyDestination: null,
      focus: "navigation-item",
      history: "back-forward-and-no-handoff",
      status: "passed",
    });
  }

  checks.push(...await auditAuthoritativeUuidHandoffExposure(browser, fixture));

  {
    const bootstrapStarted = Promise.withResolvers();
    const releaseBootstrap = Promise.withResolvers();
    const runtime = await createScenarioRuntime(browser, fixture, "session-validating", DEFAULT_VIEWPORT, {
      seedSession: false,
      async configureContext(context) {
        await context.route("**/session/bootstrap", async (route) => {
          bootstrapStarted.resolve();
          await releaseBootstrap.promise;
          await route.continue();
        });
      },
    });
    const requestsBeforeBootstrap = [];
    let bootstrapSucceeded = false;
    runtime.page.on("response", (response) => {
      if (new URL(response.url()).pathname.endsWith("/session/bootstrap") && response.ok()) bootstrapSucceeded = true;
    });
    runtime.page.on("request", (request) => {
      const pathname = new URL(request.url()).pathname;
      if (!bootstrapSucceeded && ["/games", "/dashboard", "/store/items", overviewNotificationPath()]
        .some((suffix) => pathname.endsWith(suffix))) {
        requestsBeforeBootstrap.push(pathname);
      }
    });
    try {
      const gate = runtime.page.locator("#adminSessionGate");
      await gate.waitFor({ state: "visible" });
      assert.equal(await runtime.page.locator("#adminPreview").isHidden(), true, "Admin shell was visible before session validation");
      let bodyText = await runtime.page.locator("body").innerText();
      assert.equal(bodyText.includes(ADMIN_V2_FIXTURE_LONG_GAME_NAME), false, "Game data flashed before session validation");
      assert.equal(bodyText.includes(ADMIN_V2_FIXTURE_LONG_ADMIN_NAME), false, "Administrator data flashed before session validation");
      assert.equal(bodyText.includes(ADMIN_V2_FIXTURE_LONG_PLAYER_NAME), false, "Player data flashed before session validation");
      await bootstrapStarted.promise;
      assert.equal(await gate.isVisible(), true, "Session gate released before the authoritative response");
      assert.equal(adminDataRequests(fixture, runtime.runId).length, 0, "Admin data was requested before session bootstrap validation");

      releaseBootstrap.resolve();
      await waitForState(runtime.page, "ready", 15_000);
      await waitForSessionGateRelease(runtime.page);
      assert.equal(bootstrapSucceeded, true, "The Admin data gate did not observe a successful bootstrap response");
      assert.deepEqual(requestsBeforeBootstrap, [], "Admin started a scoped data request before bootstrap completed");
      bodyText = await runtime.page.locator("body").innerText();
      assert.ok(bodyText.includes(ADMIN_V2_FIXTURE_LONG_PLAYER_NAME), "Validated session did not release Admin data");
      const requestPaths = fixture.requestsFor(runtime.runId).map((request) => request.pathname);
      const bootstrapIndex = requestPaths.indexOf("/session/bootstrap");
      const firstDataIndex = requestPaths.findIndex((pathname) =>
        pathname === "/games"
          || pathname === overviewNotificationPath()
          || pathname.endsWith("/dashboard")
          || pathname.endsWith("/store/items")
      );
      assert.ok(bootstrapIndex >= 0 && firstDataIndex > bootstrapIndex, "Admin data did not wait for the session bootstrap boundary");
      await assertNoRawBackendDetails(runtime.page, "session validation without data flash");
      await assertNoRuntimeErrors(runtime, "session validation without data flash");
      assertNoBearerRequests(fixture, runtime.runId, "session validation without data flash");
      checks.push({ scenario: "session-validation-no-data-flash", viewport: "1280x720", status: "passed" });
    } finally {
      releaseBootstrap.resolve();
      await runtime.close();
    }
  }

  {
    const runtime = await createScenarioRuntime(browser, fixture, "unauthenticated", DEFAULT_VIEWPORT, {
      seedSession: false,
      includeGame: false,
      includeFixtureQuery: false,
      hash: "",
    });
    try {
      await assertRedirectedSessionBoundary(runtime, fixture, {
        label: "direct unauthenticated /admin/v2.html",
        expectedReasons: ["session-required"],
        expectedFailureCode: "auth_required",
      });
      checks.push({ scenario: "direct-unauthenticated", route: "/admin/v2.html", status: "passed" });
    } finally {
      await runtime.close();
    }
  }

  {
    const runtime = await createScenarioRuntime(browser, fixture, "missing-game", DEFAULT_VIEWPORT, {
      includeGame: false,
      includeFixtureQuery: false,
      hash: "",
    });
    try {
      await assertRedirectedSessionBoundary(runtime, fixture, {
        label: "valid session without selected game",
        expectedReasons: ["select-game"],
        requiresBoundaryRequest: false,
      });
      checks.push({ scenario: "missing-selected-game", route: "/admin/v2.html", status: "passed" });
    } finally {
      await runtime.close();
    }
  }

  for (const { scenario: sessionScenario, failureCode } of [
    { scenario: "expired", failureCode: "session_expired" },
    { scenario: "revoked", failureCode: "staff_session_revoked" },
    { scenario: "security-version-invalid", failureCode: "staff_session_security_version_invalid" },
  ]) {
    const runtime = await createScenarioRuntime(browser, fixture, sessionScenario);
    try {
      await assertRedirectedSessionBoundary(runtime, fixture, {
        label: `${sessionScenario} administrator session`,
        expectedReasons: ["session-expired", "session-required"],
        expectedFailureCode: failureCode,
      });
      checks.push({ scenario: `session-${sessionScenario}`, status: "passed" });
    } finally {
      await runtime.close();
    }
  }

  for (const failureScenario of [
    {
      scenario: "aal2-required",
      label: "AAL2-required response",
      message: /Additional administrator verification is required/i,
      retryable: false,
      status: 403,
      expectedFailureCode: "MFA_REQUIRED",
    },
    {
      scenario: "permission-403",
      label: "permission-denied 403 response",
      message: /do not have permission/i,
      retryable: false,
      status: 403,
      expectedFailureCode: "PERMISSION_DENIED",
    },
    {
      scenario: "rate-limited-429",
      label: "rate-limited 429 response",
      message: /Too many requests were sent/i,
      retryable: true,
      status: 429,
      retryAfter: "7",
      expectedFailureCode: "RATE_LIMIT_EXCEEDED",
    },
    {
      scenario: "retryable-5xx",
      label: "retryable 5xx response",
      message: /temporarily unavailable/i,
      retryable: true,
      status: 503,
      expectedFailureCode: "UPSTREAM_UNAVAILABLE",
    },
  ]) {
    const runtime = await createScenarioRuntime(browser, fixture, failureScenario.scenario);
    try {
      await assertSafeOverviewFailure(runtime, failureScenario);
      assertNoBearerRequests(fixture, runtime.runId, failureScenario.label);
      checks.push({
        scenario: failureScenario.scenario,
        responseStatus: failureScenario.status,
        retryAfter: failureScenario.retryAfter || null,
        safeError: true,
        status: "passed",
      });
    } finally {
      await runtime.close();
    }
  }

  {
    const runtime = await createScenarioRuntime(browser, fixture, "api-401");
    try {
      await waitForState(runtime.page, "failed");
      const error = runtime.page.locator('.admin-state[data-tone="error"]').first();
      await error.waitFor({ state: "visible" });
      assert.match(await error.innerText(), /administrator session has expired/i, "401 did not render the safe session-required message");
      await assertNoRawBackendDetails(runtime.page, "401 response before redirect");
      await runtime.page.waitForURL((url) =>
        url.pathname === "/"
          && url.searchParams.get("mode") === "admin"
          && url.searchParams.get("reason") === "session-expired",
      { timeout: 10_000 });
      assert.ok(adminDataRequests(fixture, runtime.runId).length > 0, "401 scenario did not reach the Admin BFF");
      assert.ok(
        runtime.httpFailures.some((failure) => failure.fixtureErrorCode === "SESSION_EXPIRED"),
        "401 scenario did not exercise SESSION_EXPIRED",
      );
      await assertNoRawBackendDetails(runtime.page, "401 response after redirect");
      const duplicateRedirectAborts = runtime.failedRequests.filter((entry) =>
        /\?mode=admin&reason=session-expired net::ERR_ABORTED$/i.test(entry)
      );
      await assertNoRuntimeErrors(runtime, "401 response", {
        allowExpectedHttpConsoleError: true,
        allowExpectedRedirectAborts: true,
      });
      assertNoBearerRequests(fixture, runtime.runId, "401 response");
      checks.push({
        scenario: "api-401-session-expired",
        responseStatus: 401,
        safeError: true,
        redirectAbortCount: duplicateRedirectAborts.length,
        status: duplicateRedirectAborts.length === 0 ? "passed" : "failed",
        failure: duplicateRedirectAborts.length === 0
          ? null
          : "Concurrent 401 panel responses schedule duplicate session-expired redirects, producing aborted navigation requests.",
      });
    } finally {
      await runtime.close();
    }
  }

  {
    const runtime = await createScenarioRuntime(browser, fixture, "loading");
    try {
      await waitForState(runtime.page, "initial-loading");
      await waitForSessionGateRelease(runtime.page);
      assert.ok(await runtime.page.locator(".admin-skeleton").count() > 0, "Loading state has no shape-accurate skeleton");
      await assertNoDocumentHorizontalOverflow(runtime.page, "initial loading");
      const destination = await capture(runtime.page, screenshotName("loading", DEFAULT_VIEWPORT));
      evidence.push(path.relative(REPOSITORY_ROOT, destination));
      await assertNoRuntimeErrors(runtime, "initial loading");
      checks.push({ scenario: "loading", viewport: "1280x720", status: "passed" });
    } finally {
      await runtime.close();
    }
  }

  {
    const runtime = await createScenarioRuntime(browser, fixture, "stale");
    try {
      await waitForState(runtime.page, "ready");
      assert.ok((await runtime.page.locator("body").innerText()).includes(ADMIN_V2_FIXTURE_LONG_PLAYER_NAME));
      await runtime.page.getByRole("button", { name: "Refresh overview", exact: true }).click();
      await waitForState(runtime.page, "refreshing");
      assert.ok(
        (await runtime.page.locator("body").innerText()).includes(ADMIN_V2_FIXTURE_LONG_PLAYER_NAME),
        "Refresh concealed previously resolved content",
      );
      await waitForState(runtime.page, "stale");
      await runtime.page.locator(".admin-stale-state").waitFor({ state: "visible" });
      if (STATIC_ROOT === REPOSITORY_ROOT) {
        await assertClassRecordTime(runtime.page, "retained class record time");
        const card = runtime.page.getByRole("region", { name: "Current game", exact: true });
        assert.equal(await card.getByRole("heading", { level: 2 }).innerText(), ADMIN_V2_FIXTURE_LONG_GAME_NAME);
        assert.match(await card.innerText(), /Last confirmed Active/i);
      }
      assert.ok(
        (await runtime.page.locator("body").innerText()).includes(ADMIN_V2_FIXTURE_LONG_PLAYER_NAME),
        "Stale state discarded previously resolved content",
      );
      await assertNoRawBackendDetails(runtime.page, "stale refresh");
      await assertNoDocumentHorizontalOverflow(runtime.page, "stale refresh");
      const destination = await capture(runtime.page, screenshotName("stale", DEFAULT_VIEWPORT));
      evidence.push(path.relative(REPOSITORY_ROOT, destination));
      await assertNoRuntimeErrors(runtime, "stale refresh");
      checks.push({ scenario: "refreshing-stale", viewport: "1280x720", status: "passed" });
    } finally {
      await runtime.close();
    }
  }

  {
    const runtime = await createScenarioRuntime(browser, fixture, "failed");
    try {
      await waitForState(runtime.page, "failed");
      await waitForSessionGateRelease(runtime.page);
      await runtime.page.locator('.admin-state[data-tone="error"]').first().waitFor({ state: "visible" });
      assert.ok(
        await runtime.page.getByRole("button", { name: /try again|retry|refresh/i }).count() > 0,
        "Failed state does not expose an explicit retry action",
      );
      await assertNoRawBackendDetails(runtime.page, "failed request");
      await assertNoDocumentHorizontalOverflow(runtime.page, "failed request");
      const destination = await capture(runtime.page, screenshotName("failed", DEFAULT_VIEWPORT));
      evidence.push(path.relative(REPOSITORY_ROOT, destination));
      await assertNoRuntimeErrors(runtime, "failed request");
      checks.push({ scenario: "failed", viewport: "1280x720", status: "passed" });
    } finally {
      await runtime.close();
    }
  }

  {
    const runtime = await createScenarioRuntime(browser, fixture, "permission");
    try {
      await runtime.page.locator('.admin-permission-boundary[data-state="denied"]').waitFor({ state: "visible" });
      await waitForSessionGateRelease(runtime.page);
      assert.match(
        await runtime.page.locator("body").innerText(),
        /(?:does not include|do not have) the permission/i,
      );
      await assertNoRawBackendDetails(runtime.page, "permission denial");
      await assertNoDocumentHorizontalOverflow(runtime.page, "permission denial");
      const overviewRequests = fixture.requestsFor(runtime.runId).filter((request) =>
        request.pathname.endsWith("/dashboard")
          || request.pathname === "/games"
          || request.pathname === overviewNotificationPath()
          || request.pathname.endsWith("/store/items")
      );
      assert.equal(overviewRequests.length, 0, "Permission denial still fetched Overview data");
      const destination = await capture(runtime.page, screenshotName("permission-denied", DEFAULT_VIEWPORT));
      evidence.push(path.relative(REPOSITORY_ROOT, destination));
      await assertNoRuntimeErrors(runtime, "permission denial");
      checks.push({ scenario: "permission-denied", viewport: "1280x720", status: "passed" });
    } finally {
      await runtime.close();
    }
  }

  {
    const runtime = await createScenarioRuntime(browser, fixture, "planned-permission");
    try {
      await waitForState(runtime.page, "ready");
      await waitForSessionGateRelease(runtime.page);
      const marketplace = runtime.page.locator('.admin-navigation__link[data-route="marketplace"]');
      await marketplace.click();
      const denial = runtime.page.locator('.admin-permission-boundary[data-state="denied"]');
      await denial.waitFor({ state: "visible" });
      assert.match(await denial.innerText(), /Marketplace access restricted/i);
      assert.match(await denial.innerText(), /permission required for this destination/i);
      assert.equal(
        await runtime.page.locator('.admin-route-boundary[data-route="marketplace"]').count(),
        0,
        "A permission-denied planned route rendered its planned content",
      );
      assert.equal(await denial.getByRole("link").count(), 0, "A permission-denied planned route exposed a link");
      assert.equal(new URL(runtime.page.url()).hash, "#marketplace");
      await assertNoRawBackendDetails(runtime.page, "planned route permission denial");
      await assertNoDocumentHorizontalOverflow(runtime.page, "planned route permission denial");
      await assertNoRuntimeErrors(runtime, "planned route permission denial");
      checks.push({ scenario: "planned-route-permission-denied", route: "marketplace", status: "passed" });
    } finally {
      await runtime.close();
    }
  }

  {
    const runtime = await createScenarioRuntime(browser, fixture, "empty");
    try {
      await waitForState(runtime.page, "empty");
      await waitForSessionGateRelease(runtime.page);
      await runtime.page.locator('.admin-state[data-tone="empty"]').first().waitFor({ state: "visible" });
      if (STATIC_ROOT === REPOSITORY_ROOT) {
        await assertNotificationSurface(runtime.page, {
          label: "Open notifications",
          panelText: "No administrator alerts",
          drawerText: "No administrator notifications",
          count: "0",
        });
      }
      const bodyText = await runtime.page.locator("body").innerText();
      assert.equal(bodyText.includes(ADMIN_V2_FIXTURE_LONG_PLAYER_NAME), false, "Empty state fabricated a player row");
      assert.doesNotMatch(bodyText, /\b(?:demo|sample|placeholder) (?:player|contract|notification|record)\b/i);
      await assertNoRawBackendDetails(runtime.page, "empty state");
      await assertNoDocumentHorizontalOverflow(runtime.page, "empty state");
      const destination = await capture(runtime.page, screenshotName("empty", DEFAULT_VIEWPORT));
      evidence.push(path.relative(REPOSITORY_ROOT, destination));
      await assertNoRuntimeErrors(runtime, "empty state");
      checks.push({ scenario: "empty", viewport: "1280x720", status: "passed" });
    } finally {
      await runtime.close();
    }
  }

  if (STATIC_ROOT === REPOSITORY_ROOT) {
    for (const viewport of [DEFAULT_VIEWPORT, { width: 390, height: 844 }, SHORT_DESKTOP_VIEWPORT, { width: 320, height: 568 }]) {
      const runtime = await createScenarioRuntime(browser, fixture, "notifications-not-configured", viewport);
      try {
        await waitForState(runtime.page, "ready");
        await waitForSessionGateRelease(runtime.page);
        await assertNotificationSurface(runtime.page, {
          label: "Open notifications, unavailable here",
          panelText: "Notifications aren’t available here",
          drawerText: "Notifications aren’t available here",
          count: null,
          captureDrawer: async () => {
            if (viewport.width !== 320 && viewport.height !== 540) return;
            const destination = await capture(runtime.page, `notifications-unavailable-here-${viewport.width}x${viewport.height}.png`);
            evidence.push(path.relative(REPOSITORY_ROOT, destination));
          },
        });
        await assertNoRuntimeErrors(runtime, "unconfigured Administrator notifications");
        checks.push({ scenario: "notifications-not-configured", viewport: `${viewport.width}x${viewport.height}`, status: "passed" });
      } finally {
        await runtime.close();
      }
    }
  }

  if (STATIC_ROOT === REPOSITORY_ROOT) {
    for (const viewport of [SHORT_DESKTOP_VIEWPORT, { width: 320, height: 568 }]) {
      let noticeReads = 0;
      const runtime = await createScenarioRuntime(browser, fixture, "ready", viewport, {
        async configureContext(context) {
          await context.route(`**${overviewNotificationPath()}`, (route) => {
            assert.equal(route.request().method(), "GET");
            noticeReads += 1;
            if (noticeReads > 2) return route.continue();
            return route.fulfill({ status: 503, json: { error: { code: "UPSTREAM_UNAVAILABLE" } } });
          });
        },
      });
      try {
        const { page } = runtime;
        await waitForSessionGateRelease(page);
        const noticeFailure = page.getByRole("alert", { name: "We couldn’t load notifications" });
        await noticeFailure.waitFor({ state: "visible" });
        const bell = page.getByRole("button", { name: "Open notifications, status unavailable" });
        await bell.click();
        const drawer = page.getByRole("dialog", { name: "Notifications", exact: true });
        const drawerFailure = drawer.getByRole("alert", { name: "We couldn’t load notifications" });
        const retry = drawerFailure.getByRole("button", { name: "Retry notifications", exact: true });
        await retry.waitFor({ state: "visible" });
        assert.equal(await drawer.getByText("Notifications aren’t available here").count(), 0);
        await retry.press("Enter");
        await drawer.getByText("Contract submissions ready", { exact: true }).waitFor();
        assert.equal(noticeReads, 3);
        await page.keyboard.press("Escape");
        await drawer.waitFor({ state: "hidden" });
        await page.getByRole("button", { name: "Open notifications, 2 notifications", exact: true }).waitFor();
        await assertNoRuntimeErrors(runtime, "notification read failed then recovered", { allowExpectedHttpConsoleError: true });
        checks.push({ scenario: "notification-failed-read-recovers", viewport: `${viewport.width}x${viewport.height}`, status: "passed" });
      } finally {
        await runtime.close();
      }
    }
  }

  // The retained historical-baseline run must not qualify today's artifact.
  if (STATIC_ROOT === REPOSITORY_ROOT) {
    await verifyBuiltDirectAttendanceScanner(browser);
    checks.push({ scenario: "built-direct-attendance-scanner", viewport: "1280x720", status: "passed" });
    const { verifyChangedLogsFilterRecovery } = await import("./admin-v2-logs-browser-smoke.mjs");
    const logs = await verifyChangedLogsFilterRecovery(browser, fixture);
    checks.push({ scenario: `logs-${logs.scenario}`, viewport: "1280x720", status: "passed" });
  }

  const passedChecks = checks.filter((check) => check.status === "passed");
  const expectedExceptions = checks.filter((check) => check.status === "expected-exception");
  const failedChecks = checks.filter((check) => check.status === "failed");
  const result = {
    roadmapItem: "BETA-ADMIN-UI-V2-002",
    fixture: "local same-origin Admin BFF read fixture",
    staticRoot: path.relative(REPOSITORY_ROOT, STATIC_ROOT) || ".",
    generatedAt: new Date().toISOString(),
    viewports: VIEWPORTS.map(({ width, height }) => `${width}x${height}`),
    checks,
    counts: {
      total: checks.length,
      passed: passedChecks.length,
      expectedExceptions: expectedExceptions.length,
      failed: failedChecks.length,
    },
    expectedExceptions,
    evidence,
    diagnostics: runtimeDiagnostics,
    status: failedChecks.length > 0
      ? "failed"
      : expectedExceptions.length > 0
        ? "passed-with-expected-exceptions"
        : "passed",
  };
  writeFileSync(
    path.join(EVIDENCE_DIRECTORY, "admin-v2-overview-regression-results.json"),
    `${JSON.stringify(result, null, 2)}\n`,
  );
  if (failedChecks.length > 0) {
    throw new Error(
      `Admin v2 browser contract audit found ${failedChecks.length} failure(s): ${[...new Set(failedChecks.map((check) => check.failure))].join(" ")}`,
    );
  }
  process.stdout.write(
    `Admin v2 browser smoke passed: ${passedChecks.length} checks, ${expectedExceptions.length} expected legacy-contract exceptions, ${failedChecks.length} failures, ${evidence.length} screenshots.\n`,
  );
} catch (error) {
  const passedChecks = checks.filter((check) => check.status === "passed");
  const expectedExceptions = checks.filter((check) => check.status === "expected-exception");
  const failedChecks = checks.filter((check) => check.status === "failed");
  const result = {
    roadmapItem: "BETA-ADMIN-UI-V2-002",
    generatedAt: new Date().toISOString(),
    staticRoot: path.relative(REPOSITORY_ROOT, STATIC_ROOT) || ".",
    checks,
    counts: {
      total: checks.length,
      passed: passedChecks.length,
      expectedExceptions: expectedExceptions.length,
      failed: failedChecks.length,
    },
    expectedExceptions,
    evidence,
    diagnostics: runtimeDiagnostics,
    status: "failed",
    failure: String(error?.stack || error?.message || error),
  };
  writeFileSync(
    path.join(EVIDENCE_DIRECTORY, "admin-v2-overview-regression-results.json"),
    `${JSON.stringify(result, null, 2)}\n`,
  );
  throw error;
} finally {
  await browser?.close();
  await fixture.close();
}
