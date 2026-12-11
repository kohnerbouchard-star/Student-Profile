/// <reference lib="dom" />
import {
  EdgeActivationError,
  jsonError,
  jsonResponse,
} from "../../../platform/supabase/edgeResponse.ts";
import type {
  ContractRepository,
  GameSessionContractRecord,
  ListContractProgressForStaffInput,
  PlayerContractProgressRecord,
} from "../contracts/contractRepositoryContracts.ts";
import {
  type PublicStoryPresentation,
  readPublicStoryPresentation,
} from "../../storylines/index.ts";
import {
  type StaffContractProgressListResponseBody,
  type StaffContractProgressReviewResponseBody,
  toPlayerContractProgressDto,
  toStaffContractSummaryDto,
} from "../contracts/contractHttpContracts.ts";
import {
  readOptionalJsonObject,
  readProgressListFilters,
  readRequiredJsonObjectBody,
  readReviewAction,
  rejectClientSuppliedReviewAuthority,
  reviewActionToStatus,
} from "./staffContractRequestParser.ts";

const PROGRESS_REVISION_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u;

function savedStoryOption(progress: PlayerContractProgressRecord): string {
  const decision = progress.evidencePayload.storyDecision;
  return decision && typeof decision === "object" && !Array.isArray(decision) &&
      typeof decision.optionKey === "string"
    ? decision.optionKey.trim()
    : "";
}

async function readRecordedPresentations(
  repository: ContractRepository,
  scope: Pick<
    ListContractProgressForStaffInput,
    "gameSessionId" | "contractId" | "playerId"
  >,
  progress: readonly PlayerContractProgressRecord[],
): Promise<Map<PlayerContractProgressRecord, PublicStoryPresentation | null>> {
  const { gameSessionId, contractId, playerId } = scope;
  const presentations = new Map<
    PlayerContractProgressRecord,
    PublicStoryPresentation | null
  >();
  if (!repository.listRecordedStoryPresentations) return presentations;

  const scopedChoices = new Map<
    string,
    { row: PlayerContractProgressRecord; optionKey: string }
  >();
  for (const row of progress) {
    if (
      row.gameSessionId !== gameSessionId || row.contractId !== contractId ||
      (playerId && row.playerId !== playerId)
    ) continue;
    const optionKey = savedStoryOption(row);
    if (optionKey) scopedChoices.set(row.id, { row, optionKey });
  }
  if (!scopedChoices.size) return presentations;

  try {
    const recorded = await repository.listRecordedStoryPresentations({
      gameSessionId,
      contractIds: [contractId],
      progressIds: [...scopedChoices.keys()],
      ...(playerId ? { playerId } : {}),
    });
    for (const record of recorded) {
      const scoped = scopedChoices.get(record.progressId);
      if (
        !scoped || record.contractId !== contractId ||
        scoped.optionKey !== record.optionKey
      ) continue;
      const presentation = readPublicStoryPresentation(record.presentation);
      if (
        !presentation?.options.some((option) =>
          option.optionKey === record.optionKey
        )
      ) continue;
      presentations.set(scoped.row, presentation);
    }
  } catch {
    // A failed snapshot lookup leaves the already-authorized progress reviewable.
    for (const { row } of scopedChoices.values()) presentations.set(row, null);
  }
  return presentations;
}

export async function listStaffContractProgress(
  request: Request,
  gameSessionId: string,
  contractId: string,
  repository: ContractRepository,
): Promise<Response> {
  const contract = await readRequiredContract(
    repository,
    gameSessionId,
    contractId,
  );
  const filters = readProgressListFilters(new URL(request.url));
  const scope = { gameSessionId, contractId, playerId: filters.playerId };
  const progress = await repository.listContractProgressForStaff({
    ...scope,
    statuses: filters.statuses,
  });
  const recorded = contract.sourceType === "story_event" &&
      contract.gameSessionId === gameSessionId && contract.id === contractId
    ? await readRecordedPresentations(repository, scope, progress)
    : null;

  return jsonResponse<StaffContractProgressListResponseBody>(200, {
    ok: true,
    contract: toStaffContractSummaryDto(contract),
    progress: progress.map((row) => {
      const dto = toPlayerContractProgressDto(row);
      const recordedStoryPresentation = recorded?.get(row);
      if (recordedStoryPresentation === null) {
        return {
          ...dto,
          recordedStoryPresentationStatus: "temporarily_unavailable",
        };
      }
      return recordedStoryPresentation
        ? { ...dto, recordedStoryPresentation }
        : dto;
    }),
  });
}

export async function reviewStaffContractProgress(
  request: Request,
  gameSessionId: string,
  contractId: string,
  progressId: string,
  repository: ContractRepository,
  reviewedAt: string,
): Promise<Response> {
  const body = await readRequiredJsonObjectBody(request);
  rejectClientSuppliedReviewAuthority(body);

  if (body.issueRewardNow === true) {
    throw new EdgeActivationError(
      "issue_reward_now_not_supported",
      "Use the contract rewards issue route after approving progress.",
      400,
    );
  }

  const action = readReviewAction(body.action);
  const expectedUpdatedAt = body.expectedUpdatedAt;
  if (expectedUpdatedAt !== undefined &&
    (typeof expectedUpdatedAt !== "string" || !PROGRESS_REVISION_TIME.test(expectedUpdatedAt) ||
      !Number.isFinite(Date.parse(expectedUpdatedAt)))) {
    throw new EdgeActivationError(
      "invalid_contract_review_revision",
      "Refresh the submission before starting a new review.",
      400,
    );
  }
  const resultPayload = readOptionalJsonObject(
    body.resultPayload,
    "resultPayload",
  );
  const [contract, existingProgress] = await Promise.all([
    readRequiredContract(repository, gameSessionId, contractId),
    repository.getContractProgressById({
      gameSessionId,
      contractId,
      progressId,
    }),
  ]);

  if (!existingProgress) {
    return jsonError(404, {
      code: "contract_progress_not_found",
      message: "Contract progress was not found for this contract.",
      retryable: false,
    });
  }

  if (existingProgress.rewardIssuedAt !== null) {
    return jsonError(409, {
      code: "contract_reward_already_issued",
      message: "Contract progress cannot be reviewed after rewards are issued.",
      retryable: false,
    });
  }
  if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== existingProgress.updatedAt) {
    return progressChanged();
  }

  const updated = await repository.reviewPlayerContractProgress({
    gameSessionId,
    contractId,
    progressId,
    status: reviewActionToStatus(action),
    resultPayload,
    completedAt: action === "approve" ? reviewedAt : undefined,
    expectedUpdatedAt: existingProgress.updatedAt,
  });

  if (!updated) return progressChanged();

  return jsonResponse<StaffContractProgressReviewResponseBody>(200, {
    ok: true,
    contract: toStaffContractSummaryDto(contract),
    progress: toPlayerContractProgressDto(updated),
  });
}

function progressChanged(): Response {
  return jsonError(409, {
    code: "contract_progress_changed",
    message: "The submission changed. Open it again before reviewing.",
    retryable: false,
  });
}

export async function readRequiredContract(
  repository: ContractRepository,
  gameSessionId: string,
  contractId: string,
): Promise<GameSessionContractRecord> {
  const contract = await repository.getGameSessionContractById({
    gameSessionId,
    contractId,
  });

  if (!contract) {
    throw new EdgeActivationError(
      "contract_not_found",
      "Contract was not found for this game session.",
      404,
      false,
    );
  }

  return contract;
}
