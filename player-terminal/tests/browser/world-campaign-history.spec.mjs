import { expect, test } from "@playwright/test";
import { openConnectedDepartureFixture } from "../fixtures/world-departure-browser.mjs";

const arrivalOccurred = "2026-11-19T03:04:05.123456+09:00";
const arrivalRecorded = "2026-11-19T03:06:07.654321+09:00";
const recordedOnly = "2026-11-20T04:05:06.234567Z";
const impossibleOccurrence = "2026-11-31T03:04:05.123456+09:00";
const recordedAfterMalformed = "2026-11-18T19:20:21.000001-05:00";
const olderOccurrence = "2026-11-16T12:13:14.345678Z";
const longSummary = `새로운 노스리치 환승항 · ${"NorthreachClimateResearchTransferPort".repeat(5)} <aside data-fixture-summary>Weather briefing</aside>`;
const technicalFields = {
  publicEventId: "evt_unshown_public_reference",
  summaryDefinitionId: "fixture.internal.summary",
  reason: "fixture.internal.reason",
};
const entries = [
  { ...technicalFields, sequence: 51, phase: "opportunity", eventKey: "campaign.arrival.v1",
    occurredAt: arrivalOccurred, createdAt: arrivalRecorded, summary: "Arrival orientation completed." },
  { ...technicalFields, sequence: 52, phase: "meridian_disruption", eventKey: "campaign.meridian.v2",
    createdAt: recordedOnly, summary: longSummary },
  { ...technicalFields, sequence: 53, phase: "reconstruction", eventKey: "campaign.rebuild.v1",
    occurredAt: impossibleOccurrence, createdAt: recordedAfterMalformed, summary: "Reconstruction notes preserved." },
  { ...technicalFields, sequence: 54, phase: "campaign.internal.phase", eventKey: "campaign.private.label",
    occurredAt: "invalid-occurrence", createdAt: "invalid-recording" },
  { ...technicalFields, sequence: 55, phase: "rivalry", eventKey: "campaign.rivalry.v3",
    occurredAt: olderOccurrence, summary: "Last in the published sequence." },
];
const campaign = {
  status: "paused", phase: "meridian_disruption", outcome: "unknown", sequence: 55, currentLocationAffected: false,
};

test.use({ locale: "en-US", timezoneId: "America/Los_Angeles" });
test.describe.configure({ timeout: 60_000 });

