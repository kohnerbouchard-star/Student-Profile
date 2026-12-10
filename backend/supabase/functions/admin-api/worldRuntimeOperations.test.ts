import { handleWorldRuntimeAdminOperation } from "./worldRuntimeOperations.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const GAME_ID = "00000000-0000-4000-8000-000000000001";
const STAFF_ID = "00000000-0000-4000-8000-000000000002";
const CAMPAIGN_ID = `cmp_${"a".repeat(32)}`;
const EFFECT_ID = `cec_${"b".repeat(32)}`;
const ASSIGNMENT_ID = `acl_${"c".repeat(32)}`;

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

Deno.test("Admin World sends only exact all_players recipients for news and notifications", async () => {
  for (const audience of ["all_players", "affected_locations", "affected_players", " ALL_PLAYERS ", null]) {
    const calls: { name: string; args: Record<string, unknown> }[] = [];
    const suffix = "/world/campaign/manual-trigger";
    const result = await handleWorldRuntimeAdminOperation(service(calls), {
      request: jsonRequest(suffix, {
        campaignId: CAMPAIGN_ID,
        completeCampaign: false,
        effects: [
          { effectKind: "publish_news", payload: { audience, newsDefinitionId: "news.arrival.v1" } },
          { effectKind: "notify_players", payload: { audience, notificationDefinitionId: "notification.arrival.v1" } },
        ],
        eventKey: "campaign.arrival.v1",
        expectedPhase: "arrival",
        expectedRevision: 0,
        nextPhase: "opportunity",
        nextScheduledAt: "2026-07-22T00:00:00.000Z",
        prerequisiteEventKeys: [],
        reason: "Teacher approved the reviewed Campaign transition.",
        requestId: "campaign-test-audiences-0001",
      }),
      gameId: GAME_ID,
      staffUserId: STAFF_ID,
      suffix,
    });
    if (audience === "all_players") {
      assertEquals(result.status, 200);
      assertEquals(calls.length, 1);
      assertEquals((calls[0]?.args.p_effect_commands as { payload: { audience: string } }[])
        .map((effect) => effect.payload.audience), [audience, audience]);
    } else {
      assertEquals(result.status, 400);
      assertEquals(JSON.stringify(result.body).includes("require the all_players audience"), true);
      assertEquals(calls.length, 0);
    }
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
        { ...base, public_id: `cec_${"d".repeat(32)}`, effect_kind: "publish_news", payload: { audience: "all_players" }, last_error_code: "temporary_failure" },
        { ...base, public_id: `cec_${"e".repeat(32)}`, effect_kind: "notify_players", payload: { audience: "affected_locations" }, last_error_code: "campaign_effect_audience_unsupported" },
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
  assertEquals(effects.map((effect) => effect.recovery_available), [false, true, false]);
  assertEquals(String(effects[0]?.recovery_unavailable_reason).includes("Campaign Player impacts are unavailable"), true);
  assertEquals(effects[1]?.recovery_unavailable_reason, null);
  assertEquals(String(effects[2]?.recovery_unavailable_reason).includes("require the all_players audience"), true);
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
