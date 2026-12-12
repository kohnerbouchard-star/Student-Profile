import type { PlayerRequestScope } from "../../players/index.ts";
import { WorldRuntimeError } from "../contracts/worldRuntimeContracts.ts";
import type { DatabaseResult } from "./playerWorldRuntimeRows.ts";

interface TravelQuoteCloseClient {
  rpc(
    functionName: "close_expired_player_travel_quote_v1",
    args: Readonly<Record<string, unknown>>,
  ): Promise<DatabaseResult<unknown>>;
}

export async function closeExpiredPlayerTravelQuote(
  client: TravelQuoteCloseClient,
  scope: PlayerRequestScope,
  publicQuoteId: string,
): Promise<"committed" | "expired" | "unresolved"> {
  const { data, error } = await client.rpc("close_expired_player_travel_quote_v1", {
    p_game_session_id: scope.gameId,
    p_player_id: scope.playerUuid,
    p_quote_public_id: publicQuoteId,
  });
  if (!error && (data === "committed" || data === "expired" || data === "unresolved")) return data;
  throw new WorldRuntimeError(
    "world_travel_quote_close_unavailable",
    "We couldn’t confirm what happened to this travel quote.",
    true,
  );
}
