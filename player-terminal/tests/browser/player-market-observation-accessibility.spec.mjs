import { expect, test } from "@playwright/test";
import { openChronicleFixture } from "../fixtures/chronicle-browser.mjs";

const start = Date.parse("2026-12-11T04:00:00.000Z");
const asset = { assetId: "ARC", ticker: "ARC", companyName: "Arc Materials and Regional Logistics · 아크 소재와 물류 연구소",
  sector: "Research", listingCurrencyCode: "ECO", currentPrice: 8.1251, currentPriceDecimal: "8.1251" };
const point = (tickIndex, minute, priceDecimal, { milliseconds = 0, resolution } = {}) => ({
  tickIndex, price: Number(priceDecimal), priceDecimal, createdAt: new Date(start + minute * 60_000 + milliseconds).toISOString(),
  ...(resolution && { resolution }),
});
const archived = { ...point(1, 0, "99999999999999.9999", { resolution: "5m" }),
  openDecimal: "99999999999999.9998", highDecimal: "99999999999999.9999", lowDecimal: "0.0000", closeDecimal: "99999999999999.9999" };
const first = { ...point(2, 10, "0.0000", { resolution: "5m" }), openDecimal: "0.0049", highDecimal: "invalid", closeDecimal: null };
const records = [archived, first, ...Array.from({ length: 26 }, (_, index) => ({
  ...point(index + 3, index + 15, "8.1251", { milliseconds: 321 }), ...(index === 0 && { openDecimal: "8.0000" }),
}))];
const chartPrice = (page) => page.locator("[data-player-market-chart-latest]");
const chartGuide = (page) => page.locator("[data-player-market-chart-guide]");
const chartInspection = (page) => page.locator("[data-player-market-chart-inspection]");
const range = (page, key) => page.locator(`[data-player-local-action="chart-range"][data-range="${key}"]`);
const observationView = (page) => page.locator("[data-player-market-observations]");
const scopedRows = (page) => observationView(page).locator("tbody tr");
const rowKey = (record) => `${record.tickIndex}|${record.createdAt}|${record.resolution || "sample"}`;
const dataRow = (page, record) => page.locator(`[data-player-market-observation="${rowKey(record)}"]`);
const inspected = (page) => observationView(page).locator("[data-inspected]");
const checked = (page) => page.locator("[data-player-market-history-status]");
const refresh = (page) => page.getByRole("button", { name: "Refresh price history" });
const comparison = (page) => page.getByRole("region", { name: "Price change in this range" });
const priceChange = (page) => comparison(page).locator("[data-player-market-range-change]");
const observedPrice = (row) => row.locator("[data-player-market-observation-price]");

const deliveryId = `ndl_${"a".repeat(32)}`;
const at = "2026-12-11T04:03:01.123456Z";
const briefing = { deliveryId, notificationId: `ntf_${"a".repeat(32)}`, title: "A new voyage briefing",
  summary: "The river delegates will return for the next review.", priority: "major", displayMode: "modal_immediate",
  publishedAt: at, deliveredAt: at, seenAt: null, acknowledgedAt: null, dismissedAt: null, requiresAcknowledgement: true,
  content: { videoAssetKey: "observation-story-fixture", act: 2, sequence: 1 } };

test.use({ locale: "en-US", timezoneId: "America/Los_Angeles" });
test.describe.configure({ timeout: 60_000 });
test.beforeEach(async ({ page }, testInfo) => {
  await page.clock.install();
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
});

async function keyboardActivate(control) {
  await control.focus();
  await expect(control).toBeFocused();
  await control.press("Enter");
}

async function expectContained(page) {
  const geometry = await observationView(page).evaluate((element) => {
    const scroller = element.querySelector("[role=region]");
    const picker = element.querySelector("select");
    return { documentOverflow: document.documentElement.scrollWidth - window.innerWidth,
      tableOverflow: scroller.scrollWidth - scroller.clientWidth, pickerHeight: picker.getBoundingClientRect().height };
  });
  expect(geometry.documentOverflow).toBeLessThanOrEqual(1);
  expect(geometry.tableOverflow).toBeLessThanOrEqual(1);
  expect(geometry.pickerHeight).toBeGreaterThanOrEqual(44);
}

