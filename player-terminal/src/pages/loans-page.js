import { renderLoanPrincipalProgress, renderLoanPaidMilestones } from "./loans-progress.js";
import { currentPaymentReceipt } from "../features/loans/payment-outcome.js";
import { loanHistoryTime, loanSupportDetails, loanMoney, renderLoanHistory, renderLoanForecast, forecastPayment, renderLoanForecastLink } from "./loans-history.js";
import { escapeHtml } from "../core/format.js";
import { icon } from "../components/icons.js";
import { renderEmptyState, renderMetric, renderStatusPill } from "../components/ui.js";

function repaymentDisclosure(loan) {
  const account = { checking: "Checking account", savings: "Savings account", business: "Business operating account" };
  const name = Object.hasOwn(account, loan.repaymentAccountType) ? account[loan.repaymentAccountType] : null;
  if (!name) return "Repayment account unavailable. Check which account is linked to this loan before paying.";
  const currency = loan.currencyCode ? ` in ${escapeHtml(loan.currencyCode)}` : " (currency unavailable)";
  return `Payments come from your ${name}${currency}. We check the available balance when you pay.`;
}

function paymentMetric({ paymentsMade, onTimeRate }) {
  const count = Number.isSafeInteger(paymentsMade) && paymentsMade >= 0 ? paymentsMade : null;
  const rate = Number.isFinite(onTimeRate) && onTimeRate >= 0 && onTimeRate <= 100 ? onTimeRate : null;
  return renderMetric({
    label: "On-time rate",
    value: count > 0 && rate !== null ? `${rate}%` : "Unavailable",
    meta: count === null ? "Payment count unavailable" :
      `${count} recent ${count === 1 ? "payment" : "payments"} posted`,
    tone: "green",
    iconName: "check",
  });
}

function loanTone(status) {
  const value = String(status || "").toLowerCase();
  if (value.includes("default") || value.includes("delinquent")) return "red";
  if (value.includes("restructur")) return "amber";
  return "green";
}

function repaymentAccountOptions(selected, businessKey) {
  if (selected?.borrowerType === "business") {
    return businessKey
      ? [{ value: `business:${businessKey}`, label: "Business operating account" }]
      : [];
  }
  return [
    { value: "checking", label: "Checking account" },
    { value: "savings", label: "Savings account" },
  ];
}

function forecastNextPayment(forecast, currency) {
  if (!forecast) return "Unavailable";
  const rows = forecast.facilities.filter((row) => row.currencyCode === currency || !row.currencyCode);
  if (rows.some((row) => row.state !== "available")) return "Unavailable";
  const next = rows.flatMap((row) => row.installments.slice(0, 1)).sort((a, b) => a.due.localeCompare(b.due));
  if (!next.length) return "None scheduled";
  const sum = next.filter((row) => row.due === next[0].due).reduce((value, row) => value + BigInt(row.amount.replace(".", "")), 0n);
  const digits = sum.toString().padStart(3, "0");
  return loanMoney(`${digits.slice(0, -2)}.${digits.slice(-2)}`, currency);
}

function currencyMetrics(projection, forecast) {
  const groups = projection?.complete === true ? projection.groups : [];
  if (!groups?.length) return ["Available credit", "Outstanding", "Next payment"].map((label) =>
    renderMetric({ label, value: "Unavailable", meta: projection?.complete ? "No currency obligations or offers" :
      projection ? "Currency totals incomplete" : "Currency totals unavailable", iconName: "banking" })).join("");
  return groups.map((group) => [
    renderMetric({ label: "Available credit", value: loanMoney(group.availableCredit, group.currencyCode), meta: "Across eligible offers", tone: "cyan", iconName: "banking" }),
    renderMetric({ label: "Active recorded debt", value: loanMoney(group.outstanding, group.currencyCode), meta: "Excludes defaulted facilities; see recorded debt", tone: "amber", iconName: "wallet" }),
    renderMetric({ label: "Next payment", value: forecastNextPayment(forecast, group.currencyCode),
      meta: "Recorded-balance estimate; excludes new interest", tone: "purple", iconName: "clock" }),
  ].join("")).join("");
}

