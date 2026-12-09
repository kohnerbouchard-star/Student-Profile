import "./playerMessagePolicyReadHttpCharacterization.test.ts";
import "../application/readPlayerMessagePolicy.test.ts";
import { handlePlayerMessageThreadLifecycleRequest } from "./playerMessageThreadLifecycleHttpHandler.ts";

const GAME = "00000000-0000-4000-8000-000000000001";
const SESSION = "00000000-0000-4000-8000-000000000011";
const PLAYER = "00000000-0000-4000-8000-000000000021";
const THREAD = `thr_${"a".repeat(32)}`;
const MESSAGE = `msg_${"b".repeat(32)}`;
const NOW = new Date("2026-07-21T03:00:00.000Z");

declare const Deno: { test(name: string, run: () => void | Promise<void>): void };

Deno.test("Player Messaging policy remains private and attachments disabled", async () => {
  const response = await handlePlayerMessageThreadLifecycleRequest(
    request("/players/me/messages/policy"),
    { kind: "policy" },
    dependencies({
      read_player_message_policy_v1: {
        playerThreadsEnabled: true,
        maxParticipants: 2,
        defaultRetentionDays: 365,
        attachmentsEnabled: false,
      },
    }),
  );
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("cache-control"), "private, no-store");
  assertEquals(response.headers.get("pragma"), "no-cache");
  const body = await response.json();
  assertEquals(body.data.policy.attachmentsEnabled, false);
  assertNoUuid(JSON.stringify(body));
});

Deno.test("Player thread creation preserves applied and replayed public results through the canonical header", async () => {
  for (const [outcome, expectedStatus] of [["applied", 201], ["replayed", 200]] as const) {
    const response = await handlePlayerMessageThreadLifecycleRequest(
      request("/players/me/messages/threads", {
        method: "POST",
        headers: {
          "idempotency-key": "message-thread:1",
          "x-request-id": "request-thread:1",
        },
        body: {
          recipientPlayerId: "PLAYER-002",
          title: "Trade coordination",
          body: "Can we coordinate after class?",
          idempotencyKey: "message-thread:1",
        },
      }),
      { kind: "createThread" },
      dependencies({
        create_player_message_thread_atomic_v1: [{
          create_outcome: outcome,
          thread_id: THREAD,
          message_id: MESSAGE,
          thread_title: "Trade coordination",
          recipient_reference: "PLAYER-002",
          created_at: NOW.toISOString(),
        }],
      }),
    );
    assertEquals(response.status, expectedStatus);
    const body = await response.json();
    assertEquals(body.data.outcome, outcome);
    assertEquals(body.data.threadId, THREAD);
    assertEquals(body.data.messageId, MESSAGE);
    assertNoUuid(JSON.stringify(body));
  }
});

Deno.test("Player thread creation retains legacy idempotency-header compatibility", async () => {
  const response = await handlePlayerMessageThreadLifecycleRequest(
    request("/players/me/messages/threads", {
      method: "POST",
      headers: {
        "x-idempotency-key": "message-thread:legacy",
        "x-request-id": "request-thread:legacy",
      },
      body: {
        recipientPlayerId: "PLAYER-002",
        title: "Legacy header",
        body: "Legacy compatibility remains bounded.",
        idempotencyKey: "message-thread:legacy",
      },
    }),
    { kind: "createThread" },
    dependencies({
      create_player_message_thread_atomic_v1: [{
        create_outcome: "applied",
        thread_id: THREAD,
        message_id: MESSAGE,
        thread_title: "Legacy header",
        recipient_reference: "PLAYER-002",
        created_at: NOW.toISOString(),
      }],
    }),
  );

  assertEquals(response.status, 201);
  assertEquals((await response.json()).data.outcome, "applied");
});

Deno.test("Player thread creation rejects UUID ownership injection, attachments, and unsafe payloads", async () => {
  for (const body of [
    {
      recipientPlayerId: PLAYER,
      title: "Invalid",
      body: "No UUID recipients.",
      idempotencyKey: "message-thread:2",
    },
    {
      recipientPlayerId: "PLAYER-002",
      title: "Invalid",
      body: "Hello",
      attachment: { name: "unsafe.exe" },
      idempotencyKey: "message-thread:3",
    },
    {
      recipientPlayerId: "PLAYER-002",
      title: "Invalid",
      body: "javascript:alert(1)",
      idempotencyKey: "message-thread:4",
    },
  ]) {
    const response = await handlePlayerMessageThreadLifecycleRequest(
      request("/players/me/messages/threads", { method: "POST", body }),
      { kind: "createThread" },
      dependencies({}),
    );
    assertEquals(response.status, 400);
    assertEquals((await response.json()).error.code, "invalid_player_message_request");
  }
});

