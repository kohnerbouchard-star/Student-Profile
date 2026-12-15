import {
  EdgeActivationError,
  type EdgeErrorBody,
  jsonError,
  jsonResponse,
} from "../../../platform/supabase/edgeResponse.ts";
import {
  type EdgeSupabaseClient,
  type SupabaseEnv,
  readOwnedGameSession,
  readSupabaseEnv,
} from "../../../platform/supabase/edgeStaffSession.ts";
import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
import { normalizeStudentCode } from "../domain/playerAccessCodes.ts";
import { normalizePlayerIdentifier } from "../domain/playerIdentifiers.ts";
import {
  createPlayerCredentialMaterial,
  type PlayerCredentialMaterial,
} from "../../../security/playerCredentialHashing.ts";

interface PlayerAccessCodeResetDependencies {
  readonly resolveStaffForRequest: (
    request: Request,
    env: SupabaseEnv,
    options: {
      readonly missingMessage: string;
    },
  ) => Promise<StaffRequestResolution>;
  readonly createCredentialMaterial?: typeof createPlayerCredentialMaterial;
}

type StaffRequestResolution =
  | {
      readonly ok: true;
      readonly staff: {
        readonly id: string;
        readonly email: string | null;
      };
      readonly serviceClient: EdgeSupabaseClient;
    }
  | {
      readonly ok: false;
      readonly status: number;
      readonly error: EdgeErrorBody["error"];
    };

interface IdentityWriteBody {
  readonly playerIdentifier: string | null;
  readonly accessCode: string | null;
}

interface ResetPlayerAccessCodeSuccessBody {
  readonly ok: true;
  readonly player: {
    readonly displayName: string;
    readonly rosterLabel: string | null;
    readonly playerIdentifier: string;
    readonly status: string;
  };
  readonly accessCode: {
    readonly studentCode: string | null;
    readonly status: "active" | "unchanged";
    readonly createdAt: string | null;
    readonly credentialVersion: string | null;
  };
  readonly sessionsRevoked: boolean;
}

interface EdgeQueryErrorLike {
  readonly message?: string;
  readonly code?: string;
}

