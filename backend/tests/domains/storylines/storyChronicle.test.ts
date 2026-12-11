import { deepStrictEqual as equal, match, ok } from "node:assert/strict";
import { dispatchPlayerStoryChronicle } from "../../../supabase/functions/_shared/dispatchPlayerStoryChronicle.ts";
import { resolvePlayerRequestScope } from "../../../src/domains/players/api/playerRequestScope.ts";
import type { PlayerRateLimitDispatchDependencies } from "../../../src/security/playerRateLimitDispatch.ts";
import { readPlayerStoryChronicleRoute, readStoryChronicleQuery } from "../../../src/domains/storylines/contracts/storyChronicle.ts";

const GAME = "10000000-0000-4000-8000-000000000001";
const PLAYER = "10000000-0000-4000-8000-000000000002";
const OTHER = "10000000-0000-4000-8000-000000000003";
const TIME = "2026-12-10T02:03:04.000007Z";
const FIRST = "meridian_priority";
const SECOND = "meridian_belonging";
const SELECTED = "shared_oversight";
const CONTRACT = "contract.meridian.fixture.v1";
const PATH = "/players/me/story-chronicle";
const EXPLANATION = "The coalition should share oversight across institutions.";
const DELIVERY = `ndl_${"a".repeat(32)}`;
const OLDER_DELIVERY = `ndl_${"b".repeat(32)}`;
const STORY_CONTRACT = "contract.meridian.compare-financing-governance.v1";
const STORY_CONTRACT_REF = `scl_${"f".repeat(64)}`;
const CASH_RECEIPT = `schc_${"a".repeat(32)}`;
const OLDER_CASH_RECEIPT = `schc_${"b".repeat(32)}`;
const ROUTE_RECEIPT = `wrc_${"a".repeat(32)}`;
const OLDER_ROUTE_RECEIPT = `wrc_${"b".repeat(32)}`;
const LOCATION_RECEIPT = `wlc_${"f".repeat(32)}`;
const OLDER_LOCATION_RECEIPT = `wlc_${"e".repeat(32)}`;
const BULLETIN = `mnb_${"f".repeat(64)}`;
const OLDER_BULLETIN = `mnb_${"e".repeat(64)}`;
const FX_RECEIPT = `fxs_${"a".repeat(32)}`;
const OLDER_FX_RECEIPT = `fxs_${"b".repeat(32)}`;
const FX_FIXING = `fxf_${"c".repeat(32)}`;
const OLDER_TIME = "2026-12-10T02:03:04.000006Z";
const ACKNOWLEDGED = "2026-12-10T02:03:04.000008Z";
const DISMISSED = "2026-12-10T02:03:04.000009Z";
const OPTION = {
  optionKey: SELECTED, label: "Share oversight", detail: "Bring multiple institutions in.",
  characterReaction: "The council will consider this recommendation.", rationalePrompt: "Why this option?",
};

function row(key = FIRST, decidedAt = TIME) {
  return {
    decision_key: key, contract_key: CONTRACT, option_key: SELECTED, version: 1, decided_at: decidedAt,
    rationale: EXPLANATION, progress_status: "in_progress", review_feedback: "Explain your timeline.",
    reward_issued_at: null, trust_adjustment_recorded: true,
    reviewed_presentation: {
      presentationVersion: `stp_${"a".repeat(64)}`,
      decisionKey: FIRST, sceneTitle: "The council gathers", speakerRole: "Trade commissioner",
      question: "How should the coalition proceed?", options: [OPTION, { ...OPTION, optionKey: "move_quickly" }],
      hidden_branch: { player_id: OTHER },
    },
    game_session_id: GAME, player_id: PLAYER,
  };
}

