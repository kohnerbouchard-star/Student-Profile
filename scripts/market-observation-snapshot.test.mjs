import assert from "node:assert/strict";
import test from "node:test";
import { createMarketSnapshotReader } from "../frontend/src/core/market-observation-snapshot.js";

const checkpoint = (revision, scope = "a") => ({ version: 1, classRef: "smc_" + scope.repeat(64), revision });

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
