import { isStoryDecisionContract } from "../../storylines/index.ts";
import {
  activeContractChoiceQuestions,
  readRecordedContractChoiceAnswers,
} from "../contracts/contractChoiceQuestions.ts";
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
  completedContractPosition,
  type ContractReceiptCursor,
  type ContractReceiptCursorScope,
  sealContractReceiptCursor,
} from "./expiredContractReceiptCursor.ts";
import {
  contractInstant,
  type PlayerContractAvailabilityInput,
  readExpiredPlayerContractWindow,
} from "./playerContractAvailabilityService.ts";

const MAX_RECEIPTS = 25;
const MAX_CANDIDATE_CONTRACTS = 100;
const PUBLIC_KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;
const UUID_IN_TEXT = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/iu;
const FEEDBACK_FIELDS = ["feedback", "reviewNote", "note", "message", "reason"] as const;

export async function readExpiredWrittenContractReceipts(
  repository: ContractRepository,
  input: PlayerContractAvailabilityInput,
  paging: {
    readonly scope: ContractReceiptCursorScope;
    readonly serverSecret: string;
    readonly cursor?: ContractReceiptCursor;
  },
): Promise<PublicExpiredWrittenContractReceipts> {
  const unavailable = { availability: "unavailable", receipts: [], nextCursor: null } as const;
  try {
    const asOf = paging.cursor?.asOf ?? contractInstant(input.nowIso);
    if (!asOf || !repository.listCompletedPlayerContractProgress) return unavailable;
    const rows = await repository.listCompletedPlayerContractProgress({
      gameSessionId: input.gameSessionId,
      playerId: input.playerId,
      asOf,
      after: paging.cursor?.after,
      limit: MAX_CANDIDATE_CONTRACTS + 1,
    });
    const candidates = rows.slice(0, MAX_CANDIDATE_CONTRACTS);
    const contractIds = candidates.filter((entry) =>
      entry.gameSessionId === input.gameSessionId && entry.playerId === input.playerId &&
      entry.status === "completed" && mayHaveWrittenEvidence(entry.evidencePayload)
    ).map((entry) => entry.contractId);
    const contracts = contractIds.length
      ? await repository.listGameSessionContracts({
        gameSessionId: input.gameSessionId, contractIds, statuses: ["active", "scheduled"],
      })
      : [];
    const byId = new Map(contracts.map((contract) => [contract.id, contract]));
    const receipts: PublicExpiredWrittenContractReceipt[] = [];
    let scanned = 0;
    for (const entry of candidates) {
      scanned++;
      const contract = byId.get(entry.contractId);
      const receipt = contract && toReceipt(entry, contract, { ...input, nowIso: asOf });
      if (receipt) receipts.push(receipt);
      if (receipts.length === MAX_RECEIPTS) break;
    }
    const anchor = scanned < rows.length && completedContractPosition(candidates[scanned - 1]);
    if (scanned < rows.length && !anchor) return unavailable;
    const nextCursor = anchor ? await sealContractReceiptCursor({ asOf, after: anchor }, paging.scope, paging.serverSecret) : null;
    return {
      availability: "available",
      receipts,
      nextCursor,
      ...(nextCursor ? { moreAvailable: true } : {}),
    };
  } catch {
    return unavailable;
  }
}

function toReceipt(
  entry: PlayerContractProgressRecord,
  contract: GameSessionContractRecord,
  input: PlayerContractAvailabilityInput,
): PublicExpiredWrittenContractReceipt | null {
  if (entry.status !== "completed" || entry.gameSessionId !== input.gameSessionId || entry.playerId !== input.playerId) return null;
  if (!PUBLIC_KEY.test(contract.contractKey) || UUID_IN_TEXT.test(contract.contractKey) ||
    isStoryDecisionContract(contract.contractKey)) return null;
  const window = readExpiredPlayerContractWindow(contract, input);
  const submittedAt = contractInstant(entry.submittedAt);
  const completedAt = contractInstant(entry.completedAt);
  if (!window || !submittedAt || !completedAt || submittedAt > completedAt || completedAt > input.nowIso ||
    submittedAt < window.publishedAt || submittedAt >= window.expiresAt ||
    contract.expiresAt === null || entry.submittedAt === null || entry.completedAt === null ||
    !contractInstant(entry.updatedAt) ||
    (entry.rewardIssuedAt !== null && !contractInstant(entry.rewardIssuedAt))) return null;

  const evidencePayload = readWrittenEvidence(entry.evidencePayload, contract);
  if (!evidencePayload) return null;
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
    evidencePayload,
    resultPayload,
  };
}

function mayHaveWrittenEvidence(evidence: PlayerContractProgressRecord["evidencePayload"]): boolean {
  if (Object.hasOwn(evidence, "storyDecision")) return false;
  return Object.hasOwn(evidence, "answers")
    ? Array.isArray(evidence.answers) && evidence.answers.length > 0 && evidence.answers.length <= 10
    : typeof evidence.note === "string" && Boolean(evidence.note.trim());
}

function readWrittenEvidence(
  evidence: PlayerContractProgressRecord["evidencePayload"],
  contract: GameSessionContractRecord,
): PublicExpiredWrittenContractReceipt["evidencePayload"] | null {
  if (!mayHaveWrittenEvidence(evidence)) return null;
  const note = typeof evidence.note === "string" ? receiptText(evidence.note) : undefined;
  if (!Array.isArray(evidence.answers)) {
    const submissionUrl = safeSubmissionUrl(evidence.submissionUrl);
    return { note, ...(submissionUrl ? { submissionUrl } : {}) };
  }
  if (!activeContractChoiceQuestions(contract) || (Object.hasOwn(evidence, "note") && note === undefined)) return null;
  // A receipt is the stored choice capture. Current questions identify the
  // typed Staff owner but cannot replace wording in an existing submission.
  const answers = readRecordedContractChoiceAnswers(evidence.answers);
  if (!answers) return null;
  return { answers, ...(note === undefined ? {} : { note }) };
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