function fixture({ deliveriesUnavailable = false, cashUnavailable = false, malformedCash = false,
  routesUnavailable = false, routeOverride = {} as Record<string, unknown>,
  linksUnavailable = false, linkOverride = {} as Record<string, unknown>, locationsUnavailable = false,
  locationOverride = {} as Record<string, unknown>, bulletinOverride = {} as Record<string, unknown>,
  fxUnavailable = false, fxOverride = {} as Record<string, unknown> } = {}) {
  const operations: { name: string; args: Record<string, unknown> }[] = [];
  const scopes: string[] = [];
  const service = {
    async rpc(name: string, args: Record<string, unknown>) {
      operations.push({ name, args });
      if (args.p_player_id !== PLAYER) return { data: [], error: null };
      if (name === "read_story_delivery_contract_links_v1") {
        if (linksUnavailable) return { data: null, error: { code: "PGRST202" } };
        return { data: args.p_delivery_ref === DELIVERY ? [{
          contract_key: STORY_CONTRACT, story_contract_ref: STORY_CONTRACT_REF,
          saved_choice: { ...row(), contract_key: STORY_CONTRACT }, ...linkOverride,
        }] : [], error: null };
      }
      if (name === "read_story_fx_chronicle_v1") {
        if (fxUnavailable) return { data: null, error: { code: "PGRST202" } };
        if (args.p_delivery_ref !== DELIVERY) return { data: [], error: null };
        const queued = { receipt_id: FX_RECEIPT, authorized_at: ACKNOWLEDGED, eligible_at: TIME,
          currency_codes: ["ELD", "VAL"], fixing_ref: null, fixing_effective_at: null, fixing_local_date: null,
          fixing_time_zone: null, private_event: OTHER, ...fxOverride };
        const included = { ...queued, receipt_id: OLDER_FX_RECEIPT, authorized_at: OLDER_TIME, eligible_at: OLDER_TIME,
          fixing_ref: FX_FIXING, fixing_effective_at: TIME, fixing_local_date: "2026-12-10", fixing_time_zone: "Asia/Seoul" };
        return { data: args.p_before_eligible_at ? [included] : [queued, included], error: null };
      }
      if (name === "read_story_location_chronicle_v1") {
        if (locationsUnavailable) return { data: null, error: { code: "PGRST202" } };
        if (args.p_delivery_ref !== DELIVERY) return { data: [], error: null };
        const latest = { receipt_id: LOCATION_RECEIPT, public_location_id: "loc_harbour",
          location_name: `East Harbour ${OTHER}`, applied_availability: "closed", applied_at: TIME,
          effect_state: "superseded", command_key: `story_location:${OTHER}:0`, ...locationOverride };
        const earlier = { ...latest, receipt_id: OLDER_LOCATION_RECEIPT, public_location_id: "loc_bay",
          location_name: null, applied_availability: "shortage", effect_state: "unknown" };
        return { data: args.p_before_applied_at ? [earlier] : [latest, earlier], error: null };
      }
      if (name === "read_story_market_bulletin_chronicle_v1") {
        if (args.p_delivery_ref !== DELIVERY) return { data: [], error: null };
        const first = { receipt_id: BULLETIN, headline: "Meridian Port Bulletin",
          explanation: `Officials published cargo guidance. Internal reference ${OTHER}.`, posted_at: TIME,
          shock_id: `story_market_news:${GAME}:${OTHER}:cargo`, magnitude: 0.08, ...bulletinOverride };
        const second = { ...first, receipt_id: OLDER_BULLETIN, headline: "Meridian Exchange Bulletin",
          explanation: "The exchange announced its public schedule." };
        return { data: args.p_before_posted_at ? [second] : [first, second], error: null };
      }
      if (name === "read_story_route_chronicle_v1") {
        if (routesUnavailable) return { data: null, error: { code: "PGRST202" } };
        if (args.p_delivery_ref !== DELIVERY) return { data: [], error: null };
        const current = {
          receipt_id: ROUTE_RECEIPT, public_route_id: "rte_coast", from_location_id: "loc_harbour",
          to_location_id: "loc_bay", from_location_name: "East Harbour", to_location_name: "South Bay",
          applied_status: "restricted", reason: "meridian_disruption", cost_multiplier_basis_points: 13501,
          duration_multiplier_basis_points: 10000, applied_at: TIME, effect_state: "current",
          command_key: `story_route:${OTHER}:0`, route_revision: 3, storyline_event_id: OTHER, ...routeOverride,
        };
        const superseded = {
          ...current, receipt_id: OLDER_ROUTE_RECEIPT, applied_at: OLDER_TIME, effect_state: "superseded",
          applied_status: "closed", from_location_name: null,
        };
        return { data: args.p_before_applied_at ? [superseded] : [current, superseded], error: null };
      }
      if (name === "read_story_cash_chronicle_v1") {
        if (cashUnavailable) return { data: null, error: { code: "PGRST202" } };
        if (args.p_delivery_ref !== DELIVERY) return { data: [], error: null };
        const credit = { receipt_id: CASH_RECEIPT, signed_amount: malformedCash ? 25 : "99999999999999.9998",
          currency_code: "NSV", posted_at: TIME, ledger_entry_id: OTHER, balance_after: "1024.0000" };
        const debit = { receipt_id: OLDER_CASH_RECEIPT, signed_amount: "-0.0001",
          currency_code: "MRD", posted_at: OLDER_TIME };
        return { data: args.p_before_posted_at ? [debit] : [credit, debit], error: null };
      }
      if (name === "read_story_delivery_chronicle_v1") {
        if (deliveriesUnavailable) return { data: null, error: { code: "PGRST202" } };
        const terminal = { delivery_ref: DELIVERY, title: "Council briefing", summary: `Recorded briefing ${OTHER}`,
          delivered_at: TIME, seen_at: TIME, acknowledged_at: ACKNOWLEDGED, dismissed_at: DISMISSED,
          requires_acknowledgement: true, awaiting_acknowledgement: false, storyline_event_id: OTHER };
        const pending = { ...terminal, title: "Earlier briefing", delivery_ref: OLDER_DELIVERY, delivered_at: OLDER_TIME,
          acknowledged_at: null, dismissed_at: null, awaiting_acknowledgement: true };
        return { data: args.p_required_only || args.p_before_delivered_at ? [pending] : [terminal, pending], error: null };
      }
      const second = { ...row(SECOND, "2026-12-10T02:03:04.000006Z"), reviewed_presentation: null,
        progress_status: "completed", reward_issued_at: TIME, review_feedback: null };
      return { data: args.p_before_decided_at ? [second] : [row(), second], error: null };
    },
  };
  const dependencies: PlayerRateLimitDispatchDependencies = {
    readEnvironment: () => ({ ok: true, value: { supabaseUrl: "https://chronicle.invalid", supabaseAnonKey: "test", supabaseServiceRoleKey: "test" } }),
    createServiceClient: () => service as never,
    resolveScope: (request) => resolvePlayerRequestScope(request, {
      hashSessionToken: (token) => Promise.resolve(token),
      resolvePlayerSession: (token) => Promise.resolve({
        ok: true,
        session: { id: token, player_id: token === "other" ? OTHER : PLAYER, game_session_id: GAME,
          status: "active", expires_at: token === "expired" ? "2025-12-10T00:00:00Z" : "2099-12-10T00:00:00Z",
          revoked_at: token === "revoked" ? TIME : null },
        player: { id: token === "other" ? OTHER : PLAYER, game_session_id: GAME, status: "active" },
        gameSession: { id: GAME, status: "active" },
      } as never),
      now: () => new Date(TIME),
    }),
    enforcePostAuth: (input) => {
      equal(input.action, "player.story.chronicle.read");
      equal(input.profile, "read");
      scopes.push(input.scope.activeSessionId);
      return Promise.resolve({ allowed: true, limit: 10, remaining: 9, resetAt: TIME, retryAfterSeconds: 0, limitingDimension: null });
    },
  };
  return { dependencies, operations, scopes };
}

