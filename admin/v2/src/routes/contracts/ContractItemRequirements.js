import { AdminField } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import {
  isContractItemQuantity,
  MAX_CONTRACT_ITEM_QUANTITY,
  MAX_CONTRACT_ITEM_REQUIREMENTS,
} from "../../core/contract-item-requirements.js";

function action(text, handler, attrs = {}) {
  const button = createElement("button", {
    className: "admin-button admin-button--quiet",
    attrs: { type: "button", ...attrs },
    text,
  });
  button.addEventListener("click", handler);
  return button;
}

export function ContractItemRequirements({ initial, readOptions, focusCompletionMode, purpose }) {
  const reward = purpose === "reward";
  const initialItems = new Map(initial?.map(({ itemKey, quantity }) => [itemKey, quantity]));
  const selected = new Map();
  const search = AdminField({
    name: reward ? "contractRewardItemSearch" : "contractItemSearch",
    label: reward ? "Reward item name" : "Item name", maxLength: 80,
  });
  const status = createElement("p", { attrs: { role: "status" }, text: "Search by item name or browse the class catalog." });
  const selectedStatus = createElement("p", { attrs: { role: "status" } });
  selectedStatus.hidden = true;
  const rows = createElement("ul", { className: "admin-contract-items__rows" });
  const results = createElement("ul", { className: "admin-contract-items__rows", attrs: { "aria-label": "Matching items" } });
  const errorMessage = createElement("p", { className: "admin-field__error", attrs: { role: "alert" } });
  const unavailable = createElement("p", { text: reward
    ? "Saved item rewards will be kept. Their details aren’t available to edit here."
    : "The last read didn’t include saved item details. Refresh Contracts to check them." });
  unavailable.hidden = initial !== null;
  const picker = createElement("div", { className: "admin-contract-items__picker" });
  const fieldset = createElement("fieldset", {
    className: "admin-contract-form__group admin-contract-items",
    children: [
      createElement("legend", { text: reward ? "Item rewards" : "Listed items" }),
      createElement("p", { text: reward
        ? "Choose Store items to issue as rewards after a Player completes this Contract."
        : "List the items you’ll check when reviewing submissions." }),
      unavailable, errorMessage, selectedStatus, rows, picker,
    ],
  });

  let searchRequest = null;
  let labelsRequest = null;
  let page = null;
  let activeQuery = "";
  let manual = true;
  let loading = false;
  let destroyed = false;
  let savedItemNumber = 0;

  function setError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = !message;
  }
  setError("");

  function addRow(itemKey, quantity, item = null) {
    const name = createElement("span");
    const availability = createElement("small");
    const savedItem = reward && !item ? `Saved reward item ${++savedItemNumber}` : "Item details unavailable";
    const quantityField = AdminField({
      name: reward ? "contractRewardItemQuantity" : "contractItemQuantity", label: "Quantity", type: "number",
      min: 1, max: MAX_CONTRACT_ITEM_QUANTITY, step: 1, value: String(quantity),
    });
    const remove = action("Remove", () => {
      selected.delete(itemKey);
      row.remove();
      fieldset.hidden = !manual && selected.size === 0;
      renderResults();
      const next = [...selected.values()].at(-1)?.quantity;
      if (next) next.control.focus();
      else if (!picker.hidden) search.control.focus();
      else focusCompletionMode?.();
      selectedStatus.hidden = false;
      selectedStatus.textContent = `Removed ${name.textContent}.`;
    });
    const row = createElement("li", {
      className: "admin-contract-items__row",
      children: [
        createElement("div", { className: "admin-contract-items__name", children: [name, availability] }),
        quantityField.element, remove,
      ],
    });
    function showItem(option, unavailableText = "") {
      const itemName = option?.name || savedItem;
      name.textContent = itemName;
      availability.textContent = option?.available === false ? "Unavailable in the class catalog" : unavailableText;
      availability.hidden = !availability.textContent;
      quantityField.control.setAttribute("aria-label", `Quantity for ${itemName}`);
      remove.setAttribute("aria-label", `Remove ${itemName}`);
      if (reward) quantityField.setReadOnly(option?.available !== true);
    }
    showItem(item, reward && !item ? "Checking catalog availability…" : "");
    selected.set(itemKey, { quantity: quantityField, showItem, saved: !item });
    rows.append(row);
    return quantityField;
  }

  initialItems.forEach((quantity, itemKey) => addRow(itemKey, quantity));

  async function loadSavedLabels() {
    if (!initialItems.size) return;
    if (!readOptions) {
      savedAvailability([], "Catalog availability could not be checked.");
      return;
    }
    labelsRequest = new AbortController();
    const { signal } = labelsRequest;
    try {
      const { items } = await readOptions({ purpose, itemKeys: [...initialItems.keys()], signal });
      if (signal.aborted || destroyed) return;
      savedAvailability(items, "Unavailable in the class catalog");
    } catch {
      if (!signal.aborted && !destroyed) savedAvailability([], "Catalog availability could not be checked.");
    }
  }

  function savedAvailability(items, unavailableText) {
    const options = new Map(items.map((item) => [item.itemKey, item]));
    for (const [key, row] of selected) {
      const option = options.get(key);
      if (row.saved && (option || reward)) row.showItem(option, option ? "" : unavailableText);
    }
  }

  function renderResults() {
    const options = page?.items || [];
    const atLimit = selected.size >= MAX_CONTRACT_ITEM_REQUIREMENTS;
    const nameCounts = new Map();
    for (const { name } of options) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
    results.replaceChildren(...options.map((item) => {
      const added = selected.has(item.itemKey);
      const catalogLabel = nameCounts.get(item.name) > 1 ? item.catalogKey : "";
      const accessibleName = catalogLabel ? `${item.name} (${catalogLabel})` : item.name;
      const add = action(added ? "Added" : "Add", () => {
        const quantity = addRow(item.itemKey, 1, item);
        renderResults();
        setError("");
        quantity.control.focus();
      }, { "aria-label": `${added ? "Added" : "Add"} ${accessibleName}` });
      add.disabled = added || atLimit || !item.available;
      return createElement("li", {
        className: "admin-contract-items__option",
        children: [
          createElement("div", { className: "admin-contract-items__name", children: [
            createElement("span", { text: item.name }),
            catalogLabel ? createElement("small", { text: catalogLabel }) : null,
          ] }),
          add,
        ],
      });
    }));
    more.hidden = !page?.nextAfter;
    more.disabled = loading;
  }

  async function find(query, after = "") {
    searchRequest?.abort();
    searchRequest = new AbortController();
    const { signal } = searchRequest;
    activeQuery = query;
    loading = true;
    status.textContent = "Finding items…";
    picker.setAttribute("aria-busy", "true");
    if (!after) page = null;
    renderResults();
    try {
      const result = await readOptions({ purpose, query, after, signal });
      if (signal.aborted || destroyed) return;
      page = result;
      status.textContent = page.items.length
        ? (page.nextAfter ? "More items are available." : "")
        : (query ? "No items match that name." : "There are no available items in this class.");
    } catch {
      if (!signal.aborted && !destroyed) status.textContent = "We couldn’t load items. Try searching again.";
    } finally {
      if (!signal.aborted && !destroyed) {
        loading = false;
        picker.setAttribute("aria-busy", "false");
        renderResults();
      }
    }
  }

  const findItems = () => void find(search.getValue().trim());
  const findButton = action(reward ? "Find reward items" : "Find items", findItems);
  const more = action(reward ? "Next reward items" : "Next items", () => {
    const after = page.nextAfter;
    search.control.focus();
    void find(activeQuery, after);
  });
  search.control.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    findItems();
  });
  picker.append(
    createElement("div", { className: "admin-contract-items__search", children: [search.element, findButton] }),
    status, results, more,
  );
  more.hidden = true;

  function clearErrors() {
    setError("");
    selected.forEach(({ quantity }) => quantity.setError(""));
  }

  function validate(errors) {
    if (!manual && selected.size) {
      setError("Remove the listed items before using a different completion mode.");
      return null;
    }
    const declarations = [];
    for (const [itemKey, { quantity }] of selected) {
      const value = Number(quantity.getValue());
      if (!isContractItemQuantity(value)) {
        const message = "Enter a positive whole number up to 2,147,483,647.";
        quantity.setError(message);
        errors.push({ fieldId: quantity.control.id, label: "Item quantity", message });
      }
      declarations.push({ itemKey, quantity: value });
    }
    const same = declarations.length === initialItems.size &&
      declarations.every(({ itemKey, quantity }) => initialItems.get(itemKey) === quantity);
    return same ? undefined : declarations;
  }

  function setCompletionMode(mode) {
    manual = reward || mode === "manual_review";
    fieldset.hidden = !manual && selected.size === 0;
    picker.hidden = !manual || initial === null || !readOptions;
  }

  if (reward) setCompletionMode(null);
  return {
    element: fieldset,
    start: loadSavedLabels,
    destroy() {
      destroyed = true;
      searchRequest?.abort();
      labelsRequest?.abort();
    },
    setCompletionMode,
    clearErrors,
    validate,
    setError,
    searchControl: search.control,
  };
}
