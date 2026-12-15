import { escapeHtml } from "../../core/format.js";
import { marketValueLabel } from "./market-values.js";
import { marketObservationArchiveEnd, marketObservationKey, marketObservationUtcLabel } from "./price-history.js";
import {
  loadedMarketObservations, marketChartPointerDeparture, marketChartPointerInspection, previewMarketChartObservation, showMarketChartSelection,
} from "./market-chart-inspection.js";

const DISCLOSURE = "[data-player-market-observations]";
const PICKER = "#playerMarketObservationPicker";
const ROWS = "#playerMarketObservationRows";
const FOCUS_TARGETS = `${PICKER}, ${ROWS}, #playerMarketObservationSummary`;
const SELECTION = "[data-player-market-observation-selection]";
const filteredSelections = new WeakMap();
const ARCHIVE_PRICES = [["Open", "openDecimal"], ["High", "highDecimal"], ["Low", "lowDecimal"], ["Close", "closeDecimal"]];

function timeLabel(iso) {
  return `<time datetime="${escapeHtml(iso)}">${escapeHtml(marketObservationUtcLabel(iso))}</time>`;
}

function readablePrice(price) {
  return escapeHtml(price).replaceAll(",", ",<wbr>");
}

function archivePrices(record, currency) {
  if (ARCHIVE_PRICES.every(([, field]) => record[field] == null)) return "<small>Archived prices unavailable</small>";
  const terms = ARCHIVE_PRICES.map(([label, field]) => {
    const value = marketValueLabel(record[field] ?? null, undefined, currency);
    return `<div><dt>${label}</dt><dd>${readablePrice(value)}</dd></div>`;
  });
  return `<dl class="player-terminal-market-archive-prices" aria-label="Archived prices">${terms.join("")}</dl>`;
}

function observationRows(records, listingCurrency) {
  return records.map((record) => {
    const archive = record.resolution === "5m";
    const intervalEnd = marketObservationArchiveEnd(record);
    const end = intervalEnd ? ` <span>to ${timeLabel(intervalEnd)}</span>` : archive ? " <span>End time unavailable</span>" : "";
    const gap = record.gapBefore ? '<span class="player-terminal-observation-gap">Gap in loaded history before this observation</span>' : "";
    const price = marketValueLabel(record.priceDecimal, record.price, listingCurrency);
    return `<tr data-player-market-observation="${escapeHtml(marketObservationKey(record))}">
      <th scope="row">${gap}${timeLabel(record.createdAt)}${end}
        <small>${archive ? "5-minute archive" : "Recorded observation"}</small></th>
      <td><span data-player-market-observation-price>${readablePrice(price)}</span>${archive ? archivePrices(record, listingCurrency) : ""}</td>
    </tr>`;
  }).join("");
}

function observationOptions(records) {
  const totals = new Map();
  for (const { createdAt } of records) totals.set(createdAt, (totals.get(createdAt) || 0) + 1);
  const occurrences = new Map();
  const options = records.map((record) => {
    const { createdAt } = record;
    const count = (occurrences.get(createdAt) || 0) + 1;
    occurrences.set(createdAt, count);
    const detail = totals.get(createdAt) > 1 ? ` (${count} of ${totals.get(createdAt)})` : "";
    return `<option value="${escapeHtml(marketObservationKey(record))}">${escapeHtml(marketObservationUtcLabel(createdAt, { includeZone: false }) + detail)}</option>`;
  });
  return `<option value="">Choose a time</option>${options.join("")}`;
}

