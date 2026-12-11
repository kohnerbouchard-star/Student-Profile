import { deepStrictEqual as equal, ok, rejects } from "node:assert/strict";
import { readPendingStoryChoices } from "../../../src/domains/contracts/infrastructure/supabasePendingStoryChoicesReader.ts";
import { storyContractReference } from "../../../src/domains/storylines/index.ts";

const scope = { gameSessionId: "10000000-0000-4000-8000-000000000001", playerId: "player-a" };
const now = "2026-12-11T02:00:00.123456Z";
const deadline = "2026-12-14T03:00:30.123456Z";
const previous = "2026-12-10T02:00:00.123456Z";
const compare = "contract.meridian.compare-financing-governance.v1";
const status = "contract.meridian.belonging-long-term-status-decision.v1";
const route = { id: "contract-a", contract_key: compare };
const second = { id: "contract-b", contract_key: status };

type Row = Record<string, unknown>;

function contract(row: Row): Row {
  return {
    game_session_id: scope.gameSessionId, source_type: "system",
    title: "Current title", description: "Review the recorded question.", instructions: "Select an option.", category: "story",
    status: "active", visibility: "public", targeting_payload: {}, requirements_payload: {}, reward_payload: {},
    completion_mode: "manual_review", published_at: previous, deadline_at: deadline, expires_at: null,
    metadata: {}, created_at: previous, updated_at: previous, ...row,
  };
}

function progress(id: string, override: Row = {}): Row {
  return {
    id: `progress-${id}`, game_session_id: scope.gameSessionId, player_id: scope.playerId, contract_id: id,
    status: "in_progress", evidence_payload: {}, result_payload: {}, submitted_at: null,
    completed_at: null, reward_issued_at: null, created_at: previous, updated_at: previous, ...override,
  };
}

function presentation(contractKey: string, title: string) {
  const option = {
    optionKey: "first_option", label: "First option", detail: "A substantive option",
    characterReaction: "Proceed with care.", rationalePrompt: "Explain your choice.",
  };
  return {
    contract_key: contractKey,
    presentation: {
      presentationVersion: `stp_${"a".repeat(64)}`, decisionKey: "meridian_fixture", sceneTitle: title,
      speakerRole: "Council", question: "What should happen next?",
      options: [option, { ...option, optionKey: "second_option" }],
    },
  };
}

function fixture({
  contracts = [contract(route), contract(second)],
  progressRows = [progress(String(route.id)), progress(String(second.id))],
  decisions = [{ contract_id: second.id, game_session_id: scope.gameSessionId, player_id: scope.playerId }],
  hasCountry = true,
  failures = [] as string[],
  presentations = [presentation(compare, "A Question of Priorities"), presentation(status, "What Comes After")],
} = {}) {
  const calls: { table: string; filters: Record<string, unknown> }[] = [];
  const byTable: Record<string, Row[]> = {
    players: [{ id: scope.playerId, game_session_id: scope.gameSessionId, status: "active", roster_label: "North Class" }],
    player_contract_progress: progressRows,
    player_country_assignments: hasCountry ? [{ game_session_id: scope.gameSessionId, player_id: scope.playerId,
      status: "active", country_profile_id: "country-a" }] : [],
    country_profiles: [{ id: "country-a", country_code: "MER" }],
    game_session_contracts: contracts,
    player_story_decisions: decisions,
  };

  const client = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const result = (single: boolean) => {
        calls.push({ table, filters: { ...filters } });
        if (failures.includes(table)) return { data: null, error: { message: "fixture failure" } };
        const rows = byTable[table].filter((row) => Object.entries(filters).every(([key, value]) =>
          Array.isArray(value) ? value.includes(row[key]) : row[key] === value));
        return { data: single ? rows[0] ?? null : rows, error: null };
      };
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => { filters[key] = value; return query; },
        in: (key: string, values: readonly unknown[]) => { filters[key] = values; return query; },
        order: () => query,
        limit: () => query,
        maybeSingle: () => Promise.resolve(result(true)),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result(false)).then(resolve),
      };
      return query;
    },
    rpc(name: string, args: { p_contract_keys: string[] }) {
      equal(name, "read_story_decision_presentations_v1");
      return Promise.resolve({ data: presentations.filter((row) => args.p_contract_keys.includes(row.contract_key)), error: null });
    },
  };
  return { read: (linked?: ReadonlyMap<string, string>) => readPendingStoryChoices(client as never, scope, now, linked), calls };
}