Deno.test("Player thread creation preserves session expiry and hides cross-game recipient detail", async () => {
  const expired = await handlePlayerMessageThreadLifecycleRequest(
    request("/players/me/messages/policy", { token: null }),
    { kind: "policy" },
    dependencies({}),
  );
  assertEquals(expired.status, 401);
  assertEquals((await expired.json()).error.code, "missing_player_session");

  const denied = await handlePlayerMessageThreadLifecycleRequest(
    request("/players/me/messages/threads", {
      method: "POST",
      body: {
        recipientPlayerId: "OTHER-GAME-PLAYER",
        title: "Cross game",
        body: "This must fail closed.",
        idempotencyKey: "message-thread:5",
      },
    }),
    { kind: "createThread" },
    dependencies({}, {
      code: "P0001",
      message: "PLAYER_MESSAGE_RECIPIENT_NOT_FOUND",
    }),
  );
  assertEquals(denied.status, 404);
  const deniedBody = await denied.json();
  assertEquals(deniedBody.error.code, "player_message_recipient_not_found");
  assertEquals(JSON.stringify(deniedBody).includes("OTHER-GAME-PLAYER"), false);
});

// Capture the real HTTP-to-RPC boundary before and after the application extraction.
Deno.test("REF035 thread creation calls one scoped atomic command per applied/replayed request", async () => {
  for (const outcome of ["applied", "replayed"]) {
    const calls: unknown[] = [];
    const response = await handlePlayerMessageThreadLifecycleRequest(
      request("/players/me/messages/threads", { method: "POST", body: {
        recipientPlayerId: " PLAYER-002 ", title: " Title ", body: " Hello ", idempotencyKey: " key:35 ",
      } }), { kind: "createThread" }, dependencies({
        create_player_message_thread_atomic_v1: [{ create_outcome: outcome, thread_id: THREAD,
          message_id: MESSAGE, thread_title: "Title", recipient_reference: "PLAYER-002", created_at: NOW.toISOString() }],
      }, null, calls),
    );
    assertEquals(calls, [{ name: "create_player_message_thread_atomic_v1", args: {
      p_game_session_id: GAME, p_player_id: PLAYER, p_recipient_player_identifier: "PLAYER-002",
      p_title: "Title", p_initial_body: "Hello", p_idempotency_key: "key:35",
    } }]);
    assertEquals(response.status, outcome === "applied" ? 201 : 200);
    assertEquals(response.headers.get("cache-control"), "private, no-store");
    assertEquals(response.headers.get("vary"), "authorization, x-player-session-token");
  }
});

Deno.test("REF035 create errors retain safe status mapping without a second command", async () => {
  for (const [message, status, code] of [
    ["PLAYER_MESSAGE_RECIPIENT_NOT_FOUND", 404, "player_message_recipient_not_found"],
    ["SCOPE_FORBIDDEN", 404, "player_message_recipient_not_found"],
    ["IDEMPOTENCY_CONFLICT", 409, "player_message_idempotency_conflict"],
    ["GAME_NOT_ACTIVE", 409, "game_not_active"],
    ["THREADS_DISABLED", 423, "player_message_threads_disabled"],
    ["42883", 503, "player_messaging_schema_not_applied"],
    ["VALUE_INVALID", 400, "invalid_player_message_request"],
    ["private database detail", 500, "player_messaging_failed"],
  ] as const) {
    const calls: unknown[] = [];
    const response = await handlePlayerMessageThreadLifecycleRequest(
      request("/players/me/messages/threads", { method: "POST", body: {
        recipientPlayerId: "PLAYER-002", title: "Title", body: "Hello", idempotencyKey: "key:35",
      } }), { kind: "createThread" }, dependencies({}, { message }, calls),
    );
    assertEquals(calls.length, 1);
    assertEquals(response.status, status);
    assertEquals((await response.json()).error.code, code);
  }
});

Deno.test("REF035 invalid transport, session and parser branches execute no command", async () => {
  const body = { recipientPlayerId: "PLAYER-002", title: "Title", body: "Hello", idempotencyKey: "key:35" };
  const cases: { path: string; options: Parameters<typeof request>[1]; status: number }[] = [
    { path: "/players/me/messages/threads?game=other", options: { method: "POST", body }, status: 400 },
    { path: "/players/me/messages/threads", options: { method: "GET" }, status: 405 },
    { path: "/players/me/messages/threads", options: { method: "POST", body, headers: { "x-stock-market-runner-secret": "invalid" } }, status: 400 },
    { path: "/players/me/messages/threads", options: { method: "POST", body, token: null }, status: 401 },
    { path: "/players/me/messages/threads", options: { method: "POST", body, headers: { "idempotency-key": "conflict" } }, status: 400 },
    { path: "/players/me/messages/threads", options: { method: "POST", body: { ...body, recipientPlayerId: PLAYER } }, status: 400 },
  ];
  for (const test of cases) {
    const calls: unknown[] = [];
    const response = await handlePlayerMessageThreadLifecycleRequest(
      request(test.path, test.options), { kind: "createThread" }, dependencies({}, null, calls),
    );
    assertEquals(response.status, test.status);
    assertEquals(calls, []);
  }
});