function read(dependencies: PlayerRateLimitDispatchDependencies, token: string | null, query = "", method = "GET") {
  const response = dispatchPlayerStoryChronicle(new Request(`https://chronicle.invalid${PATH}${query}`, {
    method, headers: token ? { "x-player-session-token": token } : {},
  }), PATH, dependencies);
  ok(response);
  return response;
}

Deno.test("Story bulletin pages use public receipts and keep publication evidence separate from price movement", async () => {
  const { dependencies, operations } = fixture();
  const query = `?section=bulletins&delivery=${DELIVERY}&limit=1`;
  const response = await read(dependencies, "first-session", query);
  equal(response.status, 200);
  match(response.headers.get("cache-control") ?? "", /no-store/);
  const first = await response.json();
  equal(first.bulletins, [{ receiptId: BULLETIN, headline: "Meridian Port Bulletin",
    explanation: "Officials published cargo guidance. Internal reference [reference omitted].", postedAt: TIME }]);
  equal(first.nextCursor.length, 188);
  const next = await (await read(dependencies, "second-session", `${query}&cursor=${first.nextCursor}`)).json();
  equal(next, { ok: true, bulletins: [{ receiptId: OLDER_BULLETIN, headline: "Meridian Exchange Bulletin",
    explanation: "The exchange announced its public schedule.", postedAt: TIME }], nextCursor: null });
  equal(operations[1], { name: "read_story_market_bulletin_chronicle_v1", args: {
    p_game_session_id: GAME, p_player_id: PLAYER, p_delivery_ref: DELIVERY, p_limit: 2,
    p_before_posted_at: TIME, p_before_receipt_ref: BULLETIN,
  } });
  equal((await read(dependencies, "first-session", `?section=bulletins&delivery=${OLDER_DELIVERY}&cursor=${first.nextCursor}`)).status, 400);
  equal((await read(dependencies, "first-session", `?section=locations&delivery=${DELIVERY}&cursor=${first.nextCursor}`)).status, 400);
  equal((await (await read(dependencies, "other", query)).json()).bulletins, []);
  equal((await (await read(dependencies, "first-session", `?section=bulletins&delivery=${OLDER_DELIVERY}`)).json()).bulletins, []);
  const invalid = fixture({ bulletinOverride: { receipt_id: OTHER } });
  equal((await read(invalid.dependencies, "first-session", query)).status, 503);
  equal((await read(invalid.dependencies, "first-session", `?section=routes&delivery=${DELIVERY}`)).status, 200);
});

