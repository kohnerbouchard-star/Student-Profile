// One reader per admitted class and session. The role adapter owns authorization,
// timeouts and uncached HTTP reads. No transport is enabled by constructing it.
export function createMarketSnapshotReader(readCheckpoint) {
  if (typeof readCheckpoint !== "function") throw new TypeError("A Market checkpoint reader is required.");
  let classRef;
  let floor = 0n;
  let sequence = 0;

  return async function readSnapshot({ read, signal, isCurrent = () => true }) {
    const ticket = ++sequence;
    function assertCurrent() {
      if (signal?.aborted || ticket !== sequence || !isCurrent()) {
        throw new DOMException("Market read superseded", "AbortError");
      }
    }
    async function checkpoint() {
      assertCurrent();
      const value = await readCheckpoint({ signal });
      assertCurrent();
      if (value?.version !== 1 || typeof value.classRef !== "string" || !/^smc_[0-9a-f]{64}$/.test(value.classRef)
        || (classRef !== undefined && value.classRef !== classRef)
        || typeof value.revision !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(value.revision)) {
        throw new Error("Invalid Market checkpoint");
      }
      const revision = BigInt(value.revision);
      if (revision < floor || revision > 9223372036854775807n) throw new Error("Invalid Market revision");
      classRef = value.classRef;
      floor = revision;
      return revision;
    }

    // Commit order is independent of the chart's simulation ticks. A changed
    // closing checkpoint can open one retry. Further churn waits for cadence.
    let before = await checkpoint();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      assertCurrent();
      const result = await read();
      const after = await checkpoint();
      assertCurrent();
      if (after === before) return result;
      before = after;
    }
    throw Object.assign(new Error("Market changed during both reads"), { retryable: true });
  };
}
