import { expect, test } from "@playwright/test";
import { openChronicleFixture } from "../fixtures/chronicle-browser.mjs";

const time = "2026-12-12T09:03:00.123456Z";
const delivery = (digit, title, deliveredAt) => ({
  deliveryId: `ndl_${digit.repeat(32)}`, title, deliveredAt,
  summary: "The harbour team is arranging its next delivery. 항구 팀은 다음 배송을 준비합니다. ".repeat(3),
  seenAt: deliveredAt, acknowledgedAt: null, dismissedAt: null,
  requiresAcknowledgement: true, awaitingAcknowledgement: true,
});
const target = delivery("a", "The response window has changed", time);
const earlier = delivery("b", "Earlier briefing still needs acknowledgement", "2026-12-12T09:02:00.123456Z");
const oldest = delivery("c", "Older briefing still needs acknowledgement", "2026-12-12T09:01:00.123456Z");
const recorded = { ...delivery("d", "A previously recorded briefing", "2026-12-12T09:00:00.123456Z"),
  acknowledgedAt: time, awaitingAcknowledgement: false };
const briefing = { ...target, notificationId: `ntf_${"a".repeat(32)}`, displayMode: "modal_immediate", publishedAt: time,
  content: { videoAssetKey: "fixture-text-briefing" } };
const pageOf = (deliveries, nextCursor = null) => ({ json: { ok: true, deliveries, nextCursor } });

async function install(page, baseURL, testInfo, { respond, story }) {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  await page.addInitScript(() => {
    globalThis.storyEvents = { responses: 0, eligibility: 0 };
    addEventListener("econovaria:player-story-delivery-response-recorded", () => { globalThis.storyEvents.responses++; });
    addEventListener("econovaria:player-story-delivery-eligibility-confirmed", () => { globalThis.storyEvents.eligibility++; });
  });
  const observed = await openChronicleFixture(page, baseURL, { respond, story: { deliveryId: target.deliveryId, ...story } });
  const chronicle = page.locator('[data-page="chronicle"]');
  await expect(chronicle.getByText("No Story decisions have been recorded yet.")).toBeVisible();
  await chronicle.getByRole("button", { name: "Story deliveries", exact: true }).press("Enter");
  await expect(chronicle.getByRole("heading", { name: target.title })).toBeVisible();
  const required = chronicle.getByRole("button", { name: "Acknowledgement required" });
  await required.press("Enter");
  await expect(required).toHaveAttribute("aria-pressed", "true");
  return { observed, chronicle, required, dialog: page.locator(".player-story-cutscene-modal") };
}

test("confirmed expiry corrects only that delivery in both loaded Chronicle lanes", async ({ page, baseURL }, testInfo) => {
  const story = Promise.withResolvers();
  const { observed, chronicle, required, dialog } = await install(page, baseURL, testInfo, {
    respond: (_cursor, _count, query) => !query.section ? { json: { ok: true, choices: [], nextCursor: null } }
      : query.filter !== "required" ? pageOf([target, recorded])
      : query.cursor ? pageOf([earlier, oldest]) : pageOf([target], "continueRequired"),
    story: {
      async list() { await story.promise; return [briefing]; },
      respond: () => ({ status: 409, json: { error: { code: "player_story_delivery_expired", retryable: false } } }),
    },
  });
  const olderHeading = chronicle.getByRole("heading", { name: earlier.title });
  const lastHeading = chronicle.getByRole("heading", { name: oldest.title });
  await chronicle.getByRole("button", { name: "Load more deliveries" }).press("Enter");
  await expect(olderHeading).toBeFocused();
  await expect(lastHeading).toBeVisible();
  await olderHeading.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(olderHeading).toBeInViewport({ ratio: 1 });
  const beforeReads = observed.requests.length;
  story.resolve();
  await dialog.getByRole("button", { name: "Acknowledge and continue" }).press("Enter");
  await expect(dialog.getByRole("status")).toHaveText("This briefing has expired.");
  await expect(chronicle.getByRole("heading", { name: target.title, includeHidden: true })).toHaveCount(1);
  await dialog.getByRole("button", { name: "Continue without responding" }).press("Enter");
  await expect(chronicle.getByRole("heading", { name: target.title })).toHaveCount(0);
  await expect(required).toHaveAttribute("aria-pressed", "true");
  await expect(olderHeading).toBeFocused();
  await expect(olderHeading).toBeInViewport({ ratio: 1 });
  await expect(lastHeading).toBeVisible();
  expect(await olderHeading.evaluate((node) => {
    const heading = node.getBoundingClientRect();
    const nav = document.querySelector(".player-terminal-mobile-nav")?.getBoundingClientRect();
    return heading.top >= 0 && heading.bottom <= (nav?.height ? nav.top : innerHeight);
  })).toBe(true);
  expect(observed.requests).toHaveLength(beforeReads);
  await page.screenshot({ path: testInfo.outputPath("required-after-expiry.png"), animations: "disabled", scale: "css" });

  await chronicle.getByRole("button", { name: "All deliveries" }).press("Enter");
  const targetCard = chronicle.getByRole("listitem").filter({ has: page.getByRole("heading", { name: target.title }) });
  await expect(targetCard).toBeVisible();
  await expect(targetCard.getByText("Awaiting acknowledgement")).toHaveCount(0);
  await expect(targetCard.getByText(/^Seen /).locator("time")).toHaveAttribute("datetime", time);
  await expect(targetCard.getByText(/^Acknowledged /)).toHaveCount(0);
  await expect(targetCard.getByText(/^Dismissed /)).toHaveCount(0);
  await expect(chronicle.getByText(/^Acknowledged /).locator("time")).toHaveAttribute("datetime", recorded.acknowledgedAt);
  await expect(page.getByText("This briefing was acknowledged.", { exact: true })).toHaveCount(0);
  expect(observed.requests).toHaveLength(beforeReads);
  expect(observed.storyWrites).toEqual([{ action: "acknowledged" }]);
  expect(await page.evaluate(() => globalThis.storyEvents)).toEqual({ responses: 0, eligibility: 1 });
});

