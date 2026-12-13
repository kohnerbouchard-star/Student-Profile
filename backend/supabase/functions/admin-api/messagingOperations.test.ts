import { handleMessagingOperation } from "./messagingOperations.ts";

const GAME = "00000000-0000-4000-8000-000000000001";
const STAFF = "00000000-0000-4000-8000-000000000002";
const THREAD = `thr_${"a".repeat(32)}`;
const MESSAGE = `msg_${"b".repeat(32)}`;
const ACTION = `mda_${"c".repeat(32)}`;
const NOW = "2026-07-21T04:00:00.000Z";

declare const Deno: { test(name: string, run: () => void | Promise<void>): void };

Deno.test("Admin Messaging reads UUID-private threads with bounded pagination", async () => {
  const service = new FakeService({ threads: [thread()], returned: 1 });
  const result = await operation(service, { method: "GET" });
  assertEquals(result.status, 200);
  assertEquals(service.calls[0], {
    name: "read_admin_message_threads_v1",
    args: {
      p_game_session_id: GAME,
      p_staff_user_id: STAFF,
      p_status: null,
      p_limit: 26,
      p_offset: 0,
    },
  });
  assertNoUuid(JSON.stringify(result.body));
});

Deno.test("Admin Messaging search passes literal text, status and matching page offset to the database", async () => {
  const query = "시장 %_ price";
  const matches = ["a", "b", "c"].map(value => ({
    ...thread(), id: `thr_${value.repeat(32)}`, status: "disabled",
    messages: [{ ...thread().messages[0], hidden: true, hiddenReason: "Classroom review." }],
  }));
  const service = new FakeService({ threads: matches, returned: 3 });
  const result = await operation(service, { query: new URLSearchParams({
    q: query, status: "disabled", limit: "2", offset: "4",
  }).toString() });
  assertEquals(result.status, 200);
  assertEquals(service.calls, [{
    name: "read_admin_message_threads_v2",
    args: { p_game_session_id: GAME, p_staff_user_id: STAFF, p_status: "disabled", p_limit: 3, p_offset: 4, p_query: query },
  }]);
  const { data } = result.body as { data: Record<string, unknown> };
  assertEquals(data.pagination, { limit: 2, offset: 4, returned: 2, hasMore: true });
  assertEquals(data.summary, { returned: 2, active: 0, disabled: 2, closed: 0 });
  assertEquals(data.filters, { status: "disabled", query });
  assertEquals((data.threads as typeof matches).map(({ id, messages }) => [id, messages[0].hidden]),
    matches.slice(0, 2).map(({ id }) => [id, true]));
  assertNoUuid(JSON.stringify(result.body));
});

Deno.test("Admin Messaging search preserves denial and reports a missing database search owner", async () => {
  for (const [error, status, code] of [
    [{ message: "ADMIN_MESSAGES_SCOPE_FORBIDDEN" }, 404, "message_thread_not_found"],
    [{ message: "Could not find the function in the schema cache", code: "PGRST202" }, 503, "messaging_schema_not_applied"],
  ] as const) {
    const service = new FakeService(null, error);
    const result = await operation(service, { query: "q=workshop" });
    assertEquals(result.status, status);
    assertEquals((result.body as { code: string }).code, code);
    assertEquals(service.calls.map(({ name }) => name), ["read_admin_message_threads_v2"]);
  }
});

Deno.test("Admin Messaging search returns only validated public message context", async () => {
  const older = `msg_${"c".repeat(32)}`;
  for (const [match, expected] of [
    [undefined, 200],
    [{ messageId: MESSAGE, before: null }, 200],
    [{ messageId: older, before: MESSAGE }, 200],
    [{ messageId: older, before: null }, 500],
    [{ messageId: MESSAGE, before: older }, 500],
    [{ messageId: older, before: older }, 500],
  ] as const) {
    const service = new FakeService({ threads: [{ ...thread(), messageMatch: match }] });
    const result = await operation(service, { query: "q=retained" });
    assertEquals(result.status, expected);
    if (result.status === 200) {
      const { data } = result.body as { data: { threads: Record<string, unknown>[] } };
      assertEquals(data.threads[0].messageMatch, match);
      assertEquals(Object.hasOwn(data.threads[0], "messageMatch"), match !== undefined);
      assertNoUuid(JSON.stringify(result.body));
    }
  }
});

