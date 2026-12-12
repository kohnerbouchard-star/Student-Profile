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
const craftingPath = "/players/me/crafting";
const storeItemsPath = "/players/me/store/items";
const purchasesPath = "/players/me/store/purchases";
const contractsPath = "/players/me/contracts";
const contractRewardsPath = `${contractsPath}/item-rewards`;
const craftingAcquisitionsPath = "/players/me/inventory/crafting-acquisitions";
const marketplaceAcquisitionsPath = "/players/me/inventory/marketplace-acquisitions";

const compactViewport = (testInfo) => testInfo.project.name.includes("mobile")
  ? { width: 320, height: 568 } : { width: 1024, height: 540 };

function observeInventoryActivation(opener) {
  return opener.evaluateHandle((node) => {
    const position = { beforeAction: scrollY, atActivation: null };
    node.addEventListener("click", () => { position.atActivation = scrollY; }, { capture: true, once: true });
    return position;
  });
}

async function installInventory(page, baseURL, {
  refreshUnavailable = false, interruptedWrite = false, beforeReceipt, holdings, craftingRead, acquisitionsRead, catalogRead, contractsRead,
  contractRewardsRead, craftingAcquisitionsRead, marketplaceAcquisitionsRead,
} = {}) {
  const writes = [];
  let craftingReads = 0;
  let acquisitionsReads = 0;
  let catalogReads = 0;
  let contractReads = 0;
  let contractRewardsReads = 0;
  let craftingAcquisitionReads = 0;
  let marketplaceAcquisitionReads = 0;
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
      capabilities: { routes: { dashboard: true, inventory: true, crafting: Boolean(craftingRead), store: Boolean(acquisitionsRead || catalogRead),
        contracts: Boolean(contractsRead) }, actions: { inventoryUse: true, craftItem: Boolean(craftingRead),
        contractAccept: Boolean(contractsRead), contractSubmit: Boolean(contractsRead) } },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "inventory", operations: [{ method: "GET", pathTemplate: "/players/me/inventory" }] },
        { key: "inventoryRedemptions", operations: [{ method: "POST", pathTemplate: "/players/me/inventory/:itemId/redemptions" }] },
        ...(craftingRead ? [{ key: "crafting", operations: [
          { method: "GET", pathTemplate: craftingPath },
          { method: "POST", pathTemplate: `${craftingPath}/jobs` },
        ] }] : []),
        ...(acquisitionsRead || catalogRead
          ? [{ key: "store", operations: [{ method: "GET", pathTemplate: storeItemsPath }] }]
          : []),
        ...(acquisitionsRead ? [{ key: "storePurchase", operations: [{ method: "GET", pathTemplate: purchasesPath }] }] : []),
        ...(contractsRead ? [
          { key: "contracts", operations: [{ method: "GET", pathTemplate: contractsPath }] },
          { key: "contractAccept", operations: [{ method: "POST", pathTemplate: `${contractsPath}/:contractKey/accept` }] },
          { key: "contractSubmit", operations: [{ method: "POST", pathTemplate: `${contractsPath}/:contractKey/submit` }] },
        ] : []),
        ...(contractRewardsRead ? [{ key: "contractRewardHistory", operations: [{ method: "GET", pathTemplate: contractRewardsPath }] }] : []),
        ...(craftingAcquisitionsRead ? [{ key: "inventoryCraftingAcquisitions", operations: [
          { method: "GET", pathTemplate: craftingAcquisitionsPath },
        ] }] : []),
        ...(marketplaceAcquisitionsRead ? [{ key: "inventoryMarketplaceAcquisitions", operations: [
          { method: "GET", pathTemplate: marketplaceAcquisitionsPath },
        ] }] : []),
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession, me: player, public: {} } });
    if (path === craftingPath && request.method() === "GET" && craftingRead) {
      return route.fulfill(await craftingRead(++craftingReads));
    }
    if (path === storeItemsPath && request.method() === "GET" && catalogRead) {
      return route.fulfill(await catalogRead(++catalogReads));
    }
    if (path === purchasesPath && request.method() === "GET" && acquisitionsRead) {
      return route.fulfill(await acquisitionsRead(++acquisitionsReads));
    }
    if (path === contractsPath && request.method() === "GET" && contractsRead) {
      return route.fulfill(await contractsRead(++contractReads));
    }
    if (path === craftingAcquisitionsPath && craftingAcquisitionsRead) {
      expect(request.method()).toBe("GET");
      const selector = new URL(request.url()).searchParams;
      expect([...selector.keys()]).toEqual(["canonicalItemKey"]);
      return route.fulfill(await craftingAcquisitionsRead(++craftingAcquisitionReads, selector.get("canonicalItemKey"))).catch(() => {});
    }
    if (path === marketplaceAcquisitionsPath && marketplaceAcquisitionsRead) {
      expect(request.method()).toBe("GET");
      const selector = new URL(request.url()).searchParams;
      expect([...selector.keys()]).toEqual(["canonicalItemKey"]);
      return route.fulfill(await marketplaceAcquisitionsRead(++marketplaceAcquisitionReads, selector.get("canonicalItemKey"))).catch(() => {});
    }
    if (path === contractRewardsPath && contractRewardsRead) {
      expect(request.method()).toBe("GET");
      expect([...new URL(request.url()).searchParams]).toEqual([["storeItemKey", itemId]]);
      return route.fulfill(await contractRewardsRead(++contractRewardsReads)).catch(() => {});
    }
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
  return {
    writes, getInventoryReads: () => inventoryReads, getCraftingReads: () => craftingReads,
    getAcquisitionsReads: () => acquisitionsReads, getCatalogReads: () => catalogReads, getContractReads: () => contractReads,
    getContractRewardsReads: () => contractRewardsReads,
    getCraftingAcquisitionsReads: () => craftingAcquisitionReads,
    getMarketplaceAcquisitionsReads: () => marketplaceAcquisitionReads,
  };
}

const canonicalItemKey = "workshop_material";
const craftingRecipeKey = "recipe.thermal_case";
const craftingRecipeName = "Build a thermal transit case";
const recipeOutputName = "Recover transit materials";
const relatedHolding = (workshop) => ({ ...workshop, canonicalItemKey, sourceStoreItemKey: itemId });
const ownedItemIdentity = (key) => ({ id: key, itemKey: key, storeItemId: key });

const craftingRecipe = {
  id: craftingRecipeKey, recipeKey: craftingRecipeKey, name: craftingRecipeName, category: "equipment", duration: "5 min",
  description: "Assemble an insulated shipping case.", enabled: true, unlockStatus: "Unlocked", maxCraft: 4,
  requiredWorkshop: "Tier 1", requiredTools: ["Insulated press"], requiredEntitlements: [],
  ingredients: [{ itemKey: canonicalItemKey, name, owned: 3, required: 4 }],
  outputs: [{ itemKey: "thermal_case", name: "Thermal case", quantity: 1, outputKind: "stackable" }],
};
const aliasDecoyRecipe = { ...craftingRecipe, id: "recipe.alias_decoy", recipeKey: "recipe.alias_decoy",
  name: "Alias and display name decoy", ingredients: [{ ...craftingRecipe.ingredients[0], itemKey: itemId }] };
