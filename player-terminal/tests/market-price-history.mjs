import assert from "node:assert/strict";
import test from "node:test";
import { flushHistory, marketHistoryFixture } from "./fixtures/market-history-flow.mjs";
import { previewData } from "../src/data/preview-data.js";
import { installLocalControlsFlow } from "../src/features/local-controls/local-controls-flow.js";
import { marketHistoryChart, normalizeMarketObservations } from "../src/features/market/price-history.js";
import { marketHistoryForInstrument, mergeSelectedMarketHistory, readSelectedListing, selectedMarketListing } from "../src/features/market/selected-market-history.js";
import { renderMarketPage } from "../src/pages/market-page.js";

const start = Date.parse("2026-07-18T00:00:00.000Z");
const point = (tickIndex, ms, price = tickIndex + 10) => ({
  tickIndex, price, createdAt: new Date(start + ms).toISOString(),
});
const observations = (spacing) => Array.from({ length: 40 }, (_, index) => point(index, index * spacing));

test("the final Market publication guard rejects stale results even when a reader ignores cancellation", async (t) => {
  const held = Promise.withResolvers();
  let current;
  const { terminal, history, requests } = marketHistoryFixture(t, async ({ read, isCurrent }) => {
    const result = await read();
    current = isCurrent;
    await held.promise;
    return result;
  });
  await flushHistory();
  assert.equal(current(), true);
  terminal.freshness.invalidate(["marketAsset"]);
  assert.equal(current(), false);
  held.resolve();
  await flushHistory();
  assert.equal(history().request, "failed");
  assert.equal(history().listing, null);
  assert.deepEqual(history().points.map((point) => point.price), [8]);
  assert.equal(requests.length, 1);
});

test("a short selected-history wait restores manual refresh before the next poll", async (t) => {
  let busy = true;
  const { history, html, advance, requests } = marketHistoryFixture(t, async ({ read }) => {
    const result = await read();
    if (busy) throw Object.assign(new Error(), { status: 503, retryAfterMs: 5_000 });
    return result;
  });
  await flushHistory();
  assert.equal(history().wait.until, Date.now() + 5_000);
  assert.match(html(), /Price history is temporarily unavailable\. You can refresh at .+ \(local time\)/);
  const disabledRefresh = /<button(?=[^>]*data-player-market-history-refresh)[^>]*aria-disabled="true"/;
  assert.match(html(), disabledRefresh);
  busy = false;
  await advance(4_999);
  assert.equal(history().request, "rate-limited");
  await advance(1);
  assert.equal(history().request, "retry-ready");
  assert.equal(history().wait, undefined);
  assert.match(html(), /You can refresh price history now\./);
  assert.doesNotMatch(html(), disabledRefresh);
  assert.equal(requests.length, 1);
  await advance(10_000);
  assert.equal(history().request, "ready");
  assert.equal(requests.length, 2);
});

test("a previous class’s wait never delays a new Market session", async (t) => {
  let limited = true;
  const { history, terminal, requests } = marketHistoryFixture(t, async ({ read }) => {
    const result = await read();
    if (limited) throw Object.assign(new Error(), { status: 429, retryAfterMs: 90_000 });
    return result;
  });
  await flushHistory();
  assert.equal(history().request, "rate-limited");
  limited = false;
  const session = {};
  terminal.freshness.reset();
  terminal.setState(({ data, ...rest }) => ({ ...rest, data: { ...data, session, marketHistory: null } }));
  await flushHistory();
  assert.equal(history().session, session);
  assert.equal(history().request, "ready");
  assert.equal(history().wait, undefined);
  assert.equal(requests.length, 2);
});

test("a late wait cannot pause the same symbol after leaving and reopening the route", async (t) => {
  const held = Promise.withResolvers();
  let retiredSignal;
  const { history, terminal, requests, advance } = marketHistoryFixture(t, async ({ read, signal }) => {
    const result = await read();
    if (retiredSignal) return result;
    retiredSignal = signal;
    await held.promise;
    throw Object.assign(new Error(), { status: 429, retryAfterMs: 90_000 });
  });
  await flushHistory();
  terminal.setState({ route: "dashboard" });
  assert.equal(retiredSignal.aborted, true);
  terminal.setState({ route: "market" });
  await flushHistory();
  const reopened = history();
  assert.equal(reopened.listing.currentPriceDecimal, "13.0000");
  held.resolve();
  await flushHistory();
  assert.equal(history(), reopened);
  await advance(15_000);
  assert.equal(history().listing.currentPriceDecimal, "14.0000");
  assert.equal(requests.length, 3);
});

