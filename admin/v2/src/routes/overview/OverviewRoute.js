import {
  AdminDataTable,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminIcon,
  AdminPageFrame,
  AdminStaleState,
} from "../../components/index.js";
import { appendContent, createElement } from "../../components/dom.js";
import { ADMIN_DATA_STATES } from "../../core/data-state.js";
import { formatAdminDateTime } from "../../core/date-time.js";
import { OverviewNotifications } from "./OverviewNotifications.js";
import { OverviewSkeleton } from "./OverviewSkeleton.js";

function present(value, fallback = "Not available") {
  return value === null || value === undefined || value === "" ? fallback : String(value);
}

function displayNumber(value) {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric.toLocaleString("en-US") : "—";
}

function displayAmount(value, currencyCode) {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "—";
  const suffix = String(currencyCode || "").trim();
  return `${numeric.toLocaleString("en-US", { maximumFractionDigits: 2 })}${suffix ? ` ${suffix}` : ""}`;
}

function titleCase(value, fallback = "Not available") {
  const text = String(value || "").trim();
  if (!text) return fallback;
  return text.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function count(value, collection) {
  if (value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return Array.isArray(collection) ? collection.length : null;
}

function panelError(result, title, retry) {
  const error = result?.status === "rejected" ? result.reason : null;
  return AdminErrorState({
    title,
    message: error?.userMessage,
    requestId: error?.requestId,
    retryAfterSeconds: error?.retryAfterSeconds,
    compact: true,
    retry: error?.retryable ? { label: "Retry Overview", onClick: retry } : null,
  });
}

function panel({ eyebrow, title, action, content, label = title }) {
  const heading = createElement("div", {
    children: [
      eyebrow ? createElement("span", { className: "admin-overview__panel-kicker", text: eyebrow }) : null,
      createElement("h2", { text: title }),
    ],
  });
  const header = createElement("header", {
    className: "admin-overview-route__panel-head",
    children: [heading, action],
  });
  const root = createElement("section", {
    className: "admin-overview-route__panel",
    attrs: { "aria-label": label },
  });
  root.append(header);
  appendContent(root, content);
  return root;
}

function overviewTime(value) {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)) return null;
  const instant = new Date(value);
  const day = new Date(value.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(instant.getTime()) || day.toISOString().slice(0, 10) !== value.slice(0, 10)) return null;
  return createElement("time", {
    attrs: { datetime: value },
    text: formatAdminDateTime(instant, { timeZone: "UTC", seconds: true }),
  });
}

function gameHero(model, { stale }) {
  const game = model.game || {};
  const status = String(game.status || "").toLowerCase();
  const updatedAt = overviewTime(game.updatedAt);
  return createElement("section", {
    className: "admin-overview__hero",
    attrs: { "aria-label": "Current game" },
    children: [
      createElement("div", {
        className: "admin-overview__game-copy",
        children: [
          createElement("span", { className: "admin-overview__game-kicker", text: "Selected class" }),
          createElement("h2", { className: "admin-overview__game-name", text: present(game.name, "Class name unavailable") }),
          createElement("div", {
            className: "admin-overview__game-meta",
            children: [
              createElement("span", {
                className: "admin-overview__status",
                dataset: { status: status || "unknown" },
                text: stale && status ? `Last confirmed ${titleCase(status)}` : titleCase(status),
              }),
              updatedAt ? createElement("span", {
                children: ["Class record updated ", updatedAt],
              }) : null,
            ],
          }),
        ],
      }),
      game.gameCode || game.joinCode
        ? createElement("div", {
          className: "admin-overview__join-code",
          children: [
            createElement("span", { text: "Join code" }),
            createElement("code", {
              className: "admin-overview__game-code",
              attrs: { "aria-label": `Game code ${game.gameCode || game.joinCode}` },
              text: game.gameCode || game.joinCode,
            }),
          ],
        })
        : null,
    ],
  });
}

const QUICK_ACTIONS = Object.freeze([
  Object.freeze({ routeId: "attendance", intent: "focus-scanner", label: "Scan attendance", icon: "attendance", permission: "attendance.manage" }),
  Object.freeze({ routeId: "contracts", intent: "create", label: "Add contract", icon: "contracts", permission: "contracts.manage" }),
  Object.freeze({ routeId: "players", intent: "create", label: "Add player", icon: "players", permission: "players.manage" }),
]);