const outputRecipe = { ...craftingRecipe, id: "recipe.recovery", recipeKey: "recipe.recovery", name: recipeOutputName,
  ingredients: aliasDecoyRecipe.ingredients, outputs: [{ itemKey: canonicalItemKey, name, quantity: 3, outputKind: "stackable" }] };

const craftingBody = (recipes) => ({ ok: true, generatedAt: requestedAt, data: {
  schemaVersion: 2, packActive: true, workshopLevel: "Tier 1", workshopNote: "Approved class workshop",
  materialSlotsUsed: 1, materialSlotsMax: 999, recipes, queue: [], equipment: [], effects: [], effectHistory: [],
} });

const currentStoreName = "Studio workshop starter kit";
const currentStoreItem = {
  itemKey: itemId, name: currentStoreName, description: "Materials and access for the scheduled workshop.",
  category: "equipment", price: 19, currencyCode: "ECO", stockQuantity: 6,
  status: "active", visibility: "visible", sortOrder: 1, updatedAt: requestedAt,
};
const currentStoreOffer = {
  offerKey: `sof_${"b".repeat(32)}`, sellerKind: "seeded", sellerPartyKey: `pty_${"c".repeat(32)}`,
  sellerName: "Classroom Supply Office", businessKey: null, businessName: null, unitPrice: 19,
  currencyCode: "ECO", availableQuantity: 6, status: "active", purchasability: "system_offer", purchasable: true, version: 1,
};
const currentStoreProduct = {
  catalogItemKey: `itm_${"a".repeat(32)}`, canonicalItemKey, storeItemKey: itemId,
  name: currentStoreName, description: currentStoreItem.description, category: currentStoreItem.category,
  currencyCode: "ECO", bestOfferKey: currentStoreOffer.offerKey, bestUnitPrice: 19,
  totalAvailableQuantity: 6, sellerCount: 1, offerCount: 1, offers: [currentStoreOffer], updatedAt: requestedAt,
};
const storeLookalike = {
  ...currentStoreProduct, catalogItemKey: `itm_${"d".repeat(32)}`, storeItemKey: "similar-workshop-kit",
  name: "A similar workshop kit", bestOfferKey: null, bestUnitPrice: null, totalAvailableQuantity: 0,
  sellerCount: 0, offerCount: 0, offers: [],
};
const completeCatalog = { ok: true, items: [currentStoreItem], products: [storeLookalike, currentStoreProduct] };

const relatedContract = {
  contractKey: "contract.studio-workshop-evidence.v1", title: "Record the studio workshop results", status: "active",
  category: "workshop", description: "Document the workshop’s measured results.",
  requirementsPayload: { items: ["Describe the quantities used for each test."] },
  rewardPayload: { items: [{ itemKey: itemId, name, quantity: 1 }] },
  itemReferences: [{ relationship: "listed_reward", canonicalItemKey, storeItemKey: itemId }],
};
const decoyContract = { ...relatedContract, contractKey: "contract.other-workshop.v1", title: "Review the earlier workshop",
  itemReferences: [] };
const legacyContract = { contractKey: "contract.legacy-workshop.v1", title: "Legacy reward record", status: "active",
  rewardPayload: relatedContract.rewardPayload };
const activeContractProgress = { contractKey: relatedContract.contractKey, status: "in_progress", submittedAt: null };
const contractBody = (contracts, progress = []) => ({ json: { ok: true, contracts, progress } });
const listedRequirement = { relationship: "listed_requirement", canonicalItemKey, itemName: name, quantity: 4, availability: "active" };
const requiredMaterialContract = {
  ...relatedContract, title: "Document the workshop materials", rewardPayload: {},
  requirementsPayload: { manualText: "Explain how you used the workshop materials.\nInclude your measurements." },
  itemReferences: [listedRequirement, { relationship: "listed_requirement", canonicalItemKey: "old-material", itemName: "Retired workshop shelf", quantity: 1, availability: "unavailable" }],
  itemRequirementCoverage: "available",
};
const canonicalHolding = (workshop) => ({ ...workshop, storeItemId: undefined, canonicalItemKey });
const issuedRewardsBody = (coverage, receipts = []) => ({ json: { ok: true, coverage, receipts } });
const awardedWorkshop = {
  receiptRef: `cir_${"a".repeat(32)}`, contractKey: "contract.published-workshop-materials.v1",
  contractTitle: "국제 교실 물류 워크숍 · InternationalClassroomLogisticsWorkshopResearchMaterials",
  quantity: 3, issuedAt: "2026-12-09T10:16:37.123456Z",
};
const unnamedReward = {
  receiptRef: `cir_${"b".repeat(32)}`, contractKey: "contract.removed-workshop.v1",
  quantity: 1, issuedAt: "2026-12-08T07:45:08.987654+02:00",
};
const olderIssuedRewards = Array.from({ length: 23 }, (_, index) => ({
  receiptRef: `cir_${index.toString(16).padStart(32, "0")}`, contractKey: `contract.earlier-workshop-${index}.v1`,
  quantity: 1, issuedAt: `2026-12-07T05:45:${59 - index}.000000Z`,
}));

test.use({ locale: "en-US" });

