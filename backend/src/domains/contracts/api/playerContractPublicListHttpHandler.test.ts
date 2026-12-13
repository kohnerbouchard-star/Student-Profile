import { assert, assertEquals, CONTRACT_ID, contractRecord, dependencies, GAME_ID, NOW, PLAYER_ID, request, SESSION_ID } from "./playerContractPublicListHttpHandler.test.fixtures.ts";
import { REVIEWED_STORY_CONTRACT, storyPresentation } from "./storyPresentationTestFixture.ts";
import "./playerContractPublicListHttpHandler.test.expiredReceipts.cases.ts";
import { handlePlayerContractPublicListRequest } from "./playerContractPublicListHttpHandler.ts";
import { readPlayerContractPublicListRoutePath } from "./playerContractPublicListRoutePaths.ts";
import type {
  ContractRepository,
  GameSessionContractRecord,
  PlayerContractProgressRecord,
} from "../contracts/contractRepositoryContracts.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const STORY_EVENT_ID = "00000000-0000-4000-8000-000000000301";
const PROGRESS_ID = "00000000-0000-4000-8000-000000000201";

Deno.test("Player Contract public list route parser accepts only direct and Edge list paths", () => {
  assertEquals(readPlayerContractPublicListRoutePath("/players/me/contracts"), {
    kind: "contracts",
  });
  assertEquals(
    readPlayerContractPublicListRoutePath(
      "/functions/v1/classroom-api/players/me/contracts",
    ),
    { kind: "contracts" },
  );
  assertEquals(
    readPlayerContractPublicListRoutePath("/spoof/players/me/contracts"),
    null,
  );
  assertEquals(
    readPlayerContractPublicListRoutePath("/players/me/contracts/extra"),
    null,
  );
});

Deno.test("Player Contract public list derives scope from the authenticated session and returns no UUIDs", async () => {
  const listAvailableInputs: unknown[] = [];
  const listProgressInputs: unknown[] = [];
  const contract = contractRecord();
  const progress = progressRecord();
  const repository = {
    listPlayerAvailableContracts: async (input: unknown) => {
      listAvailableInputs.push(input);
      return [contract];
    },
    listGameSessionContracts: async () => [],
    listPlayerContractProgress: async (input: unknown) => {
      listProgressInputs.push(input);
      return [progress];
    },
  } as unknown as ContractRepository;

  const response = await handlePlayerContractPublicListRequest(
    request(),
    dependencies(repository),
  );
  const body = await response.json();
  const serialized = JSON.stringify(body);

  assertEquals(response.status, 200);
  assertEquals(body.ok, true);
  assertEquals(body.contracts[0].contractKey, "arrival-orientation");
  assertEquals(body.progress[0].contractKey, "arrival-orientation");
  assertEquals(listAvailableInputs[0], {
    gameSessionId: GAME_ID,
    playerId: PLAYER_ID,
    countryCode: "ELD",
    rosterLabel: "A-1",
  });
  assertEquals(listProgressInputs[0], {
    gameSessionId: GAME_ID,
    playerId: PLAYER_ID,
  });

  for (const privateValue of [
    GAME_ID,
    PLAYER_ID,
    SESSION_ID,
    CONTRACT_ID,
    PROGRESS_ID,
    "private-answer",
  ]) {
    assert(
      !serialized.includes(privateValue),
      `Player Contract public list must not expose ${privateValue}.`,
    );
  }
});

Deno.test("Player Contract list marks only an admitted scheduled publication as available", async () => {
  const active = contractRecord();
  const scheduled: GameSessionContractRecord = { ...active, id: "00000000-0000-4000-8000-000000000121",
    contractKey: "due-workshop", status: "scheduled", publishedAt: NOW,
    rewardPayload: { cash: { amount: 5.25, accountType: "checking", currencyCode: "ECO" } } };
  const future: GameSessionContractRecord = { ...scheduled, id: "00000000-0000-4000-8000-000000000122",
    contractKey: "later-workshop", publishedAt: new Date(Date.parse(NOW) + 1).toISOString() };
  const otherCountry: GameSessionContractRecord = { ...scheduled, id: "00000000-0000-4000-8000-000000000123",
    contractKey: "elsewhere-workshop", visibility: "targeted", targetingPayload: { countryCodes: ["OTHER"] } };
  const repository = {
    listPlayerAvailableContracts: async () => [active],
    listGameSessionContracts: async () => [scheduled, future, otherCountry],
    listPlayerContractProgress: async () => [],
  } as unknown as ContractRepository;

  const response = await handlePlayerContractPublicListRequest(request(), dependencies(repository));
  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.contracts.map(({ contractKey, status, publicationAvailable }: Record<string, unknown>) =>
    [contractKey, status, publicationAvailable]), [
    [scheduled.contractKey, "scheduled", true],
    [active.contractKey, "active", undefined],
  ]);
  assertEquals(body.contracts[0].cashRewardCurrencyMode, "player_country");
  assertEquals(body.contracts[0].rewardPayload, scheduled.rewardPayload);
  assertEquals(body.contracts[1].cashRewardCurrencyMode, undefined);
});

