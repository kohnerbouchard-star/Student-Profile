import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const gameSession = { name: "Inventory test class", status: "active" };
const player = { playerIdentifier: "CARD-42", displayName: "Inventory test student", currencyCode: "ECO", status: "active" };
const expiresAt = "2099-08-28T03:00:00.000Z";
const csrf = "I".repeat(43);
const itemId = "classroom-workshop-pass";
const name = "국제 교실 워크숍 이용권 · InternationalClassroomWorkshopPassForSustainableMarketResearch";
const reference = `red_${"a".repeat(32)}`;
const requestedAt = "2026-12-10T02:15:00.000Z";
const requestPath = `/players/me/inventory/${itemId}/redemptions`;

const compactViewport = (testInfo) => testInfo.project.name.includes("mobile")
  ? { width: 320, height: 568 } : { width: 1024, height: 540 };

async function installInventory(page, baseURL, { refreshUnavailable = false, interruptedWrite = false, beforeReceipt, holdings } = {}) {
  const writes = [];
  let inventoryReads = 0;
  let reserved = 1;
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: "econovaria_player_session", value: "v1.inventory-fixture.http-only-envelope",
    url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
    csrfToken: csrf, gameSession, player, storedAt: new Date().toISOString() });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_inventory_fixture",
    })};`,
  }));

  await page.route("**/functions/v1/player-web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split("/proxy")[1];
    if (path === "/players/me") return route.fulfill({ json: {
      ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [],
    } });
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "inventory-review-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, inventory: true }, actions: { inventoryUse: true } },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "inventory", operations: [{ method: "GET", pathTemplate: "/players/me/inventory" }] },
        { key: "inventoryRedemptions", operations: [{ method: "POST", pathTemplate: "/players/me/inventory/:itemId/redemptions" }] },
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession, me: player, public: {} } });
    if (path === "/players/me/inventory" && request.method() === "GET") {
      inventoryReads++;
      if (inventoryReads > 1 && refreshUnavailable) {
        return route.fulfill({ status: 503, json: { error: { code: "SERVICE_UNAVAILABLE" } } });
      }
      const workshop = {
        id: itemId, itemKey: itemId, storeItemId: itemId,
        name, category: "Other", description: "교실 승인 뒤 실물 이용권을 받아요.",
        quantityOwned: 4, quantityReserved: reserved, quantityAvailable: 4 - reserved,
        totalOwnedValue: 20, currencyCode: "ECO", itemStatus: "active", itemVisibility: "player",
        availableActions: ["inventory.redeem"], createdAt: "2026-12-09T07:30:22.000Z", updatedAt: requestedAt,
      };
      return route.fulfill({ json: { ok: true, availability: "available", generatedAt: requestedAt,
        items: holdings ? await holdings(workshop) : [workshop],
      } });
    }
    if (request.method() === "POST") {
      const headers = await request.allHeaders();
      const payload = request.postDataJSON();
      writes.push({ path, payload, headers });
      if (path !== requestPath) return route.fulfill({ status: 404, json: {} });
      reserved = 1 + payload.quantity;
      if (interruptedWrite && writes.length === 1) return route.fulfill({ status: 503, json: { error: { code: "SERVICE_UNAVAILABLE" } } });
      await beforeReceipt?.();
      return route.fulfill({ status: interruptedWrite ? 200 : 201, json: {
        ok: true, outcome: interruptedWrite ? "replayed" : "created",
        redemption: { id: reference, itemId, quantity: payload.quantity, status: "pending", requestedAt, requestNote: payload.note || null, resolutionNote: null },
      } });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/?api=1#inventory");
  return { writes, getInventoryReads: () => inventoryReads };
}

test.use({ locale: "en-US" });

test("installed Inventory inspects the exact holding from a scrolled filter and restores its reading position", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(compactViewport(testInfo));
  const fixture = await installInventory(page, baseURL, { holdings: (workshop) => [
    ...Array.from({ length: 7 }, (_, index) => ({ ...workshop, id: `classroom-stock-${index}`,
      name: `Studio stock ${index + 1}`, category: "Other", availableActions: [] })),
    { ...workshop, id: "studio-workshop-pass", name, category: "Material", totalOwnedValue: 7, availableActions: [] },
    workshop,
    { ...workshop, id: "7403d7fa-d271-404a-9f30-224ec8ddbfe2", name: "Invalid private identity", availableActions: [] },
  ].map((row) => ({ ...row, itemKey: row.id, storeItemId: row.id })) });
  await expect(page.getByRole("heading", { name: "Studio stock 1", exact: true })).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; });
  const filter = page.getByRole("button", { name: "Other", exact: true });
  if (mobile) await filter.tap();
  else await filter.press("Enter");
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Inspect Invalid private identity" })).toHaveCount(0);
  const opener = page.getByRole("button", { name: `Inspect ${name}`, exact: true });
  await expect(opener).toHaveAttribute("data-player-inventory-inspect", itemId);
  await opener.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(opener).toBeInViewport({ ratio: 1 });
  const scrollTop = () => page.evaluate(() => scrollY);
  const observation = await opener.evaluateHandle((node) => {
    const position = { beforeTap: scrollY, atActivation: null };
    node.addEventListener("click", () => { position.atActivation = scrollY; }, { capture: true, once: true });
    return position;
  });
  if (mobile) await opener.tap();
  else await opener.press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  const close = dialog.getByRole("button", { name: "Close", exact: true }).first();
  await expect(dialog).toBeVisible();
  await expect(close).toBeFocused();
  const { beforeTap, atActivation } = await observation.jsonValue();
  await observation.dispose();
  expect(atActivation).toBeGreaterThan(0);
  const positionWhileOpen = await scrollTop();
  await expect(close).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByText("교실 승인 뒤 실물 이용권을 받아요.")).toBeVisible();
  await expect(dialog.getByText("ECO 20", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Reserved units are set aside and can’t be used or sold.", { exact: false })).toBeVisible();
  await expect(dialog.getByText("teacher review", { exact: false })).toBeVisible();
  await expect(dialog.locator('time[datetime="2026-12-09T07:30:22.000Z"]')).toHaveText(/Dec 9.*2026.*07:30:22.*UTC/i);
  await expect(dialog.getByRole("button", { name: /redemption|use/i })).toHaveCount(0);
  const layout = await dialog.evaluate((node) => {
    const { top, left, right, bottom } = node.getBoundingClientRect();
    const bounds = node.querySelector("h3").getBoundingClientRect();
    const title = document.createRange();
    title.selectNodeContents(node.querySelector("h3"));
    const swatch = document.createElement("canvas").getContext("2d");
    swatch.fillStyle = getComputedStyle(node).backgroundColor;
    swatch.fillRect(0, 0, 1, 1);
    return { top, left, right, bottom, alpha: swatch.getImageData(0, 0, 1, 1).data[3],
      bodyFits: node.scrollWidth <= node.clientWidth + 1,
      titleFits: [...title.getClientRects()].every((box) => box.left >= bounds.left - 1 && box.right <= bounds.right + 1),
      width: innerWidth, height: innerHeight };
  });
  expect(layout).toMatchObject({ alpha: 255, bodyFits: true, titleFits: true });
  expect(layout.right).toBeCloseTo(layout.width, 0);
  expect(layout.bottom).toBeCloseTo(layout.height, 0);
  if (mobile) {
    expect(layout.left).toBeCloseTo(0, 0);
    expect(layout.top).toBeGreaterThan(0);
  } else {
    expect(layout.left).toBeGreaterThan(0);
    expect(layout.top).toBeCloseTo(0, 0);
  }
  await testInfo.attach("inventory-inspector-layout", { body: JSON.stringify(layout), contentType: "application/json" });
  await page.screenshot({ path: testInfo.outputPath("inventory-item-inspector.png"), animations: "disabled", scale: "css" });
  if (mobile) await close.tap();
  else await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await testInfo.attach("inventory-scroll-return", {
    body: JSON.stringify({ beforeTap, atActivation, positionWhileOpen, afterClose: await scrollTop() }), contentType: "application/json",
  });
  expect(positionWhileOpen).toBeCloseTo(atActivation, 0);
  await expect.poll(scrollTop).toBeCloseTo(atActivation, 0);
  expect(fixture.getInventoryReads()).toBe(1);
  expect(fixture.writes).toHaveLength(0);
  if (mobile) {
    // Exercise both the touch affordance and the compact keyboard return path.
    await opener.press("Enter");
    await expect(close).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(opener).toBeFocused();
    await expect.poll(scrollTop).toBeCloseTo(atActivation, 0);
  }
});

test("installed Inventory keeps confirmed zero distinct from missing facts and retires a removed holding", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  let present = true;
  const fixture = await installInventory(page, baseURL, { holdings: (workshop) => present ? [{
    ...workshop, description: null, quantityOwned: undefined, quantityReserved: 4, quantityAvailable: 0,
    totalOwnedValue: null, currencyCode: null, availableActions: [], updatedAt: null,
  }] : [] });
  await page.getByRole("button", { name: `Inspect ${name}`, exact: true }).press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName(name);
  const fact = (label) => dialog.locator("dl > div").filter({ has: page.getByText(label, { exact: true }) }).locator("dd");
  await expect(fact("Owned")).toHaveText("Unavailable");
  await expect(fact("Available")).toHaveText("0");
  await expect(fact("Reserved")).toHaveText("4");
  await expect(fact("Total owned value")).toHaveText("Unavailable");
  await expect(fact("Last updated")).toHaveText("Unavailable");
  await expect(dialog.getByText("No item description was provided.")).toBeVisible();

  present = false;
  await page.evaluate(() => globalThis.Econovaria.playerTerminal.refreshResources(["inventory"]));
  await expect(dialog).toHaveAccessibleName("Item details");
  await expect(dialog.getByRole("status")).toHaveText("This item no longer appears in your current Inventory.");
  await expect(dialog.getByText(name, { exact: true })).toHaveCount(0);
  await expect(dialog.getByText("Reserved", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Inventory", exact: true })).toBeFocused();
  expect(fixture.getInventoryReads()).toBe(2);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory opens a contained redemption review, cancels safely and shows the recorded receipt", async ({ page, baseURL, browserName }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(compactViewport(testInfo));
  const fixture = await installInventory(page, baseURL);
  const opener = page.getByRole("button", { name: "Request redemption", exact: true });
  const review = page.getByRole("dialog", { name: "Review redemption" });
  await expect(opener).toBeVisible();
  if (mobile) await opener.tap();
  else await opener.press("Enter");
  await expect(review).toBeVisible();
  await expect(review.getByText(name, { exact: true })).toBeVisible();
  const quantity = review.getByLabel("Quantity");
  const note = review.getByLabel("Optional note for the teacher");
  await expect(quantity).toBeFocused();
  await expect(quantity).toHaveAttribute("max", "3");
  await page.keyboard.press("Shift+Tab");
  await expect(review.getByRole("button", { name: "Send request" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(quantity).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(note).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(review.getByRole("button", { name: "Cancel" })).toBeFocused();
  await note.fill("Temporary draft");
  await page.keyboard.press("Escape");
  await expect(review).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(fixture.writes).toHaveLength(0);

  if (mobile) await opener.tap();
  else await opener.press("Enter");
  await expect(quantity).toBeFocused();
  await expect(note).toHaveValue("");
  await quantity.fill("4");
  await review.getByRole("button", { name: "Send request" }).click();
  expect(fixture.writes).toHaveLength(0);
  await expect(quantity).toBeFocused();
  await quantity.fill("2");
  await note.fill("교실 재료 준비 · For Thursday’s studio");
  const contains = (selector) => page.locator(selector).evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return element.scrollWidth <= element.clientWidth + 1 && bounds.left >= 0 && bounds.right <= innerWidth + 1;
  });
  expect(await contains(".player-terminal-inventory-card")).toBe(true);
  expect(await contains("dialog[open]")).toBe(true);
  const layout = await review.evaluate((dialog) => {
    const body = dialog.querySelector(".player-terminal-inventory-redemption-body");
    const bounds = body.getBoundingClientRect();
    const content = document.createRange();
    content.selectNodeContents(body.querySelector("strong"));
    const footerTargets = [...dialog.querySelectorAll("footer button")].map((button) => {
      const box = button.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return { height: box.height, usable: button.contains(hit) };
    });
    return {
      width: dialog.clientWidth,
      scrollWidth: dialog.scrollWidth,
      textContained: [...content.getClientRects()].every(({ left, right }) => left >= bounds.left && right <= bounds.right),
      footerTargets,
    };
  });
  expect(layout.textContained).toBe(true);
  expect(layout.footerTargets).toEqual([{ height: expect.any(Number), usable: true }, { height: expect.any(Number), usable: true }]);
  expect(layout.footerTargets.every(({ height }) => height >= 44)).toBe(true);
  await testInfo.attach("inventory-review-layout", { body: JSON.stringify(layout), contentType: "application/json" });
  await page.screenshot({ path: testInfo.outputPath("inventory-redemption-review.png") });
  const submit = review.getByRole("button", { name: "Send request" });
  if (mobile) await submit.tap();
  else await submit.press("Enter");
  const receipt = page.getByRole("dialog", { name: "Redemption receipt" });
  await expect(receipt.getByText("Pending teacher review", { exact: true })).toBeVisible();
  await expect(receipt.getByText(reference, { exact: true })).toBeVisible();
  await expect(receipt.getByText("2", { exact: true })).toBeVisible();
  await expect(receipt.getByRole("heading", { name: "Redemption receipt" })).toBeFocused();
  expect(await contains("dialog[open]")).toBe(true);
  await expect.poll(() => fixture.getInventoryReads()).toBe(2);
  await page.screenshot({ path: testInfo.outputPath("inventory-redemption-receipt.png") });
  expect(fixture.writes).toHaveLength(1);
  const [{ path, payload, headers }] = fixture.writes;
  expect(path).toBe(requestPath);
  expect(payload).toEqual({ quantity: 2, note: "교실 재료 준비 · For Thursday’s studio", idempotencyKey: expect.any(String) });
  expect(headers["idempotency-key"]).toBe(payload.idempotencyKey);
  expect(headers["x-econovaria-csrf-token"]).toBe(csrf);
  expect(headers.authorization).toBeUndefined();
  expect(headers["x-player-session-token"]).toBeUndefined();
  const cookie = (await page.context().cookies(new URL(requestPath, baseURL).href))
    .find(({ name }) => name === "econovaria_player_session");
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict" });
  expect(await page.evaluate(() => document.cookie)).not.toContain("econovaria_player_session");
  // WebKit can attach HttpOnly cookies after the route interception callback.
  if (browserName === "chromium") expect(headers.cookie).toContain("econovaria_player_session=");
  await receipt.getByRole("button", { name: "Close receipt" }).click();
  await expect(opener).toBeFocused();
  await expect(page.locator(".player-terminal-inventory-meta")).toContainText("AVAILABLE1");
  await page.getByRole("button", { name: `Inspect ${name}`, exact: true }).press("Enter");
  const itemInspector = page.getByRole("dialog", { name, exact: true });
  await expect(itemInspector.locator("dl > div").filter({ has: page.getByText("Available", { exact: true }) }).locator("dd")).toHaveText("1");
  await expect(itemInspector.locator("dl > div").filter({ has: page.getByText("Reserved", { exact: true }) }).locator("dd")).toHaveText("3");
  expect(fixture.getInventoryReads()).toBe(2);
  expect(fixture.writes).toHaveLength(1);
});

test("an interrupted submission retains the draft and replays with the same key through a failed Inventory refresh", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const fixture = await installInventory(page, baseURL, { refreshUnavailable: true, interruptedWrite: true });
  await page.getByRole("button", { name: "Request redemption", exact: true }).click();
  const review = page.getByRole("dialog", { name: "Review redemption" });
  await review.getByLabel("Quantity").fill("2");
  await review.getByLabel("Optional note for the teacher").fill("교실 재료 준비 · For Thursday’s studio");
  await review.getByRole("button", { name: "Send request" }).click();
  await expect(review.getByRole("alert")).toHaveText("The game service is temporarily unavailable. Try again shortly.");
  await expect(review.getByLabel("Quantity")).toHaveValue("2");
  await expect(review.getByLabel("Optional note for the teacher")).toHaveValue("교실 재료 준비 · For Thursday’s studio");
  await expect(page.getByRole("dialog", { name: "Redemption receipt" })).toHaveCount(0);
  expect(fixture.getInventoryReads()).toBe(1);
  await review.getByRole("button", { name: "Send request" }).click();
  const receipt = page.getByRole("dialog", { name: "Redemption receipt" });
  await expect(receipt.getByText(reference)).toBeVisible();
  await expect.poll(() => fixture.getInventoryReads()).toBe(2);
  await expect(receipt.getByText("Pending teacher review")).toBeVisible();
  expect(fixture.writes).toHaveLength(2);
  expect(fixture.writes[1].payload).toEqual(fixture.writes[0].payload);
  expect(fixture.writes[1].headers["idempotency-key"]).toBe(fixture.writes[0].headers["idempotency-key"]);
});

test("leaving Inventory while a request is pending keeps its receipt out of the next route", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const held = Promise.withResolvers();
  const fixture = await installInventory(page, baseURL, { beforeReceipt: () => held.promise });
  await page.getByRole("button", { name: "Request redemption", exact: true }).click();
  const review = page.getByRole("dialog", { name: "Review redemption" });
  await review.getByRole("button", { name: "Send request" }).click();
  await expect.poll(() => fixture.writes.length).toBe(1);
  await page.keyboard.press("Escape");
  await expect(review).toBeVisible();
  await page.evaluate(() => globalThis.Econovaria.playerTerminal.navigate("dashboard"));
  await expect(review).toHaveCount(0);
  const response = page.waitForResponse((value) => value.url().endsWith(requestPath) && value.request().method() === "POST");
  held.resolve();
  await response;
  await expect.poll(() => fixture.getInventoryReads()).toBe(2);
  await expect(page.getByRole("dialog", { name: "Redemption receipt" })).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.Econovaria.playerTerminal.getState().route)).toBe("dashboard");
  expect(fixture.writes).toHaveLength(1);
});
