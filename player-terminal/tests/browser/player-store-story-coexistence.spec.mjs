import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const key = (prefix, digit) => prefix + "_" + digit.repeat(32);
const gameSession = { name: "Store and Story class", status: "active" };
const player = { playerIdentifier: "CARD-42", displayName: "Store test student", currencyCode: "NRC", status: "active" };
const expiresAt = "2099-08-25T01:03:00.000Z";
const completedAt = "2026-12-10T01:00:00.000Z";
const csrf = "C".repeat(43);
const accountKey = key("bac", "a");
const quoteKey = key("quote", "1");
const receiptKey = key("receipt", "2");
const offerKey = key("sof", "1");
const sellerPartyKey = key("pty", "1");
const itemKey = "field_permit";
const title = "The winter supply update · 겨울 물자 공급 소식";
const storyPath = "/players/me/story-deliveries";
const deliveryId = key("ndl", "1");
const storyStatePath = storyPath + "/" + deliveryId + "/state";
const quotePath = "/players/me/store/quotes";
const purchasePath = "/players/me/store/purchases";
const sessionCookie = "econovaria_player_session";
const item = { itemKey, itemName: "Field Permit" };
const seller = { offerKey, sellerKind: "seeded", sellerName: "Econovaria Store", sellerPartyKey };
const offerPrice = { quantity: 2, finalUnitPrice: 50, finalTotalPrice: 100, currencyCode: "NRC" };
const contextDigest = "1".repeat(64);
const funding = {
  fundingContextKind: "store.system-offer", fundingContextKey: quoteKey,
  targetCurrencyCode: "NRC", targetMinorUnit: 2, targetAmount: "100",
};
const fundingLine = {
  lineNumber: 1, sourceAccountKey: accountKey, sourceCurrencyCode: "NRC", sourceMinorUnit: 2,
  targetCurrencyCode: "NRC", targetMinorUnit: 2, targetContribution: "100", sourceDebit: "100",
  referenceRate: "1", customerRate: "1", effectiveRate: "1", spreadRate: "0", requiresFx: false,
};
const fundingKey = key("pfq", "1");
const quote = {
  ...item, ...seller, ...offerPrice, contextDigest, quoteKey, quoteStatus: "created", offerVersion: 1,
  availableQuantityAtQuote: 5, expiresAt, pricingVersion: "store-system-offer-funded-v2:seeded:country:nrc",
  baseUnitPrice: 50, inflationMultiplier: 1, locationMultiplier: 1, scarcityMultiplier: 1, discountAmount: 0,
  itemCurrencyCode: "NRC", playerCurrencyCode: "NRC", exchangeRate: 1,
  itemLocalFinalUnitPrice: 50, itemLocalFinalTotalPrice: 100, replayed: false,
  fundingQuote: {
    ...funding, quoteKey: fundingKey, fixingKey: key("fxf", "1"), policyVersion: "player-retail-funding-v1",
    requiresFx: false, expiresAt,
    lines: [{ ...fundingLine, postedAmount: "500", heldAmount: "0", availableAmount: "500", roundingDisclosure: "No currency conversion." }],
  },
};
const receipt = {
  ...item, ...seller, ...offerPrice, contextDigest, quoteKey, receiptKey,
  inventoryQuantityOwned: 2, inventoryTransactionKey: key("itx", "1"),
  offerVersionBefore: 1, offerVersionAfter: 1, remainingSellerQuantity: 3, sellerProceeds: 100,
  completedAt, alreadyCompleted: false,
  fundingReceipt: {
    ...funding, quoteKey: fundingKey, receiptKey: key("pfr", "2"), bankTransactionKey: key("btx", "2"),
    targetAccountKey: key("bac", "b"), targetReserveDrawAmount: "0", sourceDomain: "store",
    sourceAction: "system_offer_purchase_funding", createdAt: completedAt, lines: [fundingLine],
  },
};
const story = {
  deliveryId, notificationId: key("ntf", "1"), category: "story", title,
  summary: "The winter supply team has confirmed the next delivery. The first shipment covers shared classroom materials. The rest arrives after the next market session, when each team can review its remaining budget and decide which purchases can wait. Check the new schedule with your group before ordering supplies. 새 일정과 수업 계획을 확인하세요.",
  priority: "major", displayMode: "modal_immediate", publishedAt: completedAt, deliveredAt: completedAt,
  seenAt: null, acknowledgedAt: null, requiresAcknowledgement: true,
  content: { videoAssetKey: "fixture-text-briefing", posterAssetKey: null, tone: "briefing", act: 1, sequence: 1 },
};

