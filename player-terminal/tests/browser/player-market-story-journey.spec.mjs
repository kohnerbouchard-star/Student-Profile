import { expect, test } from "@playwright/test";
import { openChronicleFixture } from "../fixtures/chronicle-browser.mjs";
import { changedStoryPresentation, originalStoryPresentation, storyContractKey } from "../fixtures/story-presentation.mjs";

const decidedAt = "2026-12-11T01:01:01.123456Z";
const explanation = "공동 의사 결정이 적합합니다. Shared oversight gives the classroom a documented correction path.";
const title = "Meridian recommendation · 교실 경제";
const storyContractRef = `scl_${"a".repeat(64)}`;
const deliveryId = `ndl_${"b".repeat(32)}`;
const contract = { contractKey: storyContractKey, title, status: "active", storyPresentation: originalStoryPresentation, storyContractRef };
const pending = { contractKey: storyContractKey, status: "in_progress", submittedAt: null, evidencePayload: {} };
const evidencePayload = { storyDecision: { optionKey: "multilateral", rationale: explanation, presentationVersion: originalStoryPresentation.presentationVersion } };
const saved = { contractKey: storyContractKey, status: "submitted", submittedAt: decidedAt, evidencePayload, recordedStoryPresentation: originalStoryPresentation };
const otherContract = { contractKey: "class.other.mission", title: "Another class assignment", status: "active" };
const otherProgress = { contractKey: otherContract.contractKey, status: "in_progress", submittedAt: null };
const storyDelivery = { deliveryId, title: "River agreement briefing", summary: null, deliveredAt: decidedAt,
  seenAt: decidedAt, acknowledgedAt: decidedAt, dismissedAt: null, requiresAcknowledgement: true, awaitingAcknowledgement: false };
const linked = { contractKey: storyContractKey, title, state: "pending", storyContractRef, deadlineAt: null, expiresAt: null, choice: null };
const asset = { assetId: "ARC", ticker: "ARC", companyName: "Arc Materials · 아크 소재 연구",
  sector: "Research", listingCurrencyCode: "ECO", currentPrice: 8.1251, currentPriceDecimal: "8.1251" };
const market = { assets: [asset], history: [
  { tickIndex: 41, price: 8, priceDecimal: "8.0000", createdAt: "2026-12-11T00:01:00.000Z" },
  { tickIndex: 42, price: 8.1251, priceDecimal: "8.1251", createdAt: "2026-12-11T00:02:00.000Z" },
] };

test.describe.configure({ timeout: 60_000 });
test.use({ locale: "en-US", timezoneId: "America/Los_Angeles" });

