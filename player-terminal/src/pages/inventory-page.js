import { escapeHtml } from "../core/format.js";
import { icon } from "../components/icons.js";
import { renderEmptyState, renderStatusPill } from "../components/ui.js";
import { isInspectableInventoryItem } from "../features/inventory/inventory-inspection.js";
import { inventoryAvailabilityGuidance, inventoryQuantityLabel, inventoryValueLabel } from "../features/inventory/inventory-inspector.js";

function itemTone(item) {
  if (item.state === "Available") return "green";
  if (item.state.includes("Reserved")) return "amber";
  if (item.state === "Unavailable") return "red";
  return "cyan";
}

function renderItemAction(item) {
  const availableActions = Array.isArray(item.availableActions) ? item.availableActions : [];
  const quantityAvailable = Number(item.quantityAvailable);
  const canUse = availableActions.some((action) => ["use", "inventory.use"].includes(action))
    && quantityAvailable > 0;
  const canRedeem = availableActions.includes("inventory.redeem")
    && quantityAvailable > 0;

  if (canUse) {
    return `<button class="player-terminal-compact-button" type="button" data-player-inventory-effect-use="${escapeHtml(item.itemKey)}">${icon("use")} Use</button>`;
  }
  if (canRedeem) {
    return `<button class="player-terminal-compact-button" type="button" data-player-inventory-redeem="${escapeHtml(item.id)}">${icon("use")} Request redemption</button>`;
  }
  return renderStatusPill(item.state, itemTone(item));
}

function renderInventoryItem(item) {
  const owned = inventoryQuantityLabel(item.quantityOwned ?? item.quantity, item.detailQuantitiesUnverified?.quantityOwned);
  const inspect = isInspectableInventoryItem(item)
    ? `<button class="player-terminal-compact-button player-terminal-inventory-inspect" type="button" aria-label="Inspect ${escapeHtml(item.name)}" aria-haspopup="dialog" data-player-inventory-inspect="${escapeHtml(item.id)}">${icon("eye")} Inspect</button>`
    : "";
  return `<article class="player-terminal-inventory-card">
    <div class="player-terminal-inventory-image"><img src="${escapeHtml(item.image)}" alt="" />${owned === "Unavailable" ? "" : `<span>${escapeHtml(owned)}×</span>`}</div>
    <div class="player-terminal-inventory-copy"><small>${escapeHtml(item.category)} · ${escapeHtml(item.state)} · ${escapeHtml(item.itemVisibility || "player")}</small><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.description)}</p></div>
    <p class="player-terminal-inventory-guidance">${escapeHtml(inventoryAvailabilityGuidance(item))}</p>
    <div class="player-terminal-inventory-meta">
      <span><small>AVAILABLE</small><strong>${escapeHtml(inventoryQuantityLabel(item.quantityAvailable, item.availabilityQuantityUnverified))}</strong></span>
      <span><small>RESERVED</small><strong>${escapeHtml(inventoryQuantityLabel(item.quantityReserved, item.detailQuantitiesUnverified?.quantityReserved))}</strong></span>
      <span><small>TOTAL VALUE</small><strong>${escapeHtml(inventoryValueLabel(item))}</strong></span>
    </div>
    <div class="player-terminal-inventory-actions">
      ${inspect}
      ${renderItemAction(item)}
    </div>
  </article>`;
}

function renderCapacity(inventory) {
  const used = Number(inventory.capacityUsed);
  const max = Number(inventory.capacityMax);
  if (!Number.isFinite(used) || !Number.isFinite(max) || max <= 0) {
    return `<div class="player-terminal-capacity-meter"><div><small>STORAGE CAPACITY</small><strong>Server managed</strong></div>${renderStatusPill("NO PLAYER LIMIT", "cyan")}</div>`;
  }
  const percent = Math.max(0, Math.min(100, Math.round((used / max) * 100)));
  return `<div class="player-terminal-capacity-meter"><div><small>STORAGE CAPACITY</small><strong>${escapeHtml(used)} / ${escapeHtml(max)}</strong></div><span><i style="width:${percent}%"></i></span></div>`;
}

export function renderInventoryPage(data, ui) {
  const category = ui.inventoryCategory || "All";
  const inventory = data.inventory;
  const items = inventory.items.filter((item) => category === "All" || item.category === category);
  const summary = inventory.summary || {};
  const itemTypes = Number.isFinite(Number(summary.itemTypes)) ? Number(summary.itemTypes) : inventory.items.length;
  const owned = Number.isFinite(Number(summary.quantityOwned)) ? Number(summary.quantityOwned) : inventory.items.reduce((total, item) => total + Number(item.quantityOwned ?? item.quantity ?? 0), 0);
  const reserved = Number.isFinite(Number(summary.quantityReserved)) ? Number(summary.quantityReserved) : inventory.items.reduce((total, item) => total + Number(item.quantityReserved || 0), 0);
  const available = Number.isFinite(Number(summary.quantityAvailable)) ? Number(summary.quantityAvailable) : Math.max(0, owned - reserved);

  return `<section class="player-terminal-page player-terminal-inventory-page" data-page="inventory">
    <header class="player-terminal-page-heading">
      <div><h2>Inventory</h2><p>See what you own and what’s free to use or sell.</p></div>
      ${renderCapacity(inventory)}
    </header>

    <div class="player-terminal-command-metrics">
      <article class="is-cyan"><span>${icon("inventory")}</span><div><small>ITEM TYPES</small><strong>${escapeHtml(itemTypes)}</strong><em>Distinct holdings</em></div></article>
      <article class="is-green"><span>${icon("check")}</span><div><small>AVAILABLE UNITS</small><strong>${escapeHtml(available)}</strong><em>Unreserved quantity</em></div></article>
      <article class="is-amber"><span>${icon("lock")}</span><div><small>RESERVED UNITS</small><strong>${escapeHtml(reserved)}</strong><em>Set aside</em></div></article>
    </div>

    <div class="player-terminal-inventory-toolbar"><div class="player-terminal-filter-row">${inventory.categories.map((item) => `<button type="button" class="${item === category ? "active" : ""}" aria-pressed="${item === category}" data-player-inventory-category="${escapeHtml(item)}">${escapeHtml(item)}</button>`).join("")}</div>${renderStatusPill(`${items.length} ITEM TYPES`, "cyan")}</div>

    <div class="player-terminal-inventory-grid">${items.length ? items.map(renderInventoryItem).join("") : renderEmptyState({ title: "No items in this category", detail: "Choose another category or acquire items through contracts, the store, or the marketplace.", iconName: "inventory" })}</div>
  </section>`;
}
