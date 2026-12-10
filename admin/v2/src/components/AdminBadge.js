import { AdminIcon } from "./AdminIcon.js";
import { createElement } from "./dom.js";

export function AdminBadge({ label, tone = "neutral", icon, className = "", dataset = {} } = {}) {
  return createElement("span", {
    className: `admin-badge${className ? ` ${className}` : ""}`,
    dataset: { tone, ...dataset },
    children: [icon ? AdminIcon({ name: icon, size: 14 }) : null, label],
  });
}
