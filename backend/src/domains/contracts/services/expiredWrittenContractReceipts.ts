import { isStoryDecisionContract } from "../../storylines/index.ts";
import type {
  ContractRepository,
  GameSessionContractRecord,
  PlayerContractProgressRecord,
} from "../contracts/contractRepositoryContracts.ts";
import type {
  PublicExpiredWrittenContractReceipt,
  PublicExpiredWrittenContractReceipts,
} from "../contracts/playerContractPublicListContracts.ts";
import {
  contractInstant,
  type PlayerContractAvailabilityInput,
  readExpiredPlayerContractWindow,
} from "./playerContractAvailabilityService.ts";

const MAX_RECEIPTS = 25;
const MAX_CANDIDATE_CONTRACTS = 100;
// Match the existing scoped progress feed's PostgREST response limit.
const PROGRESS_READ_LIMIT = 1_000;
const PUBLIC_KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;
const UUID_IN_TEXT = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/iu;
const FEEDBACK_FIELDS = ["feedback", "reviewNote", "note", "message", "reason"] as const;

interface WrittenProgress {
  readonly entry: PlayerContractProgressRecord;
  readonly submittedAt: string;
  readonly completedAt: string;
  readonly note: string;
}

export async function readExpiredWrittenContractReceipts(
  repository: ContractRepository,
  input: PlayerContractAvailabilityInput,
  activeContractIds: ReadonlySet<string>,
  progress: readonly PlayerContractProgressRecord[],
): Promise<PublicExpiredWrittenContractReceipts> {
  const checkedAt = contractInstant(input.nowIso);
  if (!checkedAt) return { availability: "unavailable", receipts: [] };
  const eligible = progress.flatMap((entry) => {
    if (entry.status !== "completed" || entry.gameSessionId !== input.gameSessionId ||
      entry.playerId !== input.playerId || activeContractIds.has(entry.contractId)) return [];
    const evidence = entry.evidencePayload;
    if (Object.hasOwn(evidence, "storyDecision") || Object.hasOwn(evidence, "answers") ||
      typeof evidence.note !== "string" || !evidence.note.trim()) return [];
    const submittedAt = contractInstant(entry.submittedAt);
    const completedAt = contractInstant(entry.completedAt);
    if (!submittedAt || !completedAt || submittedAt > completedAt || completedAt > checkedAt) return [];
    return [{ entry, submittedAt, completedAt, note: evidence.note }];
  }).sort((left, right) =>
    right.completedAt.localeCompare(left.completedAt) || left.entry.contractId.localeCompare(right.entry.contractId)
  );
  const candidates = eligible.slice(0, MAX_CANDIDATE_CONTRACTS);
  const coverageLimited = eligible.length > candidates.length || progress.length >= PROGRESS_READ_LIMIT;
  if (!candidates.length) {
    return { availability: "available", receipts: [], ...(coverageLimited ? { moreAvailable: true } : {}) };
  }

  try {
    const contracts = await repository.listGameSessionContracts({
      gameSessionId: input.gameSessionId,
      contractIds: candidates.map(({ entry }) => entry.contractId),
      statuses: ["active", "scheduled"],
    });
    const byId = new Map(contracts.map((contract) => [contract.id, contract]));
    const receipts = candidates.flatMap((candidate) => {
      const contract = byId.get(candidate.entry.contractId);
      const receipt = contract && toReceipt(candidate, contract, input);
      return receipt ? [receipt] : [];
    });
    return {
      availability: "available",
      receipts: receipts.slice(0, MAX_RECEIPTS),
      ...(coverageLimited || receipts.length > MAX_RECEIPTS ? { moreAvailable: true } : {}),
    };
  } catch {
    return { availability: "unavailable", receipts: [] };
  }
}

function toReceipt(
  candidate: WrittenProgress,
  contract: GameSessionContractRecord,
  input: PlayerContractAvailabilityInput,
): PublicExpiredWrittenContractReceipt | null {
  const { entry, submittedAt, note } = candidate;
  if (!PUBLIC_KEY.test(contract.contractKey) || UUID_IN_TEXT.test(contract.contractKey) ||
    isStoryDecisionContract(contract.contractKey)) return null;
  const window = readExpiredPlayerContractWindow(contract, input);
  if (!window || submittedAt < window.publishedAt || submittedAt >= window.expiresAt ||
    contract.expiresAt === null || entry.submittedAt === null || entry.completedAt === null ||
    !contractInstant(entry.updatedAt) ||
    (entry.rewardIssuedAt !== null && !contractInstant(entry.rewardIssuedAt))) return null;

  const submissionUrl = safeSubmissionUrl(entry.evidencePayload.submissionUrl);
  const resultPayload: Record<string, string> = {};
  for (const field of FEEDBACK_FIELDS) {
    const value = entry.resultPayload[field];
    if (typeof value === "string" && value.trim()) resultPayload[field] = receiptText(value);
  }
  return {
    contractKey: contract.contractKey,
    title: receiptText(contract.title),
    status: "completed",
    expiresAt: contract.expiresAt,
    submittedAt: entry.submittedAt,
    completedAt: entry.completedAt,
    rewardIssuedAt: entry.rewardIssuedAt,
    updatedAt: entry.updatedAt,
    evidencePayload: { note: receiptText(note), ...(submissionUrl ? { submissionUrl } : {}) },
    resultPayload,
  };
}

function receiptText(text: string): string {
  return text.replace(new RegExp(UUID_IN_TEXT, "giu"), "[reference omitted]");
}

function safeSubmissionUrl(value: unknown): string | null {
  if (typeof value !== "string" || UUID_IN_TEXT.test(value)) return null;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
      ? value
      : null;
  } catch {
    return null;
  }
}
