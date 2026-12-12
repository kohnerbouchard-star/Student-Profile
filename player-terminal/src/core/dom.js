function replaceButtonContents(button, label, includeSpinner = false) {
  button.replaceChildren();
  if (includeSpinner) {
    const spinner = document.createElement("span");
    spinner.className = "player-terminal-button-spinner";
    spinner.setAttribute("aria-hidden", "true");
    button.append(spinner);
  }
  const text = document.createElement("span");
  text.textContent = String(label || "");
  button.append(text);
}

export function setButtonProcessing(button, label = "Processing") {
  if (!(button instanceof HTMLButtonElement)) return () => {};
  const previousNodes = [...button.childNodes];
  const previousDisabled = button.disabled;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  button.classList.add("is-processing");
  replaceButtonContents(button, label, true);

  return (finalLabel = "") => {
    button.classList.remove("is-processing");
    button.removeAttribute("aria-busy");
    button.disabled = previousDisabled;
    if (finalLabel) replaceButtonContents(button, finalLabel);
    else button.replaceChildren(...previousNodes);
  };
}

export function focusFirstInteractive(root) {
  requestAnimationFrame(() => {
    if (!root || root.contains?.(document.activeElement)) return;
    root.querySelector("button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])")?.focus();
  });
}

export function focusableElements(root) {
  if (!(root instanceof HTMLElement)) return [];
  return [...root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])')]
    .filter((element) => !element.hidden && element.getAttribute("aria-hidden") !== "true" && element.getClientRects().length > 0);
}

export function selectorForElement(element) {
  if (!(element instanceof HTMLElement)) return "";
  if (element.id) return `#${CSS.escape(element.id)}`;
  if (element.closest("[data-player-notification-drawer]")) return '[data-player-local-action="toggle-notifications"]';
  if (element.closest(".player-terminal-mobile-sheet")) return '[data-player-local-action="toggle-mobile-menu"]';
  const attributes = [
    "data-player-local-action", "data-player-action", "data-route", "data-player-country",
    "data-player-news-category", "data-player-news-select", "data-player-news-link",
    "data-player-news-country", "data-player-news-ticker",
    "data-player-market-link", "data-player-market-select", "data-player-market-sector",
    "data-player-store-category", "data-player-contract-tab", "data-player-contract-select",
    "data-player-inventory-category", "data-player-inventory-inspect", "data-player-marketplace-category", "data-player-marketplace-select",
    "data-player-marketplace-cancel", "data-player-message-thread", "data-player-loan-offer",
    "data-player-crafting-recipe", "data-player-progression-tab", "data-player-skill-unlock",
    "data-player-reward-claim", "data-player-market-watchlist", "data-player-purchase",
    "data-player-contract-accept", "data-player-inventory-use", "data-player-inventory-recipes",
    "data-player-inventory-recipe", "data-player-inventory-acquisitions", "data-player-crafting-inventory-return",
    "data-player-inventory-crafting-acquisitions",
    "data-player-inventory-marketplace-acquisitions",
    "data-player-inventory-store-lookup", "data-player-inventory-store-item", "data-player-store-inventory-return",
    "data-player-inventory-contract-reward-lookup", "data-player-inventory-contract-lookup", "data-player-inventory-contract", "data-player-contract-inventory-return"
  ];
  for (const attribute of attributes) {
    const value = element.getAttribute(attribute);
    if (value !== null) return `[${attribute}="${CSS.escape(value)}"]`;
  }
  const form = element.closest("[data-player-form]");
  if (form?.dataset.playerForm) return `[data-player-form="${CSS.escape(form.dataset.playerForm)}"] button[type="submit"]`;
  return "";
}
