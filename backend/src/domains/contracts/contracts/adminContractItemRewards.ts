const STORE_KEY = /^[a-z0-9_-]{1,64}$/u;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const MAX_ITEMS = 20;
const MAX_QUANTITY = 2_147_483_647;

export interface StaffContractItemReward {
  readonly itemKey: string;
  readonly quantity: number;
}

export function isStaffContractRewardKey(value: unknown): value is string {
  return typeof value === "string" && STORE_KEY.test(value) && !UUID.test(value);
}

export function readStaffContractItemRewards(value: unknown): readonly StaffContractItemReward[] | null {
  if (!Array.isArray(value) || value.length > MAX_ITEMS) return null;
  const rewards: StaffContractItemReward[] = [];
  const keys = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || Object.keys(entry).length !== 2) return null;
    const { itemKey, quantity } = entry as Record<string, unknown>;
    if (!isStaffContractRewardKey(itemKey) || keys.has(itemKey) || !isPositiveQuantity(quantity)) return null;
    keys.add(itemKey);
    rewards.push({ itemKey, quantity });
  }
  return rewards;
}

export function readStoredStaffContractItemRewards(value: unknown): readonly { storeItemId: string; quantity: number }[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_ITEMS) return null;
  const stored: { storeItemId: string; quantity: number }[] = [];
  const unique = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const ids = [entry.storeItemId, entry.itemUuid, entry.id].filter((id) => id !== undefined && id !== null && id !== "");
    const [first] = ids;
    if (typeof first !== "string" || !UUID.test(first) ||
      ids.some((id) => typeof id !== "string" || id.toLowerCase() !== first.toLowerCase())) return null;
    const storeItemId = first.toLowerCase();
    const raw = entry.quantity;
    const quantity = typeof raw === "string" && /^[0-9]{1,10}$/u.test(raw) ? Number(raw) : raw;
    if (!isPositiveQuantity(quantity) || unique.has(storeItemId)) return null;
    unique.add(storeItemId);
    stored.push({ storeItemId, quantity });
  }
  return stored;
}

function isPositiveQuantity(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_QUANTITY;
}
