import { EdgeActivationError } from "../../../platform/supabase/edgeResponse.ts";
import type { ChronicleDeliveryDetailQuery } from "../../../shared/chronicleRecordValues.ts";
import { toStoryMarketBulletinChroniclePage } from "../contracts/storyMarketBulletinChronicle.ts";

interface StoryMarketBulletinChronicleClient {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ readonly data: unknown; readonly error: unknown }>;
}

export async function listStoryMarketBulletinChronicle(
  client: StoryMarketBulletinChronicleClient,
  scope: { readonly gameId: string; readonly playerId: string },
  query: ChronicleDeliveryDetailQuery,
) {
  try {
    const { data, error } = await client.rpc("read_story_market_bulletin_chronicle_v1", {
      p_game_session_id: scope.gameId,
      p_player_id: scope.playerId,
      p_delivery_ref: query.deliveryRef,
      p_limit: query.limit + 1,
      p_before_posted_at: query.before?.recordedAt ?? null,
      p_before_receipt_ref: query.before?.receiptId ?? null,
    });
    if (error || !Array.isArray(data)) throw new Error("Invalid Story Market bulletin data.");
    return toStoryMarketBulletinChroniclePage(data, query);
  } catch {
    throw new EdgeActivationError(
      "story_market_bulletins_unavailable", "Market bulletins couldn’t load. Try again.", 503, true,
    );
  }
}