Deno.test("Staff pending shows an accepted current first Story choice and excludes a prior saved choice without a snapshot", async () => {
  const { read, calls } = fixture();
  equal(await read(), {
    ok: true, pending: [{ contractKey: compare, title: "A Question of Priorities", deadlineAt: deadline, expiresAt: null }],
    nextCursor: null,
  });
  equal(calls.find(({ table }) => table === "player_story_decisions")?.filters,
    { game_session_id: scope.gameSessionId, player_id: scope.playerId, contract_id: [route.id, second.id] });
  equal(calls.find(({ table }) => table === "players")?.filters, { game_session_id: scope.gameSessionId, id: scope.playerId });
  equal(calls.filter(({ table }) => table === "game_session_contracts").map(({ filters }) => filters.contract_key),
    [[compare, status], [compare, status]]);
  equal(calls.filter(({ table }) => table === "player_contract_progress").map(({ filters }) => filters.contract_id),
    [route.id, second.id]);
});

Deno.test("Staff pending filters unavailable Contracts, unaccepted offers and submitted revisions", async () => {
  const targeted = contract({ ...route, visibility: "targeted", targeting_payload: { countryCodes: ["MER"] } });
  for (const options of [
    { progressRows: [progress(String(route.id), { status: "available" })] },
    { progressRows: [progress(String(route.id), { submitted_at: previous })] },
    { progressRows: [progress(String(route.id), { evidence_payload: { storyDecision: { optionKey: "first_option" } } })] },
    { contracts: [contract({ ...route, expires_at: previous })] },
    { contracts: [targeted], hasCountry: false },
    { contracts: [contract({ ...route, game_session_id: "class-b" })] },
  ]) equal(await fixture(options).read(), { ok: true, pending: [], nextCursor: null });

  equal((await fixture({ contracts: [targeted] }).read()).pending.map((entry) => entry.contractKey), [compare]);
});

Deno.test("Linked pending only reads progress and presents the exact Story event Contract", async () => {
  const id = "10000000-0000-4000-8000-000000000002";
  const event = "10000000-0000-4000-8000-000000000003";
  const unrelated = "10000000-0000-4000-8000-000000000004";
  const reference = await storyContractReference({
    gameSessionId: scope.gameSessionId, id, sourceId: event, sourceType: "story_event", contractKey: compare,
  });
  equal(reference, "scl_c2130590f8cce27e86fe75ab7c4cc1ad09dae2abf7ad9b60faa55333fa11821e");
  ok(reference);
  const links = new Map([[compare, reference]]);
  const origin = contract({ id, contract_key: compare, source_type: "story_event", source_id: event });
  const { read, calls } = fixture({ contracts: [origin, contract(second)], progressRows: [progress(id)] });
  equal((await read(links)).pending.map((entry) => entry.contractKey), [compare]);
  equal(calls.filter(({ table }) => table === "game_session_contracts").map(({ filters }) => filters.contract_key),
    [[compare], [compare]]);
  equal(calls.filter(({ table }) => table === "player_contract_progress").map(({ filters }) => filters.contract_id), [id]);

  for (const changed of [
    { ...origin, source_type: "system" },
    { ...origin, source_id: unrelated },
    { ...origin, id: unrelated },
  ]) {
    const other = fixture({ contracts: [changed], progressRows: [progress(id)] });
    equal((await other.read(links)).pending, []);
    equal(other.calls.filter(({ table }) => table === "player_contract_progress"), []);
  }
  const noLinks = fixture();
  equal((await noLinks.read(new Map())).pending, []);
  equal(noLinks.calls, []);
});

Deno.test("Missing presentation or failed country or saved-choice lookup keeps Staff pending unavailable", async () => {
  for (const options of [{ presentations: [] }, { failures: ["player_story_decisions"] },
    { failures: ["player_country_assignments"] }]) {
    await rejects(fixture(options).read, { code: "pending_story_choices_unavailable", status: 503 });
  }
});
