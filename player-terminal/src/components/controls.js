import { escapeHtml } from "../core/format.js";
import { icon } from "./icons.js";

const buttonClasses = {
  primary: "player-terminal-primary-button",
  secondary: "player-terminal-secondary-button",
  icon: "player-terminal-icon-button",
  choice: "player-terminal-control-choice",
};

export function renderPlayerButton({
  label, variant = "secondary", iconName = "", submit = false, disabled = false,
  pressed, expanded, ariaDisabled, controls = "", data = {},
}) {
  const variantClass = buttonClasses[variant] || buttonClasses.secondary;
  const iconOnly = variant === "icon";
  const selectedClass = variant === "choice" && pressed ? " active" : "";
  const accessibility = [
    iconOnly ? ` aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"` : "",
    pressed === undefined ? "" : ` aria-pressed="${Boolean(pressed)}"`,
    expanded === undefined ? "" : ` aria-expanded="${Boolean(expanded)}"`,
    ariaDisabled ? ' aria-disabled="true"' : "",
    controls ? ` aria-controls="${escapeHtml(controls)}"` : "",
  ].join("");
  const hooks = Object.entries(data)
    .filter(([key]) => /^[a-z][a-z0-9-]*$/.test(key))
    .map(([key, value]) => ` data-${key}${value === null ? "" : `="${escapeHtml(value)}"`}`)
    .join("");
  return `<button class="player-terminal-control ${variantClass}${selectedClass}" type="${submit ? "submit" : "button"}"${disabled ? " disabled" : ""}${hooks}${accessibility}>${iconName ? icon(iconName) : ""}${iconOnly ? "" : `${iconName ? " " : ""}${escapeHtml(label)}`}</button>`;
}

export function firstInvalidPlayerField(form) {
  return form.querySelector("input:invalid, select:invalid, textarea:invalid");
}

const formErrors = new WeakMap();
let nextErrorId = 0;

export function clearFormError(form) {
  const current = formErrors.get(form);
  if (!current) return;
  const { error, field, previousInvalid } = current;
  if (field) {
    const descriptions = (field.getAttribute("aria-describedby") || "").split(/\s+/).filter((id) => id && id !== error.id);
    if (descriptions.length) field.setAttribute("aria-describedby", descriptions.join(" "));
    else field.removeAttribute("aria-describedby");
    if (previousInvalid === null) field.removeAttribute("aria-invalid");
    else field.setAttribute("aria-invalid", previousInvalid);
  }
  error.remove();
  formErrors.delete(form);
}

export function showFormError(form, message, field = null) {
  clearFormError(form);
  const error = document.createElement("p");
  error.className = "player-terminal-form-error";
  error.dataset.playerFormError = "true";
  error.id = `player-form-error-${++nextErrorId}`;
  error.setAttribute("role", "alert");
  error.textContent = message;
  form.prepend(error);
  const previousInvalid = field?.getAttribute("aria-invalid") ?? null;
  if (field) {
    const description = field.getAttribute("aria-describedby");
    field.setAttribute("aria-describedby", description ? `${description} ${error.id}` : error.id);
    field.setAttribute("aria-invalid", "true");
  }
  formErrors.set(form, { error, field, previousInvalid });
}
