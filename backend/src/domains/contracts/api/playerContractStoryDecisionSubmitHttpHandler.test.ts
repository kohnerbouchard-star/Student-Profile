import { storyPresentation } from "./storyPresentationTestFixture.ts";
import { ContractRepositoryError } from "../contracts/contractRepositoryContracts.ts";
import { handlePlayerContractPublicSubmitRequest } from "./playerContractPublicSubmitHttpHandler.ts";
import type {
  ContractRepository,
  GameSessionContractRecord,
  PlayerContractProgressRecord,
} from "../contracts/contractRepositoryContracts.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const GAME_ID = "00000000-0000-4000-8000-000000000001";
const SESSION_ID = "00000000-0000-4000-8000-000000000011";
const PLAYER_ID = "00000000-0000-4000-8000-000000000021";
const CONTRACT_ID = "00000000-0000-4000-8000-000000000101";
const PROGRESS_ID = "00000000-0000-4000-8000-000000000201";
const CONTRACT_KEY = "contract.meridian.compare-financing-governance.v1";
const NOW = "2026-08-17T01:00:00.000Z";
const RATIONALE = "Shared governance is slower, but it preserves review rights when participating institutions disagree.";

Deno.test("Story decision submission commits deterministic evidence before roleplay rendering", async () => {
  const order: string[] = [];
  const captures: unknown[] = [];
  const repository = repositoryFor({
    onUpsert(input) {
      order.push("commit");
      captures.push(input);
    },
  });

  const response = await handlePlayerContractPublicSubmitRequest(
    storyRequest({ optionKey: "multilateral", rationale: RATIONALE }),
    { kind: "submit", contractKey: CONTRACT_KEY },
    dependencies(repository, {
      renderStoryRoleplay: async (_client, input) => {
        order.push("roleplay");
        assertEquals(input, {
          gameSessionId: GAME_ID,
          playerId: PLAYER_ID,
          contractKey: CONTRACT_KEY,
        });
        return {
          decisionKey: "meridian_model_recommendation",
          optionKey: "multilateral",
          characterKey: "character.eldoran.mera-dalen.v1",
          characterName: "Mera Dalen",
          dialogue: "Then you are choosing accountability over speed. What happens when delay starts costing households more than the coordination is worth?",
          generated: true,
        };
      },
    }),
  );
  const body = await response.json();

  assertEquals(response.status, 200);
  assertEquals(order, ["commit", "roleplay"]);
  assertEquals((captures[0] as { evidencePayload?: unknown }).evidencePayload, {
    storyDecision: { optionKey: "multilateral", rationale: RATIONALE },
  });
  assertEquals(body.progress.status, "submitted");
  assertEquals(body.storyRoleplay, {
    decisionKey: "meridian_model_recommendation",
    optionKey: "multilateral",
    characterKey: "character.eldoran.mera-dalen.v1",
    characterName: "Mera Dalen",
    dialogue: "Then you are choosing accountability over speed. What happens when delay starts costing households more than the coordination is worth?",
    generated: true,
  });

  const serialized = JSON.stringify(body);
  for (const privateUuid of [GAME_ID, SESSION_ID, PLAYER_ID, CONTRACT_ID, PROGRESS_ID]) {
    assert(!serialized.includes(privateUuid), `Story response must not expose private UUID ${privateUuid}.`);
  }
});

Deno.test("Story decision remains committed when optional roleplay rendering fails", async () => {
  let commits = 0;
  const repository = repositoryFor({ onUpsert: () => { commits += 1; } });
  const response = await handlePlayerContractPublicSubmitRequest(
    storyRequest({ optionKey: "hybrid", rationale: "A hybrid keeps multiple safeguards available, but I would let resilience win when a single failure could shut down the whole system." }),
    { kind: "submit", contractKey: CONTRACT_KEY },
    dependencies(repository, {
      renderStoryRoleplay: async () => {
        throw new Error("renderer unavailable");
      },
    }),
  );
  const body = await response.json();

  assertEquals(response.status, 200);
  assertEquals(commits, 1);
  assertEquals(body.progress.status, "submitted");
  assertEquals(Object.prototype.hasOwnProperty.call(body, "storyRoleplay"), false);
});

