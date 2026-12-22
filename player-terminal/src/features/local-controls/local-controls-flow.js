import { updateMarketChartRange } from "../market/market-history-view.js";

const MARKET_COMPACT = "(max-width: 67.5rem)";
const MARKET_SEARCH = '[data-player-local-action="market-search"]';
const MARKET_FIND = '[data-player-local-action="market-find-asset"]';

function list(value) {
  return Array.isArray(value) ? value : [];
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function bankingTransactionsCsv(transactions) {
  const rows = [["Date", "Description", "Category", "Amount", "Currency", "Status"]];
  for (const transaction of list(transactions)) {
    rows.push([
      transaction?.date,
      transaction?.description,
      transaction?.category,
      Number.isFinite(Number(transaction?.amount)) ? Number(transaction.amount) : "",
      transaction?.currencyCode,
      transaction?.status,
    ]);
  }
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export function marketRowMatchesQuery(text, query) {
  const term = String(query || "").trim().toLowerCase();
  return !term || String(text || "").toLowerCase().includes(term);
}

function marketSearchElements(mount) {
  return {
    button: mount.querySelector(MARKET_SEARCH),
    panel: mount.querySelector("[data-player-market-search-panel]"),
    input: mount.querySelector("[data-player-market-search]"),
    status: mount.querySelector("[data-player-market-search-status]"),
    empty: mount.querySelector("[data-player-market-search-empty]"),
    rows: [...mount.querySelectorAll(".player-terminal-asset-row")],
  };
}

function applyMarketSearch(mount, query) {
  const elements = marketSearchElements(mount);
  let visibleCount = 0;
  for (const row of elements.rows) {
    row.hidden = !marketRowMatchesQuery(row.textContent, query);
    if (!row.hidden) visibleCount += 1;
  }
  if (elements.empty) elements.empty.hidden = visibleCount !== 0;
  if (elements.status) {
    elements.status.textContent = String(query || "").trim()
      ? `${visibleCount} matching instrument${visibleCount === 1 ? "" : "s"}`
      : `${elements.rows.length} listed instrument${elements.rows.length === 1 ? "" : "s"}`;
  }
  return visibleCount;
}

function setMarketSearch(mount, elements, open, query) {
  elements.panel.hidden = !open;
  elements.button.setAttribute("aria-expanded", String(open));
  elements.input.value = query;
  applyMarketSearch(mount, query);
}

function focusMarketControl(control, reveal = false) {
  control.focus({ preventScroll: true });
  if (reveal) control.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
}

function downloadTransactions(terminal, runtime) {
  const transactions = terminal.getState()?.data?.banking?.transactions;
  if (!Array.isArray(transactions) || !transactions.length) {
    terminal.showToast("There are no posted transactions to export.", "amber");
    return false;
  }
  const csv = bankingTransactionsCsv(transactions);
  const BlobCtor = runtime.Blob;
  const createObjectUrl = runtime.URL?.createObjectURL?.bind(runtime.URL);
  const revokeObjectUrl = runtime.URL?.revokeObjectURL?.bind(runtime.URL);
  if (typeof BlobCtor !== "function" || typeof createObjectUrl !== "function") {
    terminal.showToast("Transaction export is unavailable in this browser.", "red");
    return false;
  }
  const href = createObjectUrl(new BlobCtor([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = runtime.document.createElement("a");
  anchor.href = href;
  anchor.download = `econovaria-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.hidden = true;
  runtime.document.body.append(anchor);
  anchor.click();
  anchor.remove();
  runtime.setTimeout(() => revokeObjectUrl?.(href), 0);
  terminal.showToast(`Exported ${transactions.length} posted transaction${transactions.length === 1 ? "" : "s"}.`, "green");
  return true;
}

export function installLocalControlsFlow({ mount, terminal, runtime = globalThis }) {
  if (!(mount instanceof HTMLElement)) return { destroy() {} };
  if (!terminal || typeof terminal.getState !== "function" || typeof terminal.showToast !== "function") {
    throw new TypeError("Local controls require an active player terminal.");
  }
  const marketCompact = runtime.matchMedia?.(MARKET_COMPACT);
  let searchOpener = MARKET_SEARCH;
  let destroyed = false;

  function arrangeMarket() {
    if (!marketCompact) return;
    const layout = mount.querySelector('[data-page="market"] .player-terminal-market-layout');
    const directory = layout?.querySelector(".player-terminal-asset-browser");
    const chart = layout?.querySelector(".player-terminal-chart-panel");
    const summary = layout?.parentElement.querySelector(".player-terminal-market-summary");
    if (!directory || !chart || !summary) return;
    const focused = mount.ownerDocument.activeElement;
    // Move only the surrounding panels. The selected chart and active trade
    // remain mounted while DOM order follows the one-column visual order.
    if (marketCompact.matches) {
      if (layout.nextElementSibling !== summary) layout.after(summary);
      if (directory.previousElementSibling !== chart) chart.after(directory);
    } else {
      if (summary.nextElementSibling !== layout) layout.before(summary);
      if (layout.firstElementChild !== directory) layout.prepend(directory);
    }
    if (directory.contains(focused) && mount.ownerDocument.activeElement !== focused) focusMarketControl(focused, true);
    if (!marketCompact.matches && focused?.matches(MARKET_FIND)) {
      const toggle = directory.querySelector(MARKET_SEARCH);
      if (toggle) focusMarketControl(toggle, true);
    }
  }

  function restoreMarketSelection(row) {
    const previous = marketSearchElements(mount);
    const query = previous.panel?.hidden === false ? previous.input?.value : undefined;
    const session = terminal.getState().data?.session;
    const id = row.dataset.playerMarketSelect;
    const listScroll = row.parentElement.scrollTop;
    // This capture listener runs before the shell's selection handler.
    runtime.setTimeout(() => {
      const state = terminal.getState();
      const heading = mount.querySelector("[data-player-market-selected-asset]");
      if (destroyed || state.route !== "market" || state.data?.session !== session || state.modal
        || heading?.dataset.playerMarketSelectedAsset !== id || heading.closest("[inert]")) return;
      const elements = marketSearchElements(mount);
      if (query !== undefined && elements.panel && elements.button && elements.input) {
        setMarketSearch(mount, elements, true, query);
      }
      const selectedRow = elements.rows.find((item) => item.dataset.playerMarketSelect === id);
      if (selectedRow) selectedRow.parentElement.scrollTop = listScroll;
      if (!marketCompact?.matches) return;
      // The shell first restores the clicked row. On compact screens only,
      // continue from that row to the selected chart after shell focus settles.
      runtime.requestAnimationFrame(() => {
        const { activeElement, body } = mount.ownerDocument;
        if (destroyed || !marketCompact.matches || !heading.isConnected || heading.closest("[inert]")
          || (activeElement !== body && activeElement !== selectedRow)) return;
        focusMarketControl(heading, true);
      });
    }, 0);
  }

  function handleClick(event) {
    const actionControl = event.target.closest?.("[data-player-local-action], [data-player-market-select]");
    if (!actionControl || actionControl.disabled || actionControl.getAttribute("aria-disabled") === "true") return;
    if (actionControl.dataset.playerMarketSelect !== undefined) {
      restoreMarketSelection(actionControl);
      return;
    }
    const action = actionControl.dataset.playerLocalAction;
    if (!["download-transactions", "market-search", "market-find-asset", "market-return-to-assets", "chart-range"].includes(action)) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    if (action === "download-transactions") downloadTransactions(terminal, runtime);
    if (action === "market-search" || action === "market-find-asset") {
      const elements = marketSearchElements(mount);
      if (!elements.panel || !elements.button || !elements.input) return;
      const find = action === "market-find-asset";
      const open = find || elements.panel.hidden;
      searchOpener = find ? MARKET_FIND : MARKET_SEARCH;
      setMarketSearch(mount, elements, open, open ? elements.input.value : "");
      focusMarketControl(open ? elements.input : elements.button, find);
    }
    if (action === "market-return-to-assets") {
      const directory = marketSearchElements(mount);
      const selectedRow = directory.rows.find((row) => !row.hidden && row.getAttribute("aria-pressed") === "true");
      const target = selectedRow || mount.querySelector("#playerMarketDirectoryHeading");
      if (target) focusMarketControl(target, true);
    }
    if (action === "chart-range") {
      const range = actionControl.dataset.range;
      if (terminal.setMarketChartRange) terminal.setMarketChartRange(range);
      else updateMarketChartRange(mount, range);
    }
  }

  function handleInput(event) {
    if (!event.target.matches?.("[data-player-market-search]")) return;
    applyMarketSearch(mount, event.target.value);
  }

  function handleKeyDown(event) {
    const searchPanel = event.target.closest?.("[data-player-market-search-panel]");
    if (event.key !== "Escape" || !searchPanel || searchPanel.hidden) return;
    const elements = marketSearchElements(mount);
    if (!elements.panel || !elements.button || !elements.input) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    setMarketSearch(mount, elements, false, "");
    const opener = searchOpener === MARKET_FIND && marketCompact?.matches ? mount.querySelector(MARKET_FIND) : elements.button;
    if (opener) focusMarketControl(opener, searchOpener === MARKET_FIND);
  }

  const unsubscribe = terminal.subscribeShellRender?.(arrangeMarket);
  marketCompact?.addEventListener("change", arrangeMarket);
  arrangeMarket();
  mount.addEventListener("click", handleClick, true);
  mount.addEventListener("input", handleInput, true);
  mount.addEventListener("keydown", handleKeyDown, true);
  return {
    destroy() {
      destroyed = true;
      unsubscribe?.();
      marketCompact?.removeEventListener("change", arrangeMarket);
      mount.removeEventListener("click", handleClick, true);
      mount.removeEventListener("input", handleInput, true);
      mount.removeEventListener("keydown", handleKeyDown, true);
    },
  };
}
