import {
  AdminMutationError,
  type AdminMutationIdentity,
  type AdminMutationRpcClient,
  executeAdminMutationRpc,
} from "../../../platform/supabase/adminMutation.ts";
import {
  type ContractCompletionMode,
  type ContractStatus,
  type ContractTargetingPayload,
  type ContractVisibility,
  parseGameSessionContractConfig,
} from "../contracts/contractContracts.ts";
import {
  type StaffContractDto,
  toStaffContractDto,
} from "../contracts/contractHttpContracts.ts";
import {
  readStaffContractItemRequirements,
  type StaffContractItemRequirement,
} from "../contracts/adminContractItemRequirements.ts";
import { readStaffContractItemRewards, type StaffContractItemReward } from "../contracts/adminContractItemRewards.ts";
import { readContractChoiceQuestions, type ContractChoiceQuestion } from "../contracts/contractChoiceQuestions.ts";
import type { CreateGameSessionContractInput } from "../contracts/contractRepositoryContracts.ts";
import {
  type GameSessionContractRow,
  toGameSessionContractRecord,
} from "../infrastructure/supabaseContractRepository.ts";

const CREATE_CONTRACT_STATUSES = ["draft", "scheduled", "active"] as const;
const EDITABLE_CONTRACT_STATUSES = ["draft", "scheduled"] as const;
const ITEM_REQUIREMENT_ERRORS = {
  ADMIN_CONTRACT_ITEM_REQUIREMENTS_INVALID: [
    "contract_item_requirements_invalid",
    "List at most 20 distinct items with a positive whole quantity for each.",
    400,
  ],
  ADMIN_CONTRACT_ITEM_REQUIREMENTS_MODE: [
    "contract_item_requirements_manual_review_only",
    "Item requirements are available for manual review. Clear them to change the completion mode.",
    400,
  ],
  ADMIN_CONTRACT_ITEM_REQUIREMENT_UNAVAILABLE: [
    "contract_item_requirement_unavailable",
    "A listed item is no longer available for this class. Choose an available item or remove it.",
    409,
  ],
} as const;

const ITEM_REWARD_ERRORS = {
  ADMIN_CONTRACT_ITEM_REWARDS_INVALID: [
    "contract_item_rewards_invalid", "List at most 20 distinct Store items with a positive whole quantity for each.", 400,
  ],
  ADMIN_CONTRACT_ITEM_REWARD_UNAVAILABLE: [
    "contract_item_reward_unavailable", "A reward item is no longer available for this class. Choose an available item or remove it.", 409,
  ],
} as const;

const CHOICE_QUESTIONS_INVALID = "List at most ten questions with two to six choices each for Staff review.";

export type AdminContractMutationOperation =
  | "create"
  | "update"
  | "publish"
  | "archive"
  | "duplicate";

export interface AdminContractMutationInput {
  readonly gameSessionId: string;
  readonly staffUserId: string;
  readonly operation: AdminContractMutationOperation;
  readonly contractId?: string | null;
  readonly body: Record<string, unknown>;
  readonly identity: AdminMutationIdentity;
}

export interface AdminContractMutationResult {
  readonly status: number;
  readonly contract: StaffContractDto;
  readonly replayed: boolean;
  readonly alreadyArchived?: boolean;
  readonly sourceContractId?: string;
}

export interface AdminContractMutationDependencies {
  readonly now?: () => string;
}