function latch() {
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  return { wait, release };
}

function endpoint(key, pathTemplate, method = "GET") {
  return { key, operations: [{ method, pathTemplate }] };
}

async function mountStoreWithStory(page, baseURL, testInfo) {
  await page.setViewportSize(testInfo.project.name.includes("mobile")
    ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: sessionCookie, value: "v1.store-story-fixture.http-only-envelope", url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
    csrfToken: csrf, gameSession, player, storedAt: new Date().toISOString() });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: "window.__ECONOVARIA_RUNTIME_CONFIG__ = " + JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_store_story_fixture",
    }) + ";",
  }));
  const delivery = latch();
  const delivered = latch();
  const settlement = latch();
  const calls = [];
  let storyReads = 0;
  let purchased = false;
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split("/proxy")[1];
    const method = request.method();
    const body = request.postDataJSON();
    calls.push({ path, method, body });
    if (method === "POST" || path === storyPath) {
      const headers = await request.allHeaders();
      const engine = page.context().browser()?.browserType().name();
      if (engine !== "webkit" || headers.cookie) expect(headers.cookie).toContain(sessionCookie + "=");
      expect(headers.authorization).toBeUndefined();
      expect(headers["x-player-session-token"]).toBeUndefined();
      if (method === "POST") expect(headers["x-econovaria-csrf-token"]).toBe(csrf);
    }
    if (path === "/players/me") return route.fulfill({ json: {
      ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [],
    } });
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "store-story-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, store: true, inventory: true }, actions: { storePurchase: true, storyDeliveryState: true } },
      endpoints: [
        endpoint("bootstrap", "/players/me"),
        endpoint("dashboard", "/players/me/game/dashboard"),
        endpoint("store", "/players/me/store/items"), endpoint("storeQuote", quotePath, "POST"),
        endpoint("storePurchase", purchasePath, "POST"), endpoint("inventory", "/players/me/inventory"),
        endpoint("banking", "/players/me/ledger"), endpoint("bankingFx", "/players/me/banking/fx"),
        endpoint("storyDeliveries", storyPath), endpoint("storyDeliveryState", storyPath + "/:deliveryId/state", "POST"),
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession, me: player, public: {} } });
    if (path === storyPath) {
      if (++storyReads === 1) return route.fulfill({ json: { ok: true, items: [] } });
      await delivery.wait;
      await route.fulfill({ json: { ok: true, items: [story] } });
      delivered.release();
      return;
    }
    if (path === storyStatePath) return route.fulfill({ json: {
      ok: true, action: body.action, delivery: {
        deliveryId, notificationId: story.notificationId, seenAt: completedAt, dismissedAt: null,
        acknowledgedAt: body.action === "acknowledged" ? completedAt : null,
      },
    } });
    if (path === "/players/me/store/items") {
      const availableQuantity = purchased ? 3 : 5;
      return route.fulfill({ json: {
        ok: true, items: [],
        products: [{
          catalogItemKey: key("itm", "1"), canonicalItemKey: itemKey, storeItemKey: itemKey, name: item.itemName,
          description: "Access permit", category: "license", currencyCode: "NRC", bestOfferKey: offerKey, bestUnitPrice: 50,
          totalAvailableQuantity: availableQuantity, sellerCount: 1, offerCount: 1,
          offers: [{ ...seller, businessKey: null, businessName: null, unitPrice: 50, currencyCode: "NRC", availableQuantity,
            status: "active", purchasability: "system_offer", purchasable: true, version: 1 }],
          updatedAt: completedAt,
        }],
      } });
    }
    if (path === quotePath) return route.fulfill({ json: { ok: true, quote } });
    if (path === purchasePath && method === "POST") {
      await settlement.wait;
      purchased = true;
      return route.fulfill({ json: { ok: true, receipt, refreshRequired: true } });
    }
    const balance = { accountKey, accountKind: "checking", currencyCode: "NRC", postedAmount: purchased ? "400" : "500",
      heldAmount: "0", availableAmount: purchased ? "400" : "500" };
    if (path === "/players/me/banking/fx") return route.fulfill({ json: {
      ok: true, balances: [balance], currencies: [{ currencyCode: "NRC", minorUnit: 2 }],
    } });
    if (path === "/players/me/ledger") return route.fulfill({ json: { ok: true, currentBalances: [balance], ledgerEntries: [] } });
    if (path === "/players/me/inventory") return route.fulfill({ json: { ok: true, items: [] } });
    return route.fulfill({ status: 404, json: {} });
  });
  return { calls, delivery, delivered, settlement };
}