Deno.test("Story location history separates the recorded result from present status across tied receipt pages", async () => {
  const { dependencies, operations } = fixture();
  const query = `?section=locations&delivery=${DELIVERY}&limit=1`;
  const response = await read(dependencies, "first-session", query);
  equal(response.status, 200);
  match(response.headers.get("cache-control") ?? "", /no-store/);
  const first = await response.json();
  equal(first.locations, [{ receiptId: LOCATION_RECEIPT, locationId: "loc_harbour",
    locationName: "East Harbour [reference omitted]", appliedAvailability: "closed", appliedAt: TIME,
    effectState: "superseded" }]);
  const next = await (await read(dependencies, "second-session", `${query}&cursor=${first.nextCursor}`)).json();
  equal(next, { ok: true, locations: [{ receiptId: OLDER_LOCATION_RECEIPT, locationId: "loc_bay",
    locationName: null, appliedAvailability: "shortage", appliedAt: TIME, effectState: "unknown" }], nextCursor: null });
  equal(operations[1], { name: "read_story_location_chronicle_v1", args: {
    p_game_session_id: GAME, p_player_id: PLAYER, p_delivery_ref: DELIVERY, p_limit: 2,
    p_before_applied_at: TIME, p_before_receipt_ref: LOCATION_RECEIPT,
  } });
  equal((await read(dependencies, "first-session", `?section=locations&delivery=${OLDER_DELIVERY}&cursor=${first.nextCursor}`)).status, 400);
  equal((await read(dependencies, "first-session", `?section=routes&delivery=${DELIVERY}&cursor=${first.nextCursor}`)).status, 400);
  equal((await (await read(dependencies, "other", query)).json()).locations, []);
  equal((await (await read(dependencies, "first-session", `?section=locations&delivery=${OLDER_DELIVERY}`)).json()).locations, []);
  for (const unavailable of [
    { locationsUnavailable: true },
    { locationOverride: { applied_availability: "pending" } },
    { locationOverride: { effect_state: "expired" } },
    { locationOverride: { public_location_id: OTHER } },
  ]) {
    const invalid = fixture(unavailable);
    equal((await read(invalid.dependencies, "first-session", query)).status, 503);
    equal((await read(invalid.dependencies, "first-session", `?section=routes&delivery=${DELIVERY}`)).status, 200);
  }
});

