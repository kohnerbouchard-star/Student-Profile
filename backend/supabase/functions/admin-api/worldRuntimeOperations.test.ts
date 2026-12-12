import { handleWorldRuntimeAdminOperation } from "./worldRuntimeOperations.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const GAME_ID = "00000000-0000-4000-8000-000000000001";
const STAFF_ID = "00000000-0000-4000-8000-000000000002";
const CAMPAIGN_ID = `cmp_${"a".repeat(32)}`;
const EFFECT_ID = `cec_${"b".repeat(32)}`;
const ASSIGNMENT_ID = `acl_${"c".repeat(32)}`;

Deno.test("Admin Campaign sets a reviewed checkpoint through the class-scoped control command", async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const suffix = "/world/campaign/control";
  const scheduledAt = "2031-04-08T14:30:00.123456Z";
  const reason = "Choose the next checkpoint after the class discussion.";
  const body = { action: "set_checkpoint", campaignId: CAMPAIGN_ID, expectedRevision: 7, scheduledAt, reason };
  const run = (value: unknown) => handleWorldRuntimeAdminOperation(service(calls), {
    request: jsonRequest(suffix, value), gameId: GAME_ID, staffUserId: STAFF_ID, suffix,
  });
  assertEquals((await run(body)).status, 200);
  assertEquals(calls, [{
    name: "set_campaign_checkpoint_atomic_v1",
    args: {
      p_game_session_id: GAME_ID, p_campaign_public_id: CAMPAIGN_ID,
      p_expected_revision: 7, p_scheduled_at: scheduledAt,
      p_actor_staff_user_id: STAFF_ID, p_reason: reason,
    },
  }]);
  calls.length = 0;
  for (const invalid of [
    { ...body, scheduledAt: null },
    { ...body, scheduledAt: "2031-04-31T14:30:00Z" },
    { ...body, scheduledAt: "2031-04-08T14:30:00" },
    { ...body, scheduledAt: "2031-04-08T14:30:00+01:00" },
    { ...body, reason: "Too short" },
    { ...body, campaignId: GAME_ID },
    { ...body, correctedPhase: null },
    { ...body, gameId: GAME_ID },
    { ...body, action: "resume" },
  ]) assertEquals((await run(invalid)).status, 400);
  assertEquals(calls, []);
});

Deno.test("Admin World loads the live Campaign before recent completed history in one class-scoped snapshot", async () => {
  const calls: unknown[][] = [];
  const live = { public_id: CAMPAIGN_ID, status: "paused", completed_at: null };
  const completed = { public_id: `cmp_${"d".repeat(32)}`, status: "completed", completed_at: "2026-11-22T00:00:00Z" };
  const query = {
    eq(...args: unknown[]) { calls.push(["eq", ...args]); return query; },
    order(...args: unknown[]) { calls.push(["order", ...args]); return query; },
    limit(...args: unknown[]) { calls.push(["limit", ...args]); return query; },
    then(resolve: (value: unknown) => unknown) {
      return Promise.resolve({ error: null, data: [live, completed] }).then(resolve);
    },
  };
  const suffix = "/world/campaign";
  const result = await handleWorldRuntimeAdminOperation({
    from(table: string) {
      calls.push(["from", table]);
      return { select: () => query };
    },
    rpc: () => { throw new Error("Expected a single read-only snapshot"); },
  }, {
    request: new Request(`https://example.test/admin-api/games/${GAME_ID}${suffix}`),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix,
  });
  assertEquals(result.status, 200);
  assertEquals(calls, [
    ["from", "campaign_instances"], ["eq", "game_session_id", GAME_ID],
    ["order", "completed_at", { ascending: false, nullsFirst: true }],
    ["order", "created_at", { ascending: false }], ["order", "public_id", { ascending: true }],
    ["limit", 10],
  ]);
  const data = (result.body as { data: { campaigns: unknown[]; scheduler: { paused: number } } }).data;
  assertEquals(data.campaigns, [live, completed]);
  assertEquals(data.scheduler.paused, 1);
});