function dependencies(
  responses: Record<string, unknown>,
  rpcError: { readonly code?: string; readonly message: string } | null = null,
  calls: unknown[] = [],
) {
  return {
    createServiceClient: () => ({
      rpc: (name: string, args: unknown) => {
        calls.push({ name, args });
        return Promise.resolve({
        data: Object.hasOwn(responses, name) ? responses[name] : null,
        error: rpcError,
      });
      },
    }) as never,
    readSupabaseEnv: () => ({
      ok: true as const,
      value: {
        supabaseUrl: "http://localhost:54321",
        supabaseAnonKey: "anon",
        supabaseServiceRoleKey: "service",
      },
    }),
    hashSessionToken: (token: string) => Promise.resolve(`hash:${token}`),
    resolvePlayerSession: () => Promise.resolve(activeResolution()),
    now: () => NOW,
  };
}

function activeResolution() {
  return {
    ok: true as const,
    session: {
      id: SESSION,
      game_session_id: GAME,
      player_id: PLAYER,
      status: "active",
      expires_at: "2026-07-22T00:00:00.000Z",
      revoked_at: null,
    },
    gameSession: {
      id: GAME,
      name: "Game",
      owner_staff_user_id: "00000000-0000-4000-8000-000000000031",
      status: "active",
    },
    player: {
      id: PLAYER,
      game_session_id: GAME,
      display_name: "Player One",
      roster_label: null,
      player_identifier: "PLAYER-001",
      status: "active",
    },
  };
}

function request(path: string, options: {
  readonly token?: string | null;
  readonly method?: string;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
} = {}): Request {
  const headers = new Headers(options.headers);
  if (options.token !== null) headers.set("x-player-session-token", options.token ?? "player-token");
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`https://example.test${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

function assertNoUuid(value: string): void {
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(value)) {
    throw new Error(`UUID leaked: ${value}`);
  }
}
function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Actual: ${JSON.stringify(actual)} Expected: ${JSON.stringify(expected)}`);
  }
}

Deno.test("Friend search uses the authenticated game and returns only safe public fields", async () => {
  const calls: unknown[] = [];
  const response = await handlePlayerMessageThreadLifecycleRequest(
    request("/players/me/messages/friends", { method: "POST", body: { operation: "search", prefix: "  Lee " } }),
    { kind: "friends" },
    dependencies({ read_player_message_friends_v1: { canRequest: true, people: [
      { playerId: "CLASS-02", name: "Lee", relationship: "none", revision: 0, internalId: PLAYER },
      { playerId: PLAYER, name: "Hidden", relationship: "none", revision: 0 },
    ] } }, null, calls),
  );
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("cache-control"), "private, no-store");
  assertEquals((await response.json()).data.people, [{ playerId: "CLASS-02", name: "Lee", relationship: "none", revision: 0 }]);
  assertEquals(calls, [{ name: "read_player_message_friends_v1", args: { p_game: GAME, p_actor: PLAYER, p_prefix: "Lee" } }]);
});

Deno.test("Friend actions retain scoped actor and observed relationship revision", async () => {
  for (const operation of ["request", "accept", "remove"]) {
    const calls: unknown[] = [];
    const response = await handlePlayerMessageThreadLifecycleRequest(
      request("/players/me/messages/friends", { method: "POST", body: { operation, recipientPlayerId: "CLASS-02", revision: 1 } }),
      { kind: "friends" }, dependencies({}, null, calls),
    );
    assertEquals(response.status, 200);
    assertEquals(calls, [{ name: "change_player_message_friend_v1", args: {
      p_game: GAME, p_actor: PLAYER, p_peer: "CLASS-02", p_action: operation, p_revision: 1,
    } }, { name: "read_player_message_friends_v1", args: { p_game: GAME, p_actor: PLAYER, p_prefix: null } }]);
  }
});

Deno.test("Friend operations reject missing sessions, roster enumeration and client scope fields", async () => {
  const attempts = [
    { body: { operation: "list" }, token: null, status: 401 },
    { body: { operation: "search", prefix: "" }, status: 400 },
    { body: { operation: "search", prefix: "A" }, status: 400 },
    { body: { operation: "search", prefix: "Lee", gameId: GAME }, status: 400 },
    { body: { operation: "accept", recipientPlayerId: PLAYER, revision: 1 }, status: 400 },
    { body: { operation: "remove", recipientPlayerId: "CLASS-02", revision: -1 }, status: 400 },
  ];
  for (const attempt of attempts) {
    const calls: unknown[] = [];
    const response = await handlePlayerMessageThreadLifecycleRequest(
      request("/players/me/messages/friends", { method: "POST", ...attempt }),
      { kind: "friends" }, dependencies({}, null, calls),
    );
    assertEquals(response.status, attempt.status);
    assertEquals(calls, []);
  }
});

Deno.test("Direct thread creation reports refusal when the database friendship gate denies it", async () => {
  const response = await handlePlayerMessageThreadLifecycleRequest(
    request("/players/me/messages/threads", { method: "POST", body: {
      recipientPlayerId: "CLASS-02", title: "Hello", body: "Checking in", idempotencyKey: "friend-gate:1",
    } }),
    { kind: "createThread" }, dependencies({}, { message: "PLAYER_MESSAGE_FRIENDSHIP_REQUIRED" }),
  );
  assertEquals(response.status, 403);
  assertEquals((await response.json()).error.code, "player_message_friendship_required");
});
