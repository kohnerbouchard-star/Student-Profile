/// <reference lib="dom" />

import { sha256Hex } from "../../../platform/supabase/edgeCrypto.ts";
import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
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
  type RecordedStoryPresentation,
  renderStoryDecisionRoleplay,
  storyContractReference,
  type StoryDecisionRoleplayClient,
  type StoryDecisionRoleplayInput,
  type StoryDecisionRoleplayResult,
} from "../../storylines/index.ts";
import {
  invalidPlayerSessionResponse,
  readPlayerSessionTokenFromRequest,
  resolveActivePlayerSession,
} from "../../players/index.ts";
import type { ContractRepository } from "../contracts/contractRepositoryContracts.ts";
import { activeContractChoiceQuestions, captureContractChoiceAnswers, matchesRecordedChoiceAnswers } from "../contracts/contractChoiceQuestions.ts";
import { ContractRepositoryError } from "../contracts/contractRepositoryContracts.ts";
import {
  toPublicPlayerContractListItemDto,
  toPublicPlayerContractProgressDto,
} from "../contracts/playerContractPublicListContracts.ts";
import { SupabaseContractRepository } from "../infrastructure/supabaseContractRepository.ts";
import { listPlayerContractsAvailableNow } from "../services/playerContractAvailabilityService.ts";
import { resolveActivePlayerCountryCode } from "../infrastructure/supabaseContractAvailabilityReadRepository.ts";
import {
  assertValidStoryDecisionEvidence,
  isStoryDecisionContract,
  readPlayerContractSubmissionBody,
} from "./playerContractSubmissionAdapter.ts";
import type { PlayerContractPublicSubmitRoute } from "./playerContractPublicSubmitRoutePaths.ts";

export interface PlayerContractPublicSubmitHttpHandlerDependencies {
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
  readonly createRepository?: (client: EdgeSupabaseClient) => ContractRepository;
  readonly renderStoryRoleplay?: (
    client: StoryDecisionRoleplayClient,
    input: StoryDecisionRoleplayInput,
  ) => Promise<StoryDecisionRoleplayResult | null>;
  readonly now?: () => string;
}

const FORBIDDEN_SCOPE_HEADERS = [
  "x-econovaria-game-id",
  "x-game-session-id",
  "x-player-id",
  "x-player-session-id",
  "x-player-session",
  "x-player-uuid",
  "x-stock-market-runner-secret",
] as const;
const LOCKED_PROGRESS_STATUSES = new Set(["completed", "expired", "failed", "dismissed"]);
const SUBMITTABLE_PROGRESS_STATUSES = new Set(["in_progress", "submitted"]);