Deno.test("Admin Messaging reads an exact bounded older page in chronological order", async () => {
  const older = (char: string) => ({ ...thread().messages[0], id: `msg_${char.repeat(32)}`, hidden: true, hiddenReason: "Stored review" });
  const rows = [older("d"), older("c"), older("a")];
  const service = new FakeService({ threadId: THREAD, messages: rows });
  const result = await operation(service, { suffix: `/messages/threads/${THREAD}/messages`, query: `before=${MESSAGE}&limit=2` });
  assertEquals(result.status, 200);
  assertEquals(service.calls, [{
    name: "read_staff_message_history_v1",
    args: {
      p_game_session_id: GAME, p_staff_user_id: STAFF, p_thread_public_id: THREAD,
      p_before_public_message_id: MESSAGE, p_limit: 3,
    },
  }]);
  assertEquals(result.body, { data: { threadId: THREAD, messages: [rows[1], rows[0]], nextBefore: rows[1].id } });
  assertNoUuid(JSON.stringify(result.body));
});

Deno.test("Admin Messaging history rejects mixed selectors and keeps missing cursors private", async () => {
  const suffix = `/messages/threads/${THREAD}/messages`;
  for (const query of [undefined, "before=invalid", `before=${MESSAGE}&before=${MESSAGE}`, `before=${MESSAGE}&q=trade`, `before=${MESSAGE}&limit=51`]) {
    const service = new FakeService(null);
    assertEquals((await operation(service, { suffix, query })).status, 400);
    assertEquals(service.calls, []);
  }
  for (const [message, code] of [
    ["ADMIN_MESSAGES_SCOPE_FORBIDDEN", "game_not_found"],
    ["ADMIN_MESSAGE_THREAD_NOT_FOUND", "message_thread_not_found"],
    ["ADMIN_MESSAGE_NOT_FOUND", "message_thread_not_found"],
  ]) {
    const result = await operation(new FakeService(null, { message }), { suffix, query: `before=${MESSAGE}` });
    assertEquals(result.status, 404);
    assertEquals((result.body as { code: string }).code, code);
    assertNoUuid(JSON.stringify(result.body));
  }
  const mismatched = await operation(new FakeService({ threadId: `thr_${"c".repeat(32)}`, messages: [] }),
    { suffix, query: `before=${MESSAGE}` });
  assertEquals(mismatched.status, 500);
  const empty = await operation(new FakeService({ threadId: THREAD, messages: [] }), { suffix, query: `before=${MESSAGE}` });
  assertEquals(empty.body, { data: { threadId: THREAD, messages: [], nextBefore: null } });
});

Deno.test("Admin Messaging creates typed Contract threads with public Player IDs", async () => {
  const service = new FakeService([{
    create_outcome: "applied",
    thread_id: THREAD,
    created_thread_type: "contract",
    thread_title: "Contract review",
    thread_status: "active",
    participant_count: 2,
    created_at: NOW,
  }]);
  const result = await operation(service, {
    method: "POST",
    suffix: "/messages/threads",
    body: {
      type: "contract",
      title: "Contract review",
      contractKey: "arrival-orientation",
      allowPlayerReplies: true,
      playerIds: ["PLAYER-001", "PLAYER-002"],
      targetAllPlayers: false,
      body: "Submit your evidence here.",
      retentionUntil: "2027-07-20T00:00:00.000Z",
      idempotencyKey: "message-create:001",
    },
  });
  assertEquals(result.status, 201);
  assertEquals(service.calls[0].name, "create_admin_message_thread_atomic_v1");
  assertEquals(service.calls[0].args.p_player_identifiers, ["PLAYER-001", "PLAYER-002"]);
  assertNoUuid(JSON.stringify(result.body));
});

