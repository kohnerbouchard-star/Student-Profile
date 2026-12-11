import { renderCraftingJobOutcome } from "../features/crafting/job-outcome.js";
import { escapeHtml, formatNumber } from "../core/format.js";
import { icon } from "../components/icons.js";
import { renderEmptyState, renderStatusPill } from "../components/ui.js";
import { ingredientAvailability, ingredientQuantityLabel, renderCraftingGuidance, renderCraftingOutputs } from "./crafting-guidance.js";
import { isResourceReady } from "../api/resource-status.js";

function ingredientLine(item) {
  const { enough } = ingredientAvailability(item);
  return `<li class="${enough ? "is-ready" : "is-missing"}"><span>${icon(enough ? "check" : "close")}</span><div><strong>${escapeHtml(item?.name || item?.itemKey)}</strong><small>${escapeHtml(ingredientQuantityLabel(item))}</small></div></li>`;
}

function media(item) {
  const src = String(item?.image || "").trim();
  return src ? `<img src="${escapeHtml(src)}" alt="" />` : icon("factory");
}

function queueJob(job) {
  const jobKey = escapeHtml(job.jobKey || job.id);
  const cancel = job.canCancel
    ? `<form data-player-form="craft-cancel" data-endpoint="craftCancel"><input type="hidden" name="jobKey" value="${jobKey}" /><button type="submit" class="player-terminal-secondary-button">Cancel</button></form>`
    : "";
  const claim = job.canClaim
    ? `<form data-player-form="craft-claim" data-endpoint="craftClaim"><input type="hidden" name="jobKey" value="${jobKey}" /><button type="submit" class="player-terminal-primary-button">Claim output</button></form>`
    : "";
  return `<article><span>${icon("clock")}</span><div><strong>${escapeHtml(job.name)}</strong><small>${escapeHtml(job.quantity)} units · ${escapeHtml(job.remaining || job.status)}</small></div><div class="player-terminal-progress-track"><i style="width:${escapeHtml(job.progress || 0)}%"></i></div><div class="player-terminal-heading-actions">${cancel}${claim}</div></article>`;
}

function equipmentItem(item) {
  const equipmentKey = escapeHtml(item.equipmentKey || item.id);
  const allowedSlot = String(item.allowedSlot || "").trim();
  const equippedSlot = String(item.slot || "").trim();
  const equip = allowedSlot
    ? `<form data-player-form="equipment-equip" data-endpoint="equipmentEquip"><input type="hidden" name="equipmentKey" value="${equipmentKey}" /><input type="hidden" name="slot" value="${escapeHtml(allowedSlot)}" /><button type="submit" class="player-terminal-secondary-button">${equippedSlot === allowedSlot ? "Re-equip" : `Equip · ${escapeHtml(allowedSlot)}`}</button></form>`
    : "";
  const salvage = equippedSlot
    ? ""
    : `<form data-player-form="equipment-salvage" data-endpoint="itemSalvage"><input type="hidden" name="equipmentKey" value="${equipmentKey}" /><button type="submit" class="player-terminal-secondary-button">Salvage</button></form>`;
  return `<article><div><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(equippedSlot || "Not equipped")}</small></div><div class="player-terminal-heading-actions">${equip}${salvage}</div></article>`;
}

function usableEffectItem(item) {
  const itemKey = escapeHtml(item.itemKey);
  return `<article><div><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(formatNumber(item.quantityAvailable))} available · ${escapeHtml(item.category)}</small></div><form data-player-form="item-effect-use" data-endpoint="itemEffectUse"><input type="hidden" name="itemKey" value="${itemKey}" /><button type="submit" class="player-terminal-secondary-button">Use effect item</button></form></article>`;
}

function renderInventoryContext(context, unavailable = false) {
  if (!context) return "";
  return `<section class="player-terminal-crafting-inventory-context" aria-label="Inventory item context">
    <div>
      ${unavailable ? '<h3 id="inventoryLinkedRecipeHeading" tabindex="-1">Recipe unavailable</h3><p>The linked recipe could not be confirmed for this item.</p>' : ""}
      <p>Opened from <strong>${escapeHtml(context.itemName)}</strong> in Inventory.</p>
    </div>
    <div class="player-terminal-heading-actions">
      ${unavailable && context.retry ? '<button type="button" class="player-terminal-secondary-button" data-player-action="retry-route">Retry recipe</button>' : ""}
      <button type="button" class="player-terminal-secondary-button" data-player-crafting-inventory-return>Back to item details</button>
    </div>
  </section>`;
}

