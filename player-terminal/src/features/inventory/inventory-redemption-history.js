import { escapeHtml, formatNumber } from "../../core/format.js";
import { renderStatusPill } from "../../components/ui.js";

const statuses = new Map([
  ["pending", ["Awaiting teacher review", "amber"]],
  ["approved", ["Approved for fulfillment", "cyan"]],
  ["fulfilled", ["Fulfilled", "green"]],
  ["rejected", ["Declined", "red"]],
]);
const safeItemId = /^[a-z0-9][a-z0-9_-]{0,63}$/u;
const publicId = /^red_[0-9a-f]{32}$/u;
const uuid = /[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/iu;
const receiptDate = new Intl.DateTimeFormat(undefined, {
  year: "numeric", month: "short", day: "numeric",
  hour: "numeric", minute: "2-digit", timeZoneName: "short",
});

export function normalizeInventoryRedemptions(value) {
  const { requests, page } = value || {};
  if (!Array.isArray(requests) || requests.length > 25 ||
      page?.limit !== 25 || page.offset !== 0 || page.returned !== requests.length) return null;

  const known = new Set();
  const receipts = [];
  for (const request of requests) {
    if (!request || typeof request.id !== "string" || !publicId.test(request.id) || known.has(request.id) ||
        typeof request.itemId !== "string" || !safeItemId.test(request.itemId) || uuid.test(request.itemId) ||
        !Number.isSafeInteger(request.quantity) || request.quantity < 1 || !statuses.has(request.status) ||
        typeof request.requestedAt !== "string" || !Number.isFinite(Date.parse(request.requestedAt)) ||
        (request.status === "fulfilled" && (typeof request.fulfilledAt !== "string" || !Number.isFinite(Date.parse(request.fulfilledAt))))) return null;
    known.add(request.id);
    receipts.push({
      id: request.id,
      itemId: request.itemId,
      quantity: request.quantity,
      requestedAt: request.requestedAt,
      fulfilledAt: request.status === "fulfilled" ? request.fulfilledAt : null,
      resolutionNote: typeof request.resolutionNote === "string" ? request.resolutionNote.slice(0, 1000) : "",
      status: request.status,
    });
  }
  return { receipts, limit: page.limit };
}

function renderReceipt(request, items) {
  const matchingItem = items.find((item) => request.itemId === item.storeItemId || request.itemId === item.itemKey);
  const itemLabel = matchingItem?.name || request.itemId;
  const [statusLabel, tone] = statuses.get(request.status);
  return `<li class="player-terminal-redemption-receipt" data-player-redemption-receipt="${escapeHtml(request.id)}">
    <div><strong>${escapeHtml(itemLabel)}</strong> ${renderStatusPill(statusLabel, tone)}</div>
    <p>${escapeHtml(formatNumber(request.quantity))} requested · ${escapeHtml(receiptDate.format(new Date(request.requestedAt)))}</p>
    ${request.fulfilledAt ? `<p>Fulfilled ${escapeHtml(receiptDate.format(new Date(request.fulfilledAt)))}</p>` : ""}
    ${request.resolutionNote ? `<p><strong>Teacher note</strong> ${escapeHtml(request.resolutionNote)}</p>` : ""}
  </li>`;
}

export function renderInventoryRedemptionHistory(data) {
  if (data.capabilities?.endpointKeys?.inventoryRedemptions !== true) return "";

  const status = data.resourceStatus?.inventoryRedemptions;
  const history = data.inventoryRedemptions;
  let content = "<p>Loading requests…</p>";
  if (status?.state === "unavailable") {
    content = `<p>Couldn’t load redemption requests. <button class="player-terminal-compact-button" type="button" data-player-action="refresh-data">Refresh Inventory</button></p>`;
  } else if (status?.state === "ready" && history) {
    const { limit, receipts } = history;
    content = receipts.length
      ? `${receipts.length === limit ? `<p>Showing the ${limit} most recent requests.</p>` : ""}
         <ul class="player-terminal-redemption-receipts">${receipts.map((receipt) => renderReceipt(receipt, data.inventory.items)).join("")}</ul>`
      : "<p>You haven’t requested any redemptions.</p>";
  }
  return `<section class="player-terminal-panel player-terminal-inventory-redemptions" aria-labelledby="player-redemption-heading">
    <h3 id="player-redemption-heading">Redemption requests</h3>
    ${content}
  </section>`;
}
