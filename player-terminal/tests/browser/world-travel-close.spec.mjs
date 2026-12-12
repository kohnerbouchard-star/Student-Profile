import { test, expect } from "@playwright/test";
import { openConnectedDepartureFixture } from "../fixtures/world-departure-browser.mjs";

const scope = `trs_${"d".repeat(32)}`;
const prefix = "econovaria.player.travel-recovery.v1.";
const posted = (page) => page.locator('[data-world-form="travelExecute"]');
const destination = (page) => page.locator('[data-world-form="travelQuote"] select');
const checkButton = (page) => page.getByRole("button", { name: "Check your trip", exact: true });
const closeButton = (page) => page.getByRole("button", { name: "Close quote if expired" });
const closePath = (state) => `/players/me/travel/quotes/${state.quoteId}/close-expired`;

async function waitForAnotherClose(page) {
  const now = await page.evaluate(() => Date.now());
  // Keep the simulated quote clock and advance beyond the installed write cooldown.
  await page.clock.setFixedTime(new Date(now + 1000));
}

function deferred() {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  return { pending, release };
}

const journal = (page) => page.evaluate((prefix) => Object.fromEntries(Object.entries(sessionStorage)
  .filter(([key]) => key.startsWith(prefix))), prefix);

async function lostDeparture(page, baseURL, testInfo) {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const state = await openConnectedDepartureFixture(page, baseURL, { receiptScope: scope, quoteClose: true });
  await destination(page).selectOption("loc_finish");
  await page.getByRole("button", { name: "Calculate authoritative quote" }).press("Enter");
  await posted(page).getByRole("button", { name: "Confirm travel" }).press("Enter");
  await expect(checkButton(page)).toBeEnabled();
  await expect(closeButton(page)).toHaveCount(0);
  expect(state.writes).toHaveLength(2);
  return state;
}

function expiredReply(state, quoteId = state.quoteId) {
  return { json: { ok: true, quoteId, outcome: "expired", journey: null } };
}

test("expired World quote opens new travel only after a scoped explicit close", async ({ page, baseURL }, testInfo) => {
  const state = await lostDeparture(page, baseURL, testInfo);
  const stored = { [prefix + scope]: state.quoteId };
  expect(await journal(page)).toEqual(stored);
  await page.clock.setFixedTime(new Date(Date.parse(state.quoteExpiry) + 1000));
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(closeButton(page)).toBeEnabled();
  await expect(posted(page).getByRole("button", { name: "Recover departure result" })).toBeDisabled();
  await expect(posted(page)).toContainText(state.destinationName);
  expect(state.receiptReads).toHaveLength(0);
  expect(state.writes).toHaveLength(2);

  await closeButton(page).press("Enter");
  await expect(page.getByText(/The quote is still unresolved/)).toBeVisible();
  await expect(closeButton(page)).toBeFocused();
  expect(await journal(page)).toEqual(stored);
  await expect(destination(page)).toBeDisabled();
  expect(state.writes).toHaveLength(3);

  await page.reload();
  await expect(checkButton(page)).toBeEnabled();
  await expect(closeButton(page)).toHaveCount(0);
  await expect(destination(page)).toBeDisabled();
  expect(state.receiptReads).toHaveLength(0);
  await checkButton(page).press("Enter");
  await expect(closeButton(page)).toBeEnabled();
  expect(state.receiptReads).toHaveLength(1);
  expect(state.writes).toHaveLength(3);

  state.closeResponse = () => expiredReply(state, `trq_${"9".repeat(32)}`);
  await closeButton(page).press("Enter");
  await expect(page.getByText(/We couldn’t confirm that the quote was closed/)).toBeVisible();
  expect(await journal(page)).toEqual(stored);
  await expect(destination(page)).toBeDisabled();

  await waitForAnotherClose(page);
  const pending = deferred();
  state.closeResponse = () => pending.pending;
  try {
    await closeButton(page).press("Enter");
    const busyClose = page.getByRole("button", { name: "Closing quote…" });
    await expect(busyClose).toBeDisabled();
    await expect(page.getByRole("button", { name: "Checking your trip…" })).toBeDisabled();
    await busyClose.dispatchEvent("click");
    await expect.poll(() => state.writes.length).toBe(5);
    expect(await journal(page)).toEqual(stored);
    await expect(destination(page)).toBeDisabled();
  } finally {
    pending.release(expiredReply(state));
  }
  const closure = page.getByRole("region", { name: "Expired quote closed" });
  await expect(closure).toContainText("This quote expired without a departure. It can no longer start a trip.");
  await expect(closure.getByRole("heading")).toBeFocused();
  await expect(closure.getByRole("heading")).toBeInViewport();
  await expect(destination(page)).toBeEnabled();
  await expect(posted(page)).toHaveCount(0);
  expect(await journal(page)).toEqual({});
  expect(state.writes.map(({ path }) => path)).toEqual([
    "/players/me/travel/quotes", "/players/me/travel", closePath(state), closePath(state), closePath(state),
  ]);
  expect(state.writes.slice(2).every(({ payload }) => payload === null)).toBe(true);
  await closure.scrollIntoViewIfNeeded();
  expect(await closure.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath("world-expired-quote-closed.png"), animations: "disabled", scale: "css" });
});