function renderPaymentOutcome(data, payment) {
  if (!payment?.session || payment.session !== data.session) return "";
  const receipt = currentPaymentReceipt(data, payment);
  const reversed = receipt?.status === "reversed";
  const uncertain = !payment.paymentId && !payment.insufficientFunds;
  const amount = receipt?.amount && receipt.currencyCode ? loanMoney(receipt.amount, receipt.currencyCode) : "";
  const title = payment.insufficientFunds ? "Payment declined" : uncertain ? "Payment unconfirmed" : reversed ? "Payment reversed"
    : payment.replayed ? "Payment already recorded" : "Payment recorded";
  const messages = [];
  if (payment.insufficientFunds) messages.push("Your repayment account doesn’t have enough money for this payment. Check its available balance.");
  if (uncertain) messages.push("Check Payment history and your repayment account before making another payment.");
  if (payment.replayed) messages.push("No second payment was made.");
  if (reversed) messages.push("This payment no longer counts toward your loan.");
  if (payment.refreshFailed) messages.push("We couldn’t refresh all balances. Check Payment history before paying again.");
  else if (payment.paymentId && !receipt) messages.push("This receipt isn’t in the loaded payment history.");
  const attention = !payment.paymentId || reversed || payment.refreshFailed;
  return `<div data-player-loan-payment-outcome="${attention ? "attention" : "recorded"}" tabindex="-1"
      role="${!payment.paymentId ? "alert" : "status"}" aria-atomic="true">
    <div>${icon(attention ? "document" : "check")}<strong>${title}</strong>${amount ? `<span>${escapeHtml(amount)}</span>` : ""}</div>
    ${messages.length ? `<p>${messages.join(" ")}</p>` : ""}
    ${receipt ? '<button type="button" class="player-terminal-compact-button" data-view-loan-receipt>View receipt</button>' : ""}
  </div>`;
}

