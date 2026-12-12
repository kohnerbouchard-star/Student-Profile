import {
  buildGamePrivateStockTickMessage,
  type GamePrivateStockTickMessage,
  isGamePrivateStockTickTickerList,
  parseStockObservationRevision,
} from "../../game-realtime/index.ts";
import type {
  StockMarketRunnerApplyResult,
  StockMarketRunnerLoadedState,
  StockMarketRunnerPersistencePayload,
} from "../contracts/stockMarketRunnerContracts.ts";
interface StockObservationCheckpoint {
  readonly classRef: string;
  readonly revision: string;
}

export interface StockMarketRunnerPrivateTickPublisher {
  readCheckpoint(gameId: string): Promise<StockObservationCheckpoint | null>;
  publish(message: GamePrivateStockTickMessage): Promise<boolean>;
}

export async function prepareStockMarketRunnerPrivateTick(
  publisher: StockMarketRunnerPrivateTickPublisher,
  gameId: string,
  assets: StockMarketRunnerLoadedState["assets"],
  payload: StockMarketRunnerPersistencePayload,
): Promise<
  ((applied: StockMarketRunnerApplyResult) => Promise<void>) | undefined
> {
  if (payload.gameSessionId !== gameId) return;
  const tickerByAsset = new Map(
    assets.map((asset) => [asset.assetId, asset.ticker]),
  );
  const tickers = payload.tickRows.map((row) => row.ticker);
  if (
    !isGamePrivateStockTickTickerList(tickers) ||
    payload.tickRows.some((row) =>
      tickerByAsset.get(row.stock_asset_id) !== row.ticker ||
      row.game_session_id !== gameId || row.tick_index !== payload.tickIndex
    )
  ) return;

  const before = await readPreviewCheckpoint(publisher, gameId);
  if (!before) return;
  const previousRevision = parseStockObservationRevision(before.revision);
  if (previousRevision === null) return;

  return async (applied) => {
    if (
      applied.assetsUpdated !== payload.assetUpdates.length ||
      applied.ticksInserted !== payload.tickRows.length
    ) return;

    const after = await readPreviewCheckpoint(publisher, gameId);
    if (
      !after || after.classRef !== before.classRef ||
      parseStockObservationRevision(after.revision) !== previousRevision + 1n
    ) return;

    const message = buildGamePrivateStockTickMessage(after, tickers);
    if (!message) return;

    try {
      if (await publisher.publish(message)) return;
    } catch {
      // A preview failure leaves the committed tick and public notice intact.
    }
    console.warn("stock_market_runner_private_tick_publish_failed");
  };
}

async function readPreviewCheckpoint(
  publisher: StockMarketRunnerPrivateTickPublisher,
  gameId: string,
): Promise<StockObservationCheckpoint | null> {
  try {
    return await publisher.readCheckpoint(gameId);
  } catch {
    return null;
  }
}
