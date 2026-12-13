import { icon } from "../../components/icons.js";
import { renderStatusPill } from "../../components/ui.js";
import { escapeHtml, formatNumber } from "../../core/format.js";
import { formatBankingCurrency } from "../banking/fx-decimal-display.js";

function marketSupportDetails({ accountKey, settlementKey, requestReference } = {}) {
  if (!accountKey && !settlementKey && !requestReference) return "";
  return `<details class="player-terminal-disclosure">
    <summary><span>${icon("document")}</span><strong>Support details</strong>${icon("chevronRight")}</summary>
    <dl class="player-terminal-connector-meta">
      ${accountKey ? `<div><dt>Account reference</dt><dd>${escapeHtml(accountKey)}</dd></div>` : ""}
      ${settlementKey ? `<div><dt>Settlement reference</dt><dd>${escapeHtml(settlementKey)}</dd></div>` : ""}
      ${requestReference ? `<div><dt>Request reference</dt><dd>${escapeHtml(requestReference)}</dd></div>` : ""}
    </dl>
  </details>`;
}

export function renderMarketOrderDialogView(transaction, {
  listingCurrency, authoritativeFundingTotal, roundStock, orderLabel, isoLabel, publicFundingLines,
}) {
  const code = listingCurrency(transaction);
  const unconfirmed = transaction.confirmation === "unconfirmed";
  const confirmationStatus = unconfirmed ? "Trade unconfirmed"
    : transaction.confirmation === "rejected" ? "Order declined" : "Confirmation required";
  const canConfirm = !transaction.confirmation || transaction.retrySameOrder;
  const closeLabel = unconfirmed ? "Close review" : "Cancel";
  const error = transaction.error
    ? `<p class="player-terminal-form-error" role="alert" tabindex="-1" data-player-market-order-outcome>${escapeHtml(transaction.error)}</p>`
    : "";

  if (transaction.stage === "buy-quote") {
    const quote = transaction.quote || {};
    const funded = authoritativeFundingTotal(transaction);
    const remaining = roundStock(Math.max(Number(quote.grossValue || 0) - funded, 0));
    const expired = Number.isFinite(Date.parse(quote.expiresAt)) && Date.parse(quote.expiresAt) <= Date.now();
    const guidance = expired ? "This buy quote expired. Close it to get a new quote."
      : "Check the price, payment from each account, and expiration before you buy.";
    return `<div class="player-terminal-modal-backdrop" data-player-modal-backdrop>
      <section class="player-terminal-modal player-terminal-connector-modal player-terminal-market-order-dialog" data-player-market-order-dialog role="dialog" aria-modal="true" aria-labelledby="marketOrderModalTitle">
        <header class="player-terminal-modal-head"><div><small>Buy quote</small><h3 id="marketOrderModalTitle">${escapeHtml(orderLabel(transaction))}</h3></div><button class="player-terminal-icon-button" type="button" data-player-market-order-close aria-label="Close">${icon("close")}</button></header>
        <div class="player-terminal-modal-body" role="region" aria-label="Buy quote details" tabindex="0">
          <div class="player-terminal-connector-status">${renderStatusPill(expired && !unconfirmed ? "Quote expired" : confirmationStatus, expired || transaction.confirmation ? "amber" : "cyan")}${error || (unconfirmed ? "" : `<p>${guidance}</p>`)}</div>
          <dl class="player-terminal-connector-meta">
            <div><dt>QUOTE REFERENCE</dt><dd>${escapeHtml(quote.quoteKey || "")}</dd></div>
            <div><dt>QUANTITY</dt><dd>${escapeHtml(formatNumber(quote.quantity ?? transaction.quantity))}</dd></div>
            <div><dt>PRICE PER SHARE</dt><dd>${escapeHtml(formatBankingCurrency(quote.quotedPrice, code))}</dd></div>
            <div><dt>TRADE TOTAL</dt><dd>${escapeHtml(formatBankingCurrency(quote.grossValue, code))}</dd></div>
            <div><dt>FUNDED</dt><dd>${escapeHtml(formatBankingCurrency(funded, code))}</dd></div>
            <div><dt>REMAINING</dt><dd>${escapeHtml(formatBankingCurrency(remaining, code))}</dd></div>
            <div><dt>PRICE TICK</dt><dd>#${escapeHtml(String(quote.priceTickIndex ?? transaction.expectedTickIndex ?? 0))}</dd></div>
            <div><dt>EXPIRES</dt><dd>${escapeHtml(isoLabel(quote.expiresAt))}</dd></div>
          </dl>
          ${publicFundingLines(transaction)}${marketSupportDetails({ requestReference: transaction.requestReference })}
        </div>
        <footer class="player-terminal-modal-footer"><button class="player-terminal-secondary-button" type="button" data-player-market-order-close>${closeLabel}</button><button class="player-terminal-primary-button" type="button" data-player-market-order-confirm${expired || !canConfirm ? " disabled" : ""}>${icon("send")} ${unconfirmed && !expired && canConfirm ? "Retry same order" : "Confirm purchase"}</button></footer>
      </section>
    </div>`;
  }

  if (transaction.stage === "sell-review") {
    const destination = transaction.destinationAccount || {};
    const destinationCurrency = String(destination.currencyCode || code).toUpperCase();
    return `<div class="player-terminal-modal-backdrop" data-player-modal-backdrop>
      <section class="player-terminal-modal player-terminal-connector-modal player-terminal-market-order-dialog" data-player-market-order-dialog role="dialog" aria-modal="true" aria-labelledby="marketOrderModalTitle">
        <header class="player-terminal-modal-head"><div><small>Sale review</small><h3 id="marketOrderModalTitle">${escapeHtml(orderLabel(transaction))}</h3></div><button class="player-terminal-icon-button" type="button" data-player-market-order-close aria-label="Close">${icon("close")}</button></header>
        <div class="player-terminal-modal-body" role="region" aria-label="Sale review details" tabindex="0">
          <div class="player-terminal-connector-status">${renderStatusPill(confirmationStatus, transaction.confirmation ? "amber" : "cyan")}${error || (unconfirmed ? "" : `<p>Your sale pays into a ${escapeHtml(code)} checking account. The proceeds stay in that currency. If the price changes, you’ll need to review the sale again.</p>`)}</div>
          <dl class="player-terminal-connector-meta">
            <div><dt>QUANTITY</dt><dd>${escapeHtml(formatNumber(transaction.quantity))}</dd></div>
            <div><dt>EXPECTED PRICE PER SHARE</dt><dd>${escapeHtml(formatBankingCurrency(transaction.expectedPrice, code))}</dd></div>
            <div><dt>ESTIMATED PROCEEDS</dt><dd>${escapeHtml(formatBankingCurrency(transaction.estimatedGross, code))}</dd></div>
            <div><dt>PRICE TICK</dt><dd>#${escapeHtml(String(transaction.expectedTickIndex))}</dd></div>
            <div><dt>DESTINATION</dt><dd>${escapeHtml(destinationCurrency)} Checking</dd></div>
            <div><dt>DESTINATION CURRENCY</dt><dd>${escapeHtml(destinationCurrency)}</dd></div>
          </dl>${marketSupportDetails({
            accountKey: destination.accountKey || transaction.payload?.destinationAccountKey,
            requestReference: transaction.requestReference,
          })}
        </div>
        <footer class="player-terminal-modal-footer"><button class="player-terminal-secondary-button" type="button" data-player-market-order-close>${closeLabel}</button><button class="player-terminal-primary-button" type="button" data-player-market-order-confirm${canConfirm ? "" : " disabled"}>${icon("send")} ${unconfirmed && canConfirm ? "Retry same order" : "Confirm sale"}</button></footer>
      </section>
    </div>`;
  }

  const settlement = transaction.settlement || {};
  const isSell = transaction.side === "sell";
  const replayed = settlement.alreadyCompleted === true;
  const status = replayed ? "Order already completed" : "Trade complete";
  return `<div class="player-terminal-modal-backdrop" data-player-modal-backdrop>
    <section class="player-terminal-modal player-terminal-connector-modal player-terminal-market-order-dialog" data-player-market-order-dialog role="dialog" aria-modal="true" aria-labelledby="marketOrderModalTitle">
      <header class="player-terminal-modal-head"><div><small>Trade receipt</small><h3 id="marketOrderModalTitle">${escapeHtml(settlement.ticker || transaction.asset?.symbol || "Stock trade")}</h3></div><button class="player-terminal-icon-button" type="button" data-player-market-order-close aria-label="Close">${icon("close")}</button></header>
      <div class="player-terminal-modal-body" role="region" aria-label="Receipt details" tabindex="0">
        <div class="player-terminal-connector-status">${renderStatusPill(status, transaction.refreshWarning ? "amber" : "green")}<p>${escapeHtml(transaction.refreshWarning || (replayed ? "This is the receipt for your original order. No second trade was placed." : ""))}</p></div>
        <dl class="player-terminal-connector-meta">
          <div><dt>SIDE</dt><dd>${escapeHtml(transaction.side.toUpperCase())}</dd></div>
          <div><dt>QUANTITY</dt><dd>${escapeHtml(formatNumber(settlement.quantity ?? transaction.quantity))}</dd></div>
          <div><dt>PRICE PER SHARE</dt><dd>${escapeHtml(formatBankingCurrency(settlement.executionPrice, code))}</dd></div>
          <div><dt>TRADE TOTAL</dt><dd>${escapeHtml(formatBankingCurrency(settlement.grossValue, code))}</dd></div>
          <div><dt>PRICE TICK</dt><dd>#${escapeHtml(String(settlement.priceTickIndex ?? 0))}</dd></div>
          <div><dt>RESULTING HOLDING</dt><dd>${escapeHtml(formatNumber(settlement.holdingQuantityAfter))} shares</dd></div>
          <div><dt>AVERAGE COST</dt><dd>${escapeHtml(formatBankingCurrency(settlement.averageCostAfter, code))}</dd></div>
          <div><dt>FILLED AT</dt><dd>${escapeHtml(isoLabel(settlement.filledAt))}</dd></div>
          ${isSell ? `<div><dt>DESTINATION</dt><dd>${escapeHtml(code)} Checking</dd></div>` : `<div><dt>QUOTE REFERENCE</dt><dd>${escapeHtml(settlement.quoteKey || transaction.quote?.quoteKey || "")}</dd></div>`}
        </dl>${isSell ? marketSupportDetails({
          accountKey: settlement.destinationAccountKey, settlementKey: settlement.settlementTransactionKey,
        }) : publicFundingLines(transaction)}
      </div>
      <footer class="player-terminal-modal-footer"><button class="player-terminal-secondary-button" type="button" data-route="portfolio">${icon("portfolio")} Open portfolio</button><button class="player-terminal-primary-button" type="button" data-player-market-order-close>Close receipt</button></footer>
    </section>
  </div>`;
}
