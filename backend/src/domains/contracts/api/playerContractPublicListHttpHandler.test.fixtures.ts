import type {
  ContractRepository,
  GameSessionContractRecord,
} from "../contracts/contractRepositoryContracts.ts";

export const GAME_ID = "00000000-0000-4000-8000-000000000001";
export const PLAYER_ID = "00000000-0000-4000-8000-000000000021";
export const SESSION_ID = "00000000-0000-4000-8000-000000000011";
export const CONTRACT_ID = "00000000-0000-4000-8000-000000000101";
export const NOW = "2026-07-19T00:00:00.000Z";

export function request(options: {
  readonly method?: string;
  readonly query?: string;
  readonly token?: string;
  readonly extraHeaders?: Readonly<Record<string, string>>;
} = {}): Request {
  const query = options.query ? `?${options.query}` : "";
  return new Request(`https://example.test/players/me/contracts${query}`, {
    method: options.method ?? "GET",
    headers: {
      ...(options.token === "" ? {} : {
        "x-player-session-token": options.token ?? "session-token",
      }),
      ...(options.extraHeaders ?? {}),
    },
  });
}

export function dependencies(
  repository: ContractRepository,
  options: { readonly sessionValid?: boolean } = {},
) {
  return {
    readSupabaseEnv: () => ({ ok: true as const, value: {
      supabaseUrl: "https://example.test",
      supabaseAnonKey: "fixture-publishable",
      supabaseServiceRoleKey: "fixture-secret-contract-receipt-key",
    } }),
    createServiceClient: () => ({} as never),
    hashSessionToken: async () => "hash",
    resolvePlayerSession: async () =>
      options.sessionValid === false
        ? {
          ok: false as const,
          status: 401,
          error: {
            code: "invalid_player_session",
            message: "Player session is invalid or expired.",
            retryable: false,
          },
        }
        : {
          ok: true as const,
          session: {
            id: SESSION_ID,
            game_session_id: GAME_ID,
            player_id: PLAYER_ID,
            status: "active",
            expires_at: "2026-07-20T00:00:00.000Z",
            revoked_at: null,
          },
          gameSession: {
            id: GAME_ID,
            name: "Econovaria",
            status: "active",
          },
          player: {
            id: PLAYER_ID,
            display_name: "Alex Rivera",
            roster_label: "A-1",
            status: "active",
          },
        },
    resolvePlayerCountryCode: async () => "ELD",
    createRepository: () => repository,
    now: () => NOW,
  };
}

export function contractRecord(): GameSessionContractRecord {
  return {
    id: CONTRACT_ID,
    gameSessionId: GAME_ID,
    contractTemplateId: null,
    contractKey: "arrival-orientation",
    sourceType: "staff",
    sourceId: null,
    createdByStaffId: null,
    title: "Arrival orientation",
    description: "Review the national economy.",
    instructions: "Submit a short response.",
    category: "Orientation",
    status: "active",
    visibility: "public",
    targetingPayload: { countryCodes: ["ELD"] },
    requirementsPayload: {
      items: [{ label: "Read the briefing", requirementId: CONTRACT_ID }],
      answerKey: "private-answer",
    },
    rewardPayload: { cashAmount: 25, currencyCode: "ECO" },
    completionMode: "manual_review",
    publishedAt: "2026-07-18T00:00:00.000Z",
    deadlineAt: "2026-07-21T00:00:00.000Z",
    expiresAt: "2026-07-22T00:00:00.000Z",
    metadata: { issuer: "Immigration Office" },
    createdAt: "2026-07-18T00:00:00.000Z",
    updatedAt: NOW,
  };
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function assertEquals(actual: unknown, expected: unknown): void {
  const actualJson = JSON.stringify(actual);
  const expectedJson = JSON.stringify(expected);
  if (actualJson !== expectedJson) {
    throw new Error(`Expected ${expectedJson}, received ${actualJson}.`);
  }
}