Deno.test("Player Contract list resolves only exact current listed reward items in one class-scoped batch", async () => {
  const [store, genericId, malformed, foreign, hidden, otherContractItem, reservedKey] = Array.from({ length: 7 }, (_, index) =>
    `00000000-0000-4000-8000-00000000070${index}`);
  const canonicalId = "00000000-0000-4000-8000-000000000800";
  const foreignGame = "00000000-0000-4000-8000-000000000002";
  const base = contractRecord();
  const contract: GameSessionContractRecord = {
    ...base,
    requirementsPayload: { requiredItemIds: [otherContractItem] },
    rewardPayload: { items: [
      { storeItemId: store, quantity: 1 },
      { itemUuid: store, quantity: "2" },
      { id: genericId, quantity: 1 },
      { storeItemId: malformed, quantity: 1 },
      { storeItemId: foreign, quantity: 1 },
      { storeItemId: hidden, quantity: 1 },
      { storeItemId: reservedKey, quantity: 1 },
      { storeItemId: genericId, itemUuid: otherContractItem, quantity: 1 },
      { itemId: otherContractItem, itemKey: "unverified-key", quantity: 1 },
      { storeItemId: otherContractItem, quantity: 0 },
    ] },
  };
  const protectedContract = { ...base, id: "00000000-0000-4000-8000-000000000102",
    contractKey: "hidden-brief", visibility: "hidden", rewardPayload: { items: [{ id: otherContractItem, quantity: 1 }] } };
  const unrelated = { ...protectedContract, gameSessionId: foreignGame, visibility: "public" };
  const publicCash = { ...base, id: "00000000-0000-4000-8000-000000000103", contractKey: "cash-only" };
  const repository = {
    listPlayerAvailableContracts: async () => [contract, protectedContract, unrelated, publicCash],
    listGameSessionContracts: async () => [],
    listPlayerContractProgress: async () => [progressRecord()],
  } as unknown as ContractRepository;
  function row(id: string, alias: string, canonical: string) {
    return { id, game_session_id: GAME_ID, item_key: alias, name: `Store name for ${alias}`, status: "active", visibility: "visible", game_item_id: canonicalId,
      game_item: { id: canonicalId, game_session_id: GAME_ID, canonical_key: canonical, status: "active" } };
  }
  const query: unknown[] = [];
  const data = [row(store, "trade-permit", "standard-permit"), row(genericId, "trade-license", "advanced-license"),
    { ...row(malformed, "wrong-mapping", "mismatched"), game_item_id: otherContractItem },
    { ...row(foreign, "foreign-listing", "foreign-canonical"), game_session_id: foreignGame },
    { ...row(hidden, "hidden-listing", "hidden-canonical"), visibility: "hidden" },
    row(reservedKey, canonicalId, "uuid-key"), row(otherContractItem, "unexpected-listing", "unexpected-canonical")];
  const client = { from: (table: string) => {
    if (table === "game_session_contracts") throw new Error("Fixture has no typed requirement column.");
    query.push(table);
    return { select: (fields: string) => {
      query.push(fields);
      const where = {
        eq(column: string, value: string) { query.push([column, value]); return where; },
        in(column: string, values: unknown) { query.push([column, values]); return Promise.resolve({ data, error: null }); },
      };
      return where;
    } };
  } };
  const response = await handlePlayerContractPublicListRequest(request(), {
    ...dependencies(repository), createServiceClient: () => client as never,
  });
  const body = await response.json();
  assertEquals(response.status, 200);
  assertEquals(body.contracts.map(({ contractKey, itemReferences }: Record<string, unknown>) => [contractKey, itemReferences]), [
    [base.contractKey, [
      { relationship: "listed_reward", canonicalItemKey: "standard-permit", storeItemKey: "trade-permit" },
      { relationship: "listed_reward", canonicalItemKey: "advanced-license", storeItemKey: "trade-license" },
    ]],
    [publicCash.contractKey, []],
  ]);
  assertEquals(query.slice(2), [["game_session_id", GAME_ID], ["status", "active"], ["visibility", "visible"],
    ["game_item.game_session_id", GAME_ID], ["game_item.status", "active"],
    ["id", [store, genericId, malformed, foreign, hidden, reservedKey]]]);
  assertEquals(body.contracts[0].rewardPayload.items.map(({ name, quantity }: Record<string, unknown>) => [name, quantity]), [
    ["Store name for trade-permit", 1], ["Store name for trade-permit", "2"], ["Store name for trade-license", 1],
    [undefined, 1], [undefined, 1], [undefined, 1], [undefined, 1], [undefined, 1], [undefined, 1], [undefined, 0],
  ]);
  assertEquals(query[0], "store_items");
  assertEquals(body.contracts[0].itemRequirementCoverage, "unavailable");
  assert(String(query[1]).includes("game_items!store_items_game_item_scope_fk!inner"), "Use the exact Store-to-item foreign key.");
  assertEquals(body.progress[0].rewardIssuedAt, null);
  for (const value of [store, genericId, canonicalId, foreignGame, otherContractItem, "foreign-canonical", "foreign-listing", "hidden-listing", "wrong-mapping"]) {
    assert(!JSON.stringify(body).includes(value), `Contract item lookup must not expose ${value}.`);
  }
});

