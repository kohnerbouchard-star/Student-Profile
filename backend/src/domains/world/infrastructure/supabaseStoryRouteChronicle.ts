import { EdgeActivationError } from "../../../platform/supabase/edgeResponse.ts";
import type { ChronicleDeliveryDetailQuery } from "../../../shared/chronicleRecordValues.ts";
import { toStoryRouteChroniclePage } from "../contracts/storyRouteChronicle.ts";

interface StoryRouteChronicleClient {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ readonly data: unknown; readonly error: unknown }>;
}

export async function listStoryRouteChronicle(
  client: StoryRouteChronicleClient,
  scope: { readonly gameId: string; readonly playerId: string },
  query: ChronicleDeliveryDetailQuery,
) {
  const { data, error } = await client.rpc("read_story_route_chronicle_v1", {
    p_game_session_id: scope.gameId,
    p_player_id: scope.playerId,
    p_delivery_ref: query.deliveryRef,
    p_limit: query.limit + 1,
    p_before_applied_at: query.before?.recordedAt ?? null,
    p_before_receipt_ref: query.before?.receiptId ?? null,
  });

  if (!error && Array.isArray(data)) {
    try {
      return toStoryRouteChroniclePage(data, query);
    } catch {
      // A malformed World record cannot support a claim about the route.
    }
  }
  throw new EdgeActivationError("story_route_history_unavailable", "Story route changes couldn’t load. Try again.", 503, true);
}