test("installed Market exposes the exact chart range and keeps the inspected record and keyboard focus through updates and Story", async ({ page, baseURL }, testInfo) => {
  let history = records;
  let showBriefing = false;
  const observed = await openChronicleFixture(page, baseURL, {
    routeName: "market", noChronicle: true,
    market: { assets: [asset], respond(selected, url) {
      expect(url.searchParams.get("historyLimit")).toBe("200");
      return { json: { ok: true, asset: selected, history } };
    } },
    story: { deliveryId, list() { return showBriefing ? [briefing] : []; }, confirm({ action }) {
      if (action === "acknowledged") showBriefing = false;
      return { ok: true, action, delivery: { ...briefing, seenAt: at, acknowledgedAt: action === "acknowledged" ? at : null } };
    } },
  });
  await expect(chartPrice(page)).toHaveText("ECO 8.1251");
  await expect(priceChange(page)).toHaveText("ECO -99,999,999,999,991.8748");
  await expect(comparison(page).locator("time").first()).toHaveAttribute("datetime", archived.createdAt);
  await expect(comparison(page).locator("time").nth(1)).toHaveAttribute("datetime", "2026-12-11T04:05:00.000Z");
  await expect(comparison(page)).toContainText("5-minute archive close");
  await expect(comparison(page).locator("time").last()).toHaveAttribute("datetime", records.at(-1).createdAt);
  await comparison(page).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("market-range-comparison-archive.png"), scale: "css" });
  const summary = observationView(page).locator("summary");
  await keyboardActivate(summary);
  const picker = page.getByRole("combobox", { name: "Inspect an observation" });
  const tableRegion = observationView(page).getByRole("region", { name: "Recorded price data" });
  const table = page.getByRole("table", { name: "Price observations in the selected range" });
  await expect(summary).toBeFocused();
  await expect(table).toHaveAccessibleDescription(/28 recorded observations.*1 gap in loaded history.*Loaded history only.*ECO/);
  await expect(scopedRows(page)).toHaveCount(28);
  await expect(observedPrice(dataRow(page, archived))).toHaveText("ECO 99,999,999,999,999.9999");
  const completeArchive = dataRow(page, archived).locator('[aria-label="Archived prices"]');
  await expect(completeArchive.locator("dt")).toHaveText(["Open", "High", "Low", "Close"]);
  await expect(completeArchive.locator("dd")).toHaveText(["ECO 99,999,999,999,999.9998", "ECO 99,999,999,999,999.9999", "ECO 0", "ECO 99,999,999,999,999.9999"]);
  await expect(dataRow(page, archived).locator("time").first()).toHaveAttribute("datetime", "2026-12-11T04:00:00.000Z");
  await expect(dataRow(page, archived).locator("time").last()).toHaveAttribute("datetime", "2026-12-11T04:05:00.000Z");
  await expect(dataRow(page, archived)).toContainText("5-minute archive");
  await expect(dataRow(page, first)).toContainText("Gap in loaded history before this observation");
  await expect(observedPrice(dataRow(page, first))).toHaveText("ECO 0");
  await expect(dataRow(page, first).locator("dd")).toHaveText(["ECO 0.0049", "Unavailable", "Unavailable", "Unavailable"]);
  await expect(dataRow(page, records[2]).locator("dl")).toHaveCount(0);
  await picker.focus();
  await expect(picker).toBeFocused();
  await picker.press("Tab");
  await expect(tableRegion).toBeFocused();
  await picker.selectOption(rowKey(archived));
  await expect(inspected(page)).toHaveAttribute("data-player-market-observation", rowKey(archived));
  await expect(chartGuide(page)).toHaveAttribute("data-observation-key", rowKey(archived));
  await expect(chartInspection(page)).toHaveText("2026-12-11 04:00:00 UTC to 2026-12-11 04:05:00 UTC · 5-minute archive · ECO 99,999,999,999,999.9999");
  await expect(observationView(page).getByRole("status")).toContainText("5-minute archive · 2026-12-11 04:00:00 UTC to 2026-12-11 04:05:00 UTC");
  await expectContained(page);
  await picker.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("market-archived-observation.png"), scale: "css" });

  await keyboardActivate(range(page, "recent"));
  await expect(range(page, "recent")).toHaveAttribute("aria-pressed", "true");
  await expect(range(page, "recent")).toBeFocused();
  await expect(scopedRows(page)).toHaveCount(24);
  await expect(priceChange(page)).toHaveText("ECO 0");
  await expect(comparison(page).locator("time").first()).toHaveAttribute("datetime", records.at(-24).createdAt);
  await expect(dataRow(page, archived)).toHaveCount(0);
  await expect(chartGuide(page)).toBeHidden();
  await expect(observationView(page).getByRole("status")).toHaveText("The selected observation is outside the loaded data for this range.");
  const selected = records.at(-2);
  await picker.selectOption(rowKey(selected));
  await picker.focus();
  await expect(inspected(page).locator("time")).toHaveAttribute("datetime", selected.createdAt);
  const exactRow = await inspected(page).elementHandle();
  const before = observed.paths.filter((path) => path.endsWith("/stocks/assets/ARC")).length;
  const newRecord = point(29, 41, "8.2502", { milliseconds: 654 });
  history = [...history, newRecord];
  await page.clock.fastForward(15_150);
  await expect.poll(() => observed.paths.filter((path) => path.endsWith("/stocks/assets/ARC")).length).toBeGreaterThan(before);
  await expect(chartPrice(page)).toHaveText("ECO 8.2502");
  await expect(priceChange(page)).toHaveText("ECO +0.1251");
  await expect(comparison(page).locator("time").last()).toHaveAttribute("datetime", newRecord.createdAt);
  await expect(scopedRows(page)).toHaveCount(24);
  await expect(scopedRows(page).last().locator("time")).toHaveAttribute("datetime", newRecord.createdAt);
  await expect(inspected(page)).toHaveAttribute("data-player-market-observation", rowKey(selected));
  await expect(chartGuide(page)).toHaveAttribute("data-observation-key", rowKey(selected));
  expect(await exactRow.evaluate((row) => row.isConnected && row.hasAttribute("data-inspected"))).toBe(true);
  await expect(picker).toBeFocused();

  const scrollTop = await tableRegion.evaluate(async (element) => {
    element.scrollTop = element.scrollHeight;
    await new Promise(requestAnimationFrame);
    return element.scrollTop;
  });
  expect(scrollTop).toBeGreaterThan(0);
  await picker.scrollIntoViewIfNeeded();
  await expect(picker).toBeInViewport({ ratio: 0.95 });
  showBriefing = true;
  await page.clock.fastForward(10_150);
  const story = page.getByRole("dialog", { name: briefing.title });
  await expect(story).toBeVisible();
  await keyboardActivate(story.getByRole("button", { name: "Acknowledge and continue" }));
  await expect(story).toHaveCount(0);
  await expect(range(page, "recent")).toHaveAttribute("aria-pressed", "true");
  await expect(observationView(page)).toHaveJSProperty("open", true);
  await expect(priceChange(page)).toHaveText("ECO +0.1251");
  await expect(inspected(page)).toHaveAttribute("data-player-market-observation", rowKey(selected));
  await expect(chartGuide(page)).toHaveAttribute("data-observation-key", rowKey(selected));
  await expect(picker).toBeFocused();
  await expect(picker).toBeInViewport({ ratio: 0.95 });
  expect(await tableRegion.evaluate((element) => element.scrollTop)).toBe(scrollTop);
  await expectContained(page);
  await page.screenshot({ path: testInfo.outputPath("market-inspected-observation-after-story.png"), scale: "css" });

  const subsequent = Array.from({ length: 24 }, (_, index) => point(index + 30, index + 42, "8.3503"));
  history = [...history, ...subsequent];
  await page.clock.fastForward(15_150);
  await expect(chartPrice(page)).toHaveText("ECO 8.3503");
  await expect(range(page, "recent")).toHaveAttribute("aria-pressed", "true");
  await expect(scopedRows(page)).toHaveCount(24);
  await expect(inspected(page)).toHaveCount(0);
  await expect(chartGuide(page)).toBeHidden();
  await expect(observationView(page).getByRole("status")).toHaveText("The selected observation is outside the loaded data for this range.");
  await expect(picker).toHaveValue("");
  await expect(picker).toBeFocused();
  expect(observed.storyWrites.map(({ action }) => action)).toEqual(["seen", "acknowledged"]);
  expect(observed.paths.filter((_, index) => observed.methods[index] === "POST")).toEqual(Array(2).fill(`/players/me/story-deliveries/${deliveryId}/state`));
});

