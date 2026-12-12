import { expect, test } from "@playwright/test";
import { openConnectedDepartureFixture } from "../fixtures/world-departure-browser.mjs";

const eldoran = { countryCode: "ELDORAN", countryName: "Eldoran", capitalName: "Eldor City", isPlayerCountry: true,
  economy: { realGdpIndex: 104.4, gdpGrowthRate: 0.021, inflationRate: 0.018, unemploymentRate: 0.034, interestRate: 0.03 } };
const northreach = { countryCode: "NORTHREACH", countryName: "Northreach", capitalName: "Northport" };
const worldMap = (page) => page.locator('[data-player-country-map="world"]');
const country = (map, name) => map.getByRole("button", { name: `Open ${name} intelligence`, exact: true });
const form = (page) => page.locator('[data-world-form="travelQuote"]');
const getScroll = (page) => page.evaluate(() => ({ page: scrollY, main: document.querySelector("#player-main-content").scrollTop }));
const getPan = (viewport) => viewport.evaluate((element) => element.style.getPropertyValue("--player-map-pan-x"));

test.beforeEach(async ({ page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
});

test("World inspection preserves the map, travel draft, reading position, and exact keyboard opener", async ({ page, baseURL }, testInfo) => {
  const state = await openConnectedDepartureFixture(page, baseURL, { countries: [eldoran, northreach] });
  const map = worldMap(page);
  const destination = form(page).getByRole("combobox", { name: "Destination" });
  const selectedDestination = form(page).locator("[data-world-destination-selection]");
  const destinationCaption = `${state.destinationName} · Normal`;
  const modes = form(page).getByRole("checkbox");
  const locations = page.locator('[data-world-disclosure="locations"]');
  const routes = page.locator('[data-world-disclosure="routes"]');
  await expect(destination).toBeEnabled();
  await expect(selectedDestination).toBeHidden();
  await destination.focus();
  const originalControl = await destination.elementHandle();
  await destination.selectOption("loc_finish");
  await expect(selectedDestination).toHaveText(destinationCaption);
  await expect(destination).toBeFocused();
  await destination.selectOption("");
  await expect(selectedDestination).toBeHidden();
  await expect(selectedDestination).toHaveText("");
  await destination.selectOption("loc_finish");
  await expect(destination).toBeFocused();
  expect(await destination.evaluate((control, original) => control === original, originalControl)).toBe(true);
  for (const mode of await modes.all()) await mode.uncheck();
  await locations.locator("summary").press("Enter");
  await routes.locator("summary").press("Enter");
  const expectDraft = async () => {
    await expect(destination).toHaveValue("loc_finish");
    await expect(selectedDestination).toHaveText(destinationCaption);
    await expect(form(page).locator('input[name="allowedModes"]:checked')).toHaveCount(0);
    await expect(locations).toHaveAttribute("open", "");
    await expect(routes).toHaveAttribute("open", "");
  };
  await expectDraft();

  const zoom = map.getByLabel("Map zoom");
  const viewport = map.getByRole("group", { name: "Map viewport" });
  await map.getByRole("button", { name: "Zoom in" }).press("Enter");
  await expect(zoom).toHaveText("150%");
  await viewport.press("ArrowLeft");
  await expect.poll(() => getPan(viewport)).not.toBe("0%");
  const opener = country(map, "Northreach");
  await expect(country(map, "Eldoran")).toHaveClass(/is-home-country/);
  await opener.evaluate((element) => {
    element.closest("[data-player-country-map-viewport]").scrollIntoView({ block: "center", behavior: "instant" });
    element.focus({ preventScroll: true });
  });
  await expect(opener).toBeFocused();
  await expect(viewport).toBeInViewport();
  const position = await getScroll(page);
  expect(position.page + position.main).toBeGreaterThan(0);
  const pan = await getPan(viewport);

  await page.keyboard.press("Enter");
  const inspector = page.getByRole("dialog", { name: "Northreach" });
  await expect(inspector).toBeInViewport();
  await expect(inspector.getByText("Northport")).toBeVisible();
  await expect(inspector.getByText("Current economy details are unavailable.")).toBeVisible();
  await expect(inspector.getByText("Related news is unavailable here.")).toBeVisible();
  await expect(inspector.getByRole("button", { name: "Open intelligence" })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("country-inspection.png"), scale: "css" });
  await page.keyboard.press("Escape");
  await expect(inspector).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect.poll(() => getScroll(page)).toEqual(position);
  await expect(zoom).toHaveText("150%");
  await expect.poll(() => getPan(viewport)).toBe(pan);
  await expectDraft();
  await page.screenshot({ path: testInfo.outputPath("world-map-return.png"), scale: "css" });

  const beforeRefresh = state.reads;
  const refresh = page.getByRole("button", { name: "Refresh", exact: true });
  await refresh.press("Enter");
  await expect(page.getByText("World refreshed.")).toBeVisible();
  expect(state.reads).toBeGreaterThan(beforeRefresh);
  await expect(zoom).toHaveText("150%");
  await expect.poll(() => getPan(viewport)).toBe(pan);
  await expectDraft();
  const fit = await selectedDestination.evaluate((text) => {
    const panel = text.closest(".player-world-map-panel");
    const caption = text.getBoundingClientRect();
    const lines = document.createRange();
    lines.selectNodeContents(text);
    return {
      panel: panel.scrollWidth - panel.clientWidth,
      overhang: Math.max(...Array.from(lines.getClientRects(), line => Math.max(line.right - caption.right, caption.left - line.left))),
      lines: lines.getClientRects().length,
    };
  });
  expect(fit.panel).toBeLessThanOrEqual(1);
  expect(fit.overhang).toBeLessThanOrEqual(1);
  expect(fit.lines).toBeGreaterThan(1);
  state.result = () => ({ json: { ok: true, context: {
    ...state.missing,
    world: { ...state.missing.world, locations: state.missing.world.locations.map((row) =>
      row.publicLocationId === "loc_finish" ? { ...row, availability: "closed" } : row) },
  } } });
  await refresh.press("Enter");
  await expect(destination).toHaveValue("");
  await expect(selectedDestination).toBeHidden();
  await expect(selectedDestination).toHaveText("");
  await expect(zoom).toHaveText("150%");
  await expect.poll(() => getPan(viewport)).toBe(pan);
  expect(state.writes).toEqual([]);
});

