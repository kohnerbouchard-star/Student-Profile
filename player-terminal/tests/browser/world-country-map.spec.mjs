import { expect, test } from "@playwright/test";
import { openWorldMapFixture } from "../fixtures/world-map-browser.mjs";

const eldoran = {
  countryCode: "ELDORAN", countryName: "Eldoran", capitalName: "Eldor City", isPlayerCountry: true,
  economy: { realGdpIndex: 104.4, gdpGrowthRate: 0.021, inflationRate: 0.018, unemploymentRate: 0.034, interestRate: 0.03 },
};
const northreach = { countryCode: "NORTHREACH", countryName: "Northreach", capitalName: "Northport" };

test("World preserves map position, destination, and reviewed trip terms", async ({ page, baseURL }, testInfo) => {
  const fixture = await openWorldMapFixture(page, baseURL, { countries: [eldoran, northreach] });
  const map = page.locator('[data-player-country-map="world"]');
  const form = page.locator('[data-world-form="travelQuote"]');
  const destination = form.getByRole("combobox", { name: "Destination" });
  await destination.selectOption("loc_finish");
  await expect(form.locator("[data-world-destination-selection]")).toContainText(fixture.destinationName);
  await form.getByRole("checkbox", { name: "Air" }).uncheck();
  const routes = page.locator('[data-world-disclosure="routes"]');
  await routes.locator("summary").press("Enter");
  await map.getByRole("button", { name: "Zoom in" }).press("Enter");
  const viewport = map.getByRole("group", { name: "Map viewport" });
  await viewport.press("ArrowLeft");
  const opener = map.getByRole("button", { name: "Open Northreach details" });
  await opener.focus();
  const pan = await viewport.evaluate((node) => node.style.getPropertyValue("--player-map-pan-x"));
  expect(pan).not.toBe("0%");
  await page.keyboard.press("Enter");
  const inspector = page.getByRole("dialog", { name: "Northreach" });
  await expect(inspector.getByText("Northport")).toBeVisible();
  await expect(inspector.getByLabel("Close", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(inspector).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(map.getByLabel("Map zoom")).toHaveText("150%");
  expect(await viewport.evaluate((node) => node.style.getPropertyValue("--player-map-pan-x"))).toBe(pan);
  await expect(destination).toHaveValue("loc_finish");
  await expect(form.getByRole("checkbox", { name: "Air" })).not.toBeChecked();
  await expect(routes).toHaveAttribute("open", "");
  expect(fixture.writes).toEqual([]);

  await form.getByRole("button", { name: "Get a travel quote" }).press("Enter");
  const review = page.locator('[data-world-form="travelExecute"]');
  await expect(review.getByRole("heading", { name: "Review travel quote" })).toBeVisible();
  await expect(review.locator("dl")).toContainText(fixture.destinationName);
  const quote = await review.locator("dl").textContent();
  const reads = fixture.reads;
  await page.getByRole("button", { name: "Refresh", exact: true }).press("Enter");
  await expect.poll(() => fixture.reads).toBeGreaterThan(reads);
  await expect(review.locator("dl")).toHaveText(quote);
  await expect(destination).toHaveValue("loc_finish");
  await expect(map.getByLabel("Map zoom")).toHaveText("150%");
  expect(fixture.writes).toEqual([
    { path: "/players/me/travel/quotes", payload: { toLocationId: "loc_finish", allowedModes: ["land", "sea", "meridian"] } },
  ]);
  await page.screenshot({ path: testInfo.outputPath("world-reviewed-trip.png"), scale: "css" });
});

test("World displays readable countries while travel is unavailable", async ({ page, baseURL }, testInfo) => {
  const fixture = await openWorldMapFixture(page, baseURL, { countries: [eldoran], travelUnavailable: true });
  const map = page.locator('[data-player-country-map="world"]');
  await expect(page.getByRole("heading", { name: "Travel isn’t available" })).toBeVisible();
  // Countries render before the optional runtime read settles and replaces the map.
  await expect.poll(() => page.evaluate(() => globalThis.Econovaria.playerWorldRuntime.getState().state)).toBe("ready");
  const reads = fixture.reads;
  expect(reads).toBeGreaterThan(0);
  const opener = map.getByRole("button", { name: "Open Eldoran details" });
  await expect(map.getByRole("group", { name: "Interactive country map" }).getByRole("button")).toHaveCount(1);
  await expect(page.locator("[data-world-form]")).toHaveCount(0);
  const marker = opener.locator(".player-terminal-country-marker");
  await marker.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await marker.boundingBox();
  if (testInfo.project.name.includes("mobile")) await page.touchscreen.tap(x + width / 2, y + height / 2);
  else await page.mouse.click(x + width / 2, y + height / 2);
  const inspector = page.getByRole("dialog", { name: "Eldoran" });
  await expect(inspector.getByText("Eldor City")).toBeVisible();
  await expect(inspector.getByLabel("Close", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(inspector).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(fixture.reads).toBe(reads);
  expect(fixture.writes).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("world-countries-read-only.png"), scale: "css" });
});