test("installed Market chart previews and pins only real observations with mouse or touch", async ({ page, baseURL }, testInfo) => {
  const observed = await openChronicleFixture(page, baseURL, {
    routeName: "market", noChronicle: true,
    market: { assets: [asset], respond: (selected) => ({ json: { ok: true, asset: selected, history: records } }) },
  });
  const plot = page.locator("[data-player-market-chart-plot]");
  const mobile = testInfo.project.name.includes("mobile");
  await expect(chartPrice(page)).toHaveText("ECO 8.1251");
  await plot.scrollIntoViewIfNeeded();
  const bounds = await plot.boundingBox();
  const atX = (value) => bounds.x + bounds.width * value / 720;
  const y = bounds.y + bounds.height * 0.6;
  const firstHistoryX = 18 + (Date.parse(first.createdAt) - start) / (Date.parse(records.at(-1).createdAt) - start) * 684;
  async function tapOrClick(x) {
    await plot.scrollIntoViewIfNeeded();
    const { width, height } = await plot.boundingBox();
    const options = { position: { x: width * x / 720, y: height * 0.6 } };
    if (mobile) await plot.tap(options);
    else await plot.click(options);
  }

  await tapOrClick(18);
  await expect(chartGuide(page)).toHaveAttribute("data-observation-key", rowKey(archived));
  await expect(chartInspection(page)).toContainText("5-minute archive · ECO 99,999,999,999,999.9999");
  if (!mobile) {
    await page.mouse.move(atX(firstHistoryX), y);
    await expect(chartGuide(page)).toHaveAttribute("data-observation-key", rowKey(first));
    await expect(chartInspection(page)).toContainText("5-minute archive · ECO 0");
    await page.mouse.move(atX((18 + firstHistoryX) / 2), y);
    await expect(chartGuide(page)).toBeHidden();
    await page.mouse.move(atX(18), Math.max(1, bounds.y - 5));
    await expect(chartGuide(page)).toHaveAttribute("data-observation-key", rowKey(archived));
  }
  await tapOrClick((18 + firstHistoryX) / 2);
  await keyboardActivate(observationView(page).locator("summary"));
  const picker = page.getByRole("combobox", { name: "Inspect an observation" });
  await expect(picker).toHaveValue(rowKey(archived));
  await tapOrClick(firstHistoryX);
  await expect(picker).toHaveValue(rowKey(first));
  await expect(inspected(page)).toHaveAttribute("data-player-market-observation", rowKey(first));
  await expect(chartGuide(page)).toHaveAttribute("data-observation-key", rowKey(first));
  await expect(chartInspection(page)).toContainText("5-minute archive · ECO 0");
  await plot.evaluate(async (element) => {
    element.parentElement.scrollIntoView({ block: "center", behavior: "instant" });
    await new Promise(requestAnimationFrame);
  });
  await page.screenshot({ path: testInfo.outputPath("market-chart-inspection.png"), scale: "css" });
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});