test.beforeEach(async ({ page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
});

async function mountCampaign(page, baseURL) {
  const state = await openConnectedDepartureFixture(page, baseURL);
  await expect(page.locator("[data-world-read-status]")).toContainText("Current conditions");
  return {
    state,
    async read(value) {
      const reads = state.reads;
      state.result = () => ({ json: { ok: true, context: { ...state.missing, campaign: value } } });
      await page.getByRole("button", { name: "Refresh", exact: true }).press("Enter");
      await expect.poll(() => state.reads).toBeGreaterThan(reads);
      await expect(page.locator("[data-world-read-status]")).toContainText("Current conditions");
      await expect(page.locator(".player-world-page-status")).toHaveText("World refreshed.");
    },
  };
}

async function expectEventTime(row, label, instant, visibleText) {
  const time = row.locator("time");
  await expect(row).toContainText(label);
  await expect(time).toHaveCount(1);
  await expect(time).toHaveAttribute("datetime", instant);
  await expect(time).toHaveText(visibleText);
  await expect(row).not.toContainText(instant);
}

test("installed World uses recorded Campaign phases, ordered rows, and exact historical instants", async ({ page, baseURL }, testInfo) => {
  const { state, read } = await mountCampaign(page, baseURL);
  const region = page.getByRole("region", { name: "Campaign history", exact: true });
  await read({ ...campaign, history: entries });
  const campaignPanel = page.locator('section[aria-labelledby="world-campaign-title"]');
  await expect(campaignPanel.locator("#world-campaign-title")).toHaveText(/Meridian disruption/i);
  await expect(campaignPanel.getByText("Paused", { exact: true })).toBeVisible();
  await expect(campaignPanel.getByText("No match shown", { exact: true })).toBeVisible();

  const rows = region.locator("article");
  await expect(rows).toHaveCount(entries.length);
  for (const [index, heading] of ["Opportunity phase", "Meridian disruption phase", "Reconstruction phase", "Campaign update", "Rivalry phase"].entries()) {
    await expect(rows.nth(index).getByText(heading, { exact: true })).toBeVisible();
    await expect(rows.nth(index).getByText(`Update ${51 + index}`, { exact: true })).toBeVisible();
  }
  await expect(rows.nth(0)).toContainText("Arrival orientation completed.");
  await expectEventTime(rows.nth(0), "Occurred", arrivalOccurred, /^Nov 18, 2026(?:,| at) 06:04:05 PM UTC$/u);
  await expect(region.locator(`time[datetime="${arrivalRecorded}"]`)).toHaveCount(0);
  await expectEventTime(rows.nth(1), "Recorded", recordedOnly, /^Nov 20, 2026(?:,| at) 04:05:06 AM UTC$/u);
  await expectEventTime(rows.nth(2), "Recorded", recordedAfterMalformed, /^Nov 19, 2026(?:,| at) 12:20:21 AM UTC$/u);
  await expect(rows.nth(3)).toContainText("Time unavailable");
  await expect(rows.nth(3).locator("time")).toHaveCount(0);
  await expectEventTime(rows.nth(4), "Occurred", olderOccurrence, /^Nov 16, 2026(?:,| at) 12:13:14 PM UTC$/u);

  await expect(rows.nth(1).getByText(longSummary, { exact: true })).toBeVisible();
  await expect(region.locator("[data-fixture-summary]")).toHaveCount(0);
  await expect(region).not.toContainText(/campaign\.|fixture\.internal|evt_unshown|invalid-occurrence|invalid-recording|2026-11-31/i);
  expect(await region.evaluate((element) => [element, ...element.querySelectorAll("article"), document.documentElement]
    .every((node) => node.scrollWidth - node.clientWidth <= 1))).toBe(true);
  await rows.nth(0).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("world-campaign-history-occurred.png"), animations: "disabled", scale: "css" });
  await rows.nth(1).locator("time").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("world-campaign-history-recorded.png"), animations: "disabled", scale: "css" });

  await read({ ...campaign, history: entries });
  await expect(rows).toHaveCount(entries.length);
  await expect(rows.first().locator("time")).toHaveAttribute("datetime", arrivalOccurred);
  await expect(rows.last().locator("time")).toHaveAttribute("datetime", olderOccurrence);
  expect(state.writes).toEqual([]);
});

test("installed World distinguishes missing Campaign history from a confirmed empty history", async ({ page, baseURL }, testInfo) => {
  const { state, read } = await mountCampaign(page, baseURL);
  await expect(page.getByText("Campaign details aren’t available", { exact: true })).toBeVisible();
  const region = page.getByRole("region", { name: "Campaign history", exact: true });
  await read(campaign);
  await expect(region).toContainText("Campaign history isn’t available");
  await read({ ...campaign, history: [] });
  await expect(region).toContainText("No campaign updates recorded yet");
  const invalidCampaign = { ...campaign, phase: "campaign.internal.phase", status: "campaign.internal.status", history: { error: "not-an-array" } };
  await read(invalidCampaign);
  await expect(region).toContainText("Campaign history isn’t available");
  await expect(region.locator("article")).toHaveCount(0);
  const campaignPanel = page.locator('section[aria-labelledby="world-campaign-title"]');
  await expect(campaignPanel).not.toContainText(/campaign\.internal|not-an-array/i);
  await region.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("world-campaign-history-unavailable.png"), animations: "disabled", scale: "css" });
  expect(state.writes).toEqual([]);
});