test("World offers only readable countries and supports the map when travel is unavailable", async ({ page, baseURL }, testInfo) => {
  const state = await openConnectedDepartureFixture(page, baseURL, { countries: [eldoran], travelUnavailable: true });
  const map = worldMap(page);
  const opener = country(map, "Eldoran");
  await expect(page.getByText("Country data only")).toBeVisible();
  await expect(page.getByText("1 country", { exact: true })).toBeVisible();
  await expect(map.getByRole("group", { name: "Interactive country map" }).getByRole("button")).toHaveCount(1);
  await expect(country(map, "Northreach")).toHaveCount(0);
  await expect(form(page)).toHaveCount(0);
  const regionCenter = opener.locator(".player-terminal-country-marker");
  let center;
  await expect.poll(async () => {
    try {
      await regionCenter.scrollIntoViewIfNeeded();
      center = await regionCenter.evaluate((node) => {
        const { left, top, width, height } = node.getBoundingClientRect();
        const x = left + width / 2;
        const y = top + height / 2;
        return document.elementFromPoint(x, y)?.closest("[data-player-country]")?.dataset.playerCountry === "eldoran"
          ? { x, y } : null;
      });
      return center;
    } catch (error) {
      if (error instanceof Error && error.message.includes("Element is not attached to the DOM")) return null;
      throw error;
    }
  }).not.toBeNull();
  if (testInfo.project.name.includes("mobile")) await page.touchscreen.tap(center.x, center.y);
  else await page.mouse.click(center.x, center.y);
  const inspector = page.getByRole("dialog", { name: "Eldoran" });
  await expect(inspector.getByText("Eldor City")).toBeVisible();
  await expect(inspector.getByText("Real GDP index", { exact: true })).toBeVisible();
  await expect(inspector.getByText("104.4000", { exact: true })).toBeVisible();
  await inspector.getByRole("button", { name: "Close", exact: true }).first().click();
  await expect(inspector).toHaveCount(0);
  await expect(opener).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath("countries-while-travel-unavailable.png"), scale: "css" });
  expect(state.writes).toEqual([]);
});
