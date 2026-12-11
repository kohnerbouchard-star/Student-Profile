import { createElement } from "../../components/dom.js";
import { AdminConfirmDialog } from "../../components/index.js";
import { button, displayAmount, displayLedgerAmount, titleCase } from "./BankingViewHelpers.js";

const STATUS_LABELS = Object.freeze({
  confirmed: "Correction confirmed",
  cancelled: "Correction cancelled",
  checking: "Checking correction status",
  cancelling: "Cancelling correction",
  submitting: "Waiting for confirmation",
  unconfirmed: "Correction unconfirmed",
});

export function createCancellationReview() {
  let dialog = null;
  return {
    open(record, opener) {
      dialog?.destroy();
      const review = AdminConfirmDialog({
        title: "Cancel original correction?",
        message: "Banking will prevent this correction from posting if it is still pending. If it has already posted, you’ll see its receipt.",
        detail: `${record.playerName} · ${record.currencyCode} ${titleCase(record.accountType)}`,
        confirmLabel: "Cancel correction",
        cancelLabel: "Keep checking",
        tone: "danger",
        onConfirm: record.onCancel,
      });
      dialog = review;
      void review.open(opener).then(() => {
        if (dialog === review) {
          dialog = null;
          review.destroy();
        }
      });
    },
    destroy() {
      dialog?.destroy();
      dialog = null;
    },
  };
}

function correctionCard(record, reviewCancellation) {
  const account = record.currencyCode && `${record.currencyCode} ${titleCase(record.accountType)}`;
  const amount = record.amountDecimal
    ? displayLedgerAmount(record).text
    : record.amount === undefined ? "" : displayAmount(record.amount, record.currencyCode, { signed: true });
  const cancelled = record.status === "cancelled";
  const unconfirmed = record.status === "unconfirmed";
  return createElement("article", {
    className: "admin-banking-route__correction-card",
    dataset: { bankingCorrectionSlot: record.slot, status: record.status },
    children: [
      createElement("h3", { attrs: { tabindex: "-1" }, text: STATUS_LABELS[record.status] }),
      record.playerName && account ? createElement("p", { text: [record.playerName, account, amount].filter(Boolean).join(" · ") }) : null,
      record.reason ? createElement("p", { text: record.reason }) : null,
      record.status === "confirmed" && record.postedAt ? createElement("p", {
        children: ["Posted ", createElement("time", {
          attrs: { datetime: record.postedAt },
          text: `${record.postedAt.slice(0, 10)} ${record.postedAt.slice(11, -1)} UTC`,
        })],
      }) : null,
      cancelled ? createElement("p", { text: "The original correction cannot post." }) : null,
      record.restored && unconfirmed ? createElement("p", {
        text: account
          ? "This correction may already be recorded. Check its status before making another correction to this account."
          : "The original account is unavailable. Refresh Banking to look for it again.",
      }) : null,
      !record.restored && unconfirmed ? createElement("p", {
        text: record.onRetry
          ? "This correction may already be recorded. Retry sends the original amount and reason."
          : "Refresh Banking to check whether this account is available to retry.",
      }) : null,
      record.message && unconfirmed ? createElement("p", { text: record.message }) : null,
      record.onRetry ? button({ label: "Retry original correction", icon: "refresh", onClick: record.onRetry }) : null,
      record.onCheck ? button({ label: "Check correction status", icon: "refresh", onClick: record.onCheck }) : null,
      record.onCancel ? button({
        label: "Cancel original correction", quiet: true, onClick: (event) => reviewCancellation(record, event.currentTarget),
      }) : null,
      record.onDismiss ? button({ label: cancelled ? "Dismiss cancellation" : "Dismiss receipt", quiet: true, onClick: record.onDismiss }) : null,
    ],
  });
}

export function correctionStatus(records, reviewCancellation) {
  return createElement("section", {
    className: "admin-banking-route__corrections",
    attrs: { "aria-label": "Balance correction status" },
    children: records.map((record) => correctionCard(record, reviewCancellation)),
  });
}
