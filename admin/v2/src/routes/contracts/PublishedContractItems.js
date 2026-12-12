import { createElement } from "../../components/dom.js";

export function isPublishedManualAssignment(contract, sourceType) {
  return sourceType === "teacher" && contract.completionMode === "manual_review"
    && Boolean(contract.publishedAt) && ["active", "paused", "completed", "expired"].includes(contract.status);
}

export function createPublishedContractItems(requirements, readOptions) {
  const labels = new Map();
  const views = new Set();
  let request = null;
  let destroyed = false;
  let status = "loading";

  function update() {
    for (const view of views) view();
  }

  async function load() {
    if (!requirements?.length || request || destroyed) return;
    const controller = new AbortController();
    request = controller;
    status = "loading";
    update();
    try {
      const { items } = await readOptions({ itemKeys: requirements.map(({ itemKey }) => itemKey), signal: controller.signal });
      if (controller.signal.aborted) return;
      for (const item of items) labels.set(item.itemKey, item);
      status = "ready";
    } catch {
      if (!controller.signal.aborted) status = "failed";
    } finally {
      if (request === controller) {
        request = null;
        update();
      }
    }
  }

  function view() {
    const heading = createElement("h3", { text: "Listed items", attrs: { tabindex: "-1" } });
    const message = createElement("p", { className: "admin-contract-listed-items__status", attrs: { role: "status" } });
    const retry = createElement("button", {
      className: "admin-button admin-button--quiet",
      attrs: { type: "button" },
      text: "Retry item names",
    });
    retry.addEventListener("click", () => {
      heading.focus();
      void load();
    });
    const rows = (requirements || []).map(({ itemKey, quantity }) => {
      const name = createElement("strong");
      const detail = createElement("small");
      const row = createElement("li", {
        children: [
          createElement("div", { children: [name, detail] }),
          createElement("span", { text: `Quantity ${quantity.toLocaleString("en-US")}` }),
        ],
      });
      return { itemKey, row, name, detail };
    });
    function render() {
      const nameCounts = new Map();
      for (const { itemKey } of rows) {
        const option = labels.get(itemKey);
        if (option) nameCounts.set(option.name, (nameCounts.get(option.name) || 0) + 1);
      }
      for (const { itemKey, name, detail } of rows) {
        const option = labels.get(itemKey);
        name.textContent = option?.name || (status === "loading" ? "Listed item" : "Item details unavailable");
        detail.textContent = [
          nameCounts.get(option?.name) > 1 ? option.catalogKey : "",
          option?.available === false ? "Unavailable in the class catalog" : "",
        ].filter(Boolean).join(" · ");
        detail.hidden = !detail.textContent;
      }
      message.textContent = requirements === null ? "The published item requirements could not be read."
        : !rows.length ? "No items listed."
        : status === "loading" ? "Loading item names…"
        : status === "failed" ? "Item names couldn’t be loaded."
        : "";
      message.hidden = !message.textContent;
      retry.hidden = !rows.length || status !== "failed" || !readOptions;
    }
    views.add(render);
    render();
    return {
      element: createElement("section", {
        className: "admin-contract-listed-items",
        attrs: { "aria-label": "Listed items" },
        children: [
          heading, message,
          rows.length ? createElement("ul", { children: rows.map(({ row }) => row) }) : null,
          retry,
        ],
      }),
      destroy() { views.delete(render); },
    };
  }

  return {
    view, load,
    destroy() {
      destroyed = true;
      request?.abort();
      request = null;
      views.clear();
    },
  };
}
