import { bankingBalanceUnits } from "../../api/banking-balance-values.js";
import { reportedMarketDecimals } from "./market-values.js";

const EMPTY_OBSERVATIONS = Object.freeze([]);
const HISTORY_DECIMALS = [
  "priceDecimal", "previousPriceDecimal", "openDecimal", "highDecimal", "lowDecimal", "closeDecimal",
];
export const RECENT_MARKET_OBSERVATIONS = 24;
export const MARKET_CHART_RANGES = Object.freeze(["all", "recent", "after-gap"]);
// These are gaps between loaded observations, not evidence of an outage.
// Two minutes avoids breaking on minor jitter in minute-by-minute recording.
// Archived candles are UTC bucket starts and cover the next five minutes.
const HISTORY_GAP_MS = 120_000;
const MARKET_MINUTE_MS = 60_000;
export const MARKET_ARCHIVE_BUCKET_MS = 300_000;

function hasHistoryGap(left, right) {
  const elapsed = right.time - left.time;
  if (left.resolution !== "5m") return elapsed >= HISTORY_GAP_MS;
  if (right.resolution === "5m") return elapsed > MARKET_ARCHIVE_BUCKET_MS;
  return elapsed >= MARKET_ARCHIVE_BUCKET_MS + MARKET_MINUTE_MS;
}

export function normalizeMarketObservations(value) {
  if (!Array.isArray(value) || !value.length || value.length > 500) return EMPTY_OBSERVATIONS;
  const seen = new Set();
  const observations = [];
  for (const point of value) {
    if (!Number.isSafeInteger(point?.tickIndex) || point.tickIndex < 0 || seen.has(point.tickIndex)
      || !Number.isFinite(point.price) || point.price < 0 || typeof point.createdAt !== "string") {
      return EMPTY_OBSERVATIONS;
    }
    const time = Date.parse(point.createdAt);
    if (!Number.isFinite(time) || new Date(time).toISOString() !== point.createdAt) return EMPTY_OBSERVATIONS;
    const decimals = reportedMarketDecimals(point, HISTORY_DECIMALS);
    if (decimals.priceDecimal === null) return EMPTY_OBSERVATIONS;
    seen.add(point.tickIndex);
    observations.push(Object.freeze({
      tickIndex: point.tickIndex,
      price: point.price,
      createdAt: point.createdAt,
      ...decimals,
      ...(point.resolution === "5m" && time % MARKET_ARCHIVE_BUCKET_MS === 0 ? { resolution: "5m" } : {}),
    }));
  }
  return Object.freeze(observations.sort((left, right) => left.tickIndex - right.tickIndex));
}

export function marketObservationUtcLabel(iso, { includeZone = true } = {}) {
  return `${iso.replace("T", " ").replace(/(?:\.000)?Z$/, "")}${includeZone ? " UTC" : ""}`;
}

export function marketObservationKey(record) {
  return `${record.tickIndex}|${record.createdAt}|${record.resolution || "sample"}`;
}

export function marketObservationArchiveEnd(record) {
  if (record.resolution !== "5m") return null;
  const end = new Date(record.time + MARKET_ARCHIVE_BUCKET_MS);
  return Number.isFinite(end.getTime()) ? end.toISOString() : null;
}

function projectedPrices(observations) {
  if (observations.some(({ priceDecimal }) => priceDecimal !== undefined)) {
    const units = observations.map(({ priceDecimal, price }) => bankingBalanceUnits(priceDecimal ?? price));
    if (units.every((value) => value !== null)) return units;
  }
  return observations.map(({ price }) => price);
}

export function marketHistoryChart(observations, requested = "all") {
  if (!observations.length) return null;
  const loaded = observations.map((point) => ({ ...point, time: Date.parse(point.createdAt) }))
    .sort((left, right) => left.time - right.time || left.tickIndex - right.tickIndex);
  // Gaps follow elapsed time. Last 24 still follows the original tick order.
  let start = loaded.length - 1;
  while (start > 0 && !hasHistoryGap(loaded[start - 1], loaded[start])) start--;
  const ranges = ["all"];
  if (observations.length > RECENT_MARKET_OBSERVATIONS) ranges.push("recent");
  if (start > 0 && loaded[start].time < loaded.at(-1).time) ranges.push("after-gap");
  const range = ranges.includes(requested) ? requested : "all";
  let ordered = loaded;
  if (range === "after-gap") ordered = loaded.slice(start);
  if (range === "recent") {
    const ticks = new Set(observations.slice(-RECENT_MARKET_OBSERVATIONS).map(({ tickIndex }) => tickIndex));
    ordered = loaded.filter(({ tickIndex }) => ticks.has(tickIndex));
  }
  const first = ordered[0];
  const last = ordered.at(-1);
  const timeSpan = last.time - first.time;
  // Subtract the exact integer origin before converting to display coordinates.
  const prices = projectedPrices(ordered);
  const minPrice = prices.reduce((min, price) => price < min ? price : min);
  const maxPrice = prices.reduce((max, price) => price > max ? price : max);
  const priceSpan = maxPrice - minPrice;
  const points = ordered.map((point, index) => [
    timeSpan ? 18 + ((point.time - first.time) / timeSpan) * 684 : 360,
    priceSpan ? 242 - (Number(prices[index] - minPrice) / Number(priceSpan)) * 224 : 130,
  ]);
  const records = ordered.map((point, index) => ({
    ...point,
    x: points[index][0],
    y: points[index][1],
    gapBefore: index > 0 && hasHistoryGap(ordered[index - 1], point),
  }));
  const [firstX, firstY] = points[0];
  const segments = [[]];
  for (let index = 0; index < points.length; index++) {
    if (records[index].gapBefore) segments.push([]);
    segments.at(-1).push(points[index]);
  }
  const lineSegments = segments.filter((segment) => segment.length > 1);
  const formatX = ([x]) => x.toFixed(2);
  const toPath = (segment) => segment.map(([x, y], index) =>
    `${index ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  const gaps = segments.length - 1;
  const isolatedDots = gaps ? segments.filter((segment) => segment.length === 1).map(([[x, y]]) =>
    `M${(x - 4).toFixed(2)},${y.toFixed(2)}a4,4 0 1,0 8,0a4,4 0 1,0 -8,0Z`).join(" ") : "";
  const rangeText = first.time === last.time ? marketObservationUtcLabel(first.createdAt)
    : `${marketObservationUtcLabel(first.createdAt)} to ${marketObservationUtcLabel(last.createdAt)}`;
  const count = ordered.length;
  return {
    range,
    ranges,
    count,
    records,
    coverage: `${count} recorded observation${count === 1 ? "" : "s"} · ${rangeText}`
      + (gaps ? ` · ${gaps} gap${gaps === 1 ? "" : "s"} in loaded history` : ""),
    line: lineSegments.map(toPath).join(" "),
    area: timeSpan ? lineSegments.map((segment) =>
      `${toPath(segment)} L${formatX(segment.at(-1))},242 L${formatX(segment[0])},242 Z`).join(" ") : "",
    isolatedDots,
    dot: count === 1 || (!timeSpan && !priceSpan) ? { x: firstX, y: firstY } : null,
    // Reuse the plotted extrema so adjacent decimal prices stay distinct even
    // when rounding to a JavaScript Number would make them equal.
    upper: ordered[prices.indexOf(maxPrice)],
    lower: ordered[prices.indexOf(minPrice)],
    latestPrice: last.price,
    ...(last.priceDecimal === undefined ? {} : { latestPriceDecimal: last.priceDecimal }),
  };
}
