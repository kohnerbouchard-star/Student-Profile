import { EdgeActivationError } from "../../../platform/supabase/edgeResponse.ts";
import { toStoryCashChroniclePage, type StoryCashChronicleQuery } from "../contracts/storyCashChronicle.ts";
import type { StoryChronicleClient } from "./supabaseStoryChronicle.ts";

export async function listStoryCashChronicle(
  client: StoryChronicleClient,
  scope: { readonly gameId: string; readonly playerId: string },
  query: StoryCashChronicleQuery,
) {
  const { data, error } = await client.rpc("read_story_cash_chronicle_v1", {
    p_game_session_id: scope.gameId,
    p_player_id: scope.playerId,
    p_delivery_ref: query.deliveryRef,
    p_limit: query.limit + 1,
    p_before_posted_at: query.before?.postedAt ?? null,
    p_before_receipt_ref: query.before?.receiptId ?? null,
  });

  if (!error && Array.isArray(data)) {
    try {
      return toStoryCashChroniclePage(data, query);
    } catch {
      // Malformed service rows are an unavailable cash read, even when the request was valid.
    }
  }
  throw new EdgeActivationError("story_cash_history_unavailable", "Story cash activity couldn’t load. Try again.", 503, true);
}
