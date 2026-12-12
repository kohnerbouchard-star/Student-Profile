import { sha256Hex } from "../../../platform/supabase/edgeCrypto.ts";

interface StockObservationCheckpointClient {
  rpc(name: string, args: { p_game_session_id: string }): PromiseLike<{
    data: unknown;
    error: unknown;
  }>;
}

const GAME_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const REVISION = /^(?:0|[1-9][0-9]{0,18})$/u;
const MAX_REVISION = 9223372036854775807n;

export interface StockObservationCheckpoint {
  readonly version: 1;
  readonly classRef: string;
  readonly revision: string;
}

// Use only the class ID resolved by the calling role's existing admission.
export async function readStockObservationCheckpoint(
  client: StockObservationCheckpointClient,
  admittedGameId: string,
): Promise<StockObservationCheckpoint | null> {
  const gameId = admittedGameId.toLowerCase();
  if (!GAME_ID.test(gameId)) return null;

  try {
    const { data, error } = await client.rpc(
      "read_stock_observation_revision_v1",
      {
        p_game_session_id: gameId,
      },
    );
    if (
      error || typeof data !== "string" || !REVISION.test(data) ||
      BigInt(data) > MAX_REVISION
    ) return null;

    const digest = await sha256Hex(`econovaria:stock-observation:v1:${gameId}`);
    return { version: 1, classRef: `smc_${digest}`, revision: data };
  } catch {
    return null;
  }
}
