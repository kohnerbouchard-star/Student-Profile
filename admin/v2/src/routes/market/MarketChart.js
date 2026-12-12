import { AdminEmptyState } from "../../components/index.js";
import { createElement, createId } from "../../components/dom.js";
import { marketListingCurrency, marketPriceUnits } from "./MarketDecimalValues.js";
import { displayNumber } from "./MarketViewHelpers.js";
import {
  formatObservationPrice, MarketObservationComparison, MarketObservationPicker, marketObservations,
} from "./MarketObservations.js";

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const UUID_IN_TEXT_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const RECENT_OBSERVATIONS = 24;
const LEGACY_PRICE_DECIMAL = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  maximumFractionDigits: 4,
});

function safeText(value, fallback = "") {
  const text = String(value ?? "").trim();
  if (!text || UUID_IN_TEXT_PATTERN.test(text)) return fallback;
  return text.slice(0, 160);
}

function svgElement(tagName, attributes = {}, text = null) {
  const element = document.createElementNS(SVG_NAMESPACE, tagName);
  Object.entries(attributes).forEach(([name, value]) => {
    if (value !== null && value !== undefined) element.setAttribute(name, String(value));
  });
  if (text !== null) element.textContent = String(text);
  return element;
}

function chartPoint(timeProportion, priceProportion) {
  const left = 54;
  const right = 700;
  const top = 20;
  const bottom = 216;
  const x = left + timeProportion * (right - left);
  const y = bottom - priceProportion * (bottom - top);
  return Object.freeze({ x, y });
}

function pricePlot(observations) {
  const values = observations.map(({ close }) => close);
  const timed = observations.every(({ instant }) => instant);
  const times = timed ? observations.map(({ instant }) => instant.milliseconds) : [];
  const first = Math.min(...times);
  const last = Math.max(...times);
  const exact = values.some((value) => typeof value === "string");
  const coordinates = exact ? values.map((value) => {
    if (typeof value === "string") return marketPriceUnits(value);
    const [whole, fraction = ""] = LEGACY_PRICE_DECIMAL.format(value).split(".");
    return BigInt(whole + fraction.padEnd(4, "0"));
  }) : values;
  let lowIndex = 0;
  let highIndex = 0;
  coordinates.forEach((value, index) => {
    if (value < coordinates[lowIndex]) lowIndex = index;
    if (value > coordinates[highIndex]) highIndex = index;
  });
  const minimum = coordinates[lowIndex];
  const span = coordinates[highIndex] - minimum;
  return {
    low: values[lowIndex],
    high: values[highIndex],
    points: coordinates.map((value, index) => {
      let proportion = 0.5;
      if (span > 0) {
        proportion = exact
          ? Number(((value - minimum) * 1_000_000n) / span) / 1_000_000
          : (value - minimum) / span;
      }
      const time = observations[index].instant?.milliseconds;
      const timeProportion = timed && last > first
        ? (time - first) / (last - first)
        : timed || observations.length === 1 ? 0.5 : index / (observations.length - 1);
      return chartPoint(timeProportion, proportion);
    }),
  };
}

function summaryMetric(label, value) {
  return createElement("div", {
    children: [
      createElement("dt", { text: label }),
      createElement("dd", { text: value }),
    ],
  });
}

function rangeControls(range, onRange) {
  return createElement("div", {
    className: "admin-market-chart__ranges",
    attrs: { role: "group", "aria-label": "Recorded price range" },
    children: [
      ["all", "All loaded observations"],
      ["recent", `Last ${RECENT_OBSERVATIONS} observations`],
    ].map(([value, label]) => {
      const button = createElement("button", {
        className: "admin-button admin-button--quiet",
        text: label,
        attrs: { type: "button", "aria-pressed": String(value === range), "data-market-history-range": value },
      });
      button.addEventListener("click", () => onRange(value));
      return button;
    }),
  });
}