Deno.test("Story FX receipts page by exact eligibility and expose only queued or included fixing facts", async () => {
  const { dependencies, operations } = fixture();
  const query = `?section=fx&delivery=${DELIVERY}&limit=1`;
  const response = await read(dependencies, "first-session", query);
  equal(response.status, 200);
  match(response.headers.get("cache-control") ?? "", /no-store/);
  const first = await response.json();
  equal(first.fx, [{ receiptId: FX_RECEIPT, authorizedAt: ACKNOWLEDGED, eligibleAt: TIME,
    currencyCodes: ["ELD", "VAL"], fixing: null }]);
  const next = await (await read(dependencies, "other-session", `${query}&cursor=${first.nextCursor}`)).json();
  equal(next, { ok: true, fx: [{ receiptId: OLDER_FX_RECEIPT, authorizedAt: OLDER_TIME, eligibleAt: OLDER_TIME,
    currencyCodes: ["ELD", "VAL"], fixing: {
      publicId: FX_FIXING, effectiveAt: TIME, localDate: "2026-12-10", timeZone: "Asia/Seoul",
    } }], nextCursor: null });
  equal(operations[1], { name: "read_story_fx_chronicle_v1", args: {
    p_game_session_id: GAME, p_player_id: PLAYER, p_delivery_ref: DELIVERY,
    p_limit: 2, p_before_eligible_at: TIME, p_before_receipt_ref: FX_RECEIPT,
  } });
  equal((await read(dependencies, "first-session", `?section=fx&delivery=${OLDER_DELIVERY}&cursor=${first.nextCursor}`)).status, 400);
  equal((await (await read(dependencies, "other", query)).json()).fx, []);
  equal((await (await read(dependencies, "first-session", `?section=fx&delivery=${OLDER_DELIVERY}`)).json()).fx, []);
  for (const bad of [
    { fxUnavailable: true },
    { fxOverride: { currency_codes: ["ECO"] } },
    { fxOverride: { currency_codes: ["VAL", "ELD"] } },
    { fxOverride: { fixing_ref: FX_FIXING } },
    { fxOverride: { fixing_ref: FX_FIXING, fixing_effective_at: TIME,
      fixing_local_date: "2026-12-10", fixing_time_zone: "Asia/Seoul" } },
  ]) {
    const invalid = fixture(bad);
    equal((await read(invalid.dependencies, "first-session", query)).status, 503);
    equal((await read(invalid.dependencies, "first-session", "")).status, 200);
  }
});

Deno.test("Player briefing links preserve reviewed Story wording and require an exact scoped delivery selector", async () => {
  const { dependencies, operations } = fixture();
  const query = `?section=linked&delivery=${DELIVERY}`;
  for (const invalid of [
    "?section=linked", `?section=linked&delivery=${PLAYER}`, `${query}&limit=1`,
    `${query}&section=linked`, `${query}&delivery=${OLDER_DELIVERY}`, `${query}&playerId=${OTHER}`,
  ]) equal((await read(dependencies, "first-session", invalid)).status, 400);
  equal((await read(dependencies, null, query)).status, 401);
  equal(operations, []);
  const response = await read(dependencies, "first-session", query);
  equal(response.status, 200);
  match(response.headers.get("cache-control") ?? "", /no-store/);
  const body = await response.json();
  equal(body.nextCursor, null);
  equal(body.linked.length, 1);
  equal(body.linked[0].storyContractRef, STORY_CONTRACT_REF);
  equal(body.linked[0].state, "saved");
  equal(body.linked[0].title, "The council gathers");
  equal(body.linked[0].choice.decidedAt, TIME);
  equal(body.linked[0].choice.presentation.options[0].label, "Share oversight");
  equal(body.linked[0].choice.feedback, "Explain your timeline.");
  for (const hidden of [GAME, PLAYER, OTHER, "hidden_branch", "game_session_id", "player_id"]) {
    ok(!JSON.stringify(body).includes(hidden));
  }
  equal(operations, [{ name: "read_story_delivery_contract_links_v1",
    args: { p_game_session_id: GAME, p_player_id: PLAYER, p_delivery_ref: DELIVERY } }]);
  equal((await (await read(dependencies, "other", query)).json()).linked, []);
  equal((await (await read(dependencies, "first-session", `?section=linked&delivery=${OLDER_DELIVERY}`)).json()).linked, []);
  for (const invalid of [
    fixture({ linksUnavailable: true }),
    fixture({ linkOverride: { saved_choice: row() } }),
    fixture({ linkOverride: { story_contract_ref: PLAYER } }),
  ]) equal((await read(invalid.dependencies, "first-session", query)).status, 503);
});