function quickActions({ hasPermission, onOpenLegacy }) {
  const actions = QUICK_ACTIONS.filter((action) => hasPermission(action.permission));
  const grid = createElement("div", { className: "admin-overview-route__action-grid" });
  actions.forEach((action) => {
    const button = createElement("button", {
      className: "admin-overview-route__action",
      attrs: { type: "button" },
      children: [
        AdminIcon({ name: action.icon, size: 24 }),
        createElement("strong", { text: action.label }),
      ],
    });
    button.addEventListener("click", () => onOpenLegacy(action.routeId, action.intent));
    grid.append(button);
  });

  return createElement("section", {
    className: "admin-overview-route__quick-actions",
    attrs: { "aria-label": "Quick actions" },
    children: [
      createElement("h2", { text: "Quick actions" }),
      actions.length
        ? grid
        : AdminEmptyState({
          title: "No quick actions available",
          message: "You can view this class’s activity.",
          compact: true,
        }),
    ],
  });
}

function metric(label, value, detail) {
  return createElement("article", {
    className: "admin-overview-route__metric",
    children: [
      createElement("span", { text: label }),
      createElement("output", { text: displayNumber(value) }),
      createElement("small", { text: detail }),
    ],
  });
}

function overviewMetrics(model) {
  const attendance = model.attendance || {};
  const summary = attendance.summary || {};
  const totalPlayers = count(attendance.totalPlayers, attendance.rows);
  const presentCount = count(summary.presentCount, null);
  const contractCount = count(null, model.contracts);
  return createElement("section", {
    className: "admin-overview-route__metrics",
    attrs: { "aria-label": "Overview metrics" },
    children: [
      metric("Players", totalPlayers, "In this class"),
      metric("Present", presentCount, presentCount === null ? "Attendance unavailable" : "Today"),
      metric("Contracts", contractCount, contractCount === null ? "Contracts unavailable" : "In this overview"),
    ],
  });
}

function attendancePanel(model, dashboardResult, onRefresh) {
  if (dashboardResult?.status === "rejected") {
    return panel({
      eyebrow: "Attendance",
      title: "Status overview",
      content: panelError(dashboardResult, "Attendance is unavailable", onRefresh),
    });
  }
  const attendance = model.attendance;
  const rows = attendance?.rows;
  if (Array.isArray(rows) && rows.length === 0) {
    return panel({
      eyebrow: "Attendance",
      title: "Status overview",
      content: AdminEmptyState({
        title: "No attendance records",
        message: "No attendance scans are available for the current game and date.",
        compact: true,
      }),
    });
  }

  const summary = attendance?.summary || {};
  const latest = attendance?.latestScan;
  const total = count(attendance?.totalPlayers, rows);
  const presentCount = count(summary.presentCount, null);
  const rate = total && presentCount !== null ? Math.round((presentCount / total) * 100) : null;
  const stats = createElement("div", {
    className: "admin-overview-route__attendance-grid",
    children: [
      metric("Present", summary.presentCount, "Checked in"),
      metric("Late", summary.lateCount, "Checked in late"),
      metric("Absent", summary.absentCount, "Not checked in"),
    ],
  });
  const details = createElement("div", {
    className: "admin-overview-route__contract-list",
    children: [
      createElement("p", {
        className: "admin-overview-route__contract",
        children: [
          createElement("strong", { text: rate === null ? "Present rate unavailable" : `${rate}% present` }),
          createElement("small", {
            text: latest
              ? `Latest scan: ${present(latest.displayName || latest.name)} · ${titleCase(latest.status)}`
              : "No latest scan is available.",
          }),
        ],
      }),
      createElement("p", {
        className: "admin-overview-route__contract",
        children: [
          createElement("strong", { text: displayAmount(summary.rewardsIssuedTotal, attendance?.latestScan?.rewardCurrencyCode) }),
          createElement("small", { text: "Attendance rewards issued today" }),
        ],
      }),
    ],
  });
  return panel({ eyebrow: "Attendance", title: "Status overview", content: [stats, details] });
}

