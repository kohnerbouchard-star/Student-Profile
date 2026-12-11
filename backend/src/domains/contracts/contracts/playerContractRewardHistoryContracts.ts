export const PLAYER_CONTRACT_REWARD_HISTORY_LIMIT = 25;

export interface PublicPlayerContractRewardReceipt {
  readonly receiptRef: string;
  readonly contractKey: string;
  readonly contractTitle?: string;
  readonly quantity: number;
  readonly issuedAt: string;
}

export interface PublicPlayerContractRewardHistory {
  readonly ok: true;
  readonly coverage: "retained" | "bounded" | "unavailable";
  readonly receipts: readonly PublicPlayerContractRewardReceipt[];
}

export interface PlayerContractRewardHistoryScope {
  readonly gameId: string;
  readonly playerUuid: string;
  readonly storeItemKey: string;
}

const PRIVATE_ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/iu;

export function isContractRewardHistoryStoreKey(
  value: unknown,
): value is string {
  return typeof value === "string" &&
    /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(value) &&
    !PRIVATE_ID.test(value);
}

export function isPublicContractRewardHistoryKey(
  value: unknown,
): value is string {
  return typeof value === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u.test(value) &&
    !PRIVATE_ID.test(value);
}

export function publicContractRewardHistoryTitle(
  value: unknown,
): string | undefined {
  if (
    typeof value !== "string" || value.length > 240 || PRIVATE_ID.test(value)
  ) return undefined;
  return value.trim() || undefined;
}