test("installed Market distinguishes missing, confirmed empty, one recorded zero and retained history", async ({ page, baseURL }, testInfo) => {
  let phase = "unavailable";
  const zero = point(7, 11, "0.0000", { milliseconds: 603 });
  const observed = await openChronicleFixture(page, baseURL, {
    routeName: "market", noChronicle: true,
    market: { assets: [asset], respond(selected) {
      if (phase === "unavailable") return { status: 503, json: { ok: false, code: "SERVICE_UNAVAILABLE" } };
      return { json: { ok: true, asset: selected, history: phase === "empty" ? [] : [zero] } };
    } },
  });
  const panel = page.locator(".player-terminal-chart-panel");
  await expect(panel.getByText("We couldn’t load price history. Try again.")).toBeVisible();
  await expect(panel.getByText("History unavailable", { exact: true })).toBeVisible();
  await expect(comparison(page)).toBeHidden();
  await expect(observationView(page)).toBeHidden();
  phase = "empty";
  await keyboardActivate(refresh(page));
  await expect(panel.getByText("No prices recorded", { exact: true })).toBeVisible();
  await expect(comparison(page)).toBeHidden();
  await expect(observationView(page)).toBeHidden();
  phase = "known";
  await keyboardActivate(refresh(page));
  await expect(chartPrice(page)).toHaveText("ECO 0");
  await expect(priceChange(page)).toHaveText("Only one price recorded");
  await keyboardActivate(observationView(page).locator("summary"));
  await expect(scopedRows(page)).toHaveCount(1);
  await expect(dataRow(page, zero).locator("time")).toHaveAttribute("datetime", zero.createdAt);
  await expect(dataRow(page, zero).getByRole("cell")).toHaveText("ECO 0");
  phase = "unavailable";
  await keyboardActivate(refresh(page));
  await expect(checked(page)).toHaveText("Last loaded history");
  await expect(comparison(page)).toHaveAccessibleDescription(/Last loaded history/);
  await expect(page.getByRole("table", { name: "Price observations in the selected range" })).toHaveAccessibleDescription(/1 recorded observation.*Last loaded history/);
  await expect(scopedRows(page)).toHaveCount(1);
  await expect(dataRow(page, zero).getByRole("cell")).toHaveText("ECO 0");
  await expectContained(page);
  await observationView(page).locator("summary").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("market-last-loaded-zero.png"), scale: "css" });
  expect(observed.methods.every((method) => method === "GET")).toBe(true);
});
