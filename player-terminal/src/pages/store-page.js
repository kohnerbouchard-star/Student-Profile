import { escapeHtml } from "../core/format.js";
import { formatStoreMoney } from "../features/store/store-money-display.js";
import { icon } from "../components/icons.js";
import { renderEmptyState, renderStatusPill } from "../components/ui.js";
import { isResourceReady, isResourceUnavailable } from "../api/resource-status.js";
import { resolveStoreItemMedia } from "../features/store/store-artwork.js";
import {
  storeCheckingAccounts,
  storeFundingAvailability,
} from "../features/store/store-funding-intent.js";

function inventoryOwnershipKey(holding) {
  const key = holding?.storeItemId || holding?.itemKey;
  return typeof key === "string" && /^[a-z0-9][a-z0-9._-]{0,159}$/u.test(key) ? key : null;
}

function ownedQuantity(data, item) {
  const itemKeys = [item.storeItemKey || item.id, item.canonicalItemKey].filter(Boolean).map(String);
  const inventoryItems = data.inventory?.items;
  // Statusless render fixtures can still use their supplied Inventory snapshot.
  if (!Array.isArray(inventoryItems) || data.inventory.ownershipReadUnverified || !itemKeys.length
    || (data.resourceStatus != null && !isResourceReady(data, "inventory"))) return null;
  const holdings = inventoryItems.filter((holding) => itemKeys.includes(inventoryOwnershipKey(holding)));
  // An unattributable row prevents an authoritative absence claim.
  if (!holdings.length) return inventoryItems.every(inventoryOwnershipKey) ? 0 : null;
  if (holdings.length !== 1 || holdings[0].ownershipQuantityUnverified) return null;
  const raw = holdings[0].quantity ?? holdings[0].quantityOwned;
  const quantity = typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number(raw) : raw;
  return Number.isSafeInteger(quantity) && quantity >= 0 ? quantity : null;
}

function sellerKindLabel(kind) {
  if (kind === "business") return "BUSINESS";
  if (kind === "npc") return "NPC";
  return "SEEDED STORE";
}

function renderStoreOfferAction(item, offer, data, available, unitPrice) {
  const purchaseMode = String(offer.purchasability || (offer.sellerKind === "business" ? "business_offer" : "system_offer"));
  const currencyCode = String(offer.currencyCode || item.currencyCode || "").trim().toUpperCase() || "—";
  const fundingReady = storeFundingAvailability(data, currencyCode).ready;
  const commerciallyAvailable = offer.status === "active" && available > 0 && offer.purchasable === true;
  const purchasable = commerciallyAvailable && fundingReady;
  const actionLabel = purchasable
    ? "Purchase"
    : available <= 0
      ? "Sold out"
      : commerciallyAvailable
        ? "Funding unavailable"
        : "Unavailable";
  const accessibleLabel = `${actionLabel} ${item.name} from ${offer.sellerName} at ${unitPrice} per unit`;
  return `<button class="player-terminal-compact-button" type="button" data-player-purchase="${escapeHtml(item.id)}" data-player-store-offer="${escapeHtml(offer.offerKey)}" data-player-store-purchase-mode="${escapeHtml(purchaseMode)}" aria-label="${escapeHtml(accessibleLabel)}" ${purchasable ? "" : "disabled"}>${icon("cart")} ${actionLabel}</button>`;
}

function renderStoreOffer(item, offer, data, readOnly) {
  const available = Number(offer.availableQuantity);
  const unitPrice = formatStoreMoney(offer.unitPrice, offer.currencyCode);
  const action = readOnly ? "" : renderStoreOfferAction(item, offer, data, available, unitPrice);
  return `<div class="player-terminal-store-offer" role="listitem" data-player-store-offer-row="${escapeHtml(offer.offerKey)}">
    <div class="player-terminal-store-seller"><span class="is-${escapeHtml(offer.sellerKind)}">${escapeHtml(sellerKindLabel(offer.sellerKind))}</span><strong>${escapeHtml(offer.sellerName)}</strong><small>${escapeHtml(available)} available</small></div>
    <div class="player-terminal-store-offer-action"><span><small>UNIT PRICE</small><strong>${escapeHtml(unitPrice)}</strong></span>${action}</div>
  </div>`;
}

