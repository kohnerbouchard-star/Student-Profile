import {
  AdminField,
  AdminValidationSummary,
} from "../../components/index.js";
import { createElement, createId } from "../../components/dom.js";

const PLAYER_IDENTIFIER_PATTERN = /^[A-Z0-9:_-]+$/;
const ACCESS_CODE_PATTERN = /^[A-Z0-9-]+$/;

function normalizedCredential(value) {
  return String(value || "").trim().replace(/\s+/g, "").toUpperCase();
}

function actionButton(label, { quiet = false, action = "submit" } = {}) {
  return createElement("button", {
    className: `admin-button${quiet ? " admin-button--quiet" : ""}`,
    attrs: { type: action === "submit" ? "submit" : "button" },
    dataset: { dialogAction: action },
    text: label,
  });
}

function createFormShell({ fields, submitLabel, onCancel, onSubmit, validate, describeFailure, onReviewEnd }) {
  const summary = AdminValidationSummary();
  const form = createElement("form", {
    className: "admin-players-form",
    attrs: { id: createId("admin-players-form"), novalidate: true },
  });
  const grid = createElement("div", {
    className: "admin-players-form__grid",
    children: fields.map((field) => field.element),
  });
  form.append(summary.element, grid);

  const cancel = actionButton("Cancel", { quiet: true, action: "cancel" });
  const submit = actionButton(submitLabel, { action: "submit" });
  submit.setAttribute("form", form.id);
  const footer = createElement("div", {
    className: "admin-players-form__actions",
    children: [cancel, submit],
  });

  let destroyed = false;
  let busy = false;
  let notice;

  function setBusy(nextBusy) {
    busy = Boolean(nextBusy);
    fields.forEach((field) => field.setDisabled(busy));
    cancel.disabled = busy;
    submit.disabled = busy;
    submit.textContent = busy ? "Saving…" : submitLabel;
    form.setAttribute("aria-busy", busy ? "true" : "false");
  }

  function clearErrors() {
    notice?.element.remove();
    fields.forEach((field) => field.setError(""));
    summary.setErrors([]);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy || destroyed || submit.disabled) return;
    clearErrors();
    const result = validate();
    if (result.errors.length) {
      result.errors.forEach(({ field, message }) => field.setError(message));
      summary.setErrors(result.errors.map(({ field, label, message }) => ({
        fieldId: field.control.id,
        label,
        message,
      })), { focus: true });
      return;
    }

    setBusy(true);
    let response;
    try { response = await onSubmit(result.value); }
    catch (error) { response = { ok: false, error }; }
    if (destroyed || response?.ok === true) return;
    setBusy(false);
    if (!describeFailure) return;
    const { title, message, stop } = describeFailure(response?.error);
    notice = AdminValidationSummary({ title });
    form.prepend(notice.element);
    if (stop) {
      // The reset endpoint cannot replay a previous receipt. Do not offer another
      // submission after a lost response, even by pressing Enter in a field.
      submit.disabled = true;
      submit.hidden = true;
      cancel.textContent = "Close";
      fields.forEach((field) => { field.control.value = ""; });
      grid.remove();
      onReviewEnd?.();
    }
    notice.setErrors([{ message }], { focus: true });
  }

  function handleCancel() {
    if (!busy && !destroyed) onCancel();
  }

  form.addEventListener("submit", handleSubmit);
  cancel.addEventListener("click", handleCancel);

  return {
    element: form,
    footer,
    fields,
    setBusy,
    destroy() {
      destroyed = true;
      form.removeEventListener("submit", handleSubmit);
      cancel.removeEventListener("click", handleCancel);
    },
  };
}

export function CreatePlayerForm({
  onCancel = () => {},
  onSubmit = async () => ({ ok: false }),
} = {}) {
  const displayName = AdminField({
    name: "displayName",
    label: "Player name",
    required: true,
    autocomplete: "off",
    hint: "This name appears on the roster and in the game.",
  });
  const rosterLabel = AdminField({
    name: "rosterLabel",
    label: "Roster label",
    autocomplete: "off",
    hint: "Optional. Add a label to help identify this player on the roster.",
  });
  const playerIdentifier = AdminField({
    name: "playerIdentifier",
    label: "Player ID / RFID card",
    required: true,
    autocomplete: "off",
    hint: "Scan the card or enter up to 128 letters, numbers, colons, underscores or hyphens.",
  });
  const accessCode = AdminField({
    name: "accessCode",
    label: "Access Code",
    type: "password",
    required: true,
    autocomplete: "new-password",
    hint: "Use up to 128 letters, numbers or hyphens. You can’t view the code after you save it.",
  });

  return createFormShell({
    fields: [displayName, rosterLabel, playerIdentifier, accessCode],
    submitLabel: "Create Player",
    onCancel,
    onSubmit,
    validate() {
      const errors = [];
      const name = displayName.getValue().trim();
      const identifier = normalizedCredential(playerIdentifier.getValue());
      const code = normalizedCredential(accessCode.getValue());
      if (!name) errors.push({ field: displayName, label: "Player name", message: "Enter the Player name." });
      if (!identifier) {
        errors.push({ field: playerIdentifier, label: "Player ID / RFID card", message: "Enter the Player ID or scan the RFID card." });
      } else if (identifier.length > 128 || !PLAYER_IDENTIFIER_PATTERN.test(identifier)) {
        errors.push({ field: playerIdentifier, label: "Player ID / RFID card", message: "Use up to 128 letters, numbers, colons, underscores, or hyphens." });
      }
      if (!code) {
        errors.push({ field: accessCode, label: "Access Code", message: "Enter an Access Code." });
      } else if (code.length > 128 || !ACCESS_CODE_PATTERN.test(code)) {
        errors.push({ field: accessCode, label: "Access Code", message: "Use up to 128 letters, numbers, or hyphens." });
      }
      return {
        errors,
        value: {
          displayName: name,
          rosterLabel: rosterLabel.getValue().trim() || null,
          playerIdentifier: identifier,
          accessCode: code,
        },
      };
    },
  });
}

