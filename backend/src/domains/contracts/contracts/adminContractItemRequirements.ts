const ITEM_KEY = /^itm_[0-9a-f]{32}$/u;
const MAX_REQUIREMENTS = 20;
const MAX_QUANTITY = 2_147_483_647;

export interface StaffContractItemRequirement {
  readonly itemKey: string;
  readonly quantity: number;
}

export function readStaffContractItemRequirements(
  value: unknown,
): readonly StaffContractItemRequirement[] | null {
  if (!Array.isArray(value) || value.length > MAX_REQUIREMENTS) return null;
  const requirements: StaffContractItemRequirement[] = [];
  const keys = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || Object.keys(entry).length !== 2) {
      return null;
    }
    const { itemKey, quantity } = entry as Record<string, unknown>;
    if (
      typeof itemKey !== "string" || !ITEM_KEY.test(itemKey) || keys.has(itemKey) ||
      typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY
    ) return null;
    keys.add(itemKey);
    requirements.push({ itemKey, quantity });
  }
  return requirements.sort((left, right) => left.itemKey.localeCompare(right.itemKey));
}