Deno.test("default Story roleplay reads the committed decision in player and game scope", async () => {
  const order: string[] = [];
  const filters: Array<[string, unknown]> = [];
  let selectedColumns = "";
  const query = {
    select(columns: string) {
      selectedColumns = columns;
      return query;
    },
    eq(column: string, value: unknown) {
      filters.push([column, value]);
      return query;
    },
    maybeSingle() {
      return Promise.resolve({ data: null, error: { message: "unavailable" } });
    },
  };
  const client = {
    from(table: string) {
      order.push(`read:${table}`);
      return query;
    },
  };
  let releaseWrite!: () => void;
  let markWriteStarted!: () => void;
  const writeGate = new Promise<void>((resolve) => { releaseWrite = resolve; });
  const writeStarted = new Promise<void>((resolve) => { markWriteStarted = resolve; });
  const repository = repositoryFor({
    onUpsert: async () => {
      order.push("write:started");
      markWriteStarted();
      await writeGate;
      order.push("write:completed");
    },
  });
  const pendingResponse = handlePlayerContractPublicSubmitRequest(
    storyRequest({ optionKey: "multilateral", rationale: RATIONALE }),
    { kind: "submit", contractKey: CONTRACT_KEY },
    { ...dependencies(repository), createServiceClient: () => client as never },
  );
  await writeStarted;
  let response: Response;
  try {
    assertEquals(order, ["write:started"]);
  } finally {
    releaseWrite();
    response = await pendingResponse;
  }
  const body = await response.json();

  assertEquals(response.status, 200);
  assertEquals(body.progress.status, "submitted");
  assertEquals(Object.prototype.hasOwnProperty.call(body, "storyRoleplay"), false);
  assertEquals(order, ["write:started", "write:completed", "read:player_story_decisions"]);
  assertEquals(selectedColumns, "decision_key,option_key,rationale,relationship_character_key,semantic_tags,dimensions,reviewed_presentation");
  assertEquals(filters, [
    ["game_session_id", GAME_ID],
    ["player_id", PLAYER_ID],
    ["contract_key", CONTRACT_KEY],
  ]);
  assert(!JSON.stringify(body).includes("unavailable"), "Internal query errors must not be exposed.");
});

Deno.test("Story decision validates semantic option shape and substantive rationale before commit", async () => {
  let commits = 0;
  let renders = 0;
  const repository = repositoryFor({ onUpsert: () => { commits += 1; } });
  const deps = dependencies(repository, {
    renderStoryRoleplay: async () => {
      renders += 1;
      return null;
    },
  });

  for (const evidence of [
    { storyDecision: { optionKey: "", rationale: RATIONALE } },
    { storyDecision: { optionKey: "Not Allowed Spaces", rationale: RATIONALE } },
    { storyDecision: { optionKey: "finance_first", rationale: "too short" } },
    { storyDecision: { optionKey: "finance_first", rationale: RATIONALE, presentationVersion: "opaque" } },
    {},
  ]) {
    const response = await handlePlayerContractPublicSubmitRequest(
      new Request(`https://example.test/players/me/contracts/${CONTRACT_KEY}/submit`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-player-session-token": "player-token",
        },
        body: JSON.stringify({ evidencePayload: evidence }),
      }),
      { kind: "submit", contractKey: CONTRACT_KEY },
      deps,
    );
    assertEquals(response.status, 400);
    assertEquals((await response.json()).error.code, "invalid_player_contract_submit_request");
  }

  assertEquals(commits, 0);
  assertEquals(renders, 0);
});

Deno.test("REF030 Story validation follows auth and availability but precedes progress lookup", async () => {
  let progressReads = 0, writes = 0;
  const repository = { ...repositoryFor({ onUpsert: () => { writes++; } }),
    getPlayerContractProgress: async () => { progressReads++; return progressRecord({ status: "completed" }); } };
  const invalid = () => storyRequest({ optionKey: "invalid option", rationale: "short" });
  const route = { kind: "submit" as const, contractKey: CONTRACT_KEY };
  const denied = await handlePlayerContractPublicSubmitRequest(invalid(), route, {
    ...dependencies(repository), resolvePlayerSession: async () => ({ ok: false as const, status: 401,
      error: { code: "invalid_player_session", message: "Invalid session", retryable: false } }),
  });
  assertEquals(denied.status, 401);
  for (const change of [{ gameSessionId: "other-game" }, { expiresAt: NOW }, { contractKey: "unrelated" }]) {
    const unavailable = { ...repository, listPlayerAvailableContracts: async () => [{ ...contractRecord(), ...change }] };
    const response = await handlePlayerContractPublicSubmitRequest(invalid(), route, dependencies(unavailable));
    assertEquals(response.status, 404); assertEquals((await response.json()).error.code, "contract_not_available");
  }
  const invalidEvidence = await handlePlayerContractPublicSubmitRequest(invalid(), route, dependencies(repository));
  assertEquals(invalidEvidence.status, 400);
  assertEquals((await invalidEvidence.json()).error.message, "Choose one of the available Story responses.");
  assertEquals(progressReads, 0); assertEquals(writes, 0);
});

