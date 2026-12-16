import { marketValueLabel } from "./market-values.js";
import {
  marketHistoryChart, marketObservationArchiveEnd, marketObservationKey, marketObservationUtcLabel,
  normalizeMarketObservations,
} from "./price-history.js";

const FRAME = "[data-player-market-chart-history]";
const PLOT = "[data-player-market-chart-plot]";
const GUIDE = "[data-player-market-chart-guide]";
const CAPTION = "[data-player-market-chart-inspection]";
const INSPECTION_HINT = "Point to or tap the chart to inspect a recorded price.";
const POINTER_TOLERANCE_PX = 18;
const projections = new WeakMap();

export function renderMarketChartGuide() {
  return `<g class="player-terminal-chart-guide" data-player-market-chart-guide aria-hidden="true" hidden>
    <path d="" vector-effect="non-scaling-stroke"/>
    <circle r="5" cx="0" cy="0" vector-effect="non-scaling-stroke"/>
  </g>`;
}

export function renderMarketChartInspection(hasChart) {
  return `<p class="player-terminal-chart-inspection" data-player-market-chart-inspection aria-hidden="true"${hasChart ? "" : " hidden"}>${INSPECTION_HINT}</p>`;
}

export function rememberMarketChartProjection(frame, records) {
  projections.set(frame, records);
}

function projectionFor(frame) {
  if (!projections.has(frame)) {
    let observations;
    try {
      observations = JSON.parse(frame.dataset.playerMarketChartHistory);
    } catch {
      observations = [];
    }
    const range = frame.dataset.playerMarketChartRange;
    const chart = marketHistoryChart(normalizeMarketObservations(observations), range);
    rememberMarketChartProjection(frame, chart?.records || []);
  }
  return projections.get(frame);
}

function paintInspection(frame, record) {
  const guide = frame.querySelector(GUIDE);
  const caption = frame.querySelector(CAPTION);
  if (!guide || !caption) return;
  if (record) {
    const { x, y } = record;
    guide.querySelector("path").setAttribute("d", `M${x},18V242M18,${y}H702`);
    const marker = guide.querySelector("circle");
    marker.setAttribute("cx", String(x));
    marker.setAttribute("cy", String(y));
  }
  guide.toggleAttribute("hidden", !record);
  guide.setAttribute("data-observation-key", record ? marketObservationKey(record) : "");
  const label = record && marketObservationUtcLabel(record.createdAt);
  const end = record && marketObservationArchiveEnd(record);
  const time = end ? `${label} to ${marketObservationUtcLabel(end)} · 5-minute archive` : label;
  const value = record && marketValueLabel(record.priceDecimal, record.price, frame.dataset.playerMarketChartCurrency);
  const text = record ? `${time} · ${value}` : INSPECTION_HINT;
  if (caption.textContent !== text) caption.textContent = text;
}

export function showMarketChartSelection(frame, key) {
  if (!frame) return;
  const record = key && projectionFor(frame).find((point) => marketObservationKey(point) === key);
  paintInspection(frame, record);
}

export function marketChartPointerInspection(event) {
  const plot = event.target.closest?.(PLOT);
  const frame = plot?.closest(FRAME);
  if (!frame) return null;
  const { left, top, width, height } = plot.getBoundingClientRect();
  if (!width || !height) return { frame, record: null };
  const pointerX = event.clientX - left;
  const pointerY = event.clientY - top;
  const { width: modelWidth, height: modelHeight } = plot.viewBox.baseVal;
  let record = null;
  let bestDistance = POINTER_TOLERANCE_PX;
  let bestVerticalDistance = Infinity;
  for (const point of projectionFor(frame)) {
    const distance = Math.abs(point.x * width / modelWidth - pointerX);
    const verticalDistance = Math.abs(point.y * height / modelHeight - pointerY);
    if (distance < bestDistance || (distance === bestDistance && verticalDistance < bestVerticalDistance)) {
      record = point;
      bestDistance = distance;
      bestVerticalDistance = verticalDistance;
    }
  }
  return { frame, record };
}

export function previewMarketChartObservation(event) {
  if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
  const inspected = marketChartPointerInspection(event);
  if (inspected) paintInspection(inspected.frame, inspected.record);
}

export function marketChartPointerDeparture(event) {
  const plot = event.target.closest?.(PLOT);
  return plot && plot !== event.relatedTarget?.closest?.(PLOT) ? plot.closest(FRAME) : null;
}
