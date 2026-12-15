import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium, webkit } from "playwright";
import {
  ADMIN_V2_FIXTURE_GAME_ID,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const output = process.env.ADMIN_V2_RESPONSIVE_NAVIGATION_EVIDENCE_DIR;
const fixture = await startAdminV2FixtureServer();
let browser;
const navigation = ".admin-shell__navigation";
const main = ".admin-shell__main";
const toggle = "[data-admin-navigation-toggle]";

async function mount(viewport, route = "players", engine = browser, roster) {
  const page = await engine.newPage({ viewport, reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  await page.context().addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
    localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
  }, createAdminV2FixtureSession("ready"));
  if (roster) await page.route(`**/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/players`, (handler) => {
    assert.equal(handler.request().method(), "GET");
    return handler.fulfill({ json: { data: { players: roster } } });
  });
  await page.goto(`${fixture.origin}/admin/v2.html?fixture=ready&game=${ADMIN_V2_FIXTURE_GAME_ID}#${route}`);
  await page.locator(main).getByRole("heading", { name: route === "overview" ? "Overview" : "Players", exact: true }).waitFor();
  return page;
}

async function checkTabletFreshness(engine, route) {
  const players = route === "players";
  const roster = players ? Array.from({ length: 32 }, (_, i) => ({
    id: `40000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    displayName: i ? `Player ${i}` : "Workshop Alpha", status: "active", countryName: "Northreach",
  })) : undefined;
  const page = await mount({ width: 820, height: 1180 }, route, engine, roster);
  try {
    const badge = page.locator('.admin-freshness[data-state="ready"]');
    const summary = page.getByRole("region", { name: players ? "Players summary" : "Overview metrics" });
    const metric = summary.getByRole("article").filter({
      has: page.getByText(players ? "Active" : "Present", { exact: true }),
    });
    await badge.waitFor();
    const refresh = players ? badge.getByRole("button", { name: "Refresh", exact: true })
      : page.getByRole("button", { name: "Refresh overview" });
    assert.equal(await refresh.isEnabled(), true);
    const reachable = () => refresh.evaluate((node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    });
    assert.equal(await reachable(), true);
    if (players) {
      assert.equal(await metric.locator("output").innerText(), "32");
      await page.getByLabel("Search Players").fill(roster[0].displayName);
      const view = page.getByRole("button", { name: "View", exact: true });
      await view.focus();
      await view.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.keyboard.press("Enter");
      const drawer = page.getByRole("dialog", { name: roster[0].displayName, exact: true });
      await drawer.waitFor();
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      assert.equal(await view.evaluate((el) => document.activeElement === el), true);
    } else {
      await metric.evaluate((node) => node.scrollIntoView({ block: "start", behavior: "instant" }));
    }
    const status = await badge.boundingBox();
    const card = await metric.boundingBox();
    const scrolled = await page.locator(main).evaluate((node) => node.scrollTop);
    const name = `${engine.browserType().name()}-${route}-820`;
    if (output && engine === browser) await page.screenshot({ path: path.join(output, `${name}.png`) });
    assert.ok(scrolled > 0 && card.y >= 0 && card.y + card.height <= 1180, `Expected a visible metric after scrolling ${name}`);
    assert.ok(status.y + status.height <= card.y, `Freshness covers ${name}: ${JSON.stringify({ status, card })}`);
    await page.locator(main).evaluate((node) => node.scrollTo({ top: 0, behavior: "instant" }));
    assert.equal(await reachable(), true, "Refresh must remain available at the page header");
    await requireNoOverflow(page);
    process.stdout.write(`${name} after scrolling ${scrolled}px: ${JSON.stringify({ status, card })}\n`);
  } finally { await page.close(); }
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

try {
  browser = await chromium.launch();
  if (output) await mkdir(output, { recursive: true });
  if (process.argv.includes("--with-webkit-freshness")) {
    const extra = await webkit.launch();
    try { for (const route of ["overview", "players"]) await checkTabletFreshness(extra, route); }
    finally { await extra.close(); }
  }
  for (const route of ["overview", "players"]) await checkTabletFreshness(browser, route);
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 683, height: 384 }]) {
    const page = await mount(viewport);
    const skip = page.getByRole("link", { name: "Skip to main content" });
    await requireRail(page, { open: false });
    await skip.focus();
    await page.keyboard.press("Tab");
    await requireFocus(page, toggle);

    await page.keyboard.press("Enter");
    await requireRail(page, { open: true });
    await requireFocus(page, `${navigation} a[data-route]`);
    await page.keyboard.press("Escape");
    await requireRail(page, { open: false });
    await requireFocus(page, toggle);

    // Exercise the rail's End handler in the frame between opening and
    // default focus. A deferred callback must not undo that navigation.
    const routeAfterOpen = await page.evaluate(async ({ navigation, toggle }) => {
      document.querySelector(toggle).click();
      document.querySelector(navigation + " a[data-route]").dispatchEvent(
        new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }),
      );
      await new Promise((resolve) => requestAnimationFrame(resolve));
      return document.activeElement.dataset.route;
    }, { navigation, toggle });
    assert.equal(routeAfterOpen, "logs", "Opening focus must preserve the newer selection");
    await page.keyboard.press("Escape");
    await requireFocus(page, toggle);

    await page.keyboard.press("Enter");
    await page.locator(`${navigation} a[data-route="contracts"]`).press("Enter");
    await page.waitForURL((url) => url.hash === "#contracts");
    await requireRail(page, { open: false });
    await requireFocus(page, main);

    await skip.press("Enter");
    assert.equal(new URL(page.url()).hash, "#contracts");
    await requireFocus(page, main);

    await page.locator(toggle).press("Enter");
    await page.locator(`${navigation} a[data-route="overview"]`).press("Shift+Tab");
    await requireRail(page, { open: false });
    await requireFocus(page, ".admin-shell__skip-link");

    await page.locator(toggle).press("Enter");
    await requireRail(page, { open: true });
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
  await page.locator(`${navigation} a[data-route="overview"]`).press("End");
  await requireFocus(page, `${navigation} a[data-route="logs"]`);
  await page.setViewportSize({ width: 760, height: 540 });
  await requireRail(page, { open: false });
  await requireFocus(page, toggle);
  await page.keyboard.press("Enter");
  await requireRail(page, { open: true });
  await requireFocus(page, `${navigation} a[data-route]`);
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
} finally {
  await browser?.close();
  await fixture.close();
}