async function measureOverlay(dialog, actionSelector) {
  const layout = await dialog.evaluate((element, actionSelector) => {
    const rect = (node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    };
    const body = element.querySelector(".player-terminal-modal-body");
    const content = document.createRange();
    const textFits = (node, container) => {
      content.selectNodeContents(node);
      const bounds = container.getBoundingClientRect();
      const lines = [...content.getClientRects()];
      return lines.length > 0 && lines.every((line) => line.left >= bounds.left - 1 && line.right <= bounds.right + 1);
    };
    const title = element.querySelector("h3");
    return {
      viewport: [innerWidth, innerHeight], dialog: rect(element), action: rect(element.querySelector(actionSelector)),
      bodyOverflow: body.scrollWidth - body.clientWidth,
      titleFits: textFits(title, title),
      storyTextFits: [...body.querySelectorAll(".player-story-cutscene-summary")]
        .every((node) => textFits(node, body)),
    };
  }, actionSelector);
  expect(layout.bodyOverflow).toBeLessThanOrEqual(1);
  expect(layout.titleFits).toBe(true);
  expect(layout.storyTextFits).toBe(true);
  for (const { x, y, width, height } of [layout.dialog, layout.action]) {
    expect(x).toBeGreaterThanOrEqual(-1);
    expect(y).toBeGreaterThanOrEqual(-1);
    expect(x + width).toBeLessThanOrEqual(layout.viewport[0] + 1);
    expect(y + height).toBeLessThanOrEqual(layout.viewport[1] + 1);
  }
  expect(layout.action.height).toBeGreaterThanOrEqual(44);
  return layout;
}