test("a denied checkpoint removes the selected detail and stops automatic reads until the Player retries", async (t) => {
  let status;
  const { advance, history, html, requests, terminal } = marketHistoryFixture(t, async ({ read }) => {
    const result = await read();
    if (status) throw Object.assign(new Error("private diagnostic"), { status });
    return result;
  });
  await flushHistory();
  const loaded = history();
  assert.equal(loaded.listing.currentPriceDecimal, "12.0000");
  status = 503;
  await advance(15_000);
  assert.equal(history().historyStatus, "last-loaded");
  assert.deepEqual(history().points, loaded.points);
  assert.deepEqual(history().listing, loaded.listing);
  assert.match(html(), /The last loaded price may have changed/);
  status = 403;
  await advance(15_000);
  assert.equal(history().request, "denied");
  assert.equal(history().historyStatus, "unavailable");
  assert.equal(history().listing, null);
  assert.deepEqual(history().points, []);
  assert.deepEqual(history().previousListingPeriod, { status: "unavailable" });
  const directoryEntry = terminal.getState().data.market.assets[0];
  assert.deepEqual(directoryEntry.history, []);
  assert.equal(directoryEntry.historyStatus, "unavailable");
  assert.match(html(), /You don’t have permission/);
  assert.doesNotMatch(html(), /Showing the last price from the asset directory/);
  assert.doesNotMatch(html(), /private diagnostic|12\.0000|Last loaded history/);
  await advance(60_000);
  assert.equal(requests.length, 3);
});

test("a denied empty history also clears the previous close for that instrument alone", async (t) => {
  const period = { status: "verified_close", priceDecimal: "4.1205", listingCurrencyCode: "ECO",
    tradingDay: "2026-07-17", timezone: "Etc/UTC", opensAt: "2026-07-17T09:00:00Z",
    closesAt: "2026-07-17T16:00:00Z", finalizedAt: "2026-07-17T16:01:00Z", observedAt: "2026-07-17T15:58:00Z" };
  let denied = false;
  const { advance, history, html, terminal } = marketHistoryFixture(t, async ({ read }) => {
    if (denied) throw Object.assign(new Error("missing"), { status: 404 });
    return { ...await read(), history: [], previousListingPeriod: period };
  });
  const data = terminal.getState().data;
  const first = { ...data.market.assets[0], history: [], previousListingPeriod: period };
  const other = { ...first, id: "BEL", symbol: "BEL" };
  terminal.setState({ data: { ...data, market: { ...data.market, assets: [first, other] } } });
  await flushHistory();
  assert.equal(history().request, "empty");
  assert.match(html(), /ECO 4\.1205/);
  denied = true;
  await advance(15_000);
  assert.equal(history().request, "missing");
  assert.deepEqual(history().previousListingPeriod, { status: "unavailable" });
  assert.doesNotMatch(html(), /4\.1205/);
  const { assets } = terminal.getState().data.market;
  assert.equal(assets[0].previousListingPeriod, undefined);
  assert.equal(assets[1], other);
});

test("a delayed denial from a retired class cannot remove the next session’s selected history", async (t) => {
  const held = Promise.withResolvers();
  let retired;
  const { terminal, history } = marketHistoryFixture(t, async ({ read, signal }) => {
    const result = await read();
    if (retired) return result;
    retired = signal;
    await held.promise;
    throw Object.assign(new Error("retired"), { status: 403 });
  });
  await flushHistory();
  terminal.freshness.reset();
  terminal.setState(({ data, ...rest }) => ({ ...rest, data: { ...data, session: {}, marketHistory: null } }));
  await flushHistory();
  const replacement = history();
  assert.equal(retired.aborted, true);
  assert.equal(replacement.listing.currentPriceDecimal, "13.0000");
  held.resolve();
  await flushHistory();
  assert.equal(history(), replacement);
});