export function renderMarketObservationView(assetId, listingCurrency, records) {
  return `<details class="player-terminal-market-observations" data-player-market-observations="${escapeHtml(assetId)}" data-observation-currency="${escapeHtml(listingCurrency)}"${records.length ? "" : " hidden"}>
    <summary id="playerMarketObservationSummary">Recorded price data</summary>
    <div class="player-terminal-market-observation-content">
      <label for="playerMarketObservationPicker">Inspect an observation</label>
      <select id="playerMarketObservationPicker" aria-describedby="playerMarketObservationCoverage">${observationOptions(records)}</select>
      <p data-player-market-observation-selection role="status" hidden></p>
      <div id="playerMarketObservationRows" class="player-terminal-market-observation-rows" role="region" aria-label="Recorded price data" tabindex="0">
        <table aria-label="Price observations in the selected range" aria-describedby="playerMarketObservationCoverage">
          <thead><tr><th scope="col">Time</th><th scope="col">Price</th></tr></thead>
          <tbody>${observationRows(records, listingCurrency)}</tbody>
        </table>
      </div>
    </div>
  </details>`;
}

function selectedKey(panel) {
  return panel.querySelector(PICKER).value || filteredSelections.get(panel);
}

function selectObservation(panel, key, { revealRow = false, outOfRange = false, history } = {}) {
  const picker = panel.querySelector(PICKER);
  const status = panel.querySelector(SELECTION);
  const previouslySelected = panel.querySelector("[data-inspected]");
  const row = [...panel.querySelectorAll("[data-player-market-observation]")].find(({ dataset }) => dataset.playerMarketObservation === key);
  if (previouslySelected !== row) previouslySelected?.removeAttribute("data-inspected");
  row?.setAttribute("data-inspected", "");
  const value = row ? key : "";
  // Never restore a pin after the record leaves this listing's loaded history.
  filteredSelections.delete(panel);
  if (key && !row && !panel.hidden) {
    const loaded = history || loadedMarketObservations(panel.parentElement.querySelector("[data-player-market-chart-history]"));
    if (loaded.some((point) => marketObservationKey(point) === key)) filteredSelections.set(panel, key);
  }
  if (picker.value !== value) picker.value = value;
  const times = row && [...row.querySelectorAll("time")].map((time) => time.textContent).join(" to ");
  const outside = !panel.hidden && !row && Boolean(key || outOfRange);
  const message = row ? `${row.cells[0].querySelector("small").textContent} · ${times} · ${row.querySelector("[data-player-market-observation-price]").textContent}`
    : outside ? "The selected observation is outside the loaded data for this range." : "";
  if (status.textContent !== message) status.textContent = message;
  status.hidden = !message;
  status.toggleAttribute("data-observation-outside-range", outside);
  if (row && revealRow) panel.querySelector(ROWS).scrollTop = row.offsetTop;
  showMarketChartSelection(panel.parentElement.querySelector("[data-player-market-chart-history]"), value);
}

function reconcileRows(body, markup) {
  const incoming = body.cloneNode(false);
  incoming.innerHTML = markup;
  const nextRows = [...incoming.rows];
  const existing = new Map([...body.rows].map((row) => [row.dataset.playerMarketObservation, row]));
  for (const [index, next] of nextRows.entries()) {
    const previous = existing.get(next.dataset.playerMarketObservation);
    const row = previous?.innerHTML === next.innerHTML ? previous : next;
    if (body.rows[index] !== row) body.insertBefore(row, body.rows[index] || null);
  }
  while (body.rows.length > nextRows.length) body.deleteRow(-1);
}

export function updateMarketObservationView(root, records, currency, history) {
  const panel = root.querySelector(DISCLOSURE);
  if (!panel) return;
  const picker = panel.querySelector(PICKER);
  const key = selectedKey(panel);
  const options = observationOptions(records);
  if (picker.innerHTML !== options) picker.innerHTML = options;
  reconcileRows(panel.querySelector("tbody"), observationRows(records, currency));
  panel.hidden = records.length === 0;
  selectObservation(panel, key, { history, outOfRange: panel.querySelector(SELECTION).hasAttribute("data-observation-outside-range") });
}