export async function mutateAdminContract(
  client: AdminMutationRpcClient,
  input: AdminContractMutationInput,
  dependencies: AdminContractMutationDependencies = {},
): Promise<AdminContractMutationResult> {
  const normalized = normalizeMutation(input, dependencies);
  const mutation = await executeAdminMutationRpc(
    client,
    hasOwn(normalized.contractPayload, "choiceQuestions") ? "admin_mutate_contract_choices_v1"
      : hasOwn(normalized.contractPayload, "rewardItems") ? "admin_mutate_contract_reward_items_v1" : "admin_mutate_contract_v1",
    {
      p_game_session_id: input.gameSessionId,
      p_staff_user_id: input.staffUserId,
      p_operation: input.operation,
      p_contract_id: normalized.contractId,
      p_contract_payload: normalized.contractPayload,
      p_request_payload: {
        operation: input.operation,
        contractId: normalized.contractId,
        contract: normalized.requestPayload,
      },
      p_idempotency_key: input.identity.idempotencyKey,
      p_request_id: input.identity.requestId,
    },
    {
      code: "contract_mutation_failed",
      message: "Contract could not be saved.",
      mapError(message) {
        if (hasOwn(ITEM_REQUIREMENT_ERRORS, message)) {
          return contractItemRequirementsError(message as keyof typeof ITEM_REQUIREMENT_ERRORS);
        }
        if (hasOwn(ITEM_REWARD_ERRORS, message)) {
          const [code, detail, status] = ITEM_REWARD_ERRORS[message as keyof typeof ITEM_REWARD_ERRORS];
          return new AdminMutationError(code, detail, status);
        }
        if (message === "ADMIN_CONTRACT_CHOICE_QUESTIONS_INVALID") {
          return new AdminMutationError("contract_choice_questions_invalid", CHOICE_QUESTIONS_INVALID, 400);
        }
        if (message === "ADMIN_CONTRACT_CHOICE_QUESTIONS_LOCKED") {
          return new AdminMutationError("contract_choice_questions_locked", "Questions can’t change after a Contract opens or a Player accepts it.", 409);
        }
      },
    },
  );

  const row = mutation.body.contract;
  if (!isRecord(row)) throw contractMutationFailed();
  const contract = readContractRecord(row);
  const itemRequirements = readStaffContractItemRequirements(row.manual_item_requirements);
  const rewardItems = readStaffContractItemRewards(mutation.body.rewardItems);
  if (hasOwn(normalized.contractPayload, "rewardItems") && !rewardItems) throw contractMutationFailed();
  const metadata = readOperationMetadata(input.operation, mutation.body);
  return {
    status: mutation.status,
    contract: {
      ...toStaffContractDto(contract),
      ...(itemRequirements ? { itemRequirements } : {}),
      ...(rewardItems ? { rewardItems } : {}),
    },
    replayed: mutation.replayed,
    ...metadata,
  };
}

