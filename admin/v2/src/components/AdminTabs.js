import { createElement, createId } from "./dom.js";

export function AdminTabs({ label, tabs = [], selectedId } = {}) {
  const tablist = createElement("div", {
    className: "admin-tabs__list",
    attrs: { role: "tablist", "aria-label": label },
  });
  const element = createElement("div", { className: "admin-tabs", children: tablist });
  const items = tabs.map(({ id, label: tabLabel, content }) => {
    const buttonId = createId("admin-tab");
    const panelId = createId("admin-tabpanel");
    const button = createElement("button", {
      className: "admin-button admin-button--quiet admin-tabs__tab",
      attrs: { type: "button", role: "tab", id: buttonId, "aria-controls": panelId, tabindex: "-1" },
      text: tabLabel,
    });
    const panel = createElement("section", {
      className: "admin-tabs__panel",
      attrs: { role: "tabpanel", id: panelId, "aria-labelledby": buttonId, tabindex: "0" },
      children: content,
    });
    tablist.append(button);
    element.append(panel);
    return { id, button, panel };
  });

  function focusIndex(index) {
    items.forEach(({ button }, entry) => { button.tabIndex = entry === index ? 0 : -1; });
    items[index]?.button.focus();
  }

  function select(index) {
    items.forEach(({ button, panel }, entry) => {
      const selected = index === entry;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      panel.hidden = !selected;
    });
  }

  items.forEach(({ button }, index) => {
    button.addEventListener("click", () => select(index));
    button.addEventListener("keydown", (event) => {
      const lastIndex = items.length - 1;
      const targets = {
        ArrowLeft: index === 0 ? lastIndex : index - 1,
        ArrowRight: index === lastIndex ? 0 : index + 1,
        Home: 0,
        End: lastIndex,
      };
      if (!Object.hasOwn(targets, event.key)) return;
      event.preventDefault();
      focusIndex(targets[event.key]);
    });
  });
  select(Math.max(0, items.findIndex((item) => item.id === selectedId)));
  return element;
}
