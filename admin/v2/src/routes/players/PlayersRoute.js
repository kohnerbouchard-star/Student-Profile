import { detailContent, resolvedCatalog, routeButton } from "./PlayerRoutePresentation.js";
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
import { createPlayerStoryChronicle } from "./PlayerStoryChronicle.js";

/** Keeps the selected roster detail and its dialogs alive across same-class reads. */
export function createPlayersDialogs({
  onCreate, onImportRoster, onImportOpen, onImportClose, onEditProfile, onUpdateCredentials,
  selectedClassName, storyChronicleAllowed, readStoryChronicle,
}) {
  let detail = null;
  let activeDialog = null;
  let focusRoster = null;
  let rosterStatus = null;

  function destroyDialog() {
    const current = activeDialog;
    activeDialog = null;
    current?.form?.destroy?.();
    current?.dialog?.destroy?.();
  }

  function openFormDialog({ title, description, opener, createForm, submit }) {
    destroyDialog();
    let dialog;
    let form;
    form = createForm({
      onCancel() { dialog.close("cancelled"); },
      onReviewEnd() { dialog.markPristine(); },
      async onSubmit(input) {
        dialog.setBusy(true);
        try {
          const result = await submit(input);
          if (result?.ok === true) dialog.close("saved");
          return result;
        } finally {
          dialog.setBusy(false);
        }
      },
    });
    dialog = AdminDialog({
      title,
      description,
      content: form.element,
      footer: form.footer,
      size: "large",
      className: "admin-players-dialog",
      initialFocus: () => {
        // With enlarged text the class and roster label may be below a long name.
        const heading = dialog.panel.querySelector(".admin-dialog__heading-group");
        if (heading.scrollHeight > heading.clientHeight) heading.tabIndex = 0;
        // The dialog preserves scroll on focus. A wrapped label can put its input below the footer.
        const control = form.fields[0]?.control;
        control?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
        return control;
      },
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
    openFormDialog({
      title: "Add Player",
      description: "Enter a name, a Player ID or RFID card number, and an Access Code for the new player.",
      opener,
      createForm: (options) => CreatePlayerForm(options),
      submit: onCreate,
    });
  }

  function editProfile(player, opener) {
    openFormDialog({
      title: "Edit staff labels",
      description: `${player.displayName} · Only staff can see these labels and notes.`,
      opener,
      createForm: (options) => PlayerProfileForm({ ...options, player }),
      submit: (input) => onEditProfile(player, input),
    });
  }

  function editCredentials(player, opener) {
    detail.confirmation.hidden = true;
    detail.confirmation.textContent = "";
    const student = `${player.displayName} in ${selectedClassName || "the selected class"}.`;
    const roster = player.rosterLabel ? ` Roster label ${player.rosterLabel}.` : "";
    openFormDialog({
      title: "Sign-in details",
      description: student + roster,
      opener,
      createForm: (options) => PlayerCredentialForm(options),
      submit: (input) => detail?.player.resourceId === player.resourceId && detail.player.status === "active"
        ? onUpdateCredentials(detail.player, input)
        : { ok: false, error: { code: "INACTIVE_PLAYER" } },
    });
  }

  function closeDetail(reason) {
    const current = detail;
    detail = null;
    current.chronicle.destroy?.();
    queueMicrotask(() => current.drawer.destroy());
    if (reason !== "destroyed") {
      queueMicrotask(() => {
        if (!detail && !activeDialog) focusRoster?.(current.player.resourceId, current.opener);
      });
    }
  }

  function chronicleFor(player) {
    return createPlayerStoryChronicle({
      allowed: storyChronicleAllowed(), playerRef: player.storyHistoryRef, read: readStoryChronicle,
    });
  }

  function updateDetailStatus() {
    if (!detail) return;
    const message = rosterStatus === ADMIN_DATA_STATES.REFRESHING
      ? "Refreshing Player details…"
      : rosterStatus === ADMIN_DATA_STATES.STALE
        ? "Showing the last loaded Player details. Close this panel and refresh the roster to try again."
        : "";
    detail.status.textContent = message;
    detail.status.hidden = !message;
  }

  function viewPlayer(player, opener) {
    detail?.drawer.destroy();
    const credentials = routeButton({
      label: "Update credentials", icon: "lock", action: "credentials",
      disabled: player.status !== "active",
      onClick(event) { editCredentials(detail.player, event.currentTarget); },
    });
    const actions = createElement("div", {
      className: "admin-players-route__detail-actions",
      children: [
        routeButton({
          label: "Edit staff labels", icon: "settings", quiet: true, action: "edit-profile",
          onClick(event) { editProfile(detail.player, event.currentTarget); },
        }),
        credentials,
      ],
    });
    const status = createElement("p", {
      className: "admin-players-route__refreshing",
      attrs: { role: "status", "aria-live": "polite" },
    });
    const confirmation = createElement("p", {
      attrs: { role: "status", "aria-live": "polite", hidden: true },
    });
    const profile = detailContent(player);
    const chronicle = chronicleFor(player);
    const history = createElement("div", { children: chronicle.element });
    const drawer = AdminDrawer({
      title: player.displayName,
      content: createElement("div", {
        className: "admin-players-route__detail",
        children: [confirmation, status, profile, history],
      }),
      footer: actions,
      size: "large",
      className: "admin-players-drawer",
      returnFocus: false,
      onClose: closeDetail,
    });
    detail = { player, opener, confirmation, status, profile, credentials, history, chronicle, drawer };
    updateDetailStatus();
    drawer.open(opener);
  }

  function updateRoster(state, focusCurrentRoster) {
    focusRoster = focusCurrentRoster;
    rosterStatus = state.status;
    if (!detail) return;
    const player = state.data?.players.find(({ resourceId }) => resourceId === detail.player.resourceId);
    if (!player) {
      destroyDialog();
      detail.drawer.close("player-removed");
      return;
    }
    updateDetailStatus();
    if (player === detail.player) return;
    if (player.storyHistoryRef !== detail.player.storyHistoryRef) {
      detail.chronicle.destroy?.();
      const chronicle = chronicleFor(player);
      detail.history.replaceChildren(chronicle.element);
      detail.chronicle = chronicle;
    }
    detail.player = player;
    detail.credentials.disabled = player.status !== "active";
    detail.drawer.setTitle(player.displayName);
    detail.profile.replaceChildren(...detailContent(player).childNodes);
  }

  function reportSaved(resourceId, title) {
    if (!detail || detail.player.resourceId !== resourceId) return false;
    detail.confirmation.hidden = false;
    detail.confirmation.textContent = title;
    return true;
  }

  function reviewRoster(opener) {
    if (onImportOpen?.() === false) return;
    destroyDialog();
    activeDialog = openRosterCsvReview(opener, { onImport: onImportRoster, onReviewClose: onImportClose });
  }

  return {
    addPlayer,
    reviewRoster,
    viewPlayer,
    updateRoster,
    reportSaved,
    destroy() {
      focusRoster = null;
      destroyDialog();
      detail?.drawer.destroy();
    },
  };
}

/** Renders the source-owned Players route from the shared Admin v2 six-state contract. */
export function PlayersRoute({
  state,
  creationConfirmed,
  filters,
  onFiltersChange,
  sort,
  onSortChange,
  onRefresh,
  dialogs,
}) {
  const addButton = routeButton({
    label: "Add Player",
    icon: "plus",
    action: "add",
    onClick(event) { dialogs.addPlayer(event.currentTarget); },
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
        dialogs.reviewRoster(event.currentTarget);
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
  let focusRoster;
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
    const catalog = resolvedCatalog({
      model: state.data,
      filters,
      onFiltersChange,
      sort,
      onSortChange,
      onView: dialogs.viewPlayer,
      onAdd: dialogs.addPlayer,
    });
    const resolved = catalog.element;
    focusRoster = catalog.focusPlayer;
    if (state.status === ADMIN_DATA_STATES.STALE) {
      content = AdminStaleState({
        message: "This is the last roster we could load. Refresh to check for changes.",
        retry: { label: "Refresh", onClick: onRefresh },
        content: resolved,
      });
    } else {
      content = resolved;
      if (state.status === ADMIN_DATA_STATES.REFRESHING) {
        content.prepend(createElement("p", {
          className: "admin-players-route__refreshing",
          text: "Refreshing the class roster…",
          attrs: { role: "status", "aria-live": "polite" },
        }));
      }
    }
  }

  const frame = AdminPageFrame({
    eyebrow: "Operations",
    title: "Players",
    description: "Manage this class’s roster, staff labels and player sign-in details.",
    actions,
    content: [creationConfirmed ? createElement("p", {
      text: "Player created.",
      attrs: { role: "status" },
    }) : null, content],
  });
  route.append(frame.element);
  route.addEventListener("admin-route-intent", (event) => {
    if (event.detail?.intent === "create" && state.status !== ADMIN_DATA_STATES.STALE) dialogs.addPlayer(addButton);
  });

  dialogs.updateRoster(state, focusRoster);
  return { element: route };
}
