import { EdgeActivationError } from "../../../platform/supabase/edgeResponse.ts";
import type { ChronicleDeliveryDetailQuery } from "../../../shared/chronicleRecordValues.ts";
import { toStoryLocationChroniclePage } from "../contracts/storyLocationChronicle.ts";

interface StoryLocationChronicleClient {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ readonly data: unknown; readonly error: unknown }>;
}

export async function listStoryLocationChronicle(
  client: StoryLocationChronicleClient,
  scope: { readonly gameId: string; readonly playerId: string },
  query: ChronicleDeliveryDetailQuery,
) {
  try {
    const { data, error } = await client.rpc("read_story_location_chronicle_v1", {
      p_game_session_id: scope.gameId,
      p_player_id: scope.playerId,
      p_delivery_ref: query.deliveryRef,
      p_limit: query.limit + 1,
      p_before_applied_at: query.before?.recordedAt ?? null,
      p_before_receipt_ref: query.before?.receiptId ?? null,
    });
    if (error || !Array.isArray(data)) throw new Error("Invalid Story location history data.");
    return toStoryLocationChroniclePage(data, query);
  } catch {
    throw new EdgeActivationError(
      "story_location_history_unavailable", "Story location changes couldn’t load. Try again.", 503, true,
    );
  }
}
