import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import {
  ADMIN_V2_FIXTURE_GAME_ID,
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

async function mount(viewport) {
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  await page.context().addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
    localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
  }, createAdminV2FixtureSession("ready"));
  await page.goto(`${fixture.origin}/admin/v2.html?fixture=ready&game=${ADMIN_V2_FIXTURE_GAME_ID}#players`);
  await page.getByRole("heading", { name: "Players", exact: true }).waitFor();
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
} finally {
  await browser?.close();
  await fixture.close();
}
