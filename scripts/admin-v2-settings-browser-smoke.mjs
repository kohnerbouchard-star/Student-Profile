import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import {
  ADMIN_V2_FIXTURE_ADMIN_ID,
  ADMIN_V2_FIXTURE_CSRF,
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_FIXTURE_LONG_GAME_NAME,
  ADMIN_V2_RAW_BACKEND_DIAGNOSTIC,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EVIDENCE_DIR = path.resolve(
  process.env.ADMIN_V2_SETTINGS_EVIDENCE_DIR
    || path.join(ROOT, "docs", "operations", "evidence", "admin-ui-v2-settings", "runtime"),
);
const RESULT_PATH = path.join(EVIDENCE_DIR, "admin-v2-settings-browser-results.json");
const DEVICE_ID = "a0000000-0000-4000-8000-00000000000a";
const SESSION_KEY = "econovaria.admin.auth.v1";
const DEVICE_KEY = "econovaria.device.v1";
const PRIVATE_UUID = "90000000-0000-4000-8000-000000000099";
const DESKTOP = Object.freeze({ width: 1280, height: 720 });
const MOBILE = Object.freeze({ width: 390, height: 844 });
const SETTINGS_PROXY = `**/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/settings`;
const SECOND_GAME_ID = "10000000-0000-4000-8000-000000000002";
const RECEIPT_SAVED_AT = "2026-08-07T07:35:00.123456Z";
const BOOTSTRAP_PROXY = "**/functions/v1/web-session-api/proxy/session/bootstrap";
const MODIFIERS = Object.freeze([
  "priceMultiplier",
  "incomeMultiplier",
  "shockFrequency",
  "shockSeverity",
  "recoverySupport",
  "tradeMultiplier",
]);

mkdirSync(EVIDENCE_DIR, { recursive: true });

function fixtureSettings({ longKoreanPreset = false } = {}) {
  return {
    difficultyBasePreset: longKoreanPreset
      ? "교육-맞춤형-장기-경제-시뮬레이션-설정-".repeat(4)
      : "moderate",
    priceMultiplier: 1,
    incomeMultiplier: 1.1,
    shockFrequency: 0.9,
    shockSeverity: 1.2,
    recoverySupport: 1,
    tradeMultiplier: 1,
    attendanceWindow: {
      timezone: "Asia/Seoul",
      presentRewardAmount: 5,
      lateRewardAmount: 2,
      currencyMode: "player_country",
      applyDifficultyIncomeModifier: true,
      currencyCode: "ECO",
      safeKoreanNote: "출석 보상 정책은 국가 통화와 난이도 소득 조정을 자동으로 적용합니다.",
      ownerSessionId: PRIVATE_UUID,
      serverCredential: "fixture-secret-never-render",
    },
    configLastSaved: "2026-08-07T07:30:00.000Z",
    internalOwnerId: PRIVATE_UUID,
  };
}

function fulfillJson(route, status, payload, headers = {}) {
  return route.fulfill({
    status,
    contentType: "application/json; charset=utf-8",
    headers,
    body: JSON.stringify(payload),
  });
}

function readEnvelope(settings) {
  return {
    data: settings,
    error: null,
    meta: { requestId: `settings-browser-${randomUUID()}` },
  };
}

function bootstrapEnvelope(session, activeGame) {
  return {
    data: {
      admin: session.user,
      activeGame,
      games: session.activeGameSessions,
      permissions: session.permissions,
      roles: session.roles,
      adminRole: session.adminRole,
    },
    error: null,
    meta: { requestId: "settings-browser-bootstrap" },
  };
}

async function createRuntime(browser, fixture, {
  viewport = DESKTOP,
  textScale = 100,
  permissions = null,
  longKoreanPreset = false,
  failPatch = false,
  staleAfterFirstRead = false,
  failReadNumbers = [],
  twoGames = false,
  holdPatch = false,
  holdFirstRead = false,
  canonicalSaveReceipt = false,
} = {}) {
  const context = await browser.newContext({ viewport, colorScheme: "dark", reducedMotion: "reduce", hasTouch: viewport.width === 320 });
  const runId = randomUUID();
  const session = createAdminV2FixtureSession("ready");
  if (permissions) session.permissions = permissions;
  if (twoGames) session.activeGameSessions.push({ ...session.activeGameSessions[0], id: SECOND_GAME_ID, gameSessionId: SECOND_GAME_ID, name: "Second game" });
  let releasePatch;
  const patchGate = new Promise((resolve) => { releasePatch = resolve; });
  const readGate = Promise.withResolvers();
  const heldReadSettled = Promise.withResolvers();
  let settings = fixtureSettings({ longKoreanPreset });
  let getCount = 0;
  const requests = [];
  const browserErrors = [];

  await context.addCookies([
    { name: "admin-v2-scenario", value: "ready", url: fixture.origin, sameSite: "Lax" },
    { name: "admin-v2-run", value: runId, url: fixture.origin, sameSite: "Lax" },
  ]);
  await context.addInitScript(({ sessionKey, deviceKey, seededSession, deviceId }) => {
    try {
      window.sessionStorage.setItem(sessionKey, JSON.stringify(seededSession));
      window.localStorage.setItem(deviceKey, deviceId);
    } catch (_error) {}
  }, { sessionKey: SESSION_KEY, deviceKey: DEVICE_KEY, seededSession: session, deviceId: DEVICE_ID });

  const page = await context.newPage();
  if (textScale === 200) {
    await page.route("**/admin/v2/styles/components.css", async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: `${await response.text()}\nhtml { font-size: 200%; }` });
    });
  }
  page.on("pageerror", (error) => browserErrors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (
      message.type() === "error"
      && !/Failed to load resource: the server responded with a status of 503/i.test(message.text())
    ) {
      browserErrors.push(`console: ${message.text()}`);
    }
  });

  if (twoGames) {
    await page.route("**/functions/v1/web-session-api/status", (route) => fulfillJson(route, 200, {
      ok: true,
      session: {
        authenticated: true,
        expiresAt: session.expiresAt,
        absoluteExpiresAt: session.absoluteExpiresAt,
        assuranceLevel: session.assuranceLevel,
        mfaRequired: session.mfaRequired,
      },
      user: session.user,
      activeGameSessions: session.activeGameSessions,
      csrfToken: session.csrfToken,
    }));
    await page.route(SETTINGS_PROXY.replace(ADMIN_V2_FIXTURE_GAME_ID, SECOND_GAME_ID), (route) => {
      const request = route.request();
      const headers = request.headers();
      requests.push({ method: request.method(), headers, body: null });
      assert.equal(request.method(), "GET");
      assert.equal(headers["x-econovaria-game-id"], SECOND_GAME_ID);
      const other = fixtureSettings();
      other.attendanceWindow.presentRewardAmount = 12;
      return fulfillJson(route, 200, readEnvelope(other));
    });
  }
  if (permissions || twoGames) {
    await page.route(BOOTSTRAP_PROXY, (route) => {
      const gameId = route.request().headers()["x-econovaria-game-id"];
      const activeGame = session.activeGameSessions.find(({ id }) => id === gameId);
      assert.ok(activeGame, "Settings bootstrap requested an unknown class");
      return fulfillJson(route, 200, bootstrapEnvelope(session, activeGame));
    });
  }

  await page.route(SETTINGS_PROXY, async (route) => {
    const request = route.request();
    const method = request.method();
    const headers = request.headers();
    let body = null;
    try { body = request.postDataJSON(); } catch (_error) {}
    requests.push({ method, headers, body });

    if (method === "GET") {
      getCount += 1;
      if (holdFirstRead && getCount === 1) {
        await readGate.promise;
        try {
          return await fulfillJson(route, 503, { error: { code: "UPSTREAM_UNAVAILABLE" } });
        } catch (error) {
          if (!/closed|cancel|interception/i.test(error.message)) throw error;
        } finally {
          heldReadSettled.resolve();
        }
        return;
      }
      if ((staleAfterFirstRead && getCount > 1) || failReadNumbers.includes(getCount)) {
        return fulfillJson(route, 503, {
          error: {
            code: "UPSTREAM_UNAVAILABLE",
            message: ADMIN_V2_RAW_BACKEND_DIAGNOSTIC,
            retryable: true,
          },
        }, { "x-request-id": "settings-browser-stale" });
      }
      return fulfillJson(route, 200, readEnvelope(settings));
    }

    if (method !== "PATCH") {
      return fulfillJson(route, 405, { error: { code: "METHOD_NOT_ALLOWED" } });
    }
    if (holdPatch) await patchGate;
    if (failPatch) {
      return fulfillJson(route, 503, {
        error: {
          code: "UPSTREAM_UNAVAILABLE",
          message: ADMIN_V2_RAW_BACKEND_DIAGNOSTIC,
          retryable: true,
        },
      }, { "x-request-id": "settings-browser-save-failed" });
    }

    assert.equal(headers["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF, "Settings PATCH omitted CSRF");
    assert.match(headers["idempotency-key"] || "", /^admin\.settings\.save\./, "Settings PATCH omitted idempotency");
    assert.equal(headers.authorization || "", "", "Settings PATCH leaked a bearer token");
    assert.equal(headers["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID, "Settings PATCH omitted game scope");

    const incoming = body?.settings || {};
    settings = {
      ...settings,
      ...incoming,
      attendanceWindow: incoming.attendanceWindow
        ? { ...settings.attendanceWindow, ...incoming.attendanceWindow }
        : settings.attendanceWindow,
    };
    if (MODIFIERS.some((field) => Object.hasOwn(incoming, field))) {
      settings.difficultyBasePreset = "custom";
    } else if (incoming.difficultyPreset) {
      settings.difficultyBasePreset = incoming.difficultyPreset;
    }
    if (canonicalSaveReceipt) {
      if (incoming.difficultyPreset || MODIFIERS.some((field) => Object.hasOwn(incoming, field))) settings.configLastSaved = RECEIPT_SAVED_AT;
      return fulfillJson(route, 200, {
        ok: true, replayed: false,
        settings: {
          difficultyPreset: settings.difficultyBasePreset, attendanceWindow: settings.attendanceWindow,
          businessMarketWindow: {}, stockMarketWindow: {}, newsSchedule: {}, updatedAt: RECEIPT_SAVED_AT,
        },
        difficultyPolicy: {
          difficulty_preset: settings.difficultyBasePreset, price_modifier: settings.priceMultiplier, income_modifier: settings.incomeMultiplier,
          event_volatility_modifier: settings.shockFrequency, scarcity_modifier: settings.shockSeverity,
          credit_modifier: settings.recoverySupport, trade_modifier: settings.tradeMultiplier, updated_at: settings.configLastSaved,
        },
      });
    }
    return fulfillJson(route, 200, { ok: true, settings });
  });

  await page.goto(`${fixture.origin}/admin/v2.html?game=${ADMIN_V2_FIXTURE_GAME_ID}#settings`, {
    waitUntil: "domcontentloaded",
    timeout: 15_000,
  });
  const gate = page.locator("#adminSessionGate");
  if (await gate.count()) await gate.waitFor({ state: "detached", timeout: 10_000 });

  return {
    context,
    page,
    requests,
    browserErrors,
    releasePatch,
    releaseFirstRead() {
      readGate.resolve();
      return heldReadSettled.promise;
    },
    async close() { await context.close(); },
  };
}

async function waitReady(page) {
  await page.locator('.admin-shell[data-admin-v2-state="ready"]').waitFor({ state: "attached", timeout: 10_000 });
  await page.getByRole("heading", { level: 1, name: "Settings", exact: true }).waitFor({ state: "visible" });
}

async function waitForRequestCount(runtime, method, count, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (runtime.requests.filter((request) => request.method === method).length >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail(`Timed out waiting for ${count} Settings ${method} requests.`);
}

async function capture(page, name) {
  const target = path.join(EVIDENCE_DIR, `${name}.png`);
  await page.screenshot({ path: target, fullPage: false, animations: "disabled" });
  return path.relative(ROOT, target);
}

async function assertNoOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  assert.ok(metrics.document <= metrics.viewport + 1, `${label} document overflow: ${JSON.stringify(metrics)}`);
  assert.ok(metrics.body <= metrics.viewport + 1, `${label} body overflow: ${JSON.stringify(metrics)}`);
}

async function assertNoSensitiveData(page, label) {
  const exposed = await page.evaluate(() => ({
    text: document.body.innerText,
    attributes: [...document.body.querySelectorAll("*")]
      .flatMap((element) => [...element.attributes].map((attribute) => `${attribute.name}=${attribute.value}`)),
  }));
  const combined = `${exposed.text}\n${exposed.attributes.join("\n")}`;
  assert.equal(combined.includes(PRIVATE_UUID), false, `${label} exposed a private settings UUID`);
  assert.equal(combined.includes(ADMIN_V2_FIXTURE_ADMIN_ID), false, `${label} exposed the administrator UUID`);
  assert.equal(combined.includes("fixture-secret-never-render"), false, `${label} exposed credential-like data`);
  assert.equal(combined.includes(ADMIN_V2_RAW_BACKEND_DIAGNOSTIC), false, `${label} exposed raw backend detail`);
  assert.doesNotMatch(combined, /SUPABASE_SERVICE_ROLE_KEY|service_role|SELECT \* FROM/i, `${label} exposed backend secret detail`);
}

function assertClean(runtime, label) {
  assert.deepEqual(runtime.browserErrors, [], `${label} emitted browser errors:\n${runtime.browserErrors.join("\n")}`);
}

const COMPACT = [{ width: 320, height: 568 }, { width: 1024, height: 540 }];
const TIMEZONE = "America/Argentina/ComodRivadavia";

function activeControl(page) {
  return page.evaluate(() => {
    const element = document.activeElement;
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return { tag: element.tagName, name: element.name || null, className: element.className, left, right, top, bottom };
  });
}

async function responsiveReview(browser, fixture, width, textScale) {
  const viewport = { width, height: width < 768 ? 844 : 960 };
  const runtime = await createRuntime(browser, fixture, { viewport, textScale, longKoreanPreset: true });
  const { page } = runtime;
  const label = `${width}px at ${textScale}% text`;
  try {
    await waitReady(page);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), `${16 * textScale / 100}px`);
    assert.equal(await page.locator(".admin-page-frame__eyebrow").textContent(), ADMIN_V2_FIXTURE_LONG_GAME_NAME);
    const timing = page.getByRole("region", { name: "Attendance timing" });
    const rewards = page.getByRole("region", { name: "Attendance rewards" });
    const economy = page.getByRole("region", { name: "Difficulty and economy" });
    await timing.getByLabel("Attendance timezone").fill(TIMEZONE);
    await rewards.getByLabel("Present reward").fill("9.5");
    await economy.getByLabel("Difficulty preset").selectOption("hard");
    const componentOverflow = await page.locator(".admin-settings-form, .admin-settings-section, .admin-settings-grid, .admin-settings-actions").evaluateAll((nodes) =>
      nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.className));
    assert.deepEqual(componentOverflow, [], label);
    await assertNoOverflow(page, label);
    if (width === 390 && textScale === 100) {
      await timing.scrollIntoViewIfNeeded();
      evidence.push(await capture(page, "settings-390-attendance-groups"));
    }

    const review = page.getByRole("button", { name: "Review changes", exact: true });
    await review.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "Apply class settings?" });
    await dialog.waitFor();
    const dialogText = await dialog.innerText();
    assert.ok(dialogText.includes(ADMIN_V2_FIXTURE_LONG_GAME_NAME), label);
    assert.match(dialogText, /recorded in the activity log/);
    assert.match(dialogText, /applies that preset’s economy modifiers/);
    assert.ok(dialogText.includes(TIMEZONE), label);
    assert.match(dialogText, /9\.5/);
    const fittingDialog = await dialog.evaluate(async (panel) => {
      await Promise.allSettled(panel.getAnimations().map(({ finished }) => finished));
      return [...panel.querySelectorAll(".admin-dialog__body, .admin-dialog__footer, .admin-confirm-dialog__change")].every(
        (node) => node.scrollWidth <= node.clientWidth + 1,
      );
    });
    assert.equal(fittingDialog, true, label);
    for (const name of ["Cancel", "Apply settings"]) {
      const button = dialog.getByRole("button", { name, exact: true });
      const box = await button.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1
        && box.y >= 0 && box.y + box.height <= viewport.height + 1, label);
    }
    if (width === 390 && textScale === 100) evidence.push(await capture(page, "settings-390-class-review"));
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await review.evaluate((node) => node === document.activeElement), true);
    assert.equal(await rewards.getByLabel("Present reward").inputValue(), "9.5");
    assert.deepEqual(runtime.requests.map(({ method }) => method), ["GET"]);
    assertClean(runtime, label);
    pass(`class settings form and review at ${label}`);
  } finally {
    await runtime.close();
  }
}

