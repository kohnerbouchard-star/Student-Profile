import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import {
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_FIXTURE_LONG_GAME_NAME,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const output = process.env.ADMIN_V2_RESPONSIVE_NAVIGATION_EVIDENCE_DIR;
const fixture = await startAdminV2FixtureServer();
let browser;
const navigation = ".admin-shell__navigation";
const overviewLink = `${navigation} a[data-route="overview"]`;
const main = ".admin-shell__main";
const toggle = "[data-admin-navigation-toggle]";
const finderButton = ".admin-navigation__finder";
const nativeRoutes = [
  "overview", "players", "attendance", "market", "banking", "loans", "contracts", "business",
  "crafting", "store", "marketplace", "inventory", "world-management", "news-events",
  "messages", "progression", "settings", "logs",
];

async function mount(viewport, route = "players", { textScale = 100, omitPermission } = {}) {
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  await page.context().addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
  const session = createAdminV2FixtureSession("ready");
  if (omitPermission) {
    session.permissions = session.permissions.filter((permission) => permission !== omitPermission);
    await page.route("**/functions/v1/web-session-api/proxy/session/bootstrap", async (intercept) => {
      assert.equal(intercept.request().method(), "GET");
      await intercept.fulfill({ json: { data: {
        admin: session.user, activeGame: session.activeGameSessions[0], games: session.activeGameSessions,
        permissions: session.permissions, roles: session.roles, adminRole: session.adminRole,
      }, error: null, meta: { requestId: "workspace-finder-bootstrap" } } });
    });
  }
  if (textScale === 200) {
    await page.route("**/admin/v2/styles/shell-ux.css", async (intercept) => {
      const response = await intercept.fetch();
      await intercept.fulfill({ response, body: `${await response.text()}\nhtml { font-size: 200%; }` });
    });
  }
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
    localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
  }, session);
  await page.goto(`${fixture.origin}/admin/v2.html?fixture=ready&game=${ADMIN_V2_FIXTURE_GAME_ID}#${route}`);
  await page.locator(main).getByRole("heading", { name: route === "overview" ? "Overview" : "Players", exact: true }).waitFor();
  return page;
}

async function requireRail(page, { open, mobile = true }) {
  await page.waitForFunction(({ navigation, open, mobile }) => {
    const rail = document.querySelector(navigation);
    const rect = rail.getBoundingClientRect();
    const visible = rect.right > 0 && rect.left < innerWidth;
    return rail.inert === (mobile && !open)
      && visible === (!mobile || open)
      && document.querySelector(".admin-shell__navigation-backdrop").hidden === !open;
  }, { navigation, open, mobile });
}

async function requireFocus(page, selector) {
  await page.waitForFunction((selector) => {
    const { right, bottom, left, top } = document.activeElement.getBoundingClientRect();
    return document.activeElement.matches(selector)
      && right > 0 && bottom > 0 && left < innerWidth && top < innerHeight;
  }, selector);
}

async function openRailFromToggle(page) {
  await page.keyboard.press("Enter");
  await requireRail(page, { open: true });
  // Opening schedules its first link focus on the next frame.
  await requireFocus(page, overviewLink);
}

async function requireNoOverflow(page) {
  assert.equal(await page.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth
    && document.body.scrollWidth <= document.documentElement.clientWidth
  ), true);
}