test("installed Inventory shows issued Contract reward history separately from current listed rewards", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const held = Promise.withResolvers();
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [relatedHolding(workshop)],
    contractsRead: () => contractBody([relatedContract], [activeContractProgress]),
    contractRewardsRead: async () => {
      await held.promise;
      return issuedRewardsBody("bounded", [awardedWorkshop, unnamedReward, ...olderIssuedRewards]);
    },
  });
  const opener = page.getByRole("button", { name: `Inspect ${name}`, exact: true });
  await opener.press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  const listed = dialog.getByRole("region", { name: "Related Contracts" });
  const history = dialog.getByRole("region", { name: "Issued Contract rewards" });
  expect(fixture.getContractRewardsReads()).toBe(0);
  await listed.getByRole("button", { name: "Find related Contracts" }).press("Enter");
  await expect(listed.getByText("Listed reward", { exact: true })).toBeVisible();
  await expect(listed.getByRole("button", { name: relatedContract.title })).toBeVisible();
  const lookup = history.getByRole("button", { name: "Find issued rewards" });
  try {
    await lookup.press("Enter");
    await expect(lookup).toHaveAttribute("aria-disabled", "true");
    await expect(history.getByRole("status")).toHaveText("Checking issued Contract rewards…");
    await expect.poll(fixture.getContractRewardsReads).toBe(1);
  } finally {
    held.resolve();
  }
  await expect(history.getByRole("heading")).toBeFocused();
  await expect(history.getByText("Showing the latest 25 retained reward records.")).toBeVisible();
  const grants = history.getByRole("listitem");
  await expect(grants).toHaveCount(25);
  await expect(grants.nth(0)).toContainText(awardedWorkshop.contractTitle);
  await expect(grants.nth(0)).toContainText("3 units granted");
  await expect(grants.nth(0)).toContainText(/Recorded Dec 9, 2026.*10:16:37 AM UTC/u);
  await expect(grants.nth(0).locator("time")).toHaveAttribute("datetime", awardedWorkshop.issuedAt);
  await expect(grants.nth(1)).toContainText("Contract reward");
  await expect(grants.nth(1)).toContainText("1 unit granted");
  await expect(grants.nth(1)).toContainText(/Recorded Dec 8, 2026.*05:45:08 AM UTC/u);
  await expect(grants.nth(1).locator("time")).toHaveAttribute("datetime", unnamedReward.issuedAt);
  await expect(history.getByRole("button")).toHaveCount(0);
  await expect(history.getByRole("link")).toHaveCount(0);
  await expect(history.getByText(relatedContract.title)).toHaveCount(0);
  await expect(history.getByText(unnamedReward.contractKey)).toHaveCount(0);
  await expect(listed.getByText(awardedWorkshop.contractTitle)).toHaveCount(0);
  await grants.nth(0).scrollIntoViewIfNeeded();
  await expect(grants.nth(0)).toBeInViewport({ ratio: 0.99 });
  expect(await grants.nth(0).evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  await page.screenshot({ path: testInfo.outputPath("inventory-issued-contract-rewards.png"), animations: "disabled", scale: "css" });
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  expect(fixture.getContractReads()).toBe(1);
  expect(fixture.getContractRewardsReads()).toBe(1);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory retries unavailable Contract reward history and confirms retained empty history", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const nonStoreName = "Ceremony credential";
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [relatedHolding(workshop), { ...workshop, ...ownedItemIdentity("ceremony-credential"),
      storeItemId: undefined, name: nonStoreName, canonicalItemKey: "ceremony_credential", availableActions: [] }],
    contractRewardsRead: (read) => issuedRewardsBody(read === 1 ? "unavailable" : "retained"),
  });
  await page.getByRole("button", { name: `Inspect ${name}`, exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  const history = dialog.getByRole("region", { name: "Issued Contract rewards" });
  const empty = history.getByText("No issued Contract rewards for this item were found in the retained records.");
  await expect(dialog.getByRole("region", { name: "Related Contracts" })).toHaveCount(0);
  await history.getByRole("button", { name: "Find issued rewards" }).press("Enter");
  await expect(history.getByRole("status")).toHaveText("Issued Contract rewards are unavailable.");
  const retry = history.getByRole("button", { name: "Retry issued rewards" });
  await expect(retry).toBeFocused();
  await expect(empty).toHaveCount(0);
  await retry.press("Enter");
  await expect(history.getByRole("heading")).toBeFocused();
  await expect(empty).toBeVisible();
  await expect(history.getByRole("listitem")).toHaveCount(0);
  await expect(history.getByText("retained reward records", { exact: false })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: `Inspect ${nonStoreName}` }).press("Enter");
  const otherItem = page.getByRole("dialog", { name: nonStoreName });
  await expect(otherItem).toBeVisible();
  await expect(otherItem.getByRole("region", { name: "Issued Contract rewards" })).toHaveCount(0);
  expect(fixture.getContractRewardsReads()).toBe(2);
  expect(fixture.getContractReads()).toBe(0);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory opens only the exact current Contract and preserves the active review and return", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(compactViewport(testInfo));
  const held = Promise.withResolvers();
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [...Array.from({ length: 4 }, (_, index) => ({ ...workshop, ...ownedItemIdentity(`lab-stock-${index}`),
      name: `Lab stock ${index + 1}`, availableActions: [] })), relatedHolding(workshop)],
    contractsRead: async (read) => {
      if (read === 2) await held.promise;
      return contractBody([decoyContract, relatedContract, legacyContract],
        [{ ...activeContractProgress, contractKey: decoyContract.contractKey }, activeContractProgress]);
    },
  });
  const opener = page.getByRole("button", { name: `Inspect ${name}`, exact: true });
  await expect(opener).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; });
  const filter = page.getByRole("button", { name: "Other", exact: true });
  await filter.press("Enter");
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await opener.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  const observation = await observeInventoryActivation(opener);
  await opener.press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("region", { name: "Issued Contract rewards" })).toHaveCount(0);
  const { atActivation } = await observation.jsonValue();
  await observation.dispose();
  expect(atActivation).toBeGreaterThan(0);
  const related = dialog.getByRole("region", { name: "Related Contracts" });
  expect(fixture.getContractReads()).toBe(0);
  await related.getByRole("button", { name: "Find related Contracts" }).press("Enter");
  await expect(related.getByRole("heading")).toBeFocused();
  await expect(related.getByText("Listed reward", { exact: true })).toBeVisible();
  await expect(related.getByText("Some current Contracts didn’t provide item relationship details.")).toBeVisible();
  await expect(related.getByText(decoyContract.title, { exact: true })).toHaveCount(0);
  await expect(related.getByText(legacyContract.title, { exact: true })).toHaveCount(0);
  const link = related.getByRole("button", { name: relatedContract.title, exact: true });
  await expect(link).toHaveAttribute("data-player-inventory-contract", relatedContract.contractKey);
  await link.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("inventory-related-contracts.png"), animations: "disabled", scale: "css" });
  try {
    if (mobile) await link.tap();
    else await link.press("Enter");
    await expect(page).toHaveURL(/#contracts$/);
    await expect.poll(fixture.getContractReads).toBe(2);
    await expect(page.locator('[data-skeleton-route="contracts"]')).toBeVisible();
    await expect(page.locator('form[data-player-form="contract-submit"]')).toHaveCount(0);
  } finally {
    held.resolve();
  }
  const detail = page.locator(".player-terminal-contract-detail");
  await expect(detail.getByRole("heading", { name: relatedContract.title })).toBeFocused();
  await expect(detail.getByRole("heading", { name: relatedContract.title })).toBeInViewport();
  await expect(page.locator('[data-player-contract-tab="Active"]')).toHaveAttribute("aria-pressed", "true");
  await expect(detail.locator('form[data-player-form="contract-submit"]')).toHaveAttribute("data-contract-id", relatedContract.contractKey);
  await expect(detail.getByRole("button", { name: "Submit for review" })).toBeEnabled();
  await expect(detail.locator("[data-player-contract-accept]")).toHaveCount(0);
  const back = detail.getByRole("button", { name: "Back to item details" });
  await expect(back).toBeInViewport({ ratio: 0.99 });
  await page.screenshot({ path: testInfo.outputPath("inventory-linked-contract.png"), animations: "disabled", scale: "css" });
  await back.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(link).toBeFocused();
  const restoredPosition = await page.evaluate(() => scrollY);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(atActivation, 0);
  await testInfo.attach("inventory-contract-return", { contentType: "application/json",
    body: JSON.stringify({ atActivation, restoredPosition, afterClose: await page.evaluate(() => scrollY) }) });
  expect(fixture.getContractReads()).toBe(2);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory retires a same-key Contract when its fresh typed item reward reference is removed", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [relatedHolding(workshop)],
    contractsRead: (read) => contractBody([decoyContract, read === 1 ? relatedContract : { ...relatedContract, itemReferences: [] }],
      [{ ...activeContractProgress, contractKey: decoyContract.contractKey }, activeContractProgress]),
  });
  await page.getByRole("button", { name: `Inspect ${name}`, exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  const related = dialog.getByRole("region", { name: "Related Contracts" });
  await related.getByRole("button", { name: "Find related Contracts" }).press("Enter");
  await related.getByRole("button", { name: relatedContract.title, exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: "Contract unavailable" })).toBeFocused();
  await expect(page.locator('form[data-player-form="contract-submit"], [data-player-contract-accept]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Retry Contract", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Back to item details" }).press("Enter");
  await expect(dialog).toBeVisible();
  await expect(related.getByRole("heading")).toBeFocused();
  await expect(related.getByText("No current Contract links are available for this item.")).toBeVisible();
  await expect(related.locator("[data-player-inventory-contract]")).toHaveCount(0);
  expect(fixture.getContractReads()).toBe(2);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory opens a typed item requirement without treating the holding as evidence", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [canonicalHolding(workshop)],
    contractsRead: () => contractBody([requiredMaterialContract, { ...decoyContract,
      itemReferences: [{ ...listedRequirement, canonicalItemKey: "similar-workshop-material" }], itemRequirementCoverage: "available" }], [activeContractProgress]),
  });
  const opener = page.getByRole("button", { name: `Inspect ${name}`, exact: true });
  await opener.press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  const related = dialog.getByRole("region", { name: "Related Contracts" });
  await related.getByRole("button", { name: "Find related Contracts" }).press("Enter");
  const link = related.getByRole("button", { name: requiredMaterialContract.title, exact: true });
  await expect(related.getByText("Listed requirement · 4 units")).toBeVisible();
  await expect(related.getByRole("button", { name: decoyContract.title })).toHaveCount(0);
  await expect(dialog.getByRole("region", { name: "Issued Contract rewards" })).toHaveCount(0);
  await link.press("Enter");
  const detail = page.locator(".player-terminal-contract-detail");
  await expect(detail.getByRole("heading", { name: requiredMaterialContract.title })).toBeFocused();
  await expect(detail.getByRole("region", { name: "Inventory item context" })).toContainText("is a listed requirement.");
  await expect(detail.getByRole("region", { name: "Submission requirements" })).toContainText("Explain how you used the workshop materials.");
  const declarations = detail.getByRole("region", { name: "Listed item requirements" });
  await expect(declarations.getByRole("listitem").nth(0)).toContainText(`${name} · 4 units`);
  await expect(declarations.getByRole("listitem").nth(1)).toContainText("Retired workshop shelf · 1 unit · Item unavailable");
  await expect(detail.getByRole("button", { name: "Submit for review" })).toBeEnabled();
  await expect(declarations.getByRole("button")).toHaveCount(0);
  await declarations.scrollIntoViewIfNeeded();
  expect(await declarations.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath("contract-listed-item-requirements.png"), animations: "disabled", scale: "css" });
  await detail.getByRole("button", { name: "Back to item details" }).press("Enter");
  await expect(link).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  expect(fixture.getContractReads()).toBe(2);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory cannot reopen a stale requirement through a new reward with the same Contract key", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [canonicalHolding(workshop)],
    contractsRead: (read) => contractBody([read === 1 ? requiredMaterialContract : {
      ...relatedContract, title: requiredMaterialContract.title, itemRequirementCoverage: "available",
    }], [activeContractProgress]),
  });
  await page.getByRole("button", { name: `Inspect ${name}`, exact: true }).press("Enter");
  const related = page.getByRole("dialog", { name, exact: true }).getByRole("region", { name: "Related Contracts" });
  await related.getByRole("button", { name: "Find related Contracts" }).press("Enter");
  await related.getByRole("button", { name: requiredMaterialContract.title }).press("Enter");
  await expect(page.getByRole("heading", { name: "Contract unavailable" })).toBeFocused();
  await expect(page.getByText("This Contract no longer has the item link you opened.")).toBeVisible();
  await expect(page.locator('form[data-player-form="contract-submit"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Back to item details" }).press("Enter");
  await expect(related.getByRole("button", { name: requiredMaterialContract.title })).toBeFocused();
  await expect(related.getByText("Listed requirement", { exact: false })).toHaveCount(0);
  await expect(related.getByText("Listed reward", { exact: true })).toBeVisible();
  expect(fixture.getContractReads()).toBe(2);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory distinguishes unreadable Contract relationships from a confirmed empty list", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [relatedHolding(workshop)],
    contractsRead: (read) => contractBody([{ ...legacyContract, itemReferences: [], itemRequirementCoverage: read === 1 ? "unavailable" : "available" }]),
  });
  await page.getByRole("button", { name: `Inspect ${name}`, exact: true }).press("Enter");
  const related = page.getByRole("dialog", { name, exact: true }).getByRole("region", { name: "Related Contracts" });
  await related.getByRole("button", { name: "Find related Contracts" }).press("Enter");
  const retry = related.getByRole("button", { name: "Retry related Contracts" });
  await expect(related.getByRole("status")).toHaveText("Related Contracts couldn’t be confirmed.");
  await expect(retry).toBeFocused();
  await expect(related.getByText("No current Contract links are available for this item.")).toHaveCount(0);
  await retry.press("Enter");
  await expect(related.getByRole("heading")).toBeFocused();
  await expect(related.getByText("No current Contract links are available for this item.")).toBeVisible();
  await expect(related.locator("[data-player-inventory-contract]")).toHaveCount(0);
  expect(fixture.getContractReads()).toBe(2);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory opens only the exact fresh Store listing and preserves its return position", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(compactViewport(testInfo));
  const revalidation = Promise.withResolvers();
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [
      ...Array.from({ length: 4 }, (_, index) => ({ ...workshop, ...ownedItemIdentity(`shelf-stock-${index}`),
        name: `Shelf stock ${index + 1}`, availableActions: [] })),
      relatedHolding(workshop),
    ],
    catalogRead: async (read) => {
      if (read === 2) await revalidation.promise;
      return { json: completeCatalog };
    },
    acquisitionsRead: () => ({ json: { ok: true, purchases: [] } }),
  });
  const opener = page.getByRole("button", { name: `Inspect ${name}`, exact: true });
  await expect(opener).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; });
  const filter = page.getByRole("button", { name: "Other", exact: true });
  await filter.press("Enter");
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await opener.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  const observation = await observeInventoryActivation(opener);
  await opener.press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  await expect(dialog).toBeVisible();
  const { atActivation } = await observation.jsonValue();
  await observation.dispose();
  expect(atActivation).toBeGreaterThan(0);

  const listing = dialog.getByRole("region", { name: "Store listing", exact: true });
  expect(fixture.getCatalogReads()).toBe(0);
  await listing.getByRole("button", { name: "Find Store listing" }).press("Enter");
  await expect(listing.getByRole("heading", { name: "Store listing" })).toBeFocused();
  const link = listing.getByRole("button", { name: `View ${currentStoreName} in Store`, exact: true });
  await expect(link).toHaveAttribute("data-player-inventory-store-item", itemId);
  await expect(listing.getByText(storeLookalike.name, { exact: false })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Find Store purchases" })).toBeVisible();
  expect(fixture.getAcquisitionsReads()).toBe(0);
  expect(fixture.getCatalogReads()).toBe(1);
  await link.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("inventory-exact-store-discovery.png"), animations: "disabled", scale: "css" });
  try {
    if (mobile) await link.tap();
    else await link.press("Enter");
    await expect(page).toHaveURL(/#store$/);
    await expect.poll(fixture.getCatalogReads).toBe(2);
    await expect(page.locator('[data-skeleton-route="store"]')).toBeVisible();
    await expect(page.locator('[data-page="store"]:not([data-skeleton-route]) .player-terminal-store-card')).toHaveCount(0);
    await expect(page.getByRole("heading", { name: currentStoreName, exact: true })).toHaveCount(0);
  } finally {
    revalidation.resolve();
  }

  const surface = page.locator('[data-page="store"]');
  const selected = surface.getByRole("heading", { name: currentStoreName, exact: true });
  await expect(selected).toBeFocused();
  await expect(selected).toBeInViewport();
  await expect(surface.locator(".player-terminal-store-card")).toHaveCount(1);
  await expect(surface.getByText(storeLookalike.name, { exact: true })).toHaveCount(0);
  await expect(surface.getByText("Classroom Supply Office", { exact: true })).toBeVisible();
  await expect(surface.getByText("6 available", { exact: true })).toBeVisible();
  await expect(surface.getByText("ECO 19", { exact: true })).toBeVisible();
  await expect(surface.locator("[data-player-purchase]")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const back = surface.getByRole("button", { name: "Back to item details" });
  await expect(back).toBeInViewport({ ratio: 0.99 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(compactViewport(testInfo).width);
  await page.screenshot({ path: testInfo.outputPath("inventory-exact-store-listing.png"), animations: "disabled", scale: "css" });
  expect(fixture.getCatalogReads()).toBe(2);

  await back.press("Enter");
  await expect(page).toHaveURL(/#inventory$/);
  await expect(dialog).toBeVisible();
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport();
  const restoredPosition = await page.evaluate(() => scrollY);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(atActivation, 0);
  await testInfo.attach("inventory-store-return", { contentType: "application/json",
    body: JSON.stringify({ atActivation, restoredPosition, afterClose: await page.evaluate(() => scrollY) }) });
  expect(fixture.getCatalogReads()).toBe(2);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory retires a Store link after the scoped catalog removes its exact item", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [relatedHolding(workshop)],
    catalogRead: (read) => ({ json: read === 1 ? completeCatalog : { ok: true, items: [], products: [storeLookalike] } }),
  });
  await page.getByRole("button", { name: `Inspect ${name}`, exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  const listing = dialog.getByRole("region", { name: "Store listing", exact: true });
  await listing.getByRole("button", { name: "Find Store listing" }).press("Enter");
  await listing.getByRole("button", { name: `View ${currentStoreName} in Store` }).press("Enter");
  await expect(page).toHaveURL(/#store$/);
  await expect(page.getByRole("heading", { name: "Store listing unavailable" })).toBeFocused();
  await expect(page.getByText("The current Store catalog didn’t return a listing for this item.")).toBeVisible();
  await expect(page.locator(".player-terminal-store-card")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Retry Store listing" })).toHaveCount(0);
  await page.getByRole("button", { name: "Back to item details" }).press("Enter");
  await expect(dialog).toBeVisible();
  await expect(listing.getByRole("heading", { name: "Store listing" })).toBeFocused();
  await expect(listing.getByText("This item wasn’t listed in the current Store catalog.")).toBeVisible();
  await expect(listing.locator("[data-player-inventory-store-item]")).toHaveCount(0);
  expect(fixture.getCatalogReads()).toBe(2);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory refuses a Store link after its holding is rebound under the same public key", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  let rebound = false;
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [{ ...relatedHolding(workshop), ...(rebound ? { canonicalItemKey: "rebound_workshop_asset" } : {}) }],
    catalogRead: () => ({ json: completeCatalog }),
  });
  await page.getByRole("button", { name: `Inspect ${name}`, exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  const listing = dialog.getByRole("region", { name: "Store listing", exact: true });
  await listing.getByRole("button", { name: "Find Store listing" }).press("Enter");
  const link = listing.getByRole("button", { name: `View ${currentStoreName} in Store`, exact: true });
  await expect(link).toBeVisible();
  rebound = true;
  await link.press("Enter");
  const surface = page.locator('[data-page="store"]:not([data-skeleton-route])');
  await expect(surface.getByRole("heading", { name: "Store listing unavailable" })).toBeFocused();
  await expect(surface.locator(".player-terminal-store-card")).toHaveCount(0);
  expect(fixture.getCatalogReads()).toBe(2);
  expect(fixture.getInventoryReads()).toBe(2);

  const back = surface.getByRole("button", { name: "Back to item details" });
  const browse = surface.getByRole("button", { name: "Browse Store" });
  for (const action of [browse, back]) {
    await action.focus();
    await page.evaluate(() => globalThis.Econovaria.playerTerminal.refreshResources(["store"]));
    await expect(action).toBeFocused();
    await expect(surface.locator(".player-terminal-store-card")).toHaveCount(0);
  }
  expect(fixture.getCatalogReads()).toBe(4);
  await back.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(listing.getByRole("heading", { name: "Store listing" })).toBeFocused();
  await expect(listing.getByRole("button", { name: "Find Store listing" })).toBeVisible();
  await expect(link).toHaveCount(0);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory refuses duplicate and partial Store matches and safely displays a confirmed legacy listing", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [relatedHolding(workshop)],
    catalogRead: (read) => {
      if (read === 1) return { json: { ...completeCatalog, items: [currentStoreItem, { ...currentStoreItem, name: "Conflicting Store row" }] } };
      if (read === 2) return { json: { ok: true, items: [{ ...currentStoreItem, itemKey: "similar-workshop-kit", name: storeLookalike.name }] } };
      return { json: { ok: true, items: [currentStoreItem] } };
    },
  });
  await page.getByRole("button", { name: `Inspect ${name}`, exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  const listing = dialog.getByRole("region", { name: "Store listing", exact: true });
  await listing.getByRole("button", { name: "Find Store listing" }).press("Enter");
  const retry = listing.getByRole("button", { name: "Retry Store listing" });
  await expect(listing.getByRole("status")).toHaveText("Store listing details are unavailable.");
  await expect(retry).toBeFocused();
  await expect(listing.locator("[data-player-inventory-store-item]")).toHaveCount(0);
  await retry.press("Enter");
  await expect(listing.getByRole("status")).toHaveText("The available part of the Store catalog didn’t confirm this listing.");
  await expect(listing.getByText("This item wasn’t listed", { exact: false })).toHaveCount(0);
  await expect(listing.locator("[data-player-inventory-store-item]")).toHaveCount(0);
  await retry.press("Enter");
  await listing.getByRole("button", { name: `View ${currentStoreName} in Store` }).press("Enter");
  const selected = page.getByRole("heading", { name: currentStoreName, exact: true });
  await expect(selected).toBeFocused();
  const surface = page.locator('[data-page="store"]');
  await expect(surface.getByText("Seller offers and stock couldn’t be confirmed from this catalog response.")).toBeVisible();
  await expect(surface.getByText("AVAILABLE STOCK", { exact: false })).toHaveCount(0);
  await expect(surface.getByText("BEST AVAILABLE", { exact: false })).toHaveCount(0);
  await expect(surface.locator("[data-player-purchase]")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("inventory-store-listing-partial.png"), animations: "disabled", scale: "css" });
  await surface.getByRole("button", { name: "Browse Store" }).press("Enter");
  await expect(surface.locator(".player-terminal-store-toolbar")).toBeVisible();
  await expect(surface.getByRole("button", { name: "Back to item details" })).toHaveCount(0);
  expect(fixture.getCatalogReads()).toBeGreaterThanOrEqual(4);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory discovers exact Crafting relationships, opens the selected recipe and returns to the item", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(compactViewport(testInfo));
  let craftingUnavailable = true;
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [
      ...Array.from({ length: 4 }, (_, index) => ({ ...workshop, ...ownedItemIdentity(`nearby-stock-${index}`), name: `Nearby stock ${index + 1}`, availableActions: [] })),
      relatedHolding(workshop),
    ],
    craftingRead: () => craftingUnavailable
      ? { status: 503, json: { error: { code: "SERVICE_UNAVAILABLE" } } }
      : { json: craftingBody([aliasDecoyRecipe, craftingRecipe, outputRecipe]) },
  });
  const opener = page.locator(`[data-player-inventory-inspect="${itemId}"]`);
  await expect(opener).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; });
  const filter = page.getByRole("button", { name: "Other", exact: true });
  await filter.press("Enter");
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await opener.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  const observation = await observeInventoryActivation(opener);
  await opener.press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  await expect(dialog).toBeVisible();
  const { beforeAction, atActivation } = await observation.jsonValue();
  await observation.dispose();
  expect(atActivation).toBeGreaterThan(0);
  const recipes = dialog.getByRole("region", { name: "Related recipes" });
  const discovery = recipes.getByRole("button", { name: "Find related recipes" });
  await expect(discovery).toBeVisible();
  expect(fixture.getCraftingReads()).toBe(0);
  await discovery.press("Enter");
  const retry = recipes.getByRole("button", { name: "Retry recipes" });
  await expect(recipes.getByRole("status")).toHaveText("Related recipes are unavailable.", { timeout: 10000 });
  await expect(retry).toBeFocused();
  await expect(dialog.getByText("ECO 20", { exact: true })).toBeVisible();
  await expect(recipes.locator("[data-player-inventory-recipe]")).toHaveCount(0);
  craftingUnavailable = false;
  await retry.press("Enter");
  const exact = recipes.getByRole("button", { name: craftingRecipeName, exact: true });
  await expect(exact).toHaveAttribute("data-player-inventory-recipe", craftingRecipeKey);
  await expect(recipes.getByRole("heading", { name: "Related recipes" })).toBeFocused();
  await expect(recipes.getByText("Ingredient", { exact: true })).toBeVisible();
  await expect(recipes.getByText("Output", { exact: true })).toBeVisible();
  await expect(recipes.getByRole("button", { name: recipeOutputName, exact: true })).toBeVisible();
  await expect(recipes.getByText(aliasDecoyRecipe.name, { exact: true })).toHaveCount(0);
  await exact.scrollIntoViewIfNeeded();
  const beforeCrafting = await page.evaluate(() => scrollY);
  await page.screenshot({ path: testInfo.outputPath("inventory-related-recipes.png"), animations: "disabled", scale: "css" });
  if (mobile) await exact.tap();
  else await exact.press("Enter");

  const target = page.getByRole("heading", { name: craftingRecipeName, exact: true });
  await expect(target).toBeFocused();
  await expect(target).toBeInViewport();
  await expect(page).toHaveURL(/#crafting$/);
  const detail = page.locator(".player-terminal-recipe-detail");
  await expect(detail.getByText(/3 available \/ 4 required/)).toBeVisible();
  await expect(detail.getByText("Insulated press", { exact: false })).toBeVisible();
  await expect(detail.getByRole("button", { name: "Craft item" })).toBeDisabled();
  await expect(page.locator('form[data-recipe-id]')).toHaveAttribute("data-recipe-id", craftingRecipeKey);
  const returnToItem = page.getByRole("button", { name: "Back to item details" });
  await expect(returnToItem).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("inventory-linked-crafting-recipe.png"), animations: "disabled", scale: "css" });
  await returnToItem.press("Enter");
  await expect(page).toHaveURL(/#inventory$/);
  await expect(dialog).toBeVisible();
  await expect(exact).toBeFocused();
  const afterReturn = await page.evaluate(() => scrollY);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await expect(opener).toBeFocused();
  await testInfo.attach("inventory-crafting-return", { contentType: "application/json",
    body: JSON.stringify({ beforeAction, atActivation, beforeCrafting, afterReturn, afterClose: await page.evaluate(() => scrollY) }) });
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(atActivation, 0);
  expect(fixture.getCraftingReads()).toBeGreaterThanOrEqual(3);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory suppresses the linked Crafting form when a fresh same-key recipe loses the item relationship", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  let stillRelated = true;
  let craftingUnavailable = false;
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [relatedHolding(workshop)],
    craftingRead: () => craftingUnavailable
      ? { status: 503, json: { error: { code: "SERVICE_UNAVAILABLE" } } }
      : { json: craftingBody([aliasDecoyRecipe, stillRelated ? craftingRecipe
        : { ...craftingRecipe, ingredients: aliasDecoyRecipe.ingredients }]) },
  });
  await page.getByRole("button", { name: `Inspect ${name}`, exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  await dialog.getByRole("button", { name: "Find related recipes" }).press("Enter");
  const exact = dialog.getByRole("button", { name: craftingRecipeName, exact: true });
  await expect(exact).toBeVisible();
  stillRelated = false;
  craftingUnavailable = true;
  await exact.press("Enter");
  await expect(page).toHaveURL(/#crafting$/);
  const unavailable = page.getByRole("heading", { name: "Recipe unavailable" });
  await expect(unavailable).toBeFocused({ timeout: 10000 });
  await expect(page.locator('form[data-recipe-id]')).toHaveCount(0);
  await expect(page.getByText("Opened from", { exact: false })).toContainText(name);
  await expect(page.getByText("No recipes available", { exact: true })).toHaveCount(0);
  const retry = page.getByRole("button", { name: "Retry recipe", exact: true });
  await expect(retry).toBeVisible();
  craftingUnavailable = false;
  await retry.press("Enter");
  await expect(retry).toHaveCount(0);
  await expect(unavailable).toBeFocused();
  await expect(page.locator('form[data-recipe-id]')).toHaveCount(0);

  await page.getByRole("button", { name: "Back to item details" }).press("Enter");
  await expect(dialog).toBeVisible();
  const related = dialog.getByRole("region", { name: "Related recipes" });
  await expect(related.locator('[data-player-inventory-recipe]')).toHaveCount(0);
  await expect(related).toContainText("No Crafting recipes list this item as an ingredient or output.");
  expect(fixture.getCraftingReads()).toBeGreaterThanOrEqual(2);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory keeps recent completed Store records separate from owned stock and Crafting", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  let purchasesUnavailable = true;
  const purchase = { receiptKey: `receipt_${"a".repeat(32)}`, quoteKey: null, itemKey: itemId, itemName: name,
    quantity: 2, finalTotalPrice: 17, currencyCode: "ECO", status: "COMPLETED", createdAt: requestedAt };
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [relatedHolding(workshop), { ...workshop, canonicalItemKey: "some_other_item",
      ...ownedItemIdentity("some-other-item"), name: "An unrelated holding", sourceStoreItemKey: "some-other-item" }],
    craftingRead: () => ({ json: craftingBody([craftingRecipe]) }),
    acquisitionsRead: () => purchasesUnavailable
      ? { status: 503, json: { error: { code: "SERVICE_UNAVAILABLE" } } }
      : { json: { ok: true, purchases: [purchase,
        { ...purchase, receiptKey: `receipt_${"b".repeat(32)}`, quantity: 8, status: "REVERSED" },
        { ...purchase, receiptKey: `receipt_${"c".repeat(32)}`, quantity: 11, itemKey: canonicalItemKey },
      ] } },
  });
  const itemOpener = page.getByRole("button", { name: `Inspect ${name}`, exact: true });
  await itemOpener.press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  const purchases = dialog.getByRole("region", { name: "Recent Store purchases" });
  const findPurchases = purchases.getByRole("button", { name: "Find Store purchases" });
  await expect(findPurchases).toBeVisible();
  expect(fixture.getAcquisitionsReads()).toBe(0);
  await findPurchases.press("Enter");
  await expect(purchases.getByRole("status")).toHaveText("Recent Store purchases are unavailable.", { timeout: 10000 });
  const retry = purchases.getByRole("button", { name: "Retry purchases" });
  await expect(retry).toBeFocused();
  purchasesUnavailable = false;
  const failedReadCount = fixture.getAcquisitionsReads();
  await retry.press("Enter");
  await expect(purchases.getByRole("heading", { name: "Recent Store purchases" })).toBeFocused();
  await expect(purchases.getByRole("listitem")).toHaveCount(1);
  await expect(purchases.getByText("2 units", { exact: true })).toBeVisible();
  await expect(purchases.locator(`time[datetime="${requestedAt}"]`)).toHaveText(/Dec 10.*2026.*UTC/);
  await expect(purchases.getByText(purchase.receiptKey, { exact: true })).toHaveCount(0);
  await expect(purchases.getByText("ECO 17", { exact: false })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Find related recipes" })).toBeVisible();
  expect(fixture.getCraftingReads()).toBe(0);
  await page.screenshot({ path: testInfo.outputPath("inventory-recent-store-purchases.png"), animations: "disabled", scale: "css" });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(itemOpener).toBeFocused();

  await page.getByRole("button", { name: "Inspect An unrelated holding" }).press("Enter");
  const unrelated = page.getByRole("dialog", { name: "An unrelated holding" });
  await unrelated.getByRole("button", { name: "Find Store purchases" }).press("Enter");
  await expect(unrelated.getByText("No completed purchases for this item in the latest 25 Store records.")).toBeVisible();
  expect(fixture.getAcquisitionsReads()).toBe(failedReadCount + 2);
  expect(fixture.writes).toHaveLength(0);
});

