const validClass = value => typeof value === "string" && /^smc_[0-9a-f]{64}$/.test(value);

function revisionOf(value) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(value)) return null;
  const revision = BigInt(value);
  return revision <= 9223372036854775807n ? revision : null;
}

function hasFields(value, fields) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
}

// Only the existing private Stock publisher's normalized message is admissible.
// A class revision may cover other tickers or a missed commit in this selection.
function noticeRevision(message, classRef) {
  if (!hasFields(message, ["private", "channel", "event", "payload"]) || message.private !== true
    || message.channel !== "game:stock:v2:" + classRef || message.event !== "stock_tick_v2") return null;
  const { payload } = message;
  if (!hasFields(payload, ["version", "classRef", "revision", "tickers"])
    || payload.version !== 2 || payload.classRef !== classRef) return null;
  const { tickers } = payload;
  if (!Array.isArray(tickers) || tickers.length < 1 || tickers.length > 64) return null;
  for (const ticker of tickers) {
    if (typeof ticker !== "string" || !/^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(ticker)) return null;
  }
  return new Set(tickers).size === tickers.length ? revisionOf(payload.revision) : null;
}

// HTTP-only readers learn the class from the first authorized checkpoint.
export function createMarketSnapshotReader(readCheckpoint) {
  return createReader(readCheckpoint).readSnapshot;
}

// The role owner supplies the admitted scope and retires the session on exit.
// Receiving a notice never starts a request, timer, subscription or economic action.
export function createMarketObservationSession({ classRef, readCheckpoint }) {
  if (!validClass(classRef)) throw new TypeError("An admitted Market class is required.");
  return createReader(readCheckpoint, classRef, new AbortController());
}

function createReader(readCheckpoint, classRef, lifetime) {
  if (typeof readCheckpoint !== "function") throw new TypeError("A Market checkpoint reader is required.");
  let floor = 0n;
  let sequence = 0;
  let announced = 0n;
  let unconfirmed = null;

  function receive(message) {
    if (!lifetime || lifetime.signal.aborted) return false;
    const revision = noticeRevision(message, classRef);
    if (revision === null || revision <= floor || revision <= announced || revision === unconfirmed) return false;
    announced = revision;
    return true;
  }

  async function readSnapshot({ read, signal, isCurrent = () => true }) {
    if (lifetime) signal = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal;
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
      if (value?.version !== 1 || !validClass(value.classRef)
        || (classRef !== undefined && value.classRef !== classRef)) {
        throw new Error("Invalid Market checkpoint");
      }
      const revision = revisionOf(value.revision);
      if (revision === null || revision < floor) throw new Error("Invalid Market revision");
      classRef = value.classRef;
      floor = revision;
      return revision;
    }

    // Commit order is independent of the chart's simulation ticks. A changed
    // closing checkpoint can open one retry. Further churn waits for cadence.
    let before;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      before ??= await checkpoint();
      assertCurrent();
      const result = await read(signal);
      const after = await checkpoint();
      assertCurrent();
      if (after === before && announced <= after) return result;
      // A newer notice may have overtaken an already-issued closing response.
      // In that case even the next opening checkpoint must be read afresh.
      before = announced > after ? undefined : after;
    }
    if (announced > floor) {
      // Never advance the HTTP floor from an event alone. Quarantine one
      // uncorroborated hint so its replay cannot pin every future read.
      unconfirmed = announced;
      announced = 0n;
    }
    throw Object.assign(new Error("Market changed during both reads"), { retryable: true });
  }

  return Object.freeze({ readSnapshot, receive, retire: () => lifetime?.abort() });
}