function renderInventoryStoreActions(retry = false) {
  return `<div class="player-terminal-store-linked-actions">
    <button class="player-terminal-secondary-button" type="button" data-player-store-inventory-return>Back to item details</button>
    ${retry ? '<button class="player-terminal-secondary-button" type="button" data-player-action="retry-route">Retry Store listing</button>' : ""}
    <button class="player-terminal-secondary-button" type="button" data-player-store-inventory-browse>Browse Store</button>
  </div>`;
}

function renderStoreItem(item, data, inventoryContext = null) {
  const offers = Array.isArray(item.offers) ? item.offers : [];
  const purchasableOffers = offers.filter((offer) => offer.status === "active" && Number(offer.availableQuantity) > 0 && offer.purchasable === true);
  const listingOnly = Boolean(inventoryContext && !item.catalogItemKey);
  const soldOut = offers.length ? purchasableOffers.length === 0 : item.stock <= 0;
  const owned = ownedQuantity(data, item);
  const currencyCode = String(item.currencyCode || "").trim().toUpperCase() || "—";
  const offerCurrencies = new Set(purchasableOffers.map((offer) => String(offer.currencyCode || "").trim().toUpperCase()));
  const comparableCurrency = offerCurrencies.size === 1 ? [...offerCurrencies][0] : "";
  const bestPrice = offers.length && comparableCurrency
    ? Math.min(...purchasableOffers.map((offer) => Number(offer.unitPrice)))
    : offers.length || inventoryContext
      ? null
      : item.price;
  const offerCount = Number.isSafeInteger(item.offerCount) ? item.offerCount : (offers.length || 1);
  const media = resolveStoreItemMedia(item);
  const summaryLabel = offerCurrencies.size > 1 ? "PRICES BY SELLER" : "BEST AVAILABLE";
  const summaryValue = offerCurrencies.size > 1
    ? `${offerCurrencies.size} currencies · compare offers`
    : bestPrice === null || bestPrice === undefined
      ? "Unavailable"
      : `From ${formatStoreMoney(bestPrice, comparableCurrency || currencyCode)}`;
  const stockSummary = listingOnly
    ? `OWNED ${escapeHtml(owned ?? "UNAVAILABLE")}`
    : `${inventoryContext ? "AVAILABLE STOCK" : "TOTAL STOCK"} ${escapeHtml(item.totalAvailableQuantity ?? item.stock)} · ${escapeHtml(item.sellerCount ?? (soldOut ? 0 : 1))} SELLER${Number(item.sellerCount ?? 1) === 1 ? "" : "S"} · OWNED ${escapeHtml(owned ?? "UNAVAILABLE")}`;
  const itemSummary = inventoryContext ? `${escapeHtml(item.category)} · ${stockSummary}` : stockSummary;
  const sellerSummary = listingOnly ? "" : `<div class="player-terminal-store-summary"><span><small>${escapeHtml(summaryLabel)}</small><strong>${escapeHtml(summaryValue)}</strong></span><small>${escapeHtml(offerCount)} OFFER${offerCount === 1 ? "" : "S"}</small></div>`;
  return `<article class="player-terminal-store-card${soldOut && !listingOnly ? " is-sold-out" : ""}">
    <div class="player-terminal-store-image"><img src="${escapeHtml(media.src)}" alt="${escapeHtml(media.alt)}" width="160" height="160" loading="lazy" decoding="async" data-store-item-media="true" data-store-item-media-state="${escapeHtml(media.kind)}" />${inventoryContext ? "" : `<span>${escapeHtml(item.category)}</span>`}</div>
    <div class="player-terminal-store-copy"><small>${itemSummary}</small><h3${inventoryContext ? ' id="inventoryLinkedStoreHeading" tabindex="-1"' : ""}>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.description)}</p>
      ${inventoryContext ? renderInventoryStoreActions() : ""}
    </div>
    ${listingOnly || inventoryContext?.catalogPartial ? `<p class="player-terminal-store-linked-notice">${listingOnly
      ? "Seller offers and stock couldn’t be confirmed from this catalog response."
      : "This Store catalog response was partial. Any offers shown are the ones it returned for this item."}</p>` : ""}
    ${sellerSummary}
    ${offers.length
      ? `<div class="player-terminal-store-offer-list" role="list" aria-label="Offers for ${escapeHtml(item.name)}">${offers.map((offer) => renderStoreOffer(item, offer, data, Boolean(inventoryContext))).join("")}</div>`
      : renderStoreOfferEmpty(item, currencyCode, inventoryContext, listingOnly)}
  </article>`;
}