test("installed Inventory retires a held related recipe read when a different holding is inspected", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const held = Promise.withResolvers();
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [relatedHolding(workshop), { ...workshop, ...ownedItemIdentity("fiber-stock"),
      name: "Fiber stock", canonicalItemKey: "fiber", sourceStoreItemKey: "fiber-stock" }],
    craftingRead: async (read) => {
      if (read === 1) await held.promise;
      return { json: craftingBody([craftingRecipe]) };
    },
  });
  try {
    await page.getByRole("button", { name: `Inspect ${name}`, exact: true }).press("Enter");
    const oldDialog = page.getByRole("dialog", { name, exact: true });
    await oldDialog.getByRole("button", { name: "Find related recipes" }).press("Enter");
    await expect(oldDialog.getByRole("status")).toHaveText("Checking Crafting recipes…");
    await expect.poll(fixture.getCraftingReads).toBe(1);
    await page.keyboard.press("Escape");
    await expect(oldDialog).toHaveCount(0);
    await page.getByRole("button", { name: "Inspect Fiber stock" }).press("Enter");
    const dialog = page.getByRole("dialog", { name: "Fiber stock", exact: true });
    await dialog.getByRole("button", { name: "Find related recipes" }).press("Enter");
    await expect(dialog.getByText("No Crafting recipes list this item as an ingredient or output.")).toBeVisible();
    held.resolve();
    await expect(dialog.getByRole("button", { name: craftingRecipeName, exact: true })).toHaveCount(0);
    expect(fixture.getCraftingReads()).toBe(2);
    expect(fixture.writes).toHaveLength(0);
  } finally {
    held.resolve();
  }
});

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
  if (mobile) {
    await filter.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await expect(filter).toBeInViewport({ ratio: 0.99 });
    await filter.tap();
  } else await filter.press("Enter");
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Inspect Invalid private identity" })).toHaveCount(0);
  const opener = page.getByRole("button", { name: `Inspect ${name}`, exact: true });
  await expect(opener).toHaveAttribute("data-player-inventory-inspect", itemId);
  await opener.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(opener).toBeInViewport({ ratio: 1 });
  const scrollTop = () => page.evaluate(() => scrollY);
  const observation = await observeInventoryActivation(opener);
  if (mobile) await opener.tap();
  else await opener.press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  const close = dialog.getByRole("button", { name: "Close", exact: true }).first();
  await expect(dialog).toBeVisible();
  await expect(close).toBeFocused();
  const { beforeAction: beforeTap, atActivation } = await observation.jsonValue();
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

