import { formatBankingCurrency } from "../features/banking/fx-decimal-display.js";
import { formatStoreMoney } from "../features/store/store-money-display.js";
import { renderInventoryInspector } from "../features/inventory/inventory-inspector.js";
import { formatPlayerUtcDateTime } from "../core/date-time.js";
import { escapeHtml, formatPercent } from "../core/format.js";
import { icon } from "./icons.js";
import { renderStatusPill } from "./ui.js";

function quoteExpiry(value) {
  const timestamp = Date.parse(String(value || ""));
  if (!Number.isFinite(timestamp)) return "Expiration unavailable";
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(new Date(timestamp));
}

function exactStoreAmount(currencyCode, value) {
  return `${escapeHtml(currencyCode || "—")} ${escapeHtml(typeof value === "string" ? value : "—")}`;
}

function storeCompletion(value) {
  const label = formatPlayerUtcDateTime(value, { seconds: true });
  return label
    ? `<time datetime="${escapeHtml(value)}" title="${escapeHtml(value)}">${escapeHtml(label)}</time>`
    : "Time unavailable";
}

function renderStoreFundingLines(lines, kind) {
  return `<div class="player-terminal-store-funding-evidence-lines">${(Array.isArray(lines) ? lines : []).map((line) => `<article>
    <small>CHECKING ACCOUNT ${escapeHtml(line.lineNumber)}${typeof line.sourceAccountKey === "string" && line.sourceAccountKey ? ` · …${escapeHtml(line.sourceAccountKey.slice(-4))}` : ""}</small>
    <strong>${exactStoreAmount(line.sourceCurrencyCode, line.sourceDebit)} → ${exactStoreAmount(line.targetCurrencyCode, line.targetContribution)}</strong>
    <dl><div><dt>REFERENCE RATE</dt><dd>${escapeHtml(line.referenceRate)}</dd></div><div><dt>CUSTOMER RATE</dt><dd>${escapeHtml(line.customerRate)}</dd></div><div><dt>EFFECTIVE RATE</dt><dd>${escapeHtml(line.effectiveRate)}</dd></div><div><dt>SPREAD</dt><dd>${escapeHtml(line.spreadRate)}</dd></div></dl>
    ${kind === "quote" ? `<p>${escapeHtml(line.roundingDisclosure)}</p>` : ""}
  </article>`).join("")}</div>`;
}

function renderStoreFundingQuote(quote) {
  if (!quote?.fundingQuote) return "";
  const funding = quote.fundingQuote;
  return `<section class="player-terminal-store-funding-evidence" aria-label="Payment quote">
    <header><div><small>PAYMENT QUOTE</small><strong>${exactStoreAmount(funding.targetCurrencyCode, funding.targetAmount)}</strong></div>${renderStatusPill(funding.requiresFx ? "CURRENCY EXCHANGE" : "SAME CURRENCY", funding.requiresFx ? "purple" : "green")}</header>
    <dl class="player-terminal-connector-meta"><div><dt>FUNDING EXPIRES</dt><dd>${escapeHtml(quoteExpiry(funding.expiresAt))}</dd></div></dl>
    ${renderStoreFundingLines(funding.lines, "quote")}
  </section>`;
}

function renderStoreFundingReceipt(receipt) {
  if (!receipt?.fundingReceipt) return "";
  const funding = receipt.fundingReceipt;
  return `<section class="player-terminal-store-funding-evidence" aria-label="Payment details">
    <header><div><small>PAYMENT DETAILS</small><strong>${exactStoreAmount(funding.targetCurrencyCode, funding.targetAmount)}</strong></div>${renderStatusPill("PAID", "green")}</header>
    <dl class="player-terminal-connector-meta"><div><dt>RESERVE DRAW</dt><dd>${exactStoreAmount(funding.targetCurrencyCode, funding.targetReserveDrawAmount)}</dd></div></dl>
    ${renderStoreFundingLines(funding.lines, "receipt")}
  </section>`;
}

