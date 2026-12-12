const CLASS_REFERENCE = /^smc_[0-9a-f]{64}$/u;
const REVISION = /^(?:0|[1-9][0-9]{0,18})$/u;
const PUBLIC_TICKER = /^[A-Z0-9][A-Z0-9.-]{0,15}$/u;
const MAX_TICKERS = 64;

export interface GamePrivateStockTickMessage {
  readonly private: true;
  readonly channel: `game:stock:v2:${string}`;
  readonly event: "stock_tick_v2";
  readonly payload: {
    readonly version: 2;
    readonly classRef: string;
    readonly revision: string;
    readonly tickers: readonly string[];
  };
}

export function parseStockObservationRevision(value: unknown): bigint | null {
  if (typeof value !== "string" || !REVISION.test(value)) return null;
  const revision = BigInt(value);
  return revision <= 9223372036854775807n ? revision : null;
}

export function isGamePrivateStockTickTickerList(
  tickers: readonly string[],
): boolean {
  return tickers.length > 0 && tickers.length <= MAX_TICKERS &&
    new Set(tickers).size === tickers.length &&
    tickers.every((ticker) => PUBLIC_TICKER.test(ticker));
}

export function buildGamePrivateStockTickMessage(
  checkpoint: { readonly classRef: string; readonly revision: string },
  tickers: readonly string[],
): GamePrivateStockTickMessage | null {
  const sequence = parseStockObservationRevision(checkpoint.revision);
  if (
    !CLASS_REFERENCE.test(checkpoint.classRef) ||
    sequence === null || sequence === 0n ||
    !isGamePrivateStockTickTickerList(tickers)
  ) return null;

  const { classRef, revision } = checkpoint;
  return {
    private: true,
    channel: `game:stock:v2:${classRef}`,
    event: "stock_tick_v2",
    payload: { version: 2, classRef, revision, tickers: [...tickers].sort() },
  };
}