Deno.test("the scoped Story Chronicle preserves its first saved wording and exact cursor across independent sign-ins", async () => {
  const { dependencies, operations, scopes } = fixture();
  const response = await read(dependencies, "first-session", "?limit=1");
  equal(response.status, 200);
  match(response.headers.get("cache-control") ?? "", /no-store/);
  const first = await response.json();
  equal(first.choices[0].decidedAt, TIME);
  equal(first.choices[0].presentation.options[0].label, "Share oversight");
  equal(first.choices[0].reviewState, "revision_requested");
  equal(first.choices[0].trustAdjustmentRecorded, true);
  for (const excluded of [GAME, PLAYER, OTHER, "hidden_branch", "game_session_id", "player_id"]) {
    ok(!JSON.stringify(first).includes(excluded));
  }
  const next = await read(dependencies, "separate-session", `?limit=1&cursor=${first.nextCursor}`);
  const page = await next.json();
  equal(next.status, 200);
  equal(page.choices[0].presentation, null);
  equal(page.choices[0].rewardIssuedAt, TIME);
  equal(page.choices[0].reviewState, "approved");
  equal(page.nextCursor, null);
  equal(scopes, ["first-session", "separate-session"]);
  equal(operations.map((operation) => operation.name), ["read_story_chronicle_v1", "read_story_chronicle_v1"]);
  equal(operations[1].args, { p_game_session_id: GAME, p_player_id: PLAYER, p_limit: 2,
    p_before_decided_at: TIME, p_before_decision_key: FIRST, p_before_version: 1 });
  equal((await (await read(dependencies, "other", `?cursor=${first.nextCursor}`)).json()).choices, []);
  equal(operations[2].args.p_player_id, OTHER);
});

Deno.test("Story cash history pages exact signed ledger receipts only within the requested delivery and active player", async () => {
  const { dependencies, operations } = fixture();
  const query = `?section=cash&delivery=${DELIVERY}&limit=1`;
  equal((await read(dependencies, null, query)).status, 401);
  equal((await read(dependencies, "expired", query)).status, 401);
  equal((await read(dependencies, "first-session", query, "POST")).status, 405);
  equal(operations, []);

  const response = await read(dependencies, "first-session", query);
  equal(response.status, 200);
  match(response.headers.get("cache-control") ?? "", /no-store/);
  const first = await response.json();
  equal(first.cash, [{ receiptId: CASH_RECEIPT, signedAmount: "99999999999999.9998", currencyCode: "NSV", postedAt: TIME }]);
  const next = await read(dependencies, "separate-session", `${query}&cursor=${first.nextCursor}`);
  equal(await next.json(), { ok: true, cash: [
    { receiptId: OLDER_CASH_RECEIPT, signedAmount: "-0.0001", currencyCode: "MRD", postedAt: OLDER_TIME },
  ], nextCursor: null });
  equal(operations, [
    { name: "read_story_cash_chronicle_v1", args: { p_game_session_id: GAME, p_player_id: PLAYER,
      p_delivery_ref: DELIVERY, p_limit: 2, p_before_posted_at: null, p_before_receipt_ref: null } },
    { name: "read_story_cash_chronicle_v1", args: { p_game_session_id: GAME, p_player_id: PLAYER,
      p_delivery_ref: DELIVERY, p_limit: 2, p_before_posted_at: TIME, p_before_receipt_ref: CASH_RECEIPT } },
  ]);
  for (const invalid of [
    `?section=cash&delivery=${OLDER_DELIVERY}&cursor=${first.nextCursor}`,
    `?section=deliveries&cursor=${first.nextCursor}`, `?cursor=${first.nextCursor}`,
    "?section=cash", `?section=cash&delivery=${PLAYER}`,
    `${query}&delivery=${OLDER_DELIVERY}`, `${query}&filter=required`, `${query}&cursor=x`,
  ]) {
    equal((await read(dependencies, "first-session", invalid)).status, 400);
  }
  equal(operations.length, 2);
  equal(await (await read(dependencies, "other", query)).json(), { ok: true, cash: [], nextCursor: null });
  equal(await (await read(dependencies, "first-session", `?section=cash&delivery=${OLDER_DELIVERY}`)).json(),
    { ok: true, cash: [], nextCursor: null });
});

