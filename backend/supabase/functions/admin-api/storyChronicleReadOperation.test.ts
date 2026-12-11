import { deepStrictEqual as equal, match, ok } from "node:assert/strict";
import "../../../tests/domains/contracts/supabasePendingStoryChoicesReader.test.ts";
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
const DELIVERY = `ndl_${"a".repeat(32)}`;
const STORY_CONTRACT = "contract.meridian.compare-financing-governance.v1";
const STORY_CONTRACT_REF = `scl_${"f".repeat(64)}`;
const FX_RECEIPT = `fxs_${"a".repeat(32)}`;
const FX_FIXING = `fxf_${"a".repeat(32)}`;
const RECEIPT = `schc_${"c".repeat(32)}`;
const ROUTE_RECEIPT = `wrc_${"c".repeat(32)}`;
const LOCATION_RECEIPT = `wlc_${"c".repeat(32)}`;
const BULLETIN = `mnb_${"b".repeat(64)}`;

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
      if (name === "read_story_market_bulletin_chronicle_v1") return Promise.resolve({ data: [{
        receipt_id: BULLETIN, headline: "Meridian Exchange Bulletin", explanation: "The exchange posted its public schedule.",
        posted_at: TIME, internal_player: PLAYER, shock_id: `story_market_news:${GAME}:${STAFF}:schedule`, magnitude: 0.08,
      }], error: null });
      if (name === "read_story_location_chronicle_v1") return Promise.resolve({ data: [{
        receipt_id: LOCATION_RECEIPT, public_location_id: "loc_bay", location_name: "South Bay",
        applied_availability: "conflict", applied_at: TIME, effect_state: "current",
        internal_player: PLAYER, location_revision: 3, command_key: `story_location:${STAFF}:0`,
      }], error: null });
      if (name === "read_story_fx_chronicle_v1") return Promise.resolve({ data: [{
        receipt_id: FX_RECEIPT, authorized_at: TIME, eligible_at: TIME, currency_codes: ["ELD"],
        fixing_ref: FX_FIXING, fixing_effective_at: TIME, fixing_local_date: "2026-12-10",
        fixing_time_zone: "Asia/Seoul", internal_player: PLAYER, command_key: `story_fx:${STAFF}:0`,
      }], error: null });
      if (name === "read_story_delivery_contract_links_v1") return Promise.resolve({ data: [{
        contract_key: STORY_CONTRACT, story_contract_ref: STORY_CONTRACT_REF,
        saved_choice: {
          decision_key: "meridian_priority", contract_key: STORY_CONTRACT, option_key: "shared_oversight",
          decided_at: TIME, version: 1, rationale: "The coalition should share oversight across institutions.",
          reviewed_presentation: null, progress_status: "in_progress", review_feedback: "Compare the schedule.",
          reward_issued_at: null, trust_adjustment_recorded: true, internal_player: PLAYER,
        },
      }], error: null });
      if (name === "read_story_route_chronicle_v1") return Promise.resolve({ data: [{
        receipt_id: ROUTE_RECEIPT, public_route_id: "rte_harbour", from_location_id: "loc_bridge",
        to_location_id: "loc_bay", from_location_name: "Long Bridge", to_location_name: "South Bay",
        applied_status: "closed", reason: "shortage", cost_multiplier_basis_points: 10000,
        duration_multiplier_basis_points: 11503, applied_at: TIME, effect_state: "superseded",
        internal_player: PLAYER, original_command: `story_route:${STAFF}:0`,
      }], error: null });
      if (name === "read_story_cash_chronicle_v1") return Promise.resolve({ data: [{
        receipt_id: RECEIPT, posted_at: TIME, signed_amount: "-99999999999999.9999", currency_code: "MRD",
        internal_player: PLAYER, balance_after: "123.0000",
      }], error: null });
      if (name === "read_story_delivery_chronicle_v1") return Promise.resolve({ data: [{
        delivery_ref: `ndl_${"a".repeat(32)}`, title: "Council briefing", summary: "The council opened a briefing.",
        delivered_at: TIME, seen_at: TIME, acknowledged_at: null, dismissed_at: null,
        requires_acknowledgement: true, awaiting_acknowledgement: true, internal_player: PLAYER,
      }], error: null });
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

