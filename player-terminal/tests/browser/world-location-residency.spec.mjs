import { expect, test } from "@playwright/test";
import { openConnectedDepartureFixture } from "../fixtures/world-departure-browser.mjs";

const recordedUpdate = "2026-11-19T03:04:05.123456+09:00";
const impossibleDate = "2026-11-31T03:04:05.123456+09:00";
const countryName = "엘도란 · Eldoran Commonwealth";
const otherCountry = "노스리치 · Northreach";
const residency = { currentCountryId: "eldoran", currencyCode: "ELD", pendingCountryId: null,
  revision: 0, eligibleCountryIds: ["eldoran", "northreach", "northreach"], updatedAt: recordedUpdate };
const countries = [
  { countryCode: "ELDORAN", countryName, isPlayerCountry: true },
  { countryCode: "NORTHREACH", countryName: otherCountry },
];
const panel = (page, title) => page.locator(`section[aria-labelledby="world-${title}-title"]`);
const collection = (page, key) => page.locator(`details[data-world-disclosure="${key}"]`);
const worldStatus = (page) => page.locator("[data-world-read-status]");

test.use({ locale: "en-US", timezoneId: "America/Los_Angeles" });
test.describe.configure({ timeout: 60_000 });
test.beforeEach(async ({ page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
});

async function readWorld(page, state, context) {
  const reads = state.reads;
  state.result = () => ({ json: { ok: true, context } });
  await page.getByRole("button", { name: "Refresh", exact: true }).press("Enter");
  await expect.poll(() => state.reads).toBeGreaterThan(reads);
  await expect(page.locator(".player-world-page-status")).toHaveText("World refreshed.");
}

async function capture(page, element, path) {
  await element.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path, animations: "disabled", scale: "css" });
}