test("World close returns the matching committed trip and refreshes travel", async ({ page, baseURL }, testInfo) => {
  const state = await lostDeparture(page, baseURL, testInfo);
  await page.reload();
  await expect(checkButton(page)).toBeEnabled();
  await expect(posted(page)).toHaveCount(0);
  await checkButton(page).press("Enter");
  await expect(closeButton(page)).toBeEnabled();
  const { totalDurationMinutes: _omitted, ...incomplete } = state.matched.travel.activeJourney;
  state.closeResponse = () => ({ json: { ok: true, quoteId: state.quoteId, outcome: "committed", journey: incomplete } });
  await closeButton(page).press("Enter");
  await expect(page.getByText(/We couldn’t confirm that the quote was closed/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Trip receipt", exact: true })).toHaveCount(0);
  expect(await journal(page)).toEqual({ [prefix + scope]: state.quoteId });
  await waitForAnotherClose(page);
  state.closeResponse = () => ({ json: { ok: true, quoteId: state.quoteId, outcome: "committed", journey: state.mismatch.travel.activeJourney } });
  await closeButton(page).press("Enter");
  await expect(page.getByText(/We couldn’t confirm that the quote was closed/)).toBeVisible();
  await expect(destination(page)).toBeDisabled();
  const worldReads = state.reads;
  await waitForAnotherClose(page);
  state.closeResponse = () => ({ json: { ok: true, quoteId: state.quoteId, outcome: "committed", journey: state.matched.travel.activeJourney } });
  state.result = () => ({ json: { ok: true, context: state.matched } });
  await closeButton(page).press("Enter");
  const receipt = page.getByRole("region", { name: "Trip receipt", exact: true });
  await expect(receipt.getByRole("heading")).toBeFocused();
  await expect(receipt).toContainText("ELD 1.25");
  await expect.poll(() => state.reads).toBeGreaterThan(worldReads);
  await expect(page.getByRole("button", { name: "Complete eligible arrival" })).toBeEnabled();
  await expect(destination(page)).toBeDisabled();
  await expect(closeButton(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Expired quote closed" })).toHaveCount(0);
  expect(await journal(page)).toEqual({ [prefix + scope]: state.quoteId });
  expect(state.writes.map(({ path }) => path)).toEqual(["/players/me/travel/quotes", "/players/me/travel", closePath(state), closePath(state), closePath(state)]);
});

test("World retires a held close on route change and retains the exact quote", async ({ page, baseURL }, testInfo) => {
  const state = await lostDeparture(page, baseURL, testInfo);
  await checkButton(page).press("Enter");
  await expect(closeButton(page)).toBeEnabled();
  const pending = deferred();
  state.closeResponse = () => pending.pending;
  try {
    await closeButton(page).press("Enter");
    await expect.poll(() => state.writes.length).toBe(3);
    await page.evaluate(() => { location.hash = "dashboard"; });
    await expect(page.locator('[data-page="dashboard"]')).toBeVisible();
  } finally {
    pending.release(expiredReply(state));
  }
  await page.evaluate(() => { location.hash = "world"; });
  await expect(closeButton(page)).toBeEnabled();
  await expect(destination(page)).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Expired quote closed" })).toHaveCount(0);
  expect(await journal(page)).toEqual({ [prefix + scope]: state.quoteId });
  expect(state.writes.map(({ path }) => path)).toEqual(["/players/me/travel/quotes", "/players/me/travel", closePath(state)]);
});
