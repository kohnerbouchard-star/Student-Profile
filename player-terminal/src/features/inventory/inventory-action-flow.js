import { PlayerApi } from "../../api/player-api.js";
import { isEndpointEnabled } from "../../api/capabilities.js";
import { playerSafeErrorMessage } from "../../api/errors.js";
import { setButtonProcessing } from "../../core/dom.js";
import { createInventoryRedemptionDialog } from "./inventory-redemption-dialog.js";

function safeInventoryMessage(error, fallback) {
  const code = String(error?.code || "").trim().toUpperCase();
  const status = Number(error?.status || 0);
  if (code || status) return playerSafeErrorMessage({ status, code });
  return String(error?.message || fallback);
}

function notify(terminal, message, tone = "success") {
  if (typeof terminal?.showToast === "function") {
    terminal.showToast(message, tone);
    return;
  }
  globalThis.dispatchEvent?.(new CustomEvent("econovaria:player-toast", {
    detail: { message, tone }
  }));
}

export function installInventoryActionFlow({ mount, terminal, config }) {
  if (!(mount instanceof HTMLElement)) return { destroy() {} };
  if (!terminal || typeof terminal.refresh !== "function") {
    throw new TypeError("The inventory action flow requires an active player terminal.");
  }

  const freshness = terminal.freshness;
  const api = new PlayerApi(config, { freshness });
  const controls = new Set();
  let review = null;
  let destroyed = false;

  async function runAction(button, label, endpoint, payload, { committed, success, failure }) {
    const restore = setButtonProcessing(button, label);
    const restoreButton = () => {
      if (freshness && !controls.delete(restoreButton)) return;
      restore();
    };
    if (freshness) controls.add(restoreButton);
    let ticket;
    let committedResult = false;
    const current = () => !freshness || (!destroyed && freshness.isCurrent(ticket));
    try {
      api.setSession(config);
      ticket = freshness?.capture();
      const operation = await api.execute(endpoint, payload);
      if (!current()) return;
      if (committed) {
        committedResult = true;
        committed(operation.result);
      }
      if (!freshness) {
        success?.();
        await terminal.refresh();
        return;
      }
      const pending = terminal.refreshResources(operation.invalidatedResources);
      ticket = freshness.capture(operation.invalidatedResources);
      const result = await pending;
      if (!current() || !freshness.isCurrent(freshness.ticketFor(result))) return;
      success?.();
    } catch (error) {
      if (!committedResult && current() &&
        !(freshness && ["REQUEST_ABORTED", "REQUEST_SUPERSEDED"].includes(error?.code))) {
        failure(error);
      }
    } finally {
      restoreButton();
    }
  }

  async function useItem(button) {
    const itemKey = String(button.dataset.playerInventoryEffectUse || "").trim();
    if (!itemKey) return;
    await runAction(button, "Using", "itemEffectUse", {
      itemKey,
      idempotencyKey: `item-use-${itemKey}-${Date.now()}`
    }, {
      success: () => notify(terminal, "Item used."),
      failure: (error) => notify(terminal, safeInventoryMessage(error, "The item could not be used."), "error"),
    });
  }

  function redemptionItem(itemId) {
    const state = terminal.getState();
    if (state.status !== "ready" || state.route !== "inventory" ||
      !isEndpointEnabled(state.data?.capabilities, "inventoryUse")) return null;
    const item = state.data?.inventory?.items?.find(({ id }) => id === itemId);
    return item?.availableActions?.includes("inventory.redeem") &&
      Number.isSafeInteger(item.quantityAvailable) && item.quantityAvailable > 0 ? item : null;
  }

  function closeReview(restoreFocus = true) {
    if (!review) return;
    const { opener, itemId, dialog } = review;
    review = null;
    dialog.close();
    dialog.remove();
    if (!restoreFocus) return;
    const current = opener.isConnected ? opener : [...mount.querySelectorAll("[data-player-inventory-redeem]")]
      .find((button) => button.dataset.playerInventoryRedeem === itemId);
    if (current) current.focus();
    else {
      const fallback = mount.querySelector(".player-terminal-inventory-page h2");
      fallback?.setAttribute("tabindex", "-1");
      fallback?.focus();
    }
  }

  function openReview(opener) {
    if (review) return;
    const itemId = opener.dataset.playerInventoryRedeem;
    const item = redemptionItem(itemId);
    if (!item) return;
    let pending = false;
    let recorded = false;
    const ticket = freshness?.capture();
    const dialog = createInventoryRedemptionDialog({
      item,
      maximum: Math.min(item.quantityAvailable, 100),
      cancel() { if (!pending || recorded) closeReview(); },
      async submit({ quantity, note }) {
        if (pending || recorded || review?.dialog !== dialog.dialog ||
          (freshness && !freshness.isCurrent(ticket))) return;
        const current = redemptionItem(itemId);
        if (!current) {
          dialog.showMessage("Redemption is currently unavailable for this item.");
          return;
        }
        const maximum = Math.min(current.quantityAvailable, 100);
        dialog.setMaximum(maximum);
        if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > maximum || note.length > 1000) {
          dialog.showMessage(`Enter a whole quantity from 1 through ${maximum} and a note of at most 1,000 characters.`);
          return;
        }
        pending = true;
        dialog.showMessage("Sending request…");
        dialog.setPending(true);
        await runAction(dialog.submitButton, "Sending", "inventoryUse", { inventoryItemId: itemId, quantity, note }, {
          committed(result) {
            if (review?.dialog !== dialog.dialog) return;
            recorded = true;
            dialog.showReceipt(result);
          },
          failure(error) {
            if (review?.dialog === dialog.dialog) {
              dialog.showMessage(safeInventoryMessage(error, "The redemption request could not be submitted."));
            }
          },
        });
        pending = false;
        if (!recorded && review?.dialog === dialog.dialog) dialog.setPending(false);
      },
    });
    review = { opener, itemId, dialog: dialog.dialog, ticket };
    document.body.append(dialog.dialog);
    dialog.dialog.showModal();
  }

  const unsubscribe = terminal.subscribe?.((state) => {
    if (review && (state.status !== "ready" || state.route !== "inventory" ||
      (freshness && !freshness.isCurrent(review.ticket)))) closeReview(false);
  });

  function handleClick(event) {
    const useButton = event.target.closest?.("[data-player-inventory-effect-use]");
    if (useButton && mount.contains(useButton)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!useButton.disabled && useButton.getAttribute("aria-disabled") !== "true") {
        void useItem(useButton);
      }
      return;
    }

    const redeemButton = event.target.closest?.("[data-player-inventory-redeem]");
    if (redeemButton && mount.contains(redeemButton)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!redeemButton.disabled && redeemButton.getAttribute("aria-disabled") !== "true") {
        openReview(redeemButton);
      }
    }
  }

  mount.addEventListener("click", handleClick, true);
  return {
    destroy() {
      mount.removeEventListener("click", handleClick, true);
      unsubscribe?.();
      closeReview(false);
      if (freshness) {
        destroyed = true;
        for (const restore of controls) restore();
      }
    }
  };
}
