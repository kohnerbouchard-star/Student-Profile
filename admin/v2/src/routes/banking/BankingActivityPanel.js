import { AdminDataTable, AdminEmptyState, AdminErrorState, AdminIcon, AdminSkeleton, AdminStaleState } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { ADMIN_DATA_STATES } from "../../core/data-state.js";
import { ledgerAmountSortValue, ledgerPostedAt } from "./BankingLedgerValues.js";
import { button, displayDate, displayLedgerAmount, displayPostedBalance, titleCase } from "./BankingViewHelpers.js";

function activityTable(history, accountName) {
  const multipleCurrencies = new Set(history.entries.map((entry) => entry.currencyCode)).size > 1;
  const table = AdminDataTable({
    caption: accountName ? `${accountName} recent activity` : "Checking and Savings activity",
    reflow: true,
    rowKey: (entry) => entry.rowKey,
    rows: history.entries,
    columns: [
      {
        key: "createdAt",
        label: "Date",
        sortValue: ledgerPostedAt,
        render: (value) => {
          const postedAt = ledgerPostedAt(value);
          return postedAt ? createElement("time", {
            attrs: { datetime: postedAt },
            text: `${postedAt.slice(0, 10)} ${postedAt.slice(11, -1).replace(/\.000000$/, "")} UTC`,
          }) : "Not available";
        },
      },
      {
        key: "description",
        label: "Activity",
        rowHeader: true,
        render: (value, entry) => createElement("div", {
          className: "admin-banking-route__activity-copy",
          children: [
            createElement("strong", { text: value }),
            createElement("small", { text: entry.isTransfer ? "Account transfer" : entry.category }),
          ],
        }),
      },
      { key: "accountType", label: "Account", render: (value) => titleCase(value) },
      {
        key: "amount",
        label: multipleCurrencies ? "Amount by currency" : "Amount",
        align: "end",
        sortValue: ledgerAmountSortValue,
        render: (_value, entry) => {
          const { direction, text } = displayLedgerAmount(entry);
          return createElement("span", {
            className: "admin-banking-route__ledger-amount",
            dataset: { direction },
            text,
          });
        },
      },
      { key: "entryType", label: "Type", render: (value) => titleCase(value) },
    ],
    emptyState: AdminEmptyState({
      title: "No banking activity yet",
      message: "No Checking or Savings activity is available for this student.",
      compact: true,
    }),
  });
  return table.element;
}

export function activityPanel({ player, account, historyState, onClose, onRefresh }) {
  const accountName = account ? `${account.currencyCode} ${titleCase(account.accountType)}` : "";
  const emptyMessage = account
    ? "None of this student's latest ledger entries match this account."
    : "No Checking or Savings activity is available for this student.";
  const actions = createElement("div", {
    className: "admin-banking-route__activity-actions",
    children: [
      button({
        label: historyState.status === ADMIN_DATA_STATES.REFRESHING ? "Refreshing…" : "Refresh activity",
        icon: "refresh",
        quiet: true,
        disabled: historyState.status === ADMIN_DATA_STATES.REFRESHING,
        action: "refresh-activity",
        onClick: onRefresh,
      }),
      button({ label: "Close", icon: "close", quiet: true, action: "close-activity", onClick: onClose }),
    ],
  });
  const body = createElement("div", { className: "admin-banking-route__activity-body" });

  if (historyState.status === ADMIN_DATA_STATES.INITIAL_LOADING) {
    body.append(AdminSkeleton({ label: `Loading ${player.displayName} banking activity`, count: 5, shape: "row" }));
  } else if (historyState.status === ADMIN_DATA_STATES.FAILED) {
    body.append(AdminErrorState({
      title: "Banking activity unavailable",
      message: historyState.error?.userMessage,
      requestId: historyState.error?.requestId,
      retryAfterSeconds: historyState.error?.retryAfterSeconds,
      retry: historyState.error?.retryable === false ? null : { label: "Try again", onClick: onRefresh },
      compact: true,
    }));
  } else if (historyState.status === ADMIN_DATA_STATES.EMPTY) {
    body.append(AdminEmptyState({
      title: "No banking activity yet",
      message: emptyMessage,
      compact: true,
    }));
  } else {
    const table = activityTable(historyState.data, accountName);
    const content = historyState.status === ADMIN_DATA_STATES.REFRESHING
      ? createElement("div", {
        className: "admin-banking-route__activity-resolved",
        children: [
          createElement("div", {
            className: "admin-banking-route__refresh-state",
            attrs: { role: "status" },
            children: [AdminIcon({ name: "refresh", size: 17 }), "Refreshing activity…"],
          }),
          table,
        ],
      })
      : table;
    body.append(historyState.status === ADMIN_DATA_STATES.STALE
      ? AdminStaleState({
        message: "Showing the latest loaded banking activity while refresh is unavailable.",
        retry: { label: "Refresh", onClick: onRefresh },
        content,
      })
      : content);
  }

  return createElement("section", {
    className: "admin-banking-route__activity-panel",
    attrs: {
      "aria-label": account ? `${player.displayName} ${accountName} account` : `${player.displayName} banking activity`,
    },
    children: [
      createElement("header", {
        className: "admin-banking-route__activity-header",
        children: [
          createElement("div", { children: [
            createElement("span", { text: accountName || "Account activity" }),
            createElement("h2", {
              className: "admin-banking-route__activity-heading",
              attrs: { tabindex: "-1" },
              text: player.displayName,
            }),
            account ? createElement("p", {
              children: ["Posted balance ", createElement("strong", { text: displayPostedBalance(account) })],
            }) : createElement("p", { text: "Checking and Savings entries for this student." }),
            account?.updatedAt ? createElement("p", { text: `Balance updated ${displayDate(account.updatedAt)}` }) : null,
            account ? createElement("p", { text: "Showing matching entries from this student's recent ledger activity." }) : null,
          ] }),
          actions,
        ],
      }),
      body,
    ],
  });
}
