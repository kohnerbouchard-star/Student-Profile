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
  invalidPlayerSessionResponse,
  readPlayerSessionTokenFromRequest,
  resolveActivePlayerSession,
} from "../../players/index.ts";
import { isStoryDecisionContract, storyContractReference } from "../../storylines/index.ts";
import { type ContractRepository, ContractRepositoryError } from "../contracts/contractRepositoryContracts.ts";
import {
  type PublicPlayerContractListResponseBody,
  toPublicPlayerContractListItemDto,
  toPublicPlayerContractProgressDto,
} from "../contracts/playerContractPublicListContracts.ts";
import { readPlayerContractItemReferences } from "../infrastructure/supabasePlayerContractItemReferences.ts";
import { SupabaseContractRepository } from "../infrastructure/supabaseContractRepository.ts";
import { isContractReceiptCursor, openContractReceiptCursor } from "../services/expiredContractReceiptCursor.ts";
import { readExpiredWrittenContractReceipts } from "../services/expiredWrittenContractReceipts.ts";
import { listPlayerContractsAvailableNow } from "../services/playerContractAvailabilityService.ts";
import { resolveActivePlayerCountryCode } from "../infrastructure/supabaseContractAvailabilityReadRepository.ts";

export interface PlayerContractPublicListHttpHandlerDependencies {
  readonly createServiceClient: (env: SupabaseEnv) => EdgeSupabaseClient;
  readonly readSupabaseEnv?: () =>
    | { readonly ok: true; readonly value: SupabaseEnv }
    | { readonly ok: false; readonly missing: readonly string[] };
  readonly hashSessionToken?: (sessionToken: string) => Promise<string>;
  readonly resolvePlayerSession?: (
    serviceClient: EdgeSupabaseClient,
    sessionTokenHash: string,
  ) => ReturnType<typeof resolveActivePlayerSession>;
  readonly resolvePlayerCountryCode?: (
    serviceClient: EdgeSupabaseClient,
    gameSessionId: string,
    playerId: string,
  ) => Promise<string | null>;
  readonly createRepository?: (
    client: EdgeSupabaseClient,
  ) => ContractRepository;
  readonly now?: () => string;
}

const FORBIDDEN_SCOPE_HEADERS = [
  "x-game-session-id",
  "x-player-id",
  "x-player-session-id",
  "x-player-session",
  "x-stock-market-runner-secret",
] as const;

