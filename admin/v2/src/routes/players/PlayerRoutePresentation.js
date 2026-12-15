import { AdminDataTable, AdminEmptyState, AdminField, AdminIcon } from "../../components/index.js";
import { createElement, createId } from "../../components/dom.js";

function titleCase(value, fallback = "Not available") {
  const text = String(value || "").trim();
  return text
    ? text.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
    : fallback;
}

function formatDateTime(value) {
  const parsed = Date.parse(String(value || ""));
  if (!Number.isFinite(parsed)) return "Not available";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(parsed));
}

function routeButton({ label, icon, quiet = false, onClick, disabled = false, action }) {
  const button = createElement("button", {
    className: `admin-button${quiet ? " admin-button--quiet" : ""}`,
    attrs: { type: "button", disabled },
    dataset: { playerAction: action },
    children: [icon ? AdminIcon({ name: icon, size: 17 }) : null, label],
  });
  button.addEventListener("click", onClick);
  return button;
}

function metric(label, value, detail) {
  return createElement("article", {
    className: "admin-players-route__metric",
    children: [
      createElement("span", { text: label }),
      createElement("output", { text: Number(value || 0).toLocaleString("en-US") }),
      createElement("small", { text: detail }),
    ],
  });
}

function summary(model) {
  return createElement("section", {
    className: "admin-players-route__summary",
    attrs: { "aria-label": "Players summary" },
    children: [
      metric("Players", model.summary.totalCount, "Players in this class"),
      metric("Active", model.summary.activeCount, "Players with active accounts"),
      metric("Online", model.summary.onlineCount, "Players signed in now"),
      metric("Flagged", model.summary.flaggedCount, "Players with open flags"),
    ],
  });
}

function statusBadge(player) {
  return createElement("span", {
    className: "admin-players-route__status",
    dataset: { status: player.status || "unknown" },
    text: titleCase(player.status),
  });
}

function presenceBadge(player) {
  return createElement("span", {
    className: "admin-players-route__presence",
    dataset: { presence: player.sessionStatus },
    text: titleCase(player.sessionStatus),
  });
}

function definition(label, value, detail = "") {
  return createElement("div", {
    className: "admin-players-route__definition",
    children: [
      createElement("dt", { text: label }),
      createElement("dd", { text: value || "Not available" }),
      detail ? createElement("small", { text: detail }) : null,
    ],
  });
}