function renderStoreSupportDetails(references, funding) {
  const accounts = Array.isArray(funding?.lines) ? funding.lines : [];
  const rows = [...references, ...accounts.map((line) => [`CHECKING ACCOUNT ${line.lineNumber}`, line.sourceAccountKey])]
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd><code>${escapeHtml(value)}</code></dd></div>`);
  return rows.length
    ? `<details class="player-terminal-store-support" data-player-store-support-details><summary tabindex="0">Support details</summary><dl class="player-terminal-connector-meta">${rows.join("")}</dl></details>`
    : "";
}

function renderStoreFundingAllocation(modal) {
  const accounts = Array.isArray(modal.fundingAccounts) ? modal.fundingAccounts : [];
  const draft = Array.isArray(modal.allocationDraft) ? modal.allocationDraft : [];
  const targetCurrencyCode = modal.currencyCode || "—";
  const precision = Number.isSafeInteger(modal.targetPrecision) ? modal.targetPrecision : 2;
  const step = precision === 0 ? "1" : `0.${"0".repeat(Math.max(0, precision - 1))}1`;
  const rows = [0, 1, 2].map((index) => {
    const selected = String(draft[index]?.sourceAccountKey || "");
    const nextSelected = String(draft[index + 1]?.sourceAccountKey || "");
    const final = Boolean(selected && !nextSelected);
    const disabled = index > 0 && !draft[index - 1]?.sourceAccountKey;
    const options = accounts.map((account) => `<option value="${escapeHtml(account.accountKey)}" ${selected === account.accountKey ? "selected" : ""}>${escapeHtml(account.currencyCode)} Checking · ${escapeHtml(formatBankingCurrency(account.availableAmount, account.currencyCode))} available · ${escapeHtml(account.accountKey)}</option>`).join("");
    return `<div class="player-terminal-store-funding-row" data-player-store-funding-row="${index}"><label>ACCOUNT ${index + 1}<select name="sourceAccountKey" data-player-store-funding-account ${disabled ? "disabled" : ""}><option value="">${index === 0 ? "Choose a checking account" : "No additional account"}</option>${options}</select></label><label><span data-player-store-funding-allocation-label>${final ? `Covers the rest in ${escapeHtml(targetCurrencyCode)}` : selected ? `Amount in ${escapeHtml(targetCurrencyCode)}` : "Optional checking account"}</span><input name="targetAmount" data-player-store-funding-amount inputmode="decimal" step="${escapeHtml(step)}" value="${final ? "" : escapeHtml(draft[index]?.targetAmount || "")}" placeholder="${final ? "Remaining amount" : "Enter amount"}" ${!selected || final ? "disabled" : "required"} /></label></div>`;
  }).join("");
  return `<section class="player-terminal-store-funding-allocation" aria-labelledby="storeFundingAllocationTitle"><header><div><strong id="storeFundingAllocationTitle">Checking accounts</strong></div>${accounts.length ? "" : renderStatusPill("UNAVAILABLE", "amber")}</header><p>Choose up to three checking accounts in order. Enter an amount for each account except the last. The last account covers what’s left.</p><div>${rows}</div><strong class="player-terminal-store-funding-fixed-total" data-player-store-funding-fixed-total>${escapeHtml(targetCurrencyCode)} 0 entered</strong></section>`;
}

function renderStorePurchaseModal(modal) {
  const item = modal.item || {};
  const offer = modal.offer || {};
  const stage = modal.stage || "select";
  const quote = modal.quote || {};
  const receipt = modal.receipt || {};
  const sellerName = offer.sellerName || (modal.purchaseMode === "business_offer" ? "Player Business" : "Econovaria Store");
  const sellerKind = offer.sellerKind === "business" ? "Business seller" : offer.sellerKind === "npc" ? "NPC seller" : "Seeded Store";

  if (stage === "receipt") {
    const unitPrice = receipt.unitPriceExact ?? receipt.unitPrice ?? receipt.finalUnitPrice;
    const fundingTotal = receipt.fundingReceipt?.targetCurrencyCode === receipt.currencyCode ? receipt.fundingReceipt?.targetAmount : undefined;
    const total = receipt.totalPriceExact ?? fundingTotal ?? receipt.totalPrice ?? receipt.finalTotalPrice;
    const remainingSellerQuantity = Number.isSafeInteger(receipt.remainingListedQuantity)
      ? receipt.remainingListedQuantity
      : receipt.remainingSellerQuantity;
    const refreshing = modal.refreshState === "refreshing";
    const replayed = receipt.replayed === true || receipt.alreadyCompleted === true;
    const statusLabel = replayed ? "ALREADY COMPLETED" : "PURCHASE COMPLETE";
    const receiptDetail = replayed ? "<p>This purchase was already completed. You weren’t charged again.</p>" : "";
    const refreshNotice = refreshing ? "Updating your purchase details…" : modal.refreshWarning;
    const refreshRetry = modal.refreshState === "pending" || refreshing
      ? `<button class="player-terminal-secondary-button" type="button" data-player-store-refresh-retry ${refreshing ? "disabled" : ""}>${icon("refresh")} ${refreshing ? "Refreshing details…" : "Refresh purchase details"}</button>`
      : "";
    return `<div class="player-terminal-modal-backdrop player-terminal-store-purchase-backdrop" data-player-modal-backdrop>
      <section class="player-terminal-modal player-terminal-connector-modal" role="dialog" aria-modal="true" aria-labelledby="storePurchaseModalTitle" aria-describedby="storePurchaseModalSummary" aria-busy="${refreshing ? "true" : "false"}">
        <header class="player-terminal-modal-head"><div><small>PURCHASE RECEIPT</small><h3 id="storePurchaseModalTitle">${escapeHtml(item.name || "Store purchase")}</h3></div><button class="player-terminal-icon-button" type="button" data-player-local-action="close-modal" aria-label="Close">${icon("close")}</button></header>
        <div class="player-terminal-modal-body">
          <div class="player-terminal-connector-status" id="storePurchaseModalSummary" aria-live="polite">${renderStatusPill(statusLabel, "green")}${receiptDetail}${refreshNotice ? `<p data-player-store-refresh-status="${refreshing ? "refreshing" : "pending"}">${escapeHtml(refreshNotice)}</p>` : ""}</div>
          <dl class="player-terminal-connector-meta">
            <div><dt>SELLER</dt><dd>${escapeHtml(sellerName)} · ${escapeHtml(sellerKind)}</dd></div>
            <div><dt>QUANTITY</dt><dd>${escapeHtml(receipt.quantity ?? "Unavailable")}</dd></div>
            <div><dt>UNIT PRICE</dt><dd>${escapeHtml(formatStoreMoney(unitPrice, receipt.currencyCode))}</dd></div>
            <div><dt>TOTAL PAID</dt><dd>${escapeHtml(formatStoreMoney(total, receipt.currencyCode))}</dd></div>
            <div><dt>COMPLETED</dt><dd>${storeCompletion(receipt.completedAtExact ?? receipt.completedAt)}</dd></div>
            ${Number.isSafeInteger(remainingSellerQuantity) ? `<div><dt>SELLER STOCK LEFT</dt><dd>${escapeHtml(remainingSellerQuantity)}</dd></div>` : ""}
          </dl>
          ${renderStoreFundingReceipt(receipt)}
          ${renderStoreSupportDetails([
            ["RECEIPT KEY", receipt.receiptKey],
            ["QUOTE KEY", receipt.quoteKey || quote.quoteKey],
            ["OFFER KEY", receipt.offerKey],
            ["INVENTORY TRANSACTION", receipt.inventoryTransactionKey],
            ["FUNDING RECEIPT", receipt.fundingReceipt?.receiptKey],
            ["BANK TRANSACTION", receipt.fundingReceipt?.bankTransactionKey],
            ["TARGET ACCOUNT", receipt.fundingReceipt?.targetAccountKey],
          ], receipt.fundingReceipt)}
        </div>
        <footer class="player-terminal-modal-footer">${refreshRetry}<button class="player-terminal-secondary-button" type="button" data-route="inventory" data-player-local-action="close-modal">${icon("inventory")} Open inventory</button><button class="player-terminal-primary-button" type="button" data-player-local-action="close-modal">Close receipt</button></footer>
      </section>
    </div>`;
  }

  if (stage === "review") {
    const processing = modal.processing === true;
    const unconfirmed = modal.settlementUnconfirmed;
    const sameRequest = unconfirmed === "same-request";
    const statusLabel = processing ? "CHECKING PURCHASE" : unconfirmed ? "PURCHASE NOT CONFIRMED" : modal.settlementDeclined ? "PURCHASE DECLINED" : "QUOTE READY";
    const reviewSummary = processing
      ? "Please wait while we check your purchase."
      : unconfirmed
        ? sameRequest
          ? "We couldn’t confirm your purchase. Retry the same purchase before placing another order."
          : "We couldn’t confirm your purchase. Check your balances and inventory before buying again."
        : modal.settlementDeclined
          ? modal.error
          : "Review your price, quantity, and payment before you buy. This quote doesn’t reserve stock. You haven’t been charged.";
    const confirmLabel = processing ? "Checking purchase…" : sameRequest ? "Retry same purchase" : "Confirm purchase";
    const currencyCode = quote.currencyCode;
    const fundingTotal = quote.fundingQuote?.targetCurrencyCode === currencyCode ? quote.fundingQuote?.targetAmount : undefined;
    const total = quote.totalPriceExact ?? fundingTotal ?? quote.totalPrice ?? quote.finalTotalPrice;
    return `<div class="player-terminal-modal-backdrop player-terminal-store-purchase-backdrop" data-player-modal-backdrop>
      <section class="player-terminal-modal player-terminal-connector-modal" role="dialog" aria-modal="true" aria-labelledby="storePurchaseModalTitle" aria-describedby="storePurchaseModalSummary" aria-busy="${processing ? "true" : "false"}" ${processing ? 'tabindex="-1"' : ""}>
        <header class="player-terminal-modal-head"><div><small>PURCHASE REVIEW</small><h3 id="storePurchaseModalTitle">Review ${escapeHtml(item.name || "purchase")}</h3></div><button class="player-terminal-icon-button" type="button" data-player-local-action="close-modal" aria-label="Close" ${processing ? "disabled" : ""}>${icon("close")}</button></header>
        <div class="player-terminal-modal-body">
          <div class="player-terminal-connector-status" aria-live="polite">${renderStatusPill(statusLabel, processing || unconfirmed || modal.settlementDeclined ? "amber" : "cyan")}<p id="storePurchaseModalSummary">${escapeHtml(reviewSummary)}</p></div>
          <dl class="player-terminal-connector-meta">
            <div><dt>ITEM</dt><dd>${escapeHtml(quote.itemName || item.name || "Store item")}</dd></div>
            <div><dt>SELLER</dt><dd>${escapeHtml(sellerName)} · ${escapeHtml(sellerKind)}</dd></div>
            <div><dt>QUANTITY</dt><dd>${escapeHtml(quote.quantity || modal.quantity || 1)}</dd></div>
            ${Number.isSafeInteger(quote.availableQuantityAtQuote) ? `<div><dt>SELLER STOCK AT QUOTE</dt><dd>${escapeHtml(quote.availableQuantityAtQuote)}</dd></div>` : ""}
            <div><dt>UNIT PRICE</dt><dd>${escapeHtml(formatStoreMoney(quote.unitPriceExact ?? quote.unitPrice ?? quote.finalUnitPrice, currencyCode))}</dd></div>
            <div><dt>FINAL TOTAL</dt><dd>${escapeHtml(formatStoreMoney(total, currencyCode))}</dd></div>
            <div><dt>QUOTE EXPIRES</dt><dd>${escapeHtml(quoteExpiry(quote.expiresAt))}</dd></div>
          </dl>
          ${renderStoreFundingQuote(quote)}
          ${modal.error && !modal.settlementDeclined ? `<p class="player-terminal-form-error" role="alert">${escapeHtml(modal.error)}</p>` : ""}
          ${processing ? "" : renderStoreSupportDetails([
            ["QUOTE KEY", quote.quoteKey],
            ["OFFER KEY", quote.offerKey],
            ["OFFER VERSION", Number.isSafeInteger(quote.offerVersion) ? quote.offerVersion : null],
            ["FUNDING QUOTE", quote.fundingQuote?.quoteKey],
            ["FIXING", quote.fundingQuote?.fixingKey],
            ["POLICY", quote.fundingQuote?.policyVersion],
          ], quote.fundingQuote)}
        </div>
        <footer class="player-terminal-modal-footer"><button class="player-terminal-secondary-button" type="button" data-player-store-edit ${processing || unconfirmed ? "disabled" : ""}>${icon("edit")} Change quantity</button>${unconfirmed === "no-retry" ? "" : `<button class="player-terminal-primary-button" type="button" data-player-store-confirm ${processing ? "disabled" : ""}>${icon("cart")} ${confirmLabel}</button>`}</footer>
      </section>
    </div>`;
  }

  return `<div class="player-terminal-modal-backdrop player-terminal-store-purchase-backdrop" data-player-modal-backdrop>
    <section class="player-terminal-modal player-terminal-connector-modal" role="dialog" aria-modal="true" aria-labelledby="storePurchaseModalTitle" aria-describedby="storePurchaseModalSummary">
      <header class="player-terminal-modal-head"><div><small>STORE PURCHASE</small><h3 id="storePurchaseModalTitle">${escapeHtml(item.name || "Review item")}</h3></div><button class="player-terminal-icon-button" type="button" data-player-local-action="close-modal" aria-label="Close">${icon("close")}</button></header>
      <div class="player-terminal-modal-body">
        <div class="player-terminal-connector-status" aria-live="polite">${renderStatusPill("GET A QUOTE", "amber")}<p id="storePurchaseModalSummary">Choose how many to buy and how you’ll pay. You’ll see the current price before you confirm.</p></div>
        <dl class="player-terminal-connector-meta">
          <div><dt>CATALOG ITEM</dt><dd>${escapeHtml(item.name || "Store item")}</dd></div>
          <div><dt>SELLER</dt><dd>${escapeHtml(sellerName)} · ${escapeHtml(sellerKind)}</dd></div>
          <div><dt>SELECTED UNIT PRICE</dt><dd>${escapeHtml(formatStoreMoney(offer.unitPrice, offer.currencyCode))}</dd></div>
          <div><dt>SELLER STOCK</dt><dd>${escapeHtml(offer.availableQuantity ?? item.stock ?? "Unavailable")}</dd></div>
          <div><dt>OWNED</dt><dd>${escapeHtml(item.owned ?? 0)}</dd></div>
        </dl>
        <label>QUANTITY<input data-player-store-quantity type="number" min="1" max="${escapeHtml(Math.max(1, Number(offer.availableQuantity ?? item.stock) || 1))}" step="1" inputmode="numeric" value="${escapeHtml(modal.quantity || 1)}" required /></label>
        ${renderStoreFundingAllocation(modal)}
        ${modal.error ? `<p class="player-terminal-form-error" role="alert">${escapeHtml(modal.error)}</p>` : ""}
      </div>
      <footer class="player-terminal-modal-footer"><button class="player-terminal-secondary-button" type="button" data-player-local-action="close-modal">Cancel</button><button class="player-terminal-primary-button" type="button" data-player-store-review ${modal.fundingReady === false || offer.purchasable === false ? "disabled" : ""}>${icon("cart")} Get quote</button></footer>
    </section>
  </div>`;
}


function storyAssetUrl(config, key) {
  const value = config?.storyMediaAssets?.[key];
  if (typeof value !== "string") return "";
  const clean = value.trim();
  return /^(?:\.\.?\/|\/)[A-Za-z0-9_./-]+$/.test(clean) ? clean : "";
}

function storyRestrictionLabel(restriction) {
  if (restriction === "expired") return "This briefing has expired.";
  if (restriction === "prerequisite_pending") return "This briefing’s requirements haven’t been met yet.";
  return "";
}

function renderStoryCutsceneModal(modal, config) {
  const delivery = modal.delivery || {};
  const content = delivery.content || {};
  const videoUrl = storyAssetUrl(config, content.videoAssetKey);
  const posterUrl = storyAssetUrl(config, content.posterAssetKey);
  const chapter = [
    Number.isSafeInteger(content.act) ? `ACT ${content.act}` : String(delivery.category || "story").toUpperCase(),
    Number.isSafeInteger(content.sequence) ? `SEQUENCE ${content.sequence}` : "",
  ].filter(Boolean).join(" · ");
  const media = videoUrl
    ? `<video class="player-story-cutscene-media" controls preload="metadata" playsinline aria-label="Story briefing video" ${posterUrl ? `poster="${escapeHtml(posterUrl)}"` : ""}><source src="${escapeHtml(videoUrl)}" /></video>`
    : `<div class="player-story-cutscene-fallback" aria-hidden="true">${icon("news")}</div>`;
  const restriction = storyRestrictionLabel(modal.restriction);
  const deadline = formatPlayerUtcDateTime(delivery.respondBy, { seconds: true });
  const close = delivery.requiresAcknowledgement || modal.checkResponse || restriction
    ? ""
    : `<button class="player-terminal-icon-button" type="button" data-player-story-action="dismissed" aria-label="Dismiss story briefing" ${modal.processing ? "disabled" : ""}>${icon("close")}</button>`;
  const action = delivery.requiresAcknowledgement ? "acknowledged" : "dismissed";
  const actionLabel = delivery.requiresAcknowledgement ? "Acknowledge and continue" : "Continue";
  const responseControl = modal.checkResponse ? "data-player-story-check-response" : `data-player-story-action="${action}"`;
  const responseLabel = modal.checkResponse
    ? (modal.processing ? "Checking status…" : "Check response status")
    : (modal.processing ? "Saving…" : actionLabel);
  const actions = `${!restriction || modal.checkResponse
    ? `<button class="player-terminal-primary-button" type="button" ${responseControl} ${modal.processing ? 'aria-disabled="true"' : 'tabindex="0"'}>${responseLabel}</button>` : ""}
    ${restriction ? `<button class="${modal.checkResponse ? "player-terminal-secondary-button" : "player-terminal-primary-button"}" type="button" data-player-story-continue ${modal.processing ? 'aria-disabled="true"' : ""}>Continue without responding</button>` : ""}`;
  return `<div class="player-terminal-modal-backdrop player-story-cutscene-backdrop" data-player-modal-backdrop>
    <section class="player-terminal-modal player-story-cutscene-modal" role="dialog" aria-modal="true" aria-labelledby="storyCutsceneTitle" aria-describedby="storyCutsceneSummary" aria-busy="${Boolean(modal.processing)}">
      <header class="player-terminal-modal-head"><div><small>${escapeHtml(chapter)}</small><h3 id="storyCutsceneTitle">${escapeHtml(delivery.title || "Story briefing")}</h3></div>${close}</header>
      <div class="player-terminal-modal-body" role="region" aria-label="Briefing content" tabindex="0">
        ${media}
        <p id="storyCutsceneSummary" class="player-story-cutscene-summary">${escapeHtml(delivery.summary || "A new story development is available.")}</p>
        ${deadline ? `<p class="player-story-cutscene-requirement">Response deadline <time datetime="${escapeHtml(delivery.respondBy)}">${escapeHtml(deadline)}</time></p>` : ""}
        ${restriction ? `<p class="player-story-cutscene-requirement" role="status">${restriction}</p>` : ""}
        ${delivery.requiresAcknowledgement && !restriction ? `<p class="player-story-cutscene-requirement">This briefing requires acknowledgement before you continue.</p>` : ""}
        ${modal.error ? `<p class="player-terminal-form-error" role="alert">${escapeHtml(modal.error)}</p>` : ""}
      </div>
      <footer class="player-terminal-modal-footer">${actions}</footer>
    </section>
  </div>`;
}

function inspectorTime(value, { prefix = "", unavailable = "Time unavailable" } = {}) {
  const label = formatPlayerUtcDateTime(value, { seconds: true });
  return label ? `${prefix}<time datetime="${escapeHtml(value)}">${escapeHtml(label)}</time>` : unavailable;
}

function renderNewsMarketInstrument(modal) {
  return `<div class="player-terminal-modal-backdrop player-terminal-news-inspector-backdrop" data-player-modal-backdrop>
    <section class="player-terminal-modal player-terminal-country-modal player-terminal-news-inspector" role="dialog" aria-modal="true" aria-labelledby="newsMarketInstrumentTitle">
      <header class="player-terminal-modal-head">
        <div><small>Market instrument</small><h3 id="newsMarketInstrumentTitle">${escapeHtml(modal.name)}</h3><p>${escapeHtml(modal.ticker)}${modal.sector ? ` · ${escapeHtml(modal.sector)}` : ""}</p></div>
        <button class="player-terminal-icon-button" type="button" data-player-local-action="close-modal" aria-label="Close">${icon("close")}</button>
      </header>
      <div class="player-terminal-modal-body">
        <div class="player-terminal-country-indicators">
          <span><small>Last reported price</small><strong>${escapeHtml(modal.price)}</strong></span>
          <span><small>Listing currency</small><strong>${escapeHtml(modal.currency || "Unavailable")}</strong></span>
        </div>
        <p>${inspectorTime(modal.generatedAt, { prefix: "Market snapshot checked at ", unavailable: "Market snapshot time unavailable." })}</p>
        <section aria-labelledby="newsInstrumentHistoryHeading">
          <h4 id="newsInstrumentHistoryHeading">Recent recorded prices</h4>
          ${modal.history.length ? `<ul class="player-terminal-news-instrument-history">${modal.history.map((point) =>
            `<li>${inspectorTime(point.time)}<strong>${escapeHtml(point.price)}</strong></li>`).join("")}</ul>`
            : `<p>${modal.historyUnavailable ? "Price history is unavailable here." : "No recorded prices were returned."}</p>`}
        </section>
      </div>
      <footer class="player-terminal-modal-footer"><button class="player-terminal-primary-button" type="button" data-player-local-action="close-modal">Close</button></footer>
    </section>
  </div>`;
}

function inspectorNumber(value, digits, unit) {
  return Number.isFinite(value) ? `${value.toFixed(digits)}${unit}` : "Unavailable";
}

function renderWorldMacroSnapshot(macro) {
  const snapshot = macro.snapshot;
  const reported = [
    ["GDP growth", snapshot?.growth, 2, "%"], ["Inflation", snapshot?.inflation, 2, "%"],
    ["Unemployment", snapshot?.unemployment, 2, "%"], ["Interest rate", snapshot?.baseRate, 2, "%"],
    ["Exchange rate index", snapshot?.exchangeRateIndex, 4, ""],
    ["Political stability index", snapshot?.politicalStabilityIndex, 4, ""],
    ["Market risk index", snapshot?.marketRiskIndex, 4, ""],
  ];
  if (Number.isFinite(snapshot?.index)) reported.push(["Real GDP index", snapshot.index, 4, ""]);
  const hasReadings = reported.some(([, value]) => Number.isFinite(value));
  const message = {
    checking: "Checking economy details…",
    retained: "Economy refresh couldn’t be confirmed. Showing the last recorded snapshot.",
    unavailable: "Economy details aren’t available here.",
  }[macro.status] || (hasReadings ? "" : "Current economy details are unavailable.");
  const time = hasReadings ? inspectorTime(snapshot.effectiveAt, {
    prefix: "Economy snapshot from ", unavailable: "Economy snapshot time unavailable.",
  }) : "";
  return `<section class="player-terminal-world-macro" aria-labelledby="worldCountryMacroTitle">
    <h4 id="worldCountryMacroTitle">Economy snapshot</h4>
    ${message ? `<p role="status">${escapeHtml(message)}</p>` : ""}
    ${time ? `<p>${time}</p>` : ""}
    ${macro.canRefresh ? `<button class="player-terminal-secondary-button" type="button" data-player-local-action="refresh-world-country"${macro.status === "checking" ? ' aria-disabled="true"' : ""}>Refresh economy</button>` : ""}
    ${hasReadings ? `<div class="player-terminal-country-indicators">${reported.map(([label, value, digits, unit]) =>
      `<span><small>${label}</small><strong>${escapeHtml(inspectorNumber(value, digits, unit))}</strong></span>`).join("")}</div>` : ""}
  </section>`;
}

export function renderModal(modal, config = {}) {
  if (!modal) return "";

  if (modal.type === "storePurchase") return renderStorePurchaseModal(modal);
  if (modal.type === "storyCutscene") return renderStoryCutsceneModal(modal, config);
  if (modal.type === "newsMarketInstrument") return renderNewsMarketInstrument(modal);
  if (modal.type === "inventoryInspection") return renderInventoryInspector(modal);

  if (modal.type === "connection") {
    const diagnostics = modal.developerDiagnostics === true && config.environment === "development";
    const payload = diagnostics ? JSON.stringify(modal.payload || {}, null, 2) : "";
    return `<div class="player-terminal-modal-backdrop" data-player-modal-backdrop>
      <section class="player-terminal-modal player-terminal-connector-modal" role="dialog" aria-modal="true" aria-labelledby="connectorModalTitle">
        <header class="player-terminal-modal-head"><div><small>ACTION UNAVAILABLE</small><h3 id="connectorModalTitle">This action is not connected yet</h3></div><button class="player-terminal-icon-button" type="button" data-player-local-action="close-modal" aria-label="Close">${icon("close")}</button></header>
        <div class="player-terminal-modal-body">
          <div class="player-terminal-connector-status">${renderStatusPill("NOT AVAILABLE", "amber")}<p>No transaction was completed. This feature will become available after the game service enables it.</p></div>
          ${diagnostics ? `<dl class="player-terminal-connector-meta"><div><dt>ENDPOINT KEY</dt><dd>${escapeHtml(modal.endpointKey)}</dd></div><div><dt>METHOD</dt><dd>${escapeHtml(modal.method)}</dd></div><div><dt>PATH</dt><dd><code>${escapeHtml(modal.path)}</code></dd></div></dl><div class="player-terminal-payload-preview"><small>DEVELOPMENT PAYLOAD</small><pre>${escapeHtml(payload)}</pre></div>` : ""}
        </div>
        <footer class="player-terminal-modal-footer"><button class="player-terminal-primary-button" type="button" data-player-local-action="close-modal">Acknowledge</button></footer>
      </section>
    </div>`;
  }

  if (modal.type === "country") {
    const country = modal.country;
    const relatedAssets = modal.relatedAssets || [];
    const relatedNews = modal.relatedNews || [];
    const relatedContracts = modal.relatedContracts || [];
    const relatedContext = modal.contextual === true;
    const relatedUnavailable = modal.relatedAvailability;
    const worldMacro = modal.worldMacro;
    const missingWorldSnapshot = Boolean(relatedUnavailable) && country.economy === null;
    const countrySummary = worldMacro ? "" : relatedContext
      ? inspectorTime(country.effectiveAt, { prefix: "Economy snapshot from ", unavailable: "Economy snapshot time unavailable." })
      : missingWorldSnapshot ? "Current economy details are unavailable." : `${escapeHtml(country.market)} economy · ${escapeHtml(country.condition)} · ${escapeHtml(country.risk)} risk`;
    return `<div class="player-terminal-modal-backdrop${relatedContext ? " player-terminal-news-inspector-backdrop" : ""}" data-player-modal-backdrop>
      <section class="player-terminal-modal player-terminal-country-modal${relatedContext ? " player-terminal-news-inspector" : ""}${worldMacro ? " player-terminal-world-country-inspector" : ""}" role="dialog" aria-modal="true" aria-labelledby="countryModalTitle">
        <header class="player-terminal-modal-head"><div><small>WORLD INTELLIGENCE</small><h3 id="countryModalTitle">${escapeHtml(country.name)}</h3></div><button class="player-terminal-icon-button" type="button" data-player-local-action="close-modal" aria-label="Close">${icon("close")}</button></header>
        <div class="player-terminal-modal-body">
          <div class="player-terminal-country-hero"><span class="is-${escapeHtml(country.tone)}">${icon("globe")}</span><div><small>CAPITAL</small><h4>${escapeHtml(country.capital)}</h4>${countrySummary ? `<p>${countrySummary}</p>` : ""}</div>${!worldMacro && !missingWorldSnapshot && Number.isFinite(country.index) ? renderStatusPill(`${country.index.toFixed(1)} INDEX`, country.tone) : ""}</div>
          ${worldMacro ? renderWorldMacroSnapshot(worldMacro) : missingWorldSnapshot ? "" : `<div class="player-terminal-country-indicators">
            <span><small>GROWTH</small><strong class="${Number.isFinite(country.growth) ? (country.growth >= 0 ? "is-good" : "is-bad") : ""}">${escapeHtml(Number.isFinite(country.growth) ? formatPercent(country.growth) : "Unavailable")}</strong></span>
            <span><small>INFLATION</small><strong>${escapeHtml(Number.isFinite(country.inflation) ? `${country.inflation.toFixed(1)}%` : "Unavailable")}</strong></span>
            <span><small>UNEMPLOYMENT</small><strong>${escapeHtml(inspectorNumber(country.unemployment, 1, "%"))}</strong></span>
            <span><small>BASE RATE</small><strong>${escapeHtml(inspectorNumber(country.baseRate, 2, "%"))}</strong></span>
            ${relatedContext
              ? `<span><small>Exchange rate index</small><strong>${escapeHtml(inspectorNumber(country.exchangeRateIndex, 4, ""))}</strong></span>`
              : `<span><small>CURRENCY</small><strong class="${Number.isFinite(country.currencyTrend) ? (country.currencyTrend >= 0 ? "is-good" : "is-bad") : ""}">${escapeHtml(Number.isFinite(country.currencyTrend) ? formatPercent(country.currencyTrend) : "Unavailable")}</strong></span>`}
            <span><small>STABILITY</small><strong>${escapeHtml(Number.isFinite(country.stability) ? `${country.stability}/100` : "Unavailable")}</strong></span>
          </div>`}
          ${relatedContext || worldMacro || missingWorldSnapshot ? "" : `<div class="player-terminal-country-intel-grid">
            <section><small>POLICY SIGNAL</small><p>${escapeHtml(country.policy)}</p></section>
            <section><small>KEY RESOURCES</small><div>${country.resources.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div></section>
            <section><small>MAJOR EXPORTS</small><div>${country.exports.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div></section>
            <section><small>TRADE PARTNERS</small><div>${country.tradePartners.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div></section>
          </div>`}
          <div class="player-terminal-country-related">
            <section><small>RELATED ASSETS</small><div>${relatedAssets.map((asset) => `<button type="button" data-player-market-link="${escapeHtml(asset.id)}">${icon("market")}<span>${escapeHtml(asset.symbol)}</span><b>${escapeHtml(asset.change > 0 ? "+" : "")}${escapeHtml(asset.change.toFixed(2))}%</b></button>`).join("") || (relatedContext || relatedUnavailable?.assets === false ? "<p>Related Market details are unavailable here.</p>" : "<p>No listed assets.</p>")}</div></section>
            <section><small>${relatedContext ? "Related bulletin" : "ACTIVE EVENTS"}</small><div>${relatedNews.map((item) => relatedContext ? `<p>${escapeHtml(item.title)}</p>` : `<button type="button" data-player-news-link="${escapeHtml(item.id)}">${icon("news")}<span>${escapeHtml(item.title)}</span></button>`).join("") || (relatedUnavailable?.news === false ? "<p>Related news is unavailable here.</p>" : "<p>No active country-specific events.</p>")}</div></section>
            <section><small>${relatedContext ? "Related contracts" : "ELIGIBLE CONTRACTS"}</small><div>${relatedContracts.map((item) => relatedContext ? `<p>${escapeHtml(item.title)} · ${escapeHtml(item.status)}</p>` : `<button type="button" data-route="contracts" data-player-local-action="close-modal">${icon("contracts")}<span>${escapeHtml(item.title)}</span><b>${escapeHtml(item.status)}</b></button>`).join("") || (relatedContext || relatedUnavailable?.contracts === false ? "<p>Related Contract details are unavailable here.</p>" : "<p>No current contracts.</p>")}</div></section>
          </div>
        </div>
        <footer class="player-terminal-modal-footer">${relatedContext || modal.canOpenNews === false ? "" : `<button class="player-terminal-secondary-button" type="button" data-route="news" data-player-local-action="close-modal">${icon("news")} Open intelligence</button>`}<button class="player-terminal-primary-button" type="button" data-player-local-action="close-modal">Close</button></footer>
      </section>
    </div>`;
  }

  return "";
}
