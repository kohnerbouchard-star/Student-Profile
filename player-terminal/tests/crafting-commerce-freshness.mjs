import assert from "node:assert/strict";

import { PlayerApi } from "../src/api/player-api.js";
import { createResourceFreshnessCoordinator } from "../src/api/resource-freshness-coordinator.js";
import { previewData } from "../src/data/preview-data.js";
import { renderCraftingPage } from "../src/pages/crafting-page.js";
import { renderInventoryPage } from "../src/pages/inventory-page.js";

// Representative Tier 1 pack recipe; the fixture assumes a permitted workshop and active supply.
const RECIPE = "recipe.t1.water-test-reagent-pack.v1";
const OUTPUT = "water-test-reagent-pack";
const RECIPE_NAME = "Water Test Reagent Pack";
const MISSING_ITEM = "ceramic-filter-media";
const INPUTS = [
  ["catalytic-membrane", "Catalytic Membrane"],
  [MISSING_ITEM, "Ceramic Filter Media"],
  ["educational-display-film", "Educational Display Film"],
  ["archival-polymer-sheet", "Archival Polymer Sheet"],
];
const JOB = `cft_${"a".repeat(32)}`;

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function fixture() {
  const holdings = Object.fromEntries(INPUTS.map(([key]) => [key, key === MISSING_ITEM ? 0 : 1]));
  let outputAvailable = 0;
  let queue = [];
  let pendingCraftingRead;
  let readCount = 0;
  const config = {
    usePreviewData: false,
    requestTimeoutMs: 1000,
    writeCooldownMs: 0,
    resourceFreshnessMs: { crafting: 60_000, inventory: 60_000 },
    allowedImageHosts: [],
    authenticated: true,
    csrfToken: "R".repeat(43),
    gameSessionId: "game_crafting_commerce",
    apiCall: async ({ endpointKey, method, payload, params }) => {
      if (endpointKey === "crafting") {
        readCount++;
        const projection = {
          workshopLevel: "Tier 1",
          recipes: [{
            id: RECIPE, recipeKey: RECIPE, name: RECIPE_NAME, category: "Consumable",
            enabled: true, unlockStatus: "Unlocked", duration: "20 min",
            maxCraft: Math.min(...Object.values(holdings)),
            ingredients: INPUTS.map(([itemKey, name]) => ({ itemKey, name, owned: holdings[itemKey], required: 1 })),
            outputs: [{ itemKey: OUTPUT, name: RECIPE_NAME, quantity: 2, outputKind: "stackable" }],
          }],
          queue: structuredClone(queue),
          equipment: [],
        };
        const gate = pendingCraftingRead;
        pendingCraftingRead = null;
        if (gate) {
          gate.started.resolve();
          await gate.finish.promise;
        }
        return projection;
      }
      if (endpointKey === "inventory") {
        return {
          categories: [],
          items: [
            ...INPUTS.map(([itemKey, name]) => ({
              itemKey, name, category: "Material", state: "Available", quantityAvailable: holdings[itemKey],
            })),
            ...(outputAvailable ? [{
              itemKey: OUTPUT, name: RECIPE_NAME, category: "Consumable",
              state: "Available", quantityOwned: outputAvailable, quantityReserved: 0,
              quantityAvailable: outputAvailable, availableActions: ["inventory.use"],
            }] : []),
          ],
        };
      }
      if (method === "GET") return structuredClone(previewData[endpointKey]);
      if (["storePurchase", "storeOfferPurchase", "marketplaceSettlement"].includes(endpointKey)) {
        if (payload.rejectPurchase) throw { status: 409, code: "CONFLICT" };
        holdings[MISSING_ITEM]++;
      } else if (["marketplaceActivate", "marketplaceListing"].includes(endpointKey)) {
        holdings[MISSING_ITEM]--;
      } else if (endpointKey === "marketplaceCancel") {
        holdings[MISSING_ITEM]++;
      } else if (endpointKey === "craftItem") {
        assert.equal(payload.recipeKey, RECIPE);
        for (const [key] of INPUTS) {
          assert.equal(holdings[key], 1, key);
          holdings[key]--;
        }
        // The adapter advances the synthetic job to ready; the client still has to read and claim it.
        queue = [{
          id: JOB, jobKey: JOB, name: RECIPE_NAME, quantity: 1,
          status: "completed", progress: 100, remaining: "Ready", canClaim: true,
        }];
      } else if (endpointKey === "craftClaim") {
        assert.equal(params.jobKey, JOB);
        assert.equal(queue[0]?.canClaim, true);
        queue = [];
        outputAvailable += 2;
      } else if (endpointKey === "itemEffectUse") {
        assert.equal(params.itemKey, OUTPUT);
        assert.equal(outputAvailable, 2);
        outputAvailable--;
      } else {
        assert.ok(["storeQuote", "storeOfferQuote", "marketplacePurchase"].includes(endpointKey), endpointKey);
      }
      return { ok: true, outcome: "created" };
    },
  };
  const freshness = createResourceFreshnessCoordinator();
  return {
    reader: new PlayerApi(config, { freshness }),
    writer: new PlayerApi(config, { freshness }),
    readCount: () => readCount,
    holdCraftingRead() {
      pendingCraftingRead = { started: deferred(), finish: deferred() };
      return pendingCraftingRead;
    },
  };
}

