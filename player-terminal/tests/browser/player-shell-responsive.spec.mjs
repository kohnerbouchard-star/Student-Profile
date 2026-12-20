import { expect, test } from "@playwright/test";

async function activateByKeyboard(page, control) {
  await expect(control).toBeVisible();
  await expect(control).toBeEnabled();
  // Hold the same DOM node throughout the interaction. A locator could resolve
  // to its replacement after a shell paint and hide the interrupted focus.
  const target = await control.elementHandle();
  try {
    await target.focus();
    const focused = await target.evaluate((button) => {
      globalThis.shellKeyboardEvidence = null;
      document.addEventListener("keydown", (event) => {
        globalThis.shellKeyboardEvidence = {
          key: event.key,
          trusted: event.isTrusted,
          onOriginalControl: event.target === button && document.activeElement === button && button.isConnected,
        };
      }, { capture: true, once: true });
      return button.isConnected && button.tabIndex >= 0 && document.activeElement === button;
    });
    expect(focused, "The original control must still own focus and be in tab order").toBe(true);
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => globalThis.shellKeyboardEvidence)).toEqual({
      key: "Enter",
      trusted: true,
      onOriginalControl: true,
    });
  } finally {
    await target.dispose();
  }
}

async function expectCurrentSection(page, group, section, route) {
  const content = page.getByRole("main");
  await expect(page).toHaveURL(new RegExp(`#${route}$`));
  await expect(content.locator(`[data-page="${route}"]`)).toBeVisible();
  const context = content.getByRole("navigation", { name: `${group} sections` });
  await expect(context).toBeVisible();
  await expect(context.getByRole("button", { name: section, exact: true })).toHaveAttribute("aria-current", "page");
  await expectRouteSettled(page, route, `[data-page="${route}"]`);
}

async function expectRouteSettled(page, route, selector) {
  // The hash and the next context nav can appear before the route read and
  // queued focus frame finish. Start the next interaction only after both.
  await expect.poll(() => page.evaluate(async ({ expectedRoute, selector }) => {
    function currentMain() {
      const state = globalThis.Econovaria?.playerTerminal?.getState();
      if (state?.status !== "ready" || state.route !== expectedRoute || state.routeLoading[expectedRoute] !== false) return null;
      const main = document.getElementById("player-main-content");
      return main?.querySelector(selector) ? main : null;
    }
    const main = currentMain();
    if (!main) return false;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return main === currentMain();
  }, { expectedRoute: route, selector }), { message: `Wait for the installed ${route} route and shell paint` }).toBe(true);
}

for (const width of [860, 861]) {
  test(`Player shell switches navigation at ${width}px and keeps Market and Business keyboard reachable`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.includes("mobile"), "Exact CSS viewport boundary runs once in desktop Chromium.");
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      globalThis.ECONOVARIA_PLAYER_TERMINAL_CONFIG = {
        usePreviewData: true,
        preserveProductSurface: true,
      };
    });
    await page.goto("/?preview=1#market");
    await expectCurrentSection(page, "Finance", "Market", "market");

    const sidebar = page.locator('aside[aria-label="Player terminal navigation"]');
    const mobile = page.locator('nav[aria-label="Mobile primary navigation"]');
    const compact = width === 860;
    const active = compact ? mobile : sidebar;
    const inactive = compact ? sidebar : mobile;

    // Check that the expected element exists but is hidden, rather than letting a missing control pass.
    await expect(inactive).toHaveCount(1);
    await expect(inactive).toBeHidden();
    await expect(active).toBeVisible();
    await expect(active.getByRole("button", { name: "Finance", exact: true })).toHaveAttribute("aria-current", "page");
    await expect.poll(() => page.evaluate(() => ({
      width: window.innerWidth,
      compact: window.matchMedia("(max-width: 860px)").matches,
    }))).toEqual({ width, compact });

    await activateByKeyboard(page, active.getByRole("button", { name: "Work", exact: true }));
    await expectCurrentSection(page, "Work", "Contracts", "contracts");
    const work = page.getByRole("main").getByRole("navigation", { name: "Work sections" });
    await activateByKeyboard(page, work.getByRole("button", { name: "Business", exact: true }));
    await expectCurrentSection(page, "Work", "Business", "business");
    await expect(active.getByRole("button", { name: "Work", exact: true })).toHaveAttribute("aria-current", "page");

    await activateByKeyboard(page, active.getByRole("button", { name: "Finance", exact: true }));
    await expectCurrentSection(page, "Finance", "Market", "market");
  });
}

test("Player More keeps keyboard focus through dismissal and desktop reflow", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 340 });
  await page.addInitScript(() => {
    globalThis.ECONOVARIA_PLAYER_TERMINAL_CONFIG = {
      usePreviewData: true,
      preserveProductSurface: true,
    };
  });
  await page.goto("/?preview=1#market");
  await expectCurrentSection(page, "Finance", "Market", "market");
  const more = page.getByRole("button", { name: "Open more sections", exact: true });
  const dialog = page.getByRole("dialog", { name: "More player sections" });
  const gameCode = dialog.getByRole("button", { name: /^Game code/ });
  const close = dialog.getByRole("button", { name: "Close menu", exact: true });
  await activateByKeyboard(page, more);
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(gameCode).toBeFocused();
  expect(await close.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  })).toBe(true);
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(more).toBeFocused();

  await activateByKeyboard(page, more);
  await expect(close).toBeFocused();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("main")).toBeFocused();
  await expectCurrentSection(page, "Finance", "Market", "market");
  await page.setViewportSize({ width: 320, height: 340 });
  await activateByKeyboard(page, more);
  await expect(close).toBeFocused();
  const account = dialog.getByRole("button", { name: /^Account/ });
  await activateByKeyboard(page, account);
  await expect(dialog).toBeHidden();
  await expectCurrentSection(page, "Profile", "Account", "profile");
});


