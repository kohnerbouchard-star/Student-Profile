import { writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const occurredAt = "2026-12-10T00:00:00.000Z";
const interval = 10_000;
const briefing = (number, title, displayMode = "modal_immediate") => ({
  deliveryId: `ndl_${String(number).padStart(32, "0")}`,
  notificationId: `ntf_${String(number).padStart(32, "0")}`,
  title, summary: "An update for this class.", priority: "major", displayMode,
  publishedAt: occurredAt, deliveredAt: occurredAt, requiresAcknowledgement: true,
  content: { videoAssetKey: "story-arrival-fixture" },
});
const immediate = briefing(1, "Immediate briefing");
const deferred = briefing(2, "Next login briefing", "modal_on_next_login");
const story = (page) => page.locator(".player-story-cutscene-modal[role=dialog]");

async function initializeStoryFixture({ firstItems, occurredAt, marketReview }) {
  const [{ createPlayerTerminal }, { PlayerApi }, { installStoryDeliveryFlow }, fixture] =
    await Promise.all([
      import("/src/app.js"), import("/src/api/player-api.js"),
      import("/src/features/notifications/story-delivery-flow.js"), import("/tests/fixtures/business-market-fixture.mjs"),
    ]);
  const data = fixture.businessMarketData();
  data.capabilities.actions.storyDeliveryState = true;
  data.capabilities.endpointKeys.storyDeliveries = true;
  data.capabilities.endpointKeys.storyDeliveryState = true;
  PlayerApi.prototype.bootstrap = async function () {
    return this.freshness.track(structuredClone(data), this.freshness.capture([]));
  };
  PlayerApi.prototype.loadRoute = async function () {
    return this.freshness.track({ data: structuredClone(data), errors: {} }, this.freshness.capture([]));
  };
  const mount = document.getElementById("playerTerminal");
  const terminal = createPlayerTerminal({ mount, config: { usePreviewData: true, environment: "development", capabilities: data.capabilities } });
  const probe = { items: firstItems, writes: [], marketWrites: [], reads: 0, aborted: 0, held: false, release: null, terminal };
  window.storyArrival = probe;
  if (marketReview) {
    const { installMarketOrderFlow } = await import("/src/features/market/market-order-flow.js");
    probe.market = installMarketOrderFlow({ mount, terminal, config: {
      usePreviewData: false, authenticated: true, csrfToken: "a".repeat(43), publishableKey: "sb_publishable_market_fixture",
      deviceId: "00000000-0000-4000-8000-000000000001", requestTimeoutMs: 1000,
      apiCall: async (context) => {
        if (context.endpointKey === "marketAsset") return { ok: true, asset: fixture.listedBusiness(), tickIndex: 1, history: [] };
        probe.marketWrites.push(context.payload?.action);
        throw new Error("The fixture never accepts a settlement.");
      },
    } });
  }
  probe.controller = installStoryDeliveryFlow({
    mount, terminal, runtime: window,
    config: { authenticated: true, csrfToken: "a".repeat(43), gameSessionId: "class-fixture",
      sessionExpiresAt: "2026-12-11T00:00:00Z", storyMediaAssets: {} },
    api: {
      async request(key, { signal } = {}) {
        if (key !== "storyDeliveries") throw new Error(`Unexpected read: ${key}`);
        probe.reads += 1;
        if (probe.held) {
          signal?.addEventListener("abort", () => { probe.aborted += 1; }, { once: true });
          // Resolve even after abort to exercise the installed controller's late-result fence.
          return await new Promise((resolve) => { probe.release = () => resolve({ items: probe.items }); });
        }
        return { items: probe.items };
      },
      async execute(key, { action }, { deliveryId }) {
        if (key !== "storyDeliveryState") throw new Error(`Unexpected command: ${key}`);
        probe.writes.push({ action, deliveryId });
        return { result: { ok: true, action, delivery: { deliveryId,
          notificationId: probe.items.find((item) => item.deliveryId === deliveryId)?.notificationId, seenAt: occurredAt,
          acknowledgedAt: action === "acknowledged" ? occurredAt : null,
          dismissedAt: action === "dismissed" ? occurredAt : null } } };
      },
    },
  });
}

async function install(page, firstItems = [], marketReview = false) {
  if (!marketReview) await page.clock.install({ time: new Date(occurredAt) });
  // Serve the installed shell and its styles with the fixture supplying startup.
  const productStartup = new Set([
    "/runtime-config.env.js",
    "/frontend/src/core/runtime-config.js",
    "/host-runtime.js",
    "/src/recovery/player-recovery-bootstrap.js",
  ]);
  await page.route((url) => productStartup.has(url.pathname), (route) =>
    route.fulfill({ contentType: "text/javascript", body: "" }));
  await page.addInitScript((input) => { window.storyFixtureInput = input; }, { firstItems, occurredAt, marketReview });
  await page.route("**/src/main.js", (route) => route.fulfill({
    contentType: "text/javascript",
    body: `(${initializeStoryFixture.toString()})(window.storyFixtureInput).catch(error => { window.storyFixtureError = String(error); });`,
  }));
  await page.goto("/index.html#market");
  await expect(page.locator('[data-page="market"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.storyFixtureError || window.storyArrival?.reads)).toBe(1);
}

test("an open session reads a newly available immediate briefing once", async ({ page }) => {
  await install(page);
  await expect(story(page)).toHaveCount(0);
  await page.evaluate((items) => { window.storyArrival.items = items; }, [immediate, immediate, deferred]);
  await page.clock.fastForward(interval + 50);
  await expect.poll(() => page.evaluate(() => window.storyArrival.reads), { timeout: 2_000 }).toBe(2);
  const dialog = story(page);
  await expect(dialog).toContainText(immediate.title);
  const acknowledge = dialog.getByRole("button", { name: "Acknowledge and continue" });
  await expect(acknowledge).toBeEnabled();
  await acknowledge.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await page.clock.fastForward(interval + 50);
  await expect.poll(() => page.evaluate(() => window.storyArrival.reads)).toBe(3);
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.storyArrival.writes)).toEqual([
    { action: "seen", deliveryId: immediate.deliveryId }, { action: "acknowledged", deliveryId: immediate.deliveryId },
  ]);
});

test("first-list next-login stays eligible and a held later read retires on signout", async ({ page }) => {
  await install(page, [deferred]);
  const dialog = story(page);
  await expect(dialog).toContainText(deferred.title);
  const acknowledge = dialog.getByRole("button", { name: "Acknowledge and continue" });
  await expect(acknowledge).toBeEnabled();
  await acknowledge.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await page.evaluate(() => { window.storyArrival.held = true; });
  await page.clock.fastForward(interval + 50);
  await expect.poll(() => page.evaluate(() => !!window.storyArrival.release)).toBe(true);
  await page.evaluate((item) => {
    window.storyArrival.items = [item];
    window.dispatchEvent(new CustomEvent("econovaria:player-logout-requested"));
    window.storyArrival.release();
  }, immediate);
  await page.clock.fastForward(interval + 50);
  await expect(dialog).toHaveCount(0);
  const state = await page.evaluate(() => ({
    aborted: window.storyArrival.aborted, reads: window.storyArrival.reads,
    actions: window.storyArrival.writes.map(({ action }) => action),
  }));
  expect(state).toEqual({ aborted: 1, reads: 2, actions: ["seen", "acknowledged"] });
});

test("a newly visible briefing waits behind the mounted sale review", async ({ page }, testInfo) => {
  await install(page, [], true);
  const launch = page.getByRole("button", { name: "Review sale" });
  await launch.focus();
  await page.keyboard.press("Enter");
  const review = page.locator("[data-player-market-order-dialog]");
  const confirm = review.locator("[data-player-market-order-confirm]");
  await expect(confirm).toBeVisible();
  await confirm.focus();
  await page.evaluate((item) => {
    window.storyArrival.items = [item];
    window.storyArrival.review = document.querySelector("[data-player-market-order-dialog]");
  }, immediate);
  await expect.poll(() => page.evaluate(() => window.storyArrival.reads), { timeout: 15_000 }).toBe(2);
  await expect(story(page)).toHaveCount(0);
  await expect(confirm).toBeFocused();
  expect(await page.evaluate(() => window.storyArrival.review === document.querySelector("[data-player-market-order-dialog]"))).toBe(true);
  const close = review.getByRole("button", { name: "Close", exact: true });
  await close.focus();
  await page.keyboard.press("Enter");
  const dialog = story(page);
  await expect(dialog).toContainText(immediate.title);
  await expect(dialog).toHaveCSS("background-color", /^rgb\(/u);
  const acknowledge = dialog.getByRole("button", { name: "Acknowledge and continue" });
  await expect(acknowledge).toBeEnabled();
  await expect(acknowledge).toBeFocused();
  await expect(acknowledge).toBeInViewport({ ratio: 1 });
  await expect(dialog.locator(".player-story-cutscene-summary")).toBeInViewport({ ratio: 1 });
  const geometry = async () => dialog.evaluate(async (element) => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const bounds = (node) => {
      const rect = node.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    };
    return {
      heading: bounds(element.querySelector("h3")),
      summary: bounds(element.querySelector(".player-story-cutscene-summary")),
      action: bounds(element.querySelector("[data-player-story-action]")),
      backdrop: bounds(element.parentElement),
      backdropPosition: getComputedStyle(element.parentElement).position,
      visual: [window.visualViewport?.offsetTop, window.visualViewport?.height, window.scrollY],
      viewportHeight: window.innerHeight,
    };
  });
  const before = await geometry();
  await page.screenshot({ path: testInfo.outputPath("story-arrival.png"), scale: "css", animations: "disabled" });
  const after = await geometry();
  await writeFile(testInfo.outputPath("story-geometry.json"), JSON.stringify({ before, after }, null, 2) + "\n");
  for (const measure of [before, after]) {
    expect(measure.heading.top).toBeGreaterThan(0);
    expect(measure.action.bottom).toBeLessThanOrEqual(measure.viewportHeight);
  }
  await acknowledge.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(launch).toBeFocused();
  expect(await page.evaluate(() => window.storyArrival.marketWrites)).toEqual([]);
});

test("the open-session cadence pauses offline and resumes with one pending read", async ({ page, context }) => {
  await install(page);
  await context.setOffline(true);
  await page.clock.fastForward(3 * interval);
  expect(await page.evaluate(() => window.storyArrival.reads)).toBe(1);
  await page.evaluate((item) => { window.storyArrival.items = [item]; }, immediate);
  await context.setOffline(false);
  await expect(story(page)).toContainText(immediate.title);
  expect(await page.evaluate(() => window.storyArrival.reads)).toBe(2);
});