async function compactReview(browser, fixture, viewport) {
  const runtime = await createRuntime(browser, fixture, { viewport, longKoreanPreset: true, holdPatch: true });
  const { page } = runtime;
  const label = `${viewport.width}x${viewport.height}`;
  try {
    await waitReady(page);
    const review = page.getByRole("button", { name: "Review changes", exact: true });
    const reset = page.getByRole("button", { name: "Reset changes", exact: true });
    const status = page.locator(".admin-settings-actions__dirty");
    const price = page.getByLabel("Price multiplier", { exact: true });
    const reward = page.getByLabel("Present reward", { exact: true });
    const timezone = page.getByLabel("Attendance timezone", { exact: true });
    await assertNoOverflow(page, label);
    await price.fill("2.1");
    await review.press("Enter");
    const summary = page.locator(".admin-validation-summary");
    await summary.waitFor();
    const validationFocus = await activeControl(page);
    assert.equal(validationFocus.className, "admin-validation-summary", label);
    assert.ok(validationFocus.top >= 0 && validationFocus.bottom <= viewport.height, label);
    const jump = summary.getByRole("button").filter({ hasText: "Price multiplier" });
    await jump.press("Enter");
    const validationReturnsToField = await price.evaluate((node) => node === document.activeElement);
    assert.equal(validationReturnsToField, true, label);
    assert.equal(runtime.requests.filter((request) => request.method !== "GET").length, 0);

    await reset.press("Enter");
    assert.equal(await price.inputValue(), "1");
    assert.equal(await review.isDisabled(), true);
    assert.equal(await status.innerText(), "No unsaved changes");
    const resetFocus = await activeControl(page);
    assert.equal(resetFocus.className, "admin-settings-actions__dirty", label);

    await page.getByLabel("Difficulty preset").selectOption("hard");
    await timezone.fill(TIMEZONE);
    await page.getByLabel("Late cutoff (24-hour time)", { exact: true }).fill("09:15");
    await reward.fill("6.75");
    await page.getByLabel("Late reward", { exact: true }).fill("2.25");
    await review.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "Apply class settings?" });
    const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
    const confirm = dialog.getByRole("button", { name: "Apply settings", exact: true });
    await dialog.waitFor();
    const cancelFocused = await cancel.evaluate((node) => node === document.activeElement);
    assert.equal(cancelFocused, true, label);
    assert.match(await dialog.innerText(), /교육-맞춤형/);
    assert.match(await dialog.innerText(), /ComodRivadavia/);
    assert.match(await dialog.innerText(), /09:15/);
    const metrics = await dialog.evaluate(async (panel) => {
      await Promise.allSettled(panel.getAnimations().map((animation) => animation.finished));
      const dims = (node) => {
        const { left, right, top, bottom } = node.getBoundingClientRect();
        return { left, right, top, bottom, client: node.clientWidth, scroll: node.scrollWidth };
      };
      const buttons = [...panel.querySelectorAll(".admin-dialog__footer button")];
      const countLines = (selector, value) => {
        const item = [...panel.querySelectorAll(selector)].find((node) => node.textContent === value);
        const range = document.createRange();
        range.selectNodeContents(item);
        return range.getClientRects().length;
      };
      return {
        nextPresetLines: countLines(".admin-confirm-dialog__after", "hard"),
        previousTimezoneLines: countLines(".admin-confirm-dialog__before", "Asia/Seoul"),
        panel: dims(panel), body: dims(panel.querySelector(".admin-dialog__body")),
        footer: dims(panel.querySelector(".admin-dialog__footer")),
        changes: [...panel.querySelectorAll(".admin-confirm-dialog__change dd")].map(dims),
        buttons: buttons.map(dims),
        hit: buttons.map((button) => {
          const { left, right, top, bottom } = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
        }),
      };
    });
    assert.equal(metrics.changes.length, 5, label);
    assert.equal(metrics.nextPresetLines, 1, label);
    assert.equal(metrics.previousTimezoneLines, 1, label);
    assert.deepEqual(metrics.hit, [true, true], label);
    for (const region of [metrics.panel, metrics.body, metrics.footer, ...metrics.changes]) {
      assert.ok(region.scroll <= region.client + 1, `${label}: review overflow ${JSON.stringify(metrics)}`);
    }
    const reviewCapture = await capture(page, `settings-compact-${label}-review`);
    await dialog.getByText(TIMEZONE, { exact: true }).scrollIntoViewIfNeeded();
    const detailsCapture = await capture(page, `settings-compact-${label}-review-details`);
    await page.keyboard.press("Tab");
    assert.equal(await confirm.evaluate((node) => node === document.activeElement), true, label);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    const escapeReturned = await review.evaluate((node) => node === document.activeElement);
    assert.equal(escapeReturned, true, label);
    assert.equal(runtime.requests.filter((request) => request.method !== "GET").length, 0);
    assert.equal(await timezone.inputValue(), TIMEZONE);

    await review.press("Enter");
    if (viewport.width === 320) await confirm.tap();
    else await confirm.press("Enter");
    await waitForRequestCount(runtime, "PATCH", 1);
    assert.equal(await timezone.isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Saving…", exact: true }).isDisabled(), true);
    runtime.releasePatch();
    await waitForRequestCount(runtime, "GET", 2);
    await waitReady(page);
    assert.equal(await timezone.inputValue(), TIMEZONE);
    assert.equal(await reward.inputValue(), "6.75");
    assert.equal(await review.isDisabled(), true);
    assert.equal(await status.innerText(), "No unsaved changes");
    const savedFocus = await activeControl(page);
    assert.equal(savedFocus.className, "admin-settings-actions__dirty", label);
    assert.ok(savedFocus.top >= 0 && savedFocus.bottom <= viewport.height, label);
    assert.deepEqual(runtime.requests.map(({ method }) => method), ["GET", "PATCH", "GET"]);
    const patch = runtime.requests.find(({ method }) => method === "PATCH");
    assert.deepEqual(Object.keys(patch.body.settings).sort(), ["attendanceWindow", "difficultyPreset"]);
    assert.equal(patch.body.settings.difficultyPreset, "hard");
    await assertNoSensitiveData(page, label);
    assertClean(runtime, label);
    const settledCapture = await capture(page, `settings-compact-${label}-settled`);
    return { label, metrics, validationFocus, validationReturnsToField, resetFocus, cancelFocused, escapeReturned, savedFocus,
      requests: runtime.requests.map(({ method }) => method), evidence: [reviewCapture, detailsCapture, settledCapture] };
  } finally {
    runtime.releasePatch();
    await runtime.close();
  }
}