function renderStoreOfferEmpty(item, currencyCode, inventoryContext, listingOnly) {
  if (inventoryContext) return listingOnly ? "" : '<p class="player-terminal-store-linked-notice">No active seller offers were returned for this item.</p>';
  return `<div class="player-terminal-store-footer"><strong>${escapeHtml(formatStoreMoney(item.price, currencyCode))}</strong><button class="player-terminal-compact-button" type="button" disabled>${icon("cart")} No active seller offer</button></div>`;
}

function renderLinkedStore(data, context) {
  if (context.status === "ready" && context.item && context.item.storeItemKey === context.storeItemKey) {
    return `<section class="player-terminal-page player-terminal-store-page" data-page="store">
      <header class="player-terminal-page-heading"><div><h2>Store</h2></div></header>
      <div class="player-terminal-store-linked-layout">${renderStoreItem(context.item, data, context)}</div>
    </section>`;
  }
  const messages = {
    missing: "The current Store catalog didn’t return a listing for this item.",
    partial: "The available part of the Store catalog didn’t confirm this listing.",
  };
  const message = messages[context.status] || "This Store listing couldn’t be confirmed.";
  return `<section class="player-terminal-page player-terminal-store-page" data-page="store">
    <header class="player-terminal-page-heading"><div><h2 id="inventoryLinkedStoreHeading" tabindex="-1">Store listing unavailable</h2></div></header>
    <div class="player-terminal-store-linked-notice"><p>${message}</p>${renderInventoryStoreActions(context.retry)}</div>
  </section>`;
}

export function renderStorePage(data, ui) {
  if (ui.storeInventoryContext) return renderLinkedStore(data, ui.storeInventoryContext);
  const category = ui.storeCategory || "All";
  const items = data.store.items.filter((item) => category === "All" || item.category === category);
  const checkingAccounts = storeCheckingAccounts(data);
  const fundingUnavailable = isResourceUnavailable(data, "bankingFx") || checkingAccounts.length === 0;
  const fundingSummary = fundingUnavailable
    ? "Unavailable"
    : `${checkingAccounts.length} Checking account${checkingAccounts.length === 1 ? "" : "s"}`;

  return `<section class="player-terminal-page player-terminal-store-page" data-page="store">
    <header class="player-terminal-page-heading">
      <div><small>PLAYER COMMERCE NETWORK</small><h2>Store</h2><p>Compare prices and available stock. Get a quote to review the price and any currency exchange before you pay from up to three checking accounts.</p></div>
      <div class="player-terminal-heading-balance"><small>CHECKING FUNDING</small><strong>${escapeHtml(fundingSummary)}</strong><small>${fundingUnavailable ? "Checkout needs an available checking account." : "The last account covers the remaining amount."}</small>${renderStatusPill(fundingUnavailable ? "FUNDING UNAVAILABLE" : "FUNDING READY", fundingUnavailable ? "amber" : "purple")}</div>
    </header>

    <div class="player-terminal-store-toolbar">
      <div class="player-terminal-filter-row">${data.store.categories.map((item) => `<button type="button" class="${item === category ? "active" : ""}" data-player-store-category="${escapeHtml(item)}">${escapeHtml(item)}</button>`).join("")}</div>
      <label class="player-terminal-search-field">${icon("eye")}<input type="search" placeholder="Search store" data-player-store-search /></label>
    </div>

    <div class="player-terminal-catalog-grid">${items.length ? items.map((item) => renderStoreItem(item, data)).join("") : renderEmptyState({ title: "No store items available", detail: "Choose another category or wait for the administrator to publish inventory.", iconName: "store" })}</div>

  </section>`;
}