test("installed World distinguishes missing and empty geography independently of residency eligibility", async ({ page, baseURL }, testInfo) => {
  const state = await openConnectedDepartureFixture(page, baseURL, { countries, residencyRequest: true });
  const locations = collection(page, "locations");
  const summary = locations.locator("summary");
  const listStatus = locations.getByRole("status");
  const residence = panel(page, "residency");
  const destination = residence.getByRole("combobox", { name: "Eligible destination" });
  const submit = residence.getByRole("button", { name: "Request residency review" });
  const updated = residence.locator("time");
  await expect(worldStatus(page)).toContainText("Current conditions");
  await expect(residence.getByRole("heading", { name: "No residency record" })).toBeVisible();
  await expect(residence.locator("form")).toHaveCount(0);

  await readWorld(page, state, { ...state.missing, world: null, residency });
  await summary.press("Enter");
  await expect(summary).toBeFocused();
  await expect(summary).toHaveText("Locations Unavailable");
  await expect(listStatus).toHaveText("Locations unavailable");
  await expect(residence.getByRole("heading", { name: countryName, exact: true })).toBeVisible();
  await expect(residence.getByText("ELD", { exact: true })).toBeVisible();
  await expect(updated).toHaveAttribute("datetime", recordedUpdate);
  await expect(updated).toHaveText(/^Nov 18, 2026(?:,| at) 06:04:05 PM UTC$/u);
  await expect(residence).not.toContainText(recordedUpdate);
  await expect(destination).toBeEnabled();
  await expect(destination.locator('option[value="northreach"]')).toHaveText(otherCountry);
  await expect(destination.locator('option[value="eldoran"]')).toHaveCount(0);
  await expect(residence.locator('input[name="expectedRevision"]')).toHaveValue("0");
  await expect(submit).toBeEnabled();
  await expect(page.locator('[data-player-country-map="world"]').getByRole("button", { name: `Open ${countryName} intelligence` })).toBeVisible();
  expect(await residence.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  await capture(page, updated, testInfo.outputPath("world-residency-recorded.png"));

  await readWorld(page, state, { ...state.missing, world: { ...state.missing.world, locations: [] },
    residency: { ...residency, revision: 1, eligibleCountryIds: [], updatedAt: impossibleDate } });
  await expect(locations).toHaveAttribute("open", "");
  await expect(summary).toHaveText("Locations 0");
  await expect(listStatus).toHaveText("No locations available");
  await expect(collection(page, "routes").locator("summary")).toHaveText("Routes 1");
  await expect(residence.getByText("No eligible destinations", { exact: true })).toBeVisible();
  await expect(destination).toBeDisabled();
  await expect(submit).toBeDisabled();
  await expect(residence.getByText("Time unavailable", { exact: true })).toBeVisible();
  await expect(updated).toHaveCount(0);
  await capture(page, residence.locator("form"), testInfo.outputPath("world-residency-empty-destinations.png"));

  const populated = [
    ...state.missing.world.locations,
    { publicLocationId: "loc_market", name: "서부 교역소 · West Market", availability: "shortage" },
    { publicLocationId: "loc_border", name: "East Border", availability: "conflict" },
    { publicLocationId: "loc_ferry", name: "South Ferry", availability: "closed" },
    { publicLocationId: "loc_relay", name: "Unconfirmed communications relay", availability: "internal_supply_flag" },
  ];
  await readWorld(page, state, { ...state.missing, world: { ...state.missing.world, locations: populated }, residency: null });
  await expect(summary).toHaveText("Locations 6");
  const rows = locations.getByRole("article");
  await expect(rows).toHaveCount(6);
  for (const [index, label] of [[0, "Normal"], [2, "Shortage"], [3, "Conflict"], [4, "Closed"], [5, "Availability unknown"]]) {
    await expect(rows.nth(index).getByText(label, { exact: true })).toBeVisible();
  }
  const travelDestination = panel(page, "travel").getByRole("combobox", { name: "Destination", exact: true });
  await expect(travelDestination.locator('option[value="loc_market"]')).toHaveCount(1);
  await expect(travelDestination.locator('option[value="loc_border"]')).toHaveCount(1);
  await expect(travelDestination.locator('option[value="loc_ferry"], option[value="loc_relay"]')).toHaveCount(0);
  await expect(locations).not.toContainText(/internal_supply_flag|loc_/u);
  await expect(residence.getByText("Current residency is unavailable. Refresh residency before submitting a request.", { exact: true })).toBeVisible();
  await expect(submit).toBeDisabled();
  expect(await locations.evaluate((element) => [element, ...element.querySelectorAll("article"), document.documentElement]
    .every((node) => node.scrollWidth - node.clientWidth <= 1))).toBe(true);
  await capture(page, rows.last(), testInfo.outputPath("world-location-availability.png"));
  expect(state.writes).toEqual([]);
});

test("installed World keeps a recorded trip receipt when location and arrival information is unavailable", async ({ page, baseURL }, testInfo) => {
  const state = await openConnectedDepartureFixture(page, baseURL, { receiptScope: `trs_${"a".repeat(32)}` });
  const travel = panel(page, "travel");
  const arrival = travel.locator(":scope > dl > div").filter({ has: page.getByText("Expected arrival", { exact: true }) }).locator("dd");
  const receipt = page.getByRole("region", { name: "Trip receipt", exact: true });
  await expect(worldStatus(page)).toContainText("Current conditions");
  await readWorld(page, state, { ...state.missing,
    travel: { ...state.missing.travel, state: { ...state.missing.travel.state, arrivalAt: state.arrivalAt } } });
  await expect(arrival).toHaveText("Not in transit");
  await expect(arrival.locator("time")).toHaveCount(0);
  await travel.getByRole("combobox", { name: "Destination", exact: true }).selectOption("loc_finish");
  await travel.getByRole("button", { name: "Calculate authoritative quote" }).press("Enter");
  await travel.getByRole("button", { name: "Confirm travel" }).press("Enter");
  const check = travel.getByRole("button", { name: "Check your trip", exact: true });
  await expect(check).toBeEnabled();
  state.result = () => ({ json: { ok: true, context: state.matched } });
  state.receiptResponse = { json: { receipt: state.matched.travel.activeJourney } };
  await check.press("Enter");
  await expect(receipt).toContainText("In progress when checked");
  await expect(arrival.locator("time")).toHaveAttribute("datetime", state.arrivalAt);
  await expect(arrival.locator("time")).toHaveText(/^Feb 5, 2090(?:,| at) 03:12:20 AM UTC$/u);

  await readWorld(page, state, { ...state.matched, world: null,
    travel: { ...state.matched.travel, state: { ...state.matched.travel.state, arrivalAt: impossibleDate } } });
  await expect(arrival).toHaveText("Arrival time unavailable");
  await expect(arrival.locator("time")).toHaveCount(0);
  const locations = collection(page, "locations");
  await locations.locator("summary").press("Enter");
  await expect(locations.getByRole("status")).toHaveText("Locations unavailable");
  await expect(receipt).toContainText("In progress when checked");
  await expect(receipt).toContainText("ELD 1.25");
  await expect(receipt.locator("time").first()).toHaveAttribute("datetime", state.matched.travel.activeJourney.departedAt);
  await expect(receipt.locator("time").last()).toHaveAttribute("datetime", state.arrivalAt);
  await expect(receipt.locator("time").last()).toHaveText(/^Feb 5, 2090(?:,| at) 03:12:20 AM UTC$/u);
  await expect(receipt).not.toContainText(state.arrivalAt);
  await capture(page, receipt.locator("time").first(), testInfo.outputPath("world-retained-arrival-receipt.png"));
  expect(state.receiptReads).toEqual([`/players/me/travel/receipts/${state.quoteId}`]);
  expect(state.writes.map(({ path }) => path)).toEqual(["/players/me/travel/quotes", "/players/me/travel"]);
});