async function compactStale(browser, fixture, viewport) {
  const runtime = await createRuntime(browser, fixture, { viewport, failReadNumbers: [2] });
  const { page } = runtime;
  const label = `${viewport.width}x${viewport.height}`;
  try {
    await waitReady(page);
    await page.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true }).press("Enter");
    await page.locator('.admin-shell[data-admin-v2-state="stale"]').waitFor();
    const stale = page.getByRole("button", { name: "Refresh before saving" });
    assert.equal(await page.getByLabel("Present reward").inputValue(), "5");
    assert.equal(await stale.isDisabled(), true);
    const retry = page.locator(".admin-stale-state__banner").getByRole("button", { name: "Refresh", exact: true });
    const staleFocus = await activeControl(page);
    assert.equal(await retry.evaluate((node) => node === document.activeElement), true, label);
    assert.ok(staleFocus.top >= 0 && staleFocus.bottom <= viewport.height, label);
    assert.deepEqual(runtime.requests.map(({ method }) => method), ["GET", "GET"], label);
    await assertNoSensitiveData(page, label);
    await assertNoOverflow(page, label);
    assertClean(runtime, label);
    const staleCapture = await capture(page, `settings-compact-${label}-stale`);
    await retry.press("Enter");
    await waitReady(page);
    assert.equal(await page.getByLabel("Present reward").inputValue(), "5");
    const refresh = page.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true });
    assert.equal(await refresh.evaluate((node) => node === document.activeElement), true, label);
    assert.deepEqual(runtime.requests.map(({ method }) => method), ["GET", "GET", "GET"], label);
    return { label, staleFocus, requests: runtime.requests.map(({ method }) => method), evidence: [staleCapture] };
  } finally {
    await runtime.close();
  }
}