Deno.test("REF030 only the two existing Story keys validate without normalizing stored payload", async () => {
  for (const key of [CONTRACT_KEY, "contract.meridian.belonging-long-term-status-decision.v1", "normal-contract"]) {
    const captured: unknown[] = [];
    let renders = 0;
    const repository = { ...repositoryFor({ onUpsert: input => { captured.push(input); } }),
      listPlayerAvailableContracts: async () => [{ ...contractRecord(), contractKey: key }] };
    const story = key !== "normal-contract";
    const raw = { optionKey: story ? "  multilateral  " : "not a Story option", rationale: story ? `  ${RATIONALE}  ` : "x" };
    const response = await handlePlayerContractPublicSubmitRequest(storyRequest(raw), { kind: "submit", contractKey: key },
      dependencies(repository, { renderStoryRoleplay: async () => { renders++; return null; } }));
    assertEquals(response.status, 200); assertEquals(captured.length, 1);
    assertEquals((captured[0] as { evidencePayload: unknown }).evidencePayload, { storyDecision: raw });
    assertEquals(renders, story ? 1 : 0);
  }
});

Deno.test("Story submission returns the stored immutable snapshot and keeps a successful commit through a read failure", async () => {
  const snapshot = storyPresentation();
  const request = () => storyRequest({ optionKey: "multilateral", rationale: RATIONALE, presentationVersion: snapshot.presentationVersion });
  const route = { kind: "submit" as const, contractKey: CONTRACT_KEY };
  const order: string[] = [];
  const repository = repositoryFor({ onUpsert: () => { order.push("committed"); } });
  const response = await handlePlayerContractPublicSubmitRequest(
    request(), route,
    dependencies({
      ...repository,
      listRecordedStoryPresentations: async (scope) => {
        order.push("record read");
        assertEquals(scope, { gameSessionId: GAME_ID, playerId: PLAYER_ID, contractIds: [CONTRACT_ID], progressIds: [PROGRESS_ID] });
        return [{ progressId: PROGRESS_ID, contractId: CONTRACT_ID, optionKey: "multilateral", presentation: snapshot }];
      },
    }, { renderStoryRoleplay: async () => null }),
  );
  assertEquals(response.status, 200);
  assertEquals(order, ["committed", "record read"]);
  const body = await response.json();
  assertEquals(body.progress.recordedStoryPresentation, snapshot);
  assertEquals(body.progress.evidencePayload.storyDecision.presentationVersion, snapshot.presentationVersion);
  assert(!JSON.stringify(body).includes(PROGRESS_ID), "Public response must omit progress IDs.");

  const successful = await handlePlayerContractPublicSubmitRequest(
    request(), route,
    dependencies({ ...repository, listRecordedStoryPresentations: async () => { throw new Error("read unavailable"); } }, {
      renderStoryRoleplay: async () => null,
    }),
  );
  assertEquals(successful.status, 200);
  assertEquals(order, ["committed", "record read", "committed"]);
  assertEquals((await successful.json()).progress.recordedStoryPresentation, undefined);
});

Deno.test("Story presentation conflict tailors recovery to whether the caller sent a version", async () => {
  let writes = 0;
  let renders = 0;
  let reads = 0;
  const repository = {
    ...repositoryFor(),
    upsertPlayerContractProgress: async () => {
      writes++;
      throw new ContractRepositoryError("story_presentation_changed", CONTRACT_ID, "player_contract_progress", "upsert");
    },
    listRecordedStoryPresentations: async () => { reads++; return []; },
  };
  const route = { kind: "submit" as const, contractKey: CONTRACT_KEY };
  const deps = dependencies(repository, { renderStoryRoleplay: async () => { renders++; return null; } });
  const choice = { optionKey: "multilateral", rationale: RATIONALE };
  for (const [input, message] of [
    [choice, "Refresh this page to review the Story before choosing."],
    [{ ...choice, presentationVersion: storyPresentation().presentationVersion }, "The Story has changed. Review it before choosing."],
  ] as const) {
    const response = await handlePlayerContractPublicSubmitRequest(storyRequest(input), route, deps);
    assertEquals(response.status, 409);
    assertEquals((await response.json()).error, { code: "story_presentation_changed", message, retryable: false });
  }

  const invalid = await handlePlayerContractPublicSubmitRequest(storyRequest({ ...choice, presentationVersion: null }), route, deps);
  assertEquals(invalid.status, 400);
  assertEquals((await invalid.json()).error.code, "invalid_player_contract_submit_request");
  assertEquals(writes, 2);
  assertEquals(renders, 0);
  assertEquals(reads, 0);
});