async function checkStoreStoryCoexistence({ page, baseURL }, testInfo, { complete }) {
  await page.clock.install();
  const { calls, delivery, delivered, settlement } = await mountStoreWithStory(page, baseURL, testInfo);
  const mobile = testInfo.project.use.hasTouch;
  const activate = async (control) => {
    if (mobile) {
      await control.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
      await control.tap();
    } else {
      await control.focus();
      await control.press("Enter");
    }
  };
  const writes = () => calls.filter(({ method }) => method === "POST").map(({ path, body }) => ({ path, body }));
  const settledFrames = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.goto("/?api=1#store");
  await expect(page.getByRole("heading", { name: "Store", exact: true })).toBeVisible();
  await expect.poll(() => calls.filter(({ path }) => path === storyPath).length).toBe(1);
  const offer = page.locator('[data-player-store-offer="' + offerKey + '"]');
  await activate(offer);
  const store = page.locator('[role="dialog"][aria-labelledby="storePurchaseModalTitle"]');
  const storyDialog = page.locator('[role="dialog"][aria-labelledby="storyCutsceneTitle"]');
  const blocking = page.locator('.player-terminal-modal[role="dialog"][aria-modal="true"]');
  await expect(store).toBeVisible();
  await store.locator("[data-player-store-quantity]").fill("2");
  await expect(store.locator("[data-player-store-funding-account]").first()).toHaveValue(accountKey);
  await activate(store.locator("[data-player-store-review]"));
  const confirm = store.locator("[data-player-store-confirm]");
  await expect(confirm).toBeEnabled();
  const support = store.locator("[data-player-store-support-details]");
  const summary = support.locator("summary");
  await expect(store.getByText(quoteKey, { exact: true })).not.toBeVisible();
  await activate(summary);
  await expect(support.getByText(quoteKey, { exact: true })).toBeVisible();
  await activate(summary);
  await expect(support).not.toHaveAttribute("open", "");
  await confirm.focus();
  await expect(store.getByText("NRC 100", { exact: true }).first()).toBeVisible();
  await expect(store.locator("#storePurchaseModalSummary")).toContainText("You haven’t been charged.");
  await expect(store.getByText(receiptKey, { exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    const app = document.querySelector(".player-terminal-app-root");
    const review = document.querySelector('[aria-labelledby="storePurchaseModalTitle"]');
    window.storeStoryNodes = { app, review, focus: document.activeElement, terms: review.textContent };
  });

  await page.clock.fastForward(10_050);
  await expect.poll(() => calls.filter(({ path }) => path === storyPath).length).toBe(2);
  delivery.release();
  await delivered.wait;
  await settledFrames();
  const duringReview = await page.evaluate(() => {
    const { app, review, focus, terms } = window.storeStoryNodes;
    return {
      viewport: [innerWidth, innerHeight], document: document.documentElement.scrollWidth,
      blocking: document.querySelectorAll('.player-terminal-modal[role="dialog"][aria-modal="true"]').length,
      storyOpen: Boolean(document.querySelector('[aria-labelledby="storyCutsceneTitle"]')),
      appPreserved: app === document.querySelector(".player-terminal-app-root"),
      reviewPreserved: review === document.querySelector('[aria-labelledby="storePurchaseModalTitle"]'),
      focusPreserved: focus === document.activeElement,
      termsPreserved: terms === review.textContent,
    };
  });
  await writeFile(testInfo.outputPath("store-story-review.json"), JSON.stringify({ duringReview, posts: writes().map(({ path }) => path) }));
  await page.screenshot({ path: testInfo.outputPath("store-review-incoming-story.png"), scale: "css" });
  expect(duringReview).toMatchObject({ blocking: 1, storyOpen: false, appPreserved: true, reviewPreserved: true, focusPreserved: true, termsPreserved: true });
  expect(writes()).toEqual([{ path: quotePath, body: {
    quantity: 2, offerKey, expectedVersion: 1, allocations: [{ sourceAccountKey: accountKey, targetAmount: null }],
    idempotencyKey: expect.stringMatching(/^ptr_storeQuote_/),
  } }]);
  const measurements = { review: await measureOverlay(store, "[data-player-store-confirm]") };
  await page.keyboard.press("Tab");
  expect(await store.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  const storeWrites = [quotePath];
  if (complete) {
    await activate(confirm);
    storeWrites.push(purchasePath);
    await expect.poll(() => writes().filter(({ path }) => path === purchasePath).length).toBe(1);
    await expect(store).toHaveAttribute("aria-busy", "true");
    await expect(confirm).toBeDisabled();
    await expect(store.getByText("CHECKING PURCHASE", { exact: true })).toBeVisible();
    await expect(store.getByText("PURCHASE COMPLETE", { exact: true })).toHaveCount(0);
    await expect(store.getByText(receiptKey, { exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(store).toBeVisible();
    await expect(blocking).toHaveCount(1);
    await expect(storyDialog).toHaveCount(0);
    expect(writes().map(({ path }) => path)).toEqual(storeWrites);
    await page.screenshot({ path: testInfo.outputPath("store-settlement-pending.png"), scale: "css" });

    settlement.release();
    await expect(store.getByText("PURCHASE COMPLETE", { exact: true })).toBeVisible();
    await expect(store.getByText("NRC 100", { exact: true }).first()).toBeVisible();
    await expect(store).toHaveAttribute("aria-busy", "false");
    await expect(store.getByText(receiptKey, { exact: true })).not.toBeVisible();
    await activate(summary);
    await expect(support.getByText(receiptKey, { exact: true })).toBeVisible();
    await activate(summary);
    await expect(support).not.toHaveAttribute("open", "");
    await expect(blocking).toHaveCount(1);
    await expect(storyDialog).toHaveCount(0);
    expect(writes().map(({ path }) => path)).toEqual(storeWrites);
    measurements.receipt = await measureOverlay(store, ".player-terminal-modal-footer .player-terminal-primary-button");
    await page.screenshot({ path: testInfo.outputPath("store-purchase-complete.png"), scale: "css" });
    await activate(store.getByRole("button", { name: "Close receipt", exact: true }));
    expect(writes().find(({ path }) => path === purchasePath).body.quoteKey).toBe(quoteKey);
  } else if (mobile) {
    await activate(store.getByRole("button", { name: "Close", exact: true }));
  } else {
    await page.keyboard.press("Escape");
  }

  await expect(storyDialog.getByRole("heading", { name: title })).toBeVisible();
  await expect(blocking).toHaveCount(1);
  await expect(store).toHaveCount(0);
  const acknowledge = storyDialog.locator('[data-player-story-action="acknowledged"]');
  await expect(acknowledge).toBeEnabled();
  await expect(acknowledge).toBeFocused();
  measurements.story = await measureOverlay(storyDialog, '[data-player-story-action="acknowledged"]');
  await writeFile(testInfo.outputPath("store-story-overlay-layout.json"), JSON.stringify(measurements));
  await page.screenshot({ path: testInfo.outputPath("story-after-store-close.png"), scale: "css" });
  await page.keyboard.press("Tab");
  const briefing = storyDialog.getByRole("region", { name: "Briefing content" });
  await expect(briefing).toBeFocused();
  await expect(briefing.locator("#storyCutsceneSummary")).toHaveText(story.summary);
  if (mobile) {
    await page.keyboard.press("End");
    await expect.poll(() => briefing.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await expect.poll(() => briefing.evaluate((element) => {
      const content = element.querySelector("#storyCutsceneSummary").firstChild;
      const end = document.createRange();
      end.setStart(content, content.length - 1);
      end.setEnd(content, content.length);
      const line = end.getBoundingClientRect();
      const body = element.getBoundingClientRect();
      return line.top >= body.top && line.bottom <= body.bottom;
    })).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("story-summary-end.png"), scale: "css" });
  }
  await page.keyboard.press("Tab");
  await expect(acknowledge).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(storyDialog).toBeVisible();
  expect(writes().map(({ path, body }) => path === storyStatePath ? body.action : path)).toEqual([...storeWrites, "seen"]);
  await activate(acknowledge);
  await expect(blocking).toHaveCount(0);
  await expect(offer).toBeFocused();
  expect(writes().map(({ path, body }) => path === storyStatePath ? body.action : path)).toEqual([...storeWrites, "seen", "acknowledged"]);
}

test("an incoming Story waits through the installed Store review and settlement", async ({ page, baseURL }, testInfo) => {
  await checkStoreStoryCoexistence({ page, baseURL }, testInfo, { complete: true });
});

test("closing the installed Store review opens the queued Story without buying", async ({ page, baseURL }, testInfo) => {
  await checkStoreStoryCoexistence({ page, baseURL }, testInfo, { complete: false });
});