export async function handleResetPlayerAccessCodeRequest(
  request: Request,
  gameSessionId: string,
  playerId: string,
  dependencies: PlayerAccessCodeResetDependencies,
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonError(405, {
      code: "method_not_allowed",
      message: "Use POST to update Player identity credentials.",
      retryable: false,
    });
  }

  try {
    const envResult = readSupabaseEnv();
    if (!envResult.ok) {
      return jsonError(500, {
        code: "missing_edge_runtime_config",
        message: "Player identity credential management is not configured.",
        retryable: false,
      });
    }

    const staffResult = await dependencies.resolveStaffForRequest(
      request,
      envResult.value,
      {
        missingMessage:
          "A verified staff user is required to manage Player identity credentials.",
      },
    );

    if ("status" in staffResult) {
      return jsonError(staffResult.status, staffResult.error);
    }

    const ownershipResult = await readOwnedGameSession(
      staffResult.serviceClient,
      gameSessionId,
      staffResult.staff.id,
    );
    if ("status" in ownershipResult) {
      return jsonError(ownershipResult.status, ownershipResult.error);
    }

    const playerResponse = await staffResult.serviceClient
      .from("players")
      .select("id,display_name,roster_label,player_identifier,status")
      .eq("game_session_id", gameSessionId)
      .eq("id", playerId)
      .maybeSingle();

    if (playerResponse.error) return identityWriteFailedResponse();

    const player = playerResponse.data;
    if (!player?.id) {
      return jsonError(404, {
        code: "player_not_found",
        message: "Player was not found for this game session.",
        retryable: false,
      });
    }
    if (player.status !== "active") {
      return jsonError(409, {
        code: "player_not_active",
        message: "Only active Players can receive identity credentials.",
        retryable: false,
      });
    }

    const requested = await readIdentityWriteBody(request);
    const playerIdentifier = requested.playerIdentifier ?? player.player_identifier;
    if (!playerIdentifier) {
      return jsonError(400, {
        code: "player_identifier_required",
        message: "Set the RFID Player ID before issuing an Access Code.",
        retryable: false,
      });
    }

    const normalizedPlayerIdentifier = normalizePlayerIdentifier(playerIdentifier);
    let accessCode: string | null = null;
    let credentialCreatedAt: string | null = null;
    let credentialVersion: string | null = null;
    let credentialStatus: "active" | "unchanged" = "unchanged";

    if (requested.accessCode) {
      accessCode = normalizeStudentCode(requested.accessCode);
      const createMaterial = dependencies.createCredentialMaterial ??
        createPlayerCredentialMaterial;
      const credential = await createMaterial(accessCode);
      const updateResponse = await staffResult.serviceClient.rpc(
        "set_player_identity_and_access_credential_v2",
        credentialRpcArguments(
          gameSessionId,
          playerId,
          playerIdentifier,
          normalizedPlayerIdentifier,
          credential,
        ),
      );

      if (updateResponse.error) return identityWriteError(updateResponse.error);

      const row = Array.isArray(updateResponse.data)
        ? updateResponse.data[0]
        : updateResponse.data;
      credentialCreatedAt = row?.credential_created_at ?? null;
      credentialVersion = credential.credentialVersion;
      credentialStatus = "active";
    } else {
      const identifierUpdate = await staffResult.serviceClient
        .from("players")
        .update({
          player_identifier: playerIdentifier.trim(),
          player_identifier_normalized: normalizedPlayerIdentifier,
          updated_at: new Date().toISOString(),
        })
        .eq("game_session_id", gameSessionId)
        .eq("id", playerId)
        .eq("status", "active")
        .select("id")
        .maybeSingle();

      if (identifierUpdate.error) {
        return identityWriteError(identifierUpdate.error);
      }
      if (!identifierUpdate.data?.id) {
        return jsonError(404, {
          code: "player_not_found",
          message: "Player was not found for this game session.",
          retryable: false,
        });
      }
    }

    return jsonResponse<ResetPlayerAccessCodeSuccessBody>(200, {
      ok: true,
      player: {
        displayName: player.display_name,
        rosterLabel: player.roster_label ?? null,
        playerIdentifier: playerIdentifier.trim(),
        status: player.status,
      },
      accessCode: {
        studentCode: accessCode,
        status: credentialStatus,
        createdAt: credentialCreatedAt,
        credentialVersion,
      },
      sessionsRevoked: credentialStatus === "active",
    }, {
      "cache-control": "private, no-store, max-age=0",
      "pragma": "no-cache",
      "vary": "authorization",
    });
  } catch (error) {
    if (error instanceof EdgeActivationError) {
      return jsonError(error.status, {
        code: error.code,
        message: error.message,
        retryable: error.retryable,
      });
    }
    return identityWriteFailedResponse();
  }
}

function credentialRpcArguments(
  gameSessionId: string,
  playerId: string,
  playerIdentifier: string,
  playerIdentifierNormalized: string,
  credential: PlayerCredentialMaterial,
) {
  return {
    p_game_session_id: gameSessionId,
    p_player_id: playerId,
    p_player_identifier: playerIdentifier.trim(),
    p_player_identifier_normalized: playerIdentifierNormalized,
    p_lookup_digest: credential.lookupDigest,
    p_credential_version: credential.credentialVersion,
    p_credential_salt: credential.salt,
    p_credential_verifier: credential.verifier,
    p_credential_iterations: credential.iterations,
  };
}

