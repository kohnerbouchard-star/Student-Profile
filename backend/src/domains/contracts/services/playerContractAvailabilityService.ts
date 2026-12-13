import { postgrestTimestampMicros } from "../../../platform/supabase/postgrestTimestamp.ts";
import type {
  ContractRepository,
  GameSessionContractRecord,
  ListPlayerAvailableContractsInput,
} from "../contracts/contractRepositoryContracts.ts";

export interface PlayerContractAvailabilityInput
  extends ListPlayerAvailableContractsInput {
  readonly nowIso: string;
}

export async function listPlayerContractsAvailableNow(
  repository: ContractRepository,
  input: PlayerContractAvailabilityInput,
): Promise<readonly GameSessionContractRecord[]> {
  const activeInput: ListPlayerAvailableContractsInput = {
    gameSessionId: input.gameSessionId,
    playerId: input.playerId,
    ...(input.contractKeys?.length ? { contractKeys: input.contractKeys } : {}),
    ...(input.countryCode ? { countryCode: input.countryCode } : {}),
    ...(input.rosterLabel ? { rosterLabel: input.rosterLabel } : {}),
  };
  const [activeContracts, scheduledContracts] = await Promise.all([
    repository.listPlayerAvailableContracts(activeInput),
    repository.listGameSessionContracts({
      gameSessionId: input.gameSessionId,
      statuses: ["scheduled"],
      ...(input.contractKeys?.length ? { contractKeys: input.contractKeys } : {}),
    }),
  ]);
  const contracts = new Map<string, GameSessionContractRecord>();

  for (const contract of [...activeContracts, ...scheduledContracts]) {
    if (!isContractAvailableNow(contract, input)) continue;
    contracts.set(contract.id, contract);
  }

  return [...contracts.values()].sort((left, right) => {
    const leftTime = Date.parse(left.publishedAt ?? left.createdAt);
    const rightTime = Date.parse(right.publishedAt ?? right.createdAt);
    return rightTime - leftTime;
  });
}

export function isContractAvailableNow(
  contract: GameSessionContractRecord,
  input: PlayerContractAvailabilityInput,
): boolean {
  const window = readPublishedContractWindow(contract, input);
  return window !== null && (window.expiresAt === null || window.expiresAt > window.now);
}

export function readExpiredPlayerContractWindow(
  contract: GameSessionContractRecord,
  input: PlayerContractAvailabilityInput,
): { readonly publishedAt: string; readonly expiresAt: string } | null {
  const window = readPublishedContractWindow(contract, input);
  return window?.expiresAt && window.expiresAt <= window.now
    ? { publishedAt: window.publishedAt, expiresAt: window.expiresAt }
    : null;
}

function isVisibleToPlayer(
  contract: GameSessionContractRecord,
  input: PlayerContractAvailabilityInput,
): boolean {
  if (contract.visibility === "public") return true;
  if (contract.visibility !== "targeted") return false;

  const targeting = contract.targetingPayload;
  if (stringArrayIncludes(targeting.playerIds, input.playerId)) return true;
  if (
    input.countryCode &&
    stringArrayIncludes(targeting.countryCodes, input.countryCode)
  ) {
    return true;
  }
  return Boolean(
    input.rosterLabel &&
      stringArrayIncludes(targeting.rosterLabels, input.rosterLabel),
  );
}

function readPublishedContractWindow(
  contract: GameSessionContractRecord,
  input: PlayerContractAvailabilityInput,
): { readonly publishedAt: string; readonly expiresAt: string | null; readonly now: string } | null {
  if (contract.gameSessionId !== input.gameSessionId ||
    (contract.status !== "active" && contract.status !== "scheduled") ||
    !isVisibleToPlayer(contract, input)) return null;

  const now = contractInstant(input.nowIso);
  const publishedAt = contractInstant(contract.publishedAt);
  const expiresAt = contractInstant(contract.expiresAt);
  if (!now || !publishedAt || publishedAt > now ||
    (contract.expiresAt !== null && expiresAt === null)) return null;
  return { now, publishedAt, expiresAt };
}

// Compare UTC microseconds while retaining the original timestamp in public receipts.
export function contractInstant(value: string | null): string | null {
  if (!value) return null;
  const time = Date.parse(value);
  const localDay = value.slice(0, 10);
  const localMidnight = Date.parse(`${localDay}T00:00:00Z`);
  if (!Number.isFinite(time) || !Number.isFinite(localMidnight) ||
    new Date(localMidnight).toISOString().slice(0, 10) !== localDay) return null;
  return postgrestTimestampMicros(value, new Date(time).toISOString()) ?? null;
}

function stringArrayIncludes(value: unknown, expected: string): boolean {
  const normalizedExpected = expected.trim().toUpperCase();
  return Array.isArray(value) && value.some((item) =>
    typeof item === "string" &&
    item.trim().toUpperCase() === normalizedExpected
  );
}
