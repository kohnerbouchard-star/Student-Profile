import assert from "node:assert/strict";
import test from "node:test";
import { createMarketObservationSession, createMarketSnapshotReader } from "../frontend/src/core/market-observation-snapshot.js";

const checkpoint = (revision, scope = "a") => ({ version: 1, classRef: "smc_" + scope.repeat(64), revision });
const classRef = checkpoint("0").classRef;
const notice = (revision, tickers = ["PERX"]) => ({
  private: true, event: "stock_tick_v2", channel: "game:stock:v2:" + classRef,
  payload: { version: 2, revision, classRef, tickers },
});

test("a late closing reply overtaken by a private commit requires a new opening checkpoint", async () => {
  const closing = Promise.withResolvers(), waiting = Promise.withResolvers();
  const calls = [];
  const results = [checkpoint("5"), closing.promise, checkpoint("7"), checkpoint("7")];
  const session = createMarketObservationSession({ classRef, readCheckpoint() {
    calls.push("checkpoint");
    if (results.length === 3) waiting.resolve();
    return results.shift();
  } });
  const charts = ["discard", "current"];
  const result = session.readSnapshot({ read() { calls.push("chart"); return charts.shift(); } });
  await waiting.promise;
  assert.equal(session.receive(notice("7", ["BETA", "PERX"])), true);
  for (let n = 0; n < 150; n++) assert.equal(session.receive(notice(n % 2 ? "6" : "7")), false);
  assert.equal(calls.length, 3);
  closing.resolve(checkpoint("5"));
  assert.equal(await result, "current");
  assert.deepEqual(calls, ["checkpoint", "chart", "checkpoint", "checkpoint", "chart", "checkpoint"]);
  assert.equal(session.receive(notice("7")), false);
});

test("no private message is needed for cadence to repair a missed publication", async () => {
  let checks = 0, revision = "5";
  const session = createMarketObservationSession({ classRef, readCheckpoint() { checks++; return checkpoint(revision); } });
  const read = () => revision;
  assert.equal(await session.readSnapshot({ read }), "5");
  revision = "9";
  assert.equal(await session.readSnapshot({ read }), "9");
  assert.equal(session.receive(notice("8")), false);
  assert.equal(session.receive(notice("9")), false);
  assert.equal(checks, 4);
});

test("private notices require the admitted channel, class, exact schema and bounded public tickers", async () => {
  const other = checkpoint("1", "b");
  const message = notice("6");
  const session = createMarketObservationSession({ classRef, readCheckpoint: () => other });
  assert.throws(() => createMarketObservationSession({ readCheckpoint: assert.fail }), /class/);
  for (const invalid of [
    null, [], {}, { ...message, private: false }, { ...message, event: "stock_tick" },
    { ...message, channel: "game:stock:v2:" + other.classRef },
    { ...message, payload: { ...message.payload, classRef: other.classRef } },
    { ...message, payload: { ...message.payload, version: "2" } },
    { ...message, payload: { ...message.payload, holdings: [] } }, { ...message, price: 8 },
    ...[0, "0", "01", 6, "6e0", "9223372036854775808"].map(value => notice(value)),
    ...[[], ["a"], ["A", "A"], ["PERX", 1], ["A".repeat(17)], Array.from({ length: 65 }, (_, n) => "A"+n)].map(t => notice("6", t)),
  ]) assert.equal(session.receive(invalid), false);
  assert.equal(session.receive(message), true);
  await assert.rejects(session.readSnapshot({ read: assert.fail }), /checkpoint/);
});

test("a future hint cannot promote a revision or indefinitely stall authoritative reads", async () => {
  let reads = 0;
  const session = createMarketObservationSession({ classRef, readCheckpoint: () => checkpoint("6") });
  const read = () => ++reads;
  const future = notice("9223372036854775807");
  assert.equal(session.receive(future), true);
  await assert.rejects(session.readSnapshot({ read }), error => error.retryable === true);
  assert.equal(reads, 2);
  assert.equal(session.receive(future), false);
  assert.equal(await session.readSnapshot({ read }), 3);
  assert.equal(session.receive(notice("7")), true);
});

for (const phase of ["opening", "chart", "closing"]) {
  test(`retiring the prior class during ${phase} cancels work and rejects later messages`, async () => {
    const entered = Promise.withResolvers(), held = Promise.withResolvers();
    let checks = 0;
    function gate(part, signal) {
      if (phase === part) { entered.resolve(signal); return held.promise; }
      return checkpoint("4");
    }
    const session = createMarketObservationSession({ classRef, readCheckpoint: ({ signal }) =>
      gate(++checks === 1 ? "opening" : "closing", signal) });
    const parent = new AbortController();
    const result = session.readSnapshot({ signal: parent.signal, read: signal => gate("chart", signal) });
    const signal = await entered.promise;
    session.retire();
    session.retire();
    assert.equal(signal.aborted, true);
    assert.equal(parent.signal.aborted, false);
    assert.equal(session.receive(notice("5")), false);
    held.resolve(checkpoint("4"));
    await assert.rejects(result, { name: "AbortError" });
    await assert.rejects(session.readSnapshot({ read: assert.fail }), { name: "AbortError" });
    assert.equal(checks, phase === "closing" ? 2 : 1);
  });
}