test("the ordinary Player history path still loads without a checkpoint reader", async (t) => {
  const { history, requests } = marketHistoryFixture(t);
  await flushHistory();
  assert.equal(history().request, "ready");
  assert.equal(history().listing.currentPriceDecimal, "12.0000");
  assert.deepEqual(requests, [["marketAsset", "GET", "history"]]);
});

test("selected Market history replaces the overlapping server window once and rejects stale or invalid payloads", () => {
  const asset = { id: "ARC", symbol: "ARC", listingCurrencyCode: "ECO" };
  const identity = { assetId: "ARC", ticker: "ARC", listingCurrencyCode: "ECO" };
  const current = normalizeMarketObservations([point(1, 0), point(2, 120_000), point(3, 180_000)]);
  const latest = { ...point(7, 420_000, 0), priceDecimal: "0.0000" };
  const replacement = { ...point(2, 300_000, 16), resolution: "5m" };
  const response = { asset: identity, history: [latest, replacement] };
  const merged = mergeSelectedMarketHistory(response, asset, current);
  assert.deepEqual(merged, [current[0], replacement, latest]);
  assert.deepEqual(mergeSelectedMarketHistory(response, asset, merged), merged);
  assert.deepEqual(mergeSelectedMarketHistory({ asset: identity, history: [] }, asset, current), []);
  for (const invalid of [
    { asset: identity, history: [current[0]] },
    { asset: identity, history: [latest, latest] },
    { asset: identity, history: [{ ...latest, createdAt: "" }] },
    { asset: { ...identity, listingCurrencyCode: "CRD" }, history: [latest] },
  ]) assert.equal(mergeSelectedMarketHistory(invalid, asset, current), null);
  const maxWindow = Array.from({ length: 200 }, (_, index) => point(index + 2, (index + 2) * 60_000));
  const bounded = mergeSelectedMarketHistory({ asset: identity, history: maxWindow }, asset, current);
  assert.equal(bounded.length, 200);
  assert.equal(bounded[0].tickIndex, 2);
});

test("equal observation counts over 39 minutes and 78 days report different actual UTC coverage", () => {
  const short = marketHistoryChart(normalizeMarketObservations(observations(60_000)));
  const long = marketHistoryChart(normalizeMarketObservations(observations(172_800_000)));
  assert.equal(short.count, 40);
  assert.equal(long.count, 40);
  assert.equal(short.coverage, "40 recorded observations · 2026-07-18 00:00:00 UTC to 2026-07-18 00:39:00 UTC");
  assert.equal(long.coverage, "40 recorded observations · 2026-07-18 00:00:00 UTC to 2026-10-04 00:00:00 UTC · 39 gaps in loaded history");
  const irregular = marketHistoryChart(normalizeMarketObservations([point(1, 0), point(2, 1_000), point(3, 10_000)]));
  assert.match(irregular.line, /^M18\.00,242\.00 L86\.40,130\.00 L702\.00,18\.00$/);
});

test("a real zero is not absence; one or simultaneous ticks have truthful geometry", () => {
  const single = marketHistoryChart(normalizeMarketObservations([point(1, 127, 0)]));
  assert.equal(single.count, 1);
  assert.equal(single.coverage, "1 recorded observation · 2026-07-18 00:00:00.127 UTC");
  assert.equal(single.line, "");
  assert.equal(single.area, "");
  assert.deepEqual(single.dot, { x: 360, y: 130 });
  assert.equal(single.latestPrice, 0);
  const simultaneous = marketHistoryChart(normalizeMarketObservations([point(2, 0, 3), point(1, 0, 1)]));
  assert.equal(simultaneous.count, 2);
  assert.equal(simultaneous.line, "M360.00,242.00 L360.00,18.00");
  assert.equal(simultaneous.area, "");
});