test("a confirmed prerequisite fences an older in-flight page without claiming a response", async ({ page, baseURL }, testInfo) => {
  const incomingStory = Promise.withResolvers();
  const oldContinuation = Promise.withResolvers();
  let eligibleAgain = false;
  const { observed, chronicle, required, dialog } = await install(page, baseURL, testInfo, {
    respond: async (_cursor, _count, query) => {
      if (!query.section) return { json: { ok: true, choices: [], nextCursor: null } };
      if (query.filter !== "required") return pageOf([target, recorded]);
      if (query.cursor) {
        await oldContinuation.promise;
        return pageOf([target, earlier]);
      }
      return eligibleAgain ? pageOf([target, earlier]) : pageOf([target], "continueRequired");
    },
    story: {
      async list() { await incomingStory.promise; return [briefing]; },
      respond: () => ({ status: 503, json: { error: { code: "player_story_delivery_service_unavailable", retryable: true } } }),
      status(attempt) {
        if (attempt === 1) return { status: 404, json: { error: { code: "player_story_delivery_not_found", retryable: false } } };
        return { json: { ok: true, delivery: { ...briefing, eligibility: "prerequisite_pending" } } };
      },
    },
  });
  const targetHeading = chronicle.getByRole("heading", { name: target.title });
  const nextHeading = chronicle.getByRole("heading", { name: earlier.title });
  await chronicle.getByRole("button", { name: "Load more deliveries" }).press("Enter");
  await expect.poll(() => observed.requests.filter(({ cursor }) => Boolean(cursor)).length).toBe(1);
  const readCount = observed.requests.length;
  try {
    incomingStory.resolve();
    await dialog.getByRole("button", { name: "Acknowledge and continue" }).press("Enter");
    const check = dialog.getByRole("button", { name: "Check response status" });
    await expect(dialog.getByRole("alert")).toHaveText("We couldn’t confirm your response. Check its status before continuing.");
    expect(await page.evaluate(() => globalThis.storyEvents)).toEqual({ responses: 0, eligibility: 0 });
    await check.press("Enter");
    await expect(dialog.getByRole("status")).toHaveText("This briefing’s requirements haven’t been met yet.");
    await expect(dialog.getByRole("alert")).toHaveText("We couldn’t confirm your earlier response.");
    await check.press("Enter");
    await expect.poll(() => observed.storyStatusReads.length).toBe(3);
    await expect(check).toBeEnabled();
    expect(await page.evaluate(() => globalThis.storyEvents)).toEqual({ responses: 0, eligibility: 1 });
    await dialog.getByRole("button", { name: "Continue without responding" }).press("Enter");
    await expect(required).toHaveAttribute("aria-pressed", "true");
    await expect(targetHeading).toHaveCount(0);
    await expect(chronicle.getByText("No Story deliveries await acknowledgement.")).toHaveCount(0);
    await expect(chronicle.getByText("Look for older deliveries on the next page.")).toBeVisible();
    await required.focus();
  } finally {
    oldContinuation.resolve();
  }
  await expect(nextHeading).toBeVisible();
  await expect(targetHeading).toHaveCount(0);
  await expect(required).toBeFocused();
  expect(observed.requests).toHaveLength(readCount);
  expect(observed.storyWrites).toEqual([{ action: "acknowledged" }]);
  await page.screenshot({ path: testInfo.outputPath("required-after-late-prerequisite-read.png"), animations: "disabled", scale: "css" });

  eligibleAgain = true;
  await chronicle.getByRole("button", { name: "Refresh this section" }).press("Enter");
  await expect(targetHeading).toBeVisible();
  await expect(chronicle.getByText("Awaiting acknowledgement")).toHaveCount(2);
  expect(observed.requests).toHaveLength(readCount + 1);
  expect(observed.storyWrites).toHaveLength(1);
});
