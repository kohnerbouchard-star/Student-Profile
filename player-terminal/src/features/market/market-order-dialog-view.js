import { bankingBalanceDecimal } from "../../api/banking-balance-values.js";
import { icon } from "../../components/icons.js";
import { renderStatusPill } from "../../components/ui.js";
import { escapeHtml, formatNumber } from "../../core/format.js";
import { formatBankingCurrency, formatFxDecimal } from "../banking/fx-decimal-display.js";

function fundingLines(transaction) {
  if (Array.isArray(transaction.settlement?.funding?.lines)) return transaction.settlement.funding.lines;
  return Array.isArray(transaction.quote?.funding?.lines) ? transaction.quote.funding.lines : [];
}

function fundingPayments(lines, listingCode) {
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
      sourceDebit: formatBankingCurrency(line.source_debit, sourceCurrency),
      targetContribution: formatBankingCurrency(line.target_contribution, targetCurrency),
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

function renderReviewPayments(payments) {
  if (!payments.length) return "";
  return `<section class="player-terminal-market-review-payments" aria-labelledby="marketReviewPaymentTitle">
    <h4 id="marketReviewPaymentTitle" tabindex="-1" data-player-market-payment-heading>Payment breakdown</h4>
    ${payments.map(({ label, sourceDebit, targetContribution, exchange }) =>
      `<div class="player-terminal-market-review-payment"><strong>${escapeHtml(label)}</strong>
        <dl>
          <div><dt>From this account</dt><dd>${escapeHtml(sourceDebit)}</dd></div>
          <div><dt>Toward the order</dt><dd>${escapeHtml(targetContribution)}</dd></div>
        </dl><p>${escapeHtml(exchange)}</p>
      </div>`).join("")}
  </section>`;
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

export function renderMarketOrderDialogView(transaction, {
  listingCurrency, roundStock, orderLabel, isoLabel,
}) {
  const code = listingCurrency(transaction);
  const lines = fundingLines(transaction);
  const payments = fundingPayments(lines, code);
  const unconfirmed = transaction.confirmation === "unconfirmed";
  const confirmationStatus = unconfirmed ? "Trade unconfirmed"
    : transaction.confirmation === "rejected" ? "Order declined" : "Confirmation required";
  const canConfirm = !transaction.confirmation || transaction.retrySameOrder;
  const closeLabel = unconfirmed ? "Close review" : "Cancel";
  const connectionStatus = '<p class="player-terminal-market-connection-status" data-player-market-connection-status role="status"></p>';
  const error = transaction.error
    ? `<p class="player-terminal-form-error" role="alert" tabindex="-1" data-player-market-order-outcome>${escapeHtml(transaction.error)}</p>`
    : "";

  if (transaction.stage === "buy-quote") {
    const quote = transaction.quote || {};
    const contributions = lines.map((line) => bankingBalanceDecimal(line.target_contribution));
    const funded = contributions.length && contributions.every((amount) => amount !== null)
      ? roundStock(contributions.reduce((sum, amount) => sum + Number(amount), 0)) : null;
    const gross = bankingBalanceDecimal(quote.grossValue);
    const remaining = funded !== null && gross !== null
      ? roundStock(Math.max(Number(gross) - funded, 0)) : null;
    const expired = Number.isFinite(Date.parse(quote.expiresAt)) && Date.parse(quote.expiresAt) <= Date.now();
    const guidance = expired ? "This buy quote expired. Close it to get a new quote."
      : "Check the price, payment from each account, and expiration before you buy.";
    return `<div class="player-terminal-modal-backdrop player-terminal-market-review-backdrop" data-player-modal-backdrop>
      <section class="player-terminal-modal player-terminal-connector-modal player-terminal-market-order-dialog" data-player-market-order-dialog data-player-market-review role="dialog" aria-modal="true" aria-labelledby="marketOrderModalTitle">
        <header class="player-terminal-modal-head"><div><small>Buy quote</small><h3 id="marketOrderModalTitle">${escapeHtml(orderLabel(transaction))}</h3>${connectionStatus}</div><button class="player-terminal-icon-button" type="button" data-player-market-order-close aria-label="Close">${icon("close")}</button></header>
        <div class="player-terminal-modal-body" role="region" aria-label="Buy quote details" tabindex="0" data-player-market-order-details>
          <div class="player-terminal-connector-status" data-player-market-quote-status role="status" aria-label="Buy quote status">${renderStatusPill(expired && !unconfirmed ? "Quote expired" : confirmationStatus, expired || transaction.confirmation ? "amber" : "cyan")}${error || (unconfirmed ? "" : `<p>${guidance}</p>`)}</div>
          ${payments.length ? '<button class="player-terminal-secondary-button" type="button" data-player-market-review-payments>Review payment breakdown</button>' : ""}
          <dl class="player-terminal-connector-meta">
            <div><dt>QUANTITY</dt><dd>${escapeHtml(formatNumber(quote.quantity ?? transaction.quantity))}</dd></div>
            <div><dt>PRICE PER SHARE</dt><dd>${escapeHtml(formatBankingCurrency(quote.quotedPrice, code))}</dd></div>
            <div><dt>TRADE TOTAL</dt><dd>${escapeHtml(formatBankingCurrency(quote.grossValue, code))}</dd></div>
            <div><dt>FUNDED</dt><dd>${escapeHtml(formatBankingCurrency(funded, code))}</dd></div>
            <div><dt>REMAINING</dt><dd>${escapeHtml(formatBankingCurrency(remaining, code))}</dd></div>
            <div><dt>EXPIRES</dt><dd>${marketTime(quote.expiresAt, isoLabel)}</dd></div>
          </dl>
          ${renderReviewPayments(payments)}${marketSupportDetails({
            quoteKey: quote.quoteKey, priceTickIndex: quote.priceTickIndex, payments, requestReference: transaction.requestReference,
          })}
        </div>
        <footer class="player-terminal-modal-footer"><button class="player-terminal-secondary-button" type="button" data-player-market-order-close>${closeLabel}</button><button class="player-terminal-primary-button" type="button" data-player-market-order-confirm${expired || !canConfirm ? " disabled" : ""}>${unconfirmed && !expired && canConfirm ? "Retry same order" : "Confirm purchase"}</button></footer>
      </section>
    </div>`;
  }

  if (transaction.stage === "sell-review") {
    const destination = transaction.destinationAccount || {};
    const destinationCurrency = String(destination.currencyCode || code).toUpperCase();
    return `<div class="player-terminal-modal-backdrop player-terminal-market-review-backdrop" data-player-modal-backdrop>
      <section class="player-terminal-modal player-terminal-connector-modal player-terminal-market-order-dialog" data-player-market-order-dialog data-player-market-review role="dialog" aria-modal="true" aria-labelledby="marketOrderModalTitle">
        <header class="player-terminal-modal-head"><div><small>Sale review</small><h3 id="marketOrderModalTitle">${escapeHtml(orderLabel(transaction))}</h3>${connectionStatus}</div><button class="player-terminal-icon-button" type="button" data-player-market-order-close aria-label="Close">${icon("close")}</button></header>
        <div class="player-terminal-modal-body" role="region" aria-label="Sale review details" tabindex="0" data-player-market-order-details>
          <div class="player-terminal-connector-status">${renderStatusPill(confirmationStatus, transaction.confirmation ? "amber" : "cyan")}${error || (unconfirmed ? "" : `<p>Your sale pays into a ${escapeHtml(code)} checking account. The proceeds stay in that currency. If the price changes, you’ll need to review the sale again.</p>`)}</div>
          <dl class="player-terminal-connector-meta">
            <div><dt>QUANTITY</dt><dd>${escapeHtml(formatNumber(transaction.quantity))}</dd></div>
            <div><dt>EXPECTED PRICE PER SHARE</dt><dd>${escapeHtml(formatBankingCurrency(transaction.expectedPrice, code))}</dd></div>
            <div><dt>ESTIMATED PROCEEDS</dt><dd>${escapeHtml(formatBankingCurrency(transaction.estimatedGross, code))}</dd></div>
            <div><dt>DESTINATION</dt><dd>${escapeHtml(destinationCurrency)} Checking</dd></div>
            <div><dt>DESTINATION CURRENCY</dt><dd>${escapeHtml(destinationCurrency)}</dd></div>
          </dl>${marketSupportDetails({
            accountKey: destination.accountKey || transaction.payload?.destinationAccountKey,
            priceTickIndex: transaction.expectedTickIndex,
            requestReference: transaction.requestReference,
          })}
        </div>
        <footer class="player-terminal-modal-footer"><button class="player-terminal-secondary-button" type="button" data-player-market-order-close>${closeLabel}</button><button class="player-terminal-primary-button" type="button" data-player-market-order-confirm${canConfirm ? "" : " disabled"}>${unconfirmed && canConfirm ? "Retry same order" : "Confirm sale"}</button></footer>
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
      <div class="player-terminal-modal-body" role="region" aria-label="Receipt details" tabindex="0" data-player-market-order-details>
        <div class="player-terminal-connector-status">${renderStatusPill(status, transaction.refreshWarning ? "amber" : "green")}<p>${escapeHtml(transaction.refreshWarning || (replayed ? "This is the receipt for your original order. No second trade was placed." : ""))}</p></div>
        <dl class="player-terminal-connector-meta">
          <div><dt>SIDE</dt><dd>${escapeHtml(transaction.side.toUpperCase())}</dd></div>
          <div><dt>QUANTITY</dt><dd>${escapeHtml(formatNumber(settlement.quantity ?? transaction.quantity))}</dd></div>
          <div><dt>PRICE PER SHARE</dt><dd>${escapeHtml(formatBankingCurrency(settlement.executionPrice, code))}</dd></div>
          <div><dt>TRADE TOTAL</dt><dd>${escapeHtml(formatBankingCurrency(settlement.grossValue, code))}</dd></div>
          <div><dt>RESULTING HOLDING</dt><dd>${escapeHtml(formatNumber(settlement.holdingQuantityAfter))} shares</dd></div>
          <div><dt>AVERAGE COST</dt><dd>${escapeHtml(formatBankingCurrency(settlement.averageCostAfter, code))}</dd></div>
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