export function normalizeAdminContractCreateInput(
  gameSessionId: string,
  staffUserId: string,
  body: Record<string, unknown>,
): CreateGameSessionContractInput & {
  readonly itemRequirements?: readonly StaffContractItemRequirement[];
  readonly rewardItems?: readonly StaffContractItemReward[];
  readonly choiceQuestions?: readonly ContractChoiceQuestion[];
} {
  if (hasOwn(body, "createdByStaffId")) {
    throw new AdminMutationError(
      "created_by_staff_id_not_allowed",
      "createdByStaffId is derived from the staff session.",
      400,
    );
  }
  if (body.sourceType !== undefined && body.sourceType !== "teacher") {
    throw new AdminMutationError(
      "source_type_not_allowed",
      "Teacher contract routes can only create teacher contracts.",
      400,
    );
  }

  const parsed = parseGameSessionContractConfig({
    gameSessionId,
    contractTemplateId: null,
    contractKey: body.contractKey as string,
    sourceType: "teacher",
    sourceId: null,
    createdByStaffId: staffUserId,
    title: body.title as string,
    description: body.description as string,
    instructions: body.instructions as string,
    category: body.category as string | null | undefined,
    status: readOptionalCreateStatus(body.status),
    visibility: body.visibility as ContractVisibility | null | undefined,
    targetingPayload: body.targetingPayload as CreateGameSessionContractInput["targetingPayload"] | undefined,
    requirementsPayload: body.requirementsPayload as CreateGameSessionContractInput["requirementsPayload"] | undefined,
    rewardPayload: body.rewardPayload as CreateGameSessionContractInput["rewardPayload"] | undefined,
    completionMode: body.completionMode as ContractCompletionMode | null | undefined,
    publishedAt: body.publishedAt as string | null | undefined,
    deadlineAt: body.deadlineAt as string | null | undefined,
    expiresAt: body.expiresAt as string | null | undefined,
    metadata: body.metadata as CreateGameSessionContractInput["metadata"],
  });
  validateAdminContractTargeting(parsed.visibility, parsed.targetingPayload);
  const choices = hasOwn(body, "choiceQuestions") ? readContractChoiceQuestions(body.choiceQuestions) : undefined;
  if (choices === null || (choices?.length && parsed.completionMode !== "manual_review")) {
    throw new AdminMutationError("contract_choice_questions_invalid", CHOICE_QUESTIONS_INVALID, 400);
  }
  const rewardItems = hasOwn(body, "rewardItems") ? readStaffContractItemRewards(body.rewardItems) : undefined;
  if (rewardItems === null || (rewardItems && hasOwn(parsed.rewardPayload, "items"))) {
    throw new AdminMutationError(...ITEM_REWARD_ERRORS.ADMIN_CONTRACT_ITEM_REWARDS_INVALID);
  }
  const withRewards = {
    ...parsed,
    ...(rewardItems ? { rewardItems } : {}),
    ...(choices ? { choiceQuestions: choices } : {}),
  };
  if (!hasOwn(body, "itemRequirements")) return withRewards;
  const itemRequirements = readStaffContractItemRequirements(body.itemRequirements);
  if (!itemRequirements) throw contractItemRequirementsError("ADMIN_CONTRACT_ITEM_REQUIREMENTS_INVALID");
  if (itemRequirements.length > 0 && parsed.completionMode !== "manual_review") {
    throw contractItemRequirementsError("ADMIN_CONTRACT_ITEM_REQUIREMENTS_MODE");
  }
  return { ...withRewards, itemRequirements };
}

export function normalizeAdminContractUpdateInput(
  gameSessionId: string,
  staffUserId: string,
  body: Record<string, unknown>,
): Record<string, unknown> {
  const normalized = normalizeAdminContractCreateInput(gameSessionId, staffUserId, body);
  if (!isAllowedText(normalized.status, EDITABLE_CONTRACT_STATUSES)) {
    throw new AdminMutationError(
      "contract_status_not_editable",
      "Only draft or scheduled contracts can be edited.",
      409,
    );
  }
  const {
    gameSessionId: _gameSessionId,
    contractTemplateId: _contractTemplateId,
    contractKey: _contractKey,
    sourceType: _sourceType,
    sourceId: _sourceId,
    createdByStaffId: _createdByStaffId,
    ...editable
  } = normalized;
  return editable;
}

function validateAdminContractTargeting(
  visibility: ContractVisibility,
  targeting: ContractTargetingPayload,
): void {
  const allPlayers = targeting.allPlayers === true;
  const hasNarrowTarget = hasTargetValues(targeting.countryCodes) ||
    hasTargetValues(targeting.playerIds) ||
    hasTargetValues(targeting.rosterLabels) ||
    hasTargetValues(targeting.storyFlagConditions);

  if (allPlayers && hasNarrowTarget) {
    throw new AdminMutationError(
      "contract_targeting_ambiguous",
      "Choose All players or specific targets, not both.",
      400,
    );
  }
  if (visibility === "public" && !allPlayers) {
    throw new AdminMutationError(
      "contract_targeting_required",
      "Public contracts require an explicit All players target.",
      400,
    );
  }
  if (visibility === "targeted" && (allPlayers || !hasNarrowTarget)) {
    throw new AdminMutationError(
      "contract_targeting_required",
      "Targeted contracts require at least one explicit country, player, roster, or story target.",
      400,
    );
  }
}

