import { dispatchInvalidSession } from "../../core/dispatch-invalid-session.js";
import { escapeHtml } from "../../core/format.js";
import { appendChroniclePage } from "./chronicle-read-model.js";

const DISCLOSURE = "[data-chronicle-cash]";
const ACTION = "[data-chronicle-cash-action]";

function receiptId(delivery, receipt) {
  return `chronicle-cash-${delivery}-${receipt.receiptId}`;
}

function renderReceipt(delivery, receipt) {
  const amount = receipt.signedAmount.startsWith("-") ? receipt.signedAmount : `+${receipt.signedAmount}`;
  const date = receipt.postedAt.slice(0, 10);
  const time = receipt.postedAt.slice(11, -1);
  return `<li id="${escapeHtml(receiptId(delivery, receipt))}" tabindex="-1">
    <strong>${escapeHtml(`${amount} ${receipt.currencyCode}`)}</strong>
    <time datetime="${escapeHtml(receipt.postedAt)}"><span>${escapeHtml(date)}</span> <span>${escapeHtml(time)} UTC</span></time>
  </li>`;
}

export function installChronicleCash({ mount, terminal, config, api, allowed }) {
  const { ownerDocument: document } = mount;
  const { freshness } = terminal;
  const disclosures = new Map();

  function filter() {
    const state = terminal.getState();
    const view = state.data?.storyChronicleView;
    return allowed(state) && view?.section === "deliveries" ? view.filter : null;
  }

  function findHost(delivery) {
    return mount.querySelector(`[data-chronicle-cash="${CSS.escape(delivery)}"]`);
  }

  function isCurrent(entry) {
    try { api.syncFreshnessSession(); } catch { return false; }
    return entry.filter === filter() && disclosures.get(entry.delivery) === entry &&
      (!freshness || freshness.isCurrent(entry.ticket));
  }

  function retire(entry) {
    disclosures.delete(entry.delivery);
    entry.pending?.abort();
  }

  function paint(host, entry, recoveryId) {
    const { page, pending, error, message, delivery } = entry;
    const content = host.querySelector("[data-chronicle-cash-content]");
    const status = host.querySelector("[data-chronicle-cash-status]");
    const active = content.contains(document.activeElement) ? document.activeElement : null;
    const rows = page?.cash ?? [];
    const notice = pending ? "Loading posted Story cash…" : error || message;
    if (status.textContent !== notice) status.textContent = notice;
    content.setAttribute("aria-busy", String(Boolean(pending)));
    content.innerHTML = `${rows.length
      ? `<ul class="player-terminal-chronicle-cash-receipts" role="list" aria-label="Posted cash receipts">${rows.map((row) => renderReceipt(delivery, row)).join("")}</ul>`
      : page ? "<p>No posted Story cash activity for this delivery.</p>" : ""}
      ${error || page?.nextCursor ? `<button class="player-terminal-secondary-button" type="button"
        id="chronicle-cash-action-${escapeHtml(delivery)}" data-chronicle-cash-action aria-disabled="${Boolean(pending)}">
        ${error ? "Retry posted cash" : "Load more posted cash"}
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
    const cursor = entry.page?.nextCursor;
    const controller = new AbortController();
    entry.pending = controller;
    entry.message = "";
    // Keep the retry or pagination control in the tab order during the read.
    paint(host, entry);
    let recoveryId;
    try {
      const result = await api.request("storyChronicle", {
        payload: { section: "cash", delivery: entry.delivery, ...(cursor ? { cursor } : {}) },
        force: true,
        signal: controller.signal,
      });
      if (!isCurrent(entry) || !findHost(entry.delivery)?.open) return;
      const addedAt = entry.page?.cash.length ?? 0;
      entry.page = cursor ? appendChroniclePage(entry.page, result) : result;
      entry.error = "";
      if (cursor) entry.message = entry.page.cash.length > addedAt ? "More posted cash activity loaded." : "All posted cash activity is shown.";
      const row = entry.page.cash[addedAt] ?? entry.page.cash.at(-1);
      if (row) recoveryId = receiptId(entry.delivery, row);
    } catch (error) {
      if (!isCurrent(entry) || !findHost(entry.delivery)?.open || dispatchInvalidSession(error, config)) return;
      entry.error = cursor ? "More posted Story cash could not be loaded." : "Posted Story cash is unavailable.";
    } finally {
      entry.pending = null;
      const currentHost = isCurrent(entry) && findHost(entry.delivery);
      if (currentHost?.open) {
        const ownsActionFocus = currentHost.contains(document.activeElement) && document.activeElement.matches(ACTION);
        paint(currentHost, entry, ownsActionFocus ? recoveryId : null);
      }
    }
  }

  function showDisclosure(host) {
    if (!mount.contains(host)) return;
    const delivery = host.dataset.chronicleCash;
    const previous = disclosures.get(delivery);
    if (!host.open) {
      if (previous) {
        retire(previous);
        paint(host, { message: "" });
      }
      return;
    }
    const currentFilter = filter();
    if (previous || !currentFilter) return;
    api.setSession(config);
    const entry = { delivery, filter: currentFilter, ticket: freshness?.capture(["storyChronicle"]), error: "", message: "" };
    disclosures.set(delivery, entry);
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
    const button = event.target.closest?.(ACTION);
    const host = button?.closest(DISCLOSURE);
    const entry = disclosures.get(host?.dataset.chronicleCash);
    if (entry) void read(entry, host, button);
  }

  const unsubscribe = terminal.subscribeShellRender(() => {
    for (const entry of disclosures.values()) {
      const host = isCurrent(entry) && findHost(entry.delivery);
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
