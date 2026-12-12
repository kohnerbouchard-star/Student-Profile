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
import { isInventoryAcquisitionItemKey } from "../contracts/playerInventoryAcquisitions.ts";
import type { InventoryAcquisitionScope } from "../infrastructure/supabasePlayerInventoryAcquisitionScope.ts";

export interface InventoryAcquisitionHttpDependencies {
  readonly createServiceClient: (env: SupabaseEnv) => EdgeSupabaseClient;
  readonly readSupabaseEnv?: typeof readSupabaseEnv;
}

interface AcquisitionRead {
  readonly invalidCode: string;
  readonly invalidMessage: string;
  readonly methodMessage: string;
  readonly unavailableCode: string;
  readonly unavailableMessage: string;
  readEvidence(client: EdgeSupabaseClient, scope: InventoryAcquisitionScope): Promise<unknown>;
}

export async function handlePlayerInventoryAcquisitionRead(
  request: Request,
  dependencies: InventoryAcquisitionHttpDependencies,
  operation: AcquisitionRead,
  applicationContext?: PlayerRequestApplicationContext,
): Promise<Response> {
  return privateResponse(await read(request, dependencies, operation, applicationContext));
}

async function read(
  request: Request,
  dependencies: InventoryAcquisitionHttpDependencies,
  operation: AcquisitionRead,
  applicationContext?: PlayerRequestApplicationContext,
): Promise<Response> {
  if (request.method !== "GET") {
    return jsonError(405, {
      code: "method_not_allowed",
      message: operation.methodMessage,
      retryable: false,
    });
  }
  try {
    const query = [...new URL(request.url).searchParams.entries()];
    const [kind, key] = query[0] ?? [];
    if (query.length !== 1 || kind !== "canonicalItemKey" || !isInventoryAcquisitionItemKey(key) ||
      request.headers.has("x-game-session-id") || request.headers.has("x-econovaria-game-session-id") ||
      request.headers.has("x-econovaria-game-id") || request.headers.has("x-stock-market-runner-secret")) {
      return jsonError(400, {
        code: operation.invalidCode,
        message: operation.invalidMessage,
        retryable: false,
      });
    }
    rejectClientSuppliedPlayerIdentity(request);
    const env = (dependencies.readSupabaseEnv ?? readSupabaseEnv)();
    if (!env.ok) {
      return unavailable(operation);
    }
    const client = dependencies.createServiceClient(env.value);
    const { gameId, playerUuid } = applicationContext ?? await resolvePlayerRequestScope(request, {
      hashSessionToken: sha256Hex,
      resolvePlayerSession: (tokenHash) => resolveActivePlayerSession(client, tokenHash),
    });
    return jsonResponse(200, await operation.readEvidence(client, { gameId, playerUuid, canonicalItemKey: key }));
  } catch (error) {
    if (error instanceof EdgeActivationError) {
      return jsonError(error.status, { code: error.code, message: error.message, retryable: error.retryable });
    }
    return unavailable(operation);
  }
}

function unavailable(operation: AcquisitionRead): Response {
  return jsonError(503, {
    code: operation.unavailableCode,
    message: operation.unavailableMessage,
    retryable: true,
  });
}

function privateResponse(response: Response): Response {
  response.headers.set("cache-control", "private, no-store");
  response.headers.set("vary", "authorization, x-player-session-token");
  return response;
}