Deno.test("Story explanation revision without a version still sends the original choice to the existing writer", async () => {
  const previous = { optionKey: "multilateral", rationale: RATIONALE };
  const updated = { ...previous, rationale: `${RATIONALE} The longer review protects smaller institutions.` };
  const resultPayload = { feedback: "Explain whose interests the safeguards protect." };
  const writes: unknown[] = [];
  const repository = {
    ...repositoryFor({ onUpsert: (input) => { writes.push(input); } }),
    getPlayerContractProgress: async () => progressRecord({
      evidencePayload: { storyDecision: previous },
      resultPayload,
      submittedAt: "2026-08-17T00:30:00.000Z",
    }),
  };
  const response = await handlePlayerContractPublicSubmitRequest(
    storyRequest(updated),
    { kind: "submit", contractKey: CONTRACT_KEY },
    dependencies(repository, { renderStoryRoleplay: async () => null }),
  );
  assertEquals(response.status, 200);
  assertEquals(writes, [{
    gameSessionId: GAME_ID,
    contractId: CONTRACT_ID,
    playerId: PLAYER_ID,
    status: "submitted",
    evidencePayload: { storyDecision: updated },
    resultPayload,
    submittedAt: NOW,
  }]);
  assertEquals((await response.json()).progress.evidencePayload.storyDecision, updated);
});

function storyRequest(input: { readonly optionKey: string; readonly rationale: string; readonly presentationVersion?: string | null }): Request {
  return new Request(`https://example.test/players/me/contracts/${CONTRACT_KEY}/submit`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-player-session-token": "player-token",
    },
    body: JSON.stringify({
      evidencePayload: {
        storyDecision: input,
      },
    }),
  });
}

function dependencies(
  repository: ContractRepository,
  options: {
    readonly renderStoryRoleplay?: (
      client: never,
      input: { readonly gameSessionId: string; readonly playerId: string; readonly contractKey: string },
    ) => Promise<any>;
  } = {},
) {
  return {
    readSupabaseEnv: () => ({ ok: true as const, value: {} as never }),
    createServiceClient: () => ({} as never),
    hashSessionToken: async () => "hash",
    resolvePlayerCountryCode: async () => "ELDORAN",
    resolvePlayerSession: async () => ({
      ok: true as const,
      session: {
        id: SESSION_ID,
        game_session_id: GAME_ID,
        player_id: PLAYER_ID,
        status: "active",
        expires_at: "2026-08-18T00:00:00.000Z",
        revoked_at: null,
      },
      gameSession: { id: GAME_ID, name: "Game", status: "active" },
      player: {
        id: PLAYER_ID,
        display_name: "Player",
        roster_label: "A-1",
        status: "active",
      },
    }),
    createRepository: () => repository,
    renderStoryRoleplay: options.renderStoryRoleplay as never,
    now: () => NOW,
  };
}

function repositoryFor(options: { readonly onUpsert?: (input: unknown) => void | Promise<void> } = {}): ContractRepository {
  return {
    listPlayerAvailableContracts: async () => [contractRecord()],
    listGameSessionContracts: async () => [],
    getPlayerContractProgress: async () => progressRecord({ status: "in_progress" }),
    upsertPlayerContractProgress: async (input: any) => {
      await options.onUpsert?.(input);
      return progressRecord({
        status: input.status,
        evidencePayload: input.evidencePayload,
        resultPayload: input.resultPayload,
        submittedAt: input.submittedAt,
      });
    },
  } as unknown as ContractRepository;
}

function contractRecord(): GameSessionContractRecord {
  return {
    id: CONTRACT_ID,
    gameSessionId: GAME_ID,
    contractTemplateId: null,
    contractKey: CONTRACT_KEY,
    sourceType: "story",
    sourceId: null,
    createdByStaffId: null,
    title: "Compare Meridian Financing and Governance",
    description: "Choose a Meridian model recommendation.",
    instructions: "Select one model and explain the tradeoff.",
    category: "policy_analysis",
    status: "active",
    visibility: "public",
    targetingPayload: {},
    requirementsPayload: {},
    rewardPayload: { cashAmount: 300, currencyCode: "ECO" },
    completionMode: "manual_review",
    publishedAt: "2026-08-17T00:00:00.000Z",
    deadlineAt: null,
    expiresAt: null,
    metadata: { issuer: "Meridian Forum" },
    createdAt: "2026-08-17T00:00:00.000Z",
    updatedAt: NOW,
  };
}

function progressRecord(
  overrides: Partial<PlayerContractProgressRecord> = {},
): PlayerContractProgressRecord {
  return {
    id: PROGRESS_ID,
    gameSessionId: GAME_ID,
    contractId: CONTRACT_ID,
    playerId: PLAYER_ID,
    status: "in_progress",
    evidencePayload: {},
    resultPayload: {},
    submittedAt: null,
    completedAt: null,
    rewardIssuedAt: null,
    createdAt: "2026-08-17T00:00:00.000Z",
    updatedAt: NOW,
    ...overrides,
  };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Actual: ${JSON.stringify(actual)} Expected: ${JSON.stringify(expected)}`);
  }
}