function leaderboardPanel(model, dashboardResult, onRefresh, options) {
  if (dashboardResult?.status === "rejected" || !Array.isArray(model.leaderboard)) {
    return panel({
      eyebrow: "Leaderboard",
      title: "Player standing",
      content: panelError(dashboardResult, "We couldn’t load the leaderboard", onRefresh),
    });
  }

  const players = model.leaderboard;
  const visibleRows = () => {
    const query = options.query.trim().normalize("NFC").toLowerCase();
    const matches = query ? players.filter((row) => String(row.displayName || row.name || "")
      .normalize("NFC").toLowerCase().includes(query)) : players;
    return matches.slice(0, 10);
  };
  const search = AdminField({
    name: "search",
    label: "Filter leaderboard",
    type: "search",
    value: options.query,
    placeholder: "Name",
    autocomplete: "off",
    prefix: AdminIcon({ name: "search", size: 16 }),
  });
  const table = AdminDataTable({
    caption: "Current player leaderboard",
    wrapRecords: true,
    columns: [
      { key: "rank", label: "Rank" },
      { key: "displayName", label: "Player", rowHeader: true, render: (value, row) => present(value || row.name, "Unnamed player") },
      { key: "status", label: "Status", render: (value, row) => titleCase(value || row.sessionStatus || (row.online === true ? "online" : "")) },
      { key: "netWorth", label: "Net worth", align: "end", render: (value, row) => displayAmount(value, row.currencyCode) },
    ],
    rows: visibleRows(),
    sort: options.sort,
    onSort: (nextSort) => {
      options.sort = nextSort;
      table.setSort(nextSort);
    },
    emptyState: AdminEmptyState({
      title: players.length ? "No players match this search" : "No ranked players yet",
      message: players.length ? "Try another player name." : "",
      compact: true,
    }),
  });
  search.control.addEventListener("input", () => {
    options.query = search.getValue();
    table.setRows(visibleRows());
  });

  return panel({
    eyebrow: "Leaderboard",
    title: model.leaderboardBasis === "net_worth" ? "Net worth standing" : "Player standing",
    action: search.element,
    content: table.element,
  });
}

function contractsPanel(model, dashboardResult, onRefresh) {
  if (dashboardResult?.status === "rejected") {
    return panel({
      eyebrow: "Contracts",
      title: "Active contracts",
      content: panelError(dashboardResult, "Contracts are unavailable", onRefresh),
    });
  }
  if (Array.isArray(model.contracts) && model.contracts.length === 0) {
    return panel({
      eyebrow: "Contracts",
      title: "Active contracts",
      content: AdminEmptyState({
        title: "No contracts in this view",
        message: "The current game has no active, scheduled, or draft contracts.",
        compact: true,
      }),
    });
  }
  const list = createElement("div", { className: "admin-overview-route__contract-list" });
  (model.contracts || []).slice(0, 4).forEach((contract) => {
    list.append(createElement("article", {
      className: "admin-overview-route__contract",
      children: [
        createElement("strong", { text: present(contract.title, "Untitled contract") }),
        createElement("span", { text: `${titleCase(contract.status)}${contract.category ? ` · ${contract.category}` : ""}` }),
        contract.deadlineAt ? createElement("small", {
          children: ["Deadline ", overviewTime(contract.deadlineAt) || "unavailable"],
        }) : null,
      ],
    }));
  });
  return panel({ eyebrow: "Contracts", title: "Active contracts", content: list });
}

function overviewContent({ data, notificationState, lifecyclePanel, leaderboardOptions, hasPermission, onOpenLegacy, onRefresh, onRefreshNotifications, onReviewLoan }) {
  const model = data.model;
  const panels = data.panels || {};
  const alerts = metric("Alerts", null, "Notifications unavailable");
  alerts.classList.add("admin-overview__attention-count");
  const alertCount = alerts.querySelector("output");
  const alertDetail = alerts.querySelector("small");
  const notifications = OverviewNotifications({
    state: notificationState,
    onRetry: onRefreshNotifications,
    onReviewLoan,
    summary: true,
  });
  function updateNotifications(state) {
    const count = state.data?.notificationCount ?? null;
    const detail = state.status === ADMIN_DATA_STATES.STALE ? "Last confirmed count"
      : state.status === ADMIN_DATA_STATES.INITIAL_LOADING ? "Checking notifications"
        : count === null ? "Count unavailable" : "";
    const value = displayNumber(count);
    if (alertCount.textContent !== value) alertCount.textContent = value;
    if (alertDetail.textContent !== detail) alertDetail.textContent = detail;
    alertDetail.hidden = !detail;
    notifications.update(state);
  }
  updateNotifications(notificationState);
  const attention = panel({
    title: "Needs attention",
    label: "Administrator notifications",
    action: alerts,
    content: notifications.element,
  });
  attention.classList.add("admin-overview__attention");
  const root = createElement("div", {
    className: "admin-overview-route",
    children: [
      createElement("div", {
        className: "admin-overview__workbench",
        children: [attention, quickActions({ hasPermission, onOpenLegacy })],
      }),
      overviewMetrics(model),
      lifecyclePanel,
    ],
  });

  if (model.isEmpty) {
    root.append(AdminEmptyState({
      title: "No dashboard activity yet",
      message: "The current game has no attendance, leaderboard, contract, or store activity in this view.",
      compact: true,
    }));
  }

  const layout = createElement("div", { className: "admin-overview-route__layout" });
  const leaderboard = leaderboardPanel(model, panels.dashboard, onRefresh, leaderboardOptions);
  const primary = createElement("div", {
    className: "admin-u-stack",
    children: [
      attendancePanel(model, panels.dashboard, onRefresh),
      leaderboard,
    ],
  });
  const secondary = createElement("div", {
    className: "admin-u-stack",
    children: [
      contractsPanel(model, panels.dashboard, onRefresh),
    ],
  });
  layout.append(primary, secondary);
  root.append(layout);
  return { element: root, updateNotifications, leaderboardSearch: leaderboard.querySelector('input[type="search"]') };
}