export function renderLoansPage(data, ui) {
  const loans = data.loans;
  const outcome = renderPaymentOutcome(data, ui?.loanPayment);
  function repaymentAmount(loan) {
    const pending = ui?.loanPayment;
    if (pending?.session && pending.session === data.session && pending.loanId === loan.id && pending.draft != null) {
      return pending.draft.toFixed(2);
    }
    return forecastPayment(loans.repaymentForecast, loan.id)?.amount
      ?? Math.min(Number(loan.nextPayment) || 0, Number(loan.balance) || 0);
  }
  if (loans.configured === false && !loans.activeLoans.length && !loans.offers.length && !loans.lifecycle) {
    return `<section class="player-terminal-page player-terminal-loans-page"><h2>Loans</h2>${outcome}${renderEmptyState({
      title: "Loans unavailable", detail: "We couldn’t load your offers or balances.", iconName: "banking",
    })}</section>`;
  }
  const selected = loans.offers.find((item) => item.id === ui.loanOfferId) || loans.offers[0] || null;
  const activeLoan = loans.activeLoans[0] || null;
  const businessKey = data.business?.configured ? String(data.business.company?.id || "") : "";
  const selectedNeedsBusiness = selected?.borrowerType === "business";
  const selectedCanApply = Boolean(selected) && (!selectedNeedsBusiness || Boolean(businessKey));
  const repaymentAccounts = repaymentAccountOptions(selected, businessKey);
  const repaymentOptions = repaymentAccounts.map((account, index) => `<option value="${escapeHtml(account.value)}"${index === 0 ? " selected" : ""}>${escapeHtml(account.label)}</option>`).join("");
  return `<section class="player-terminal-page player-terminal-loans-page">
    <div class="player-terminal-page-heading"><div><small>CREDIT CENTER</small><h2>Loans</h2><p>Compare offers, check your applications and manage repayments.</p></div><div class="player-terminal-heading-actions">${renderStatusPill(Number.isFinite(loans.creditScore) ? `SCORE ${loans.creditScore}` : "Score unavailable", loans.creditScore >= 700 ? "green" : "amber")}</div></div>

    <div class="player-terminal-loan-metrics">
      ${currencyMetrics(loans.currencyProjection, loans.repaymentForecast)}
      ${paymentMetric(loans)}
    </div>

    <div class="player-terminal-loans-layout">
      <section class="player-terminal-panel player-terminal-loan-offers">
        <header class="player-terminal-panel-header"><div><span>ELIGIBLE OFFERS</span><strong>${loans.offers.length} ${loans.offers.length === 1 ? "option" : "options"}</strong></div>${renderStatusPill("REVIEW REQUIRED", "amber")}</header>
        <div>${loans.offers.length ? loans.offers.map((offer) => `<button class="player-terminal-loan-offer${offer.id === selected?.id ? " active" : ""}" type="button" data-player-loan-offer="${escapeHtml(offer.id)}"><span>${icon(offer.icon)}</span><div><small>${escapeHtml(offer.purpose)}</small><strong>${escapeHtml(offer.name)}</strong><p>${escapeHtml(offer.description)}</p></div><dl><div><dt>LIMIT</dt><dd>${escapeHtml(loanMoney(offer.limit, offer.currencyCode))}</dd></div><div><dt>RATE</dt><dd>${escapeHtml(offer.apr.toFixed(2))}%</dd></div><div><dt>TERM</dt><dd>${escapeHtml(offer.termCycles)} cycles</dd></div></dl></button>`).join("") : renderEmptyState({ title: "No eligible offers", detail: "No loan offers are available to you right now.", iconName: "banking" })}</div>
      </section>

      <section class="player-terminal-panel player-terminal-loan-application">
        ${selected ? `<header class="player-terminal-panel-header"><div><span>APPLICATION</span><strong>${escapeHtml(selected.name)}</strong></div>${renderStatusPill(selected.risk, selected.risk === "Low" ? "green" : "amber")}</header>
        <div class="player-terminal-loan-review"><p>${escapeHtml(selected.disclosure || selected.description)}</p><dl><div><dt>MINIMUM</dt><dd>${escapeHtml(loanMoney(selected.minimumAmount, selected.currencyCode))}</dd></div><div><dt>MAXIMUM</dt><dd>${escapeHtml(loanMoney(selected.limit, selected.currencyCode))}</dd></div><div><dt>APR</dt><dd>${escapeHtml(selected.apr.toFixed(2))}%</dd></div><div><dt>ORIGINATION FEE</dt><dd>${escapeHtml(selected.fee.toFixed(2))}%</dd></div></dl>${selectedNeedsBusiness && !businessKey ? `<p class="player-terminal-inline-error" role="alert">Create or recover an active business before applying for this business facility.</p>` : ""}</div>
        <details class="player-terminal-disclosure"><summary><span>${icon("document")}</span><div><strong>Apply for this offer</strong><small>Your application needs approval before you receive the funds.</small></div>${icon("chevronRight")}</summary><form data-player-form="loan-apply" data-endpoint="loanApply" data-offer-id="${escapeHtml(selected.id)}">
          ${selectedNeedsBusiness && businessKey ? `<input name="businessKey" type="hidden" value="${escapeHtml(businessKey)}" />` : ""}
          <label>AMOUNT<input name="amount" type="number" min="${escapeHtml(selected.minimumAmount)}" max="${escapeHtml(selected.limit)}" step="0.01" required value="${escapeHtml(Math.min(selected.limit, Math.max(selected.minimumAmount, 5000)))}" /></label>
          <label>PURPOSE<select name="purpose"><option>Inventory purchase</option><option>Business expansion</option><option>Equipment investment</option><option>Working capital</option></select></label>
          <label>REPAYMENT ACCOUNT<select name="repaymentSource" required>${repaymentOptions}</select><small>If approved, your repayments will come from this account in the loan currency.</small></label>
          <button class="player-terminal-primary-button" type="submit" ${selectedCanApply && repaymentAccounts.length ? "" : "disabled"}>${icon("document")} Submit application</button>
        </form></details>` : renderEmptyState({ title: "Applications", detail: "You need an eligible offer to start an application.", iconName: "banking" })}
      </section>

      <section class="player-terminal-panel player-terminal-active-loans">
        ${outcome}
        ${activeLoan ? `<header class="player-terminal-panel-header"><div><span>ACTIVE FACILITIES</span><strong>${escapeHtml(activeLoan.name)}</strong></div>${renderStatusPill(activeLoan.status, loanTone(activeLoan.status))}</header>
        ${loans.activeLoans.map((loan) => `<article><div class="player-terminal-active-loan-head"><div><strong>${escapeHtml(loan.name)}</strong><span>${escapeHtml(loan.status)}</span></div><div><small>NEXT DUE</small><strong>${escapeHtml(forecastPayment(loans.repaymentForecast, loan.id) ? loanMoney(forecastPayment(loans.repaymentForecast, loan.id).amount, loan.currencyCode) : "Unavailable")}</strong><span>${loanHistoryTime(loan.nextDue, "Due", "Due date unavailable")}</span></div></div>${renderLoanPrincipalProgress(loan, loans.lifecycle)}${renderLoanForecastLink(loans.repaymentForecast, loan.id)}${loan.businessId ? `<p>Business ${escapeHtml(loan.businessId)}</p>` : ""}<details class="player-terminal-disclosure"><summary><span>${icon("send")}</span><div><strong>Make a payment</strong><small>Recorded-balance estimate: ${escapeHtml(forecastPayment(loans.repaymentForecast, loan.id) ? loanMoney(forecastPayment(loans.repaymentForecast, loan.id).amount, loan.currencyCode) : "Unavailable")}</small></div>${icon("chevronRight")}</summary><p data-player-loan-repayment-account>${repaymentDisclosure(loan)}</p><form data-player-form="loan-repay" data-endpoint="loanRepay" data-loan-id="${escapeHtml(loan.id)}"><label>PAYMENT AMOUNT<input name="amount" type="number" min="0.01" max="${escapeHtml(loan.balance)}" step="0.01" value="${escapeHtml(repaymentAmount(loan))}" required /></label><button class="player-terminal-secondary-button" type="submit">${icon("send")} Make payment</button></form></details>${loanSupportDetails("Loan reference", loan.id)}</article>`).join("")}` : renderEmptyState({ title: "No active loans", detail: "You have no active loans to repay.", iconName: "wallet" })}
      </section>

      ${renderLoanPaidMilestones(loans.lifecycle)}
      ${renderLoanForecast(loans.repaymentForecast, loans.schedule, loans.lifecycle)}
      ${renderLoanHistory(loans.lifecycle)}
    </div>
  </section>`;
}