Deno.test("Item lookup errors and oversized references omit typed links while Contracts remains readable", async () => {
  const items = Array.from({ length: 101 }, (_, index) => ({ quantity: 1,
    storeItemId: `00000000-0000-4000-8000-${String(900 + index).padStart(12, "0")}` }));
  for (const bounded of [true, false]) {
    let reads = 0;
    const contract = { ...contractRecord(), rewardPayload: { items: bounded ? items.slice(0, 1) : items } };
    const repository = {
      listPlayerAvailableContracts: async () => [contract],
      listGameSessionContracts: async () => [],
      listPlayerContractProgress: async () => [],
    } as unknown as ContractRepository;
    const response = await handlePlayerContractPublicListRequest(request(), {
      ...dependencies(repository),
      createServiceClient: () => ({ from(table: string) { if (table === "store_items") reads++; throw new Error("fixture lookup failed"); } }) as never,
    });
    assertEquals(response.status, 200);
    const body = await response.json();
    assertEquals(body.contracts[0].contractKey, contract.contractKey);
    assertEquals(Object.hasOwn(body.contracts[0], "itemReferences"), false);
    assertEquals(reads, bounded ? 1 : 0);
  }
});

Deno.test("Player Contract list separates the current Story and its privately scoped recorded presentation", async () => {
  const current = storyPresentation("b", "Newly authored shared governance");
  const recorded = storyPresentation();
  const gameIdOther = "00000000-0000-4000-8000-000000000002";
  const otherPlayer = "00000000-0000-4000-8000-000000000022";
  const otherProgressId = "00000000-0000-4000-8000-000000000202";
  const inputs: unknown[] = [];
  const progress = { ...progressRecord(), evidencePayload: { storyDecision: {
    optionKey: "multilateral", rationale: "Give each class member a clear and fair way to participate.",
  } } };
  const contract = {
    ...contractRecord(), contractKey: REVIEWED_STORY_CONTRACT, sourceType: "story_event", sourceId: STORY_EVENT_ID,
  };
  const repository = {
    listPlayerAvailableContracts: async () => [contract],
    listGameSessionContracts: async () => [],
    listPlayerContractProgress: async () => [
      progress,
      { ...progress, id: otherProgressId, gameSessionId: gameIdOther, playerId: otherPlayer },
    ],
    listCurrentStoryPresentations: async (keys: unknown) => {
      inputs.push(keys);
      return [{ contractKey: REVIEWED_STORY_CONTRACT, presentation: { ...current, mechanicalOptions: "private" } }];
    },
    listRecordedStoryPresentations: async (scope: unknown) => {
      inputs.push(scope);
      return [{ progressId: PROGRESS_ID, contractId: CONTRACT_ID, optionKey: "multilateral", presentation: recorded }];
    },
  } as unknown as ContractRepository;

  const response = await handlePlayerContractPublicListRequest(request(), dependencies(repository));
  const body = await response.json();
  assertEquals(response.status, 200);
  assertEquals(inputs, [
    [REVIEWED_STORY_CONTRACT],
    { gameSessionId: GAME_ID, playerId: PLAYER_ID, contractIds: [CONTRACT_ID], progressIds: [PROGRESS_ID] },
  ]);
  assertEquals(body.contracts[0].storyPresentation, current);
  assertEquals(body.contracts[0].storyContractRef, "scl_cfcfc334f57ccbfd287de1738b57c4400e1f763df7d2c88b6ad97578720536c0");
  assert(!JSON.stringify(body).includes(STORY_EVENT_ID), "Story event IDs stay within the scoped read.");
  assertEquals(body.progress.length, 1);
  assertEquals(body.progress[0].recordedStoryPresentation, recorded);

  const releaseOwned = { ...repository, listPlayerAvailableContracts: async () => [{ ...contract, sourceType: "system" }] };
  const released = await handlePlayerContractPublicListRequest(request(), dependencies(releaseOwned));
  assertEquals((await released.json()).contracts[0].storyContractRef, undefined);
  const wrongRecord = { ...repository, listRecordedStoryPresentations: async () => [{
    progressId: PROGRESS_ID, contractId: CONTRACT_ID, optionKey: "finance_first", presentation: recorded,
  }] };
  const ignored = await handlePlayerContractPublicListRequest(request(), dependencies(wrongRecord));
  assertEquals((await ignored.json()).progress[0].recordedStoryPresentation, undefined);
});

