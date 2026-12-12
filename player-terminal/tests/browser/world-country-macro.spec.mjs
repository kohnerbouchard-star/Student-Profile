import { expect, test } from "@playwright/test";
import { openConnectedDepartureFixture } from "../fixtures/world-departure-browser.mjs";

const original = "2026-11-19T03:04:05.123456+09:00";
const current = "2026-11-20T04:05:06.234567Z";
const northreach = {
  id: "NORTHREACH", countryCode: "NORTHREACH", countryName: "노스리치 · Northreach", capitalName: "Northport",
  availability: "available", economy: { sequence: 5, effectiveAt: original, gdpGrowthRate: 0,
    inflationRate: null, unemploymentRate: 0, exchangeRateIndex: 1.0123, politicalStabilityIndex: 0, marketRiskIndex: false },
};
const eldoran = {
  id: "ELDORAN", countryCode: "ELDORAN", countryName: "Eldoran", capitalName: "Eldor City",
  availability: "available", economy: { sequence: 1, effectiveAt: original, inflationRate: .0345 },
};
const detail = (country) => ({ json: { ok: true, availability: "available", generatedAt: "2026-11-21T12:00:00Z", country } });
const failure = { status: 503, json: { error: { code: "player_world_read_failed" } } };
const path = "/players/me/world/countries/NORTHREACH";

test.use({ locale: "en-US", timezoneId: "America/Los_Angeles" });
test.describe.configure({ timeout: 60_000 });
test.beforeEach(async ({ page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
});

const map = (page) => page.locator('[data-player-country-map="world"]');
const openNorthreach = (page) => map(page).getByRole("button", { name: `Open ${northreach.countryName} intelligence`, exact: true });
const macro = (page) => page.getByRole("region", { name: "Economy snapshot", exact: true });
const reading = (page, label) => macro(page).locator(".player-terminal-country-indicators > span")
  .filter({ has: page.getByText(label, { exact: true }) }).locator("strong");

async function holdRead(page, state) {
  let settle;
  const response = new Promise((resolve) => { settle = resolve; });
  state.countryDetailResponse = () => response;
  const count = state.countryDetailReads.length;
  const button = macro(page).getByRole("button", { name: "Refresh economy" });
  try {
    await button.press("Enter");
    await expect.poll(() => state.countryDetailReads.length).toBe(count + 1);
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await expect(button).toBeFocused();
    await expect(macro(page).getByRole("status")).toHaveText("Checking economy details…");
  } catch (error) {
    settle(failure);
    throw error;
  }
  return (value) => settle(value);
}

test("World macro inspector preserves measured zero and last recorded values through an exact failed and recovered read", async ({ page, baseURL }, testInfo) => {
  const state = await openConnectedDepartureFixture(page, baseURL, { countries: [eldoran, northreach], countryDetail: true });
  const zoom = map(page).getByLabel("Map zoom");
  await map(page).getByRole("button", { name: "Zoom in" }).press("Enter");
  await expect(zoom).toHaveText("150%");
  await openNorthreach(page).press("Enter");
  const inspector = page.getByRole("dialog", { name: northreach.countryName });
  await expect(inspector.getByText(northreach.capitalName)).toBeVisible();
  await expect(inspector).toHaveCSS("background-color", /^rgb\(/u);
  expect(await macro(page).locator(".player-terminal-country-indicators").evaluate((node) =>
    getComputedStyle(node).gridTemplateColumns.split(" ").length)).toBe(testInfo.project.name.includes("mobile") ? 2 : 4);
  await expect(reading(page, "GDP growth")).toHaveText("0.00%");
  await expect(reading(page, "Unemployment")).toHaveText("0.00%");
  await expect(reading(page, "Inflation")).toHaveText("Unavailable");
  await expect(reading(page, "Interest rate")).toHaveText("Unavailable");
  await expect(reading(page, "Exchange rate index")).toHaveText("1.0123");
  await expect(reading(page, "Political stability index")).toHaveText("0.0000");
  await expect(reading(page, "Market risk index")).toHaveText("Unavailable");
  await expect(macro(page).getByText("Real GDP index", { exact: true })).toHaveCount(0);
  await expect(macro(page).locator("time")).toHaveAttribute("datetime", original);
  await expect(macro(page).locator("time")).toHaveText(/^Nov 18, 2026(?:,| at) 06:04:05 PM UTC$/u);
  await expect(macro(page)).not.toContainText(original);
  expect(state.countryDetailReads).toEqual([]);

  const refresh = macro(page).getByRole("button", { name: "Refresh economy" });
  const end = await holdRead(page, state);
  try {
    await expect(reading(page, "Unemployment")).toHaveText("0.00%");
    await expect(macro(page).locator("time")).toHaveAttribute("datetime", original);
    await refresh.press("Enter");
    expect(state.countryDetailReads).toEqual([path]);
  } finally {
    end(failure);
  }
  await expect(macro(page).getByRole("status")).toHaveText("Economy refresh couldn’t be confirmed. Showing the last recorded snapshot.");
  await expect(refresh).toBeFocused();
  await expect(macro(page).locator("time")).toHaveAttribute("datetime", original);
  await expect(reading(page, "GDP growth")).toHaveText("0.00%");
  const failedTransportAttempts = state.countryDetailReads.length;
  await macro(page).getByRole("status").evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("world-country-macro-retained.png"), animations: "disabled", scale: "css" });
  await reading(page, "Unemployment").evaluate((node) => node.parentElement.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("world-country-macro-metrics.png"), animations: "disabled", scale: "css" });

  state.countryDetailResponse = () => detail({ ...northreach,
    economy: { sequence: 6, effectiveAt: current, inflationRate: 0, interestRate: .0012, exchangeRateIndex: 1.025 } });
  await refresh.press("Enter");
  await expect(macro(page).locator("time")).toHaveAttribute("datetime", current);
  await expect(reading(page, "GDP growth")).toHaveText("Unavailable");
  await expect(reading(page, "Inflation")).toHaveText("0.00%");
  await expect(reading(page, "Interest rate")).toHaveText("0.12%");
  await expect(reading(page, "Exchange rate index")).toHaveText("1.0250");
  await expect(macro(page)).not.toContainText("last recorded snapshot");
  await expect(refresh).toBeFocused();
  expect(await inspector.evaluate((node) => [node, node.querySelector(".player-terminal-modal-body"), document.documentElement]
    .every((element) => element.scrollWidth - element.clientWidth <= 1))).toBe(true);
  await macro(page).locator("time").evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("world-country-macro-recovered.png"), animations: "disabled", scale: "css" });
  await page.keyboard.press("Escape");
  await expect(inspector).toHaveCount(0);
  await expect(openNorthreach(page)).toBeFocused();
  await expect(zoom).toHaveText("150%");
  expect(state.countryDetailReads).toEqual(Array(failedTransportAttempts + 1).fill(path));
  expect(state.writes).toEqual([]);
});

