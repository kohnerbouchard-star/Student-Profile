import { expect, test } from "@playwright/test";
import { openConnectedDepartureFixture } from "../fixtures/world-departure-browser.mjs";

test.describe.configure({ timeout: 60_000 });

test("installed World reads exact route terms independently of its reviewed travel quote", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const state = await openConnectedDepartureFixture(page, baseURL);
  const routes = page.locator('details[data-world-disclosure="routes"]');
  const route = (heading) => routes.getByRole("article").filter({ has: page.getByRole("heading", { name: heading, exact: true }) });
  const term = (card, label) => card.locator("dl > div").filter({ has: page.getByText(label, { exact: true }) }).locator("dd");
  const readWorld = async (world, message = "World refreshed.") => {
    const reads = state.reads;
    state.result = () => ({ json: { ok: true, context: { ...state.missing, world } } });
    await page.getByRole("button", { name: "Refresh", exact: true }).press("Enter");
    await expect.poll(() => state.reads).toBeGreaterThan(reads);
    await expect(page.locator(".player-world-page-status")).toHaveText(message);
  };
  const read = (items) => readWorld({ ...state.missing.world, routes: items });
  const original = {
    publicRouteId: "rte_test", status: "open", reason: "normal", revision: 3,
    costMultiplierBasisPoints: 12345, durationMultiplierBasisPoints: 10000,
  };
  const legacy = { publicRouteId: "rte_legacy", status: "restricted", revision: 5, costMultiplierBasisPoints: 0 };
  const unconfirmed = {
    publicRouteId: "rte_unconfirmed_northreach_weather_monitoring_transfer_v2", status: "source_code",
    reason: "source_reason", revision: 1, costMultiplierBasisPoints: "10000", durationMultiplierBasisPoints: null,
  };
  await expect(page.locator("[data-world-read-status]")).toContainText("Current conditions");
  await read([original, legacy, unconfirmed]);
  const disclosure = routes.locator("summary");
  await disclosure.press("Enter");
  await expect(disclosure).toBeFocused();
  await expect(routes).toHaveAttribute("open", "");
  await expect(routes.getByRole("article")).toHaveCount(3);

  const exact = route("Test");
  await expect(exact.getByText("Open", { exact: true })).toBeVisible();
  await expect(term(exact, "Restriction reason")).toHaveText("Normal conditions");
  await expect(term(exact, "Fare modifier")).toHaveText("×1.2345");
  await expect(term(exact, "Duration modifier")).toHaveText("×1 (no change)");
  const incomplete = route("Legacy");
  await expect(incomplete.getByText("Restricted", { exact: true })).toBeVisible();
  await expect(term(incomplete, "Restriction reason")).toHaveText("No reason recorded");
  await expect(term(incomplete, "Fare modifier")).toHaveText("×0 (outside current range)");
  await expect(term(incomplete, "Duration modifier")).toHaveText("Unavailable");
  const unknown = route("Unconfirmed Northreach Weather Monitoring Transfer");
  await expect(unknown.getByText("Status unavailable", { exact: true })).toBeVisible();
  for (const label of ["Restriction reason", "Fare modifier", "Duration modifier"]) {
    await expect(term(unknown, label)).toHaveText("Unavailable");
  }
  await expect(routes).not.toContainText(/rte_|source_reason|source_code|NaN/u);
  expect(await routes.evaluate((node) => [node, ...node.querySelectorAll("article"), document.documentElement]
    .every((element) => element.scrollWidth - element.clientWidth <= 1))).toBe(true);
  for (const [card, capture] of [[exact, "world-route-exact-terms.png"], [incomplete, "world-route-partial-terms.png"]]) {
    await card.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.screenshot({ path: testInfo.outputPath(capture), animations: "disabled", scale: "css" });
  }
  expect(state.writes).toEqual([]);

  const destination = page.getByRole("combobox", { name: "Destination", exact: true });
  const quote = page.locator('[data-world-form="travelExecute"]');
  const confirm = quote.getByRole("button", { name: "Confirm travel" });
  const quoteTerms = async () => {
    await expect(quote).toContainText("ELD 1.25");
    await expect(quote).toContainText("12 minutes");
    await expect(quote.locator("time")).toHaveAttribute("datetime", state.quoteExpiry);
    await expect(destination).toHaveValue("loc_finish");
    await expect(routes).toHaveAttribute("open", "");
  };
  await destination.selectOption("loc_finish");
  await page.getByRole("button", { name: "Calculate authoritative quote" }).press("Enter");
  await expect(confirm).toBeEnabled();
  await quoteTerms();

  const partialRefresh = { ...original, costMultiplierBasisPoints: undefined, durationMultiplierBasisPoints: undefined };
  await read([partialRefresh, legacy, unconfirmed]);
  await expect(term(exact, "Fare modifier")).toHaveText("Unavailable");
  await expect(term(exact, "Duration modifier")).toHaveText("Unavailable");
  await expect(confirm).toBeEnabled();
  await quoteTerms();

  await read([{ ...partialRefresh, status: "closed", reason: "war", revision: 4 }, legacy, unconfirmed]);
  await expect(exact.getByText("Closed", { exact: true })).toBeVisible();
  await expect(term(exact, "Restriction reason")).toHaveText("War");
  await expect(confirm).toBeDisabled();
  await expect(quote).toContainText("A quoted route changed or is unavailable in the loaded World view.");
  await quoteTerms();

  const listStatus = routes.getByRole("status");
  await read([]);
  await expect(disclosure).toHaveText("Routes 0");
  await expect(listStatus).toHaveText("No routes available");
  await readWorld({ ...state.missing.world, routes: undefined }, "We couldn’t refresh World. Use Refresh to check current conditions.");
  await expect(page.locator("[data-world-read-status]")).toContainText("Showing last known conditions");
  await expect(disclosure).toHaveText("Routes 0");
  await expect(listStatus).toHaveText("No routes available");

  await readWorld(null);
  await expect(page.locator("[data-world-read-status]")).toContainText("Current conditions");
  await expect(disclosure).toHaveText("Routes Unavailable");
  await expect(listStatus).toHaveText("Routes unavailable");
  await expect(routes).toHaveAttribute("open", "");
  await expect(routes.getByRole("article")).toHaveCount(0);
  await listStatus.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("world-route-list-unavailable.png"), animations: "disabled", scale: "css" });
  expect(state.writes.map(({ path }) => path)).toEqual(["/players/me/travel/quotes"]);
});