export async function handlePlayerContractPublicSubmitRequest(
  request: Request,
  route: PlayerContractPublicSubmitRoute,
  dependencies: PlayerContractPublicSubmitHttpHandlerDependencies,
): Promise<Response> {
  if (route.kind === "malformed") {
    return jsonError(400, { code: "invalid_player_contract_submit_request", message: "The Player Contract submission route is invalid.", retryable: false });
  }
  if (request.method !== "POST") {
    return jsonError(405, { code: "method_not_allowed", message: "Use POST to submit Contract evidence.", retryable: false });
  }

  let storyPresentationVersionOmitted = false;
  try {
    const url = new URL(request.url);
    rejectClientSuppliedScope(url.searchParams, request.headers);
    const submitBody = await readPlayerContractSubmissionBody(request);

    const sessionToken = readPlayerSessionTokenFromRequest(request);
    if (!sessionToken) return invalidPlayerSessionResponse();

    const envResult = (dependencies.readSupabaseEnv ?? readSupabaseEnv)();
    if (!envResult.ok) {
      return jsonError(500, { code: "missing_edge_runtime_config", message: "Classroom API runtime configuration is incomplete.", retryable: false });
    }

    const serviceClient = dependencies.createServiceClient(envResult.value);
    const sessionTokenHash = await (dependencies.hashSessionToken ?? sha256Hex)(sessionToken);
    const sessionResult = await (dependencies.resolvePlayerSession ?? resolveActivePlayerSession)(serviceClient, sessionTokenHash);
    if (!sessionResult.ok) return jsonError(sessionResult.status, sessionResult.error);

    const gameSessionId = sessionResult.session.game_session_id;
    const playerId = sessionResult.player.id;
    const repository = dependencies.createRepository
      ? dependencies.createRepository(serviceClient)
      : new SupabaseContractRepository(serviceClient as never);
    const submittedAt = (dependencies.now ?? (() => new Date().toISOString()))();
    const countryCode = await (dependencies.resolvePlayerCountryCode ?? resolveActivePlayerCountryCode)(serviceClient, gameSessionId, playerId);
    const availableContracts = await listPlayerContractsAvailableNow(repository, {
      gameSessionId,
      playerId,
      ...(countryCode ? { countryCode } : {}),
      ...(sessionResult.player.roster_label ? { rosterLabel: sessionResult.player.roster_label } : {}),
      nowIso: submittedAt,
    });
    const contract = availableContracts.find((candidate) => candidate.contractKey === route.contractKey);

    if (!contract) {
      return jsonError(404, { code: "contract_not_available", message: "Contract is not available to the authenticated player.", retryable: false });
    }

    const storyDecision = isStoryDecisionContract(contract.contractKey);
    const { storyContractRef } = submitBody;
    if (storyContractRef) {
      if (!storyDecision) {
        throw invalidRequest("Only a Story Contract accepts a Story reference.");
      }
      if (await storyContractReference(contract) !== storyContractRef) {
        return jsonError(409, {
          code: "story_contract_changed",
          message: "This Story Contract has changed. Refresh to review it before submitting again.",
          retryable: false,
        });
      }
    }
    if (storyDecision) {
      assertValidStoryDecisionEvidence(submitBody.evidencePayload);
    }

    const existingProgress = await repository.getPlayerContractProgress({ gameSessionId, contractId: contract.id, playerId });
    if (!existingProgress) {
      return jsonError(409, { code: "contract_not_accepted", message: "Accept this Contract before submitting evidence.", retryable: false });
    }
    if (LOCKED_PROGRESS_STATUSES.has(String(existingProgress.status))) {
      return jsonError(409, { code: "contract_progress_locked", message: "Contract progress can no longer be submitted.", retryable: false });
    }
    if (!SUBMITTABLE_PROGRESS_STATUSES.has(String(existingProgress.status))) {
      return jsonError(409, { code: "contract_progress_not_submittable", message: "Contract progress is not ready for submission.", retryable: false });
    }

    const questions = storyDecision ? null : activeContractChoiceQuestions(contract);
    const answers = questions ? captureContractChoiceAnswers(questions, submitBody.evidencePayload) : null;
    if (questions && !answers) {
      return jsonError(400, { code: "contract_choice_answers_invalid", message: "Choose one available answer for each question.", retryable: false });
    }
    if (answers && existingProgress.status === "submitted") {
      if (!matchesRecordedChoiceAnswers(existingProgress.evidencePayload, answers)) {
        return jsonError(409, { code: "contract_choice_already_submitted", message: "Your answers are already under review. Wait for feedback before changing them.", retryable: false });
      }
      return jsonResponse(200, {
        ok: true,
        contract: toPublicPlayerContractListItemDto(contract),
        progress: toPublicPlayerContractProgressDto(existingProgress, contract.contractKey),
      });
    }

    const storyEvidence = submitBody.evidencePayload.storyDecision;
    storyPresentationVersionOmitted = storyDecision && isRecord(storyEvidence) &&
      !Object.hasOwn(storyEvidence, "presentationVersion");

    // Preserve the manual progress just read if another command commits first.
    // Story decisions retain their existing atomic choice and capture trigger.
    const progress = await repository.upsertPlayerContractProgress({
      gameSessionId,
      contractId: contract.id,
      playerId,
      status: "submitted",
      evidencePayload: answers ?? submitBody.evidencePayload,
      resultPayload: existingProgress.resultPayload,
      submittedAt,
      ...(!storyDecision ? { expectedUpdatedAt: existingProgress.updatedAt } : {}),
    });

    let storyRoleplay: StoryDecisionRoleplayResult | null = null;
    let recorded: RecordedStoryPresentation | undefined;
    if (storyDecision) {
      try {
        const presentation = await repository.listRecordedStoryPresentations?.({
          gameSessionId, playerId, contractIds: [contract.id], progressIds: [progress.id],
        });
        recorded = presentation?.find((entry) => entry.progressId === progress.id);
      } catch {
        // The choice is committed. Its presentation can still be recovered by a scoped GET.
      }
      try {
        storyRoleplay = await (dependencies.renderStoryRoleplay ?? renderStoryDecisionRoleplay)(
          serviceClient as unknown as StoryDecisionRoleplayClient,
          {
            gameSessionId,
            playerId,
            contractKey: contract.contractKey,
            ...(storyContractRef ? { contractId: contract.id } : {}),
          },
        );
      } catch {
        storyRoleplay = null;
      }
    }

    return jsonResponse(200, {
      ok: true,
      contract: {
        ...toPublicPlayerContractListItemDto(contract),
        ...(storyContractRef ? { storyContractRef } : {}),
      },
      progress: toPublicPlayerContractProgressDto(progress, contract.contractKey, recorded),
      ...(storyRoleplay ? { storyRoleplay } : {}),
    });
  } catch (error) {
    return playerContractPublicSubmitErrorToResponse(error, storyPresentationVersionOmitted);
  }
}

function rejectClientSuppliedScope(searchParams: URLSearchParams, headers: Headers): void {
  if ([...searchParams.keys()].length > 0) throw invalidRequest("Player Contract submission scope is derived from the route and x-player-session-token.");
  for (const headerName of FORBIDDEN_SCOPE_HEADERS) {
    if (headers.has(headerName)) throw invalidRequest("Player Contract submission scope is derived from the route and x-player-session-token.");
  }
}

function invalidRequest(message: string): EdgeActivationError {
  return new EdgeActivationError("invalid_player_contract_submit_request", message, 400, false);
}

function playerContractPublicSubmitErrorToResponse(error: unknown, storyPresentationVersionOmitted: boolean): Response {
  if (error instanceof EdgeActivationError) {
    return jsonError(error.status, { code: error.code, message: error.message, retryable: error.retryable });
  }
  if (error instanceof ContractRepositoryError) {
    if (error.code === "contract_progress_changed") {
      return jsonError(409, { code: error.code, message: "Check your current Contract before submitting again.", retryable: false });
    }
    if (error.code === "story_presentation_changed") {
      const message = storyPresentationVersionOmitted
        ? "Refresh this page to review the Story before choosing."
        : "The Story has changed. Review it before choosing.";
      return jsonError(409, { code: error.code, message, retryable: false });
    }
    if (error.code === "story_choice_locked") {
      return jsonError(409, { code: "contract_progress_locked", message: "A Story choice was already saved.", retryable: false });
    }
    return jsonError(500, { code: error.code, message: "Player Contract submission failed.", retryable: false });
  }
  return jsonError(500, { code: "player_contract_submit_request_failed", message: "Player Contract submission failed.", retryable: false });
}
