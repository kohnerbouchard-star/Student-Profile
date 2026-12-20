import type {
  GameSessionContractRecord,
  PlayerContractProgressRecord,
} from "./contractRepositoryContracts.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ANSWER_KEY_PATTERN = /^(?:correctAnswer|correctAnswers|correctChoice|correctChoices|answerKey|answerKeys|expectedAnswer|expectedAnswers|acceptedAnswer|acceptedAnswers)$/i;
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

export interface PublicPlayerContractListItemDto {
  readonly contractKey: string;
  readonly sourceType: string;
  readonly title: string;
  readonly description: string;
  readonly instructions: string;
  readonly category: string;
  readonly status: string;
  readonly visibility: string;
  readonly targetingPayload: Record<string, unknown>;
  readonly requirementsPayload: Record<string, unknown>;
  readonly rewardPayload: Record<string, unknown>;
  readonly completionMode: string;
  readonly publishedAt: string | null;
  readonly deadlineAt: string | null;
  readonly expiresAt: string | null;
  readonly metadata: Record<string, unknown>;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PublicPlayerContractProgressDto {
  readonly contractKey: string;
  readonly status: string;
  readonly evidencePayload: Record<string, unknown>;
  readonly resultPayload: Record<string, unknown>;
  readonly submittedAt: string | null;
  readonly completedAt: string | null;
  readonly rewardIssuedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PublicPlayerContractListResponseBody {
  readonly ok: true;
  readonly contracts: readonly PublicPlayerContractListItemDto[];
  readonly progress: readonly PublicPlayerContractProgressDto[];
}

export function toPublicPlayerContractListItemDto(
  contract: GameSessionContractRecord,
): PublicPlayerContractListItemDto {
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
    requirementsPayload: publicObject(contract.requirementsPayload),
    rewardPayload: publicObject(contract.rewardPayload),
    completionMode: contract.completionMode,
    publishedAt: contract.publishedAt,
    deadlineAt: contract.deadlineAt,
    expiresAt: contract.expiresAt,
    metadata: publicMetadata(contract),
    createdAt: contract.createdAt,
    updatedAt: contract.updatedAt,
  };
}

export function toPublicPlayerContractProgressDto(
  progress: PlayerContractProgressRecord,
  contractKey: string,
): PublicPlayerContractProgressDto {
  return {
    contractKey,
    status: progress.status,
    evidencePayload: publicObject(progress.evidencePayload),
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

type PublicQuizQuestion = {
  questionKey: string;
  prompt: string;
  options: { optionKey: string; label: string }[];
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

export function publicContractQuiz(contract: GameSessionContractRecord): PublicQuizQuestion[] {
  if (contract.completionMode !== "manual_review" || !Array.isArray(contract.metadata.materials)) return [];
  const quizzes = contract.metadata.materials.map(record).filter((item) => item.type === "quiz");
  const [quiz] = quizzes;
  if (quizzes.length !== 1 || quiz.gradingMode !== "ungraded" || !Array.isArray(quiz.questions) ||
    !quiz.questions.length || quiz.questions.length > 20) return [];

  const questions: PublicQuizQuestion[] = [];
  const publicKey = /^[a-z0-9][a-z0-9._-]{0,63}$/;
  for (const value of quiz.questions) {
    const question = record(value);
    const questionKey = publicString(question.questionKey);
    const prompt = publicString(question.prompt);
    if (question.questionType !== "multiple_choice" || !publicKey.test(questionKey) ||
      !prompt || !Array.isArray(question.options) || question.options.length < 2 ||
      question.options.length > 8 || questions.some((entry) => entry.questionKey === questionKey)) return [];
    const options: PublicQuizQuestion["options"] = [];
    for (const value of question.options) {
      const option = record(value);
      const optionKey = publicString(option.optionKey);
      const label = publicString(option.label);
      if (!publicKey.test(optionKey) || !label || options.some((entry) => entry.optionKey === optionKey)) return [];
      options.push({ optionKey, label });
    }
    questions.push({ questionKey, prompt, options });
  }
  return questions;
}

export function contractRequiresEvidenceLink(contract: GameSessionContractRecord): boolean {
  return contract.completionMode === "manual_review" && contract.metadata.interactionType === "evidence";
}

export function publicContractWebLink(value: unknown): string {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) return "";
  try {
    const url = new URL(value);
    return !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

function publicMaterialLinks(metadata: Record<string, unknown>) {
  if (!Array.isArray(metadata.materials)) return [];
  return metadata.materials.flatMap((raw) => {
    const item = record(raw);
    if (item.type !== "link" || typeof item.url !== "string" || item.url.length > 2_000) return [];
    const url = publicContractWebLink(item.url);
    if (!url) return [];
    const title = publicString(item.title).slice(0, 160);
    return [{ type: "link", url, ...(title ? { title } : {}) }];
  }).slice(0, 100);
}

function publicMetadata(contract: GameSessionContractRecord): Record<string, unknown> {
  const issuer = publicString(contract.metadata.issuer);
  const summary = publicString(contract.metadata.summary);
  const questions = publicContractQuiz(contract);
  const materials: Record<string, unknown>[] = publicMaterialLinks(contract.metadata);
  if (questions.length) materials.push({ type: "quiz", questions });
  return {
    ...(issuer ? { issuer } : {}),
    ...(summary ? { summary } : {}),
    ...(contractRequiresEvidenceLink(contract) ? { interactionType: "evidence" } : {}),
    ...(materials.length ? { materials } : {}),
  };
}

function publicObject(value: Record<string, unknown>): Record<string, unknown> {
  const sanitized = publicValue(value);
  return sanitized && typeof sanitized === "object" && !Array.isArray(sanitized)
    ? sanitized as Record<string, unknown>
    : {};
}

function publicValue(value: unknown): unknown {
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") return UUID_PATTERN.test(value.trim()) ? undefined : value;
  if (Array.isArray(value)) {
    return value
      .map(publicValue)
      .filter((item) => item !== undefined);
  }
  if (!value || typeof value !== "object") return undefined;

  const output: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(value)) {
    if (isPrivateIdentifierKey(key) || ANSWER_KEY_PATTERN.test(key)) continue;
    const sanitized = publicValue(nested);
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
