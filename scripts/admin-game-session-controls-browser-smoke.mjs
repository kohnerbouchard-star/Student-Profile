import { writeFileSync } from "node:fs";
import {
  BASE_URL,
  createQualityHarness,
  GAME_ID,
} from "./admin-quality-smoke-fixture.mjs";

const GAME_CODE = "QUALITY1";
const GAME_NAME = "Quality Game";
const ORIGIN = "http://127.0.0.1:4173";
const LOGOUT_SNAPSHOT_KEY = "econovaria.admin.sidebar-logout-snapshot.v1";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function logoutCorsHeaders() {
  return {
    "access-control-allow-origin": ORIGIN,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "apikey,content-type,x-econovaria-device-id",
    "access-control-allow-methods": "POST,OPTIONS",
    "cache-control": "private, no-store",
  };
}

async function verifyLateSessionMount() {
  const delayed = await createQualityHarness("game-session-late-mount", { transferSession: false });
  const { page, errors, writes } = delayed;
  const status = Promise.withResolvers();
  const bootstrap = Promise.withResolvers();
  const card = page.locator("[data-econovaria-game-session-card]");
  const share = card.getByRole("button", { name: /^Share (?:game code|access)/u });

  try {
    // Model a cold BFF session. Complete compatibility imports before the
    // terminal can start, then hold its read until the original card mounts.
    await page.addInitScript(() => {
      window.addEventListener("econovaria:admin-bootstrap-complete", () => {
        window.compatibilityReadyAt = performance.now();
      }, { once: true });
    });
    await page.route("**/functions/v1/web-session-api/status", async (route) => {
      if (route.request().method() === "GET") await status.promise;
      await route.fallback();
    });
    await page.route("**/functions/v1/web-session-api/proxy/session/bootstrap", async (route) => {
      if (route.request().method() === "GET" && await page.evaluate(() =>
        Boolean(window.Econovaria?.features?.adminOverviewTerminal?.sessionBootstrapPromise)
      )) await bootstrap.promise;
      await route.fallback();
    });

    await page.goto(BASE_URL, { waitUntil: "load" });
    await page.waitForFunction(() => window.compatibilityReadyAt > 0);
    assert(await page.locator(".admin-terminal-left-menu").count() === 0, "Expected a cold Admin shell.");
    status.resolve();
    await share.waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForFunction(() =>
      Boolean(window.Econovaria.features.adminOverviewTerminal.sessionBootstrapPromise)
    );
    const firstMenu = await page.locator(".admin-terminal-left-menu").elementHandle();
    bootstrap.resolve();
    await page.waitForFunction(() => {
      const feature = window.Econovaria.features.adminOverviewTerminal;
      return feature.authState?.state === "ready" && !feature.sessionBootstrapPromise;
    });
    assert(!await firstMenu.evaluate((menu) => menu.isConnected), "Bootstrap did not replace the menu.");

    for (const opening of [1, 2]) {
      if (opening === 2) {
        await share.focus();
        const refreshed = await page.evaluate(async () => {
          const feature = window.Econovaria.features.adminOverviewTerminal;
          const menu = document.querySelector(".admin-terminal-left-menu");
          const result = await feature.loadAdminTerminalPageData("Overview", { force: true });
          return !menu.isConnected && result.requested > 0 && result.okCount === result.requested;
        });
        assert(refreshed, "Overview did not refresh all reads and replace the menu.");
      }
      const observed = {
        opening,
        elapsedMs: await page.evaluate(() => Math.round(performance.now() - window.compatibilityReadyAt)),
        cards: await card.count(),
        visibleCards: await card.filter({ visible: true }).count(),
        visibleShare: await share.filter({ visible: true }).count(),
        visibleCreate: await card.locator("[data-econovaria-create-game]:visible").count(),
        visibleLogout: await card.locator("[data-econovaria-admin-logout]:visible").count(),
      };
      console.log("ADMIN_SHARE_MOUNT " + JSON.stringify(observed));
      assert(observed.cards === 1 && observed.visibleCards === 1 &&
        observed.visibleShare === 1 && observed.visibleCreate === 1 && observed.visibleLogout === 1, "Session controls lost or duplicated.");
      if (opening === 1) await share.click();
      else {
        assert(await share.evaluate((button) => button === document.activeElement), "Refresh lost Share focus.");
        await page.keyboard.press("Enter");
      }
      const panel = page.locator('[data-modal-id="share-game-access"]:visible');
      await panel.waitFor({ state: "visible", timeout: 5_000 });
      assert((await panel.locator(".admin-terminal-share-modal-code strong").textContent()).trim() === GAME_CODE,
        "Share changed the fixture's game code.");
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "hidden", timeout: 5_000 });
    }
    assert(!writes.length, "Opening Share issued an unexpected write.");
    assert(!errors.length, "Delayed session produced browser or request errors.");
  } finally {
    status.resolve();
    bootstrap.resolve();
    await delayed.browser.close();
  }
}