function hasTargetValues(value: unknown): boolean {
  if (!Array.isArray(value)) return false;
  return value.some((entry) => {
    if (typeof entry === "string") return entry.trim().length > 0;
    return isRecord(entry) && Object.keys(entry).length > 0;
  });
}

function normalizeMutation(
  input: AdminContractMutationInput,
  dependencies: AdminContractMutationDependencies,
): {
  readonly contractId: string | null;
  readonly contractPayload: Record<string, unknown>;
  readonly requestPayload: Record<string, unknown>;
} {
  if (input.operation === "create") {
    const normalized = normalizeAdminContractCreateInput(
      input.gameSessionId,
      input.staffUserId,
      input.body,
    );
    const {
      gameSessionId: _gameSessionId,
      createdByStaffId: _createdByStaffId,
      ...contractPayload
    } = normalized;
    return { contractId: null, contractPayload, requestPayload: contractPayload };
  }

  const contractId = String(input.contractId ?? "").trim();
  if (!contractId) {
    throw new AdminMutationError(
      "missing_contract_id",
      "A contract id is required.",
      400,
    );
  }

  if (input.operation === "update") {
    const contractPayload = normalizeAdminContractUpdateInput(
      input.gameSessionId,
      input.staffUserId,
      input.body,
    );
    return { contractId, contractPayload, requestPayload: contractPayload };
  }

  if (input.operation === "publish") {
    const requestedPublishedAt = readOptionalIsoDateTimeText(input.body.publishedAt, "publishedAt");
    const publishedAt = requestedPublishedAt ?? (dependencies.now ?? (() => new Date().toISOString()))();
    return {
      contractId,
      contractPayload: { publishedAt },
      requestPayload: { publishedAt: requestedPublishedAt },
    };
  }

  return { contractId, contractPayload: {}, requestPayload: {} };
}

function readOperationMetadata(
  operation: AdminContractMutationOperation,
  body: Record<string, unknown>,
): Pick<AdminContractMutationResult, "alreadyArchived" | "sourceContractId"> {
  if (operation === "archive") {
    if (typeof body.alreadyArchived !== "boolean") throw contractMutationFailed();
    return { alreadyArchived: body.alreadyArchived };
  }
  if (operation === "duplicate") {
    const sourceContractId = typeof body.sourceContractId === "string" ? body.sourceContractId.trim() : "";
    if (!sourceContractId) throw contractMutationFailed();
    return { sourceContractId };
  }
  return {};
}

function readContractRecord(value: Record<string, unknown>) {
  try {
    return toGameSessionContractRecord(value as unknown as GameSessionContractRow);
  } catch {
    throw contractMutationFailed();
  }
}

function readOptionalCreateStatus(value: unknown): ContractStatus {
  if (value === undefined || value === null) return "draft";
  if (!isAllowedText(value, CREATE_CONTRACT_STATUSES)) {
    throw new AdminMutationError(
      "invalid_contract_status",
      "status must be draft, scheduled, or active.",
      400,
    );
  }
  return value;
}

function readOptionalIsoDateTimeText(value: unknown, fieldName: string): string | null {
  if (value === undefined || value === null) return null;
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || Number.isNaN(Date.parse(text))) {
    throw new AdminMutationError(
      "invalid_contract_request",
      `${fieldName} must be an ISO date string.`,
      400,
    );
  }
  return text;
}

function contractMutationFailed(): AdminMutationError {
  return new AdminMutationError(
    "contract_mutation_failed",
    "Contract could not be saved.",
    500,
  );
}

function contractItemRequirementsError(code: keyof typeof ITEM_REQUIREMENT_ERRORS): AdminMutationError {
  const [publicCode, message, status] = ITEM_REQUIREMENT_ERRORS[code];
  return new AdminMutationError(publicCode, message, status);
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isAllowedText<TAllowed extends readonly string[]>(
  value: unknown,
  allowed: TAllowed,
): value is TAllowed[number] {
  return typeof value === "string" && allowed.includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
