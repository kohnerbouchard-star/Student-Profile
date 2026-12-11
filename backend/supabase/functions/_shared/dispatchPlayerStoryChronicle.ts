import { readPlayerStoryChronicleRoute } from "../../../src/domains/storylines/contracts/storyChronicle.ts";
import {
  type StoryChronicleClient,
  storyChronicleUnavailable,
} from "../../../src/domains/storylines/infrastructure/supabaseStoryChronicle.ts";
import { EdgeActivationError, jsonError, jsonResponse } from "../../../src/platform/supabase/edgeResponse.ts";
import { dispatchRateLimitedReviewedPlayerRequest } from "../../../src/security/playerRateLimitDispatch.ts";
import type { PlayerRateLimitDispatchDependencies } from "../../../src/security/playerRateLimitDispatch.ts";
import { readSupabaseEnv } from "../../../src/platform/supabase/edgeStaffSession.ts";
import { readStoryChronicleSection, readStoryChronicleSelection } from "./storyChronicleRead.ts";

export function dispatchPlayerStoryChronicle(
  request: Request,
  pathname: string,
  dependencies: PlayerRateLimitDispatchDependencies,
): Promise<Response> | null {
  if (!readPlayerStoryChronicleRoute(pathname)) return null;
  if (request.method !== "GET") {
    return Promise.resolve(jsonError(405, {
      code: "method_not_allowed",
      message: "Use GET to load Story history.",
      retryable: false,
    }));
  }
  return dispatchRateLimitedReviewedPlayerRequest(request, "storyChronicle", async (scope) => {
    if (!scope) {
      return jsonError(401, {
        code: "missing_player_session",
        message: "A Player session is required.",
        retryable: false,
      });
    }
    try {
      const selection = readStoryChronicleSelection(new URL(request.url));
      const environment = (dependencies.readEnvironment ?? readSupabaseEnv)();
      if (!environment.ok) throw storyChronicleUnavailable();
      const client = dependencies.createServiceClient(environment.value) as unknown as StoryChronicleClient;
      const page = await readStoryChronicleSection(client, { gameId: scope.gameId, playerId: scope.playerUuid }, selection);
      return jsonResponse(200, page);
    } catch (error) {
      const failure = error instanceof EdgeActivationError ? error : storyChronicleUnavailable();
      return jsonError(failure.status, { code: failure.code, message: failure.message, retryable: failure.retryable });
    }
  }, dependencies);
}
