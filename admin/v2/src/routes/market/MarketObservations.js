import { createElement, createId } from "../../components/dom.js";
import { displayPriceUnits, marketPriceUnits } from "./MarketDecimalValues.js";
import { displayMarketAmount, finiteNumber, marketAmount } from "./MarketViewHelpers.js";

const ARCHIVE_INTERVAL_MS = 300_000;
const MINUTE_MS = 60_000;
const RECORDED_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u;

function recordedInstant(value) {
  const match = typeof value === "string" && RECORDED_INSTANT.exec(value);
  if (!match) return null;
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) return null;
  const seconds = new Date(milliseconds).toISOString().slice(0, 19);
  return { milliseconds, utc: seconds + (match[1] || "") + "Z" };
}

function hasGapBefore(previous, current) {
  if (!previous?.instant || !current.instant) return false;
  if (previous.lastTick !== null && current.firstTick !== null && current.firstTick > previous.lastTick + 1) return true;
  const elapsed = current.instant.milliseconds - previous.instant.milliseconds;
  if (!previous.archive) return elapsed >= 2 * MINUTE_MS;
  if (current.archive) return elapsed > ARCHIVE_INTERVAL_MS;
  return elapsed >= ARCHIVE_INTERVAL_MS + MINUTE_MS;
}

export function marketObservations(history) {
  const observations = [];
  const seen = new Set();
  for (const [index, point] of (Array.isArray(history) ? history.slice(0, 500) : []).entries()) {
    const exactClose = marketAmount(point, "closeDecimal", marketAmount(point, "priceDecimal", undefined));
    const close = exactClose === undefined
      ? finiteNumber(point?.close ?? point?.price ?? point?.value)
      : marketPriceUnits(exactClose) === null ? null : exactClose;
    if (close === null || (typeof close === "number" && close < 0)) continue;
    const instant = recordedInstant(point?.timestamp ?? point?.time ?? point?.createdAt);
    const archive = point?.sourceKind === "candle" && point?.timeframe === "5m";
    const tick = Number.isSafeInteger(point?.tickIndex) && point.tickIndex >= 0 ? point.tickIndex : null;
    const firstTick = Number.isSafeInteger(point?.firstTickIndex) ? point.firstTickIndex : archive ? null : tick;
    const lastTick = Number.isSafeInteger(point?.lastTickIndex) ? point.lastTickIndex : tick;
    const key = [archive ? "archive" : "recorded", tick ?? (instant ? "" : index), instant?.utc || ""].join(":");
    if (seen.has(key)) continue;
    seen.add(key);
    const current = {
      tick, firstTick, lastTick, key, archive, instant, close,
      open: marketAmount(point, "openDecimal", point?.open),
      high: marketAmount(point, "highDecimal", point?.high),
      low: marketAmount(point, "lowDecimal", point?.low),
      volume: finiteNumber(point?.volume),
    };
    observations.push({ ...current, gapBefore: hasGapBefore(observations.at(-1), current) });
  }
  return observations;
}

function formatUtc(instant) {
  return instant.utc.replace("T", " ").replace(/Z$/u, "") + " UTC";
}

function observationLabel(observation, position) {
  const time = observation.instant ? observation.instant.utc.replace("T", " ").replace(/Z$/u, "") : `Observation ${position + 1} · time unavailable`;
  const kind = observation.archive ? " · Archive" : observation.tick === null ? "" : ` · Tick ${observation.tick}`;
  return time + kind;
}

export function formatObservationPrice(value, currency) {
  const amount = displayMarketAmount(value);
  if (amount === "Not available") return amount;
  return currency ? `${amount} ${currency}` : `${amount} · currency unavailable`;
}

function observationTime(observation) {
  if (!observation.instant) return "Recorded time unavailable";
  const start = formatUtc(observation.instant);
  if (!observation.archive) return createElement("time", { attrs: { datetime: observation.instant.utc }, text: start });
  const end = new Date(observation.instant.milliseconds + ARCHIVE_INTERVAL_MS).toISOString().replace(/\.000Z$/u, "Z");
  return `${start} to ${formatUtc({ utc: end })}`;
}

