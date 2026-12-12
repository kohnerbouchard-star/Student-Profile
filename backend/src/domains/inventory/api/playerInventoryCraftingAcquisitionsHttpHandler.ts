/// <reference lib="dom" />

import { sha256Hex } from "../../../platform/supabase/edgeCrypto.ts";
import { EdgeActivationError, jsonError, jsonResponse } from "../../../platform/supabase/edgeResponse.ts";
import { type EdgeSupabaseClient, readSupabaseEnv, type SupabaseEnv } from "../../../platform/supabase/edgeStaffSession.ts";
import {
  type PlayerRequestApplicationContext,
  rejectClientSuppliedPlayerIdentity,
  resolveActivePlayerSession,
  resolvePlayerRequestScope,
} from "../../players/index.ts";
import { isCraftingAcquisitionItemKey } from "../contracts/playerInventoryCraftingAcquisitions.ts";
import { readPlayerCraftingAcquisitions, type PlayerCraftingAcquisitionReadClient } from "../infrastructure/supabasePlayerCraftingAcquisitions.ts";

interface Dependencies {
  readonly createServiceClient: (env: SupabaseEnv) => EdgeSupabaseClient;
  readonly readSupabaseEnv?: typeof readSupabaseEnv;
}

export async function handlePlayerInventoryCraftingAcquisitionsRequest(
  request: Request,
  dependencies: Dependencies,
  applicationContext?: PlayerRequestApplicationContext,
): Promise<Response> {
  return privateResponse(await read(request, dependencies, applicationContext));
}

async function read(
  request: Request,
  dependencies: Dependencies,
  applicationContext?: PlayerRequestApplicationContext,
): Promise<Response> {
  if (request.method !== "GET") {
    return jsonError(405, {
      code: "method_not_allowed",
      message: "Use GET to load recorded Crafting outputs.",
      retryable: false,
    });
  }
  try {
    const query = [...new URL(request.url).searchParams.entries()];
    const [kind, key] = query[0] ?? [];
    if (query.length !== 1 || kind !== "canonicalItemKey" || !isCraftingAcquisitionItemKey(key) ||
      request.headers.has("x-game-session-id") || request.headers.has("x-econovaria-game-session-id") ||
      request.headers.has("x-econovaria-game-id") || request.headers.has("x-stock-market-runner-secret")) {
      return jsonError(400, {
        code: "invalid_player_crafting_acquisitions_request",
        message: "Choose an owned Inventory item to load its recorded Crafting outputs.",
        retryable: false,
      });
    }
    rejectClientSuppliedPlayerIdentity(request);
    const env = (dependencies.readSupabaseEnv ?? readSupabaseEnv)();
    if (!env.ok) {
      return jsonError(503, {
        code: "player_crafting_acquisitions_unavailable",
        message: "Recorded Crafting outputs could not be loaded.",
        retryable: true,
      });
    }
    const client = dependencies.createServiceClient(env.value);
    const { gameId, playerUuid } = applicationContext ?? await resolvePlayerRequestScope(request, {
      hashSessionToken: sha256Hex,
      resolvePlayerSession: (tokenHash) => resolveActivePlayerSession(client, tokenHash),
    });
    return jsonResponse(200, await readPlayerCraftingAcquisitions(
      client as unknown as PlayerCraftingAcquisitionReadClient,
      { gameId, playerUuid, canonicalItemKey: key },
    ));
  } catch (error) {
    if (error instanceof EdgeActivationError) {
      return jsonError(error.status, { code: error.code, message: error.message, retryable: error.retryable });
    }
    return jsonError(503, {
      code: "player_crafting_acquisitions_unavailable",
      message: "Recorded Crafting outputs could not be loaded.",
      retryable: true,
    });
  }
}

function privateResponse(response: Response): Response {
  response.headers.set("cache-control", "private, no-store");
  response.headers.set("vary", "authorization, x-player-session-token");
  return response;
}
