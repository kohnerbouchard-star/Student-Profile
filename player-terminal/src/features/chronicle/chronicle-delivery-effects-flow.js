import { dispatchInvalidSession } from "../../core/dispatch-invalid-session.js";
import { escapeHtml } from "../../core/format.js";
import { CHRONICLE_DELIVERY_EFFECTS } from "./chronicle-delivery-effects-view.js";
import { appendChroniclePage, canReadPendingStoryChoices } from "./chronicle-read-model.js";

const DISCLOSURE = "[data-chronicle-effect][data-chronicle-delivery]";
const ACTION = "[data-chronicle-effect-action]";

function disclosureKey(host) {
  return `${host.dataset.chronicleEffect}-${host.dataset.chronicleDelivery}`;
}

function receiptElementId(entry, receipt) {
  return `chronicle-${entry.key}-${receipt.receiptId ?? receipt.storyContractRef}`;
}

export function installChronicleDeliveryEffects({ mount, terminal, config, api, allowed }) {
  const { ownerDocument: document } = mount;
  const { freshness } = terminal;
  const disclosures = new Map();

  function filter() {
    const state = terminal.getState();
    const view = state.data?.storyChronicleView;
    return allowed(state) && view?.section === "deliveries" ? view.filter : null;
  }

  function findHost({ section, delivery }) {
    return mount.querySelector(`[data-chronicle-effect="${CSS.escape(section)}"][data-chronicle-delivery="${CSS.escape(delivery)}"]`);
  }

  function isCurrent(entry) {
    try { api.syncFreshnessSession(); } catch { return false; }
    return entry.filter === filter() && disclosures.get(entry.key) === entry &&
      (!freshness || freshness.isCurrent(entry.ticket));
  }

  function retire(entry) {
    disclosures.delete(entry.key);
    entry.pending?.abort();
  }

  function paint(host, entry, recoveryId) {
    const { page, pending, error, message, section, presentation } = entry;
    const content = host.querySelector("[data-chronicle-effect-content]");
    const status = host.querySelector("[data-chronicle-effect-status]");
    const active = content.contains(document.activeElement) ? document.activeElement : null;
    const rows = page?.[section] ?? [];
    const canOpenContracts = section === "linked" && canReadPendingStoryChoices(terminal.getState().data?.capabilities);
    const notice = pending ? presentation.loading : error || message;
    if (status.textContent !== notice) status.textContent = notice;
    content.setAttribute("aria-busy", String(Boolean(pending)));
    content.innerHTML = `${rows.length
      ? `<ul class="player-terminal-chronicle-effect-receipts" role="list" aria-label="${presentation.list}">${rows.map((row) => {
        const id = receiptElementId(entry, row);
        return `<li id="${escapeHtml(id)}" tabindex="-1">${presentation.renderReceipt(row, { receiptElementId: id, canOpenContracts })}</li>`;
      }).join("")}</ul>`
      : page ? `<p>${presentation.empty}</p>` : ""}
      ${error || page?.nextCursor ? `<button class="player-terminal-secondary-button" type="button"
        id="chronicle-effect-action-${escapeHtml(entry.key)}" data-chronicle-effect-action aria-disabled="${Boolean(pending)}">
        ${error ? "Retry" : "Load more"} ${presentation.action}
      </button>` : ""}`;
    if (!active) return;
    const replacement = document.getElementById(recoveryId || active.id);
    const target = host.contains(replacement) ? replacement : host.querySelector("summary");
    target.focus({ preventScroll: true });
    if (recoveryId) target.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  async function read(entry, host, button) {
    if (!host.open || entry.pending || !isCurrent(entry)) return;
    button?.focus({ preventScroll: true });
    const { section, delivery, presentation } = entry;
    const cursor = entry.page?.nextCursor;
    const controller = new AbortController();
    entry.pending = controller;
    entry.message = "";
    // Keep the retry or pagination control in the tab order during the read.
    paint(host, entry);
    let recoveryId;
    try {
      const result = await api.request("storyChronicle", {
        payload: { section, delivery, ...(cursor ? { cursor } : {}) },
        force: true,
        signal: controller.signal,
      });
      if (!isCurrent(entry) || !findHost(entry)?.open) return;
      const addedAt = entry.page?.[section].length ?? 0;
      entry.page = cursor ? appendChroniclePage(entry.page, result) : result;
      entry.error = "";
      const rows = entry.page[section];
      if (cursor) entry.message = rows.length > addedAt ? presentation.moreLoaded : presentation.end;
      const row = rows[addedAt] ?? rows.at(-1);
      if (row) recoveryId = receiptElementId(entry, row);
    } catch (error) {
      if (!isCurrent(entry) || !findHost(entry)?.open || dispatchInvalidSession(error, config)) return;
      entry.error = cursor ? presentation.moreUnavailable : presentation.unavailable;
    } finally {
      entry.pending = null;
      const currentHost = isCurrent(entry) && findHost(entry);
      if (currentHost?.open) {
        const ownsActionFocus = currentHost.contains(document.activeElement) && document.activeElement.matches(ACTION);
        paint(currentHost, entry, ownsActionFocus ? recoveryId : null);
      }
    }
  }

  function showDisclosure(host) {
    if (!mount.contains(host)) return;
    const key = disclosureKey(host);
    const previous = disclosures.get(key);
    if (!host.open) {
      if (previous) {
        retire(previous);
        paint(host, { section: previous.section, message: "" });
      }
      return;
    }
    const currentFilter = filter();
    const { chronicleEffect: section, chronicleDelivery: delivery } = host.dataset;
    if (previous || !currentFilter || !Object.hasOwn(CHRONICLE_DELIVERY_EFFECTS, section)) return;
    api.setSession(config);
    const entry = { key, section, delivery, filter: currentFilter, presentation: CHRONICLE_DELIVERY_EFFECTS[section],
      ticket: freshness?.capture(["storyChronicle"]), error: "", message: "" };
    disclosures.set(key, entry);
    void read(entry, host);
  }

  function onToggle(event) {
    if (event.target.matches?.(DISCLOSURE)) showDisclosure(event.target);
  }

  function onClick(event) {
    const summary = event.target.closest?.(`${DISCLOSURE} > summary`);
    if (summary && !event.defaultPrevented) {
      // Record activation before a shell render can replace the details and its pending toggle event.
      event.preventDefault();
      const host = summary.parentElement;
      host.open = !host.open;
      showDisclosure(host);
      return;
    }
    const linkedButton = event.target.closest?.("[data-chronicle-linked-choice]");
    if (linkedButton) {
      const host = linkedButton.closest(DISCLOSURE);
      const entry = host && disclosures.get(disclosureKey(host));
      if (host?.open && entry?.section === "linked" && isCurrent(entry)) {
        const choice = entry.page?.linked.find((row) => row.state === "pending" && row.storyContractRef === linkedButton.dataset.chronicleLinkedChoice);
        if (choice) terminal.openLinkedStoryContract(choice.contractKey, choice.storyContractRef);
      }
      return;
    }
    const button = event.target.closest?.(ACTION);
    const host = button?.closest(DISCLOSURE);
    const entry = host && disclosures.get(disclosureKey(host));
    if (entry) void read(entry, host, button);
  }

  const unsubscribe = terminal.subscribeShellRender(() => {
    for (const entry of disclosures.values()) {
      const host = isCurrent(entry) && findHost(entry);
      if (!host) retire(entry);
      else {
        host.open = true;
        paint(host, entry);
      }
    }
  });
  mount.addEventListener("toggle", onToggle, true);
  mount.addEventListener("click", onClick);
  return {
    destroy() {
      unsubscribe();
      mount.removeEventListener("toggle", onToggle, true);
      mount.removeEventListener("click", onClick);
      for (const entry of disclosures.values()) retire(entry);
    },
  };
}