function observationFact(label, value) {
  return createElement("div", {
    children: [createElement("dt", { text: label }), createElement("dd", { children: value })],
  });
}

export function marketRangeChange(first, latest, currency) {
  if (first === latest) return "Only one price recorded";
  const start = marketPriceUnits(first.close);
  const end = marketPriceUnits(latest.close);
  if (!first.instant || !latest.instant || !currency || start === null || end === null) {
    return "Exact price change unavailable";
  }
  const change = end - start;
  return `${change > 0n ? "+" : ""}${displayPriceUnits(change)} ${currency}`;
}

export function MarketObservationComparison({ first, latest, currency }) {
  function endpoint(label, observation) {
    return observationFact(observation.archive ? `${label} · 5-minute archive close` : label, [
      createElement("span", { text: formatObservationPrice(observation.close, currency) }),
      createElement("small", { children: observationTime(observation) }),
    ]);
  }

  return createElement("div", {
    className: "admin-market-chart__comparison",
    children: [
      createElement("h4", { text: "Price change in this range" }),
      createElement("p", { text: marketRangeChange(first, latest, currency), attrs: { "data-market-range-change": "" } }),
      createElement("dl", {
        className: "admin-market-observation__facts",
        children: first === latest ? [endpoint("Recorded price", first)]
          : [endpoint("First plotted price", first), endpoint("Latest plotted price", latest)],
      }),
    ],
  });
}

export function MarketObservationPicker({ observations, loadedCount, currency, selection, selectionOutsideRange, onSelect }) {
  const id = createId("admin-market-observation");
  const picker = createElement("select", {
    className: "admin-market-observation__select",
    attrs: { id, "data-market-observation-picker": "", "aria-describedby": `${id}-coverage` },
    children: [
      createElement("option", { attrs: { value: "" }, text: "Latest observation" }),
      ...observations.map((observation, index) =>
        createElement("option", {
          attrs: { value: observation.key },
          text: observationLabel(observation, index),
        })
      ).reverse(),
    ],
  });
  const result = createElement("div", {
    className: "admin-market-observation__result",
    attrs: { role: "status", "aria-atomic": "true" },
  });

  function showObservation(key) {
    const observation = key ? observations.find((entry) => entry.key === key) : observations.at(-1);
    if (!observation) {
      if (![...picker.options].some(({ value }) => value === key)) {
        picker.append(createElement("option", { attrs: { value: key }, text: "Previously selected observation" }));
      }
      picker.value = key;
      result.replaceChildren(createElement("p", {
        text: selectionOutsideRange
          ? "This observation is outside the selected range."
          : "This observation is no longer in the loaded history.",
      }));
      return;
    }

    picker.value = key;
    const facts = [
      observationFact(observation.archive ? "Archive interval" : "Recorded time", observationTime(observation)),
      observationFact(observation.archive ? "Close" : "Price", formatObservationPrice(observation.close, currency)),
    ];
    if (observation.archive) {
      facts.push(
        observationFact("Open", formatObservationPrice(observation.open, currency)),
        observationFact("High", formatObservationPrice(observation.high, currency)),
        observationFact("Low", formatObservationPrice(observation.low, currency)),
      );
    }
    result.replaceChildren(createElement("dl", { className: "admin-market-observation__facts", children: facts }));
    if (observation.gapBefore) {
      result.append(createElement("p", { text: "Gap in loaded history before this observation." }));
    }
  }

  picker.addEventListener("change", () => {
    onSelect(picker.value);
    showObservation(picker.value);
  });
  showObservation(selection || "");

  return createElement("div", {
    className: "admin-market-observation",
    children: [
      createElement("label", { attrs: { for: id }, text: "Inspect a price observation" }),
      createElement("div", { className: "admin-market-observation__control", children: picker }),
      createElement("p", {
        className: "admin-market-observation__coverage",
        attrs: { id: `${id}-coverage` },
        text: observations.length < loadedCount ? `${observations.length} of ${loadedCount} loaded observations · UTC`
          : `${observations.length} loaded observation${observations.length === 1 ? "" : "s"} · UTC`,
      }),
      result,
    ],
  });
}
