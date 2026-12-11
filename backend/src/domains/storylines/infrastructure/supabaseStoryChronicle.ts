import { sha256Hex } from "../../../platform/supabase/edgeCrypto.ts";
import { EdgeActivationError } from "../../../platform/supabase/edgeResponse.ts";
import { toStoryChroniclePage, type StoryChronicleQuery } from "../contracts/storyChronicle.ts";

type StoryChronicleResult = {
  readonly data: unknown;
  readonly error: { readonly code?: string } | null;
};

export interface StoryChronicleClient {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<StoryChronicleResult>;
}

export const STORY_CHRONICLE_PLAYER_REF = /^sch_[0-9a-f]{64}$/u;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export async function storyChroniclePlayerReference(gameId: string, playerId: unknown): Promise<string | null> {
  if (!UUID.test(gameId) || typeof playerId !== "string" || !UUID.test(playerId)) return null;
  const key = `econovaria:story-chronicle:player:v1:${gameId.toLowerCase()}:${playerId.toLowerCase()}`;
  return `sch_${await sha256Hex(key)}`;
}

export async function resolveStoryChroniclePlayer(client: StoryChronicleClient, gameId: string, playerRef: string) {
  if (!STORY_CHRONICLE_PLAYER_REF.test(playerRef)) return null;
  const result = await client.rpc("resolve_story_chronicle_player_v1", {
    p_game_session_id: gameId,
    p_player_ref: playerRef,
  });
  if (result.error) throw storyChronicleUnavailable();
  if (result.data === null) return null;
  if (typeof result.data !== "string" || !UUID.test(result.data)) throw storyChronicleUnavailable();
  return result.data;
}

export async function listStoryChronicle(
  client: StoryChronicleClient,
  scope: { readonly gameId: string; readonly playerId: string },
  query: StoryChronicleQuery,
) {
  const cursor = query.before;
  const result = await client.rpc("read_story_chronicle_v1", {
    p_game_session_id: scope.gameId,
    p_player_id: scope.playerId,
    p_limit: query.limit + 1,
    p_before_decided_at: cursor?.decidedAt ?? null,
    p_before_decision_key: cursor?.decisionKey ?? null,
    p_before_version: cursor?.version ?? null,
  });
  if (result.error || !Array.isArray(result.data)) throw storyChronicleUnavailable();
  return toStoryChroniclePage(result.data, query);
}

export function storyChronicleUnavailable(): EdgeActivationError {
  return new EdgeActivationError("story_chronicle_unavailable", "Story history could not load. Try again.", 503, true);
}