Deno.test("Admin World manual trigger sends only reviewed effects and server scope", async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const result = await handleWorldRuntimeAdminOperation(service(calls), {
    request: jsonRequest("/world/campaign/manual-trigger", {
      campaignId: CAMPAIGN_ID,
      completeCampaign: false,
      effects: [{
        effectKind: "set_route_state",
        payload: {
          routeDefinitionIds: ["rte_meridian_1"],
          state: "closed",
          reason: "war",
        },
      }],
      eventKey: "campaign.war.route-close.v1",
      expectedPhase: "open_conflict",
      expectedRevision: 4,
      nextPhase: "adaptation",
      nextScheduledAt: "2026-07-22T00:00:00.000Z",
      prerequisiteEventKeys: ["campaign.war.open.v1"],
      reason: "Teacher approved the reviewed wartime route transition.",
      requestId: "manual-trigger-0001",
    }),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix: "/world/campaign/manual-trigger",
  });
  assertEquals(result.status, 200);
  assertEquals(calls.length, 1);
  assertEquals(calls[0]?.name, "execute_campaign_event_atomic_v2");
  assertEquals(calls[0]?.args.p_game_session_id, GAME_ID);
  assertEquals(calls[0]?.args.p_actor_staff_user_id, STAFF_ID);
  const commands = calls[0]?.args.p_effect_commands as readonly Record<string, unknown>[];
  assertEquals(commands[0]?.effectKind, "set_route_state");
  assertEquals(JSON.stringify(commands).includes("rawSql"), false);
});

Deno.test("Admin World rejects generic or extra manual effect payload fields", async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const result = await handleWorldRuntimeAdminOperation(service(calls), {
    request: jsonRequest("/world/campaign/manual-trigger", {
      campaignId: CAMPAIGN_ID,
      completeCampaign: false,
      effects: [{
        effectKind: "set_route_state",
        payload: {
          routeDefinitionIds: ["rte_meridian_1"],
          state: "closed",
          reason: "war",
          rawSql: "update players set balance=999999",
        },
      }],
      eventKey: "campaign.war.route-close.v1",
      expectedPhase: "open_conflict",
      expectedRevision: 4,
      nextPhase: "adaptation",
      nextScheduledAt: "2026-07-22T00:00:00.000Z",
      prerequisiteEventKeys: [],
      reason: "Teacher approved the reviewed wartime route transition.",
      requestId: "manual-trigger-0002",
    }),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix: "/world/campaign/manual-trigger",
  });
  assertEquals(result.status, 400);
  assertEquals(calls.length, 0);
});

Deno.test("Admin World rejects unsupported Campaign effects before it enqueues a mixed transition", async () => {
  for (const unsupported of [
    { effectKind: "publish_cutscene", payload: { cutsceneDefinitionId: "cutscene.arrival.v1", audience: "all_players" } },
    { effectKind: "create_contract", payload: { contractDefinitionId: "contract.arrival.v1", targetLocationIds: ["loc_meridian_harbor"] } },
    { effectKind: "apply_player_impact", payload: { playerImpactDefinitionId: "impact.arrival.v1", audience: "all_players", magnitudeBasisPoints: 100 } },
  ]) {
    const calls: { name: string; args: Record<string, unknown> }[] = [];
    const result = await handleWorldRuntimeAdminOperation(service(calls), {
      request: jsonRequest("/world/campaign/manual-trigger", {
        campaignId: CAMPAIGN_ID,
        completeCampaign: false,
        effects: [{ effectKind: "publish_news", payload: { newsDefinitionId: "news.arrival.v1", audience: "all_players" } }, unsupported],
        eventKey: "campaign.arrival.v1",
        expectedPhase: "arrival",
        expectedRevision: 0,
        nextPhase: "opportunity",
        nextScheduledAt: "2026-07-22T00:00:00.000Z",
        prerequisiteEventKeys: [],
        reason: "Teacher approved the reviewed Campaign transition.",
        requestId: "campaign-test-unsupported-0001",
      }),
      gameId: GAME_ID,
      staffUserId: STAFF_ID,
      suffix: "/world/campaign/manual-trigger",
    });
    assertEquals(result.status, 400);
    assertEquals(JSON.stringify(result.body).includes("Remove the"), true);
    assertEquals(calls.length, 0);
  }
});

Deno.test("Admin World route state and correction operations preserve public IDs", async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const route = await handleWorldRuntimeAdminOperation(service(calls), {
    request: jsonRequest("/world/routes/state", {
      costMultiplierBasisPoints: 12500,
      durationMultiplierBasisPoints: 15000,
      expectedRevision: 7,
      reason: "war",
      requestId: "route-state-0001",
      routeIds: ["rte_meridian_1"],
      status: "restricted",
    }),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix: "/world/routes/state",
  });
  assertEquals(route.status, 200);
  assertEquals(calls[0]?.name, "apply_world_route_state_v1");

  const correction = await handleWorldRuntimeAdminOperation(service(calls), {
    request: jsonRequest(`/world/arrival-classes/${ASSIGNMENT_ID}/correct`, {
      classId: "navigator",
      expectedRevision: 2,
      reason: "Reviewed correction after an invalid imported class assignment.",
      requestId: "arrival-correction-0001",
    }),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix: `/world/arrival-classes/${ASSIGNMENT_ID}/correct`,
  });
  assertEquals(correction.status, 200);
  assertEquals(calls[1]?.name, "correct_arrival_class_assignment_v1");
  assertEquals(calls[1]?.args.p_assignment_public_id, ASSIGNMENT_ID);
});