async function checkEnlargedOverview(viewport) {
  const page = await mount(viewport, "overview");
  const mobile = viewport.width <= 760;
  const previous = await page.locator(".admin-topbar__title").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await page.waitForFunction((size) =>
    parseFloat(getComputedStyle(document.querySelector(".admin-topbar__title")).fontSize) >= size * 1.99, previous);
  await page.evaluate(() => document.fonts.ready);
  await requireRail(page, { open: false, mobile });
  const button = page.locator(toggle);
  await button.focus();
  for (const name of ["share", "notification", "identity"]) {
    await page.keyboard.press("Tab");
    await requireFocus(page, `.admin-topbar__${name}`);
  }
  await page.getByRole("searchbox", { name: "Filter leaderboard" }).evaluate((field) =>
    field.scrollIntoView({ block: "center", behavior: "instant" }));
  assert.equal(await page.locator(".admin-topbar").evaluate((bar) => {
    const title = bar.querySelector(".admin-topbar__title");
    const buttons = [...bar.querySelectorAll("button")];
    return bar.getBoundingClientRect().top >= 0 && title.clientWidth >= title.scrollWidth && bar.scrollWidth <= bar.clientWidth
      && buttons.every((control) => {
        const rect = control.getBoundingClientRect();
        return rect.width >= 44 && rect.height >= 44 && rect.left >= 0 && rect.right <= innerWidth
          && control.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      });
  }), true, `Overview title and actions must fit at 200% text, ${viewport.width}px`);
  const leaderboard = page.locator(".admin-data-table--wrap-records");
  const tableScroll = leaderboard.locator(".admin-data-table__scroll");
  assert.equal(await tableScroll.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true);
  const rows = leaderboard.locator("tbody tr");
  assert.equal(await rows.count(), 2);
  assert.equal(await rows.first().locator(".admin-data-table__record-value").count(), 4);
  const sort = leaderboard.getByRole("button", { name: /^Sort by Player/ });
  await sort.press("Enter");
  assert.equal(await sort.evaluate((el) => el === document.activeElement), true);
  assert.equal(await sort.getAttribute("aria-label"), "Sort by Player, descending");
  if (output) await page.screenshot({ path: path.join(output, `overview-shell-200-${viewport.width}.png`) });
  if (mobile) {
    await button.press("Enter");
    await requireRail(page, { open: true });
    await requireFocus(page, `${navigation} a[data-route]`);
  }
  assert.equal(await page.locator(".admin-navigation__scroller").evaluate((scroller) =>
    scroller.scrollWidth <= scroller.clientWidth + 1
      && [...scroller.querySelectorAll("a[data-route]")].every((link) =>
        link.offsetHeight <= scroller.clientHeight && link.scrollWidth <= link.clientWidth + 1)
  ), true, `Each navigation label and badge must fit at 200% text, ${viewport.width}px`);
  await page.locator(`${navigation} a[data-route="overview"]`).press("End");
  await requireFocus(page, `${navigation} a[data-route="logs"]`);
  if (mobile) {
    await page.keyboard.press("Escape");
    await requireFocus(page, toggle);
  } else {
    await button.press("Enter");
    assert.equal(await button.getAttribute("aria-expanded"), "false");
    await button.press("Enter");
    assert.equal(await button.getAttribute("aria-expanded"), "true");
  }
  await requireNoOverflow(page);
  await page.close();
  process.stdout.write(`Overview shell passed at 200% text, ${viewport.width}×${viewport.height}.\n`);
}

async function openFinder(page, mobile = false) {
  if (mobile) {
    await page.locator(toggle).focus();
    await openRailFromToggle(page);
  }
  const button = page.locator(finderButton);
  await button.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Find a workspace", exact: true });
  await drawer.waitFor();
  const search = drawer.getByRole("searchbox", { name: "Search workspaces", exact: true });
  assert.equal(await search.evaluate((node) => node === document.activeElement), true);
  return { drawer, search };
}

