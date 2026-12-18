import { AdminField } from "../../components/index.js";
import { createElement } from "../../components/dom.js";

export function ContractItemRewardFields({ loadItems, storedItem }) {
  const itemField = AdminField({ name: "rewardItem", label: "Store item", type: "select", options: [] });
  const quantity = AdminField({ name: "rewardItemQuantity", label: "Item quantity", type: "number", min: 1, step: 1, value: storedItem?.quantity ?? 1 });
  const status = createElement("p", { attrs: { role: "status" } });
  const chooser = createElement("div", {
    className: "admin-contract-form__grid",
    attrs: { hidden: true },
    children: [itemField.element, quantity.element],
  });
  const loadButton = createElement("button", {
    className: "admin-button admin-button--quiet",
    attrs: { type: "button" },
    text: storedItem ? "Change item reward" : "Choose item reward",
  });
  const element = createElement("fieldset", {
    className: "admin-contract-form__group",
    children: [createElement("legend", { text: "Item reward" }), loadButton, status, chooser],
  });
  let controller = null;
  let items = [];
  let changed = false;

  function syncQuantity() {
    const item = items[Number(itemField.getValue()) - 1];
    quantity.setDisabled(!item, "Choose a Store item first.");
  }

  itemField.control.addEventListener("change", () => {
    changed = true;
    syncQuantity();
  });
  quantity.control.addEventListener("input", () => { changed = true; });

  loadButton.addEventListener("click", async () => {
    controller = new AbortController();
    const { signal } = controller;
    loadButton.disabled = true;
    status.textContent = "Loading Store items…";
    try {
      const available = await loadItems({ signal });
      if (signal.aborted) return;
      items = available;
      const existing = items.findIndex((item) => item.resourceId === storedItem?.storeItemId);
      itemField.control.replaceChildren(
        ...(storedItem && existing < 0 ? [
          createElement("option", { attrs: { value: "keep" }, text: "Keep current reward" }),
        ] : []),
        createElement("option", { attrs: { value: "" }, text: "No item reward" }),
        ...items.map((item, index) => createElement("option", {
          attrs: { value: index + 1 },
          text: `${item.name} · ${item.stockQuantity} in stock`,
        })),
      );
      if (existing >= 0) itemField.setValue(String(existing + 1));
      chooser.hidden = false;
      syncQuantity();
      status.textContent = storedItem && existing < 0
        ? "The current item is unavailable. It stays attached until you change the selection."
        : items.length ? "Items are taken from Store stock when rewards are issued." : "No active Store items are in stock.";
      loadButton.hidden = true;
      itemField.focus();
    } catch {
      if (signal.aborted) return;
      status.textContent = "Store items couldn’t load. Try again.";
      loadButton.disabled = false;
    }
  });

  return {
    element,
    destroy() { controller?.abort(); },
    read(addError) {
      quantity.setError("");
      if (!changed || itemField.getValue() === "keep") return undefined;
      const item = items[Number(itemField.getValue()) - 1];
      if (!item) return [];
      const count = Number(quantity.getValue());
      if (!Number.isSafeInteger(count) || count < 1 || count > item.stockQuantity) {
        addError(quantity, "Item quantity", `Enter a whole number from 1 to ${item.stockQuantity}.`);
      }
      return [{ storeItemId: item.resourceId, quantity: count, name: item.name }];
    },
  };
}
