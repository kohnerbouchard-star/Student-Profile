import { icon } from "../../components/icons.js";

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

const inventoryTime = new Intl.DateTimeFormat(undefined, {
  timeZone: "UTC", year: "numeric", month: "short", day: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

function detailTime(value) {
  const instant = typeof value === "string" && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? Date.parse(value) : NaN;
  const formatted = Number.isFinite(instant) ? inventoryTime.format(instant) : "";
  return formatted ? `<time datetime="${escapeHtml(value)}">${escapeHtml(formatted)} UTC</time>` : "Unavailable";
}

export function inventoryValueLabel(item) {
  return !item.detailValueUnverified && /^[A-Z0-9_]{3,16}$/u.test(item.currencyCode)
    && Number.isFinite(item.totalOwnedValue) && item.totalOwnedValue >= 0
    ? formatCurrency(item.totalOwnedValue, item.currencyCode)
    : "Unavailable";
}

function renderInventoryDetails(item) {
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

export function renderInventoryInspector({ item, status }) {
  const ready = status === "ready" && item;
  return `<div class="player-terminal-modal-backdrop player-terminal-inventory-inspector-backdrop" data-player-modal-backdrop>
    <section class="player-terminal-modal player-terminal-inventory-inspector" role="dialog" aria-modal="true" aria-labelledby="inventoryItemTitle">
      <header class="player-terminal-modal-head">
        <p>Inventory item</p>
        <button class="player-terminal-icon-button" type="button" data-player-local-action="close-modal" aria-label="Close">${icon("close")}</button>
      </header>
      <div class="player-terminal-modal-body" tabindex="0" role="region" aria-label="Item facts">
        <div class="player-terminal-inventory-inspector-title"><h3 id="inventoryItemTitle">${escapeHtml(ready ? item.name : "Item details")}</h3>${ready ? `<p>${escapeHtml(item.category)}</p>` : ""}</div>
        ${ready ? renderInventoryDetails(item) : `<p role="status">${holdingStates[status] || holdingStates.unavailable}</p>`}
      </div>
      <footer class="player-terminal-modal-footer"><button class="player-terminal-primary-button" type="button" data-player-local-action="close-modal">Close</button></footer>
    </section>
  </div>`;
}