Deno.test("Player Contract list keeps ordinary work and an independent Story read during auxiliary failures", async () => {
  const ordinaryId = "00000000-0000-4000-8000-000000000012";
  const reason = "Give each class member a clear and fair way to participate.";
  const storyProgress = { ...progressRecord(), status: "in_progress", evidencePayload: {
    storyDecision: { optionKey: "multilateral", rationale: reason },
  } };
  const ordinary = { ...contractRecord(), id: ordinaryId };
  const story = { ...contractRecord(), contractKey: REVIEWED_STORY_CONTRACT };
  const current = storyPresentation("b", "Current shared governance");
  const recorded = storyPresentation();
  for (const failingRead of ["current", "recorded"]) {
    const repository = {
      listPlayerAvailableContracts: async () => [ordinary, story],
      listGameSessionContracts: async () => [],
      listPlayerContractProgress: async () => [storyProgress, { ...progressRecord(), contractId: ordinaryId }],
      listCurrentStoryPresentations: async () => {
        if (failingRead === "current") throw new Error("Private current projection diagnostic");
        return [{ contractKey: REVIEWED_STORY_CONTRACT, presentation: current }];
      },
      listRecordedStoryPresentations: async () => {
        if (failingRead === "recorded") throw new Error("Private recorded projection diagnostic");
        return [{ progressId: PROGRESS_ID, contractId: CONTRACT_ID, optionKey: "multilateral", presentation: recorded }];
      },
    } as unknown as ContractRepository;
    const response = await handlePlayerContractPublicListRequest(request(), dependencies(repository));
    const body = await response.json();
    assertEquals(response.status, 200);
    assertEquals(body.contracts.map((row: { contractKey: string }) => row.contractKey), [ordinary.contractKey, story.contractKey]);
    assertEquals(body.contracts[1].storyPresentation, failingRead === "current" ? undefined : current);
    assertEquals(body.progress[0].status, "in_progress");
    assertEquals(body.progress[0].evidencePayload.storyDecision.rationale, reason);
    assertEquals(body.progress[0].recordedStoryPresentation, failingRead === "recorded" ? null : recorded);
    assertEquals(body.progress[1].recordedStoryPresentation, undefined);
    assert(!JSON.stringify(body).includes("Private"), "Projection diagnostics should stay private");
  }
});

Deno.test("Player Contract public list rejects browser-owned scope and invalid sessions", async () => {
  const repository = {
    listPlayerAvailableContracts: async () => [contractRecord()],
    listGameSessionContracts: async () => [],
    listPlayerContractProgress: async () => [progressRecord()],
  } as unknown as ContractRepository;

  for (const scopedRequest of [
    request({ query: `gameSessionId=${GAME_ID}` }),
    request({ extraHeaders: { "x-game-session-id": GAME_ID } }),
    request({ extraHeaders: { "x-player-id": PLAYER_ID } }),
    request({ extraHeaders: { "x-player-session-id": SESSION_ID } }),
  ]) {
    const response = await handlePlayerContractPublicListRequest(
      scopedRequest,
      dependencies(repository),
    );
    await assertError(response, 400, "invalid_player_contract_list_request");
  }

  const missing = await handlePlayerContractPublicListRequest(
    request({ token: "" }),
    dependencies(repository),
  );
  await assertError(missing, 401, "invalid_player_session");

  const invalid = await handlePlayerContractPublicListRequest(
    request(),
    dependencies(repository, { sessionValid: false }),
  );
  await assertError(invalid, 401, "invalid_player_session");

  const wrongMethod = await handlePlayerContractPublicListRequest(
    request({ method: "POST" }),
    dependencies(repository),
  );
  await assertError(wrongMethod, 405, "method_not_allowed");
});

function progressRecord(): PlayerContractProgressRecord {
  return {
    id: PROGRESS_ID,
    gameSessionId: GAME_ID,
    contractId: CONTRACT_ID,
    playerId: PLAYER_ID,
    status: "submitted",
    evidencePayload: { note: "Completed response", playerId: PLAYER_ID },
    resultPayload: { feedback: "Add one comparison.", correctAnswer: "private-answer" },
    submittedAt: NOW,
    completedAt: null,
    rewardIssuedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

async function assertError(
  response: Response,
  status: number,
  code: string,
): Promise<void> {
  const body = await response.json();
  assertEquals(response.status, status);
  assertEquals(body.error?.code, code);
}