const craftingCredit = (index, quantity = 2) => ({
  receiptRef: "itx_" + index.toString(16).padStart(32, "0"),
  jobKey: "cft_" + index.toString(16).padStart(32, "0"),
  quantity,
  receivedAt: "2026-12-10T02:15:00.123456Z",
});

test("installed Inventory shows scoped retained Crafting output history at compact widths", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const mobile = testInfo.project.name.includes("mobile");
  const reads = [];
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [{ ...workshop, canonicalItemKey, sourceStoreItemKey: null, quantityOwned: 4, quantityAvailable: 3 }],
    craftingAcquisitionsRead: (read, key) => {
      reads.push(key);
      return read === 1 ? { json: { ok: true, coverage: "unavailable", receipts: [] } }
        : { json: { ok: true, coverage: "bounded", receipts: Array.from({ length: 25 }, (_, index) =>
          craftingCredit(25 - index, index === 0 ? 19 : 1)) } };
    },
  });
  const opener = page.getByRole("button", { name: `Inspect ${name}`, exact: true });
  await expect(opener).toBeVisible();
  if (mobile) await opener.tap();
  else await opener.press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  const section = dialog.getByRole("region", { name: "Recorded Crafting outputs" });
  const discover = section.getByRole("button", { name: "Find Crafting outputs" });
  expect(fixture.getCraftingAcquisitionsReads()).toBe(0);
  await discover.scrollIntoViewIfNeeded();
  if (mobile) await discover.tap();
  else await discover.press("Enter");
  const retry = section.getByRole("button", { name: "Retry Crafting outputs" });
  await expect(retry).toBeFocused();
  expect(fixture.getCraftingAcquisitionsReads()).toBe(1);
  await expect(section.getByRole("status")).toHaveText("Recorded Crafting outputs are unavailable.");
  if (mobile) await retry.tap();
  else await retry.press("Enter");
  const heading = section.getByRole("heading");
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(section.getByText("Showing the latest 25 retained output records.")).toBeVisible();
  await expect(section.getByRole("listitem")).toHaveCount(25);
  const first = section.getByRole("listitem").first();
  await expect(first.getByText("19 units received")).toBeVisible();
  await expect(first.locator("time")).toHaveAttribute("datetime", craftingCredit(25).receivedAt);
  await expect(dialog.getByText("19 units received")).toHaveCount(1);
  await expect(dialog.getByText("4", { exact: true })).toBeVisible();
  expect(reads).toEqual([canonicalItemKey, canonicalItemKey]);
  expect(fixture.writes).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(compactViewport(testInfo).width);
  await page.screenshot({ path: testInfo.outputPath("inventory-recorded-crafting-outputs.png"), animations: "disabled", scale: "css" });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("installed Inventory retires a held Crafting history when the selected item changes", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const held = Promise.withResolvers();
  const secondName = "Fresh workshop gasket";
  const secondKey = "workshop_gasket";
  const reads = [];
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [
      { ...workshop, canonicalItemKey, sourceStoreItemKey: null },
      { ...workshop, id: "new-gasket", itemKey: "new-gasket", storeItemId: "new-gasket",
        canonicalItemKey: secondKey, sourceStoreItemKey: null, name: secondName },
    ],
    craftingAcquisitionsRead: async (read, key) => {
      reads.push(key);
      if (read === 1) await held.promise;
      return { json: { ok: true, coverage: "retained", receipts: read === 1 ? [craftingCredit(1, 19)] : [] } };
    },
  });
  const opener = page.getByRole("button", { name: `Inspect ${name}`, exact: true });
  await opener.press("Enter");
  let section = page.getByRole("region", { name: "Recorded Crafting outputs" });
  await section.getByRole("button", { name: "Find Crafting outputs" }).press("Enter");
  try {
    await expect.poll(fixture.getCraftingAcquisitionsReads).toBe(1);
    await expect(section.getByRole("status")).toHaveText("Checking recorded Crafting outputs…");
    await page.keyboard.press("Escape");
    await expect(opener).toBeFocused();
    await page.getByRole("button", { name: `Inspect ${secondName}`, exact: true }).press("Enter");
    const dialog = page.getByRole("dialog", { name: secondName, exact: true });
    section = dialog.getByRole("region", { name: "Recorded Crafting outputs" });
    await section.getByRole("button", { name: "Find Crafting outputs" }).press("Enter");
    await expect(section.getByText("No Crafting outputs for this item were found in the retained journal.")).toBeVisible();
  } finally {
    held.resolve();
  }
  await expect(section.getByRole("listitem")).toHaveCount(0);
  await expect(section.getByText("19 units received")).toHaveCount(0);
  expect(reads).toEqual([canonicalItemKey, secondKey]);
  expect(fixture.writes).toHaveLength(0);
});

