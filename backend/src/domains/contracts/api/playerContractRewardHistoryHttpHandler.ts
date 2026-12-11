/// <reference lib="dom" />

import { sha256Hex } from "../../../platform/supabase/edgeCrypto.ts";
import {
  EdgeActivationError,
  jsonError,
  jsonResponse,
} from "../../../platform/supabase/edgeResponse.ts";
import {
  type EdgeSupabaseClient,
  readSupabaseEnv,
  type SupabaseEnv,
} from "../../../platform/supabase/edgeStaffSession.ts";
import {
  resolveActivePlayerSession,
  resolvePlayerRequestScope,
} from "../../players/index.ts";
import { isContractRewardHistoryStoreKey } from "../contracts/playerContractRewardHistoryContracts.ts";
import {
  type PlayerContractRewardHistoryReadClient,
  readPlayerContractRewardHistory,
} from "../infrastructure/supabasePlayerContractRewardHistory.ts";

interface PlayerContractRewardHistoryDependencies {
  readonly createServiceClient: (env: SupabaseEnv) => EdgeSupabaseClient;
  readonly readSupabaseEnv?: typeof readSupabaseEnv;
  readonly now?: () => Date;
}

export async function handlePlayerContractRewardHistoryRequest(
  request: Request,
  dependencies: PlayerContractRewardHistoryDependencies,
): Promise<Response> {
  if (request.method !== "GET") {
    return privateResponse(jsonError(405, {
      code: "method_not_allowed",
      message: "Use GET to load recorded Contract item rewards.",
      retryable: false,
    }));
  }

  try {
    const query = [...new URL(request.url).searchParams.entries()];
    const [selector, value] = query[0] ?? [];
    if (
      query.length !== 1 || selector !== "storeItemKey" ||
      !isContractRewardHistoryStoreKey(value) ||
      request.headers.has("x-game-session-id") ||
      request.headers.has("x-econovaria-game-session-id") ||
      request.headers.has("x-econovaria-game-id") ||
      request.headers.has("x-stock-market-runner-secret")
    ) {
      throw new EdgeActivationError(
        "invalid_player_contract_reward_history_request",
        "Choose a Store-linked Inventory item to load its recorded Contract rewards.",
        400,
      );
    }
    const env = (dependencies.readSupabaseEnv ?? readSupabaseEnv)();
    if (!env.ok) {
      throw new EdgeActivationError(
        "missing_edge_runtime_config",
        "Classroom API runtime configuration is incomplete.",
        500,
      );
    }
    const client = dependencies.createServiceClient(env.value);
    const now = dependencies.now?.() ?? new Date();
    const { gameId, playerUuid } = await resolvePlayerRequestScope(request, {
      hashSessionToken: sha256Hex,
      resolvePlayerSession: (tokenHash) =>
        resolveActivePlayerSession(client, tokenHash),
      now: () => now,
    });
    const body = await readPlayerContractRewardHistory(
      client as unknown as PlayerContractRewardHistoryReadClient,
      {
        gameId,
        playerUuid,
        storeItemKey: value,
      },
      now,
    );
    return privateResponse(jsonResponse(200, body));
  } catch (error) {
    if (error instanceof EdgeActivationError) {
      return privateResponse(jsonError(error.status, {
        code: error.code,
        message: error.message,
        retryable: error.retryable,
      }));
    }
    return privateResponse(jsonError(503, {
      code: "player_contract_reward_history_unavailable",
      message: "Recorded Contract item rewards could not be loaded.",
      retryable: true,
    }));
  }
}

function privateResponse(response: Response): Response {
  response.headers.set("cache-control", "private, no-store");
  response.headers.set("vary", "authorization, x-player-session-token");
  return response;
}