function detailContent(player) {
  const profile = player.adminProfile || {};
  const administrativeName = profile.displayName && profile.displayName !== player.displayName
    ? profile.displayName
    : "Same as player name";
  return createElement("div", {
    className: "admin-players-route__detail",
    children: [
      createElement("section", {
        className: "admin-players-route__detail-section",
        children: [
          createElement("div", {
            className: "admin-players-route__detail-heading",
            children: [
              createElement("h3", { text: "Player account" }),
              createElement("span", { className: "admin-field__state", text: "Read only here" }),
            ],
          }),
          createElement("p", { className: "admin-u-muted", text: "Staff labels and notes don’t change this player’s name, account status or country." }),
          createElement("dl", {
            className: "admin-players-route__definitions",
            children: [
              definition("Player name", player.displayName, "The name the player sees in the game."),
              definition("Roster label", player.rosterLabel),
              definition("Account status", titleCase(player.status)),
              definition("Country", player.countryName),
              definition("Session", titleCase(player.sessionStatus)),
              definition("Last active", formatDateTime(player.lastActiveAt)),
              definition("Open flags", String(player.flagCount)),
            ],
          }),
        ],
      }),
      createElement("section", {
        className: "admin-players-route__detail-section",
        children: [
          createElement("h3", { text: "Staff labels and notes" }),
          createElement("dl", {
            className: "admin-players-route__definitions",
            children: [
              definition("Staff display label", administrativeName),
              definition("Staff status label", profile.status || "Not set"),
              definition("Staff country note", profile.countryAssignment || "Not set"),
              definition("Staff note", profile.adminNote || "No note"),
            ],
          }),
        ],
      }),
      createElement("section", {
        className: "admin-players-route__credential-note",
        children: [
          AdminIcon({ name: "lock", size: 19 }),
          createElement("div", {
            children: [
              createElement("strong", { text: "Private sign-in details" }),
              createElement("p", {
                text: player.status === "active"
                  ? "The roster hides the Player ID or RFID card number and the access code. Use Update credentials to replace either one."
                  : "The roster hides sign-in details. You can change them only for active players.",
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function resolvedCatalog({ model, filters, onFiltersChange, sort, onSortChange, onView, onAdd }) {
  const normalizedStatus = filters.status === "all" || model.statuses.includes(filters.status)
    ? filters.status
    : "all";
  if (normalizedStatus !== filters.status) {
    onFiltersChange({ ...filters, status: normalizedStatus });
  }

  const search = AdminField({
    name: "search",
    label: "Search Players",
    type: "search",
    placeholder: "Name, country, label or staff note",
    autocomplete: "off",
    value: filters.query,
    prefix: AdminIcon({ name: "search", size: 16 }),
  });
  const status = AdminField({
    name: "status",
    label: "Account status",
    type: "select",
    value: normalizedStatus,
    options: [
      { value: "all", label: "All account states" },
      ...model.statuses.map((value) => ({ value, label: titleCase(value) })),
    ],
  });
  const presence = AdminField({
    name: "presence",
    label: "Session presence",
    type: "select",
    value: filters.presence,
    options: [
      { value: "all", label: "All session states" },
      { value: "online", label: "Online" },
      { value: "recently_active", label: "Recently active" },
      { value: "offline", label: "Offline" },
    ],
  });
  const controls = createElement("section", {
    className: "admin-players-route__controls",
    attrs: { "aria-label": "Player filters" },
    children: [search.element, status.element, presence.element],
  });

  const viewButtons = new Map();
  const namePrefix = createId("roster-name");
  const table = AdminDataTable({
    caption: "Players in the current game",
    reflow: true,
    rowKey: (player) => player.rowKey,
    sort,
    onSort(nextSort) {
      const focusedHeading = table.table.contains(document.activeElement)
        && document.activeElement.closest("th")?.dataset.column;
      table.setSort(nextSort);
      onSortChange(nextSort);
      if (focusedHeading === nextSort.key) {
        table.table.querySelector(`th[data-column="${nextSort.key}"] button`)?.focus({ preventScroll: true });
      }
    },
    columns: [
      {
        key: "displayName",
        label: "Player",
        rowHeader: true,
        render: (_value, player) => createElement("div", {
          className: "admin-players-route__player-copy",
          children: [
            createElement("strong", { attrs: { id: `${namePrefix}-${player.rowKey}` }, text: player.displayName }),
            player.adminProfile.displayName && player.adminProfile.displayName !== player.displayName
              ? createElement("small", { text: `Staff label: ${player.adminProfile.displayName}` })
              : null,
          ],
        }),
      },
      { key: "rosterLabel", label: "Roster", render: (value) => value || "—" },
      { key: "countryName", label: "Country" },
      { key: "sessionStatus", label: "Presence", render: (_value, player) => presenceBadge(player) },
      { key: "status", label: "Status", render: (_value, player) => statusBadge(player) },
      {
        key: "flagCount",
        label: "Flags",
        align: "end",
        render: (value) => Number(value || 0).toLocaleString("en-US"),
      },
      {
        key: "actions",
        label: "Actions",
        align: "end",
        render: (_value, player) => {
          const view = routeButton({
            label: "View",
            icon: "user",
            quiet: true,
            action: "view",
            onClick(event) { onView(player, event.currentTarget); },
          });
          view.setAttribute("aria-describedby", `${namePrefix}-${player.rowKey}`);
          viewButtons.set(player.resourceId, view);
          return view;
        },
      },
    ],
    emptyState: AdminEmptyState({
      title: "No Players match",
      message: "Try changing the search or filters.",
      compact: true,
    }),
  });

  function applyFilters() {
    const query = search.getValue().trim().toLowerCase();
    const selectedStatus = status.getValue();
    const selectedPresence = presence.getValue();
    const visiblePlayers = model.players.filter((player) => {
      const searchable = [
        player.displayName,
        player.rosterLabel,
        player.countryName,
        player.adminProfile.displayName,
        player.adminProfile.status,
        player.adminProfile.countryAssignment,
        player.adminProfile.adminNote,
      ].join(" ").toLowerCase();
      return (!query || searchable.includes(query))
        && (selectedStatus === "all" || player.status === selectedStatus)
        && (selectedPresence === "all" || player.sessionStatus === selectedPresence);
    });
    viewButtons.clear();
    table.setRows(visiblePlayers);
    onFiltersChange({
      query: search.getValue(),
      status: selectedStatus,
      presence: selectedPresence,
    });
  }

  search.control.addEventListener("input", applyFilters);
  status.control.addEventListener("change", applyFilters);
  presence.control.addEventListener("change", applyFilters);
  applyFilters();

  const root = createElement("div", {
    className: "admin-players-route__resolved",
    children: [summary(model), controls],
  });
  if (model.isEmpty) {
    root.append(AdminEmptyState({
      title: "No Players yet",
      message: "Add your first player to this class.",
      action: { label: "Add Player", onClick: onAdd },
    }));
  } else {
    root.append(createElement("section", {
      className: "admin-players-route__roster",
      attrs: { "aria-label": "Player roster" },
      children: table.element,
    }));
  }
  return {
    element: root,
    focusPlayer(resourceId, previousOpener) {
      const view = viewButtons.get(resourceId);
      const target = view?.isConnected ? view : search.control;
      if (!target.isConnected || target.closest("[inert]")) return;
      if (target !== previousOpener) target.scrollIntoView({ block: "center" });
      target.focus({ preventScroll: true });
    },
  };
}

export {
  titleCase,
  formatDateTime,
  routeButton,
  metric,
  summary,
  statusBadge,
  presenceBadge,
  definition,
  detailContent,
  resolvedCatalog,
};