export async function handlePlayerContractPublicListRequest(
  request: Request,
  dependencies: PlayerContractPublicListHttpHandlerDependencies,
): Promise<Response> {
  if (request.method !== "GET") {
    return jsonError(405, {
      code: "method_not_allowed",
      message: "Use GET to load player contracts.",
      retryable: false,
    });
  }

  try {
    const url = new URL(request.url);
    const receiptCursor = readListQuery(url.searchParams, request.headers);

    const sessionToken = readPlayerSessionTokenFromRequest(request);
    if (!sessionToken) return invalidPlayerSessionResponse();

    const envResult = (dependencies.readSupabaseEnv ?? readSupabaseEnv)();
    if (!envResult.ok) {
      return jsonError(500, {
        code: "missing_edge_runtime_config",
        message: "Classroom API runtime configuration is incomplete.",
        retryable: false,
      });
    }

    const serviceClient = dependencies.createServiceClient(envResult.value);
    const sessionTokenHash = await (dependencies.hashSessionToken ?? sha256Hex)(
      sessionToken,
    );
    const sessionResult = await (dependencies.resolvePlayerSession ??
      resolveActivePlayerSession)(serviceClient, sessionTokenHash);

    if (!sessionResult.ok) {
      return jsonError(sessionResult.status, sessionResult.error);
    }

    const gameSessionId = sessionResult.session.game_session_id;
    const playerId = sessionResult.player.id;
    const scope = { gameSessionId, playerId, sessionId: sessionResult.session.id };
    const serverSecret = envResult.value.supabaseServiceRoleKey;
    const cursor = receiptCursor && await openContractReceiptCursor(receiptCursor, scope, serverSecret);
    if (receiptCursor && !cursor) throw invalidReceiptCursor();

    const repository = dependencies.createRepository
      ? dependencies.createRepository(serviceClient)
      : new SupabaseContractRepository(serviceClient as never);
    const nowIso = (dependencies.now ?? (() => new Date().toISOString()))();
    const countryCode = await (dependencies.resolvePlayerCountryCode ??
      resolveActivePlayerCountryCode)(
        serviceClient,
        gameSessionId,
        playerId,
      );

    const availabilityInput = {
      gameSessionId,
      playerId,
      ...(countryCode ? { countryCode } : {}),
      ...(sessionResult.player.roster_label
        ? { rosterLabel: sessionResult.player.roster_label }
        : {}),
      nowIso,
    };
    const expiredWrittenReceipts = readExpiredWrittenContractReceipts(
      repository, availabilityInput, { scope, serverSecret, ...(cursor ? { cursor } : {}) },
    );
    if (cursor) return jsonResponse(200, { ok: true, expiredWrittenReceipts: await expiredWrittenReceipts });

    const [contracts, progress] = await Promise.all([
      listPlayerContractsAvailableNow(repository, availabilityInput),
      repository.listPlayerContractProgress({
        gameSessionId,
        playerId,
      }),
    ]);

    const scopedContracts = contracts.filter((contract) => contract.gameSessionId === gameSessionId);
    const contractKeyById = new Map(scopedContracts.map((contract) => [contract.id, contract.contractKey]));
    const scopedProgress = progress.filter((entry) =>
      entry.gameSessionId === gameSessionId && entry.playerId === playerId &&
      contractKeyById.has(entry.contractId)
    );
    const storyContracts = scopedContracts.filter((contract) => isStoryDecisionContract(contract.contractKey));
    const storyContractIds = new Set(storyContracts.map((contract) => contract.id));
    const storyProgressIds = scopedProgress.filter((entry) => storyContractIds.has(entry.contractId))
      .map((entry) => entry.id);
    const [current, recorded, linkedItems] = await Promise.allSettled([
      storyContracts.length
        ? repository.listCurrentStoryPresentations?.(storyContracts.map((contract) => contract.contractKey))
        : undefined,
      storyProgressIds.length
        ? repository.listRecordedStoryPresentations?.({
          gameSessionId, playerId, contractIds: [...storyContractIds], progressIds: storyProgressIds,
        })
        : undefined,
      readPlayerContractItemReferences(serviceClient, gameSessionId, scopedContracts),
    ]);
    const presentationByKey = new Map(
      current.status === "fulfilled" ? current.value?.map((entry) => [entry.contractKey, entry.presentation]) : [],
    );
    const recordedByProgress = new Map(
      recorded.status === "fulfilled" ? recorded.value?.map((entry) => [entry.progressId, entry]) : [],
    );

    const publicContracts = await Promise.all(scopedContracts.map(async (contract) => {
      const presentation = isStoryDecisionContract(contract.contractKey) ? presentationByKey.get(contract.contractKey) : undefined;
      const items = linkedItems.status === "fulfilled" ? linkedItems.value.get(contract.id) : undefined;
      const dto = toPublicPlayerContractListItemDto(
        contract, presentation, items?.references, items?.requirementCoverage ?? "unavailable", items?.listedRewardNames,
      );
      const reference = await storyContractReference(contract);
      return {
        ...dto,
        ...(contract.status === "scheduled" ? { publicationAvailable: true as const } : {}),
        ...(reference ? { storyContractRef: reference } : {}),
      };
    }));
    return jsonResponse<PublicPlayerContractListResponseBody>(200, {
      ok: true,
      contracts: publicContracts,
      progress: scopedProgress.flatMap((entry) => {
        const contractKey = contractKeyById.get(entry.contractId);
        if (!contractKey) return [];
        const storyPresentation = storyContractIds.has(entry.contractId)
          ? recorded.status === "rejected" ? null : recordedByProgress.get(entry.id)
          : undefined;
        return [toPublicPlayerContractProgressDto(entry, contractKey, storyPresentation)];
      }),
      expiredWrittenReceipts: await expiredWrittenReceipts,
    });
  } catch (error) {
    return playerContractPublicListErrorToResponse(error);
  }
}

function readListQuery(
  searchParams: URLSearchParams,
  headers: Headers,
): string | null {
  const keys = [...searchParams.keys()];
  if (keys.length && (keys.length !== 1 || keys[0] !== "receiptCursor")) {
    throw invalidRequest(
      "Player Contract list scope is derived from x-player-session-token.",
    );
  }
  for (const headerName of FORBIDDEN_SCOPE_HEADERS) {
    if (headers.has(headerName)) {
      throw invalidRequest(
        "Player Contract list scope is derived from x-player-session-token.",
      );
    }
  }
  const cursor = searchParams.get("receiptCursor");
  if (cursor !== null && !isContractReceiptCursor(cursor)) throw invalidReceiptCursor();
  return cursor;
}

function invalidReceiptCursor(): EdgeActivationError {
  return new EdgeActivationError(
    "invalid_player_contract_receipt_cursor",
    "Return to the first page to load completed Contract receipts.",
    400,
    false,
  );
}

function invalidRequest(message: string): EdgeActivationError {
  return new EdgeActivationError(
    "invalid_player_contract_list_request",
    message,
    400,
    false,
  );
}

function playerContractPublicListErrorToResponse(error: unknown): Response {
  if (error instanceof EdgeActivationError) {
    return jsonError(error.status, {
      code: error.code,
      message: error.message,
      retryable: error.retryable,
    });
  }
  if (error instanceof ContractRepositoryError) {
    return jsonError(500, {
      code: error.code,
      message: "Player Contract list request failed.",
      retryable: false,
    });
  }
  return jsonError(500, {
    code: "player_contract_list_request_failed",
    message: "Player Contract list request failed.",
    retryable: false,
  });
}