function refreshButton(state, onRefresh) {
  const button = createElement("button", {
    className: "admin-button admin-button--quiet",
    attrs: {
      type: "button",
      "aria-label": "Refresh overview",
      disabled: state.status === ADMIN_DATA_STATES.REFRESHING,
    },
    children: [
      AdminIcon({ name: "refresh", size: 17 }),
      state.status === ADMIN_DATA_STATES.REFRESHING ? "Refreshing…" : "Refresh",
    ],
  });
  button.addEventListener("click", onRefresh);
  return button;
}

/** Renders a complete Overview route from the shared six-state data contract. */
export function OverviewRoute({
  state,
  notificationState,
  leaderboardOptions = { query: "", sort: null },
  lifecyclePanel = null,
  hasPermission = () => false,
  onOpenLegacy = () => {},
  onRefresh = () => {},
  onRefreshNotifications = () => {},
  onReviewLoan,
} = {}) {
  const route = createElement("div", {
    className: "admin-overview-route",
    dataset: { adminV2State: state.status },
    attrs: { "aria-busy": state.status === ADMIN_DATA_STATES.INITIAL_LOADING || state.status === ADMIN_DATA_STATES.REFRESHING },
  });

  let content;
  if (state.data) route.append(gameHero(state.data.model, { stale: state.status === ADMIN_DATA_STATES.STALE }));

  if (state.status === ADMIN_DATA_STATES.INITIAL_LOADING) {
    if (lifecyclePanel) route.append(lifecyclePanel);
    route.append(OverviewSkeleton());
  } else if (state.status === ADMIN_DATA_STATES.FAILED) {
    route.append(AdminErrorState({
      title: "Overview could not be loaded",
      message: state.error?.userMessage,
      requestId: state.error?.requestId,
      retryAfterSeconds: state.error?.retryAfterSeconds,
      retry: state.error?.retryable
        ? { label: "Retry Overview", onClick: onRefresh }
        : null,
    }));
    if (lifecyclePanel) route.append(lifecyclePanel);
  } else if (state.data) {
    content = overviewContent({
      data: state.data, notificationState, lifecyclePanel, leaderboardOptions, hasPermission, onOpenLegacy, onRefresh, onRefreshNotifications, onReviewLoan,
    });
    if (state.status === ADMIN_DATA_STATES.STALE) {
      route.append(AdminStaleState({
        message: state.error?.userMessage || "Showing the last successful Overview while the service recovers.",
        retry: { label: "Retry", onClick: onRefresh },
        content: content.element,
      }));
    } else {
      if (state.status === ADMIN_DATA_STATES.REFRESHING) {
        route.append(createElement("div", {
          className: "admin-overview-route__refresh-state",
          attrs: { role: "status" },
          children: [AdminIcon({ name: "refresh", size: 17 }), "Refreshing Overview…"],
        }));
      }
      route.append(content.element);
    }
  }

  const frame = AdminPageFrame({
    title: "Overview",
    actions: refreshButton(state, onRefresh),
    content: route,
  });
  return { ...frame, leaderboardSearch: content?.leaderboardSearch, updateNotifications: (nextState) => content?.updateNotifications(nextState) };
}