export function installMarketObservationView({ mount, terminal }) {
  const document = mount.ownerDocument;
  let rendered = null;
  let focused = null;

  function onChartClick(event) {
    const picked = marketChartPointerInspection(event);
    const panel = rendered?.panel;
    if (!picked?.record || panel !== picked.frame.parentElement.querySelector(DISCLOSURE)) return;
    selectObservation(panel, marketObservationKey(picked.record), { revealRow: panel.open });
    rendered.scrollTop = panel.querySelector(ROWS).scrollTop;
  }

  function restoreChartSelection(event) {
    const frame = marketChartPointerDeparture(event);
    const panel = rendered?.panel;
    if (frame && panel === frame.parentElement.querySelector(DISCLOSURE)) {
      showMarketChartSelection(frame, panel.querySelector(PICKER).value);
    }
  }

  function onChange(event) {
    if (!event.target.matches?.(PICKER)) return;
    const panel = event.target.closest(DISCLOSURE);
    selectObservation(panel, event.target.value, { revealRow: true });
    if (rendered?.panel === panel) rendered.scrollTop = panel.querySelector(ROWS).scrollTop;
  }

  function rememberScroll(event) {
    if (event.target.matches?.(ROWS) && rendered?.panel.contains(event.target)) rendered.scrollTop = event.target.scrollTop;
  }

  function rememberFocus(event) {
    const control = event.target;
    focused = control.matches?.(FOCUS_TARGETS) && mount.contains(control) ? control : null;
    if (!rendered?.storyOpener || terminal.getState().modal) return;
    const opener = rendered.storyOpener;
    rendered.storyOpener = null;
    if (focused?.id === opener) {
      const { top, bottom } = focused.getBoundingClientRect();
      if (top < 0 || bottom > document.documentElement.clientHeight) focused.scrollIntoView({ block: "center", inline: "nearest" });
    }
  }

  function restoreView() {
    const state = terminal.getState();
    const panel = state.status === "ready" && state.route === "market" ? mount.querySelector(DISCLOSURE) : null;
    const previous = rendered;
    rendered = panel ? { panel, session: state.data.session, scrollTop: 0 } : null;
    if (!panel || !previous || previous.panel === panel || previous.session !== rendered.session
      || previous.panel.dataset.playerMarketObservations !== panel.dataset.playerMarketObservations
      || previous.panel.dataset.observationCurrency !== panel.dataset.observationCurrency) return;
    rendered.storyOpener = state.modal?.type === "storyCutscene" && previous.panel.contains(focused)
      ? focused.id : previous.storyOpener;
    panel.open = previous.panel.open;
    selectObservation(panel, selectedKey(previous.panel), {
      outOfRange: previous.panel.querySelector(SELECTION).hasAttribute("data-observation-outside-range"),
    });
    panel.querySelector(ROWS).scrollTop = previous.scrollTop;
    rendered.scrollTop = previous.scrollTop;
    if (panel.hidden || state.modal || state.ui?.mobileMenuOpen || state.ui?.notificationsOpen
      || !previous.panel.contains(focused) || document.activeElement !== document.body) return;
    const replacement = document.getElementById(focused.id);
    if (replacement && (panel.open || replacement.matches("summary"))) replacement.focus({ preventScroll: true });
  }

  mount.addEventListener("change", onChange);
  mount.addEventListener("click", onChartClick);
  mount.addEventListener("pointermove", previewMarketChartObservation);
  mount.addEventListener("pointerout", restoreChartSelection);
  mount.addEventListener("scroll", rememberScroll, true);
  document?.addEventListener("focusin", rememberFocus);
  const unsubscribe = terminal.subscribeShellRender?.(restoreView);
  restoreView();
  return () => {
    unsubscribe?.();
    document?.removeEventListener("focusin", rememberFocus);
    mount.removeEventListener("change", onChange);
    mount.removeEventListener("click", onChartClick);
    mount.removeEventListener("pointermove", previewMarketChartObservation);
    mount.removeEventListener("pointerout", restoreChartSelection);
    mount.removeEventListener("scroll", rememberScroll, true);
  };
}
