import { expect, test } from "@playwright/test";

const ROUTES = [
  "dashboard",
  "world",
  "news",
  "market",
  "portfolio",
  "business",
  "contracts",
  "store",
  "marketplace",
  "inventory",
  "crafting",
  "banking",
  "loans",
  "messages",
  "progression",
  "profile"
];

async function openTerminal(page, route = "dashboard") {
  await page.goto(`/#${route}`);
  await expect(page.locator("#player-main-content")).toBeVisible();
  await expect(page.locator(".player-terminal-page")).toBeVisible();
}

async function horizontalOverflow(page) {
  return page.evaluate(() => ({
    document: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    body: document.body.scrollWidth - document.body.clientWidth
  }));
}

test("all approved routes render in the actual application", async ({ page }) => {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  for (const route of ROUTES) {
    await openTerminal(page, route);
    await expect(page).toHaveURL(new RegExp(`#${route}$`));
    await expect(page.locator(".player-terminal-page")).not.toContainText("undefined");
    await expect(page.locator(".player-terminal-route-error")).toHaveCount(0);
  }

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("World onboarding and travel lifecycle is keyboard-operable", async ({ page }) => {
  await page.addInitScript(() => {
    globalThis.ECONOVARIA_PLAYER_TERMINAL_CONFIG = {
      usePreviewData: true,
      simulatePreviewWrites: true,
      preserveProductSurface: true,
    };
  });
  await page.goto("/?preview=1#world");
  await expect(page.getByRole("heading", { name: "Campaign, geography, and travel" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Choose how you begin" })).toBeVisible();

  const questions = page.locator(".player-world-questionnaire fieldset");
  expect(await questions.count()).toBe(6);
  for (let index = 0; index < 6; index += 1) {
    const option = questions.nth(index).locator('input[type="radio"]').first();
    await option.focus();
    await page.keyboard.press("Space");
  }
  await expect(questions.locator('input:checked')).toHaveCount(6);
  await page.getByRole("button", { name: "Submit answers", exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: "Analyst" })).toBeVisible();

  const destination = page.locator('form[data-world-form="travelQuote"] select[name="toLocationId"]');
  await destination.selectOption("loc_valerion_capital_v1");
  const destinationLabel = (await destination.locator("option:checked").innerText()).split(" · ")[0];
  expect(destinationLabel).toMatch(/Valerion/i);
  await page.getByRole("button", { name: "Get a travel quote", exact: true }).press("Enter");
  const quote = page.locator('form[data-world-form="travelExecute"]');
  await expect(quote.getByRole("heading", { name: "Review travel quote", exact: true })).toBeVisible();
  await expect(quote).toContainText(destinationLabel);
  await expect(quote).toContainText("Quoted cost");
  await expect(quote).toContainText("Expires");
  await expect(quote.locator('input[name="quoteId"]')).toHaveValue(/^trq_[0-9a-f]{32}$/);
  await quote.getByRole("button", { name: "Confirm travel", exact: true }).press("Enter");
  await expect(page.getByText("ACTIVE JOURNEY")).toBeVisible();
  await page.getByRole("button", { name: "Complete eligible arrival", exact: true }).press("Enter");
  await expect(page.locator("#world-travel-title")).toHaveText(destinationLabel);
  await expect(page.locator(".player-world-journey")).toHaveCount(0);
  await expect(destination.locator('option[value="loc_valerion_capital_v1"]')).toHaveCount(0);

  await page.locator('form[data-world-form="residencyRequest"] select[name="countryId"]').selectOption("valerion");
  await page.getByRole("button", { name: "Request residency review", exact: true }).press("Enter");
  await expect(page.getByText("Request pending")).toBeVisible();

  const overflow = await horizontalOverflow(page);
  expect(overflow.document).toBeLessThanOrEqual(1);
  expect(overflow.body).toBeLessThanOrEqual(1);
  await expect(page.locator(".player-world-page-status")).toHaveAttribute("aria-live", "polite");
});

test("shell has one main landmark and an operational skip link", async ({ page }) => {
  await openTerminal(page);
  await expect(page.locator("main")).toHaveCount(1);
  await expect(page.locator("#player-main-content")).toHaveAttribute("tabindex", "-1");
  const skip = page.locator('a[href="#player-main-content"]');
  await expect(skip).toHaveCount(1);
  await skip.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#player-main-content")).toBeFocused();
  await expect(page).toHaveURL(/#dashboard$/, "Skip navigation must not replace the application route hash.");
});

test("country map is keyboard operable and restores focus", async ({ page }) => {
  await openTerminal(page, "dashboard");
  const country = page.locator(".player-terminal-country-region").first();
  await country.focus();
  await expect(country).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.locator('.player-terminal-country-modal[role="dialog"]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(page.locator(".player-terminal-app-root")).toHaveAttribute("aria-hidden", "true");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(country).toBeFocused();
});

test("message drafts survive thread rerenders in memory", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "Two-pane draft behavior is covered on desktop Chromium.");
  await openTerminal(page, "messages");
  const threads = page.locator("[data-player-message-thread]");
  expect(await threads.count()).toBeGreaterThan(1);
  const firstThread = threads.nth(0);
  const firstThreadId = await firstThread.getAttribute("data-player-message-thread");
  const secondThread = threads.nth(1);
  const draft = `Unsent draft ${Date.now()}`;
  await page.locator('form[data-endpoint="messageSend"] textarea[name="body"]').fill(draft);
  await secondThread.click();
  await expect(page.locator('form[data-endpoint="messageSend"] textarea[name="body"]')).toHaveValue("");
  await page.locator(`[data-player-message-thread="${firstThreadId}"]`).click();
  await expect(page.locator('form[data-endpoint="messageSend"] textarea[name="body"]')).toHaveValue(draft);
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((key) => /draft/i.test(key)));
  expect(stored).toEqual([]);
});

test("Store purchase opens quote selection before confirmation", async ({ page }) => {
  await openTerminal(page, "store");
  const purchase = page.locator("[data-player-purchase]:not([disabled])").first();
  await purchase.focus();
  await purchase.click();
  const dialog = page.locator('[aria-labelledby="storePurchaseModalTitle"]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(dialog).toContainText("QUOTE REQUIRED");
  await expect(dialog.locator("[data-player-store-quantity]")).toBeVisible();
  await expect(dialog.locator("[data-player-store-review]")).toBeVisible();
  await expect(dialog.locator("[data-player-store-confirm]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(purchase).toBeFocused();
});

test("C3E immediate Stock ticket replaces the retired limit-order interface", async ({ page }) => {
  await openTerminal(page, "market");

  await expect(page.locator('form[data-player-form="market-order"]')).toHaveCount(0);
  await expect(page.locator('select[name="orderType"]')).toHaveCount(0);
  await expect(page.locator('input[name="limitPrice"]')).toHaveCount(0);

  const buy = page.locator('form[data-player-form="market-buy"]');
  const sell = page.locator('form[data-player-form="market-sell"]');
  await expect(buy).toBeVisible();
  await expect(sell).toBeVisible();
  await expect(buy).toHaveAttribute("data-player-market-order-form", "buy-quote");
  await expect(sell).toHaveAttribute("data-player-market-order-form", "sell-review");
  await expect(buy.locator('input[name="action"]')).toHaveValue("create_buy_quote");
  await expect(sell.locator('input[name="action"]')).toHaveValue("settle_sell");
  await expect(buy.locator('select[name="sourceAccountKey1"]')).toBeVisible();
  await expect(buy.locator('select[name="sourceAccountKey2"]')).toBeVisible();
  await expect(buy.locator('select[name="sourceAccountKey3"]')).toBeVisible();
  await expect(sell.locator('select[name="destinationAccountKey"]')).toBeVisible();
  await expect(buy.locator("[data-player-market-estimated-total]")).toBeVisible();
  await expect(buy.locator("[data-player-market-funded-total]")).toBeVisible();
  await expect(buy.locator("[data-player-market-remaining-total]")).toBeVisible();
  await expect(buy.getByRole("button", { name: "Get a buy quote", exact: true })).toBeVisible();
  await expect(sell.getByRole("button", { name: /Review sale/i })).toBeVisible();
  await expect(buy.getByText("Review a buy quote first", { exact: true })).toBeVisible();
  await expect(buy.getByText("The quote shows the price, what each account will pay, and when the quote expires.", { exact: true })).toBeVisible();
});

test("Market listings contain long company names and their metadata", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openTerminal(page, "market");
  const result = await page.locator(".player-terminal-asset-list").evaluate(async (list) => {
    await document.fonts.ready;
    const [asset, nextAsset] = list.querySelectorAll(".player-terminal-asset-row");
    asset.querySelector(".player-terminal-asset-name").textContent =
      "글로벌 경제 협력 연구 기술 국제 시장 분석 Novaria Systems International Exchange";
    const [identity] = asset.getElementsByClassName("player-terminal-asset-identity");
    return {
      metadataBottom: identity.getBoundingClientRect().bottom,
      rowBottom: asset.getBoundingClientRect().bottom,
      nextTop: nextAsset.getBoundingClientRect().top,
      documentWidth: document.documentElement.scrollWidth,
    };
  });
  expect(result.metadataBottom).toBeLessThan(result.rowBottom);
  expect(result.rowBottom).toBeLessThan(result.nextTop);
  expect(result.documentWidth).toBe(320);
});

test("market search and Banking export work; undated Market fixtures do not produce a price graph", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "Local control workflow is proved once in desktop Chromium.");
  await openTerminal(page, "market");

  const searchToggle = page.locator('[data-player-local-action="market-search"]');
  await expect(searchToggle).toHaveAttribute("aria-expanded", "false");
  await searchToggle.click();
  await expect(searchToggle).toHaveAttribute("aria-expanded", "true");
  const search = page.locator("[data-player-market-search]");
  await expect(search).toBeFocused();
  await search.fill("no-such-instrument-value");
  await expect(page.locator(".player-terminal-asset-row:visible")).toHaveCount(0);
  await expect(page.locator("[data-player-market-search-empty]")).toBeVisible();
  await search.fill("");
  expect(await page.locator(".player-terminal-asset-row:visible").count()).toBeGreaterThan(0);
  await search.press("Escape");
  await expect(search).toBeHidden();
  await expect(searchToggle).toHaveAttribute("aria-expanded", "false");
  await expect(searchToggle).toBeFocused();

  const market = page.locator('[data-page="market"]');
  await expect(market.getByText("History unavailable", { exact: true })).toBeVisible();
  await expect(market.locator(".player-terminal-chart-line")).toHaveCount(0);
  await expect(market.locator('[data-player-local-action="chart-range"]')).toHaveCount(0);

  await openTerminal(page, "banking");
  const exportButton = page.locator('[data-player-local-action="download-transactions"]');
  await expect(exportButton).toBeEnabled();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportButton.click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^econovaria-transactions-\d{4}-\d{2}-\d{2}\.csv$/);
});

test("mobile viewport has no page-level horizontal overflow", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.includes("mobile"), "Mobile reflow is covered by the mobile Chromium project.");
  await openTerminal(page, "dashboard");
  const overflow = await horizontalOverflow(page);
  expect(overflow.document).toBeLessThanOrEqual(1);
  expect(overflow.body).toBeLessThanOrEqual(1);
  await expect(page.locator(".player-terminal-mobile-nav")).toBeVisible();
});

test("zoom-equivalent narrow layout preserves reflow and critical controls", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "Zoom-equivalent reflow is covered once in desktop Chromium.");
  await page.setViewportSize({ width: 640, height: 900 });
  await openTerminal(page, "contracts");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect(page.getByRole("heading", { name: "Contracts" })).toBeVisible();
  await expect(page.locator(".player-terminal-mobile-nav")).toBeVisible();
  const overflow = await horizontalOverflow(page);
  expect(overflow.document).toBeLessThanOrEqual(1);
  expect(overflow.body).toBeLessThanOrEqual(1);
  const clippedControls = await page.locator("button:visible").evaluateAll((buttons) => buttons
    .filter((button) => button.scrollWidth > button.clientWidth + 2 && getComputedStyle(button).whiteSpace !== "nowrap")
    .map((button) => ({
      text: String(button.textContent || "").trim().replace(/\s+/g, " ").slice(0, 160),
      ariaLabel: button.getAttribute("aria-label"),
      className: button.className,
      scrollWidth: button.scrollWidth,
      clientWidth: button.clientWidth
    })));
  expect(clippedControls, `Clipped controls: ${JSON.stringify(clippedControls)}`).toEqual([]);
});