Deno.test("Admin Messaging policy keeps attachments disabled", async () => {
  const readService = new FakeService({
    playerThreadsEnabled: true,
    maxParticipants: 2,
    defaultRetentionDays: 365,
    attachmentsEnabled: false,
    updatedAt: NOW,
  });
  const readResult = await operation(readService, { method: "GET", suffix: "/messages/policy" });
  assertEquals(readResult.status, 200);
  assertEquals(readService.calls[0].name, "read_admin_message_policy_v1");
  assertEquals((readResult.body as any).data.policy.attachmentsEnabled, false);

  const writeService = new FakeService({
    playerThreadsEnabled: false,
    maxParticipants: 2,
    defaultRetentionDays: 90,
    attachmentsEnabled: false,
    updatedAt: NOW,
  });
  const writeResult = await operation(writeService, {
    method: "POST",
    suffix: "/messages/policy",
    body: { playerThreadsEnabled: false, defaultRetentionDays: 90 },
  });
  assertEquals(writeResult.status, 200);
  assertEquals(writeService.calls[0].name, "set_admin_message_policy_v1");
  assertEquals(writeService.calls[0].args.p_default_retention_days, 90);
});

Deno.test("Admin Messaging uses strict audited moderation and preserves exact replay", async () => {
  for (const scenario of [
    { suffix: `/messages/threads/${THREAD}/disable`, action: "disable_thread", messageId: null, reason: "Abuse report." },
    { suffix: `/messages/threads/${THREAD}/enable`, action: "enable_thread", messageId: null, reason: "" },
    { suffix: `/messages/threads/${THREAD}/close`, action: "close_thread", messageId: null, reason: "Conversation complete." },
    { suffix: `/messages/threads/${THREAD}/messages/${MESSAGE}/hide`, action: "hide_message", messageId: MESSAGE, reason: "Inappropriate content." },
    { suffix: `/messages/threads/${THREAD}/messages/${MESSAGE}/unhide`, action: "unhide_message", messageId: MESSAGE, reason: "" },
  ]) {
    for (const outcome of ["applied", "replayed"]) {
      const service = new FakeService([{
        moderation_outcome: outcome,
        action_id: ACTION,
        thread_id: THREAD,
        message_id: scenario.messageId,
        moderation_action: scenario.action,
        thread_status: scenario.action === "disable_thread" ? "disabled" : scenario.action === "close_thread" ? "closed" : "active",
        message_hidden: scenario.action === "hide_message",
        created_at: NOW,
      }]);
      const result = await operation(service, {
        method: "POST",
        suffix: scenario.suffix,
        body: { reason: scenario.reason, idempotencyKey: `${scenario.action}:001` },
      });
      assertEquals(result.status, 200);
      assertEquals(service.calls[0].name, "moderate_admin_message_atomic_v2");
      assertEquals(service.calls[0].args.p_action, scenario.action);
      assertEquals((result.body as any).data.outcome, outcome);
      assertNoUuid(JSON.stringify(result.body));
    }
  }
});

Deno.test("Admin Messaging rejects unsafe commands before RPC", async () => {
  const service = new FakeService(null);
  for (const options of [
    { method: "POST", suffix: "/messages", body: {} },
    { method: "GET", suffix: "/messages/threads" },
    { method: "GET", query: "status=unknown" },
    { method: "POST", suffix: "/messages/policy", body: { playerThreadsEnabled: true, defaultRetentionDays: 0 } },
    { method: "POST", suffix: `/messages/threads/${THREAD}/disable`, body: { reason: "", idempotencyKey: "disable:001" } },
    { method: "POST", suffix: `/messages/threads/${THREAD}/enable`, headers: { "x-idempotency-key": "header:001" }, body: { idempotencyKey: "body:001" } },
  ]) {
    const result = await operation(service, options as never);
    assert(result.handled === true);
    assert([400, 405].includes(result.status ?? 0));
  }
  assertEquals(service.calls.length, 0);
});

