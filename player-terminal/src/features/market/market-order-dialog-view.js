import { bankingBalanceDecimal } from "../../api/banking-balance-values.js";
import { icon } from "../../components/icons.js";
import { renderStatusPill } from "../../components/ui.js";
import { escapeHtml, formatNumber } from "../../core/format.js";
import { formatBankingCurrency, formatFxCurrency, formatFxDecimal } from "../banking/fx-decimal-display.js";
import { marketShareQuantityLabel } from "./market-values.js";

function fundingLines(transaction) {
  if (Array.isArray(transaction.settlement?.funding?.lines)) return transaction.settlement.funding.lines;
  return Array.isArray(transaction.quote?.funding?.lines) ? transaction.quote.funding.lines : [];
}

function fundingPayments(lines, listingCode, exact) {
  const currencies = lines.map((line) => String(line.source_currency_code || "").toUpperCase());
  return lines.map((line, index) => {
    const sourceCurrency = currencies[index];
    const targetCurrency = String(line.target_currency_code || listingCode).toUpperCase();
    const accountKey = String(line.source_account_key || "").toLowerCase();
    const accountReference = /^bac_[0-9a-f]{32}$/u.test(accountKey) ? accountKey : "";
    const hasCurrency = /^[A-Z]{3}$/u.test(sourceCurrency);
    // These funding rows only come from Player Checking. A numbered payment
    // identifies a row without suggesting that it is a distinct account.
    let label = `Checking payment ${index + 1}`;
    if (hasCurrency && accountReference) {
      label = `${sourceCurrency} Checking`;
      if (currencies.indexOf(sourceCurrency) !== currencies.lastIndexOf(sourceCurrency)) {
        label += ` · payment ${index + 1}`;
      }
    }
    return {
      label, accountReference,
      sourceDebit: exact ? formatFxCurrency(line.source_debit, sourceCurrency, line.source_minor_unit) : formatBankingCurrency(line.source_debit, sourceCurrency),
      targetContribution: exact ? formatFxCurrency(line.target_contribution, targetCurrency, line.target_minor_unit) : formatBankingCurrency(line.target_contribution, targetCurrency),
      exchange: line.requires_fx ? `Exchange rate ${formatFxDecimal(bankingBalanceDecimal(line.customer_rate) ?? "")}` : "Same currency",
    };
  });
}

function renderFundingPayments(payments) {
  if (!payments.length) return "";
  return `<div class="player-terminal-connector-status"><strong>Payment breakdown</strong>
    ${payments.map(({ label, sourceDebit, targetContribution, exchange }) =>
      `<p><strong>${escapeHtml(label)}</strong> · ${escapeHtml(sourceDebit)} → ${escapeHtml(targetContribution)} · ${escapeHtml(exchange)}</p>`).join("")}
  </div>`;
}

function marketSupportDetails({
  accountKey, settlementKey, requestReference, quoteKey, priceTickIndex, payments = [],
} = {}) {
  const entries = [
    ["Quote reference", quoteKey],
    ["Price tick", Number.isSafeInteger(priceTickIndex) && priceTickIndex >= 0 ? `#${priceTickIndex}` : ""],
    ["Account reference", accountKey],
    ...payments.map(({ label, accountReference }) => [
      payments.length === 1 ? "Account reference" : `Account reference · ${label}`, accountReference,
    ]),
    ["Settlement reference", settlementKey],
    ["Request reference", requestReference],
  ].filter(([, value]) => value);
  if (!entries.length) return "";
  return `<details class="player-terminal-disclosure">
    <summary><span>${icon("document")}</span><strong>Support details</strong>${icon("chevronRight")}</summary>
    <dl class="player-terminal-connector-meta">
      ${entries.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}
    </dl>
  </details>`;
}

function marketTime(value, isoLabel) {
  const label = isoLabel(value);
  return label === "Unavailable" ? label : `<time datetime="${escapeHtml(value)}">${escapeHtml(label)}</time>`;
}

const expiredReview = "This buy quote expired. Close it to get a new quote.";
const expiredRetry = "This quote expired. Check your holdings and checking activity before placing another order.";

function expiredBuyButton(unconfirmed) {
  return `<button class="player-terminal-primary-button" type="button" data-player-market-order-confirm disabled>${unconfirmed ? "Retry unavailable" : "Expired"}</button>`;
}

export function expireBuyReview(modal, unconfirmed) {
  const button = modal.querySelector("[data-player-market-order-confirm]");
  const details = modal.querySelector("[data-player-market-order-details]");
  const status = details.querySelector(".player-terminal-connector-status");
  if (unconfirmed) {
    status.querySelector("[data-player-market-order-outcome]").textContent = expiredRetry;
  } else {
    status.innerHTML = `${renderStatusPill("Quote expired", "amber")}<p>${expiredReview}</p>`;
    modal.querySelector("footer [data-player-market-order-close]").textContent = "Close review";
  }
  if (button === document.activeElement) {
    details.scrollTop = 0;
    details.focus({ preventScroll: true });
  }
  // Replace only the retired action. Reconnecting must not restore a formerly enabled control.
  button.outerHTML = expiredBuyButton(unconfirmed);
}

