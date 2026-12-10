import { AdminEmptyState } from "../../components/index.js";
import { createElement, createId } from "../../components/dom.js";
import { marketListingCurrency, marketPriceUnits } from "./MarketDecimalValues.js";
import { displayMarketAmount, displayNumber, marketAmount } from "./MarketViewHelpers.js";

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const UUID_IN_TEXT_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const LEGACY_PRICE_DECIMAL = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  maximumFractionDigits: 4,
});

function safeText(value, fallback = "") {
  const text = String(value ?? "").trim();
  if (!text || UUID_IN_TEXT_PATTERN.test(text)) return fallback;
  return text.slice(0, 160);
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function formatAmount(value, code) {
  const amount = displayMarketAmount(value);
  if (amount === "Not available") return amount;
  return code ? `${amount} ${code}` : `${amount} · currency unavailable`;
}

function observationTime(point, index) {
  const candidate = point?.time ?? point?.timestamp ?? point?.createdAt;
  const milliseconds = Date.parse(String(candidate || ""));
  return Number.isFinite(milliseconds)
    ? Object.freeze({ milliseconds, label: new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(milliseconds)) })
    : Object.freeze({ milliseconds: index, label: `Observation ${index + 1}` });
}

function normalizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history.slice(0, 500).map((point, index) => {
    const decimal = marketAmount(point, "closeDecimal", marketAmount(point, "priceDecimal", undefined));
    const close = decimal === undefined
      ? finiteNumber(point?.close ?? point?.price ?? point?.value)
      : marketPriceUnits(decimal) === null ? null : decimal;
    if (close === null) return null;
    const time = observationTime(point, index);
    return Object.freeze({
      close,
      volume: finiteNumber(point?.volume),
      time: time.milliseconds,
      timeLabel: time.label,
    });
  }).filter(Boolean);
}

function svgElement(tagName, attributes = {}, text = null) {
  const element = document.createElementNS(SVG_NAMESPACE, tagName);
  Object.entries(attributes).forEach(([name, value]) => {
    if (value !== null && value !== undefined) element.setAttribute(name, String(value));
  });
  if (text !== null) element.textContent = String(text);
  return element;
}

function chartPoint(index, proportion, count) {
  const left = 54;
  const right = 700;
  const top = 20;
  const bottom = 216;
  const x = count <= 1 ? (left + right) / 2 : left + (index / (count - 1)) * (right - left);
  const y = bottom - proportion * (bottom - top);
  return Object.freeze({ x, y });
}

function pricePlot(values) {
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
      return chartPoint(index, proportion, coordinates.length);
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

/** Renders one authoritative price series. No synthetic range variants are created. */
export function MarketChart({ history = [], instrument = {}, currency = "" } = {}) {
  const points = normalizeHistory(history);
  if (points.length === 0) {
    const empty = AdminEmptyState({
      title: "Price history unavailable",
      message: "No authoritative price observations were returned for this instrument.",
      compact: true,
    });
    empty.classList.add("admin-market-chart__empty");
    return empty;
  }

  const identity = safeText(instrument.symbol || instrument.ticker || instrument.name, "selected instrument");
  const currencyIdentity = marketListingCurrency(currency || instrument.currencyCode);
  const values = points.map((point) => point.close);
  const { low, high, points: coordinates } = pricePlot(values);
  const latest = values.at(-1);
  const latestVolume = points.at(-1).volume;
  const titleId = createId("admin-market-chart-title");
  const descriptionId = createId("admin-market-chart-description");
  const title = createElement("h3", {
    className: "admin-market-chart__title",
    text: "Authoritative price history",
    attrs: { id: titleId },
  });
  const firstObservation = points[0].timeLabel;
  const lastObservation = points.at(-1).timeLabel;
  const description = points.length.toLocaleString("en-US") + " observations for " + identity
    + " from " + firstObservation + " to " + lastObservation + ". "
    + "Low " + formatAmount(low, currencyIdentity) + ". High "
    + formatAmount(high, currencyIdentity) + ". Latest "
    + formatAmount(latest, currencyIdentity) + ". Latest tick volume "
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

  svg.append(
    svgElement("polyline", {
      class: "admin-market-chart__line",
      points: coordinates.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" "),
      fill: "none",
      "aria-hidden": "true",
    }),
    svgElement("circle", {
      class: "admin-market-chart__latest-point",
      cx: coordinates.at(-1).x.toFixed(2),
      cy: coordinates.at(-1).y.toFixed(2),
      r: 4,
      "aria-hidden": "true",
    }),
  );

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
      summaryMetric("Low", formatAmount(low, currencyIdentity)),
      summaryMetric("High", formatAmount(high, currencyIdentity)),
      summaryMetric("Latest", formatAmount(latest, currencyIdentity)),
      summaryMetric(
        "Latest tick volume",
        latestVolume === null ? "Not available" : displayNumber(latestVolume),
      ),
    ],
  });

  return createElement("figure", {
    className: "admin-market-chart",
    attrs: { "aria-labelledby": titleId },
    children: [title, svg, timeline, summary],
  });
}