const routes = {
  dashboard: '[data-page="dashboard"]',
  world: ".player-world-page",
  news: '[data-page="news"]',
  market: '[data-page="market"]',
  portfolio: '[data-page="portfolio"]',
  business: '[data-page="business"]',
  contracts: '[data-page="contracts"]',
  store: '[data-page="store"]',
  marketplace: ".player-terminal-marketplace-page",
  inventory: '[data-page="inventory"]',
  crafting: ".player-terminal-crafting-page",
  banking: '[data-page="banking"]',
  loans: ".player-terminal-loans-page",
  messages: ".player-terminal-messages-page",
  progression: ".player-terminal-progression-page",
  profile: '[data-page="profile"]',
};

test("every Player section is directly reachable from More with keyboard and return preserves the route", async ({ page }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 768, height: 1024 });
  await page.goto("/?preview=1#dashboard");
  await expect(page.locator(routes.dashboard)).toBeVisible();
  const more = page.getByRole("button", { name: "Open more sections", exact: true });
  const dialog = page.getByRole("dialog", { name: "More player sections" });
  const selectors = Object.entries(routes);
  await more.press("Enter");
  const menu = dialog.locator("button[data-route]");
  expect((await menu.evaluateAll((buttons) => buttons.map((button) => button.dataset.route))).sort())
    .toEqual(Object.keys(routes).sort());
  await expect(dialog.locator('[aria-current="page"]')).toHaveAttribute("data-route", "dashboard");
  await page.screenshot({ path: testInfo.outputPath("player-sections.png"), scale: "css" });
  await page.keyboard.press("Escape");

  for (const [route, selector] of selectors) {
    await more.press("Enter");
    const destination = dialog.locator(`[data-route="${route}"]`);
    await expect(destination).toBeEnabled();
    await destination.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`#${route}$`));
    await expect(page.locator(selector)).toBeVisible();
    await expect(page.locator(".player-terminal-route-error")).toHaveCount(0);
    await expectRouteSettled(page, route, selector);
  }
  await page.goBack();
  await expect(page).toHaveURL(/#progression$/);
  await expect(page.locator(routes.progression)).toBeVisible();
  await page.reload();
  await expect(page.locator(routes.progression)).toBeVisible();
  await more.press("Enter");
  await expect(dialog.locator('[aria-current="page"]')).toHaveAttribute("data-route", "progression");
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
});

test("Mobile primary navigation keeps complete labels and visible actions at enlarged text", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/?preview=1#market");
  await expectCurrentSection(page, "Finance", "Market", "market");
  const navigation = page.getByRole("navigation", { name: "Mobile primary navigation" });
  const buttons = navigation.getByRole("button");
  await expect(buttons).toHaveCount(5);

  for (const [width, height] of [[320, 568], [390, 844], [768, 1024]]) {
    await page.setViewportSize({ width, height });
    for (const scale of [100, 200]) {
      await page.evaluate((scale) => { document.documentElement.style.fontSize = `${scale}%`; }, scale);
      const geometry = await navigation.evaluate((nav) => {
        const navRect = nav.getBoundingClientRect();
        const labels = [...nav.querySelectorAll("button")].map((button) => {
          const buttonRect = button.getBoundingClientRect();
          const label = button.querySelector("strong");
          const range = new Range();
          range.selectNodeContents(label);
          const lines = [...range.getClientRects()];
          const hit = document.elementFromPoint(buttonRect.x + buttonRect.width / 2, buttonRect.y + buttonRect.height / 2);
          return {
            text: label.textContent,
            complete: lines.length === 1 && lines.every(rect => rect.left >= buttonRect.left - 1
              && rect.right <= buttonRect.right + 1 && rect.top >= buttonRect.top - 1 && rect.bottom <= buttonRect.bottom + 1),
            reachable: button.contains(hit) && buttonRect.width >= 44 && buttonRect.height >= 44,
          };
        });
        const main = document.getElementById("player-main-content");
        return {
          labels,
          bottom: navRect.bottom,
          reserve: parseFloat(getComputedStyle(main).paddingBottom),
          height: navRect.height,
          documentWidth: document.documentElement.scrollWidth,
        };
      });
      const sample = `${width}px at ${scale}% text`;
      expect(geometry.labels, sample).toEqual(["Home", "Finance", "Work", "Trade", "More"].map(text => ({ text, complete: true, reachable: true })));
      expect(geometry.bottom, sample).toBeCloseTo(height, 0);
      expect(geometry.documentWidth, sample).toBeLessThanOrEqual(width + 1);
      expect(geometry.height, sample).toBeLessThanOrEqual(geometry.reserve + 1);
      if (width === 320 && scale === 200) {
        await navigation.screenshot({ path: testInfo.outputPath("mobile-primary-enlarged.png"), scale: "css", animations: "disabled" });
      }
    }
  }

  await page.setViewportSize({ width: 320, height: 568 });
  const finance = navigation.getByRole("button", { name: "Finance", exact: true });
  const work = navigation.getByRole("button", { name: "Work", exact: true });
  const trade = navigation.getByRole("button", { name: "Trade", exact: true });
  const more = navigation.getByRole("button", { name: "Open more sections", exact: true });
  await finance.focus();
  await page.keyboard.press("Tab");
  await expect(work).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(trade).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(more).toBeFocused();
  await activateByKeyboard(page, more);
  const close = page.getByRole("button", { name: "Close menu", exact: true });
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await activateByKeyboard(page, trade);
  await expectCurrentSection(page, "Trade", "Store", "store");
  await expect(trade).toHaveAttribute("aria-current", "page");
});