export function renderMarketOrderDialogView(transaction, {
  listingCurrency, roundStock, orderLabel, isoLabel,
}) {
  const code = listingCurrency(transaction);
  const exact = transaction.exactBuy?.terms || transaction.exactSell?.terms;
  const money = (value, numeric) => exact ? formatFxCurrency(value, code, exact.minorUnit) : formatBankingCurrency(numeric, code);
  const unitPrice = (value, numeric) => exact ? formatFxCurrency(value, code, 0) : formatBankingCurrency(numeric, code);
  const shares = (value, numeric) => exact ? formatFxDecimal(value) : formatNumber(numeric, 4);
  const lines = fundingLines(transaction);
  const payments = fundingPayments(lines, code, exact);
  const unconfirmed = transaction.confirmation === "unconfirmed";
  const confirmationStatus = unconfirmed ? "Trade unconfirmed"
    : transaction.confirmation === "rejected" ? "Order declined" : "Confirmation required";
  const canConfirm = !transaction.confirmation || transaction.retrySameOrder;
  const expired = transaction.stage === "buy-quote" && canConfirm && Date.parse(transaction.quote?.expiresAt) <= Date.now();
  const closeLabel = transaction.confirmation || expired ? "Close review" : "Cancel";
  const message = expired && unconfirmed ? expiredRetry : transaction.error;
  const error = message
    ? `<p class="player-terminal-form-error" role="alert" tabindex="-1" data-player-market-order-outcome>${escapeHtml(message)}</p>`
    : "";

  if (transaction.stage === "buy-quote") {
    const quote = transaction.quote || {};
    const total = exact ? null : lines.reduce((sum, line) => sum + (Number(line.target_contribution) || 0), 0);
    const funded = exact ? null : total > 0 ? roundStock(total) : Number(quote.grossValue || 0);
    const remaining = exact ? null : roundStock(Math.max(Number(quote.grossValue || 0) - funded, 0));
    const guidance = expired ? expiredReview
      : "Check the price, payment from each account, and expiration before you buy.";
    const confirm = expired ? expiredBuyButton(unconfirmed)
      : `<button class="player-terminal-primary-button" type="button" data-player-market-order-confirm${canConfirm ? "" : " disabled"}>${icon("send")} ${unconfirmed && canConfirm ? "Retry same order" : "Confirm purchase"}</button>`;
    return `<div class="player-terminal-modal-backdrop" data-player-modal-backdrop>
      <section class="player-terminal-modal player-terminal-connector-modal player-terminal-market-order-dialog" data-player-market-order-dialog role="dialog" aria-modal="true" aria-labelledby="marketOrderModalTitle">
        <header class="player-terminal-modal-head"><div><small>Buy quote</small><h3 id="marketOrderModalTitle">${escapeHtml(orderLabel(transaction))}</h3></div><button class="player-terminal-icon-button" type="button" data-player-market-order-close aria-label="Close">${icon("close")}</button></header>
        <div class="player-terminal-modal-body" role="region" aria-label="Buy quote details" tabindex="0" data-player-market-order-details>
          <div class="player-terminal-connector-status"${transaction.confirmation ? "" : ' role="status"'}>${renderStatusPill(expired && !unconfirmed ? "Quote expired" : confirmationStatus, expired || transaction.confirmation ? "amber" : "cyan")}${error || (unconfirmed ? "" : `<p>${guidance}</p>`)}</div>
          <dl class="player-terminal-connector-meta">
            <div><dt>TRADE TOTAL</dt><dd>${escapeHtml(money(quote.grossValueDecimal, quote.grossValue))}</dd></div>
            <div><dt>PRICE PER SHARE</dt><dd>${escapeHtml(unitPrice(quote.quotedPriceDecimal, quote.quotedPrice))}</dd></div>
            <div><dt>QUANTITY</dt><dd>${escapeHtml(shares(quote.quantityDecimal, quote.quantity ?? transaction.quantity))}</dd></div>
            <div><dt>FUNDED</dt><dd>${escapeHtml(money(quote.funding?.target_amount, funded))}</dd></div>
            <div><dt>REMAINING</dt><dd>${escapeHtml(money("0", remaining))}</dd></div>
            <div><dt>EXPIRES</dt><dd>${marketTime(quote.expiresAt, isoLabel)}</dd></div>
          </dl>
          ${renderFundingPayments(payments)}${marketSupportDetails({
            quoteKey: quote.quoteKey, priceTickIndex: quote.priceTickIndex, payments, requestReference: transaction.requestReference,
          })}
        </div>
        <footer class="player-terminal-modal-footer"><button class="player-terminal-secondary-button" type="button" data-player-market-order-close>${closeLabel}</button>${confirm}</footer>
      </section>
    </div>`;
  }

  if (transaction.stage === "sell-review") {
    const destination = transaction.destinationAccount || {};
    const destinationCurrency = String(destination.currencyCode || code).toUpperCase();
    return `<div class="player-terminal-modal-backdrop" data-player-modal-backdrop>
      <section class="player-terminal-modal player-terminal-connector-modal player-terminal-market-order-dialog" data-player-market-order-dialog role="dialog" aria-modal="true" aria-labelledby="marketOrderModalTitle">
        <header class="player-terminal-modal-head"><div><small>Sale review</small><h3 id="marketOrderModalTitle">${escapeHtml(orderLabel(transaction))}</h3></div><button class="player-terminal-icon-button" type="button" data-player-market-order-close aria-label="Close">${icon("close")}</button></header>
        <div class="player-terminal-modal-body" role="region" aria-label="Sale review details" tabindex="0" data-player-market-order-details>
          <div class="player-terminal-connector-status">${renderStatusPill(confirmationStatus, transaction.confirmation ? "amber" : "cyan")}${error || (unconfirmed ? "" : `<p>Sale proceeds go to your ${escapeHtml(destinationCurrency)} checking account. This sale does not convert currencies. If the price changes, you’ll need to review the sale again.</p>`)}</div>
          <dl class="player-terminal-connector-meta">
            <div><dt>ESTIMATED PROCEEDS</dt><dd>${escapeHtml(money(exact?.grossDecimal, transaction.estimatedGross))}</dd></div>
            <div><dt>DESTINATION</dt><dd>${escapeHtml(destinationCurrency)} Checking</dd></div>
            <div><dt>QUANTITY</dt><dd>${escapeHtml(shares(String(transaction.quantity), transaction.quantity))}</dd></div>
            <div><dt>EXPECTED PRICE PER SHARE</dt><dd>${escapeHtml(unitPrice(exact?.priceDecimal, transaction.expectedPrice))}</dd></div>
          </dl>${marketSupportDetails({
            accountKey: destination.accountKey || transaction.payload?.destinationAccountKey,
            priceTickIndex: transaction.expectedTickIndex,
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
  const holding = marketShareQuantityLabel(settlement.holdingQuantityAfterDecimal ?? settlement.holdingQuantityAfter,
    shares(settlement.holdingQuantityAfterDecimal, settlement.holdingQuantityAfter));
  return `<div class="player-terminal-modal-backdrop" data-player-modal-backdrop>
    <section class="player-terminal-modal player-terminal-connector-modal player-terminal-market-order-dialog" data-player-market-order-dialog role="dialog" aria-modal="true" aria-labelledby="marketOrderModalTitle">
      <header class="player-terminal-modal-head"><div><small>Trade receipt</small><h3 id="marketOrderModalTitle">${escapeHtml(settlement.ticker || transaction.asset?.symbol || "Stock trade")}</h3></div><button class="player-terminal-icon-button" type="button" data-player-market-order-close aria-label="Close">${icon("close")}</button></header>
      <div class="player-terminal-modal-body" role="region" aria-label="Receipt details" tabindex="0" data-player-market-order-details>
        <div class="player-terminal-connector-status">${renderStatusPill(status, transaction.refreshWarning ? "amber" : "green")}<p>${escapeHtml(transaction.refreshWarning || (replayed ? "This is the receipt for your original order. No second trade was placed." : ""))}</p></div>
        <dl class="player-terminal-connector-meta">
          <div><dt>SIDE</dt><dd>${escapeHtml(transaction.side.toUpperCase())}</dd></div>
          <div><dt>QUANTITY</dt><dd>${escapeHtml(shares(settlement.quantityDecimal, settlement.quantity ?? transaction.quantity))}</dd></div>
          <div><dt>PRICE PER SHARE</dt><dd>${escapeHtml(unitPrice(settlement.executionPriceDecimal, settlement.executionPrice))}</dd></div>
          <div><dt>TRADE TOTAL</dt><dd>${escapeHtml(money(settlement.grossValueDecimal, settlement.grossValue))}</dd></div>
          <div><dt>RESULTING HOLDING</dt><dd>${escapeHtml(holding)}</dd></div>
          <div><dt>AVERAGE COST</dt><dd>${escapeHtml(unitPrice(settlement.averageCostAfterDecimal, settlement.averageCostAfter))}</dd></div>
          <div><dt>FILLED AT</dt><dd>${marketTime(settlement.filledAt, isoLabel)}</dd></div>
          ${isSell ? `<div><dt>DESTINATION</dt><dd>${escapeHtml(code)} Checking</dd></div>` : ""}
        </dl>${isSell ? marketSupportDetails({
          accountKey: settlement.destinationAccountKey, settlementKey: settlement.settlementTransactionKey,
          priceTickIndex: settlement.priceTickIndex,
        }) : `${renderFundingPayments(payments)}${marketSupportDetails({
          quoteKey: settlement.quoteKey || transaction.quote?.quoteKey, priceTickIndex: settlement.priceTickIndex, payments,
        })}`}
      </div>
      <footer class="player-terminal-modal-footer"><button class="player-terminal-secondary-button" type="button" data-route="portfolio">${icon("portfolio")} Open portfolio</button><button class="player-terminal-primary-button" type="button" data-player-market-order-close>Close receipt</button></footer>
    </section>
  </div>`;
}