async function compactSavedReadback(browser, fixture, viewport) {
  const classSwitch = viewport.width > 320;
  const runtime = await createRuntime(browser, fixture, { viewport, failReadNumbers: [2], canonicalSaveReceipt: true, twoGames: classSwitch });
  const { page } = runtime;
  const label = `${viewport.width}x${viewport.height}`;
  const reward = page.getByLabel("Present reward", { exact: true });
  const price = page.getByLabel("Price multiplier", { exact: true });
  const confirm = page.getByRole("alertdialog", { name: "Apply class settings?" }).getByRole("button", { name: "Apply settings", exact: true });
  const banner = page.locator(".admin-stale-state__banner");
  const retry = banner.getByRole("button", { name: "Refresh", exact: true });
  try {
    await waitReady(page);
    assert.equal(await reward.inputValue(), "5");
    await reward.fill("8");
    if (classSwitch) await price.fill("1.35");
    await page.getByRole("button", { name: "Review changes", exact: true }).press("Enter");
    if (viewport.width === 320) await confirm.tap();
    else await confirm.press("Enter");
    await page.locator('.admin-shell[data-admin-v2-state="stale"]').waitFor();
    assert.match(await banner.innerText(), /Settings saved. We couldn’t refresh./);
    assert.equal(await reward.inputValue(), "8");
    assert.equal(await price.inputValue(), classSwitch ? "1.35" : "1");
    assert.equal(await page.getByLabel("Income multiplier", { exact: true }).inputValue(), "1.1");
    assert.equal(await reward.isDisabled(), true);
    assert.equal(await price.isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Refresh before saving", exact: true }).isDisabled(), true);
    assert.match(await page.locator(".admin-settings-actions").innerText(), /2026-08-07T07:35:00.123456Z/);
    assert.equal(await retry.evaluate((node) => node === document.activeElement), true);
    const focus = await activeControl(page);
    assert.ok(focus.top >= 0 && focus.bottom <= viewport.height, label);
    await assertNoSensitiveData(page, "saved Settings");
    await assertNoOverflow(page, "saved Settings");
    assert.deepEqual(runtime.requests.map(({ method }) => method), ["GET", "PATCH", "GET"]);
    const [write] = runtime.requests.filter(({ method }) => method === "PATCH");
    assert.equal(write.headers["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
    assert.equal(write.body.settings.attendanceWindow.presentRewardAmount, 8);
    await page.locator(".admin-toast").first().waitFor({ state: "hidden" });
    const bannerCapture = await capture(page, `settings-compact-${label}-saved-readback`);
    await reward.scrollIntoViewIfNeeded();
    const valueCapture = await capture(page, `settings-compact-${label}-confirmed-reward`);
    if (classSwitch) {
      const navigation = page.getByRole("button", { name: "Open navigation", exact: true });
      if (await navigation.isVisible()) await navigation.press("Enter");
      await page.getByRole("button", { name: /Select game,/ }).press("Enter");
      await page.getByRole("dialog", { name: "Select game" }).getByRole("button", { name: /Second game/ }).press("Enter");
      await page.waitForURL((url) => url.searchParams.get("game") === SECOND_GAME_ID && url.hash === "#settings");
      await waitReady(page);
      assert.equal(await page.locator(".admin-page-frame__eyebrow").textContent(), "Second game");
      assert.equal(await reward.inputValue(), "12");
      assert.equal(await reward.isDisabled(), false);
      assert.equal(await banner.count(), 0);
      assert.equal(runtime.requests.at(-1).headers["x-econovaria-game-id"], SECOND_GAME_ID);
    } else {
      await retry.press("Enter");
      await waitReady(page);
      assert.equal(await reward.inputValue(), "8");
      assert.equal(await reward.isDisabled(), false);
      assert.equal(await banner.count(), 0);
      assert.match(await page.locator(".admin-settings-actions").innerText(), /2026-08-07T07:35:00.123456Z/);
      assert.equal(runtime.requests.at(-1).headers["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
    }
    assert.deepEqual(runtime.requests.map(({ method }) => method), ["GET", "PATCH", "GET", "GET"]);
    assertClean(runtime, label);
    return { label, focus, classSwitch, patchCount: 1, evidence: [bannerCapture, valueCapture] };
  } finally {
    await runtime.close();
  }
}

async function failedRetryFocus(browser, fixture, viewport) {
  const runtime = await createRuntime(browser, fixture, { viewport, failReadNumbers: [1, 2] });
  const { page } = runtime;
  const label = `${viewport.width}x${viewport.height}`;
  try {
    const error = page.getByRole("alert", { name: "Settings could not be loaded" });
    const retry = error.getByRole("button", { name: "Retry", exact: true });
    await retry.press("Enter");
    await waitForRequestCount(runtime, "GET", 2);
    await page.locator('.admin-shell[data-admin-v2-state="failed"]').waitFor();
    assert.equal(await retry.evaluate((node) => node === document.activeElement), true, label);
    const retryFocus = await activeControl(page);
    assert.ok(retryFocus.top >= 0 && retryFocus.bottom <= viewport.height, label);
    const evidence = await capture(page, `settings-compact-${label}-failed-retry`);
    await page.keyboard.press("Enter");
    await waitReady(page);
    assert.equal(await page.getByLabel("Present reward").inputValue(), "5");
    const refresh = page.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true });
    assert.equal(await refresh.evaluate((node) => node === document.activeElement), true, label);
    assert.deepEqual(runtime.requests.map(({ method }) => method), ["GET", "GET", "GET"], label);
    assertClean(runtime, label);
    await assertNoSensitiveData(page, label);
    return { label, retryFocus, evidence };
  } finally {
    await runtime.close();
  }
}

const checks = [];
const evidence = [];
const compact = [];
let fatalError = null;
const pass = (name) => checks.push({ name, status: "passed" });
async function verifySettingsReviewReflow(browser, fixture, width, height, textScale) {
  const runtime = await createRuntime(browser, fixture, {
    viewport: { width, height }, textScale, longKoreanPreset: true,
  });
  const { page } = runtime;
  const label = `${width}x${height}-${textScale}`;
  try {
    await waitReady(page);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), `${16 * textScale / 100}px`);
    await page.getByLabel("Difficulty preset").selectOption("hard");
    const timezone = "America/Argentina/ComodRivadavia";
    await page.getByLabel("Attendance timezone").fill(timezone);
    const review = page.getByRole("button", { name: "Review changes", exact: true });
    await review.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "Apply class settings?" });
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /교육-맞춤형/);
    assert.match(await dialog.innerText(), /America\/Argentina\/ComodRivadavia/);
    const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
    const apply = dialog.getByRole("button", { name: "Apply settings", exact: true });
    assert.equal(await cancel.evaluate((node) => node === document.activeElement), true);

    const dimensions = await dialog.evaluate(async (panel) => {
      await Promise.allSettled(panel.getAnimations().map(({ finished }) => finished));
      return [...panel.querySelectorAll(".admin-dialog__body, .admin-dialog__footer, .admin-confirm-dialog__change, .admin-confirm-dialog__change dd")]
        .map((node) => ({ part: node.className || node.tagName, visible: node.clientWidth, content: node.scrollWidth, height: node.clientHeight }));
    });
    if (width === 360 && textScale === 200) evidence.push(await capture(page, `settings-review-${label}`));
    assert.ok(dimensions.every(({ visible, content }) => content <= visible + 1), `${label} ${JSON.stringify(dimensions)}`);
    assert.ok(dimensions[0].height >= 44, `${label} has no readable review viewport`);
    for (const control of [cancel, apply]) {
      const rect = await control.boundingBox();
      assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= width + 1
        && rect.y >= 0 && rect.y + rect.height <= height + 1, `${label} ${JSON.stringify(rect)}`);
    }
    const details = dialog.getByRole("region", { name: "Review details" });
    await page.keyboard.press("Shift+Tab");
    assert.equal(await details.evaluate((node) => node === document.activeElement), true);
    if (await details.evaluate((node) => node.scrollHeight > node.clientHeight + 1)) {
      await page.keyboard.press("PageDown");
      await page.waitForFunction(() => document.activeElement.scrollTop > 0);
    }
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    assert.equal(await apply.evaluate((node) => node === document.activeElement), true);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await review.evaluate((node) => node === document.activeElement), true);
    assert.equal(await page.getByLabel("Attendance timezone").inputValue(), timezone);
    assert.deepEqual(runtime.requests.filter(({ method }) => method !== "GET"), []);
    assertClean(runtime, label);
    pass(`Settings review reflow ${label}`);
  } finally {
    await runtime.close();
  }
}

