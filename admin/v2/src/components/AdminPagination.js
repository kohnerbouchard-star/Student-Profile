import { AdminActionButton } from "./AdminActionButton.js";
import { createElement } from "./dom.js";

export function AdminPagination({
  label,
  status,
  hasPrevious = false,
  hasNext = false,
  busy = false,
  onPrevious,
  onNext,
  className = "",
} = {}) {
  const previous = AdminActionButton({
    label: "Previous",
    icon: "chevronLeft",
    quiet: true,
    disabled: !hasPrevious || busy,
    onClick: onPrevious,
  });
  const next = AdminActionButton({
    label: "Next",
    icon: "chevronRight",
    quiet: true,
    disabled: !hasNext || busy,
    onClick: onNext,
  });
  return createElement("nav", {
    className: `admin-pagination${className ? ` ${className}` : ""}`,
    attrs: { "aria-label": label, "aria-busy": String(busy) },
    children: [
      createElement("p", { className: "admin-pagination__status", attrs: { role: "status" }, text: status }),
      createElement("div", { className: "admin-pagination__actions", children: [previous.element, next.element] }),
    ],
  });
}
