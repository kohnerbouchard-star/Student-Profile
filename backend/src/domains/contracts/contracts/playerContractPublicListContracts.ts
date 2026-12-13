import { activeContractChoiceQuestions, type RecordedContractChoiceAnswer } from "./contractChoiceQuestions.ts";
import { usesPlayerCountryCashReward } from "./contractHttpContracts.ts";
import {
  type PublicStoryPresentation,
  type RecordedStoryPresentation,
  readPublicStoryPresentation,
} from "../../storylines/index.ts";
import type {
  GameSessionContractRecord,
  PlayerContractProgressRecord,
} from "./contractRepositoryContracts.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ANSWER_KEY_PATTERN = /^(?:correctAnswer|correctAnswers|correctChoice|correctChoices|answerKey|answerKeys|expectedAnswer|expectedAnswers|acceptedAnswer|acceptedAnswers)$/i;
const RESERVED_REQUIREMENT_FIELD = /^(?:(?:manual[_-]?)?item[_-]?requirements|item[_-]?references|item[_-]?requirement[_-]?coverage)$/i;
const PRIVATE_IDENTIFIER_EXACT = new Set([
  "id",
  "ids",
  "uuid",
  "uuids",
  "gameSessionId",
  "gameSessionIds",
  "playerId",
  "playerIds",
  "playerUuid",
  "playerUuids",
  "playerSessionId",
  "playerSessionIds",
  "progressId",
  "progressIds",
  "contractId",
  "contractIds",
  "contractTemplateId",
  "sourceId",
  "createdByStaffId",
  "staffId",
  "itemId",
  "itemIds",
]);

export type PublicPlayerContractItemReferenceDto =
  | {
    readonly relationship: "listed_reward";
    readonly canonicalItemKey: string;
    readonly storeItemKey: string;
  }
  | {
    readonly relationship: "listed_requirement";
    readonly canonicalItemKey: string | null;
    readonly itemName: string | null;
    readonly quantity: number;
    readonly availability: "active" | "unavailable";
  };