await verifyLateSessionMount();

const harness = await createQualityHarness("game-session-controls");
const { page, errors, dir } = harness;
const requests = [];
const report = {};
let logoutResponseFulfilled = false;

page.on("console", (message) => {
  if (message.type() === "error") errors.push(`console: ${message.text()}`);
});
page.on("request", (request) => requests.push(`${request.method()} ${request.url()}`));

// The real signed-out destination probes same-origin runtime health. This
// browser fixture otherwise uses a static Python server, so model the real
// health contract instead of allowing that expected probe to become a 404.
await page.route("**/api/health", async (route) => {
  const request = route.request();
  assert(request.method() === "GET", `Runtime health used ${request.method()} instead of GET.`);
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "cache-control": "private, no-store" },
    body: JSON.stringify({
      ok: true,
      status: "ready",
      environment: "development",
      projectRef: "runtimefixture123456",
    }),
  });
});

await page.addInitScript(({ gameId, gameCode, snapshotKey }) => {
  sessionStorage.setItem(`econovaria.admin.game-code.v1:${gameId}`, gameCode);
  if (window.__econovariaSidebarLogoutSnapshotInstalled) return;
  window.__econovariaSidebarLogoutSnapshotInstalled = true;
  window.addEventListener("beforeunload", () => {
    try {
      localStorage.setItem(snapshotKey, JSON.stringify({
        session: sessionStorage.getItem("econovaria.admin.auth.v1"),
        selectedGame: sessionStorage.getItem("econovaria.admin.selected-game.v1"),
        csrf: sessionStorage.getItem("econovaria.admin.csrf.v1"),
      }));
    } catch (_) {}
  });
}, { gameId: GAME_ID, gameCode: GAME_CODE, snapshotKey: LOGOUT_SNAPSHOT_KEY });

await page.route("**/functions/v1/web-session-api/logout", async (route) => {
  const request = route.request();
  assert(!request.headers().authorization, "Admin logout exposed a Staff bearer token.");
  if (request.method() === "OPTIONS") {
    await route.fulfill({ status: 204, headers: logoutCorsHeaders(), body: "" });
    return;
  }
  assert(request.method() === "POST", `Admin logout used ${request.method()} instead of POST.`);
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: logoutCorsHeaders(),
    body: JSON.stringify({ ok: true, revoked: true }),
  });
  logoutResponseFulfilled = true;
});