async function checkFinder(viewport, textScale) {
  const page = await mount(viewport, "players", { textScale });
  const mobile = viewport.width <= 760;
  try {
    const { drawer, search } = await openFinder(page, mobile);
    const results = drawer.getByRole("navigation", { name: "Matching workspaces" });
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), `${16 * textScale / 100}px`);
    assert.equal(await drawer.locator(".admin-dialog__description").textContent(), ADMIN_V2_FIXTURE_LONG_GAME_NAME);
    assert.equal(await results.getByRole("link", { name: "Players", exact: true }).getAttribute("aria-current"), "page");
    assert.deepEqual(await results.getByRole("link").evaluateAll((links) => links.map((link) => link.hash.slice(1))), nativeRoutes);
    await search.fill("ＦＩＮＡＮＣＥ market");
    const market = results.getByRole("link", { name: "Market Monitor", exact: true });
    assert.equal(await results.getByRole("link").count(), 1);
    assert.equal(await market.getAttribute("href"), "#market");
    assert.deepEqual(await market.evaluate((link) => [new URL(link.href).searchParams.get("game"), link.hash]), [ADMIN_V2_FIXTURE_GAME_ID, "#market"]);
    await search.press("ArrowDown");
    assert.equal(await market.evaluate((node) => node === document.activeElement), true);
    const fits = await drawer.evaluate(async (panel) => {
      await Promise.allSettled(panel.getAnimations().map(({ finished }) => finished));
      return [...panel.querySelectorAll(".admin-dialog__header, .admin-dialog__body, .admin-workspace-finder__link")].every(
        (node) => node.scrollWidth <= node.clientWidth + 1,
      );
    });
    assert.equal(fits, true);
    await requireNoOverflow(page);
    if (viewport.width === 390 && textScale === 100) {
      await drawer.getByText("Keyboard help", { exact: true }).press("Enter");
      await drawer.getByText(/Down Arrow moves from search/).waitFor();
      await market.focus();
    }
    if (output && (textScale === 100 || viewport.width === 390)) {
      await page.screenshot({ path: path.join(output, `workspace-finder-${viewport.width}-${textScale}.png`), animations: "disabled" });
    }
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    await requireFocus(page, finderButton);

    await page.locator(finderButton).press("Enter");
    assert.equal(await search.inputValue(), "");
    await search.fill("no matching workspace");
    await drawer.getByRole("status").getByText("No workspaces match your search.").waitFor();
    assert.equal(await results.getByRole("link").count(), 0);
    await search.fill("market monitor");
    await search.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.hash === "#market");
    await page.locator('.admin-route-boundary[data-route="market"][data-mode="source"]').waitFor();
    await drawer.waitFor({ state: "hidden" });
    await requireFocus(page, main);
    await requireRail(page, { open: false, mobile });
    await page.goBack();
    await page.locator('.admin-route-boundary[data-route="players"][data-mode="source"]').waitFor();
    assert.equal(new URL(page.url()).searchParams.get("game"), ADMIN_V2_FIXTURE_GAME_ID);
    await page.goForward();
    await page.locator('.admin-route-boundary[data-route="market"][data-mode="source"]').waitFor();
    process.stdout.write(`Workspace finder passed at ${viewport.width}px and ${textScale}% text.\n`);
  } finally {
    await page.close();
  }
}

async function checkAllWorkspaceRoutes() {
  const page = await mount({ width: 1280, height: 800 });
  const gameParam = new URL(page.url()).search;
  try {
    await page.locator(toggle).press("Enter");
    assert.equal(await page.locator(toggle).getAttribute("aria-expanded"), "false");
    for (const id of nativeRoutes) {
      const { drawer } = await openFinder(page);
      await drawer.locator(`a[href="#${id}"]`).press("Enter");
      await page.waitForURL((url) => url.hash === `#${id}`);
      await page.locator(`.admin-route-boundary[data-route="${id}"][data-mode="source"]`).waitFor();
      assert.equal(new URL(page.url()).search, gameParam);
      if (id === "settings") await page.getByLabel("Present reward", { exact: true }).fill("6.25");
    }
    const { drawer } = await openFinder(page);
    await drawer.getByRole("link", { name: "Settings", exact: true }).press("Enter");
    await page.locator('.admin-route-boundary[data-route="settings"][data-mode="source"]').waitFor();
    assert.equal(await page.getByLabel("Present reward", { exact: true }).inputValue(), "6.25");
  } finally {
    await page.close();
  }
  process.stdout.write("All 18 Admin workspaces mounted through the collapsed rail finder and the Settings draft survived return.\n");
}