const craftingDescription = "Choose a recipe to see what materials you need.";

export function renderCraftingPage(data, ui) {
  const crafting = data.crafting;
  const inventoryContext = ui.craftingInventoryContext;
  const jobOutcome = renderCraftingJobOutcome(data, ui);
  if (!crafting) {
    const recipeState = inventoryContext
      ? renderInventoryContext(inventoryContext, Boolean(inventoryContext.recipeKey))
      : renderEmptyState({ title: "No recipes available", detail: "Recipes will appear after an approved physical-economy pack is activated.", iconName: "factory" });
    return `<section class="player-terminal-page player-terminal-crafting-page"><div class="player-terminal-page-heading"><div><small>FABRICATION WORKSHOP</small><h2>Crafting</h2><p>${craftingDescription}</p></div></div>${jobOutcome}${recipeState}</section>`;
  }

  const recipes = Array.isArray(crafting.recipes) ? crafting.recipes : [];
  const queue = Array.isArray(crafting.queue) ? crafting.queue : [];
  const linkedRecipeKey = inventoryContext?.recipeKey;
  let selected;
  if (linkedRecipeKey) {
    const matches = recipes.filter(({ id, recipeKey }) => id === linkedRecipeKey && recipeKey === linkedRecipeKey);
    if (matches.length === 1 && inventoryContext.status !== "unavailable") selected = matches[0];
  } else {
    selected = recipes.find((item) => item.id === ui.craftingRecipeId) || recipes[0];
  }
  const ingredients = Array.isArray(selected?.ingredients) ? selected.ingredients : [];
  const craftable = selected && selected.enabled !== false && Array.isArray(selected.ingredients) && ingredients.every((item) => ingredientAvailability(item).enough) && selected.unlockStatus === "Unlocked";
  const effects = Array.isArray(crafting.effects) ? crafting.effects : [];
  const history = Array.isArray(crafting.effectHistory) ? crafting.effectHistory : [];
  const equipment = Array.isArray(crafting.equipment) ? crafting.equipment : [];
  const inventoryItems = Array.isArray(data.inventory?.items) ? data.inventory.items : [];
  const usableItems = inventoryItems.filter((item) =>
    item.itemKey && Number(item.quantityAvailable) > 0 && Array.isArray(item.availableActions) && item.availableActions.includes("inventory.use")
  );
  const inventoryReady = isResourceReady(data, "inventory");
  const usableItemsEmpty = inventoryReady
    ? "You don’t have any items you can use right now."
    : "Item availability couldn’t be checked.";

  return `<section class="player-terminal-page player-terminal-crafting-page">
    <div class="player-terminal-page-heading"><div><small>FABRICATION WORKSHOP</small><h2>Crafting</h2><p>${craftingDescription}</p></div><div class="player-terminal-heading-actions">${renderStatusPill(`${crafting.workshopLevel} WORKSHOP`, "purple")}</div></div>
    ${selected ? "" : renderInventoryContext(inventoryContext, Boolean(linkedRecipeKey))}

    <div class="player-terminal-crafting-summary">
      <article><span>${icon("factory")}</span><div><small>WORKSHOP LEVEL</small><strong>${escapeHtml(crafting.workshopLevel)}</strong><p>${escapeHtml(crafting.workshopNote)}</p></div></article>
      <article><span>${icon("inventory")}</span><div><small>MATERIAL SLOTS</small><strong>${escapeHtml(crafting.materialSlotsUsed)} / ${escapeHtml(crafting.materialSlotsMax)}</strong><p>Shared with player inventory</p></div></article>
      <article><span>${icon("clock")}</span><div><small>QUEUE STATUS</small><strong>${escapeHtml(queue.length)} active</strong><p>${queue.length ? escapeHtml(queue[0].remaining || queue[0].status) : "Workshop idle"}</p></div></article>
    </div>

    <div class="player-terminal-crafting-layout">
      <section class="player-terminal-panel player-terminal-recipe-list">
        <header class="player-terminal-panel-header"><div><span>RECIPES</span><strong>${escapeHtml(recipes.length)} available</strong></div></header>
        <div>${recipes.length ? recipes.map((recipe) => `<button class="player-terminal-recipe-row${recipe.id === selected?.id ? " active" : ""}" type="button" data-player-crafting-recipe="${escapeHtml(recipe.id)}"><span>${media(recipe)}</span><div><small>${escapeHtml(recipe.category)} · ${escapeHtml(recipe.duration)}</small><strong>${escapeHtml(recipe.name)}</strong><p>${escapeHtml(recipe.description)}</p></div>${renderStatusPill(recipe.unlockStatus, recipe.unlockStatus === "Unlocked" ? "green" : "amber")}</button>`).join("") : renderEmptyState({ title: "No recipes available", detail: "Recipes will appear after an approved physical-economy pack is activated.", iconName: "factory" })}</div>
      </section>

      ${selected ? `<section class="player-terminal-panel player-terminal-recipe-detail">
        <header class="player-terminal-panel-header"><div><span>RECIPE REVIEW</span><strong>${escapeHtml(selected.name)}</strong></div>${renderStatusPill(craftable ? "READY" : "BLOCKED", craftable ? "green" : "red")}</header>
        <div class="player-terminal-recipe-hero"><span>${media(selected)}</span><div><small>${escapeHtml(selected.category)} · ${escapeHtml(selected.duration)}</small><h3${linkedRecipeKey ? ' id="inventoryLinkedRecipeHeading" tabindex="-1"' : ""}>${escapeHtml(selected.name)}</h3><p>${escapeHtml(selected.description)}</p></div></div>
        ${renderInventoryContext(inventoryContext)}
        ${renderCraftingGuidance(selected)}
        <div class="player-terminal-recipe-grid"><section><small>INGREDIENTS</small><ul>${ingredients.map(ingredientLine).join("")}</ul></section><section><small>OUTPUT</small>${renderCraftingOutputs(selected)}<dl><div><dt>CRAFT TIME</dt><dd>${escapeHtml(selected.duration)}</dd></div><div><dt>WORKSHOP</dt><dd>${escapeHtml(selected.requiredWorkshop)}</dd></div></dl></section></div>
        <form data-player-form="craft-item" data-endpoint="craftItem" data-recipe-id="${escapeHtml(selected.id)}"><label>QUANTITY<input name="quantity" type="number" min="1" max="${escapeHtml(selected.maxCraft)}" value="1" required /></label><button class="player-terminal-primary-button" type="submit" ${craftable ? "" : "disabled"}>${icon("factory")} Craft item</button></form>
      </section>` : ""}

      ${jobOutcome}
      <section class="player-terminal-panel player-terminal-crafting-queue">
        <header class="player-terminal-panel-header"><div><span>PRODUCTION QUEUE</span><strong>${escapeHtml(queue.length)} jobs</strong></div></header>
        <div>${queue.length ? queue.map(queueJob).join("") : `<p>No items are currently being fabricated.</p>`}</div>
      </section>

      <section class="player-terminal-panel">
        <header class="player-terminal-panel-header"><div><span>EQUIPMENT</span><strong>${escapeHtml(equipment.length)} items</strong></div></header>
        <div>${equipment.length ? equipment.map(equipmentItem).join("") : "<p>No crafted equipment is available.</p>"}</div>
      </section>

      <section class="player-terminal-panel">
        <header class="player-terminal-panel-header"><div><span>USABLE EFFECT ITEMS</span><strong>${usableItems.length || inventoryReady ? `${escapeHtml(usableItems.length)} available` : "Unavailable"}</strong></div></header>
        <div>${usableItems.length ? usableItems.map(usableEffectItem).join("") : `<p>${usableItemsEmpty}</p>`}</div>
      </section>

      <section class="player-terminal-panel">
        <header class="player-terminal-panel-header"><div><span>ACTIVE EFFECTS</span><strong>${escapeHtml(effects.length)} active</strong></div></header>
        <div>${effects.length ? effects.map((effect) => `<article><strong>${escapeHtml(effect.summary || effect.effectCode)}</strong><small>${escapeHtml(effect.status)} · ${escapeHtml(effect.stackCount)} stack(s)</small></article>`).join("") : "<p>No item effects are active.</p>"}</div>
      </section>

      <section class="player-terminal-panel">
        <header class="player-terminal-panel-header"><div><span>EFFECT HISTORY</span><strong>${escapeHtml(history.length)} records</strong></div></header>
        <div>${history.length ? history.slice(0, 20).map((entry) => `<article><strong>${escapeHtml(entry.summary || entry.effectCode)}</strong><small>${escapeHtml(entry.action)} · ${escapeHtml(entry.createdAt)}</small></article>`).join("") : "<p>No item effects have been recorded.</p>"}</div>
      </section>
    </div>
  </section>`;
}