test("Market rejects undated, malformed, duplicate and noncanonical history rather than plotting a quote", () => {
  const valid = point(1, 1);
  for (const invalid of [
    [12, 15], [{ ...valid, price: null }], [{ ...valid, price: "3" }],
    [{ ...valid, createdAt: "2026-07-18" }], [{ ...valid, createdAt: "2026-02-30T00:00:00.000Z" }],
    [valid, { ...valid, price: 5 }],
  ]) {
    assert.equal(marketHistoryChart(normalizeMarketObservations(invalid)), null);
  }
  const html = renderMarketPage(previewData, {});
  assert.match(html, /No recorded price history is loaded for this asset/);
  assert.doesNotMatch(html, /class="player-terminal-chart-line"|data-player-local-action="chart-range"|1M SERIES/);
  assert.match(html, /data-player-market-order-form="buy-quote"/);
});

function renderRecorded(history, listingCurrencyCode = "ECO", historyStatus = "last-loaded") {
  const base = previewData.market.assets[0];
  const asset = { ...base, history, listingCurrencyCode, historyStatus };
  const market = { ...previewData.market, assets: [asset] };
  return renderMarketPage({ ...previewData, market }, { marketAssetId: asset.id });
}

test("a missed minute breaks the line and fill despite consecutive tick indexes", () => {
  const history = Object.freeze([point(1, 0), point(2, 60_000), point(3, 180_000), point(4, 240_000)]);
  const chart = marketHistoryChart(normalizeMarketObservations(history));
  assert.equal(chart.line, "M18.00,242.00 L189.00,167.33 M531.00,92.67 L702.00,18.00");
  assert.equal(chart.area, "M18.00,242.00 L189.00,167.33 L189.00,242 L18.00,242 Z M531.00,92.67 L702.00,18.00 L702.00,242 L531.00,242 Z");
  assert.match(chart.coverage, /1 gap in loaded history$/);
  assert.equal(chart.count, history.length);
  assert.deepEqual(chart.records.map(({ tickIndex, gapBefore }) => [tickIndex, gapBefore]),
    [[1, false], [2, false], [3, true], [4, false]]);
  assert.equal(chart.latestPrice, 14);
  const html = renderRecorded(history);
  assert.ok(html.includes(chart.line));
  assert.ok(html.includes(chart.area));
  assert.ok(html.includes(chart.coverage));
});

