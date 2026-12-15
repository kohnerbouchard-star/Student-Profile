import assert from "node:assert/strict";
import test from "node:test";
import { createMarketSnapshotReader } from "../frontend/src/core/market-observation-snapshot.js";
import { flushHistory, marketHistoryFixture } from "../player-terminal/tests/fixtures/market-history-flow.mjs";

const checkpoint = (revision) => ({ version: 1, classRef: "smc_" + "a".repeat(64), revision });
const snapshotFixture = (t, readCheckpoint) => marketHistoryFixture(t, createMarketSnapshotReader(readCheckpoint));

test("invalidating the selected asset during the closing checkpoint retires its price and releases loading", async (t) => {
  const closing = Promise.withResolvers();
  let checkpoints = 0;
  const { terminal, history, requests, advance } = snapshotFixture(t, () => ++checkpoints === 2 ? closing.promise : checkpoint("1"));
  await flushHistory();
  assert.equal(checkpoints, 2);
  assert.equal(history().request, "loading");
  terminal.freshness.invalidate(["marketAsset"]);
  closing.resolve(checkpoint("1"));
  await flushHistory();
  assert.equal(history().historyStatus, "last-loaded");
  assert.notEqual(history().request, "loading");
  assert.equal(history().listing, null);
  assert.deepEqual(history().points.map((point) => point.price), [8]);
  assert.equal(requests.length, 1);
  await advance(15_000);
  assert.equal(history().request, "ready");
  assert.equal(history().listing.currentPriceDecimal, "13.0000");
});

test("two changing checkpoints leave the old chart visible until a bounded retry is stable", async (t) => {
  const revisions = ["10", "11", "12", "12", "13", "13"];
  const { terminal, history, requests, html, advance } = snapshotFixture(t, () => checkpoint(revisions.shift()));
  const prices = [];
  terminal.subscribe(({ data }) => {
    if (data.marketHistory?.listing) prices.push(data.marketHistory.listing.currentPriceDecimal);
  });
  await flushHistory();
  assert.equal(history().request, "failed");
  assert.match(html(), /Last loaded history/);
  assert.match(html(), /We couldn’t load price history/);
  assert.deepEqual(history().points.map((point) => point.price), [8]);
  assert.deepEqual(prices, []);
  await advance(14_999);
  assert.equal(requests.length, 2);
  await advance(1);
  assert.deepEqual(prices, ["15.0000"]);
  assert.deepEqual(history().points.map((point) => point.price), [8, 15]);
  assert.doesNotMatch(html(), /Last loaded history/);
  assert.deepEqual(requests, Array(4).fill(["marketAsset", "GET", "history"]));
});

test("a closing checkpoint rate limit blocks both reads even after asset invalidation", async (t) => {
  let checkpoints = 0;
  const { terminal, history, html, requests, advance } = snapshotFixture(t, () => {
    if (++checkpoints === 2) throw Object.assign(new Error(), { status: 429, retryAfterMs: 40_000 });
    return checkpoint("1");
  });
  await flushHistory();
  assert.equal(history().request, "rate-limited");
  assert.match(html(), /Price history is temporarily busy/);
  assert.match(html(), /Last loaded history/);
  terminal.freshness.invalidate(["marketAsset"]);
  await advance(39_999);
  assert.deepEqual([checkpoints, requests.length], [2, 1]);
  await advance(1);
  assert.deepEqual([checkpoints, requests.length], [4, 2]);
  assert.equal(history().request, "ready");
  assert.equal(history().listing.currentPriceDecimal, "13.0000");
});

test("a session change aborts the held checkpoint and ignores its late price", async (t) => {
  const closing = Promise.withResolvers();
  let checkpoints = 0, retiredSignal;
  const { terminal, history, requests } = snapshotFixture(t, ({ signal }) => {
    if (++checkpoints !== 2) return checkpoint("1");
    retiredSignal = signal;
    return closing.promise;
  });
  await flushHistory();
  assert.equal(retiredSignal.aborted, false);
  const session = {};
  terminal.freshness.reset();
  terminal.setState(({ data, ...state }) => ({ ...state, data: { ...data, session, marketHistory: null } }));
  assert.equal(retiredSignal.aborted, true);
  await flushHistory();
  const current = history();
  assert.equal(current.session, session);
  assert.equal(current.listing.currentPriceDecimal, "13.0000");
  closing.resolve(checkpoint("2"));
  await flushHistory();
  assert.equal(history(), current);
  assert.deepEqual([checkpoints, requests.length], [4, 2]);
});
