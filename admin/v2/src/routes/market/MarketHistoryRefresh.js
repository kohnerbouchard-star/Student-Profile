// The stock runner checks eligible games once a minute. One selected chart
// response can contain 500 observations, so renew after completion at that cadence.
export const MARKET_HISTORY_REFRESH_MS = 60_000;

export function createMarketHistoryRefresh({ runtime = globalThis, eligible, refresh }) {
  const documentRef = runtime.document;
  let timer = null;
  let pending = null;
  let delay = MARKET_HISTORY_REFRESH_MS;
  let suspended = false;
  let stopped = false;
  let destroyed = false;

  function canRun() {
    return !destroyed && !stopped && !suspended && documentRef?.visibilityState === "visible"
      && runtime.navigator?.onLine !== false && eligible();
  }

  function sync() {
    if (!canRun()) {
      if (timer !== null) runtime.clearTimeout(timer);
      timer = null;
      pending?.abort();
      return;
    }
    if (timer === null && !pending) timer = runtime.setTimeout(check, delay);
  }

  function setDelay(retryAfter) {
    stopped = retryAfter === null;
    delay = Math.max(MARKET_HISTORY_REFRESH_MS, retryAfter || 0);
  }

  async function check() {
    timer = null;
    if (!canRun()) return;
    const request = new AbortController();
    pending = request;
    try {
      const retryAfter = await refresh(request.signal);
      if (!request.signal.aborted) setDelay(retryAfter);
    } finally {
      pending = null;
      sync();
    }
  }

  function hidePage() {
    suspended = true;
    sync();
  }

  function showPage() {
    suspended = false;
    sync();
  }

  documentRef?.addEventListener("visibilitychange", sync);
  runtime.addEventListener?.("online", sync);
  runtime.addEventListener?.("offline", sync);
  runtime.addEventListener?.("pagehide", hidePage);
  runtime.addEventListener?.("pageshow", showPage);

  return {
    sync,
    restart(retryAfter) {
      if (timer !== null) runtime.clearTimeout(timer);
      timer = null;
      setDelay(retryAfter);
      sync();
    },
    destroy() {
      destroyed = true;
      sync();
      documentRef?.removeEventListener("visibilitychange", sync);
      runtime.removeEventListener?.("online", sync);
      runtime.removeEventListener?.("offline", sync);
      runtime.removeEventListener?.("pagehide", hidePage);
      runtime.removeEventListener?.("pageshow", showPage);
    },
  };
}
