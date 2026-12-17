import { AdminIcon } from "./AdminIcon.js";
import { createElement, createId, setText } from "./dom.js";

export function AdminActionButton({
  label,
  icon = null,
  iconOnly = false,
  compact = false,
  quiet = false,
  tone = null,
  disabled = false,
  disabledReason = "",
  busy = false,
  busyLabel = "Working…",
  type = "button",
  action = "",
  dataset = {},
  onClick,
} = {}) {
  const iconControl = iconOnly && Boolean(icon);
  const reasonId = createId("admin-action-reason");
  const button = createElement("button", {
    className: iconControl ? "admin-icon-button" : `admin-button${quiet ? " admin-button--quiet" : ""}`,
    attrs: { type },
    dataset: { ...dataset, tone, action },
  });
  const reason = createElement("small", {
    className: "admin-action-control__reason",
    attrs: { id: reasonId },
    text: disabledReason || "",
  });
  const root = createElement("span", {
    className: "admin-action-control",
    dataset: { density: compact ? "compact" : null },
    children: [button, reason],
  });

  function render() {
    const activeLabel = busy ? busyLabel : label || "Action";
    if (iconControl) {
      button.setAttribute("aria-label", activeLabel);
      button.title = activeLabel;
    }
    button.replaceChildren(...[
      icon ? AdminIcon({ name: icon, size: 17 }) : null,
      !iconControl || busy ? document.createTextNode(activeLabel) : null,
    ].filter(Boolean));
    button.disabled = disabled || busy;
    button.setAttribute("aria-busy", String(busy));
    root.dataset.disabled = String(disabled || busy);
    const unavailableReason = disabled ? disabledReason : "";
    if (unavailableReason) button.setAttribute("aria-describedby", reasonId);
    else button.removeAttribute("aria-describedby");
    setText(reason, unavailableReason);
    reason.hidden = !unavailableReason;
  }

  render();
  if (typeof onClick === "function") button.addEventListener("click", onClick);

  return {
    element: root,
    button,
    setBusy(nextBusy, nextBusyLabel = busyLabel) {
      busy = Boolean(nextBusy);
      busyLabel = nextBusyLabel || busyLabel;
      render();
    },
    setDisabled(nextDisabled, nextReason = disabledReason) {
      disabled = Boolean(nextDisabled);
      disabledReason = nextReason || "";
      render();
    },
    setLabel(nextLabel) {
      label = String(nextLabel || "Action");
      render();
    },
  };
}
