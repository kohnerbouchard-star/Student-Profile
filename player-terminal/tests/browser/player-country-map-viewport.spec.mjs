import { expect, test } from "@playwright/test";

async function mountMap(page, testInfo) {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  await page.route("**/country-map-fixture", (route) => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
      <link rel="stylesheet" href="/css/player-terminal-tokens.css">
      <link rel="stylesheet" href="/css/routes/player-terminal-country-map.css">
      <style>body{background:#020810;color:#ecf3f5;margin:0;padding:12px;font-family:system-ui}
      main{max-width:850px;margin:auto} main:focus{outline:2px solid currentColor}</style>
      <main id="map-test-mount" data-player-terminal-root></main>`,
  }));
  await page.goto("/country-map-fixture");
  await page.evaluate(async () => {
    const { renderWorldCountryMap } = await import("/src/components/world-country-map.js");
    const { installCountryMapViewport } = await import("/src/features/world/country-map-viewport.js");
    const { createResourceFreshnessCoordinator } = await import("/src/api/resource-freshness-coordinator.js");
    const mount = document.getElementById("map-test-mount");
    const listeners = new Set();
    const freshness = createResourceFreshnessCoordinator();
    const terminal = { freshness, subscribeShellRender(listener) { listeners.add(listener); return () => listeners.delete(listener); } };
    const activations = [];
    const countries = [{ id: "eldoran", name: "엘도란 · Eldoran" }, { id: "valerion", name: "Valerion" }];
    const redraw = (rows = countries) => {
      mount.innerHTML = renderWorldCountryMap({ countries: rows, playerCountryId: "eldoran" });
      for (const listener of listeners) listener();
    };
    const controller = installCountryMapViewport({ mount, terminal });
    mount.addEventListener("click", (event) => {
      const country = event.target.closest("[data-player-country]");
      if (country) activations.push(country.dataset.playerCountry);
    });
    window.mapFixture = { redraw, activations, retire: () => { freshness.reset(); redraw(); }, controller };
    redraw();
  });
}

const element = (page) => page.locator("[data-player-country-map-viewport]");
const control = (page, name) => page.getByRole("button", { name, exact: true });
const transform = (page) => element(page).evaluate((node) => ({
  zoom: Number(node.style.getPropertyValue("--player-map-scale")),
  x: Number.parseFloat(node.style.getPropertyValue("--player-map-pan-x")),
  y: Number.parseFloat(node.style.getPropertyValue("--player-map-pan-y")),
}));
const activations = (page) => page.evaluate(() => window.mapFixture.activations);

test("World map viewport keeps keyboard pan and zoom bounded across shell replacement", async ({ page }, testInfo) => {
  await mountMap(page, testInfo);
  const viewport = element(page);
  await expect(control(page, "Zoom out")).toBeDisabled();
  await expect(control(page, "Reset map view")).toBeDisabled();
  expect((await control(page, "Zoom in").boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect(viewport.getByRole("button")).toHaveCount(2);
  await expect(viewport.locator(".player-terminal-country-outline")).toHaveCount(8);
  await expect.poll(() => viewport.locator("img").evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);

  await control(page, "Zoom in").press("Enter");
  await viewport.press("+");
  expect(await transform(page)).toEqual({ zoom: 2, x: 0, y: 0 });
  for (let index = 0; index < 6; index++) await viewport.press("ArrowRight");
  for (let index = 0; index < 6; index++) await viewport.press("ArrowDown");
  expect(await transform(page)).toEqual({ zoom: 2, x: -50, y: -50 });
  await expect(viewport).toBeFocused();

  await page.evaluate(() => window.mapFixture.redraw());
  expect(await transform(page)).toEqual({ zoom: 2, x: -50, y: -50 });
  await expect(viewport).toBeFocused();
  await expect(page.getByLabel("Map zoom", { exact: true })).toHaveText("200%");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath("world-map-zoom-and-pan.png"), animations: "disabled", scale: "css" });

  await control(page, "Reset map view").press("Enter");
  expect(await transform(page)).toEqual({ zoom: 1, x: 0, y: 0 });
  await viewport.press("+");
  await page.evaluate(() => window.mapFixture.retire());
  expect(await transform(page)).toEqual({ zoom: 1, x: 0, y: 0 });
  await expect(control(page, "Zoom out")).toBeDisabled();
});

test("World map drag avoids country activation and keeps authorized hits and a static fallback", async ({ page, browserName }, testInfo) => {
  await mountMap(page, testInfo);
  const viewport = element(page);
  const mobile = testInfo.project.name.includes("mobile");
  const activate = (locator) => mobile ? locator.tap() : locator.click();
  await activate(control(page, "Zoom in"));
  const region = viewport.locator('[data-player-country="eldoran"]');
  const point = await region.locator(".player-terminal-country-marker").evaluate((node) => {
    const b = node.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  if (browserName === "chromium" && mobile) {
    const device = await page.context().newCDPSession(page);
    await device.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await device.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: point.x + 24, y: point.y + 16 }] });
    await device.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await device.detach();
  } else {
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x + 24, point.y + 16, { steps: 4 });
    await page.mouse.up();
  }
  await expect.poll(async () => (await transform(page)).x).toBeGreaterThan(0);
  expect(await activations(page)).toEqual([]);
  await activate(control(page, "Reset map view"));
  await page.screenshot({ path: testInfo.outputPath("world-map-authorized.png"), animations: "disabled", scale: "css" });
  const mark = await region.locator(".player-terminal-country-marker").evaluate((node) => {
    const b = node.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("[data-player-country]")?.dataset.playerCountry, mark)).toBe("eldoran");
  if (mobile) await page.touchscreen.tap(mark.x, mark.y);
  else await page.mouse.click(mark.x, mark.y);
  await expect.poll(() => activations(page)).toEqual(["eldoran"]);

  await page.evaluate(() => window.mapFixture.redraw([{ id: "ELD", name: "Eldoran" }]));
  const staticMap = page.locator('[data-player-country-map="world"]');
  await expect(staticMap.getByText("Country details are unavailable on this map.")).toBeVisible();
  await expect(staticMap.locator("img")).toBeVisible();
  await expect(staticMap.getByRole("button")).toHaveCount(0);
  await expect(staticMap.locator("[data-player-country]")).toHaveCount(0);
});
