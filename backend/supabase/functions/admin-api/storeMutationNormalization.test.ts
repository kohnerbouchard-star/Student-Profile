import { normalizeContractRewards } from "./storeMutationNormalization.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("Contract item rewards preserve their Store reference and distinguish removal from omission", () => {
  const storeItemId = "11111111-1111-4111-8111-111111111111";
  const item = { storeItemId, name: "Acoustic Fiber", quantity: 2 };
  const [selected] = normalizeContractRewards({ rewardPayload: { items: [item] } }).items;
  assert(selected?.storeItemId === storeItemId && selected.name === item.name && selected.quantity === 2,
    "The selected Store reference, display name and quantity must survive.");
  const cleared = normalizeContractRewards({ rewardPayload: { items: [] } });
  assert(Array.isArray(cleared.items) && !cleared.items.length, "Explicit removal must preserve the empty array.");
  assert(!Object.hasOwn(normalizeContractRewards({ rewardPayload: {} }), "items"), "An untouched item reward must stay absent.");
});