/** Renders recorded observations already loaded for the selected instrument. */
export function MarketChart({
  history = [], instrument = {}, currency = "", selection = "", onSelect = () => {}, range = "all", onRange = () => {},
} = {}) {
  const loaded = marketObservations(history);
  const points = range === "recent" ? loaded.slice(-RECENT_OBSERVATIONS) : loaded;
  if (points.length === 0) {
    const unverified = Array.isArray(history) && history.length > 0;
    const empty = AdminEmptyState({
      title: unverified ? "Recorded prices unavailable" : "No recorded price history",
      message: unverified ? "The loaded history did not include a readable price." : "No prices recorded for this asset.",
      compact: true,
    });
    empty.classList.add("admin-market-chart__empty");
    return empty;
  }

  const identity = safeText(instrument.symbol || instrument.ticker || instrument.name, "selected instrument");
  const currencyIdentity = marketListingCurrency(currency || instrument.currencyCode);
  const { low, high, points: coordinates } = pricePlot(points);
  const latest = points.at(-1).close;
  const latestVolume = points.at(-1).volume;
  const titleId = createId("admin-market-chart-title");
  const descriptionId = createId("admin-market-chart-description");
  const title = createElement("h3", {
    className: "admin-market-chart__title",
    text: "Recorded price history",
    attrs: { id: titleId },
  });
  const timed = points.every(({ instant }) => instant);
  const firstObservation = timed ? axisDate(points[0].instant.utc) : "First observation";
  const lastObservation = timed ? axisDate(points.at(-1).instant.utc) : "Last observation";
  const description = points.length.toLocaleString("en-US") + " observations for " + identity
    + " from " + firstObservation + " to " + lastObservation + ". "
    + "Lowest plotted price " + formatObservationPrice(low, currencyIdentity) + ". Highest plotted price "
    + formatObservationPrice(high, currencyIdentity) + ". Latest plotted price "
    + formatObservationPrice(latest, currencyIdentity) + ". Latest volume "
    + (latestVolume === null ? "unavailable" : displayNumber(latestVolume)) + ".";

  const svg = svgElement("svg", {
    class: "admin-market-chart__plot",
    viewBox: "0 0 720 228",
    preserveAspectRatio: "xMidYMid meet",
    role: "img",
    "aria-labelledby": `${titleId} ${descriptionId}`,
    focusable: "false",
  });
  svg.append(svgElement("desc", { id: descriptionId }, description));

  for (let index = 0; index <= 4; index += 1) {
    const y = 20 + index * 49;
    svg.append(svgElement("line", {
      class: "admin-market-chart__grid-line",
      x1: 54,
      x2: 700,
      y1: y,
      y2: y,
      "aria-hidden": "true",
    }));
  }

  const segments = [];
  for (const [index, coordinatesAtPoint] of coordinates.entries()) {
    if (segments.length === 0 || points[index].gapBefore) segments.push([]);
    segments.at(-1).push(coordinatesAtPoint);
  }
  for (const segment of segments) {
    const [{ x, y }] = segment;
    svg.append(segment.length === 1
      ? svgElement("circle", {
        class: "admin-market-chart__single-point", cx: x, cy: y, r: 3, "aria-hidden": "true",
      })
      : svgElement("polyline", {
        class: "admin-market-chart__line",
        points: segment.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" "),
        fill: "none",
        "aria-hidden": "true",
      }));
  }
  svg.append(svgElement("circle", {
    class: "admin-market-chart__latest-point",
    cx: coordinates.at(-1).x.toFixed(2),
    cy: coordinates.at(-1).y.toFixed(2),
    r: 4,
    "aria-hidden": "true",
  }));

  const timeline = createElement("div", {
    className: "admin-market-chart__timeline",
    attrs: { "aria-hidden": "true" },
    children: [
      createElement("span", { text: firstObservation }),
      createElement("span", { text: lastObservation }),
    ],
  });
  const summary = createElement("dl", {
    className: "admin-market-chart__summary",
    children: [
      summaryMetric("Lowest plotted price", formatObservationPrice(low, currencyIdentity)),
      summaryMetric("Highest plotted price", formatObservationPrice(high, currencyIdentity)),
      summaryMetric(
        "Latest volume",
        latestVolume === null ? "Not available" : displayNumber(latestVolume),
      ),
    ],
  });

  return createElement("figure", {
    className: "admin-market-chart",
    attrs: { "aria-labelledby": titleId },
    children: [
      title,
      loaded.length > RECENT_OBSERVATIONS || range === "recent" ? rangeControls(range, onRange) : null,
      svg, timeline,
      MarketObservationComparison({ first: points[0], latest: points.at(-1), currency: currencyIdentity }),
      summary,
      MarketObservationPicker({
        observations: points,
        loadedCount: loaded.length,
        currency: currencyIdentity,
        selection,
        selectionOutsideRange: loaded.length > points.length && loaded.some(({ key }) => key === selection),
        onSelect,
      }),
    ],
  });
}

function axisDate(utc) {
  return utc.slice(0, 16).replace("T", " ") + " UTC";
}
