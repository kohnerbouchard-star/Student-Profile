import { EdgeActivationError } from "../../../src/platform/supabase/edgeResponse.ts";
import type { EdgeSupabaseClient } from "../../../src/platform/supabase/edgeStaffSession.ts";
import { readPendingStoryChoices } from "../../../src/domains/contracts/index.ts";
import {
  resolveStoryChroniclePlayer,
  type StoryChronicleClient,
  storyChronicleUnavailable,
  STORY_CHRONICLE_PLAYER_REF,
} from "../../../src/domains/storylines/infrastructure/supabaseStoryChronicle.ts";
import { invalidChroniclePage } from "../../../src/shared/chronicleRecordValues.ts";
import type { AdminRequestApplicationContext } from "./adminRequestApplicationContext.ts";
import { json } from "./common.ts";
import { readStoryChronicleSection, readStoryChronicleSelection } from "../_shared/storyChronicleRead.ts";

export async function handleStaffStoryChronicle(
  request: Request,
  service: StoryChronicleClient,
  context: AdminRequestApplicationContext,
  gameId: string,
  playerRef: string,
): Promise<Response> {
  if (request.method !== "GET") {
    return json(request, 405, { code: "method_not_allowed", message: "Use GET to load Story history." });
  }
  if (
    context?.role !== "game_admin" || context.actor?.kind !== "staff" || !context.actor.staffUserId ||
    context.gameSessionId !== gameId || context.requiredPermission !== "players.manage" ||
    !context.permissions.includes("players.manage") || !context.permissions.includes("contracts.manage")
  ) {
    return json(request, 403, { code: "staff_permission_denied", message: "You don’t have permission to view this Story history." });
  }
  if (!STORY_CHRONICLE_PLAYER_REF.test(playerRef)) return playerNotFound(request);

  try {
    const url = new URL(request.url);
    const pending = url.searchParams.get("section") === "pending";
    if (pending && [...url.searchParams].length !== 1) throw invalidChroniclePage();
    const selection = pending ? null : readStoryChronicleSelection(url);
    const playerId = await resolveStoryChroniclePlayer(service, context.gameSessionId, playerRef);
    if (!playerId) return playerNotFound(request);
    const data = selection
      ? await readStoryChronicleSection(service, { gameId: context.gameSessionId, playerId }, selection)
      : await readPendingStoryChoices(service as Pick<EdgeSupabaseClient, "from" | "rpc">, {
        gameSessionId: context.gameSessionId, playerId,
      });
    return json(request, 200, { data });
  } catch (error) {
    const failure = error instanceof EdgeActivationError ? error : storyChronicleUnavailable();
    return json(request, failure.status, { code: failure.code, message: failure.message });
  }
}

function playerNotFound(request: Request): Response {
  return json(request, 404, { code: "player_not_found", message: "Player was not found for this class." });
}