const fixture = await startAdminV2FixtureServer();
const browser = await chromium.launch({ headless: true });

try {
  for (const [width, height] of [[360, 568], [390, 844], [768, 960], [1440, 900]]) {
    for (const textScale of [200, 100]) await verifySettingsReviewReflow(browser, fixture, width, height, textScale);
  }
  const reentry = await createRuntime(browser, fixture, { viewport: { width: 1024, height: 540 }, holdFirstRead: true });
  try {
    await waitForRequestCount(reentry, "GET", 1);
    await reentry.page.locator('.admin-navigation__link[data-route="overview"]').click();
    await reentry.page.getByRole("heading", { level: 1, name: "Overview", exact: true }).waitFor();
    await reentry.page.locator('.admin-navigation__link[data-route="settings"]').click();
    await waitReady(reentry.page);
    await reentry.releaseFirstRead();
    assert.equal(await reentry.page.getByLabel("Price multiplier").inputValue(), "1");
    assert.deepEqual(reentry.requests.map(({ method, headers }) => [method, headers["x-econovaria-game-id"]]), [
      ["GET", ADMIN_V2_FIXTURE_GAME_ID], ["GET", ADMIN_V2_FIXTURE_GAME_ID],
    ]);
    assertClean(reentry, "Settings re-entry");
    pass("leaving a held first read reopens Settings with a fresh read");
  } finally {
    void reentry.releaseFirstRead();
    await reentry.close();
  }

  const ready = await createRuntime(browser, fixture);
  try {
    await waitReady(ready.page);
    assert.equal(await ready.page.getByLabel("Difficulty preset").inputValue(), "moderate");
    assert.equal(await ready.page.getByLabel("Price multiplier").inputValue(), "1");
    assert.equal(await ready.page.getByLabel("Present reward").inputValue(), "5");
    assert.equal(await ready.page.getByLabel("Late reward").inputValue(), "2");
    assert.equal(ready.requests.filter(({ method }) => method === "GET").length, 1);
    for (const routeId of ["overview", "store", "market", "settings"]) {
      assert.ok(await ready.page.locator(`[data-route="${routeId}"]`).count() >= 1, `missing V2 navigation route ${routeId}`);
    }
    await assertNoSensitiveData(ready.page, "ready Settings");
    await assertNoOverflow(ready.page, "ready desktop Settings");
    evidence.push(await capture(ready.page, "settings-ready-1280x720"));
    pass("current values and source-owned route");

    await ready.page.getByLabel("Price multiplier").fill("2.1");
    await ready.page.getByRole("button", { name: "Review changes" }).click();
    const summary = ready.page.locator(".admin-validation-summary");
    await summary.waitFor({ state: "visible" });
    assert.equal(await summary.evaluate((node) => node === document.activeElement), true, "validation summary did not receive focus");
    assert.equal(ready.requests.filter(({ method }) => method === "PATCH").length, 0, "invalid Settings issued PATCH");
    evidence.push(await capture(ready.page, "settings-validation"));
    pass("validation and validation-summary focus");

    await ready.page.getByLabel("Price multiplier").fill("1");
    await ready.page.getByLabel("Present reward").fill("6");
    await ready.page.getByLabel("Attendance timezone").fill("America/New_York");
    await ready.page.getByLabel("Late cutoff (24-hour time)", { exact: true }).fill("09:15");
    const opener = ready.page.getByRole("button", { name: "Review changes" });
    await opener.focus();
    await opener.click();
    let dialog = ready.page.getByRole("alertdialog", { name: "Apply class settings?" });
    await dialog.waitFor({ state: "visible" });
    assert.match(await dialog.innerText(), /America\/New_York/);
    assert.match(await dialog.innerText(), /09:15/);
    const safeCancel = dialog.getByRole("button", { name: "Cancel" });
    assert.equal(await safeCancel.evaluate((node) => node === document.activeElement), true, "safe cancel action did not autofocus");
    await ready.page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await opener.evaluate((node) => node === document.activeElement), true, "Escape did not restore opener focus");
    await opener.click();
    dialog = ready.page.getByRole("alertdialog", { name: "Apply class settings?" });
    await dialog.getByRole("button", { name: "Apply settings" }).click();
    await waitForRequestCount(ready, "PATCH", 1);
    await waitForRequestCount(ready, "GET", 2);
    await waitReady(ready.page);
    assert.equal(await ready.page.getByLabel("Present reward").inputValue(), "6");
    const attendancePatch = ready.requests.filter(({ method }) => method === "PATCH").at(-1);
    assert.deepEqual(Object.keys(attendancePatch.body.settings).sort(), ["attendanceWindow"]);
    assert.equal(attendancePatch.body.settings.attendanceWindow.presentRewardAmount, 6);
    assert.equal(attendancePatch.body.settings.attendanceWindow.timezone, "America/New_York");
    assert.equal(attendancePatch.body.settings.attendanceWindow.lateCutoff, "09:15");
    assert.equal(await ready.page.getByLabel("Attendance timezone").inputValue(), "America/New_York");
    assert.equal(await ready.page.getByLabel("Late cutoff (24-hour time)", { exact: true }).inputValue(), "09:15");
    assert.equal(attendancePatch.body.settings.attendanceWindow.currencyMode, "player_country");
    assert.equal(attendancePatch.body.settings.attendanceWindow.applyDifficultyIncomeModifier, true);
    pass("confirmation focus and attendance mutation semantics");

    await ready.page.getByLabel("Price multiplier").fill("1.25");
    await ready.page.getByRole("button", { name: "Review changes" }).click();
    await ready.page.getByRole("alertdialog", { name: "Apply class settings?" })
      .getByRole("button", { name: "Apply settings" }).click();
    await waitForRequestCount(ready, "PATCH", 2);
    await waitForRequestCount(ready, "GET", 3);
    await waitReady(ready.page);
    assert.equal(await ready.page.getByLabel("Difficulty preset").inputValue(), "custom");
    const modifierPatch = ready.requests.filter(({ method }) => method === "PATCH").at(-1);
    assert.equal(modifierPatch.body.settings.priceMultiplier, 1.25);
    assert.equal(modifierPatch.body.settings.difficultyPreset, undefined);
    pass("modifier edit follows custom-policy semantics");
    assertClean(ready, "ready/edit Settings");
  } finally {
    await ready.close();
  }


  const draft = await createRuntime(browser, fixture, { twoGames: true });
  try {
    await waitReady(draft.page);
    await draft.page.getByLabel("Price multiplier").fill("1.35");
    await draft.page.getByLabel("Present reward").fill("7.25");
    await draft.page.locator('[data-route="overview"]').first().click();
    await draft.page.getByRole("heading", { level: 1, name: "Overview", exact: true }).waitFor();
    await draft.page.goBack();
    await waitReady(draft.page);
    assert.equal(await draft.page.getByLabel("Price multiplier").inputValue(), "1.35");
    assert.equal(await draft.page.getByLabel("Difficulty preset").inputValue(), "custom");
    assert.equal(await draft.page.getByLabel("Present reward").inputValue(), "7.25");
    await draft.page.goForward();
    await draft.page.getByRole("heading", { level: 1, name: "Overview", exact: true }).waitFor();
    await draft.page.locator('[data-route="settings"]').first().click();
    await waitReady(draft.page);
    assert.equal(await draft.page.getByLabel("Present reward").inputValue(), "7.25");
    assert.equal(draft.requests.filter(({ method }) => method === "GET").length, 1);
    pass("draft survives route navigation and browser Back/Forward without changing history");

    for (const selector of [".admin-page-frame__actions", ".admin-freshness"]) {
      const dismissed = new Promise((resolve) => draft.page.once("dialog", async (dialog) => {
        assert.equal(dialog.type(), "confirm");
        await dialog.dismiss();
        resolve();
      }));
      await draft.page.locator(selector).getByRole("button", { name: "Refresh", exact: true }).click();
      await dismissed;
      assert.equal(await draft.page.getByLabel("Present reward").inputValue(), "7.25");
      assert.equal(draft.requests.filter(({ method }) => method === "GET").length, 1);
    }
    assert.equal(await draft.page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }), true);
    pass("both refresh controls preserve draft on cancel and dirty unload is guarded");
    const cancelledReload = new Promise((resolve) => draft.page.once("dialog", async (dialog) => {
      assert.equal(dialog.type(), "beforeunload");
      await dialog.dismiss();
      resolve();
    }));
    await draft.page.evaluate(() => { setTimeout(() => window.location.reload(), 0); });
    await cancelledReload;
    assert.equal(await draft.page.getByLabel("Present reward").inputValue(), "7.25");
    pass("browser reload cancellation leaves the original draft mounted");

    await draft.page.evaluate(() => {
      window.__settingsSelectionWrites = [];
      window.EconovariaAdminGameSelection = { write: (game) => window.__settingsSelectionWrites.push(game) };
    });
    await draft.page.locator(".admin-navigation__game-context").click();
    const switchCancelled = new Promise((resolve) => draft.page.once("dialog", async (dialog) => {
      assert.match(dialog.message(), /switch games/);
      await dialog.dismiss();
      resolve();
    }));
    await draft.page.getByRole("button", { name: /Second game/ }).click();
    await switchCancelled;
    assert.deepEqual(await draft.page.evaluate(() => window.__settingsSelectionWrites), []);
    await draft.page.keyboard.press("Escape");
    assert.equal(await draft.page.getByLabel("Present reward").inputValue(), "7.25");
    pass("cancelled game switch leaves selected context and unsaved draft intact");


    const accepted = new Promise((resolve) => draft.page.once("dialog", async (dialog) => {
      await dialog.accept();
      resolve();
    }));
    await draft.page.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true }).click();
    await accepted;
    await waitForRequestCount(draft, "GET", 2);
    await waitReady(draft.page);
    assert.equal(await draft.page.getByLabel("Present reward").inputValue(), "5");
    assert.equal(await draft.page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }), false);
    pass("explicit refresh discard clears draft and removes unload guard");

    await draft.page.getByLabel("Price multiplier").fill("1.35");
    await draft.page.locator('[data-route="overview"]').first().click();
    await draft.page.locator('[data-route="settings"]').first().click();
    await waitReady(draft.page);
    await draft.page.getByLabel("Price multiplier").fill("1");
    assert.equal(await draft.page.getByLabel("Difficulty preset").inputValue(), "moderate");
    assert.equal(await draft.page.getByRole("button", { name: "Review changes" }).isDisabled(), true);
    pass("restored draft retains auto-Custom reset semantics");
    assertClean(draft, "retained Settings draft");
  } finally {
    await draft.close();
  }


  const pending = await createRuntime(browser, fixture, { holdPatch: true, twoGames: true });
  try {
    await waitReady(pending.page);
    await pending.page.getByLabel("Present reward").fill("8");
    await pending.page.getByRole("button", { name: "Review changes" }).click();
    await pending.page.getByRole("alertdialog", { name: "Apply class settings?" })
      .getByRole("button", { name: "Apply settings" }).click();
    await waitForRequestCount(pending, "PATCH", 1);
    assert.equal(await pending.page.getByLabel("Present reward").isDisabled(), true);
    await pending.page.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true }).click();
    assert.equal(pending.requests.filter(({ method }) => method === "GET").length, 1);
    await pending.page.locator('[data-route="overview"]').first().click();
    await pending.page.locator('[data-route="settings"]').first().click();
    await waitReady(pending.page);
    assert.equal(await pending.page.getByLabel("Present reward").inputValue(), "8");
    assert.equal(await pending.page.getByLabel("Present reward").isDisabled(), true);
    assert.equal(pending.requests.filter(({ method }) => method === "PATCH").length, 1);
    pending.releasePatch();
    await waitForRequestCount(pending, "GET", 2);
    await waitReady(pending.page);
    assert.equal(await pending.page.getByLabel("Present reward").inputValue(), "8");
    assert.equal(await pending.page.getByRole("button", { name: "Review changes" }).isDisabled(), true);
    assert.equal(await pending.page.getByLabel("Present reward").isDisabled(), false);
    pass("in-flight save survives navigation, blocks refresh and clears draft only after acknowledgement");
    assertClean(pending, "pending Settings save");
  } finally {
    pending.releasePatch();
    await pending.close();
  }

  const stale = await createRuntime(browser, fixture, { staleAfterFirstRead: true });
  try {
    await waitReady(stale.page);
    await stale.page.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true }).click();
    await stale.page.locator('.admin-shell[data-admin-v2-state="stale"]').waitFor({ state: "attached", timeout: 10_000 });
    assert.equal(await stale.page.getByLabel("Present reward").inputValue(), "5");
    assert.equal(await stale.page.getByRole("button", { name: "Refresh before saving" }).isDisabled(), true);
    await assertNoSensitiveData(stale.page, "stale Settings");
    evidence.push(await capture(stale.page, "settings-stale"));
    pass("stale data retained and mutation blocked");
    assertClean(stale, "stale Settings");
  } finally {
    await stale.close();
  }

  const failed = await createRuntime(browser, fixture, { failPatch: true });
  try {
    await waitReady(failed.page);
    await failed.page.getByLabel("Late reward").fill("3");
    await failed.page.getByRole("button", { name: "Review changes" }).click();
    await failed.page.getByRole("alertdialog", { name: "Apply class settings?" })
      .getByRole("button", { name: "Apply settings" }).click();
    await failed.page.getByText("Save not confirmed", { exact: true }).waitFor({ state: "visible", timeout: 10_000 });
    assert.equal(await failed.page.getByRole("button", { name: "Review changes", exact: true })
      .evaluate((node) => node === document.activeElement), true);
    await assertNoSensitiveData(failed.page, "failed-save Settings");
    evidence.push(await capture(failed.page, "settings-failed-save"));
    pass("failed save uses safe error presentation");
    await failed.page.locator('[data-route="overview"]').first().click();
    await failed.page.locator('[data-route="settings"]').first().click();
    await waitReady(failed.page);
    assert.equal(await failed.page.getByLabel("Late reward").inputValue(), "3");
    await failed.page.getByRole("button", { name: "Review changes" }).click();
    await failed.page.getByRole("alertdialog", { name: "Apply class settings?" })
      .getByRole("button", { name: "Apply settings" }).click();
    await waitForRequestCount(failed, "PATCH", 2);
    await failed.page.waitForFunction(() => document.querySelector(".admin-settings-form button[type=submit]")?.disabled === false);
    const retries = failed.requests.filter(({ method }) => method === "PATCH");
    assert.equal(retries[0].headers["idempotency-key"], retries[1].headers["idempotency-key"]);
    pass("failed save retains draft and idempotency across navigation and retry");
    assertClean(failed, "failed-save Settings");
  } finally {
    await failed.close();
  }

  const deniedPermissions = createAdminV2FixtureSession("ready").permissions
    .filter((permission) => permission !== "settings.manage");
  const denied = await createRuntime(browser, fixture, { permissions: deniedPermissions });
  try {
    await denied.page.locator('.admin-shell[data-admin-v2-state="permission-denied"]').waitFor({ state: "attached", timeout: 10_000 });
    await denied.page.getByText("Settings access restricted", { exact: true }).waitFor({ state: "visible" });
    assert.equal(denied.requests.length, 0, "permission-denied Settings queried the settings API");
    evidence.push(await capture(denied.page, "settings-permission-denied"));
    pass("settings.manage permission denial is fail-closed");
    assertClean(denied, "permission-denied Settings");
  } finally {
    await denied.close();
  }

  const mobile = await createRuntime(browser, fixture, { viewport: MOBILE, longKoreanPreset: true });
  try {
    await waitReady(mobile.page);
    const currentPreset = await mobile.page.getByLabel("Difficulty preset").inputValue();
    assert.match(currentPreset, /교육-맞춤형/);
    assert.ok(currentPreset.length <= 80, "long current preset was not bounded");
    await assertNoOverflow(mobile.page, "mobile long/Korean Settings");
    await assertNoSensitiveData(mobile.page, "mobile long/Korean Settings");
    evidence.push(await capture(mobile.page, "settings-mobile-korean-390x844"));
    pass("mobile and long/Korean value containment");
    assertClean(mobile, "mobile Settings");
  } finally {
    await mobile.close();
  }

  for (const viewport of COMPACT) {
    const review = await compactReview(browser, fixture, viewport);
    const stale = await compactStale(browser, fixture, viewport);
    const savedReadback = await compactSavedReadback(browser, fixture, viewport);
    compact.push({ viewport, review, stale, savedReadback });
    evidence.push(...review.evidence, ...stale.evidence, ...savedReadback.evidence);
    pass(`compact Settings review and stale retry at ${viewport.width}x${viewport.height}`);
  }
  for (const width of [360, 390, 768, 1440]) {
    for (const textScale of [100, 200]) await responsiveReview(browser, fixture, width, textScale);
  }
  const failedRetry = await failedRetryFocus(browser, fixture, COMPACT[0]);
  evidence.push(failedRetry.evidence);
  pass(`failed Settings retry retains focus and recovers at ${failedRetry.label}`);
} catch (error) {
  fatalError = error;
  checks.push({ name: "browser acceptance", status: "failed", detail: String(error?.stack || error) });
} finally {
  await browser.close();
  await fixture.close();
  const result = {
    generatedAt: new Date().toISOString(),
    route: "/admin/v2.html#settings",
    permission: "settings.manage",
    checks,
    evidence,
    compact,
  };
  writeFileSync(RESULT_PATH, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(result, null, 2));
}

if (fatalError) throw fatalError;