for (const lostReply of [false, true]) {
  const path = lostReply ? "delivery link reconciles a lost reply" : "pending link shows a confirmed choice";
  test(`installed Market to Story journey through ${path}`, async ({ page, baseURL }, testInfo) => {
    const mobile = testInfo.project.name.includes("mobile");
    await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
    let record = pending;
    let archived = false;
    const observed = await openChronicleFixture(page, baseURL, {
      routeName: "market", market,
      contracts: () => ({ json: { ok: true,
        contracts: archived ? [otherContract] : [otherContract, record === pending ? contract : { ...contract, storyPresentation: changedStoryPresentation }],
        progress: archived ? [otherProgress] : [otherProgress, record],
      } }),
      submit: { contractKey: storyContractKey, respond(payload) {
        expect(payload).toEqual({ evidencePayload, storyContractRef });
        record = saved;
        return lostReply ? { status: 504, json: { error: { code: "unconfirmed" } } } : { json: {
          ok: true, contract: { storyContractRef }, progress: record, storyRoleplay: { characterName: "Mera Dalen", dialogue: "The council will review your response." },
        } };
      } },
      respond: async (_cursor, _count, query) => {
        if (query.section === "deliveries") return { json: { ok: true, deliveries: [storyDelivery], nextCursor: null } };
        if (query.section === "linked") {
          expect(query.delivery).toBe(deliveryId);
          return { json: { ok: true, linked: [linked], nextCursor: null } };
        }
        return { json: { ok: true, choices: record === pending ? [] : [{
          decisionKey: originalStoryPresentation.decisionKey, contractKey: storyContractKey, optionKey: "multilateral", version: 1,
          decidedAt, explanation, presentation: originalStoryPresentation, reviewState: "submitted", feedback: null,
          rewardIssuedAt: null, trustAdjustmentRecorded: false,
        }], nextCursor: null } };
      },
    });

    const marketPage = page.locator('[data-page="market"]');
    await expect(marketPage.getByRole("img", { name: `Recorded price observations for ${asset.companyName}` })).toBeVisible();
    await expect(marketPage.getByText(/2 recorded observations/)).toBeVisible();
    await expect(marketPage.locator("[data-player-market-chart-latest]")).toHaveText("ECO 8.1251");
    await marketPage.getByRole("img", { name: `Recorded price observations for ${asset.companyName}` }).evaluate((chart) => chart.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: testInfo.outputPath("market-story-history.png"), animations: "disabled", scale: "css" });
    const navigation = page.locator(mobile ? ".player-terminal-mobile-nav" : ".player-terminal-left-menu");
    await navigation.getByRole("button", { name: "Work", exact: true }).press("Enter");
    const work = page.getByRole("navigation", { name: "Work sections" });
    await work.getByRole("button", { name: "Chronicle", exact: true }).press("Enter");
    const chronicle = page.locator('[data-page="chronicle"]');
    await expect(chronicle.getByText("No Story decisions have been recorded yet.")).toBeVisible();
    if (lostReply) {
      await chronicle.getByRole("button", { name: "Story deliveries" }).press("Enter");
      const card = chronicle.locator("article").filter({ hasText: storyDelivery.title });
      await card.getByText("Related Story choices", { exact: true }).press("Enter");
    } else await chronicle.getByRole("button", { name: "Pending choices" }).press("Enter");
    await chronicle.getByRole("button", { name: `Continue ${title} in Contracts` }).press("Enter");

    const detail = page.locator(".player-terminal-contract-detail");
    await expect(detail.getByRole("heading", { name: title })).toBeVisible();
    await expect(detail.getByText(originalStoryPresentation.question, { exact: true })).toBeVisible();
    await detail.getByRole("radio", { name: /Multilateral governance/ }).check();
    await detail.getByRole("textbox", { name: "Your explanation" }).fill(explanation);
    const choice = detail.getByRole("button", { name: "Save choice" });
    await choice.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath("market-story-reviewed-choice.png"), animations: "disabled", scale: "css" });
    await choice.press("Enter");
    if (lostReply) {
      const check = detail.getByRole("button", { name: "Check saved response" });
      await expect(check).toBeFocused();
      await expect(choice).toBeDisabled();
      await expect(detail.getByRole("textbox", { name: "Your explanation" })).toHaveValue(explanation);
      await check.press("Enter");
    } else {
      const conversation = page.getByRole("dialog", { name: "Story conversation" });
      await expect(conversation).toContainText("Your choice was saved.");
      await conversation.getByRole("button", { name: "Continue" }).press("Enter");
    }
    await expect(detail.getByRole("heading", { name: title })).toBeVisible({ timeout: 7_000 });
    await expect(detail).toContainText("Decision committed");
    await expect(detail).toContainText("Multilateral governance");
    await expect(detail).toContainText(explanation);
    await expect(detail).not.toContainText("Independent regional councils");
    await expect(detail.locator("form")).toHaveCount(0);
    const exactRow = page.locator(`[data-player-contract-select="${storyContractKey}"]`);
    await expect(exactRow).toBeFocused();
    await expect(page.locator('[data-player-contract-tab="Submitted"]')).toHaveAttribute("aria-pressed", "true");
    await exactRow.press("Enter");
    await expect(detail.getByRole("heading", { name: title })).toBeVisible();
    await detail.getByText("Multilateral governance", { exact: true }).evaluate((selected) => selected.scrollIntoView({ block: "center" }));
    expect(await detail.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("market-story-contract-result.png"), animations: "disabled", scale: "css" });
    expect(observed.submissions).toEqual([{ evidencePayload, storyContractRef }]);

    archived = true;
    await page.getByRole("button", { name: "View Chronicle" }).press("Enter");
    const entry = chronicle.locator("article").filter({ has: page.getByRole("heading", { name: originalStoryPresentation.sceneTitle }) });
    await expect(entry).toBeVisible();
    const beforeReload = observed.requests.length;
    await page.reload();
    await expect(entry.getByRole("heading", { name: originalStoryPresentation.sceneTitle })).toBeVisible();
    expect(observed.requests.length).toBeGreaterThan(beforeReload);
    await expect(entry.locator("time")).toHaveAttribute("datetime", decidedAt);
    await expect(entry).toContainText("Multilateral governance");
    await entry.getByText("Recorded details", { exact: true }).press("Enter");
    await expect(entry.getByText(explanation, { exact: true })).toBeVisible();
    await entry.getByText("Your saved explanation", { exact: true }).evaluate((label) => label.scrollIntoView({ block: "center" }));
    expect(await entry.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("market-story-chronicle-reload.png"), animations: "disabled", scale: "css" });
    expect(observed.methods.filter((method) => method !== "GET")).toEqual(["POST"]);
  });
}
