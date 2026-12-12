import { test, expect } from "@playwright/test";
import { openConnectedDepartureFixture } from "../fixtures/world-departure-browser.mjs";

const unavailable = { status: 503, json: { error: { code: "world_runtime_unavailable" } } };
const refreshWorld = (page) => page.getByRole("button", { name: "Refresh", exact: true });
const readStatus = (page) => page.locator("[data-world-read-status]");
const readTime = (page) => readStatus(page).locator("time");

test.describe.configure({ timeout: 60_000 });

async function holdWorldRefresh(page, state, { pendingText = "Refreshing World…", result = unavailable } = {}) {
  const reads = state.reads;
  let resolve;
  const promise = new Promise((complete) => { resolve = complete; });
  state.result = () => promise;
  const release = () => {
    state.result = () => result;
    resolve(result);
  };
  try {
    await refreshWorld(page).press("Enter");
    await expect.poll(() => state.reads).toBeGreaterThan(reads);
    await expect(readStatus(page)).toContainText(pendingText);
    await expect(refreshWorld(page)).toBeFocused();
    return release;
  } catch (error) {
    release();
    throw error;
  }
}

test.beforeEach(async ({ page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
});

test("World distinguishes retained conditions from current while preserving the reviewed quote and draft", async ({ page, baseURL }, testInfo) => {
  const firstReadAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  await page.clock.setFixedTime(firstReadAt);
  const state = await openConnectedDepartureFixture(page, baseURL);
  const form = page.locator('[data-world-form="travelQuote"]');
  const quote = page.locator('[data-world-form="travelExecute"]');
  const destination = form.getByRole("combobox", { name: "Destination" });
  const calculate = form.getByRole("button", { name: "Calculate authoritative quote" });
  const confirm = quote.getByRole("button", { name: "Confirm travel" });
  const quoteId = quote.locator('input[name="quoteId"]');
  const legs = quote.locator("ol");
  const locations = page.locator('details[data-world-disclosure="locations"]');
  const routes = page.locator('details[data-world-disclosure="routes"]');
  const quoteFacts = async () => {
    await expect(quote).toContainText("ELD 1.25");
    await expect(quote).toContainText("12 minutes");
    await expect(quote.locator("time")).toHaveAttribute("datetime", state.quoteExpiry);
    await expect(legs).toContainText(`${state.originName} → ${state.destinationName}`);
  };
  const draft = async () => {
    await expect(destination).toHaveValue("loc_finish");
    await expect(form.getByRole("checkbox", { name: "Land" })).toBeChecked();
    await expect(form.getByRole("checkbox", { name: "Sea" })).not.toBeChecked();
    await expect(form.getByRole("checkbox", { name: "Air" })).toBeChecked();
    await expect(locations).toHaveAttribute("open", "");
    await expect(routes).toHaveAttribute("open", "");
  };

  await expect(readStatus(page)).toContainText("Current conditions");
  await expect(readTime(page)).toHaveAttribute("datetime", firstReadAt.toISOString());
  await destination.selectOption("loc_finish");
  await form.getByRole("checkbox", { name: "Sea" }).uncheck();
  await locations.locator("summary").press("Enter");
  await routes.locator("summary").press("Enter");
  await calculate.press("Enter");
  await expect(confirm).toBeEnabled();
  await expect(quoteId).toHaveValue(state.quoteId);
  await quoteFacts();
  await draft();

  await page.clock.setFixedTime(new Date(firstReadAt.getTime() + 15_000));
  const fail = await holdWorldRefresh(page, state);
  try {
    await expect(readTime(page)).toHaveAttribute("datetime", firstReadAt.toISOString());
    await quoteFacts();
    await draft();
  } finally {
    fail();
  }
  await expect(readStatus(page)).toContainText("Showing last known conditions");
  await expect(refreshWorld(page)).toBeFocused();
  await expect(readTime(page)).toHaveAttribute("datetime", firstReadAt.toISOString());
  await expect(confirm).toBeEnabled();
  await expect(quoteId).toHaveValue(state.quoteId);
  await quoteFacts();
  await draft();
  await readStatus(page).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("world-retained-conditions.png"), animations: "disabled", scale: "css" });
  await quote.locator("time").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("world-original-quote-after-refresh-error.png"), animations: "disabled", scale: "css" });

  const recoveredAt = new Date(firstReadAt.getTime() + 30_000);
  await page.clock.setFixedTime(recoveredAt);
  const changedWorld = { ...state.missing, world: { ...state.missing.world,
    routes: state.missing.world.routes.map((route) => ({ ...route, revision: route.revision + 1 })),
  } };
  state.result = () => ({ json: { ok: true, context: changedWorld } });
  await refreshWorld(page).press("Enter");
  await expect(readStatus(page)).toContainText("Current conditions");
  await expect(readTime(page)).toHaveAttribute("datetime", recoveredAt.toISOString());
  await expect(refreshWorld(page)).toBeFocused();
  await expect(confirm).toBeDisabled();
  await expect(quote).toContainText("A quoted route changed or is unavailable in the loaded World view.");
  await quoteFacts();
  await draft();

  state.result = () => ({ status: 404, json: { error: { code: "world_not_available" } } });
  await refreshWorld(page).press("Enter");
  await expect(readStatus(page)).toContainText("Country data only");
  await expect(readTime(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Travel isn’t available", exact: true })).toBeVisible();
  await expect(confirm).toHaveCount(0);

  const recover = await holdWorldRefresh(page, state, {
    pendingText: "Country data only", result: { json: { ok: true, context: changedWorld } },
  });
  try {
    await expect(readTime(page)).toHaveCount(0);
    await expect(confirm).toHaveCount(0);
  } finally {
    recover();
  }
  await expect(readStatus(page)).toContainText("Current conditions");
  await expect(confirm).toBeDisabled();
  await quoteFacts();
  await draft();
  expect(state.writes.map(({ path, payload }) => ({ path, payload }))).toEqual([{
    path: "/players/me/travel/quotes",
    payload: { toLocationId: "loc_finish", allowedModes: ["land", "air", "meridian"] },
  }]);
});