const marketplaceCredit = (index, quantity = 2) => ({
  receiptRef: "itx_" + index.toString(16).padStart(32, "0"),
  orderKey: "ord_" + index.toString(16).padStart(32, "0"),
  quantity,
  receivedAt: "2026-12-10T13:21:27.123457Z",
});

test("installed Inventory shows exact recorded Marketplace purchases separately from current quantities", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const reads = [];
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [{ ...workshop, canonicalItemKey, sourceStoreItemKey: null, quantityOwned: 4, quantityAvailable: 3 }],
    marketplaceAcquisitionsRead: (read, key) => {
      reads.push(key);
      return read === 1 ? { json: { ok: true, coverage: "retained", receipts: [{ ...marketplaceCredit(1), orderKey: "unknown-order" }] } }
        : { json: { ok: true, coverage: "bounded", receipts: Array.from({ length: 25 }, (_, index) =>
          marketplaceCredit(25 - index, index === 0 ? 21 : 1)) } };
    },
  });
  const opener = page.getByRole("button", { name: `Inspect ${name}`, exact: true });
  const mobile = testInfo.project.name.includes("mobile");
  if (mobile) await opener.tap();
  else await opener.press("Enter");
  const dialog = page.getByRole("dialog", { name, exact: true });
  const section = dialog.getByRole("region", { name: "Recorded Marketplace purchases" });
  const find = section.getByRole("button", { name: "Find Marketplace purchases" });
  expect(fixture.getMarketplaceAcquisitionsReads()).toBe(0);
  if (mobile) await find.tap();
  else await find.press("Enter");
  const retry = section.getByRole("button", { name: "Retry Marketplace purchases" });
  await expect(retry).toBeFocused();
  await expect(section.getByRole("status")).toHaveText("Recorded Marketplace purchases are unavailable.");
  await expect(section.getByRole("listitem")).toHaveCount(0);
  if (mobile) await retry.tap();
  else await retry.press("Enter");
  const heading = section.getByRole("heading");
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(section.getByText("Showing the latest 25 recorded purchases.")).toBeVisible();
  await expect(section.getByRole("listitem")).toHaveCount(25);
  const first = section.getByRole("listitem").first();
  await expect(first.getByText("21 units", { exact: true })).toBeVisible();
  await expect(first.locator("time")).toHaveAttribute("datetime", marketplaceCredit(25).receivedAt);
  await expect(dialog.getByText("4", { exact: true })).toBeVisible();
  expect(reads).toEqual([canonicalItemKey, canonicalItemKey]);
  expect(fixture.writes).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(compactViewport(testInfo).width);
  await page.screenshot({ path: testInfo.outputPath("inventory-recorded-marketplace-purchases.png"), animations: "disabled", scale: "css" });
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
});

