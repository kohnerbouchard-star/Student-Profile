import { EdgeActivationError } from "../../../platform/supabase/edgeResponse.ts";
import {
  toStoryDeliveryChroniclePage,
  type StoryDeliveryChronicleQuery,
} from "../contracts/storyDeliveryChronicle.ts";

interface StoryDeliveryChronicleClient {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ readonly data: unknown; readonly error: unknown }>;
}

export async function listStoryDeliveryChronicle(
  client: StoryDeliveryChronicleClient,
  scope: { readonly gameId: string; readonly playerId: string },
  query: StoryDeliveryChronicleQuery,
) {
  const { data, error } = await client.rpc("read_story_delivery_chronicle_v1", {
    p_game_session_id: scope.gameId,
    p_player_id: scope.playerId,
    p_limit: query.limit + 1,
    p_before_delivered_at: query.before?.deliveredAt ?? null,
    p_before_delivery_ref: query.before?.deliveryId ?? null,
    p_required_only: query.requiredOnly,
  });
  if (error || !Array.isArray(data)) {
    throw new EdgeActivationError("story_delivery_history_unavailable", "Story deliveries couldn’t load. Try again.", 503, true);
  }
  return toStoryDeliveryChroniclePage(data, query);
}
