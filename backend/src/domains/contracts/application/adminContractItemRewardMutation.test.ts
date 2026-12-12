import { AdminMutationError, type AdminMutationRpcClient } from "../../../platform/supabase/adminMutation.ts";
import { normalizeContractCreate } from "../../../../supabase/functions/admin-api/mutationAdapters.ts";
import { mutateAdminContract } from "./adminContractMutation.ts";
import { readStoredStaffContractItemRewards } from "../contracts/adminContractItemRewards.ts";

function deepStrictEqual(value: unknown, expected: unknown) {
  if (JSON.stringify(value) !== JSON.stringify(expected)) throw new Error(`Unexpected value ${JSON.stringify(value)}`);
}

async function rejects(run: () => Promise<unknown>, expected: { status: number; code: string }) {
  try {
    await run();
  } catch (error) {
    if (error instanceof AdminMutationError && error.status === expected.status && error.code === expected.code) return;
    throw error;
  }
  throw new Error("Expected the Contract mutation to be rejected");
}

const GAME = "15000100-0000-4000-8000-000000000001";
const STAFF = "15000300-0000-4000-8000-000000000001";
const CONTRACT = "15000900-0000-4000-8000-000000000001";
const ITEM = "15000400-0000-4000-8000-000000000013";
const IDENTITY = { idempotencyKey: "admin.contracts.reward-proof", requestId: "reward-proof" };
const BODY = { contractKey: "written-reward", title: "Class assignment", description: "Review the lab", instructions: "Write a note", visibility: "public", targetingPayload: { allPlayers: true } };
const rewards = [{ itemKey: "workshop-sensor", quantity: 2 }, { itemKey: "battery", quantity: 2_147_483_647 }];

function request(body: Record<string, unknown>) {
  return new Request(`https://admin.invalid/games/${GAME}/contracts`, {
    method: "POST", body: JSON.stringify({ contract: { ...BODY, ...body } }), headers: { "content-type": "application/json" },
  });
}

Deno.test("Staff Contracts preserve ordered typed rewards through normalization and fingerprint", async () => {
  const input = await normalizeContractCreate(request({ rewardItems: rewards, rewardPayload: { cash: { amount: 3 } } }), IDENTITY.idempotencyKey);
  const clear = await normalizeContractCreate(request({ rewardItems: [] }), IDENTITY.idempotencyKey);
  const omitted = await normalizeContractCreate(request({}), IDENTITY.idempotencyKey);
  deepStrictEqual(input.rewardItems, rewards);
  deepStrictEqual(clear.rewardItems, []);
  deepStrictEqual(Object.hasOwn(omitted, "rewardItems"), false);
  for (const [body, expected] of [[input, rewards], [clear, []], [omitted, undefined]] as const) {
    const calls: unknown[][] = [];
    const client: AdminMutationRpcClient = { rpc<T>(name: string, args: Record<string, unknown>) {
      calls.push([name, args]);
      const payload = args.p_contract_payload as Record<string, unknown>;
      deepStrictEqual(payload.rewardItems, expected);
      deepStrictEqual((args.p_request_payload as { contract: unknown }).contract, payload);
      return Promise.resolve({ data: null as T | null, error: { message: "ADMIN_CONTRACT_ITEM_REWARD_UNAVAILABLE" } });
    } };
    await rejects(() => mutateAdminContract(client, { gameSessionId: GAME, staffUserId: STAFF,
      operation: "update", contractId: CONTRACT, body, identity: IDENTITY }), { status: 409, code: "contract_item_reward_unavailable" });
    deepStrictEqual(calls[0][0], expected === undefined ? "admin_mutate_contract_v1" : "admin_mutate_contract_reward_items_v1");
  }
});

Deno.test("invalid typed rewards never call the mutation owner", async () => {
  const client: AdminMutationRpcClient = { rpc() { throw Error("Must not call DB"); } };
  const values = [null, [rewards[0], rewards[0]], [{ itemKey: ITEM, quantity: 1 }], [{ itemKey: "battery", quantity: "2" }],
    [{ itemKey: "battery", quantity: 1.5 }], [{ itemKey: "battery", quantity: 0 }], [{ itemKey: "battery", quantity: 2147483648 }],
    [{ itemKey: "battery", quantity: 1, name: "Forged" }], Array.from({ length: 21 }, (_, i) => ({ itemKey: `item-${i}`, quantity: 1 }))];
  for (const rewardItems of values) {
    await rejects(() => mutateAdminContract(client, { gameSessionId: GAME, staffUserId: STAFF, operation: "create",
      body: { ...BODY, rewardItems }, identity: IDENTITY }), { status: 400, code: "contract_item_rewards_invalid" });
  }
  const conflict = await normalizeContractCreate(request({ rewardItems: rewards, rewardPayload: { items: [{ storeItemId: ITEM, quantity: 3 }] } }));
  await rejects(() => mutateAdminContract(client, { gameSessionId: GAME, staffUserId: STAFF, operation: "create",
    body: conflict, identity: IDENTITY }), { status: 400, code: "contract_item_rewards_invalid" });
});

Deno.test("stored reward projection preserves valid stored quantities and withholds unsupported identities", () => {
  deepStrictEqual(readStoredStaffContractItemRewards(undefined), []);
  deepStrictEqual(readStoredStaffContractItemRewards([{ itemUuid: ITEM, quantity: "2" }]), [{ storeItemId: ITEM, quantity: 2 }]);
  deepStrictEqual(readStoredStaffContractItemRewards([{ id: ITEM, quantity: 1 }, { storeItemId: ITEM, quantity: 1 }]), null);
  deepStrictEqual(readStoredStaffContractItemRewards([{ storeItemId: ITEM, id: CONTRACT, quantity: 1 }]), null);
  deepStrictEqual(readStoredStaffContractItemRewards([{ itemKey: "battery", quantity: 1 }]), null);
});