export interface PublicPlayerContractListItemDto {
  readonly contractKey: string;
  readonly sourceType: string;
  readonly title: string;
  readonly description: string;
  readonly instructions: string;
  readonly category: string;
  readonly status: string;
  /** A scheduled Contract has reached its publication time for this Player. */
  readonly publicationAvailable?: true;
  readonly visibility: string;
  readonly targetingPayload: Record<string, unknown>;
  readonly requirementsPayload: Record<string, unknown>;
  readonly rewardPayload: Record<string, unknown>;
  readonly cashRewardCurrencyMode?: "player_country";
  readonly itemReferences?: readonly PublicPlayerContractItemReferenceDto[];
  readonly itemRequirementCoverage?: "available" | "unavailable";
  readonly completionMode: string;
  readonly publishedAt: string | null;
  readonly deadlineAt: string | null;
  readonly expiresAt: string | null;
  readonly metadata: Record<string, unknown>;
  readonly storyPresentation?: PublicStoryPresentation;
  readonly storyContractRef?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PublicPlayerContractProgressDto {
  readonly contractKey: string;
  readonly status: string;
  readonly evidencePayload: Record<string, unknown>;
  readonly recordedStoryPresentation?: PublicStoryPresentation | null;
  readonly resultPayload: Record<string, unknown>;
  readonly submittedAt: string | null;
  readonly completedAt: string | null;
  readonly rewardIssuedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PublicExpiredWrittenContractReceipt {
  readonly contractKey: string;
  readonly title: string;
  readonly status: "completed";
  readonly expiresAt: string;
  readonly submittedAt: string;
  readonly completedAt: string;
  readonly rewardIssuedAt: string | null;
  readonly updatedAt: string;
  readonly evidencePayload: {
    readonly note?: string;
    readonly submissionUrl?: string;
    readonly answers?: readonly RecordedContractChoiceAnswer[];
  };
  readonly resultPayload: Readonly<Record<string, string>>;
}

export type PublicExpiredWrittenContractReceipts =
  | { readonly availability: "available"; readonly receipts: readonly PublicExpiredWrittenContractReceipt[];
    readonly nextCursor: string | null;
    /** There are more records to check for eligible receipts. */
    readonly moreAvailable?: true }
  | { readonly availability: "unavailable"; readonly receipts: readonly []; readonly nextCursor: null };

export interface PublicPlayerContractListResponseBody {
  readonly ok: true;
  readonly contracts: readonly PublicPlayerContractListItemDto[];
  readonly progress: readonly PublicPlayerContractProgressDto[];
  readonly expiredWrittenReceipts: PublicExpiredWrittenContractReceipts;
}

export function toPublicPlayerContractListItemDto(
  contract: GameSessionContractRecord,
  storyPresentation?: PublicStoryPresentation,
  itemReferences?: readonly PublicPlayerContractItemReferenceDto[],
  itemRequirementCoverage?: "available" | "unavailable",
  listedRewardNames?: ReadonlyMap<number, string>,
): PublicPlayerContractListItemDto {
  const presentation = readPublicStoryPresentation(storyPresentation);
  return {
    contractKey: contract.contractKey,
    sourceType: contract.sourceType,
    title: contract.title,
    description: contract.description,
    instructions: contract.instructions,
    category: contract.category,
    status: contract.status,
    visibility: contract.visibility,
    targetingPayload: publicTargetingPayload(contract.targetingPayload),
    requirementsPayload: publicObject(contract.requirementsPayload, RESERVED_REQUIREMENT_FIELD),
    rewardPayload: publicRewardPayload(contract.rewardPayload, listedRewardNames),
    ...(usesPlayerCountryCashReward(contract.rewardPayload) ? { cashRewardCurrencyMode: "player_country" } : {}),
    ...(itemReferences ? { itemReferences } : {}),
    ...(itemRequirementCoverage ? { itemRequirementCoverage } : {}),
    completionMode: contract.completionMode,
    publishedAt: contract.publishedAt,
    deadlineAt: contract.deadlineAt,
    expiresAt: contract.expiresAt,
    metadata: publicMetadata(contract),
    ...(presentation ? { storyPresentation: presentation } : {}),
    createdAt: contract.createdAt,
    updatedAt: contract.updatedAt,
  };
}

function publicRewardPayload(reward: Record<string, unknown>, listedNames?: ReadonlyMap<number, string>) {
  if (!listedNames?.size || !Array.isArray(reward.items)) return publicObject(reward);
  return publicObject({ ...reward, items: reward.items.map((entry, index) => {
    const name = listedNames.get(index);
    return name ? { ...entry, name } : entry;
  }) });
}

export function toPublicPlayerContractProgressDto(
  progress: PlayerContractProgressRecord,
  contractKey: string,
  recorded?: RecordedStoryPresentation | null,
): PublicPlayerContractProgressDto {
  const evidence = progress.evidencePayload.storyDecision;
  const selected = evidence && typeof evidence === "object" && !Array.isArray(evidence)
    ? evidence.optionKey
    : undefined;
  const presentation = recorded?.progressId === progress.id && recorded.contractId === progress.contractId &&
      recorded.optionKey === (typeof selected === "string" ? selected.trim() : undefined)
    ? readPublicStoryPresentation(recorded.presentation)
    : null;
  return {
    contractKey,
    status: progress.status,
    evidencePayload: publicObject(progress.evidencePayload),
    ...(selected && (presentation || recorded === null) ? { recordedStoryPresentation: presentation } : {}),
    resultPayload: publicObject(progress.resultPayload),
    submittedAt: progress.submittedAt,
    completedAt: progress.completedAt,
    rewardIssuedAt: progress.rewardIssuedAt,
    createdAt: progress.createdAt,
    updatedAt: progress.updatedAt,
  };
}

function publicTargetingPayload(
  targeting: Record<string, unknown>,
): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  const countryCodes = publicStringArray(targeting.countryCodes);
  const rosterLabels = publicStringArray(targeting.rosterLabels);
  const locations = publicStringArray(targeting.locations);
  if (countryCodes.length) output.countryCodes = countryCodes;
  if (rosterLabels.length) output.rosterLabels = rosterLabels;
  if (locations.length) output.locations = locations;
  return output;
}

function publicMetadata(contract: GameSessionContractRecord): Record<string, unknown> {
  const issuer = publicString(contract.metadata.issuer);
  const summary = publicString(contract.metadata.summary);
  const questions = activeContractChoiceQuestions(contract);
  return {
    ...(issuer ? { issuer } : {}),
    ...(summary ? { summary } : {}),
    ...(questions ? { materials: [{ type: "quiz", questions }] } : {}),
  };
}

function publicObject(value: Record<string, unknown>, excludedField?: RegExp): Record<string, unknown> {
  const sanitized = publicValue(value, excludedField);
  return sanitized && typeof sanitized === "object" && !Array.isArray(sanitized)
    ? sanitized as Record<string, unknown>
    : {};
}

function publicValue(value: unknown, excludedField?: RegExp): unknown {
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") return UUID_PATTERN.test(value.trim()) ? undefined : value;
  if (Array.isArray(value)) {
    return value
      .map((item) => publicValue(item, excludedField))
      .filter((item) => item !== undefined);
  }
  if (!value || typeof value !== "object") return undefined;

  const output: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(value)) {
    if (isPrivateIdentifierKey(key) || ANSWER_KEY_PATTERN.test(key) || excludedField?.test(key)) continue;
    const sanitized = publicValue(nested, excludedField);
    if (sanitized !== undefined) output[key] = sanitized;
  }
  return output;
}

function isPrivateIdentifierKey(key: string): boolean {
  if (PRIVATE_IDENTIFIER_EXACT.has(key)) return true;
  if (/^(?:id|ids|uuid|uuids)$/i.test(key)) return true;
  if (/(?:_|-)(?:id|ids|uuid|uuids)$/i.test(key)) return true;
  return /(?:Id|Ids|UUID|UUIDs|Uuid|Uuids)$/.test(key);
}

function publicString(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  return text && !UUID_PATTERN.test(text) ? text : "";
}

function publicStringArray(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.map(publicString).filter(Boolean).slice(0, 100)
    : [];
}
