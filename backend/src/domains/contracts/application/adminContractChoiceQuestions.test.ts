import { AdminMutationError, type AdminMutationRpcClient } from "../../../platform/supabase/adminMutation.ts";
import { normalizeContractCreate } from "../../../../supabase/functions/admin-api/mutationAdapters.ts";
import { staffContractChoiceQuestions } from "../contracts/contractChoiceQuestions.ts";
import { mutateAdminContract, normalizeAdminContractCreateInput } from "./adminContractMutation.ts";

const GAME = "00000000-0000-4000-8000-000000000001";
const STAFF = "00000000-0000-4000-8000-000000000002";
const DRAFT = { contractKey: "scientific-choices", title: "Class task", description: "Read the class notes.",
  instructions: "Compare the two readings.", visibility: "public", targetingPayload: { allPlayers: true } };
const CHOICES = [{ questionKey: "q1", prompt: "Which sample?", options: [{ optionKey: "a", label: "First" }, { optionKey: "b", label: "Second" }] }];

Deno.test("typed Staff questions are ordered and the separate mutation cannot silently drop them", async () => {
  const request = new Request("https://admin.invalid/contracts", { method: "POST", body: JSON.stringify({ ...DRAFT, choiceQuestions: CHOICES }),
    headers: { "content-type": "application/json" } });
  const body = await normalizeContractCreate(request, "typed-choices-proof");
  let rpcCalls = 0;
  const client: AdminMutationRpcClient = { rpc<T>(name: string, args: Record<string, unknown>) {
    rpcCalls++;
    equal(name, "admin_mutate_contract_choices_v1");
    const payload = args.p_contract_payload as Record<string, unknown>;
    equal(payload.choiceQuestions, CHOICES);
    equal((args.p_request_payload as { contract: unknown }).contract, payload);
    return Promise.resolve({ data: null as T | null, error: { message: "ADMIN_CONTRACT_CHOICE_QUESTIONS_LOCKED" } });
  } };
  try {
    await mutateAdminContract(client, { gameSessionId: GAME, staffUserId: STAFF,
      operation: "create", body, identity: { requestId: "typed-choices-proof", idempotencyKey: "typed-choices-proof" } });
    throw new Error("Expected the typed mutation to report the owner’s refusal");
  } catch (error) {
    if (!(error instanceof AdminMutationError)) throw error;
    equal([error.status, error.code], [409, "contract_choice_questions_locked"]);
  }
  equal(rpcCalls, 1);
  equal(normalizeAdminContractCreateInput(GAME, STAFF, { ...DRAFT, choiceQuestions: [] }).choiceQuestions, []);
  equal(Object.hasOwn(normalizeAdminContractCreateInput(GAME, STAFF, DRAFT), "choiceQuestions"), false);
  equal(staffContractChoiceQuestions({}), []);
  equal(staffContractChoiceQuestions({ materials: [{ type: "quiz" }] }), null);
});

Deno.test("typed questions reject duplicate selectors, invented scoring and unsupported completion modes", () => {
  const options = CHOICES[0].options;
  const list = [
    { choiceQuestions: null }, { choiceQuestions: [CHOICES[0], CHOICES[0]] }, { choiceQuestions: [{ ...CHOICES[0], options: [options[0]] }] },
    { choiceQuestions: [{ ...CHOICES[0], options: [options[0], options[0]] }] },
    { choiceQuestions: [{ ...CHOICES[0], prompt: `Read policy ${GAME}` }] },
    { choiceQuestions: [{ ...CHOICES[0], answerKey: "a" }] }, { choiceQuestions: [{ ...CHOICES[0], prompt: "X".repeat(321) }] },
    { choiceQuestions: CHOICES, completionMode: "attendance_scan" },
  ];
  for (const patch of list) {
    try {
      normalizeAdminContractCreateInput(GAME, STAFF, { ...DRAFT, ...patch });
      throw new Error("Expected invalid choice terms to be rejected");
    } catch (error) {
      if (!(error instanceof AdminMutationError)) throw error;
      equal([error.status, error.code], [400, "contract_choice_questions_invalid"]);
    }
  }
});

function equal(value: unknown, expected: unknown) {
  if (JSON.stringify(value) !== JSON.stringify(expected)) throw new Error(`Unexpected value ${JSON.stringify(value)}`);
}