const shortage = /Need 1 more for one craft/;
const ready = /Ingredients are available for one craft/;
const selected = { craftingRecipeId: RECIPE };
const render = (data) => renderCraftingPage(data, selected);

for (const [operation, pathParams] of [
  ["storePurchase", {}],
  ["storeOfferPurchase", {}],
  ["marketplaceSettlement", { reservationId: "reservation-fixture" }],
]) {
  const { reader, writer, readCount } = fixture();
  const { data: before } = await reader.loadRoute("crafting");
  assert.match(render(before), shortage);

  // While the player is in commerce, the normal refresh plan still needs no Crafting GET.
  const write = await writer.execute(operation, {}, pathParams);
  assert.ok(write.invalidatedResources.includes("inventory"), operation);
  assert.ok(!write.invalidatedResources.includes("crafting"), operation);
  await writer.refreshResources(write.invalidatedResources);
  assert.equal(readCount(), 1, operation);

  const { data: after } = await reader.loadRoute("crafting"); // no forced refresh, within the cache TTL
  assert.equal(after.inventory.items.find(({ itemKey }) => itemKey === MISSING_ITEM).quantityAvailable, 1, operation);
  assert.equal(readCount(), 2, operation);
  assert.doesNotMatch(render(after), shortage);
  assert.match(render(after), ready);

  if (operation !== "storePurchase") continue;
  // Exercise acquire → craft → claim → use from Inventory against the same stateful adapter.
  await writer.execute("craftItem", { recipeKey: RECIPE, quantity: 1 });
  const { data: built } = await reader.loadRoute("crafting");
  assert.ok(built.inventory.items.every((item) => item.quantityAvailable === 0));
  assert.match(render(built), /data-endpoint="craftClaim"/);
  await writer.execute("craftClaim", {}, { jobKey: JOB });
  const { data: claimed } = await reader.loadRoute("inventory");
  assert.equal(claimed.inventory.items.find(({ itemKey }) => itemKey === OUTPUT).quantityAvailable, 2);
  const inventoryMarkup = renderInventoryPage({ ...claimed, session: { currencyCode: "VAL" } }, {});
  assert.match(inventoryMarkup, new RegExp(`data-player-inventory-effect-use="${OUTPUT}"`));
  await writer.execute("itemEffectUse", { itemKey: OUTPUT });
  const { data: used } = await reader.loadRoute("inventory");
  assert.equal(used.inventory.items.find(({ itemKey }) => itemKey === OUTPUT).quantityAvailable, 1);
}

{
  const { reader, writer, readCount } = fixture();
  await reader.loadRoute("crafting");
  for (const [endpoint, params] of [
    ["storeQuote", {}], ["storeOfferQuote", {}], ["marketplacePurchase", { listingId: "listing-fixture" }],
  ]) {
    await writer.execute(endpoint, {}, params);
  }
  await assert.rejects(writer.execute("storePurchase", { rejectPurchase: true }), { status: 409 });
  assert.match(render((await reader.loadRoute("crafting")).data), shortage);
  assert.equal(readCount(), 1, "quotes and rejected writes leave the warm Crafting projection alone");
}

for (const [endpoint, params] of [
  ["marketplaceActivate", { listingId: "listing-fixture" }], ["marketplaceListing", {}],
]) {
  const { reader, writer } = fixture();
  await writer.execute("storePurchase", {});
  assert.match(render((await reader.loadRoute("crafting")).data), ready);
  await writer.execute(endpoint, {}, params);
  assert.match(render((await reader.loadRoute("crafting")).data), shortage);
  await writer.execute("marketplaceCancel", {}, { listingId: "listing-fixture" });
  assert.match(render((await reader.loadRoute("crafting")).data), ready);
}

{
  const { reader, writer, holdCraftingRead, readCount } = fixture();
  const gate = holdCraftingRead();
  const stale = reader.loadRoute("crafting");
  const staleAssertion = assert.rejects(stale, { code: "REQUEST_SUPERSEDED" });
  await gate.started.promise;
  try {
    await writer.execute("storePurchase", {});
    assert.match(render((await reader.loadRoute("crafting")).data), ready);
  } finally {
    gate.finish.resolve();
  }
  await staleAssertion;
  assert.match(render((await reader.loadRoute("crafting")).data), ready);
  assert.equal(readCount(), 2, "a late pre-purchase delivery cannot overwrite post-purchase Crafting");
}

console.log("Crafting commerce freshness passed: next entry, checkout/listing changes, no eager GET, no-op quotes/rejection, in-flight ordering, and synthetic acquire/craft/claim/inventory/use.");