export function PlayerProfileForm({
  player,
  onCancel = () => {},
  onSubmit = async () => ({ ok: false }),
} = {}) {
  const profile = player?.adminProfile || {};
  const displayName = AdminField({
    name: "displayName",
    label: "Staff display label",
    value: profile.displayName || player?.displayName || "",
    required: true,
    autocomplete: "off",
    hint: "This label won’t change the name the player sees.",
  });
  const status = AdminField({
    name: "status",
    label: "Staff status label",
    value: profile.status || player?.status || "",
    autocomplete: "off",
    hint: "This label won’t change the player’s account status.",
  });
  const countryAssignment = AdminField({
    name: "countryAssignment",
    label: "Staff country note",
    value: profile.countryAssignment || player?.countryName || "",
    autocomplete: "off",
    hint: "This note won’t change the player’s country.",
  });
  const adminNote = AdminField({
    name: "adminNote",
    label: "Staff note",
    type: "textarea",
    value: profile.adminNote || "",
    autocomplete: "off",
    hint: "Only staff can see this note.",
  });

  return createFormShell({
    fields: [displayName, status, countryAssignment, adminNote],
    submitLabel: "Save staff labels",
    onCancel,
    onSubmit,
    validate() {
      const name = displayName.getValue().trim();
      const errors = name
        ? []
        : [{ field: displayName, label: "Staff display label", message: "Enter a display label." }];
      return {
        errors,
        value: {
          displayName: name,
          status: status.getValue().trim().toLowerCase(),
          countryAssignment: countryAssignment.getValue().trim(),
          adminNote: adminNote.getValue().trim() || null,
        },
      };
    },
  });
}

function signInFailure(error) {
  switch (error?.code) {
    case "INACTIVE_PLAYER":
      return { title: "Sign-in details unchanged", message: "Only active players can receive new sign-in details.", stop: true };
    case "NOT_FOUND":
      return { title: "Sign-in details unchanged", message: "Check the selected class and refresh the roster to see whether this player is still active.", stop: true };
    case "PERMISSION_DENIED":
    case "MFA_REQUIRED":
    case "SESSION_REQUIRED":
    case "GAME_CONTEXT_REQUIRED":
      return { title: "Sign-in details unchanged", message: error.userMessage, stop: true };
    case "CONFLICT":
    case "VALIDATION_FAILED":
    case "INVALID_REQUEST":
      return { title: "Sign-in details unchanged", message: "Check the player’s account status and the new sign-in details." };
    case "RATE_LIMITED":
      return { title: "Too many requests", message: "Please wait before changing sign-in details." };
    default:
      return {
        title: "Change unconfirmed",
        message: "Ask the player to try signing in privately before another change.",
        stop: true,
      };
  }
}

export function PlayerCredentialForm({
  onCancel = () => {},
  onReviewEnd,
  onSubmit = async () => ({ ok: false }),
} = {}) {
  const playerIdentifier = AdminField({
    name: "playerIdentifier",
    label: "New Player ID / RFID card",
    autocomplete: "off",
    hint: "Changing only the ID keeps the current code and leaves the player signed in. Leave blank to keep the ID.",
  });
  const accessCode = AdminField({
    name: "accessCode",
    label: "New Access Code",
    type: "password",
    autocomplete: "new-password",
    hint: "You can’t view the current access code. Setting a new one signs this player out of this class on all devices. Leave blank to keep the code.",
  });

  return createFormShell({
    fields: [playerIdentifier, accessCode],
    submitLabel: "Update credentials",
    describeFailure: signInFailure,
    onReviewEnd,
    onCancel,
    onSubmit,
    validate() {
      const errors = [];
      const identifier = normalizedCredential(playerIdentifier.getValue());
      const code = normalizedCredential(accessCode.getValue());
      if (!identifier && !code) {
        errors.push({ field: playerIdentifier, label: "Player credentials", message: "Enter a new Player ID or a new Access Code." });
      }
      if (identifier && (identifier.length > 128 || !PLAYER_IDENTIFIER_PATTERN.test(identifier))) {
        errors.push({ field: playerIdentifier, label: "New Player ID / RFID card", message: "Use up to 128 letters, numbers, colons, underscores, or hyphens." });
      }
      if (code && (code.length > 128 || !ACCESS_CODE_PATTERN.test(code))) {
        errors.push({ field: accessCode, label: "New Access Code", message: "Use up to 128 letters, numbers, or hyphens." });
      }
      return {
        errors,
        value: {
          ...(identifier ? { playerIdentifier: identifier } : {}),
          ...(code ? { accessCode: code } : {}),
        },
      };
    },
  });
}