test("a replaced World inspector cannot publish a late country read or expose a mismatched country", async ({ page, baseURL }) => {
  const state = await openConnectedDepartureFixture(page, baseURL, { countries: [eldoran, northreach], countryDetail: true });
  await openNorthreach(page).press("Enter");
  const first = page.getByRole("dialog", { name: northreach.countryName });
  const end = await holdRead(page, state);
  try {
    await page.keyboard.press("Escape");
    await expect(first).toHaveCount(0);
    await map(page).getByRole("button", { name: "Open Eldoran intelligence", exact: true }).press("Enter");
    await expect(page.getByRole("dialog", { name: "Eldoran" })).toBeVisible();
  } finally {
    end(detail({ ...northreach, economy: { effectiveAt: current, sequence: 6, inflationRate: .99 } }));
  }
  await expect(reading(page, "Inflation")).toHaveText("3.45%");
  await expect(macro(page)).not.toContainText("99.00%");
  await page.keyboard.press("Escape");
  await openNorthreach(page).press("Enter");
  state.countryDetailResponse = () => detail(eldoran);
  await macro(page).getByRole("button", { name: "Refresh economy" }).press("Enter");
  await expect(macro(page).getByRole("status")).toHaveText("Economy details aren’t available here.");
  await expect(macro(page).locator("time")).toHaveCount(0);
  await expect(macro(page)).not.toContainText(/3\.45%|1\.0123/);
  await expect(first).toBeVisible();

  state.countryDetailResponse = () => ({ status: 403, json: { error: { code: "denied" } } });
  await macro(page).getByRole("button", { name: "Refresh economy" }).press("Enter");
  await expect.poll(() => state.countryDetailReads.length).toBe(3);
  await expect(macro(page).getByRole("status")).toHaveText("Economy details aren’t available here.");
  await page.keyboard.press("Escape");
  await openNorthreach(page).press("Enter");
  await expect(macro(page).getByRole("status")).toHaveText("Economy details aren’t available here.");
  await expect(macro(page).locator("time")).toHaveCount(0);
  expect(state.countryDetailReads).toEqual([path, path, path]);
  expect(state.writes).toEqual([]);
});