function identityWriteError(error: EdgeQueryErrorLike): Response {
  const message = error.message ?? "";
  if (
    error.code === "23505" ||
    message.includes("PLAYER_IDENTIFIER_CONFLICT") ||
    message.includes("player_identifier_normalized")
  ) {
    return jsonError(409, {
      code: "player_identifier_conflict",
      message: "That Player ID is already assigned to an active Player in this game.",
      retryable: false,
    });
  }
  if (message.includes("PLAYER_ACCESS_CODE_CONFLICT")) {
    return jsonError(409, {
      code: "player_access_code_conflict",
      message: "That Access Code is already assigned to an active Player in this game.",
      retryable: false,
    });
  }
  if (message.includes("PLAYER_NOT_FOUND")) {
    return jsonError(404, {
      code: "player_not_found",
      message: "Player was not found for this game session.",
      retryable: false,
    });
  }
  return identityWriteFailedResponse();
}

function identityWriteFailedResponse(): Response {
  return jsonError(500, {
    code: "player_identity_update_failed",
    message: "Player identity credentials could not be updated.",
    retryable: false,
  });
}

async function readIdentityWriteBody(
  request: Request,
): Promise<IdentityWriteBody> {
  let value: unknown;

  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 4_096) {
      throw new EdgeActivationError(
        "request_body_too_large",
        "Player identity credential requests are limited to 4096 bytes.",
        413,
      );
    }
    if (!raw.trim()) return { playerIdentifier: null, accessCode: null };
    value = JSON.parse(raw);
  } catch (error) {
    if (error instanceof EdgeActivationError) throw error;
    throw new EdgeActivationError(
      "invalid_request_body",
      "Request body must be a JSON object.",
      400,
    );
  }

  if (!isRecord(value)) {
    throw new EdgeActivationError(
      "invalid_request_body",
      "Request body must be a JSON object.",
      400,
    );
  }

  const input = value as Record<string, unknown>;
  const topLevelKeys = new Set([
    "payload",
    "playerIdentifier",
    "playerId",
    "rfidCardId",
    "rfidId",
    "cardId",
    "externalPlayerId",
    "accessCode",
    "studentCode",
    "playerAccessCode",
    "pin",
  ]);
  if (Object.keys(input).some((key) => !topLevelKeys.has(key))) {
    throw new EdgeActivationError(
      "unknown_request_field",
      "Request body contains an unsupported field.",
      400,
    );
  }

  const payload = isRecord(input.payload)
    ? input.payload as Record<string, unknown>
    : null;
  if (input.payload !== undefined && !payload) {
    throw new EdgeActivationError(
      "invalid_request_payload",
      "payload must be a JSON object.",
      400,
    );
  }
  if (
    payload &&
    Object.keys(payload).some((key) => key === "payload" || !topLevelKeys.has(key))
  ) {
    throw new EdgeActivationError(
      "unknown_request_field",
      "Request payload contains an unsupported field.",
      400,
    );
  }

  const source = payload ? { ...input, ...payload } : input;
  const rawIdentifier = source.playerIdentifier ?? source.playerId ??
    source.rfidCardId ?? source.rfidId ?? source.cardId ?? source.externalPlayerId;
  const rawAccessCode = source.accessCode ?? source.studentCode ??
    source.playerAccessCode ?? source.pin;

  const playerIdentifier = rawIdentifier === undefined || rawIdentifier === null ||
      String(rawIdentifier).trim() === ""
    ? null
    : String(rawIdentifier).trim();
  const accessCode = rawAccessCode === undefined || rawAccessCode === null ||
      String(rawAccessCode).trim() === ""
    ? null
    : String(rawAccessCode).trim();

  if (playerIdentifier && playerIdentifier.length > 128) {
    throw new EdgeActivationError(
      "player_identifier_too_long",
      "Player Identifier is too long.",
      400,
    );
  }
  if (accessCode && accessCode.length > 128) {
    throw new EdgeActivationError(
      "player_access_code_too_long",
      "Player Access Code is too long.",
      400,
    );
  }

  return { playerIdentifier, accessCode };
}
