import type { PlayerRequestScope } from "../../players/index.ts";
import { WorldRuntimeError, type PlayerTravelJourney } from "../contracts/worldRuntimeContracts.ts";
import { mapTravelJourneyRow } from "./playerWorldRuntimeRowMapping.ts";
import type { PlayerWorldRuntimeSupabaseClient, TravelJourneyRow } from "./playerWorldRuntimeRows.ts";

interface TravelReceiptRow extends TravelJourneyRow {
  readonly game_session_id: string;
  readonly player_id: string;
  readonly quote_id: string;
  readonly quote: {
    readonly id: string;
    readonly game_session_id: string;
    readonly player_id: string;
    readonly public_id: string;
    readonly status: string;
  };
}

export async function readPlayerTravelReceipt(
  client: PlayerWorldRuntimeSupabaseClient,
  scope: PlayerRequestScope,
  publicQuoteId: string,
): Promise<PlayerTravelJourney | null> {
  const result = await client.from<TravelReceiptRow>("player_travel_journeys")
    .select(
      "game_session_id,player_id,quote_id,public_id,from_location_id,to_location_id,currency_code,total_cost_minor," +
        "total_duration_minutes,status,departed_at,arrival_at,completed_at," +
        "quote:player_travel_quotes!inner(id,game_session_id,player_id,public_id,status)",
    )
    .eq("game_session_id", scope.gameId)
    .eq("player_id", scope.playerUuid)
    .eq("quote.game_session_id", scope.gameId)
    .eq("quote.player_id", scope.playerUuid)
    .eq("quote.public_id", publicQuoteId)
    .eq("quote.status", "consumed")
    .maybeSingle();
  if (result.error) throw travelReceiptUnavailable();
  return result.data ? mapTravelReceipt(result.data, scope, publicQuoteId) : null;
}

function mapTravelReceipt(
  row: TravelReceiptRow,
  scope: PlayerRequestScope,
  publicQuoteId: string,
): PlayerTravelJourney {
  const quote = row.quote;
  if (row.game_session_id !== scope.gameId || row.player_id !== scope.playerUuid ||
      !quote || quote.game_session_id !== scope.gameId || quote.player_id !== scope.playerUuid ||
      !quote.id || quote.id !== row.quote_id || quote.public_id !== publicQuoteId ||
      quote.status !== "consumed" || !/^trj_[0-9a-f]{32}$/u.test(row.public_id) ||
      !/^loc_[a-z0-9_]+$/u.test(row.from_location_id) ||
      !/^loc_[a-z0-9_]+$/u.test(row.to_location_id) ||
      row.from_location_id === row.to_location_id ||
      (row.status !== "in_transit" && row.status !== "completed") ||
      (row.status === "in_transit" ? row.completed_at !== null : typeof row.completed_at !== "string") ||
      row.total_cost_minor === null || row.total_cost_minor === "") {
    throw travelReceiptUnavailable();
  }
  try {
    return mapTravelJourneyRow(row);
  } catch (error) {
    if (error instanceof WorldRuntimeError) throw travelReceiptUnavailable();
    throw error;
  }
}

function travelReceiptUnavailable(): WorldRuntimeError {
  return new WorldRuntimeError(
    "world_travel_receipt_unavailable",
    "We couldn’t check the recorded trip. Try again.",
    true,
  );
}
