import { createElement } from "../../components/dom.js";
import { button, displayAmount, displayLedgerAmount, titleCase } from "./BankingViewHelpers.js";

function correctionCard(record) {
  const account = record.currencyCode && `${record.currencyCode} ${titleCase(record.accountType)}`;
  const amount = record.amountDecimal
    ? displayLedgerAmount(record).text
    : record.amount === undefined ? "" : displayAmount(record.amount, record.currencyCode, { signed: true });
  const confirmed = record.status === "confirmed";
  const checking = record.status === "checking";
  const waiting = record.status === "submitting" || checking;
  const status = confirmed ? "Correction confirmed" : checking ? "Checking correction status"
    : waiting ? "Waiting for confirmation" : "Correction unconfirmed";
  return createElement("article", {
    className: "admin-banking-route__correction-card",
    dataset: { bankingCorrectionSlot: record.slot, status: record.status },
    children: [
      createElement("h3", { attrs: { tabindex: "-1" }, text: status }),
      record.playerName && account ? createElement("p", { text: [record.playerName, account, amount].filter(Boolean).join(" · ") }) : null,
      record.reason ? createElement("p", { text: record.reason }) : null,
      confirmed && record.postedAt ? createElement("p", {
        children: ["Posted ", createElement("time", {
          attrs: { datetime: record.postedAt },
          text: `${record.postedAt.slice(0, 10)} ${record.postedAt.slice(11, -1)} UTC`,
        })],
      }) : null,
      record.restored && !confirmed && !waiting ? createElement("p", {
        text: account
          ? "This correction may already be recorded. Check its status before making another correction to this account."
          : "The original account is unavailable. Refresh Banking to look for it again.",
      }) : null,
      !record.restored && !confirmed && !waiting ? createElement("p", {
        text: record.onRetry
          ? "This correction may already be recorded. Retry sends the original amount and reason."
          : "Refresh Banking to check whether this account is available to retry.",
      }) : null,
      record.message && !confirmed && !waiting ? createElement("p", { text: record.message }) : null,
      record.onRetry ? button({ label: "Retry original correction", icon: "refresh", onClick: record.onRetry }) : null,
      record.onCheck ? button({ label: "Check correction status", icon: "refresh", onClick: record.onCheck }) : null,
      record.onDismiss ? button({ label: "Dismiss receipt", quiet: true, onClick: record.onDismiss }) : null,
    ],
  });
}

export function correctionStatus(records) {
  return createElement("section", {
    className: "admin-banking-route__corrections",
    attrs: { "aria-label": "Balance correction status" },
    children: records.map(correctionCard),
  });
}