async function checkRestrictedWorkspace() {
  const page = await mount({ width: 1280, height: 800 }, "players", { omitPermission: "audit.read" });
  const logReads = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/logs")) logReads.push(request.url());
  });
  try {
    const { drawer, search } = await openFinder(page);
    const results = drawer.getByRole("navigation", { name: "Matching workspaces" });
    assert.equal(await results.getByRole("link").count(), 17);
    await search.fill("logs");
    assert.equal(await results.getByRole("link").count(), 0);
    await page.keyboard.press("Escape");
    await page.goto(new URL("#logs", page.url()).href);
    await page.getByText("Logs access restricted", { exact: true }).waitFor();
    assert.deepEqual(logReads, []);
    await page.goto(new URL("#not-an-admin-workspace", page.url()).href);
    await page.locator('.admin-route-boundary[data-route="overview"][data-mode="source"]').waitFor();
    await page.getByRole("status").filter({ hasText: "That link doesn’t match a workspace." }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("game"), ADMIN_V2_FIXTURE_GAME_ID);
  } finally {
    await page.close();
  }
  process.stdout.write("Denied deep link and invalid route fallback passed.\n");
}

try {
  browser = await chromium.launch();
  if (output) await mkdir(output, { recursive: true });
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 683, height: 384 }]) {
    const page = await mount(viewport);
    const skip = page.getByRole("link", { name: "Skip to main content" });
    await requireRail(page, { open: false });
    await skip.focus();
    await page.keyboard.press("Tab");
    await requireFocus(page, toggle);

    await openRailFromToggle(page);
    await page.keyboard.press("Escape");
    await requireRail(page, { open: false });
    await requireFocus(page, toggle);

    await openRailFromToggle(page);
    await page.locator(`${navigation} a[data-route="contracts"]`).press("Enter");
    await page.waitForURL((url) => url.hash === "#contracts");
    await requireRail(page, { open: false });
    await requireFocus(page, main);

    await skip.press("Enter");
    assert.equal(new URL(page.url()).hash, "#contracts");
    await requireFocus(page, main);

    await page.locator(toggle).focus();
    await openRailFromToggle(page);
    await page.keyboard.press("Shift+Tab");
    await requireFocus(page, finderButton);
    await page.keyboard.press("Shift+Tab");
    await requireRail(page, { open: false });
    await requireFocus(page, ".admin-shell__skip-link");

    await page.locator(toggle).focus();
    await openRailFromToggle(page);
    await requireNoOverflow(page);
    if (output) {
      await page.screenshot({ path: path.join(output, `admin-expand-${viewport.width}x${viewport.height}.png`), animations: "disabled" });
    }
    await page.mouse.click(viewport.width - 5, viewport.height - 5);
    await requireRail(page, { open: false });
    await requireFocus(page, toggle);
    await requireNoOverflow(page);
    await page.close();
    process.stdout.write(`Admin rail and skip passed at ${viewport.width}×${viewport.height}.\n`);
  }

  const page = await mount({ width: 1024, height: 540 });
  await requireRail(page, { open: false, mobile: false });
  await page.locator(overviewLink).press("End");
  await requireFocus(page, `${navigation} a[data-route="logs"]`);
  await page.setViewportSize({ width: 760, height: 540 });
  await requireRail(page, { open: false });
  await requireFocus(page, toggle);
  await openRailFromToggle(page);
  await page.setViewportSize({ width: 761, height: 540 });
  await requireRail(page, { open: false, mobile: false });
  await requireFocus(page, `${navigation} a[data-route]`);
  await page.getByRole("link", { name: "Skip to main content" }).press("Enter");
  assert.equal(new URL(page.url()).hash, "#players");
  await requireFocus(page, main);
  await requireNoOverflow(page);
  await page.close();
  process.stdout.write("Admin rail passed the short desktop and breakpoint focus checks.\n");

  for (const [width, height] of [[320, 568], [390, 844], [683, 384], [768, 1024], [1024, 540], [1366, 768]]) {
    await checkEnlargedOverview({ width, height });
  }
  for (const width of [360, 390, 768, 1440]) {
    for (const textScale of [100, 200]) {
      await checkFinder({ width, height: width < 768 ? 844 : 960 }, textScale);
    }
  }
  await checkAllWorkspaceRoutes();
  await checkRestrictedWorkspace();
} finally {
  await browser?.close();
  await fixture.close();
}
