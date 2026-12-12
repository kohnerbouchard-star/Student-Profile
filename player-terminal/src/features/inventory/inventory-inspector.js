import { icon } from "../../components/icons.js";
import { formatPlayerUtcDateTime } from "../../core/date-time.js";
import { escapeHtml, formatCurrency } from "../../core/format.js";

function isQuantity(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function inventoryAvailabilityGuidance(item) {
  const { quantityAvailable, quantityReserved } = item;
  const reservedKnown = !item.detailQuantitiesUnverified?.quantityReserved && isQuantity(quantityReserved);
  const reservation = reservedKnown && quantityReserved > 0
    ? "Reserved units are set aside and can’t be used or sold. "
    : "";
  if (!reservedKnown || item.availabilityQuantityUnverified || !isQuantity(quantityAvailable)) {
    return `${reservation}Availability details are unavailable. Refresh before taking action.`;
  }
  if (quantityAvailable === 0) return `${reservation}No units are currently available to use or request for redemption.`;
  const actions = Array.isArray(item.availableActions) ? item.availableActions : [];
  if (actions.some((action) => ["use", "inventory.use"].includes(action))) {
    return `${reservation}Use applies to available units only.`;
  }
  if (actions.includes("inventory.redeem")) {
    return `${reservation}Request redemption for teacher review; a request is not confirmed fulfillment.`;
  }
  return `${reservation}Available units are unreserved, but no use or redemption action is offered here.`;
}

export function inventoryQuantityLabel(value, unverified) {
  return !unverified && isQuantity(value) ? value.toLocaleString() : "Unavailable";
}

function detailTime(value) {
  const formatted = formatPlayerUtcDateTime(value, { seconds: true });
  return formatted ? `<time datetime="${escapeHtml(value)}">${escapeHtml(formatted)}</time>` : "Unavailable";
}

export function inventoryValueLabel(item) {
  return !item.detailValueUnverified && /^[A-Z0-9_]{3,16}$/u.test(item.currencyCode)
    && Number.isFinite(item.totalOwnedValue) && item.totalOwnedValue >= 0
    ? formatCurrency(item.totalOwnedValue, item.currencyCode)
    : "Unavailable";
}

function renderItemReadAction({ status, action, label, retryLabel, loadingLabel, unavailableLabel }) {
  const loading = status === "loading";
  const unavailable = status === "unavailable";
  let notice = "";
  if (loading) notice = loadingLabel;
  if (unavailable) notice = unavailableLabel;
  return `${notice ? `<p role="status">${escapeHtml(notice)}</p>` : ""}
    <button type="button" class="player-terminal-secondary-button" ${action}${loading ? ' aria-disabled="true"' : ""}>${escapeHtml(unavailable ? retryLabel : label)}</button>`;
}

function renderRelatedRecipes({ status, items = [] } = {}) {
  let content = "<p>No Crafting recipes list this item as an ingredient or output.</p>";
  if (status !== "ready") {
    content = renderItemReadAction({ status, action: "data-player-inventory-recipes", label: "Find related recipes",
      retryLabel: "Retry recipes", loadingLabel: "Checking Crafting recipes…", unavailableLabel: "Related recipes are unavailable." });
  } else if (items.length) {
    content = `<ul class="player-terminal-inventory-related-recipes">${items.map((recipe) => `<li>
      <button type="button" class="player-terminal-secondary-button" data-player-inventory-recipe="${escapeHtml(recipe.recipeKey)}">${escapeHtml(recipe.name)}</button>
      <small>${recipe.input ? (recipe.output ? "Ingredient and output" : "Ingredient") : "Output"}</small>
    </li>`).join("")}</ul>`;
  }
  return `<section aria-labelledby="inventoryRelatedRecipesHeading">
    <h4 id="inventoryRelatedRecipesHeading" tabindex="-1">Related recipes</h4>
    ${content}
  </section>`;
}

function renderStoreAcquisitions({ status, items = [] } = {}) {
  let content = "<p>No completed purchases for this item in the latest 25 Store records.</p>";
  if (status !== "ready") {
    content = renderItemReadAction({ status, action: "data-player-inventory-acquisitions", label: "Find Store purchases",
      retryLabel: "Retry purchases", loadingLabel: "Checking Store purchases…", unavailableLabel: "Recent Store purchases are unavailable." });
  } else if (items.length) {
    content = `<ul class="player-terminal-inventory-acquisitions">${items.map(({ quantity, purchasedAt }) => `<li>
      <strong>${escapeHtml(inventoryQuantityLabel(quantity))} ${quantity === 1 ? "unit" : "units"}</strong>
      <span>Recorded ${detailTime(purchasedAt)}</span>
    </li>`).join("")}</ul>`;
  }
  return `<section aria-labelledby="inventoryStoreAcquisitionsHeading">
    <h4 id="inventoryStoreAcquisitionsHeading" tabindex="-1">Recent Store purchases</h4>
    ${content}
  </section>`;
}

function renderStoreListing({ status, item } = {}) {
  const label = status === "partial"
    ? "The available part of the Store catalog didn’t confirm this listing."
    : "Store listing details are unavailable.";
  let content;
  if (status === "ready" && item) {
    content = `<button type="button" class="player-terminal-secondary-button" data-player-inventory-store-item="${escapeHtml(item.storeItemKey)}">View ${escapeHtml(item.name)} in Store</button>`;
  } else if (status === "missing") {
    content = "<p>This item wasn’t listed in the current Store catalog.</p>";
  } else {
    content = renderItemReadAction({ status: status === "partial" ? "unavailable" : status,
      action: "data-player-inventory-store-lookup", label: "Find Store listing", retryLabel: "Retry Store listing",
      loadingLabel: "Checking the Store catalog…", unavailableLabel: label });
  }
  return `<section aria-labelledby="inventoryStoreListingHeading">
    <h4 id="inventoryStoreListingHeading" tabindex="-1">Store listing</h4>
    ${content}
  </section>`;
}

function renderRelatedContracts({ status, items = [], incomplete = false } = {}) {
  let content = "<p>No current Contract links are available for this item.</p>";
  if (status !== "ready") {
    content = renderItemReadAction({ status, action: "data-player-inventory-contract-lookup", label: "Find related Contracts",
      retryLabel: "Retry related Contracts", loadingLabel: "Checking Contracts…", unavailableLabel: "Related Contracts couldn’t be confirmed." });
  } else if (items.length) {
    content = `${incomplete ? "<p>Some current Contracts didn’t provide item relationship details.</p>" : ""}
    <ul class="player-terminal-inventory-related-contracts">${items.map((contract) => `<li>
      <button type="button" class="player-terminal-secondary-button" data-player-inventory-contract="${escapeHtml(contract.contractKey)}">${escapeHtml(contract.title)}</button>
      <div class="player-terminal-inventory-contract-relationships">${contract.relationships.map(({ relationship, quantity }) => `<small>${relationship === "listed_requirement"
      ? `Listed requirement · ${escapeHtml(inventoryQuantityLabel(quantity))} ${quantity === 1 ? "unit" : "units"}` : "Listed reward"}</small>`).join("")}</div>
    </li>`).join("")}</ul>`;
  }
  return `<section aria-labelledby="inventoryRelatedContractsHeading">
    <h4 id="inventoryRelatedContractsHeading" tabindex="-1">Related Contracts</h4>
    ${content}
  </section>`;
}

function renderContractRewards({ status, items = [], historyCapped = false } = {}) {
  let content = historyCapped
    ? "<p>No issued rewards for this item were found in the records checked.</p>"
    : "<p>No issued Contract rewards for this item were found in the retained records.</p>";
  if (status !== "ready") {
    content = renderItemReadAction({ status, action: "data-player-inventory-contract-reward-lookup",
      label: "Find issued rewards", retryLabel: "Retry issued rewards", loadingLabel: "Checking issued Contract rewards…",
      unavailableLabel: "Issued Contract rewards are unavailable." });
  } else if (items.length) {
    content = `<ul class="player-terminal-inventory-acquisitions player-terminal-inventory-contract-rewards" role="list">${items.map(({ title, quantity, issuedAt }) => `<li>
      <strong>${escapeHtml(title || "Contract reward")}</strong>
      <span>${escapeHtml(inventoryQuantityLabel(quantity))} ${quantity === 1 ? "unit" : "units"} granted</span>
      <span>Recorded ${detailTime(issuedAt)}</span>
    </li>`).join("")}</ul>`;
  }
  const coverage = status === "ready" && historyCapped
    ? `<p>${items.length ? `Showing the latest ${items.length} retained reward records.` : "This lookup covers recent reward history only."}</p>` : "";
  return `<section aria-labelledby="inventoryContractRewardsHeading">
    <h4 id="inventoryContractRewardsHeading" tabindex="-1">Issued Contract rewards</h4>
    ${coverage}${content}
  </section>`;
}

function renderAcquisitionUnits(items, action, timeLabel) {
  return `<ul class="player-terminal-inventory-acquisitions" role="list">${items.map(({ quantity, receivedAt }) => `<li>
    <strong>${escapeHtml(inventoryQuantityLabel(quantity))} ${quantity === 1 ? "unit" : "units"}${action ? ` ${action}` : ""}</strong>
    <span>${timeLabel} ${detailTime(receivedAt)}</span>
  </li>`).join("")}</ul>`;
}

function renderCraftingAcquisitions({ status, items = [], historyCapped = false } = {}) {
  let content = "<p>No Crafting outputs for this item were found in the retained journal.</p>";
  if (status !== "ready") {
    content = renderItemReadAction({
      status,
      action: "data-player-inventory-crafting-acquisitions",
      label: "Find Crafting outputs",
      retryLabel: "Retry Crafting outputs",
      loadingLabel: "Checking recorded Crafting outputs…",
      unavailableLabel: "Recorded Crafting outputs are unavailable.",
    });
  } else if (items.length) {
    content = renderAcquisitionUnits(items, "received", "Recorded");
  }
  return `<section aria-labelledby="inventoryCraftingAcquisitionsHeading">
    <h4 id="inventoryCraftingAcquisitionsHeading" tabindex="-1">Recorded Crafting outputs</h4>
    ${status === "ready" && historyCapped ? `<p>Showing the latest ${items.length} retained output records.</p>` : ""}
    ${content}
  </section>`;
}

function renderMarketplaceAcquisitions({ status, items = [], historyCapped = false } = {}) {
  let content = "<p>No recorded Marketplace purchases were found for this item.</p>";
  if (status !== "ready") {
    content = renderItemReadAction({
      status,
      action: "data-player-inventory-marketplace-acquisitions",
      label: "Find Marketplace purchases",
      retryLabel: "Retry Marketplace purchases",
      loadingLabel: "Checking Marketplace purchases…",
      unavailableLabel: "Recorded Marketplace purchases are unavailable.",
    });
  } else if (items.length) {
    content = renderAcquisitionUnits(items, "", "Purchased");
  }
  return `<section aria-labelledby="inventoryMarketplaceAcquisitionsHeading">
    <h4 id="inventoryMarketplaceAcquisitionsHeading" tabindex="-1">Recorded Marketplace purchases</h4>
    ${status === "ready" && historyCapped ? `<p>Showing the latest ${items.length} recorded purchases.</p>` : ""}
    ${content}
  </section>`;
}

function renderInventoryDetails(item, sources) {
  const description = item.detailDescriptionUnavailable || !item.description
    ? "No item description was provided."
    : item.description;

  return `<div class="player-terminal-inventory-inspector-intro">
    <div class="player-terminal-inventory-image"><img src="${escapeHtml(item.image)}" alt="" /></div>
    <p>${escapeHtml(description)}</p>
  </div>
  <dl class="player-terminal-inventory-inspector-facts">
    <div><dt>Owned</dt><dd>${escapeHtml(inventoryQuantityLabel(item.quantityOwned, item.detailQuantitiesUnverified?.quantityOwned))}</dd></div>
    <div><dt>Available</dt><dd>${escapeHtml(inventoryQuantityLabel(item.quantityAvailable, item.availabilityQuantityUnverified))}</dd></div>
    <div><dt>Reserved</dt><dd>${escapeHtml(inventoryQuantityLabel(item.quantityReserved, item.detailQuantitiesUnverified?.quantityReserved))}</dd></div>
    <div><dt>Total owned value</dt><dd>${escapeHtml(inventoryValueLabel(item))}</dd></div>
  </dl>
  <section aria-labelledby="inventoryItemUses">
    <h4 id="inventoryItemUses">Using this item</h4>
    <p>${escapeHtml(inventoryAvailabilityGuidance(item))}</p>
  </section>
  ${sources.recipesSupported ? renderRelatedRecipes(sources.relatedRecipes) : ""}
  ${sources.craftingAcquisitionsSupported ? renderCraftingAcquisitions(sources.craftingAcquisitions) : ""}
  ${sources.contractsSupported ? renderRelatedContracts(sources.relatedContracts) : ""}
  ${sources.contractRewardsSupported ? renderContractRewards(sources.contractRewards) : ""}
  ${sources.storeListingSupported ? renderStoreListing(sources.relatedStoreListing) : ""}
  ${sources.acquisitionsSupported ? renderStoreAcquisitions(sources.storeAcquisitions) : ""}
  ${sources.marketplaceAcquisitionsSupported ? renderMarketplaceAcquisitions(sources.marketplaceAcquisitions) : ""}
  <section aria-labelledby="inventoryHoldingRecord">
    <h4 id="inventoryHoldingRecord">Holding record</h4>
    <dl class="player-terminal-inventory-inspector-facts">
      <div><dt>First recorded</dt><dd>${detailTime(item.createdAt)}</dd></div>
      <div><dt>Last updated</dt><dd>${detailTime(item.updatedAt)}</dd></div>
    </dl>
  </section>`;
}

const holdingStates = {
  loading: "Checking this holding…",
  missing: "This item no longer appears in your current Inventory.",
  unavailable: "Item details are unavailable. Close this panel and refresh Inventory to try again."
};

export function renderInventoryInspector({ item, status, ...sources }) {
  const ready = status === "ready" && item;
  return `<div class="player-terminal-modal-backdrop player-terminal-news-inspector-backdrop" data-player-modal-backdrop>
    <section class="player-terminal-modal player-terminal-country-modal player-terminal-news-inspector player-terminal-inventory-inspector" role="dialog" aria-modal="true" aria-labelledby="inventoryItemTitle">
      <header class="player-terminal-modal-head">
        <div><small>Inventory item</small><h3 id="inventoryItemTitle">${escapeHtml(ready ? item.name : "Item details")}</h3>${ready ? `<p>${escapeHtml(item.category)}</p>` : ""}</div>
        <button class="player-terminal-icon-button" type="button" data-player-local-action="close-modal" aria-label="Close">${icon("close")}</button>
      </header>
      <div class="player-terminal-modal-body">
        ${ready ? renderInventoryDetails(item, sources) : `<p role="status">${holdingStates[status] || holdingStates.unavailable}</p>`}
      </div>
      <footer class="player-terminal-modal-footer"><button class="player-terminal-primary-button" type="button" data-player-local-action="close-modal">Close</button></footer>
    </section>
  </div>`;
}