try {
  report.bootstrapCompletion = [];
  for (const mode of ["resolve", "reject", "none"]) {
    const fixture = await page.context().newPage();
    await fixture.setContent('<main id="adminPreview"><aside></aside></main>');
    await fixture.addScriptTag({ url: new URL("./game-session-context.js", BASE_URL).href });
    await fixture.addScriptTag({ url: new URL("./game-session-share-surface.js", BASE_URL).href });
    await fixture.addScriptTag({ url: new URL("./game-session-controls.js", BASE_URL).href });
    report.bootstrapCompletion.push(await fixture.evaluate(async mode => {
      const frame = () => new Promise(requestAnimationFrame);
      const feature = {}; let resolve, reject;
      window.Econovaria = { features: { adminOverviewTerminal: feature } };
      if (mode !== "none") {
        feature.sessionBootstrapPromise = new Promise((yes, no) => { resolve = yes; reject = no; });
        feature.sessionBootstrapPromise.catch(() => {});
      }
      await frame(); await frame(); window.dispatchEvent(new Event("econovaria:admin-bootstrap-complete"));
      await frame(); await frame();
      if (mode !== "none") { document.querySelector("aside").replaceChildren(); mode === "resolve" ? resolve() : reject(new Error("synthetic bootstrap failure")); }
      await frame(); await frame();
      return { mode, cards: document.querySelectorAll("[data-econovaria-game-session-card]").length, shares: document.querySelectorAll("[data-econovaria-share-game]").length };
    }, mode));
    await fixture.close();
  }
  console.log("REF015_BOOTSTRAP_COMPLETION " + JSON.stringify(report.bootstrapCompletion));
  assert(report.bootstrapCompletion.every(result => result.cards === 1 && result.shares === 1), "Bootstrap completion lost or duplicated game controls.");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.evaluate((snapshotKey) => localStorage.removeItem(snapshotKey), LOGOUT_SNAPSHOT_KEY);
  await page.locator("#adminPreview:not([hidden])").waitFor({ state: "visible", timeout: 15_000 });

  const card = page.locator("[data-econovaria-game-session-card]").first();
  await card.waitFor({ state: "visible", timeout: 10_000 });
  const cardState = await card.evaluate((node) => ({
    gameId: node.dataset.gameId,
    gameCode: node.dataset.gameCode,
    name: node.querySelector("[data-econovaria-selected-game-name]")?.textContent?.trim(),
    code: node.querySelector("[data-econovaria-selected-game-code]")?.textContent?.trim(),
    copy: node.querySelector("[data-econovaria-game-target-copy]")?.textContent?.trim(),
    width: node.getBoundingClientRect().width,
    parentWidth: node.parentElement?.getBoundingClientRect().width || 0,
  }));
  assert(cardState.gameId === GAME_ID, `Selected-game card targeted ${cardState.gameId}.`);
  assert(cardState.gameCode === GAME_CODE, `Selected-game card stored ${cardState.gameCode}.`);
  assert(cardState.name === GAME_NAME, `Selected-game card displayed ${cardState.name}.`);
  assert(cardState.code === GAME_CODE, `Selected-game card displayed code ${cardState.code}.`);
  assert(
    cardState.copy?.includes(`Players using ${GAME_CODE} join ${GAME_NAME}`),
    `Selected-game card did not explain the multiplayer target: ${cardState.copy}`,
  );
  assert(cardState.width <= cardState.parentWidth + 1, "Selected-game card overflowed its sidebar host.");

  const shareButton = card.locator("[data-econovaria-share-game]");
  assert(await shareButton.isEnabled(), "Share Game Code button is disabled.");
  await shareButton.click();

  const shareSurface = page.locator('[data-modal-id="share-game-access"]:visible').last();
  await shareSurface.waitFor({ state: "visible", timeout: 5_000 });
  // The existing controls normalize the native Share surface after two frames.
  // Wait for that readiness signal, not for the geometry assertion to pass.
  const shareSurfaceHandle = await shareSurface.elementHandle();
  let shareState;
  try {
    await page.waitForFunction((surface) => {
      if (!surface?.isConnected || surface.hidden) return false;
      const style = getComputedStyle(surface);
      return surface.classList.contains("econovaria-admin-share-game-access") &&
        style.display !== "none" && style.visibility !== "hidden" &&
        surface.getClientRects().length > 0;
    }, shareSurfaceHandle, { timeout: 5_000 });
    shareState = await shareSurfaceHandle.evaluate((surface) => {
      if (!surface.isConnected ||
        !surface.classList.contains("econovaria-admin-share-game-access")) {
        throw new Error("Share surface lost normalization before its snapshot.");
      }
      const dialog = surface.querySelector('[role="dialog"]') || surface;
      const playerLink = dialog.querySelector(
        "input[id*='share-student-link'], input[id*='share-player-link'], [data-econovaria-player-link]",
      );
      const rect = dialog.getBoundingClientRect();
      return {
        context: dialog.querySelector("[data-econovaria-share-game-context]")?.textContent?.trim(),
        code: dialog.querySelector(".admin-terminal-share-modal-code strong")?.textContent?.trim(),
        playerLink: playerLink?.value || "",
        adminLinkVisible: [...dialog.querySelectorAll("input[id*='share-admin-link']")]
          .some((input) => {
            const field = input.closest("label, .admin-terminal-field, .admin-terminal-share-field");
            return field && !field.hidden && getComputedStyle(field).display !== "none";
          }),
        width: rect.width,
        viewportWidth: innerWidth,
        horizontalOverflow: dialog.scrollWidth > dialog.clientWidth + 1,
      };
    });
  } finally {
    await shareSurfaceHandle?.dispose();
  }
  assert(
    shareState.context?.includes(GAME_CODE) && shareState.context?.includes(GAME_NAME),
    `Share panel omitted the selected game context: ${shareState.context}`,
  );
  assert(shareState.code === GAME_CODE, `Share panel displayed ${shareState.code}.`);
  const playerShareUrl = new URL(shareState.playerLink);
  assert(
    playerShareUrl.pathname === "/play",
    `Player link did not target the canonical /play route: ${shareState.playerLink}`,
  );
  assert(
    playerShareUrl.searchParams.get("mode") === "student",
    `Player link did not use the canonical Player-share mode: ${shareState.playerLink}`,
  );
  assert(
    playerShareUrl.searchParams.get("gameCode") === GAME_CODE,
    `Player link did not include the selected code: ${shareState.playerLink}`,
  );
  assert(shareState.adminLinkVisible === false, "Player share panel still exposes the Admin link.");
  assert(
    shareState.width <= Math.min(622, shareState.viewportWidth - 30),
    `Share dialog width is not bounded: ${shareState.width}.`,
  );
  assert(shareState.horizontalOverflow === false, "Share dialog overflows horizontally.");

  await harness.capture("share-game-access");
  await page.keyboard.press("Escape");
  await shareSurface.waitFor({ state: "hidden", timeout: 5_000 }).catch(async () => {
    await shareSurface.waitFor({ state: "detached", timeout: 5_000 });
  });

  report.shareDismissal = [];
  for (const mode of ["close", "Escape", "backdrop"]) {
    await shareButton.waitFor({ state: "visible", timeout: 5_000 });
    const closed = await shareButton.evaluate(async (button, mode) => {
      button.click();
      const surface = [...document.querySelectorAll('[data-modal-id="share-game-access"]')].at(-1);
      if (mode !== "close") {
        window.EconovariaAdminModalLifecycleBridge.reconcile();
        await new Promise((resolve, reject) => {
          let frame = 0;
          const finish = error => {
            clearTimeout(timer); cancelAnimationFrame(frame);
            if (error) reject(error); else resolve();
          };
          const timer = setTimeout(() => finish(new Error("Share modal binding timed out")), 5_000);
          const check = () => {
            if (!surface?.isConnected || [...document.querySelectorAll('[data-modal-id="share-game-access"]')].at(-1) !== surface) return finish(new Error("Share modal detached or replaced before binding"));
            if (surface.dataset.adminModalAccessibilityBound) return finish();
            frame = requestAnimationFrame(check);
          };
          check();
        });
      }
      if (mode === "Escape") surface.querySelector("button").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      else if (mode === "backdrop") surface.click();
      else surface.querySelector("[data-admin-terminal-modal-close]").click();
      return !surface.isConnected || surface.hidden;
    }, mode);
    await page.waitForTimeout(400); // Beyond the owner's two frames +180ms repair window.
    const remaining = await page.locator('[data-modal-id="share-game-access"]:visible').count();
    report.shareDismissal.push({ mode, closed, remaining });
    if (remaining) await page.locator('[data-econovaria-close-share]').click();
  }
  report.shareRepair = [];
  for (const mode of ["fallback", "early-close", "late-native", "late-close", "reopen", "modal-event", "unrelated-close"]) {
    const fixture = await page.context().newPage();
    await fixture.setContent('<button id="open" data-admin-terminal-action="share-current-game">Share</button>');
    await fixture.addScriptTag({ url: new URL("./game-session-context.js", BASE_URL).href });
    await fixture.addScriptTag({ url: new URL("./game-session-share-surface.js", BASE_URL).href });
    await fixture.addScriptTag({ url: new URL("./game-session-controls.js", BASE_URL).href });
    report.shareRepair.push(await fixture.evaluate(async (mode) => {
      const frame = () => new Promise(requestAnimationFrame);
      const open = document.querySelector("#open");
      const native = () => {
        const node = document.createElement("div");
        node.dataset.modalId = "share-game-access";
        node.innerHTML = '<section role="dialog"><button data-admin-terminal-modal-close>Close</button></section>';
        node.querySelector("button").onclick = () => node.remove();
        document.body.append(node);
        return node;
      };
      open.click();
      if (mode === "early-close") native().querySelector("button").click();
      await frame(); await frame(); // Delayed fallback is now pending.
      let surface;
      if (["late-native", "late-close", "reopen"].includes(mode)) surface = native();
      if (["late-close", "reopen"].includes(mode)) surface.querySelector("button").click();
      if (mode === "reopen") open.click();
      if (mode === "modal-event") document.dispatchEvent(new CustomEvent("econovaria:admin-modal-closed", { detail: { modalId: "share-game-access" } }));
      if (mode === "unrelated-close") document.dispatchEvent(new CustomEvent("econovaria:admin-modal-closed", { detail: { modalId: "another-modal" } }));
      await new Promise((resolve) => setTimeout(resolve, 300));
      const surfaces = [...document.querySelectorAll('[data-modal-id="share-game-access"]')];
      const result = { mode, count: surfaces.length, fallback: surfaces.some(n => n.classList.contains("econovaria-admin-share-fallback")) };
      if (result.fallback) {
        document.querySelector('[data-econovaria-close-share]').click();
        await new Promise((resolve) => setTimeout(resolve, 220));
        result.afterFallbackClose = document.querySelectorAll('[data-modal-id="share-game-access"]').length;
        result.openerRestored = document.activeElement === open;
      }
      return result;
    }, mode));
    await fixture.close();
  }
  console.log("REF015_SHARE_REPAIR " + JSON.stringify({ dismissal: report.shareDismissal, repair: report.shareRepair }));
  assert(report.shareDismissal.every(r => r.closed && r.remaining === 0), "Dismissed native Share reopened through stale repair.");
  for (const result of report.shareRepair) {
    const fallback = ["fallback", "reopen", "unrelated-close"].includes(result.mode);
    assert(result.count === (["early-close", "late-close", "modal-event"].includes(result.mode) ? 0 : 1) && result.fallback === fallback, `Share repair lifecycle failed: ${JSON.stringify(result)}`);
    if (fallback) assert(result.afterFallbackClose === 0 && result.openerRestored, `Fallback dismissal failed: ${JSON.stringify(result)}`);
  }

  const logoutButton = card.locator("[data-econovaria-admin-logout]");
  await logoutButton.waitFor({ state: "visible", timeout: 5_000 });
  assert(await logoutButton.isEnabled(), "Admin logout button is disabled.");
  await logoutButton.click({ trial: true, timeout: 5_000 });
  const logoutBox = await logoutButton.boundingBox();
  const logoutHitTarget = await logoutButton.evaluate((button) => ({
    enabled: !button.disabled,
    pointerEvents: getComputedStyle(button).pointerEvents,
  }));
  assert(logoutHitTarget.pointerEvents !== "none", "Admin logout button ignores pointer input.");
  assert(
    logoutBox && logoutBox.width > 60 && logoutBox.height >= 36,
    `Admin logout hit target is too small: ${JSON.stringify(logoutBox)}.`,
  );

  await Promise.all([
    page.waitForURL((url) =>
      url.searchParams.get("mode") === "admin" &&
      url.searchParams.get("reason") === "signed-out",
    { timeout: 10_000 }),
    logoutButton.click(),
  ]);

  const storageState = await page.evaluate((snapshotKey) => {
    try {
      return JSON.parse(localStorage.getItem(snapshotKey) || "null");
    } catch (_) {
      return null;
    }
  }, LOGOUT_SNAPSHOT_KEY);
  assert(
    storageState && storageState.session === null,
    `Admin logout left the session summary before navigation: ${JSON.stringify(storageState)}.`,
  );
  assert(storageState.selectedGame === null, "Admin logout left the selected game before navigation.");
  assert(storageState.csrf === null, "Admin logout left the CSRF token before navigation.");
  assert(
    requests.some((entry) => entry.includes("POST") && entry.includes("/web-session-api/logout")),
    `Admin logout did not issue verified server-mediated revocation: ${JSON.stringify(requests)}`,
  );
  assert(logoutResponseFulfilled, "The mocked sidebar logout response did not complete.");

  Object.assign(report, {
    cardState,
    shareState,
    logoutHitTarget: { ...logoutHitTarget, ...logoutBox, browserTrialPassed: true },
    storageState,
    serverMediatedLogoutObserved: true,
    logoutResponseFulfilled,
    errors: [...errors],
  });
  writeFileSync(`${dir}/report.json`, JSON.stringify(report, null, 2));
  const expectedNavigationAbort = /POST .*\/functions\/v1\/web-session-api\/logout net::ERR_ABORTED/i;
  const remainingErrors = errors.filter((error) =>
    !(logoutResponseFulfilled && expectedNavigationAbort.test(error))
  );
  assert(remainingErrors.length === 0, remainingErrors.join("\n"));

  console.log(JSON.stringify({
    selectedGameTarget: true,
    gameCode: GAME_CODE,
    shareButtonClickable: true,
    sharePanelBounded: true,
    playerLinkTargetsSelectedGame: true,
    adminLinkHidden: true,
    logoutButtonClickable: true,
    verifiedServerMediatedLogoutObserved: true,
    logoutResponseFulfilled: true,
    sessionCleared: true,
  }, null, 2));
} catch (error) {
  report.failure = String(error?.stack || error);
  report.failureState = await page.evaluate(() => {
    const state = node => ({ tag: node.tagName, classes: node.className, hidden: node.hidden, inert: Boolean(node.closest("[inert]")), width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height });
    return {
      ready: document.readyState,
      owner: Boolean(window.EconovariaAdminGameSessionControls),
      lifecycle: typeof window.EconovariaAdminModalLifecycleBridge?.reconcile === "function",
      cards: [...document.querySelectorAll("[data-econovaria-game-session-card]")].slice(0, 4).map(node => ({ ...state(node), shares: node.querySelectorAll("[data-econovaria-share-game]").length, logouts: node.querySelectorAll("[data-econovaria-admin-logout]").length })),
      shares: [...document.querySelectorAll('[data-admin-terminal-share-button], [data-econovaria-share-game], [data-admin-terminal-action="share-current-game"], [data-admin-terminal-action="share-game-code"]')].slice(0, 8).map(state),
      modals: [...document.querySelectorAll("[data-modal-id]")].slice(0, 8).map(node => ({ id: node.dataset.modalId, ...state(node) })),
    };
  }).catch(() => null);
  console.log("REF015_SHARE_FAILURE " + JSON.stringify({ state: report.failureState, dismissal: report.shareDismissal }));
  report.errors = [...errors];
  report.requests = requests;
  await harness.capture("failure").catch(() => {});
  writeFileSync(`${dir}/failure.json`, JSON.stringify(report, null, 2));
  throw error;
} finally {
  await harness.finish(report);
}