Deno.test("Staff bulletin history is scoped to the authorized Player and only projects publication facts", async () => {
  const ref = await storyChroniclePlayerReference(GAME, PLAYER);
  ok(ref);
  const suffix = `/players/${ref}/story-chronicle`;
  const url = new URL(`https://chronicle.invalid/games/${GAME}${suffix}?section=bulletins&delivery=${DELIVERY}`);
  const request = new Request(url);
  const { calls, service } = fixture();
  equal((await handleStaffStoryChronicle(request, service, admin(OTHER_GAME), GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(request, service, admin(GAME, ["players.manage"]), GAME, ref)).status, 403);
  equal(calls, []);
  const foreign = fixture(null);
  equal((await handleStaffStoryChronicle(request, foreign.service, admin(), GAME, ref)).status, 404);
  equal(foreign.calls.map(([name]) => name), ["resolve_story_chronicle_player_v1"]);
  const response = await handleGameRead(request, { service }, url, { id: GAME }, GAME, suffix, admin());
  equal(response?.status, 200);
  match(response?.headers.get("cache-control") ?? "", /no-store/);
  equal(await response?.json(), { data: { ok: true, bulletins: [{
    receiptId: BULLETIN, headline: "Meridian Exchange Bulletin", explanation: "The exchange posted its public schedule.",
    postedAt: TIME,
  }], nextCursor: null } });
  equal(calls, [
    ["resolve_story_chronicle_player_v1", { p_game_session_id: GAME, p_player_ref: ref }],
    ["read_story_market_bulletin_chronicle_v1", { p_game_session_id: GAME, p_player_id: PLAYER, p_delivery_ref: DELIVERY,
      p_limit: 13, p_before_posted_at: null, p_before_receipt_ref: null }],
  ]);
});

Deno.test("Staff location history uses the authorized class roster and returns the recorded location outcome", async () => {
  const ref = await storyChroniclePlayerReference(GAME, PLAYER);
  ok(ref);
  const suffix = `/players/${ref}/story-chronicle`;
  const url = new URL(`https://chronicle.invalid/games/${GAME}${suffix}?section=locations&delivery=${DELIVERY}`);
  const request = new Request(url);
  const { calls, service } = fixture();
  equal((await handleStaffStoryChronicle(request, service, admin(OTHER_GAME), GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(request, service, admin(GAME, ["players.manage"]), GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(new Request(`${url}&gameId=${GAME}`), service, admin(), GAME, ref)).status, 400);
  equal(calls, []);
  const foreign = fixture(null);
  equal((await handleStaffStoryChronicle(request, foreign.service, admin(), GAME, ref)).status, 404);
  equal(foreign.calls.map(([name]) => name), ["resolve_story_chronicle_player_v1"]);
  const response = await handleGameRead(request, { service }, url, { id: GAME }, GAME, suffix, admin());
  equal(response?.status, 200);
  match(response?.headers.get("cache-control") ?? "", /no-store/);
  equal(await response?.json(), { data: { ok: true, locations: [{
    receiptId: LOCATION_RECEIPT, locationId: "loc_bay", locationName: "South Bay",
    appliedAvailability: "conflict", appliedAt: TIME, effectState: "current",
  }], nextCursor: null } });
  equal(calls, [
    ["resolve_story_chronicle_player_v1", { p_game_session_id: GAME, p_player_ref: ref }],
    ["read_story_location_chronicle_v1", { p_game_session_id: GAME, p_player_id: PLAYER, p_delivery_ref: DELIVERY,
      p_limit: 13, p_before_applied_at: null, p_before_receipt_ref: null }],
  ]);
});

Deno.test("Staff FX fixing receipt requires permission and an exact authorized roster scope", async () => {
  const ref = await storyChroniclePlayerReference(GAME, PLAYER);
  ok(ref);
  const suffix = `/players/${ref}/story-chronicle`;
  const url = new URL(`https://chronicle.invalid/games/${GAME}${suffix}?section=fx&delivery=${DELIVERY}`);
  const request = new Request(url);
  const { calls, service } = fixture();
  equal((await handleStaffStoryChronicle(request, service, admin(OTHER_GAME), GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(request, service, admin(GAME, ["players.manage"]), GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(new Request(`${url}&playerId=${PLAYER}`), service, admin(), GAME, ref)).status, 400);
  equal(calls, []);
  const foreign = fixture(null);
  equal((await handleStaffStoryChronicle(request, foreign.service, admin(), GAME, ref)).status, 404);
  equal(foreign.calls.map(([name]) => name), ["resolve_story_chronicle_player_v1"]);
  const response = await handleGameRead(request, { service }, url, { id: GAME }, GAME, suffix, admin());
  equal(response?.status, 200);
  match(response?.headers.get("cache-control") ?? "", /no-store/);
  equal(await response?.json(), { data: { ok: true, fx: [{
    receiptId: FX_RECEIPT, authorizedAt: TIME, eligibleAt: TIME, currencyCodes: ["ELD"],
    fixing: { publicId: FX_FIXING, effectiveAt: TIME, localDate: "2026-12-10", timeZone: "Asia/Seoul" },
  }], nextCursor: null } });
  equal(calls, [
    ["resolve_story_chronicle_player_v1", { p_game_session_id: GAME, p_player_ref: ref }],
    ["read_story_fx_chronicle_v1", { p_game_session_id: GAME, p_player_id: PLAYER, p_delivery_ref: DELIVERY,
      p_limit: 13, p_before_eligible_at: null, p_before_receipt_ref: null }],
  ]);
});

Deno.test("Staff linked briefing requires both permissions and the resolved class roster reference", async () => {
  const ref = await storyChroniclePlayerReference(GAME, PLAYER);
  ok(ref);
  const suffix = `/players/${ref}/story-chronicle`;
  const url = new URL(`https://chronicle.invalid/games/${GAME}${suffix}?section=linked&delivery=${DELIVERY}`);
  const request = new Request(url);
  const { calls, service } = fixture();
  equal((await handleStaffStoryChronicle(request, service, admin(OTHER_GAME), GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(request, service, admin(GAME, ["players.manage"]), GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(new Request(`${url}&cursor=extra`), service, admin(), GAME, ref)).status, 400);
  equal(calls, []);
  const foreign = fixture(null);
  equal((await handleStaffStoryChronicle(request, foreign.service, admin(), GAME, ref)).status, 404);
  equal(foreign.calls.map(([name]) => name), ["resolve_story_chronicle_player_v1"]);
  const response = await handleGameRead(request, { service }, url, { id: GAME }, GAME, suffix, admin());
  equal(response?.status, 200);
  match(response?.headers.get("cache-control") ?? "", /no-store/);
  const body = await response?.json();
  equal(body.data.linked[0].storyContractRef, STORY_CONTRACT_REF);
  equal(body.data.linked[0].title, "Saved Story decision");
  equal(body.data.linked[0].choice.presentation, null);
  equal(body.data.linked[0].choice.reviewState, "revision_requested");
  equal(body.data.linked[0].choice.feedback, "Compare the schedule.");
  ok(!JSON.stringify(body).includes(PLAYER));
  equal(calls, [
    ["resolve_story_chronicle_player_v1", { p_game_session_id: GAME, p_player_ref: ref }],
    ["read_story_delivery_contract_links_v1", {
      p_game_session_id: GAME, p_player_id: PLAYER, p_delivery_ref: DELIVERY,
    }],
  ]);
});

Deno.test("Staff cash detail uses the authorized roster target and exposes only the posted receipt", async () => {
  const ref = await storyChroniclePlayerReference(GAME, PLAYER);
  ok(ref);
  const suffix = `/players/${ref}/story-chronicle`;
  const url = new URL(`https://chronicle.invalid/games/${GAME}${suffix}?section=cash&delivery=${DELIVERY}`);
  const request = new Request(url);
  const { calls, service } = fixture();
  equal((await handleStaffStoryChronicle(request, service, admin(OTHER_GAME), GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(request, service, admin(GAME, ["players.manage"]), GAME, ref)).status, 403);
  equal(calls, []);

  const response = await handleGameRead(request, { service }, url, { id: GAME }, GAME, suffix, admin());
  equal(response?.status, 200);
  match(response?.headers.get("cache-control") ?? "", /no-store/);
  equal(await response?.json(), { data: { ok: true, cash: [
    { receiptId: RECEIPT, postedAt: TIME, signedAmount: "-99999999999999.9999", currencyCode: "MRD" },
  ], nextCursor: null } });
  equal(calls, [
    ["resolve_story_chronicle_player_v1", { p_game_session_id: GAME, p_player_ref: ref }],
    ["read_story_cash_chronicle_v1", { p_game_session_id: GAME, p_player_id: PLAYER, p_delivery_ref: DELIVERY,
      p_limit: 13, p_before_posted_at: null, p_before_receipt_ref: null }],
  ]);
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

Deno.test("Staff route detail requires both permissions and the resolved roster target", async () => {
  const ref = await storyChroniclePlayerReference(GAME, PLAYER);
  ok(ref);
  const suffix = `/players/${ref}/story-chronicle`;
  const url = new URL(`https://chronicle.invalid/games/${GAME}${suffix}?section=routes&delivery=${DELIVERY}`);
  const request = new Request(url);
  const { calls, service } = fixture();
  equal((await handleStaffStoryChronicle(request, service, admin(OTHER_GAME), GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(request, service, admin(GAME, ["players.manage"]), GAME, ref)).status, 403);
  equal(calls, []);
  const foreign = fixture(null);
  equal((await handleStaffStoryChronicle(request, foreign.service, admin(), GAME, ref)).status, 404);
  equal(foreign.calls.map(([name]) => name), ["resolve_story_chronicle_player_v1"]);

  const response = await handleGameRead(request, { service }, url, { id: GAME }, GAME, suffix, admin());
  equal(response?.status, 200);
  match(response?.headers.get("cache-control") ?? "", /no-store/);
  equal(await response?.json(), { data: { ok: true, routes: [{
    receiptId: ROUTE_RECEIPT, routeId: "rte_harbour", fromLocationId: "loc_bridge", toLocationId: "loc_bay",
    fromLocationName: "Long Bridge", toLocationName: "South Bay", appliedStatus: "closed", reason: "shortage",
    costMultiplierBasisPoints: 10000, durationMultiplierBasisPoints: 11503, appliedAt: TIME, effectState: "superseded",
  }], nextCursor: null } });
  equal(calls, [
    ["resolve_story_chronicle_player_v1", { p_game_session_id: GAME, p_player_ref: ref }],
    ["read_story_route_chronicle_v1", { p_game_session_id: GAME, p_player_id: PLAYER, p_delivery_ref: DELIVERY,
      p_limit: 13, p_before_applied_at: null, p_before_receipt_ref: null }],
  ]);
});

Deno.test("Staff-only pending selection accepts no browser-selected scope or cursor and resolves the roster first", async () => {
  const ref = await storyChroniclePlayerReference(GAME, PLAYER);
  ok(ref);
  const suffix = `/players/${ref}/story-chronicle`;
  const url = new URL(`https://chronicle.invalid/games/${GAME}${suffix}?section=pending`);
  const { calls, service } = fixture();
  const filters: Array<[string, unknown]> = [];
  const result = {
    eq(key: string, value: unknown) { filters.push([key, value]); return result; },
    maybeSingle: () => Promise.resolve({ data: { status: "archived" }, error: null }),
  };
  const withRosterRead = { ...service, from(table: string) {
    equal(table, "players");
    return { select: () => result };
  } };
  for (const invalid of ["&cursor=x", "&limit=12", "&section=cash", `&playerId=${PLAYER}`]) {
    equal((await handleStaffStoryChronicle(new Request(String(url) + invalid), withRosterRead, admin(), GAME, ref)).status, 400);
  }
  equal((await handleStaffStoryChronicle(new Request(url), withRosterRead, admin(GAME, ["players.manage"]), GAME, ref)).status, 403);
  equal(calls, []);
  const response = await handleGameRead(new Request(url), { service: withRosterRead }, url, { id: GAME }, GAME, suffix, admin());
  equal(response?.status, 200);
  equal(await response?.json(), { data: { ok: true, pending: [], nextCursor: null } });
  equal(calls, [["resolve_story_chronicle_player_v1", { p_game_session_id: GAME, p_player_ref: ref }]]);
  equal(filters, [["game_session_id", GAME], ["id", PLAYER]]);
});

Deno.test("Staff delivery selection applies the same class and permissions before reading outstanding acknowledgements", async () => {
  const ref = await storyChroniclePlayerReference(GAME, PLAYER);
  ok(ref);
  const suffix = `/players/${ref}/story-chronicle`;
  const url = new URL(`https://chronicle.invalid/games/${GAME}${suffix}?section=deliveries&filter=required&limit=1`);
  const request = new Request(url);
  const { calls, service } = fixture();
  equal((await handleStaffStoryChronicle(request, service, admin(OTHER_GAME), GAME, ref)).status, 403);
  equal((await handleStaffStoryChronicle(request, service, admin(GAME, ["players.manage"]), GAME, ref)).status, 403);
  const foreign = fixture(null);
  equal((await handleStaffStoryChronicle(request, foreign.service, admin(), GAME, ref)).status, 404);
  equal(foreign.calls.map(([name]) => name), ["resolve_story_chronicle_player_v1"]);
  equal(calls, []);

  const response = await handleGameRead(request, { service }, url, { id: GAME }, GAME, suffix, admin());
  equal(response?.status, 200);
  const { data } = await response?.json();
  equal(data.deliveries[0].awaitingAcknowledgement, true);
  equal(data.deliveries[0].seenAt, TIME);
  ok(!JSON.stringify(data).includes(PLAYER));
  equal(calls, [["resolve_story_chronicle_player_v1", { p_game_session_id: GAME, p_player_ref: ref }],
    ["read_story_delivery_chronicle_v1", { p_game_session_id: GAME, p_player_id: PLAYER, p_limit: 2,
      p_before_delivered_at: null, p_before_delivery_ref: null, p_required_only: true }]]);
});