test("World keeps the exact recorded trip and independent receipt read after a later World refresh fails", async ({ page, baseURL }, testInfo) => {
  const state = await openConnectedDepartureFixture(page, baseURL, { receiptScope: `trs_${"a".repeat(32)}` });
  const receipt = page.getByRole("region", { name: "Trip receipt", exact: true });
  const check = page.getByRole("button", { name: "Check your trip", exact: true });
  const complete = page.getByRole("button", { name: "Complete eligible arrival" });
  await expect(readStatus(page)).toContainText("Current conditions");
  await page.getByRole("combobox", { name: "Destination" }).selectOption("loc_finish");
  await page.getByRole("button", { name: "Calculate authoritative quote" }).press("Enter");
  await page.getByRole("button", { name: "Confirm travel" }).press("Enter");
  await expect(check).toBeEnabled();
  state.result = () => ({ json: { ok: true, context: state.matched } });
  state.receiptResponse = { json: { receipt: state.matched.travel.activeJourney } };
  await check.press("Enter");
  await expect(receipt.getByRole("heading")).toBeFocused();
  await expect(complete).toBeEnabled();
  await expect(readStatus(page)).toContainText("Current conditions");
  const recorded = async () => {
    await expect(receipt).toContainText(`${state.originName} → ${state.destinationName}`);
    await expect(receipt).toContainText("In progress when checked");
    await expect(receipt).toContainText("Settled fare");
    await expect(receipt).toContainText("ELD 1.25");
    await expect(receipt.locator("time").first()).toHaveAttribute("datetime", state.matched.travel.activeJourney.departedAt);
    await expect(receipt.locator("time").last()).toHaveAttribute("datetime", state.arrivalAt);
  };
  await recorded();

  const fail = await holdWorldRefresh(page, state);
  try {
    await recorded();
    await expect(check).toBeEnabled();
  } finally {
    fail();
  }
  await expect(readStatus(page)).toContainText("Showing last known conditions");
  await expect(refreshWorld(page)).toBeFocused();
  await expect(complete).toBeEnabled();
  await recorded();
  await expect(check).toBeEnabled();
  state.receiptResponse = { status: 403, json: { error: { code: "denied" } } };
  await check.press("Enter");
  await expect(receipt).toContainText("We couldn’t check for an updated trip receipt.");
  await expect(check).toBeEnabled();
  await recorded();
  await expect(readStatus(page)).toContainText("Showing last known conditions");
  await receipt.locator("time").first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("world-original-receipt-after-refresh-error.png"), animations: "disabled", scale: "css" });

  state.result = () => ({ json: { ok: true, context: state.matched } });
  await refreshWorld(page).press("Enter");
  await expect(readStatus(page)).toContainText("Current conditions");
  await expect(refreshWorld(page)).toBeFocused();
  await expect(complete).toBeEnabled();
  await recorded();
  expect(state.receiptReads).toEqual(Array(2).fill(`/players/me/travel/receipts/${state.quoteId}`));
  expect(state.writes.map(({ path }) => path)).toEqual(["/players/me/travel/quotes", "/players/me/travel"]);
});
