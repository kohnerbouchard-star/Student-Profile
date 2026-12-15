import { expect, test } from "@playwright/test";
import { openChronicleFixture } from "../fixtures/chronicle-browser.mjs";

const asset = { assetId: "ARC", ticker: "ARC", companyName: "Arc Materials and Regional Logistics · 아크 소재와 물류 연구소",
  sector: "Research", listingCurrencyCode: "ECO", currentPrice: 8.1251, currentPriceDecimal: "8.1251" };
const sample = (tickIndex, milliseconds, priceDecimal) => ({
  tickIndex, priceDecimal, price: Number(priceDecimal),
  createdAt: new Date(Date.parse("2026-12-15T03:00:00Z") + milliseconds).toISOString(),
});
const archive = { ...sample(6, -432_000_000, "7.1251"), resolution: "5m" };
const original = [archive, sample(7, 750, "7.6251"), sample(12, 250, "7.1251"), sample(15, 2250, "8.1251")];
const key = `6|${archive.createdAt}|5m`;

async function openMarket(page, baseURL) {
  let history = original;
  await page.clock.install();
  const observed = await openChronicleFixture(page, baseURL, {
    routeName: "market", noChronicle: true,
    market: { assets: [asset], respond: (selected) => history ? { json: { ok: true, asset: selected, history } }
      : { status: 403, json: { code: "PERMISSION_DENIED" } } },
  });
  const latest = page.locator("[data-player-market-chart-latest]");
  await expect(latest).toHaveText("ECO 8.1251");
  await page.locator("#playerMarketObservationSummary").click();
  const picker = page.getByRole("combobox", { name: "Inspect an observation" });
  await picker.selectOption(key);
  const guide = page.locator("[data-player-market-chart-guide]");
  await expect(guide).toHaveAttribute("data-observation-key", key);
  const group = page.getByRole("group", { name: "Price history range" });
  const zoom = group.getByRole("button", { name: "Since last gap" });
  const all = group.getByRole("button", { name: "All observations" });
  await expect(zoom).toBeVisible();
  await zoom.focus();
  await zoom.press("Enter");
  await expect(zoom).toBeFocused();
  await expect(zoom).toHaveAttribute("aria-pressed", "true");
  await expect(picker).toHaveValue("");
  await expect(guide).toBeHidden();
  await expect(page.locator("[data-player-market-observation-selection]")).toContainText("outside");
  const publish = async (next, retry) => {
    history = next;
    if (retry) await retry.press("Enter");
    else await page.clock.fastForward(15_150);
    if (next) await expect(latest).toHaveText(`ECO ${next.at(-1).priceDecimal}`);
    else await expect(page.getByText("You don’t have permission to view this asset’s price history.")).toBeVisible();
  };
  return { observed, picker, guide, group, zoom, all, publish };
}

test("Since last gap fits real timestamps and retains an older selection across refresh", async ({ page, baseURL }, testInfo) => {
  const { observed, picker, guide, group, zoom, all, publish } = await openMarket(page, baseURL);
  await expect(page.locator(".player-terminal-chart-line")).toHaveAttribute("d", "M18.00,242.00 L189.00,130.00 L702.00,18.00");
  await expect(page.locator("[data-player-market-range-change]")).toHaveText("ECO +1");
  await expect(picker.locator("option")).toHaveCount(4);
  await expect(picker.locator("option").nth(1)).toHaveAttribute("value", `12|${original[2].createdAt}|sample`);
  const previous = await zoom.elementHandle();
  await publish([...original, sample(16, 3300, "8.0249")]);
  await expect(zoom).toBeFocused();
  expect(await zoom.evaluate((button, prior) => button === prior, previous)).toBe(true);
  await expect(picker.locator("option")).toHaveCount(5);
  await group.evaluate((element) => element.scrollIntoView({ block: "start", behavior: "instant" }));
  await expect(group).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("since-last-gap.png"), scale: "css" });
  expect(await group.evaluate((element) => document.documentElement.scrollWidth <= window.innerWidth
    && [...element.children].every((button) => button.getBoundingClientRect().height >= 44))).toBe(true);
  await all.click();
  await expect(picker).toHaveValue(key);
  await expect(guide).toHaveAttribute("data-observation-key", key);
  await expect(page.locator("[data-inspected]")).toHaveAttribute("data-player-market-observation", key);
  expect(observed.methods).not.toContain("POST");
});

test("a denied read clears the filtered pin before the same records return", async ({ page, baseURL }) => {
  const { picker, guide, group, all, publish } = await openMarket(page, baseURL);
  await publish(null);
  const refresh = page.getByRole("button", { name: "Refresh price history" });
  await expect(refresh).toBeFocused();
  await expect(group).toHaveCount(0);
  await expect(page.locator("[data-player-market-chart-history]")).toHaveAttribute("data-player-market-chart-history", "[]");
  await expect(page.locator("[data-player-market-observation]")).toHaveCount(0);
  await publish(original, refresh);
  await expect(refresh).toBeFocused();
  await all.click();
  await expect(picker).toHaveValue("");
  await expect(guide).toBeHidden();
  const notice = page.locator("[data-player-market-observation-selection]");
  await expect(notice).toBeHidden();
  await expect(notice).toHaveText("");
});

test("a removed range hands off focus and an evicted observation stays cleared", async ({ page, baseURL }) => {
  const { picker, guide, group, zoom, all, publish } = await openMarket(page, baseURL);
  const tail = Array.from({ length: 25 }, (_, i) => sample(16 + i, 4000 + i * 1000, "8.0249"));
  await publish([...original, ...tail]);
  await expect(group.getByRole("button", { name: "Last 24 observations" })).toBeVisible();
  await expect(zoom).toBeFocused();
  // The history owner retains earlier ticks outside the returned window.
  // Replace the overlapping archive with a different observation of tick 6.
  await publish([sample(6, 0, "7.0125"), ...original.slice(1), ...tail, sample(41, 29000, "8.2301")]);
  await expect(zoom).toHaveCount(0);
  await expect(all).toBeFocused();
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await publish([archive, ...original.slice(1), ...tail, sample(42, 30000, "8.3261")]);
  await expect(zoom).toBeVisible();
  await all.click();
  await expect(picker).toHaveValue("");
  await expect(guide).toBeHidden();
});