test("a cancelled selection leaves the admitted class usable for its next symbol", async () => {
  const started = Promise.withResolvers(), held = Promise.withResolvers();
  const revisions = ["8", "9", "9"];
  const session = createMarketObservationSession({ classRef, readCheckpoint: () => checkpoint(revisions.shift()) });
  const selection = new AbortController();
  const previous = session.readSnapshot({ signal: selection.signal, read(signal) {
    started.resolve(signal);
    return held.promise;
  } });
  const active = await started.promise;
  selection.abort();
  assert.equal(active.aborted, true);
  assert.equal(session.receive(notice("9", ["OTHER"])), true);
  assert.equal(await session.readSnapshot({ read: () => "new chart" }), "new chart");
  held.resolve("old chart");
  await assert.rejects(previous, { name: "AbortError" });
  assert.equal(revisions.length, 0);
});

test("a commit inside the read window discards the old chart and costs one bounded retry", async () => {
  const revisions = ["9007199254740992", "9007199254740993", "9007199254740993"];
  const snapshot = createMarketSnapshotReader(() => checkpoint(revisions.shift()));
  const charts = [{ tick: 16 }, { tick: 12 }];
  assert.deepEqual(await snapshot({ read: () => charts.shift() }), { tick: 12 });
  assert.equal(revisions.length + charts.length, 0);
});

test("a second change leaves a revision floor for the next scheduled read", async () => {
  const revisions = ["3", "4", "5", "4", "5", "5"];
  const snapshot = createMarketSnapshotReader(() => checkpoint(revisions.shift()));
  let count = 0;
  const read = () => ++count;
  await assert.rejects(snapshot({ read }), /changed/);
  assert.equal(count, 2);
  await assert.rejects(snapshot({ read }), /revision/);
  assert.equal(await snapshot({ read }), 3);
});

test("malformed checkpoints, class changes and backwards reads cannot certify a chart", async () => {
  for (const bad of [null, { ...checkpoint("9"), version: "1" }, checkpoint("10", "b"),
    checkpoint("9", "G"), checkpoint("9", ""), checkpoint(9), checkpoint("09"), checkpoint("8"),
    checkpoint("-1"), checkpoint("9.0"), checkpoint("9223372036854775808")]) {
    const queue = [checkpoint("9"), bad, checkpoint("9", "b")];
    const snapshot = createMarketSnapshotReader(() => queue.shift());
    let count = 0;
    const read = () => ++count;
    await assert.rejects(snapshot({ read }), /Invalid Market/);
    await assert.rejects(snapshot({ read }), /checkpoint/);
    assert.equal(count, 1);
  }
});

test("late checkpoint and retired selection cannot change the active scope", async () => {
  const delayed = Promise.withResolvers();
  const queue = [delayed.promise, checkpoint("0"), checkpoint("0"), checkpoint("1")];
  const snapshot = createMarketSnapshotReader(() => queue.shift());
  const read = () => "current";
  const old = snapshot({ read: assert.fail });
  assert.equal(await snapshot({ read }), "current");
  delayed.resolve(checkpoint("99", "b"));
  await assert.rejects(old, { name: "AbortError" });
  let current = true;
  await assert.rejects(snapshot({ read() { current = false; }, isCurrent: () => current }), { name: "AbortError" });
  assert.equal(queue.length, 0);
});

test("aborting the closing checkpoint prevents both publication and retry", async () => {
  const controller = new AbortController();
  let reads = 0;
  const snapshot = createMarketSnapshotReader(({ signal }) => {
    assert.equal(signal, controller.signal);
    if (reads) controller.abort();
    return checkpoint(String(reads));
  });
  await assert.rejects(snapshot({ read: () => ++reads, signal: controller.signal }), { name: "AbortError" });
  assert.equal(reads, 1);
});

test("permission and rate-limit errors retain role-specific recovery without retrying", async () => {
  for (const step of [1, 2, 3]) {
    const failure = Object.assign(new Error(), { status: step === 2 ? 403 : 429, retryAfterMs: 60000 });
    let calls = 0;
    const next = () => {
      if (++calls === step) throw failure;
      return checkpoint("9223372036854775807");
    };
    await assert.rejects(createMarketSnapshotReader(next)({ read: next }), (error) => error === failure);
    assert.equal(calls, step);
  }
});