Deno.test("Admin World effect recovery is public-ID and audit scoped", async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const result = await handleWorldRuntimeAdminOperation(service(calls), {
    request: jsonRequest(`/world/campaign/effects/${EFFECT_ID}/recover`, {
      reason: "Retry approved after the dependent notification runtime recovered.",
      requestId: "effect-recovery-0001",
    }),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix: `/world/campaign/effects/${EFFECT_ID}/recover`,
  });
  assertEquals(result.status, 200);
  assertEquals(calls[0]?.name, "recover_campaign_effect_command_v1");
  assertEquals(calls[0]?.args.p_command_public_id, EFFECT_ID);
  assertEquals(calls[0]?.args.p_actor_staff_user_id, STAFF_ID);
});

Deno.test("Admin World binds the recovery command to the reviewed attempt and server scope", async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const suffix = `/world/campaign/effects/${EFFECT_ID}/recover`;
  const body = { reason: "Check the failed Campaign publication again.", requestId: "effect-recovery-0003" };
  const run = (value: unknown) => handleWorldRuntimeAdminOperation(service(calls), {
    request: jsonRequest(suffix, value), gameId: GAME_ID, staffUserId: STAFF_ID, suffix,
  });
  assertEquals((await run({ ...body, expectedAttemptCount: 0 })).status, 200);
  const call = calls.pop()!;
  assertEquals(call.name, "recover_campaign_effect_command_v2");
  assertEquals({ ...call.args, p_recovered_at: "server clock" }, {
    p_game_session_id: GAME_ID,
    p_command_public_id: EFFECT_ID,
    p_actor_staff_user_id: STAFF_ID,
    p_reason: body.reason,
    p_idempotency_key: body.requestId,
    p_recovered_at: "server clock",
    p_expected_attempt_count: 0,
  });
  for (const invalid of [null, "0", false, -1, 1.5, 26]) {
    assertEquals((await run({ ...body, expectedAttemptCount: invalid })).status, 400);
  }
  assertEquals((await run({ ...body, expectedAttemptCount: 0, staffUserId: STAFF_ID })).status, 400);
  assertEquals(calls, []);
});

Deno.test("Admin World maps explicit recovery conflicts without treating other failures as stale reviews", async () => {
  const suffix = `/world/campaign/effects/${EFFECT_ID}/recover`;
  const run = (code: string, message: string) => handleWorldRuntimeAdminOperation({
    from: () => { throw new Error("Expected exact recovery RPC"); },
    rpc: () => Promise.resolve({ data: null, error: { code, message } }),
  }, {
    request: jsonRequest(suffix, {
      reason: "Check the failed Campaign publication again.",
      requestId: "effect-recovery-0003",
      expectedAttemptCount: 3,
    }), gameId: GAME_ID, staffUserId: STAFF_ID, suffix,
  });
  for (const [signal, code] of [
    ["CAMPAIGN_EFFECT_ATTEMPT_CHANGED", "campaign_effect_attempt_changed"],
    ["CAMPAIGN_EFFECT_RECOVERY_KEY_CONFLICT", "campaign_effect_recovery_key_conflict"],
  ]) {
    const result = await run("PT409", signal!);
    assertEquals(result.status, 409);
    assertEquals((result.body as { code: string }).code, code);
  }
  assertEquals((await run("P0001", "CAMPAIGN_EFFECT_ATTEMPT_CHANGED")).status, 400);
});