Deno.test("Admin Messaging maps strict conflicts and leaves unrelated routes untouched", async () => {
  assertEquals(await operation(new FakeService(null), { method: "GET", suffix: "/players" }), { handled: false });
  for (const [message, status, code] of [
    ["ADMIN_MESSAGES_SCOPE_FORBIDDEN", 404, "game_not_found"],
    ["ADMIN_MESSAGE_IDEMPOTENCY_CONFLICT", 409, "admin_message_idempotency_conflict"],
    ["function does not exist", 503, "admin_messaging_schema_not_applied"],
  ] as const) {
    const service = new FakeService(null, { message });
    const result = await operation(service, {
      method: "POST",
      suffix: `/messages/threads/${THREAD}/enable`,
      body: { idempotencyKey: "enable:001" },
    });
    assertEquals(result.status, status);
    assertEquals((result.body as { code: string }).code, code);
  }
});

Deno.test("Admin Messaging reports unavailable moderation targets without revealing their scope", async () => {
  for (const [message, suffix, messageId, action] of [
    ["ADMIN_MESSAGE_THREAD_NOT_FOUND", `/messages/threads/${THREAD}/disable`, null, "disable_thread"],
    ["ADMIN_MESSAGE_THREAD_NOT_FOUND", `/messages/threads/${THREAD}/messages/${MESSAGE}/hide`, MESSAGE, "hide_message"],
    ["ADMIN_MESSAGE_NOT_FOUND", `/messages/threads/${THREAD}/messages/${MESSAGE}/hide`, MESSAGE, "hide_message"],
  ] as const) {
    const service = new FakeService(null, { code: "P0001", message });
    const result = await operation(service, {
      method: "POST",
      suffix,
      body: { reason: "Class moderation.", idempotencyKey: "moderate:001" },
    });
    assertEquals(result, {
      handled: true,
      status: 404,
      body: {
        code: "message_thread_not_found",
        message: "Message thread or message was not found.",
        retryable: false,
      },
    });
    assertEquals(service.calls, [{
      name: "moderate_admin_message_atomic_v2",
      args: {
        p_game_session_id: GAME,
        p_staff_user_id: STAFF,
        p_thread_public_id: THREAD,
        p_message_public_id: messageId,
        p_action: action,
        p_reason: "Class moderation.",
        p_idempotency_key: "moderate:001",
      },
    }]);
  }
});

class FakeService {
  readonly calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  constructor(private readonly data: unknown, private readonly error: { readonly message: string; readonly code?: string } | null = null) {}
  rpc<T>(name: string, args: unknown) {
    this.calls.push({ name, args: args as Record<string, unknown> });
    return Promise.resolve({ data: this.data as T | null, error: this.error });
  }
}
function operation(service: FakeService, options: {
  readonly method?: string;
  readonly suffix?: string;
  readonly query?: string;
  readonly body?: unknown;
  readonly headers?: Record<string, string>;
}) {
  const headers = new Headers(options.headers);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return handleMessagingOperation(service, {
    request: new Request(`https://example.test/games/${GAME}${options.suffix ?? "/messages"}${options.query ? `?${options.query}` : ""}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
    gameId: GAME,
    staffUserId: STAFF,
    suffix: options.suffix ?? "/messages",
  });
}
function thread() {
  return {
    id: THREAD,
    type: "player",
    title: "Trade coordination",
    contractKey: null,
    allowPlayerReplies: true,
    status: "active",
    moderationReason: null,
    retentionUntil: "2027-07-20T00:00:00.000Z",
    createdAt: NOW,
    updatedAt: NOW,
    participants: [{ reference: "PLAYER-001", displayName: "Student", rosterLabel: null, lastReadAt: null }],
    messages: [{ id: MESSAGE, senderType: "player", senderName: "Student", body: "Ready.", hidden: false, hiddenReason: null, createdAt: NOW }],
  };
}
function assertNoUuid(value: string): void {
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(value)) throw new Error(`UUID leaked: ${value}`);
}
function assert(value: boolean): void { if (!value) throw new Error("Assertion failed"); }
function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`Actual: ${JSON.stringify(actual)} Expected: ${JSON.stringify(expected)}`);
}
