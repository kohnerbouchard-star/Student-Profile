import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const gameSession = { name: "Inventory test class", status: "active" };
const player = { playerIdentifier: "CARD-42", displayName: "Inventory test student", currencyCode: "ECO", status: "active" };
const expiresAt = "2099-08-28T03:00:00.000Z";
const csrf = "I".repeat(43);
const itemId = "classroom-workshop-pass";
const name = "국제 교실 워크숍 이용권 · InternationalClassroomWorkshopPassForSustainableMarketResearch";
const requestedAt = "2026-12-10T02:15:00.000Z";

const compactViewport = (testInfo) => testInfo.project.name.includes("mobile")
  ? { width: 320, height: 568 } : { width: 1024, height: 540 };

const inspectorClose = (dialog) => dialog.getByRole("button", { name: "Close", exact: true }).first();

async function installInventory(page, baseURL, { holdings } = {}) {
  const writes = [];
  let inventoryReads = 0;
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
      const workshop = {
        id: itemId, itemKey: itemId, storeItemId: itemId,
        name, category: "Other", description: "교실 승인 뒤 실물 이용권을 받아요.",
        quantityOwned: 4, quantityReserved: 1, quantityAvailable: 3,
        totalOwnedValue: 20, currencyCode: "ECO", itemStatus: "active", itemVisibility: "player",
        availableActions: ["inventory.redeem"], createdAt: "2026-12-09T07:30:22.000Z", updatedAt: requestedAt,
      };
      return route.fulfill({ json: { ok: true, availability: "available", generatedAt: requestedAt,
        items: holdings ? await holdings(workshop) : [workshop],
      } });
    }
    if (request.method() !== "GET") {
      writes.push({ path, method: request.method() });
      return route.fulfill({ status: 405, json: {} });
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
  const filter = page.getByRole("button", { name: "Other", exact: true });
  await filter.click();
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Inspect Invalid private identity" })).toHaveCount(0);
  const opener = page.getByRole("button", { name: `Inspect ${name}`, exact: true });
  await expect(opener).toHaveAttribute("data-player-inventory-inspect", itemId);
  await page.evaluate(async () => { await document.fonts.ready; });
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
  const close = inspectorClose(dialog);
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
  expect(layout.left).toBeGreaterThanOrEqual(0);
  expect(layout.right).toBeLessThanOrEqual(layout.width + 1);
  expect(layout.top).toBeGreaterThanOrEqual(0);
  expect(layout.bottom).toBeLessThanOrEqual(layout.height + 1);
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

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await dialog.evaluate((node) => {
      return [node, ...node.querySelectorAll(".player-terminal-modal-head, .player-terminal-modal-body, .player-terminal-modal-footer, dd")].every((item) =>
        item.scrollWidth <= item.clientWidth + 1
      );
    }), `Inspector at ${width}px with 200% text`).toBe(true);
    await expect(dialog.getByRole("button", { name: "Close", exact: true }).last()).toBeInViewport();
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  present = false;
  await page.evaluate(() => globalThis.Econovaria.playerTerminal.refreshResources(["inventory"]));
  await expect(dialog).toHaveAccessibleName("Item details");
  await expect(dialog.getByRole("status")).toHaveText("This item no longer appears in your current Inventory.");
  await expect(dialog.getByText(name, { exact: true })).toHaveCount(0);
  await expect(dialog.getByText("Reserved", { exact: true })).toHaveCount(0);
  // Refresh replaces the inspector before the next frame restores keyboard focus.
  await expect(inspectorClose(dialog)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Inventory", exact: true })).toBeFocused();
  expect(fixture.getInventoryReads()).toBe(2);
  expect(fixture.writes).toHaveLength(0);
});

test("Inventory name search combines with category and keeps visible holdings usable", async ({ page, baseURL }, testInfo) => {
  let stocked = true;
  const fixture = await installInventory(page, baseURL, { holdings: (workshop) => stocked ? [
    workshop,
    ...Array.from({ length: 25 }, (_, index) => ({
      ...workshop, id: `fabric-${index}`, itemKey: `fabric-${index}`, storeItemId: `fabric-${index}`,
      name: `Fabric ${index + 1}`, category: "Material", availableActions: [],
    })),
  ] : [] });
  const inventory = page.locator('[data-page="inventory"]');
  const search = inventory.getByRole("searchbox", { name: "Find an item by name" });
  const count = inventory.getByRole("status");
  const material = inventory.getByRole("button", { name: "Material", exact: true });
  const all = inventory.getByRole("button", { name: "All", exact: true });
  const opener = inventory.getByRole("button", { name: `Inspect ${name}`, exact: true });
  const save = testInfo.project.name === "chromium-desktop";
  await expect(inventory.getByText("See what you own and what’s free to use or sell.")).toBeVisible();
  await expect(count).toHaveText("26 item types shown");
  await search.fill("  WORKSHOPPASS  ");
  await search.press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("WORKSHOPPASS");
  await expect(count).toHaveText("1 item type shown");
  await expect(opener).toBeVisible();
  await material.press("Enter");
  await expect(material).toBeFocused();
  await expect(count).toHaveText("0 item types shown");
  await expect(inventory.getByText("No matching items")).toBeVisible();
  await expect(opener).toHaveCount(0);
  await all.press("Enter");
  await expect(count).toHaveText("1 item type shown");
  await opener.press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  await expect(dialog).toBeVisible();
  await expect(inspectorClose(dialog)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(search).toHaveValue("WORKSHOPPASS");

  await page.evaluate(() => globalThis.Econovaria.playerTerminal.refreshResources(["inventory"]));
  await expect(search).toHaveValue("WORKSHOPPASS");
  await expect(count).toHaveText("1 item type shown");
  const card = inventory.locator(".player-terminal-inventory-card");
  await expect(card.locator(".player-terminal-inventory-meta > span").filter({ hasText: "OWNED" })).toContainText("4");
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const zoom of [100, 200]) {
      await page.evaluate((size) => { document.documentElement.style.fontSize = `${size}%`; }, zoom);
      expect(await card.evaluate((node) => {
        const heading = node.querySelector("h3");
        const bounds = heading.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(heading);
        const fits = (element) => element.scrollWidth <= element.clientWidth + 1;
        return fits(document.documentElement) && fits(node) &&
          fits(document.querySelector("[data-player-inventory-search]")) &&
          [...range.getClientRects()].every((rect) => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1);
      }), `Inventory at ${width}px with ${zoom}% text`).toBe(true);
      await opener.click({ trial: true });
      await expect(opener, `Inspect at ${width}px with ${zoom}% text`).toBeInViewport({ ratio: 1 });
      if (save && zoom === 100 && [360, 1440].includes(width)) {
        await page.screenshot({ path: testInfo.outputPath(`${width}-inventory-search.png`), scale: "css", animations: "disabled" });
        if (width === 360) {
          await search.evaluate((field) => field.scrollIntoView({ block: "center", behavior: "instant" }));
          await page.screenshot({ path: testInfo.outputPath("360-inventory-filters.png"), scale: "css", animations: "disabled" });
        }
      }
    }
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await inventory.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(count).toHaveText("26 item types shown");
  stocked = false;
  await page.evaluate(() => globalThis.Econovaria.playerTerminal.refreshResources(["inventory"]));
  await expect(inventory.getByText("Your Inventory is empty")).toBeVisible();
  expect(fixture.getInventoryReads()).toBe(3);
  expect(fixture.writes).toHaveLength(0);
});
