import { storyPresentation } from "./storyPresentationTestFixture.ts";
import { handlePlayerContractPublicSubmitRequest } from "./playerContractPublicSubmitHttpHandler.ts";
import { storyContractReference } from "../../storylines/index.ts";
import {
  assert,
  assertEquals,
  CONTRACT_ID,
  CONTRACT_KEY,
  dependencies,
  GAME_ID,
  NOW,
  PLAYER_ID,
  PROGRESS_ID,
  progressRecord,
  RATIONALE,
  repositoryFor,
  storyEventContract,
  storyRequest,
} from "./playerContractStoryDecisionSubmitHttpHandler.test.fixtures.support.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

Deno.test("a scoped Story reference prevents submitting to a replacement with identical reviewed wording", async () => {
  const original = storyEventContract();
  const replacement = { ...original, id: "00000000-0000-4000-8000-000000000102" };
  const foreign = { ...replacement, gameSessionId: "00000000-0000-4000-8000-000000000002" };
  const oldReference = await storyContractReference(original);
  const newReference = await storyContractReference(replacement);
  const foreignReference = await storyContractReference(foreign);
  assert(oldReference && newReference && foreignReference, "The three fixtures must have actual Story references.");
  assert(oldReference !== newReference && newReference !== foreignReference, "A reference must bind the instance and class.");
  const choice = { optionKey: "multilateral", rationale: RATIONALE, presentationVersion: storyPresentation().presentationVersion };
  const route = { kind: "submit" as const, contractKey: CONTRACT_KEY };
  let progressReads = 0, writes = 0, renders = 0;
  const repository = {
    ...repositoryFor({ onUpsert: () => { writes++; } }),
    listPlayerAvailableContracts: async () => [replacement],
    getPlayerContractProgress: async () => { progressReads++; return progressRecord({ contractId: replacement.id }); },
  };
  const deps = dependencies(repository, { renderStoryRoleplay: async () => { renders++; return null; } });
  for (const reference of [oldReference, foreignReference]) {
    const response = await handlePlayerContractPublicSubmitRequest(storyRequest(choice, reference), route, deps);
    assertEquals(response.status, 409);
    assertEquals((await response.json()).error, {
      code: "story_contract_changed",
      message: "This Story Contract has changed. Refresh to review it before submitting again.",
      retryable: false,
    });
  }

  const unavailable = { ...repository, listPlayerAvailableContracts: async () => [foreign] };
  const denied = await handlePlayerContractPublicSubmitRequest(storyRequest(choice, foreignReference), route, dependencies(unavailable));
  assertEquals(denied.status, 404);
  assertEquals((await denied.json()).error.code, "contract_not_available");
  assertEquals([progressReads, writes, renders], [0, 0, 0]);
});

Deno.test("only a valid Story Contract reference reaches the bound submission path", async () => {
  const choice = { optionKey: "multilateral", rationale: RATIONALE };
  const contract = storyEventContract();
  const reference = await storyContractReference(contract);
  assert(reference, "Fixture must have an exact Story reference.");
  let progressReads = 0, writes = 0, sessionReads = 0;
  const normalKey = "normal-contract";
  const base = repositoryFor({ onUpsert: () => { writes++; } });
  const repository = {
    ...base,
    listPlayerAvailableContracts: async () => [{ ...contract, contractKey: normalKey }],
    getPlayerContractProgress: async () => { progressReads++; return progressRecord(); },
  };
  const deps = dependencies(repository);
  const guarded = { ...deps, resolvePlayerSession: () => { sessionReads++; return deps.resolvePlayerSession(); } };
  for (const invalid of [null, CONTRACT_ID, reference.toUpperCase(), [reference], reference + " "]) {
    const response = await handlePlayerContractPublicSubmitRequest(storyRequest(choice, invalid), { kind: "submit", contractKey: CONTRACT_KEY }, guarded);
    assertEquals(response.status, 400);
    assertEquals((await response.json()).error.code, "invalid_player_contract_submit_request");
  }
  assertEquals(sessionReads, 0);

  const normal = await handlePlayerContractPublicSubmitRequest(
    storyRequest(choice, reference), { kind: "submit", contractKey: normalKey }, guarded,
  );
  assertEquals(normal.status, 400);
  assertEquals((await normal.json()).error.code, "invalid_player_contract_submit_request");
  assertEquals([progressReads, writes], [0, 0]);
});

Deno.test("a matching Story reference is echoed without changing saved revision evidence and scopes optional roleplay", async () => {
  const contract = storyEventContract();
  const reference = await storyContractReference(contract);
  assert(reference, "Fixture must have an exact Story reference.");
  const snapshot = storyPresentation();
  const priorChoice = { optionKey: "multilateral", rationale: RATIONALE, presentationVersion: snapshot.presentationVersion };
  const choice = { ...priorChoice, rationale: RATIONALE + " The oversight should include smaller institutions." };
  const resultPayload = { feedback: "Explain whose interests the safeguards protect." };
  const order: string[] = [];
  const scopes: unknown[] = [];
  const writes: unknown[] = [];
  const base = repositoryFor({ onUpsert(input) { order.push("commit"); writes.push(input); } });
  const repository = {
    ...base,
    listPlayerAvailableContracts: async () => [contract],
    getPlayerContractProgress: async (scope: unknown) => {
      scopes.push(scope);
      return progressRecord({ evidencePayload: { storyDecision: priorChoice }, resultPayload, submittedAt: NOW });
    },
    listRecordedStoryPresentations: async (scope: unknown) => {
      order.push("record");
      assertEquals(scope, { gameSessionId: GAME_ID, playerId: PLAYER_ID, contractIds: [CONTRACT_ID], progressIds: [PROGRESS_ID] });
      return [{ progressId: PROGRESS_ID, contractId: CONTRACT_ID, optionKey: "multilateral", presentation: snapshot }];
    },
  };
  const filters: unknown[] = [];
  const query = {
    select() { return query; },
    eq(column: string, value: unknown) { filters.push([column, value]); return query; },
    maybeSingle() { return Promise.resolve({ data: null, error: null }); },
  };
  const client = { from(table: string) { order.push(table); return query; } };
  const response = await handlePlayerContractPublicSubmitRequest(
    storyRequest(choice, reference), { kind: "submit", contractKey: CONTRACT_KEY },
    { ...dependencies(repository), createServiceClient: () => client as never },
  );
  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.contract.storyContractRef, reference);
  assertEquals(body.progress.recordedStoryPresentation, snapshot);
  assertEquals(body.storyRoleplay, undefined);
  assertEquals(order, ["commit", "record", "player_story_decisions"]);
  assertEquals(scopes, [{ gameSessionId: GAME_ID, contractId: CONTRACT_ID, playerId: PLAYER_ID }]);
  assertEquals(writes, [{
    gameSessionId: GAME_ID, contractId: CONTRACT_ID, playerId: PLAYER_ID, status: "submitted",
    evidencePayload: { storyDecision: choice }, resultPayload, submittedAt: NOW,
  }]);
  assertEquals(filters, [
    ["game_session_id", GAME_ID], ["player_id", PLAYER_ID], ["contract_key", CONTRACT_KEY], ["contract_id", CONTRACT_ID],
  ]);
  assert(!JSON.stringify(body).includes(CONTRACT_ID), "The bound success must omit the private Contract ID.");
});
