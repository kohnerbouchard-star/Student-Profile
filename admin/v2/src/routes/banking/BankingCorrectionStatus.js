import { createElement } from "../../components/dom.js";
import { button, displayAmount, titleCase } from "./BankingViewHelpers.js";

function correctionCard(record) {
  const account = `${record.currencyCode} ${titleCase(record.accountType)}`;
  const confirmed = record.status === "confirmed";
  const waiting = record.status === "submitting";
  const status = confirmed ? "Correction confirmed" : waiting ? "Waiting for confirmation" : "Correction unconfirmed";
  return createElement("article", {
    className: "admin-banking-route__correction-card",
    dataset: { bankingCorrectionSlot: record.slot, status: record.status },
    children: [
      createElement("h3", { attrs: { tabindex: "-1" }, text: status }),
      createElement("p", { text: `${record.playerName} · ${account} · ${displayAmount(record.amount, record.currencyCode, { signed: true })}` }),
      createElement("p", { text: record.reason }),
      confirmed && record.postedAt ? createElement("p", {
        children: ["Posted ", createElement("time", {
          attrs: { datetime: record.postedAt },
          text: `${record.postedAt.slice(0, 10)} ${record.postedAt.slice(11, -1)} UTC`,
        })],
      }) : null,
      !confirmed && !waiting ? createElement("p", {
        text: record.onRetry
          ? "This correction may already be recorded. Retry sends the original amount and reason."
          : "Refresh Banking to check whether this account is available to retry.",
      }) : null,
      record.message && !confirmed && !waiting ? createElement("p", { text: record.message }) : null,
      record.onRetry ? button({ label: "Retry original correction", icon: "refresh", onClick: record.onRetry }) : null,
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
