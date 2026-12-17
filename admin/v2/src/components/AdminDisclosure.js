import { createElement } from "./dom.js";

export function AdminDisclosure({ label, content, className = "admin-disclosure", open = false } = {}) {
  const summary = createElement("summary", { children: label });
  return createElement("details", {
    className,
    attrs: { open },
    children: [summary, content],
  });
}
