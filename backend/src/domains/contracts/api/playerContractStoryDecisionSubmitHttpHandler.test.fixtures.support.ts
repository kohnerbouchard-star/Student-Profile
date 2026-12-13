import type {
  ContractRepository,
  GameSessionContractRecord,
  PlayerContractProgressRecord,
} from "../contracts/contractRepositoryContracts.ts";

export const GAME_ID = "00000000-0000-4000-8000-000000000001";
export const SESSION_ID = "00000000-0000-4000-8000-000000000011";
export const PLAYER_ID = "00000000-0000-4000-8000-000000000021";
export const CONTRACT_ID = "00000000-0000-4000-8000-000000000101";
export const PROGRESS_ID = "00000000-0000-4000-8000-000000000201";
export const CONTRACT_KEY = "contract.meridian.compare-financing-governance.v1";
export const NOW = "2026-08-17T01:00:00.000Z";
export const RATIONALE = "Shared governance is slower, but it preserves review rights when participating institutions disagree.";

export function storyEventContract(): GameSessionContractRecord {
  return { ...contractRecord(), sourceType: "story_event", sourceId: "00000000-0000-4000-8000-000000000301" };
}

export function storyRequest(
  input: { readonly optionKey: string; readonly rationale: string; readonly presentationVersion?: string | null },
  storyContractRef?: unknown,
): Request {
  return new Request(`https://example.test/players/me/contracts/${CONTRACT_KEY}/submit`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-player-session-token": "player-token",
    },
    body: JSON.stringify({
      storyContractRef,
      evidencePayload: {
        storyDecision: input,
      },
    }),
  });
}

export function dependencies(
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

export function repositoryFor(options: { readonly onUpsert?: (input: unknown) => void | Promise<void> } = {}): ContractRepository {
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

export function contractRecord(): GameSessionContractRecord {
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

export function progressRecord(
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

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Actual: ${JSON.stringify(actual)} Expected: ${JSON.stringify(expected)}`);
  }
}