Deno.test("Story cash read failures leave saved choices and delivery history available", async () => {
  for (const options of [{ cashUnavailable: true }, { malformedCash: true }]) {
    const { dependencies } = fixture(options);
    const response = await read(dependencies, "first-session", `?section=cash&delivery=${DELIVERY}`);
    equal(response.status, 503);
    const { error } = await response.json();
    equal(error.code, "story_cash_history_unavailable");
    equal(error.retryable, true);
    equal((await read(dependencies, "first-session")).status, 200);
    equal((await read(dependencies, "first-session", "?section=deliveries&filter=required")).status, 200);
  }
});

Deno.test("Player route receipts follow session scope and exact delivery-bound cursors without leaking provenance", async () => {
  const { dependencies, operations } = fixture();
  const query = `?section=routes&delivery=${DELIVERY}&limit=1`;
  equal((await read(dependencies, null, query)).status, 401);
  equal((await read(dependencies, "revoked", query)).status, 401);
  equal((await read(dependencies, "first-session", query, "POST")).status, 405);
  equal(operations, []);

  const response = await read(dependencies, "first-session", query);
  equal(response.status, 200);
  match(response.headers.get("cache-control") ?? "", /no-store/);
  const first = await response.json();
  const receipt = {
    receiptId: ROUTE_RECEIPT, routeId: "rte_coast", fromLocationId: "loc_harbour", toLocationId: "loc_bay",
    fromLocationName: "East Harbour", toLocationName: "South Bay", appliedStatus: "restricted",
    reason: "meridian_disruption", costMultiplierBasisPoints: 13501, durationMultiplierBasisPoints: 10000,
    appliedAt: TIME, effectState: "current",
  };
  equal(first.routes, [receipt]);
  const next = await read(dependencies, "separate-session", `${query}&cursor=${first.nextCursor}`);
  equal(await next.json(), { ok: true, routes: [
    { ...receipt, receiptId: OLDER_ROUTE_RECEIPT, appliedAt: OLDER_TIME, appliedStatus: "closed",
      effectState: "superseded", fromLocationName: null },
  ], nextCursor: null });
  equal(operations, [
    { name: "read_story_route_chronicle_v1", args: { p_game_session_id: GAME, p_player_id: PLAYER,
      p_delivery_ref: DELIVERY, p_limit: 2, p_before_applied_at: null, p_before_receipt_ref: null } },
    { name: "read_story_route_chronicle_v1", args: { p_game_session_id: GAME, p_player_id: PLAYER,
      p_delivery_ref: DELIVERY, p_limit: 2, p_before_applied_at: TIME, p_before_receipt_ref: ROUTE_RECEIPT } },
  ]);

  const cashPage = await (await read(dependencies, "first-session", `?section=cash&delivery=${DELIVERY}&limit=1`)).json();
  for (const invalid of [
    `${query}&cursor=${cashPage.nextCursor}`,
    `?section=cash&delivery=${DELIVERY}&cursor=${first.nextCursor}`,
    `?section=routes&delivery=${OLDER_DELIVERY}&cursor=${first.nextCursor}`,
    `?section=deliveries&cursor=${first.nextCursor}`, `?cursor=${first.nextCursor}`,
    `${query}&filter=required`, `${query}&section=routes`, `?section=routes&delivery=${OTHER}`,
  ]) equal((await read(dependencies, "first-session", invalid)).status, 400);
  equal(operations.length, 3);
  equal(await (await read(dependencies, "other", query)).json(), { ok: true, routes: [], nextCursor: null });
});

Deno.test("Unavailable and malformed World reads leave other Story history sections available", async () => {
  for (const options of [
    { routesUnavailable: true },
    { routeOverride: { effect_state: "probably_current" } },
    { routeOverride: { cost_multiplier_basis_points: 50001 } },
    { routeOverride: { applied_at: "2026-12-10T02:03:04Z" } },
  ]) {
    const { dependencies } = fixture(options);
    const response = await read(dependencies, "first-session", `?section=routes&delivery=${DELIVERY}`);
    equal(response.status, 503);
    const { error } = await response.json();
    equal(error.code, "story_route_history_unavailable");
    equal(error.retryable, true);
    for (const query of ["", "?section=deliveries", `?section=cash&delivery=${DELIVERY}`]) {
      equal((await read(dependencies, "first-session", query)).status, 200);
    }
  }

  const { dependencies } = fixture({ routeOverride: { effect_state: "unknown", from_location_name: `Port ${OTHER}` } });
  const response = await read(dependencies, "first-session", `?section=routes&delivery=${DELIVERY}&limit=1`);
  equal(response.status, 200);
  const { routes } = await response.json();
  equal(routes[0].effectState, "unknown");
  equal(routes[0].fromLocationName, "Port [reference omitted]");
});

