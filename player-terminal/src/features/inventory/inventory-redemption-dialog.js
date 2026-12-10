import { escapeHtml } from "../../core/format.js";

const statuses = new Map([
  ["pending", "Pending teacher review"],
  ["approved", "Approved"],
  ["rejected", "Rejected"],
  ["fulfilled", "Fulfilled"],
]);

export function createInventoryRedemptionDialog({ item, maximum, cancel, submit }) {
  const dialog = document.createElement("dialog");
  dialog.className = "player-terminal-inventory-redemption-dialog";
  dialog.setAttribute("data-player-terminal-root", "");
  dialog.setAttribute("aria-labelledby", "inventoryRedemptionTitle");
  dialog.innerHTML = `
    <header><h3 id="inventoryRedemptionTitle">Review redemption</h3></header>
    <form class="player-terminal-inventory-redemption-layout">
      <div class="player-terminal-inventory-redemption-body">
        <p><strong>${escapeHtml(item.name)}</strong></p>
        <p data-inventory-redemption-available>Up to ${maximum} per request</p>
        <label class="player-terminal-field">Quantity
          <input class="player-terminal-control-field" name="quantity" type="number" inputmode="numeric" required min="1" max="${maximum}" step="1" value="1" autofocus />
        </label>
        <label class="player-terminal-field">Optional note for the teacher
          <textarea class="player-terminal-control-field" name="note" maxlength="1000" rows="3"></textarea>
        </label>
        <p class="player-terminal-inventory-redemption-message" data-inventory-redemption-message role="alert"></p>
      </div>
      <footer>
        <button class="player-terminal-secondary-button" type="button" data-inventory-redemption-close>Cancel</button>
        <button class="player-terminal-primary-button" type="submit">Send request</button>
      </footer>
    </form>`;

  const quantity = dialog.querySelector('[name="quantity"]');
  const note = dialog.querySelector('[name="note"]');
  const cancelButton = dialog.querySelector("[data-inventory-redemption-close]");
  const submitButton = dialog.querySelector('button[type="submit"]');
  const message = dialog.querySelector("[data-inventory-redemption-message]");
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    cancel();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("[data-inventory-redemption-close]")) cancel();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const controls = [...dialog.querySelectorAll("input:enabled, textarea:enabled, button:enabled")];
    const index = controls.indexOf(document.activeElement);
    const next = event.shiftKey ? (index <= 0 ? controls.length - 1 : index - 1)
      : (index + 1) % controls.length;
    event.preventDefault();
    controls[next]?.focus();
  });
  dialog.addEventListener("submit", (event) => {
    event.preventDefault();
    submit({ quantity: Number(quantity.value), note: note.value.trim() });
  });

  function showReceipt(result) {
    const receipt = result?.redemption;
    const status = statuses.get(receipt?.status);
    const hasReceipt = /^red_[a-f0-9]{32}$/u.test(receipt?.id ?? "") && receipt.itemId === item.id
      && status && Number.isSafeInteger(receipt.quantity) && receipt.quantity > 0;
    dialog.innerHTML = `
      <header><h3 id="inventoryRedemptionTitle" tabindex="-1">Redemption receipt</h3></header>
      <div class="player-terminal-inventory-redemption-layout">
        <div class="player-terminal-inventory-redemption-body">
          <p><strong>${escapeHtml(item.name)}</strong></p>
          ${hasReceipt ? `<p role="status">${status}</p>
          <dl class="player-terminal-inventory-redemption-receipt">
            <div><dt>Quantity</dt><dd>${receipt.quantity}</dd></div>
            <div><dt>Reference</dt><dd>${escapeHtml(receipt.id)}</dd></div>
          </dl>` : '<p role="status">Receipt details are unavailable. Check Inventory before sending another request.</p>'}
        </div>
        <footer><button class="player-terminal-primary-button" type="button" data-inventory-redemption-close>Close receipt</button></footer>
      </div>`;
    dialog.querySelector("h3").focus();
  }

  return {
    dialog,
    submitButton,
    showReceipt,
    showMessage(text) { message.textContent = text; },
    setMaximum(value) {
      quantity.max = String(value);
      dialog.querySelector("[data-inventory-redemption-available]").textContent = `Up to ${value} per request`;
    },
    setPending(pending) {
      quantity.disabled = pending;
      note.disabled = pending;
      cancelButton.disabled = pending;
      if (pending) {
        message.setAttribute("tabindex", "-1");
        message.focus();
      } else if (message === document.activeElement) {
        submitButton.focus();
      }
    },
  };
}