Deno.test("Admin World receipt read is exact, read-only and distinguishes absence from a failed read", async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const suffix = `/world/campaign/effects/${EFFECT_ID}/recover`;
  const key = "effect-recovery-0003";
  const query = `?requestId=${key}`;
  const receipt = {
    command_id: EFFECT_ID, command_status: "completed", attempt_count: 4,
    recovered_at: "2026-12-12T10:02:30.123456+00:00", recovered_attempt_count: 3,
  };
  const run = (search: string, data: unknown, error: unknown = null) => handleWorldRuntimeAdminOperation({
    from: () => { throw new Error("Expected a single receipt lookup"); },
    rpc: (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return Promise.resolve({ data, error });
    },
  }, {
    request: new Request(`https://example.test/admin-api/games/${GAME_ID}${suffix}${search}`),
    gameId: GAME_ID, staffUserId: STAFF_ID, suffix,
  });
  const found = await run(query, [{ ...receipt, actor_staff_user_id: STAFF_ID, reason: "Private reason" }]);
  assertEquals(found.status, 200);
  assertEquals(found.body, { data: { receipt } });
  assertEquals(calls.pop(), {
    name: "read_campaign_effect_recovery_receipt_v1",
    args: {
      p_game_session_id: GAME_ID, p_command_public_id: EFFECT_ID,
      p_actor_staff_user_id: STAFF_ID, p_idempotency_key: key,
    },
  });
  assertEquals((await run(query, [])).body, { data: { receipt: null } });
  assertEquals((await run(query, null, { code: "42883", message: "missing function" })).status, 503);
  assertEquals((await run(query, [null])).status, 503);
  assertEquals((await run(query, [{ ...receipt, command_id: CAMPAIGN_ID }])).status, 503);
  assertEquals((await run(query, [receipt, receipt])).status, 503);
  calls.length = 0;
  for (const invalid of ["", "?requestId=short", `${query}&requestId=${key}`, `${query}&staffUserId=${STAFF_ID}`]) {
    assertEquals((await run(invalid, [])).status, 400);
  }
  assertEquals(calls, []);
});

Deno.test("Admin World returns actionable rejection from the Campaign recovery authority", async () => {
  const suffix = `/world/campaign/effects/${EFFECT_ID}/recover`;
  const result = await handleWorldRuntimeAdminOperation({
    from: () => { throw new Error("Expected scoped recovery RPC"); },
    rpc: () => Promise.resolve({ data: null, error: { code: "P0001", message: "CAMPAIGN_EFFECT_UNSUPPORTED:create_contract" } }),
  }, {
    request: jsonRequest(suffix, { reason: "Review the failed Campaign Contract effect.", requestId: "effect-recovery-0002" }),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix,
  });
  assertEquals(result.status, 409);
  assertEquals(JSON.stringify(result.body).includes("campaign_effect_unsupported"), true);
  assertEquals(JSON.stringify(result.body).includes("Campaign Contract creation is unavailable"), true);
});

Deno.test("Admin World projects distinct recovery controls for supported and unsupported Campaign effects", async () => {
  const base = {
    status: "failed", attempt_count: 1, game_session_id: GAME_ID, campaign_instance_id: STAFF_ID,
  };
  const query = {
    eq() { return query; },
    order() { return query; },
    limit() { return query; },
    then(resolve: (value: unknown) => unknown) {
      return Promise.resolve({ error: null, data: [
        { ...base, public_id: EFFECT_ID, effect_kind: "apply_player_impact", last_error_code: "campaign_effect_unsupported" },
        { ...base, public_id: `cec_${"d".repeat(32)}`, effect_kind: "publish_news", last_error_code: "temporary_failure" },
      ] }).then(resolve);
    },
  };
  const suffix = "/world/campaign/effects";
  const result = await handleWorldRuntimeAdminOperation({
    from: () => ({ select: () => query }),
    rpc: () => { throw new Error("Expected a read-only projection"); },
  }, {
    request: new Request(`https://example.test/admin-api/games/${GAME_ID}${suffix}`),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix,
  });
  assertEquals(result.status, 200);
  const effects = (result.body as { data: { effects: Record<string, unknown>[] } }).data.effects;
  assertEquals(effects.map((effect) => effect.recovery_available), [false, true]);
  assertEquals(String(effects[0]?.recovery_unavailable_reason).includes("Campaign Player impacts are unavailable"), true);
  assertEquals(effects[1]?.recovery_unavailable_reason, null);
  assertEquals(JSON.stringify(effects).includes(GAME_ID) || JSON.stringify(effects).includes(STAFF_ID), false);
});

function service(calls: { name: string; args: Record<string, unknown> }[]) {
  return {
    from: () => {
      throw new Error("read path not expected in this test");
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data: [{ outcome: "applied" }], error: null };
    },
  } as never;
}

function jsonRequest(path: string, body: unknown): Request {
  return new Request(`https://example.test/admin-api/games/${GAME_ID}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Actual ${JSON.stringify(actual)} Expected ${JSON.stringify(expected)}`);
  }
}