test("installed Inventory retires a held Marketplace purchase lookup when the selected item changes", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(compactViewport(testInfo));
  const held = Promise.withResolvers();
  const secondName = "Replacement workshop gasket";
  const secondKey = "marketplace_workshop_gasket";
  const reads = [];
  const fixture = await installInventory(page, baseURL, {
    holdings: (workshop) => [
      { ...workshop, canonicalItemKey, sourceStoreItemKey: null },
      { ...workshop, id: "new-gasket", itemKey: "new-gasket", storeItemId: "new-gasket",
        canonicalItemKey: secondKey, sourceStoreItemKey: null, name: secondName },
    ],
    marketplaceAcquisitionsRead: async (read, key) => {
      reads.push(key);
      if (read === 1) await held.promise;
      return { json: { ok: true, coverage: "retained", receipts: read === 1 ? [marketplaceCredit(1, 21)] : [] } };
    },
  });
  const original = page.getByRole("button", { name: `Inspect ${name}`, exact: true });
  await original.press("Enter");
  let section = page.getByRole("region", { name: "Recorded Marketplace purchases" });
  await section.getByRole("button", { name: "Find Marketplace purchases" }).press("Enter");
  try {
    await expect.poll(fixture.getMarketplaceAcquisitionsReads).toBe(1);
    await expect(section.getByRole("status")).toHaveText("Checking Marketplace purchases…");
    await page.keyboard.press("Escape");
    await expect(original).toBeFocused();
    await page.getByRole("button", { name: `Inspect ${secondName}`, exact: true }).press("Enter");
    const dialog = page.getByRole("dialog", { name: secondName, exact: true });
    section = dialog.getByRole("region", { name: "Recorded Marketplace purchases" });
    await section.getByRole("button", { name: "Find Marketplace purchases" }).press("Enter");
    await expect(section.getByText("No recorded Marketplace purchases were found for this item.")).toBeVisible();
  } finally {
    held.resolve();
  }
  await expect(section.getByRole("listitem")).toHaveCount(0);
  expect(reads).toEqual([canonicalItemKey, secondKey]);
  expect(fixture.writes).toHaveLength(0);
});