Deno.test("Story Chronicle denies invalid sessions and scope and validates repeated or malformed page inputs", async () => {
  const { dependencies, operations } = fixture();
  equal((await read(dependencies, null)).status, 401);
  equal((await read(dependencies, "expired")).status, 401);
  equal((await read(dependencies, "revoked")).status, 401);
  equal((await read(dependencies, "first-session", `?gameSessionId=${OTHER}`)).status, 401);
  for (const query of ["?limit=0", "?limit=51", "?limit=1&limit=2", "?cursor=x", "?cursor=", `?playerId=${OTHER}`]) {
    equal((await read(dependencies, "first-session", query)).status, 400);
  }
  equal((await read(dependencies, "first-session", "", "POST")).status, 405);
  equal(operations, []);
  equal(readStoryChronicleQuery(new URLSearchParams()), { limit: 12, before: null });
  equal(readPlayerStoryChronicleRoute("/functions/v1/player-api" + PATH), { kind: "list" });
  equal(readPlayerStoryChronicleRoute("/functions/v1/classroom-api" + PATH), { kind: "list" });
  equal(readPlayerStoryChronicleRoute("/spoof" + PATH), null);
  equal(readPlayerStoryChronicleRoute(PATH + "/extra"), null);
});

Deno.test("Story delivery pages preserve independent terminal timestamps and scoped precise cursors", async () => {
  const { dependencies, operations } = fixture();
  const response = await read(dependencies, "first-session", "?section=deliveries&limit=1");
  equal(response.status, 200);
  const first = await response.json();
  equal(first.deliveries[0], { deliveryId: DELIVERY, deliveredAt: TIME, title: "Council briefing",
    summary: "Recorded briefing [reference omitted]", seenAt: TIME, acknowledgedAt: ACKNOWLEDGED,
    dismissedAt: DISMISSED, requiresAcknowledgement: true, awaitingAcknowledgement: false });
  match(first.nextCursor, /^[a-zA-Z0-9_-]+$/u);
  ok(!JSON.stringify(first).includes(OTHER));

  const next = await read(dependencies, "separate-session", `?section=deliveries&limit=1&cursor=${first.nextCursor}`);
  equal(next.status, 200);
  const second = await next.json();
  equal(second.deliveries[0].deliveredAt, OLDER_TIME);
  equal(second.deliveries[0].awaitingAcknowledgement, true);
  equal(second.nextCursor, null);
  equal(operations[1], { name: "read_story_delivery_chronicle_v1", args: {
    p_game_session_id: GAME, p_player_id: PLAYER, p_limit: 2, p_before_delivered_at: TIME,
    p_before_delivery_ref: DELIVERY, p_required_only: false,
  } });

  equal((await (await read(dependencies, "other", `?section=deliveries&cursor=${first.nextCursor}`)).json()).deliveries, []);
  equal(operations[2].args.p_player_id, OTHER);
  const required = await read(dependencies, "first-session", "?section=deliveries&filter=required");
  equal((await required.json()).deliveries.map((entry: { deliveryId: string }) => entry.deliveryId), [OLDER_DELIVERY]);
  equal(operations[3].args.p_required_only, true);

  for (const query of [
    `?section=deliveries&filter=required&cursor=${first.nextCursor}`, `?cursor=${first.nextCursor}`,
    "?section=deliveries&section=deliveries", "?section=deliveries&filter=unread", "?filter=required",
  ]) equal((await read(dependencies, "first-session", query)).status, 400);
  equal(operations.length, 4);
});

Deno.test("Delivery history migration can be unavailable independently of saved Story choices", async () => {
  const { dependencies } = fixture({ deliveriesUnavailable: true });
  const deliveries = await read(dependencies, "first-session", "?section=deliveries");
  equal(deliveries.status, 503);
  equal((await deliveries.json()).error.code, "story_delivery_history_unavailable");
  const choices = await read(dependencies, "first-session");
  equal(choices.status, 200);
  equal((await choices.json()).choices[0].contractKey, CONTRACT);
});
