import { routeButton, detailContent, resolvedCatalog } from "./PlayerRoutePresentation.js";
import { AdminDialog, AdminDrawer, AdminErrorState, AdminPageFrame, AdminStaleState } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { ADMIN_DATA_STATES } from "../../core/data-state.js";
import {
  CreatePlayerForm,
  PlayerCredentialForm,
  PlayerProfileForm,
} from "./PlayerForms.js";
import { PlayersSkeleton } from "./PlayersSkeleton.js";
import { openRosterCsvReview } from "./RosterCsvReview.js";

/** Renders the source-owned Players route from the shared Admin v2 six-state contract. */
export function PlayersRoute({
  state,
  className,
  accessDenied = false,
  filters = { query: "", status: "all", presence: "all" },
  onFiltersChange = () => {},
  onRefresh = async () => {},
  onCreate = async () => ({ ok: false }),
  onImportRoster,
  onImportOpen,
  onImportClose,
  onEditProfile = async () => ({ ok: false }),
  onUpdateCredentials = async () => ({ ok: false }),
} = {}) {
  let destroyed = false;
  let detailDrawer = null;
  let activeDialog = null;

  function destroyDialog() {
    const current = activeDialog;
    activeDialog = null;
    current?.form?.destroy?.();
    current?.dialog?.destroy?.();
  }

  function destroyDetailDrawer() {
    const current = detailDrawer;
    detailDrawer = null;
    current?.destroy?.();
  }

  function openFormDialog({ title, description, player, opener, createForm, submit }) {
    destroyDialog();
    let dialog;
    let form;
    form = createForm({
      onCancel() { dialog.close("cancelled"); },
      async onSubmit(input) {
        dialog.setBusy(true);
        const result = await submit(input);
        if (result?.ok === true) {
          dialog.close("saved");
        } else {
          dialog.setBusy(false);
        }
        return result;
      },
    });
    const playerName = player ? createElement("strong", {
      text: player.displayName,
      attrs: { tabindex: "-1" },
    }) : null;
    const target = player ? createElement("section", {
      className: "admin-players-form__target",
      attrs: { "aria-label": "Editing player" },
      children: [
        playerName,
        player.rosterLabel ? createElement("span", { text: `Roster label: ${player.rosterLabel}` }) : null,
        className ? createElement("span", { text: className }) : null,
      ],
    }) : null;
    dialog = AdminDialog({
      title,
      description: player ? undefined : description,
      content: [
        target,
        player ? createElement("p", { className: "admin-players-form__guidance", text: description }) : null,
        form.element,
      ],
      footer: form.footer,
      size: "large",
      className: "admin-players-dialog",
      initialFocus: () => playerName ?? form.fields[0]?.control,
      onClose() {
        queueMicrotask(() => {
          if (activeDialog?.dialog === dialog) destroyDialog();
        });
      },
    });
    activeDialog = { dialog, form };
    dialog.open(opener instanceof HTMLElement ? opener : document.activeElement);
  }

  function addPlayer(opener) {
    if (destroyed || accessDenied) return;
    openFormDialog({
      title: "Add Player",
      description: "Enter the player’s name, Player ID or RFID card, and Access Code. The roster label is optional.",
      opener,
      createForm: (options) => CreatePlayerForm(options),
      submit: onCreate,
    });
  }

  function editProfile(player, opener) {
    openFormDialog({
      title: "Edit admin metadata",
      description: "Only staff see these labels and notes.",
      player,
      opener,
      createForm: (options) => PlayerProfileForm({ ...options, player }),
      submit: (input) => onEditProfile(player, input),
    });
  }

  function editCredentials(player, opener) {
    openFormDialog({
      title: "Update credentials",
      description: "Enter the new Player ID, Access Code, or both.",
      player,
      opener,
      createForm: (options) => PlayerCredentialForm(options),
      submit: (input) => onUpdateCredentials(player, input),
    });
  }

  function viewPlayer(player, opener) {
    destroyDetailDrawer();
    const actions = createElement("div", {
      className: "admin-players-route__detail-actions",
    });
    const profileButton = routeButton({
      label: "Edit admin metadata",
      icon: "settings",
      quiet: true,
      action: "edit-profile",
      onClick(event) { editProfile(player, event.currentTarget); },
    });
    const credentialButton = routeButton({
      label: "Update credentials",
      icon: "lock",
      action: "credentials",
      onClick(event) { editCredentials(player, event.currentTarget); },
    });
    actions.append(profileButton, credentialButton);
    detailDrawer = AdminDrawer({
      title: "Player details",
      content: detailContent(player),
      footer: actions,
      size: "large",
      className: "admin-players-drawer",
      onClose() {
        queueMicrotask(() => {
          if (detailDrawer?.element?.dataset.open === "false") destroyDetailDrawer();
        });
      },
    });
    detailDrawer.panel.removeAttribute("aria-labelledby");
    detailDrawer.panel.setAttribute("aria-label", player.displayName);
    detailDrawer.body.setAttribute("tabindex", "0");
    detailDrawer.body.setAttribute("role", "region");
    detailDrawer.body.setAttribute("aria-label", "Player details");
    detailDrawer.open(opener);
  }

  const addButton = routeButton({
    label: "Add Player",
    icon: "plus",
    action: "add",
    onClick(event) { addPlayer(event.currentTarget); },
  });
  const refreshButton = routeButton({
    label: state.status === ADMIN_DATA_STATES.REFRESHING ? "Refreshing…" : "Refresh",
    icon: "refresh",
    quiet: true,
    action: "refresh",
    disabled: state.status === ADMIN_DATA_STATES.REFRESHING,
    onClick: onRefresh,
  });
  const actions = createElement("div", {
    className: "admin-players-route__page-actions",
    children: [refreshButton, routeButton({
      label: "Import roster CSV",
      quiet: true,
      action: "check-roster",
      disabled: [ADMIN_DATA_STATES.INITIAL_LOADING, ADMIN_DATA_STATES.REFRESHING].includes(state.status),
      onClick(event) {
        if (onImportOpen?.() === false) return;
        destroyDialog();
        activeDialog = openRosterCsvReview(event.currentTarget, { onImport: onImportRoster, onReviewClose: onImportClose });
      },
    }), addButton],
  });
  const route = createElement("div", {
    className: "admin-players-route",
    dataset: { adminV2State: state.status },
    attrs: {
      "aria-busy": [ADMIN_DATA_STATES.INITIAL_LOADING, ADMIN_DATA_STATES.REFRESHING].includes(state.status),
    },
  });

  let content;
  if (state.status === ADMIN_DATA_STATES.INITIAL_LOADING) {
    content = PlayersSkeleton();
  } else if (state.status === ADMIN_DATA_STATES.FAILED) {
    content = AdminErrorState({
      title: "Players could not be loaded",
      message: state.error?.userMessage || "The Player roster is temporarily unavailable.",
      requestId: state.error?.requestId,
      retryAfterSeconds: state.error?.retryAfterSeconds,
      retry: state.error?.retryable === false ? null : { label: "Try again", onClick: onRefresh },
    });
  } else {
    const resolved = resolvedCatalog({
      model: state.data,
      filters,
      onFiltersChange,
      onView: viewPlayer,
      onAdd: addPlayer,
    });
    if (state.status === ADMIN_DATA_STATES.STALE) {
      content = AdminStaleState({
        message: "Showing the last valid Player roster. Refresh to reconcile with the current game.",
        retry: { label: "Refresh", onClick: onRefresh },
        content: resolved,
      });
    } else {
      content = resolved;
      if (state.status === ADMIN_DATA_STATES.REFRESHING) {
        content.prepend(createElement("p", {
          className: "admin-players-route__refreshing",
          text: "Refreshing the roster…",
          attrs: { role: "status", "aria-live": "polite" },
        }));
      }
    }
  }

  const frame = AdminPageFrame({
    eyebrow: className || "Operations",
    title: "Players",
    description: "Manage the roster, staff notes, and student sign-in details for this class.",
    actions: accessDenied ? null : actions,
    content,
  });
  route.append(frame.element);
  route.addEventListener("admin-route-intent", (event) => {
    if (event.detail?.intent === "create" && state.status !== ADMIN_DATA_STATES.STALE) addPlayer(addButton);
  });

  return {
    element: route,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      destroyDialog();
      destroyDetailDrawer();
    },
  };
}