test("the accessible recording table exposes only the same selected records and marks archived bounds", () => {
  const archive = { ...point(1, 0, 0), priceDecimal: "0.0000", resolution: "5m" };
  const history = [archive, ...Array.from({ length: 26 }, (_, index) => point(index + 2, (10 + index) * 60_000 + 127))];
  const normalized = normalizeMarketObservations(history);
  const all = marketHistoryChart(normalized);
  const recent = marketHistoryChart(normalized, "recent");
  assert.equal(all.records.length, 27);
  assert.equal(recent.records.length, 24);
  assert.deepEqual(recent.records.map(({ tickIndex }) => tickIndex), all.records.slice(-24).map(({ tickIndex }) => tickIndex));
  assert.equal(recent.records[0].gapBefore, false);
  assert.equal(all.records[1].gapBefore, true);
  const html = renderRecorded(history);
  assert.equal((html.match(/data-player-market-observation="/gu) || []).length, history.length);
  assert.match(html, /<time datetime="2026-07-18T00:05:00\.000Z">2026-07-18 00:05:00 UTC<\/time>/u);
  assert.match(html, /<small>5-minute archive<\/small><\/th>\s*<td><span data-player-market-observation-price>ECO 0<\/span><small>Archived prices unavailable<\/small><\/td>/u);
  assert.equal((html.match(/Gap in loaded history before this observation/gu) || []).length, 1);
  const sameTime = renderRecorded([point(3, 127, 1), point(4, 127, 2)]);
  assert.match(sameTime, /2026-07-18 00:00:00\.127 \(1 of 2\)<\/option>/u);
  assert.match(sameTime, /2026-07-18 00:00:00\.127 \(2 of 2\)<\/option>/u);
});

test("isolated observations stay visible without attributing time gaps to outages", () => {
  const history = [point(1, 0, 0), point(2, 120_000, 5), point(3, 172_800_000, 10)];
  const chart = marketHistoryChart(normalizeMarketObservations(history));
  assert.equal(chart.line, "");
  assert.equal(chart.area, "");
  assert.equal((chart.isolatedDots.match(/M/g) || []).length, 3);
  assert.match(chart.coverage, /2 gaps in loaded history$/);
  assert.ok(renderRecorded(history).includes(`data-player-market-chart-isolated-dots d="${chart.isolatedDots}"`));
  const jitter = marketHistoryChart(normalizeMarketObservations([point(1, 0), point(2, 72_000)]));
  assert.match(jitter.line, / L/);
  assert.doesNotMatch(jitter.coverage, /gap/);
});

test("one recorded price renders a dot, acknowledges missing listing currency, and exposes no range control", () => {
  const html = renderRecorded([point(1, 0, 25)], "");
  assert.match(html, /Listing currency not reported/);
  assert.match(html, /Only one price recorded/);
  assert.match(html, /<strong data-player-market-chart-latest>25<\/strong>/);
  assert.match(html, /data-player-market-chart-dot cx="360" cy="130" r="4"/);
  assert.match(html, /Last loaded history/);
  assert.doesNotMatch(html, /data-player-local-action="chart-range"/);
});

test("adjacent exact extreme history prices plot different coordinates despite equal compatibility numbers", () => {
  const high = "99999999999999.9999", low = "99999999999999.9998";
  const rounded = 100_000_000_000_000;
  const history = [
    { ...point(1, 0, rounded), priceDecimal: low, previousPriceDecimal: low, highDecimal: high, lowDecimal: low, resolution: "5m" },
    { ...point(2, 300_000, rounded), priceDecimal: high, previousPriceDecimal: low },
  ];
  const normalized = normalizeMarketObservations(history);
  assert.deepEqual(normalized, history);
  const chart = marketHistoryChart(normalized);
  assert.equal(chart.line, "M18.00,242.00 L702.00,18.00");
  assert.equal(chart.latestPrice, rounded);
  assert.equal(chart.latestPriceDecimal, high);
  const comparison = renderRecorded(history);
  assert.match(comparison, /<strong data-player-market-chart-latest>ECO 99,999,999,999,999\.9999<\/strong>/);
  assert.match(comparison, /data-player-market-range-change>ECO \+0\.0001</u);
  assert.match(comparison, /5-minute archive close</u);
  assert.match(renderRecorded(history.map((record, index) => ({ ...record, priceDecimal: index === 0 ? high : low }))),
    /data-player-market-range-change>ECO -0\.0001</u);
  assert.match(renderRecorded(history.map((record) => ({ ...record, priceDecimal: high }))),
    /data-player-market-range-change>ECO 0</u);
  assert.match(renderRecorded(history, ""), /data-player-market-range-change>Exact price change unavailable</u);
  assert.match(renderRecorded([history[0], point(2, 300_000, 0)]), /data-player-market-range-change>Exact price change unavailable</u);
  assert.match(marketHistoryChart(normalizeMarketObservations(history.map((row) => ({ ...row, priceDecimal: high })))).line, /130\.00 L702\.00,130\.00/);
  for (const unavailable of [null, rounded, "null", "1e14", "99999999999999.99999"]) {
    assert.deepEqual(normalizeMarketObservations([{ ...history[0], priceDecimal: unavailable }]), []);
  }
});

test("first paint, active control, last 24 observations and return all share the same chart model", (t) => {
  const raw = [point(0, 0), ...observations(60_000).slice(1).map((p) => point(p.tickIndex, (p.tickIndex + 1) * 60_000))];
  const allChart = marketHistoryChart(normalizeMarketObservations(raw));
  const html = renderRecorded(raw);
  assert.match(html, /data-range="all" aria-pressed="true">All observations/);
  assert.match(html, /data-range="recent" aria-pressed="false">Last 24 observations/);
  assert.ok(html.includes(`class="player-terminal-chart-line" d="${allChart.line}"`));
  assert.ok(html.includes(allChart.coverage));

  function node() {
    const attributes = new Map();
    return {
      setAttribute: (key, value) => attributes.set(key, value),
      getAttribute: (key) => attributes.get(key),
      classList: { toggle() {} },
    };
  }
  const line = node(), area = node(), dot = node(), isolatedDots = node(), coverage = node();
  const frame = {
    dataset: { playerMarketChartHistory: JSON.stringify(raw) },
    querySelector: (key) => ({
      ".player-terminal-chart-line": line, ".player-terminal-chart-area": area, "[data-player-market-chart-dot]": dot,
      "[data-player-market-chart-isolated-dots]": isolatedDots,
    })[key],
  };
  const controls = ["all", "recent"].map((range) => ({ ...node(), dataset: { playerLocalAction: "chart-range", range } }));
  const listeners = new Map();
  class Mount {
    querySelector(key) {
      return { "[data-player-market-chart-history]": frame, "[data-player-market-chart-coverage]": coverage }[key];
    }
    querySelectorAll() { return controls; }
    addEventListener(type, callback) { listeners.set(type, callback); }
    removeEventListener(type) { listeners.delete(type); }
  }
  const original = globalThis.HTMLElement;
  globalThis.HTMLElement = Mount;
  t.after(() => { globalThis.HTMLElement = original; });
  const flow = installLocalControlsFlow({
    mount: new Mount(),
    terminal: { getState() { throw new Error("chart should not read the terminal/API"); }, showToast() {} },
  });
  const click = (button) => listeners.get("click")({
    target: { closest: () => button }, preventDefault() {}, stopImmediatePropagation() {},
  });
  click(controls[0]);
  assert.equal(line.getAttribute("d"), allChart.line);
  assert.equal(coverage.textContent, allChart.coverage);
  assert.equal(isolatedDots.getAttribute("d"), allChart.isolatedDots);
  assert.notEqual(allChart.isolatedDots, "");
  click(controls[1]);
  const recent = marketHistoryChart(normalizeMarketObservations(raw), "recent");
  assert.deepEqual(controls.map((button) => button.getAttribute("aria-pressed")), ["false", "true"]);
  assert.equal(line.getAttribute("d"), recent.line);
  assert.equal(area.getAttribute("d"), recent.area);
  assert.equal(isolatedDots.getAttribute("d"), "");
  assert.equal(coverage.textContent, "24 recorded observations · 2026-07-18 00:17:00 UTC to 2026-07-18 00:40:00 UTC");
  click(controls[0]);
  assert.equal(line.getAttribute("d"), allChart.line);
  assert.equal(coverage.textContent, allChart.coverage);
  assert.equal(isolatedDots.getAttribute("d"), allChart.isolatedDots);
  assert.notEqual(allChart.isolatedDots, "");
  flow.destroy();
  assert.equal(listeners.size, 0);
});

test("verified archive cadence connects adjacent buckets and breaks only a missing bucket", () => {
  const candle = (index, minute) => ({ ...point(index, minute * 60_000), resolution: "5m" });
  const chart = marketHistoryChart(normalizeMarketObservations([
    candle(4, 0), candle(9, 5), candle(14, 10), candle(19, 20),
  ]));
  assert.match(chart.coverage, /1 gap in loaded history$/);
  assert.equal((chart.line.match(/L/g) || []).length, 2);
  assert.equal((chart.isolatedDots.match(/M/g) || []).length, 1);
});

test("archive to raw uses the bucket window without hiding a full missing raw minute", () => {
  const archived = { ...point(4, 0), resolution: "5m" };
  const chart = (left, time) => marketHistoryChart(normalizeMarketObservations([left, point(5, time)]));
  assert.doesNotMatch(chart(archived, 300_000).coverage, /gap/);
  assert.match(chart(archived, 360_000).coverage, /1 gap in loaded history$/);
  assert.match(chart({ ...archived, resolution: "unknown" }, 300_000).coverage, /1 gap/);
  assert.match(chart({ ...archived, createdAt: point(4, 60_000).createdAt }, 300_000).coverage, /1 gap/);
  const zoom = (...tail) => marketHistoryChart(normalizeMarketObservations([archived, ...tail]), "after-gap");
  assert.equal(zoom(point(5, 300_000), point(6, 301_000)).range, "all");
  assert.equal(zoom(point(5, 360_000)).range, "all");
  assert.equal(zoom(point(5, 360_000), point(6, 360_000)).range, "all");
  const last = zoom(point(5, 360_000), point(6, 361_000), point(7, 900_003), point(8, 900_000));
  assert.deepEqual(last.ranges, ["all", "after-gap"]);
  assert.deepEqual(last.records.map(({ tickIndex, x }) => [tickIndex, x]), [[8, 18], [7, 702]]);
  assert.doesNotMatch(last.coverage, /gap/);
});

test("a listing needs matching exact prices, a new tick, and the same live session", () => {
  const asset = { id: "ARC", symbol: "ARC", listingCurrencyCode: "ELD", price: 8.125, currentPriceDecimal: "8.1250" };
  const value = "999999999999.9997";
  const latest = { ...point(43, 1000, Number(value)), priceDecimal: value };
  const response = { asset: { assetId: "ARC", ticker: "ARC", listingCurrencyCode: "ELD",
    currentPrice: latest.price, currentPriceDecimal: value, changePct: 3.125 }, tickIndex: 43 };
  const listing = readSelectedListing(response, asset, latest);
  assert.deepEqual(listing, { price: latest.price, currentPriceDecimal: value, change: 3.125, tickIndex: 43 });
  const session = {};
  const marketHistory = { assetId: "ARC", currency: "ELD", session, listing, points: [latest] };
  const data = { market: { tickIndex: 42 }, marketHistory, session };
  assert.equal(selectedMarketListing(data, asset), listing);
  assert.equal(selectedMarketListing({ ...data, session: {} }, asset), null);
  assert.equal(marketHistoryForInstrument({ ...data, session: {} }, asset), asset);
  for (const tickIndex of [43, 44, null, -1, 41.5]) {
    assert.equal(selectedMarketListing({ ...data, market: { tickIndex } }, asset), null);
  }
  for (const patch of [{ ticker: "OTHER" }, { assetId: "OTHER" }, { listingCurrencyCode: "NRC" },
    { currentPriceDecimal: "999999999999.9998" }, { currentPriceDecimal: undefined },
    { currentPrice: 15 }, { changePct: Infinity }]) {
    assert.equal(readSelectedListing({ ...response, asset: { ...response.asset, ...patch } }, asset, latest), null);
  }
  for (const event of [null, { ...latest, tickIndex: 44 }, { ...latest, resolution: "5m" }, { ...latest, price: 9 }]) {
    assert.equal(readSelectedListing(response, asset, event), null);
  }
  const zero = { ...response.asset, currentPriceDecimal: "0.0000", currentPrice: 0, changePct: -100 };
  assert.equal(readSelectedListing({ ...response, asset: zero }, asset, { ...latest, price: 0, priceDecimal: "0" }).price, 0);
});

test("Market axes show the plotted extrema and elapsed UTC time, including midnight and exact adjacent prices", () => {
  const low = "999999999999.9997";
  const high = "999999999999.9998";
  const records = [
    { ...point(12, 86_340_000, Number(high)), priceDecimal: high },
    { ...point(13, 86_400_000, Number(low)), priceDecimal: low },
    { ...point(14, 86_460_000, Number(high)), priceDecimal: high },
  ];
  const scale = (rows, currency) => renderRecorded(rows, currency).match(/<div data-player-market-chart-scale>([\s\S]*?)<\/div>\s*<\/div>/u)?.[1] || "";
  const plotted = scale(records, "ELD");
  assert.ok(plotted.includes("ELD 999,999,999,999.9997"));
  assert.ok(plotted.includes("ELD 999,999,999,999.9998"));
  assert.match(plotted, /2026-07-18[\s\S]*23:59[\s\S]*2026-07-19[\s\S]*00:01/u);
  assert.doesNotMatch(plotted, /1,000,000,000,000/u);
  assert.equal(scale([]), "");
  const flat = scale([point(1, 1, 0), point(2, 2, 0)]);
  assert.match(flat, /00:00:00\.001[\s\S]*00:00:00\.002/u);
  assert.equal((flat.match(/<dd>/gu) || []).length, 1);
  assert.equal((scale([point(1, 0)]).match(/<time /gu) || []).length, 1);
  assert.doesNotMatch(scale([point(1, 0)], ""), /ECO/u);
});
