import { AdminDrawer } from "./AdminDrawer.js";
import { AdminField } from "./AdminField.js";
import { AdminIcon } from "./AdminIcon.js";
import { createElement } from "./dom.js";

function normalized(value) {
  return value.normalize("NFKC").toLocaleLowerCase().trim();
}

export function AdminWorkspaceFinder({ groups, onNavigate }) {
  const search = AdminField({ name: "admin-workspace-search", label: "Search workspaces", type: "search", autocomplete: "off" });
  const status = createElement("p", { className: "admin-workspace-finder__status", attrs: { role: "status" } });
  const results = createElement("nav", {
    className: "admin-workspace-finder__results",
    attrs: { "aria-label": "Matching workspaces" },
  });
  const help = createElement("details", {
    className: "admin-workspace-finder__help",
    children: [
      createElement("summary", { text: "Keyboard help" }),
      createElement("p", { text: "Down Arrow moves from search to the results. Use Tab to move through the links, Enter to open one, and Escape to close this panel." }),
    ],
  });
  const drawer = AdminDrawer({
    title: "Find a workspace",
    className: "admin-workspace-finder",
    initialFocus: search.control,
    content: [search.element, status, results, help],
  });
  let currentId;

  function renderResults() {
    const terms = normalized(search.getValue()).split(/\s+/u).filter(Boolean);
    const sections = [];
    let count = 0;
    for (const group of groups) {
      const items = group.items.filter((item) => {
        const candidate = normalized(`${group.label} ${item.label}`);
        return terms.every((term) => candidate.includes(term));
      });
      if (!items.length) continue;
      count += items.length;
      const list = createElement("ul", {
        children: items.map((item) => {
          const link = createElement("a", {
            className: "admin-workspace-finder__link",
            attrs: { href: item.href, "aria-current": item.id === currentId ? "page" : null },
            children: [
              AdminIcon({ name: item.icon || item.id, size: 18 }),
              createElement("span", { text: item.label }),
            ],
          });
          link.addEventListener("click", (event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            drawer.close();
            onNavigate(item.id);
          });
          return createElement("li", { children: link });
        }),
      });
      sections.push(createElement("section", {
        children: [createElement("h3", { text: group.label }), list],
      }));
    }
    status.textContent = count
      ? `${count} workspace${count === 1 ? "" : "s"}`
      : terms.length ? "No workspaces match your search." : "No workspaces are available for this class.";
    results.replaceChildren(...sections);
  }

  search.control.addEventListener("input", renderResults);
  search.control.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown") return;
    const first = results.querySelector("a");
    if (!first) return;
    event.preventDefault();
    first.focus();
  });

  return {
    open(opener, { routeId, className }) {
      currentId = routeId;
      search.setValue("");
      help.open = false;
      drawer.setDescription(className);
      renderResults();
      drawer.body.scrollTop = 0;
      drawer.open(opener);
    },
    destroy: drawer.destroy,
  };
}
