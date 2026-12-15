import { marketHistoryChart, MARKET_CHART_RANGES } from "./price-history.js";
import { updateMarketObservationView } from "./market-observation-view.js";
import { loadedMarketObservations, rememberMarketChartProjection } from "./market-chart-inspection.js";
import { renderMarketChartScale, updateMarketRangeComparison } from "./market-range-comparison.js";

export function updateMarketChartRange(mount, range) {
  const frame = mount.querySelector("[data-player-market-chart-history]");
  const line = frame?.querySelector(".player-terminal-chart-line");
  const area = frame?.querySelector(".player-terminal-chart-area");
  if (!frame || !line || !area) return false;

  if (!MARKET_CHART_RANGES.includes(range)) return false;
  const history = loadedMarketObservations(frame);
  const chart = marketHistoryChart(history, range);
  if (!chart) return false;
  frame.dataset.playerMarketChartRange = chart.range;
  rememberMarketChartProjection(frame, chart.records);
  line.setAttribute("d", chart.line);
  area.setAttribute("d", chart.area);
  frame.querySelector("[data-player-market-chart-isolated-dots]")?.setAttribute("d", chart.isolatedDots);
  const dot = frame.querySelector("[data-player-market-chart-dot]");
  dot?.setAttribute("r", chart.dot ? "4" : "0");
  if (chart.dot) {
    dot?.setAttribute("cx", String(chart.dot.x));
    dot?.setAttribute("cy", String(chart.dot.y));
  }

  for (const button of mount.querySelectorAll('[data-player-local-action="chart-range"]')) {
    const active = button.dataset.range === chart.range;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  const coverage = mount.querySelector("[data-player-market-chart-coverage]");
  if (coverage && coverage.textContent !== chart.coverage) coverage.textContent = chart.coverage;
  const scale = frame.querySelector("[data-player-market-chart-scale]");
  if (scale) {
    const labels = renderMarketChartScale(chart, frame.dataset.playerMarketChartCurrency);
    if (scale.innerHTML !== labels) scale.innerHTML = labels;
  }
  updateMarketRangeComparison(mount, chart.records, frame.dataset.playerMarketChartCurrency);
  updateMarketObservationView(mount, chart.records, frame.dataset.playerMarketChartCurrency, history);
  return true;
}

function reconcileRanges(current, next) {
  if (!next.ranges) return current.ranges?.remove();
  if (!current.ranges) return current.toolbar.append(next.ranges);
  // Both lists use the same order. Insert only new choices so a focused
  // button survives a change in the other available ranges.
  const choices = [...next.ranges.children];
  for (const button of [...current.ranges.children]) {
    if (!choices.some((choice) => choice.dataset.range === button.dataset.range)) button.remove();
  }
  for (const [index, choice] of choices.entries()) {
    const button = current.ranges.children[index];
    if (button?.dataset.range !== choice.dataset.range) current.ranges.insertBefore(choice, button || null);
  }
}

export function prepareMarketHistoryPublication(page, nextPage) {
  const chartElements = (root) => ({
    frame: root.querySelector("[data-player-market-chart-history]"),
    toolbar: root.querySelector(".player-terminal-chart-toolbar"),
    ranges: root.querySelector("[data-player-market-chart-ranges]"),
    context: root.querySelector("[data-player-market-chart-context]"),
    status: root.querySelector("[data-player-market-history-status]"),
    priceSource: root.querySelector("[data-player-market-price-source]"),
    recorded: root.querySelector("[data-player-market-chart-recorded]"),
    previousPeriod: root.querySelector("[data-player-market-period-close]"),
    previousPeriodContent: root.querySelector("[data-player-market-period-content]"),
    refresh: root.querySelector("[data-player-market-history-refresh]"),
    feedback: root.querySelector("[data-player-market-chart-feedback]"),
  });
  const current = chartElements(page);
  const next = chartElements(nextPage);
  if (!current.frame || !next.frame || !current.toolbar || !current.context || !next.context
    || !current.status || !next.status || !current.priceSource || !next.priceSource || !current.recorded || !next.recorded
    || !current.previousPeriodContent || !next.previousPeriodContent || !current.previousPeriod || !next.previousPeriod
    || !current.feedback || !next.feedback || Boolean(current.refresh) !== Boolean(next.refresh)) return null;

  return () => {
    if (current.refresh) {
      const disabled = next.refresh.getAttribute("aria-disabled");
      if (current.refresh.getAttribute("aria-disabled") !== disabled) {
        if (disabled) current.refresh.setAttribute("aria-disabled", disabled);
        else current.refresh.removeAttribute("aria-disabled");
      }
    }
    if (current.feedback.textContent !== next.feedback.textContent) current.feedback.textContent = next.feedback.textContent;
    current.feedback.hidden = next.feedback.hidden;
    if (current.priceSource.textContent !== next.priceSource.textContent) current.priceSource.textContent = next.priceSource.textContent;
    current.priceSource.hidden = next.priceSource.hidden;
    if (current.status.textContent !== next.status.textContent) current.status.textContent = next.status.textContent;
    if (current.previousPeriodContent.innerHTML !== next.previousPeriodContent.innerHTML) {
      current.previousPeriodContent.replaceChildren(...next.previousPeriodContent.childNodes);
    }
    current.previousPeriod.hidden = next.previousPeriod.hidden;
    const hasChart = !next.context.hidden;
    if (!hasChart && current.frame.innerHTML !== next.frame.innerHTML) current.frame.replaceChildren(...next.frame.childNodes);
    const pressed = current.ranges?.querySelector('[aria-pressed="true"]')?.dataset.range;
    const range = next.ranges?.querySelector('[aria-pressed="true"]')?.dataset.range;
    if (current.frame.dataset.playerMarketChartHistory === next.frame.dataset.playerMarketChartHistory && pressed === range) return;

    const focused = page.ownerDocument.activeElement;
    const focusInRange = current.ranges?.contains(focused);
    const focusInData = !hasChart && page.querySelector("[data-player-market-observations]")?.contains(focused);
    reconcileRanges(current, next);

    if (hasChart && current.context.hidden) current.frame.replaceChildren(...next.frame.childNodes);
    current.context.hidden = next.context.hidden;
    current.frame.dataset.playerMarketChartHistory = next.frame.dataset.playerMarketChartHistory;
    if (hasChart) updateMarketChartRange(page, range || "all");
    else {
      const coverage = current.context.querySelector("[data-player-market-chart-coverage]");
      if (coverage) coverage.textContent = "";
      rememberMarketChartProjection(current.frame, []);
      updateMarketRangeComparison(page, [], current.frame.dataset.playerMarketChartCurrency);
      updateMarketObservationView(page, [], current.frame.dataset.playerMarketChartCurrency);
    }
    if (focusInData || (focusInRange && !focused.isConnected)) {
      (current.toolbar.querySelector('[aria-pressed="true"]') || current.refresh)?.focus();
    }
  };
}
