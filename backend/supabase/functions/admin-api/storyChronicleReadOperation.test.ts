import { deepStrictEqual as equal, match, ok } from "node:assert/strict";
import { createAdminRequestApplicationContext } from "./adminRequestApplicationContext.ts";
import type { AdminPermission } from "./adminPermissions.ts";
import { requiredAdminPermission } from "./adminSecurityGuard.ts";
import { handleGameRead } from "./gameRoutes.ts";
import { handleStaffStoryChronicle } from "./storyChronicleReadOperation.ts";
import { storyChroniclePlayerReference } from "../../../src/domains/storylines/infrastructure/supabaseStoryChronicle.ts";

const GAME = "10000000-0000-4000-8000-000000000001";
const OTHER_GAME = "20000000-0000-4000-8000-000000000001";
const PLAYER = "10000000-0000-4000-8000-000000000002";
const STAFF = "10000000-0000-4000-8000-000000000003";
const TIME = "2026-12-10T02:03:04.100007Z";

function admin(gameId = GAME, permissions: AdminPermission[] = ["players.manage", "contracts.manage"]) {
  return createAdminRequestApplicationContext({
    ownedGame: { id: gameId }, staffUserId: STAFF, requestId: "chronicle-test",
    security: { ok: true, assuranceLevel: "aal1", permissions, requiredPermission: "players.manage" },
  });
}

function fixture(player: string | null = PLAYER) {
  const calls: Array<[string, Record<string, unknown>]> = [];
  const service = {
    rpc(name: string, parameters: Record<string, unknown>) {
      calls.push([name, parameters]);
      const data = name === "resolve_story_chronicle_player_v1" ? player : [{
        decision_key: "meridian_priority", contract_key: "contract.meridian.fixture.v1", option_key: "shared_oversight",
        decided_at: TIME, version: 1, rationale: "The coalition should share oversight across institutions.",
        reviewed_presentation: null, progress_status: "in_progress", review_feedback: "Compare the schedule.",
        reward_issued_at: null, trust_adjustment_recorded: true, internal_player: PLAYER,
      }];
      return Promise.resolve({ data, error: null });
    },
  };
  return { calls, service };
}

Deno.test("authorized Staff roster read uses an opaque class-bound reference and pages only the resolved Player", async () => {
  const ref = await storyChroniclePlayerReference(GAME, PLAYER);
  ok(ref);
  match(ref, /^sch_[0-9a-f]{64}$/u);
  ok(ref !== await storyChroniclePlayerReference(OTHER_GAME, PLAYER));
  equal(await storyChroniclePlayerReference(GAME, "RFID-456"), null);
  const suffix = `/players/${ref}/story-chronicle`;
  const url = new URL(`https://chronicle.invalid/games/${GAME}${suffix}?limit=1`);
  const request = new Request(url);
  equal(requiredAdminPermission("GET", url.pathname), "players.manage");
  const { calls, service } = fixture();
  const response = await handleGameRead(request, { service }, url, { id: GAME }, GAME, suffix, admin());
  equal(response?.status, 200);
  match(response?.headers.get("cache-control") ?? "", /no-store/);
  const body = await response?.json();
  equal(body.data.choices[0].feedback, "Compare the schedule.");
  equal(body.data.choices[0].reviewState, "revision_requested");
  equal(body.data.choices[0].decidedAt, TIME);
  equal(body.data.nextCursor, null);
  for (const privateValue of [PLAYER, GAME, STAFF, "internal_player"]) ok(!JSON.stringify(body).includes(privateValue));
  equal(calls, [["resolve_story_chronicle_player_v1", { p_game_session_id: GAME, p_player_ref: ref }],
    ["read_story_chronicle_v1", { p_game_session_id: GAME, p_player_id: PLAYER, p_limit: 2,
      p_before_decided_at: null, p_before_decision_key: null, p_before_version: null }]]);
});

Deno.test("Staff Story history stops unauthorized class, role, target or method before reading history", async () => {
  const ref = await storyChroniclePlayerReference(OTHER_GAME, PLAYER);
  ok(ref);
  const request = new Request(`https://chronicle.invalid/games/${GAME}/players/${ref}/story-chronicle`);
  const { calls, service } = fixture(null);
  equal((await handleStaffStoryChronicle(request, service, admin(OTHER_GAME), GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(request, service, { ...admin(), role: "player" } as never, GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(request, service, admin(GAME, ["players.manage"]), GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(request, service, admin(), GAME, PLAYER)).status, 404);
  equal((await handleStaffStoryChronicle(new Request(request.url, { method: "POST" }), service, admin(), GAME, ref)).status, 405);
  equal((await handleStaffStoryChronicle(new Request(`${request.url}?playerId=${PLAYER}`), service, admin(), GAME, ref)).status, 400);
  equal(calls, []);
  equal((await handleStaffStoryChronicle(request, service, admin(), GAME, ref)).status, 404);
  equal(calls, [["resolve_story_chronicle_player_v1", { p_game_session_id: GAME, p_player_ref: ref }]]);
});
