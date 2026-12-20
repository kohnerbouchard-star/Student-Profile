import assert from "node:assert/strict";
import { readStaffAttendanceScanRequestBody } from "../../../src/domains/attendance/api/attendanceHttpHelpers.ts";
import { recordAttendanceScanForAuthorizedStaff } from "../../../src/domains/attendance/application/recordAttendanceForAuthorizedStaff.ts";
import { handlePlayerBankingPublicRequest } from "../../../src/domains/economy/api/playerBankingPublicHttpHandler.ts";
import { handlePlayerSessionBootstrapRequest } from "../../../src/domains/players/api/playerSessionBootstrapHttpHandler.ts";
import { sha256Hex } from "../../../src/platform/supabase/edgeCrypto.ts";
import type { EdgeSupabaseClient } from "../../../src/platform/supabase/edgeStaffSession.ts";

type Row = Record<string, unknown>;
const SCAN_AT = "2026-12-16T04:00:00.000Z";
const READ_AT = "2026-12-16T04:01:00.000Z";
const WEST = "00000000-0000-4000-8000-000000000101";
const EAST = "00000000-0000-4000-8000-000000000102";
const PLAYER = "00000000-0000-4000-8000-000000000301";
const OTHER_PLAYER = "00000000-0000-4000-8000-000000000302";
const STAFF = "00000000-0000-4000-8000-000000000201";
const KEY = "synthetic-attendance-original-001";
const CARD = "SYNTHETIC-CARD-302";
const WEST_TOKEN = "ps_synthetic_west_attendance";
const EAST_TOKEN = "ps_synthetic_east_attendance";

function fixtureQuery(initial: Row[]) {
  let rows = initial;
  const query = {
    select() {
      return query;
    },
    eq(key: string, value: unknown) {
      rows = rows.filter((row) => row[key] === value);
      return query;
    },
    in(key: string, values: unknown[]) {
      rows = rows.filter((row) => values.includes(row[key]));
      return query;
    },
    lte(key: string, value: string) {
      rows = rows.filter((row) =>
        typeof row[key] === "string" && row[key] <= value
      );
      return query;
    },
    order() {
      return query;
    },
    limit(count: number) {
      rows = rows.slice(0, count);
      return query;
    },
    maybeSingle() {
      assert.ok(rows.length <= 1, "Unexpected multiple matching fixture rows");
      return Promise.resolve({ data: rows[0] ?? null, error: null });
    },
    then(resolve: (result: { data: Row[]; error: null }) => void) {
      resolve({ data: rows, error: null });
    },
  };
  return query;
}

async function fixture() {
  const player = (gameId: string, id: string, card: string) => ({
    id,
    game_session_id: gameId,
    player_identifier: card,
    player_identifier_normalized: card,
    display_name: "Synthetic Player",
    roster_label: null,
    status: "active",
  });
  const session = async (gameId: string, playerId: string, token: string) => ({
    id: `fixture-session-${token}`,
    game_session_id: gameId,
    player_id: playerId,
    session_token_hash: await sha256Hex(token),
    status: "active",
    expires_at: "2099-01-01T00:00:00Z",
    revoked_at: null as string | null,
  });
  const westSession = await session(WEST, PLAYER, WEST_TOKEN);
  const eastSession = await session(EAST, OTHER_PLAYER, EAST_TOKEN);
  const checking = (gameId: string, playerId: string) => ({
    game_session_id: gameId,
    player_id: playerId,
    account_type: "checking",
    currency_code: "ECO",
    balance: 10,
  });
  const tables = {
    player_sessions: [westSession, eastSession],
    game_sessions: [WEST, EAST].map((id) => ({
      id,
      name: "Fixture class",
      status: "active",
    })),
    players: [
      player(WEST, PLAYER, CARD),
      player(EAST, OTHER_PLAYER, "SYNTHETIC-OTHER-CARD"),
    ],
    game_settings: [
      {
        game_session_id: WEST,
        attendance_window: {
          timezone: "America/Los_Angeles",
          presentRewardAmount: 2.75,
        },
      },
      {
        game_session_id: EAST,
        attendance_window: { timezone: "Asia/Seoul", presentRewardAmount: 1 },
      },
    ],
    account_balances: [checking(WEST, PLAYER), checking(EAST, OTHER_PLAYER)],
    player_attendance_records: [] as Row[],
    player_access_credentials: [] as Row[],
  } satisfies Record<string, Row[]>;
  const ledger: Row[] = [];
  let receipt: { requestPayload: unknown; body: Row } | null = null;
  let writes = 0;

  const client = {
    from(table: keyof typeof tables) {
      assert.ok(
        Object.hasOwn(tables, table),
        `Unexpected fixture table ${table}`,
      );
      return fixtureQuery(tables[table]);
    },
    rpc(name: string, args: Row) {
      const result = (data: unknown[]) =>
        Promise.resolve({ data, error: null });
      if (name === "admin_read_mutation_replay_v1") {
        assert.equal(args.p_game_session_id, WEST);
        assert.equal(args.p_staff_user_id, STAFF);
        const original = args.p_idempotency_key === KEY ? receipt : null;
        if (!original) return result([{ has_replay: false }]);
        assert.deepEqual(args.p_request_payload, original.requestPayload);
        return result([{
          has_replay: true,
          response_status: 200,
          response_body: original.body,
        }]);
      }
      if (name === "admin_record_attendance_v1") {
        assert.equal(++writes, 1, "The replay must never enter the write RPC");
        assert.equal(args.p_game_session_id, WEST);
        assert.equal(args.p_staff_user_id, STAFF);
        assert.equal(args.p_player_id, PLAYER);
        assert.equal(args.p_idempotency_key, KEY);
        assert.equal(args.p_attendance_date, "2026-12-15");
        assert.equal(args.p_status, "present");
        assert.equal(args.p_reward_amount, 2.75);
        assert.equal(args.p_currency_code, "ECO");
        const attendance = {
          attendance_id: "fixture-attendance",
          attendance_date: args.p_attendance_date,
          attendance_status: args.p_status,
          clocked_in_at: SCAN_AT,
          was_created: true,
          ledger_entry_id: "fixture-credit",
          reward_amount: args.p_reward_amount,
          currency_code: args.p_currency_code,
        };
        // This fixture applies the RPC's single confirmed effect in memory.
        tables.player_attendance_records.push({
          game_session_id: WEST,
          player_id: PLAYER,
          attendance_date: args.p_attendance_date,
          status: args.p_status,
          clocked_in_at: SCAN_AT,
        });
        tables.account_balances[0].balance += Number(args.p_reward_amount);
        ledger.push({
          game_session_id: WEST,
          player_id: PLAYER,
          account_type: "checking",
          amount: args.p_reward_amount,
          currency_code: args.p_currency_code,
          entry_type: "credit",
          source_domain: "attendance",
          source_action: "staff_scan_reward",
          created_at: SCAN_AT,
        });
        receipt = {
          requestPayload: args.p_request_payload,
          body: { attendance, context: args.p_response_context },
        };
        return result([{
          response_status: 200,
          was_replayed: false,
          response_body: receipt.body,
        }]);
      }
      const inScope = (row: Row) =>
        row.game_session_id === args.p_game_session_id &&
        row.player_id === args.p_player_id;
      if (name === "list_player_bank_accounts_v1") {
        const data = tables.account_balances.filter(inScope).map((account) => ({
          account_key: `bac_${
            (account.player_id === PLAYER ? "a" : "b").repeat(32)
          }`,
          account_kind: account.account_type,
          currency_code: account.currency_code,
          posted_amount: String(account.balance),
          held_amount: "0",
          available_amount: String(account.balance),
        }));
        return { select: () => result(data) };
      }
      if (name === "list_player_bank_activity_v1") {
        return result(ledger.filter(inScope));
      }
      throw new Error(`Unexpected fixture RPC ${name}`);
    },
  } as unknown as EdgeSupabaseClient;

  return { client, westSession, getWrites: () => writes };
}

Deno.test("One Staff scan flows to only the matching Player Profile and Banking read", async () => {
  const { client, westSession, getWrites } = await fixture();
  const dependencies = {
    createServiceClient: () => client,
    readEnvironment: () => ({
      ok: true as const,
      value: {
        supabaseUrl: "http://127.0.0.1",
        supabaseAnonKey: "fixture",
        supabaseServiceRoleKey: "fixture",
      },
    }),
  };
  const readRequest = (path: string, token: string) =>
    new Request(`https://example.test${path}`, {
      headers: { "x-player-session-token": token },
    });
  const readProfile = (token: string) =>
    handlePlayerSessionBootstrapRequest(
      readRequest("/players/me", token),
      { ...dependencies, now: () => Date.parse(READ_AT) },
    );
  const readBank = (token: string) =>
    handlePlayerBankingPublicRequest(
      readRequest("/players/me/ledger", token),
      { ...dependencies, now: () => READ_AT },
    );
  const scan = async (key: string, body: Row, now = SCAN_AT) =>
    recordAttendanceScanForAuthorizedStaff(
      {
        gameSessionId: WEST,
        staffUserId: STAFF,
        identity: { idempotencyKey: key, requestId: key },
        body: await readStaffAttendanceScanRequestBody(
          new Request("https://example.test/attendance/scan", {
            method: "POST",
            body: JSON.stringify(body),
          }),
        ),
      },
      client,
      {
        now: () => new Date(now),
        deriveCredentialLookupDigest: () => Promise.resolve("c".repeat(64)),
      },
    );

  const initialProfile = await readProfile(WEST_TOKEN);
  const initialBank = await readBank(WEST_TOKEN);
  assert.equal(initialProfile.status, 200);
  assert.equal(initialBank.status, 200);
  assert.equal(
    (await initialProfile.json()).attendance.today.state,
    "not_recorded",
  );
  assert.deepEqual((await initialBank.json()).ledgerEntries, []);

  const scope = {
    deviceTimezone: "America/Los_Angeles",
    expectedAttendanceDate: "2026-12-15",
  };
  const original = await scan(KEY, { ...scope, playerId: CARD });
  assert.equal(original.replayed, false);
  assert.equal(original.attendance.reward_amount, 2.75);
  const recovered = await scan(KEY, {
    ...scope,
    originalPlayerId: CARD,
    recoverOnly: true,
  }, "2026-12-17T07:00:00Z");
  assert.equal(recovered.replayed, true);
  assert.deepEqual(recovered.attendance, original.attendance);
  await assert.rejects(
    () =>
      scan("synthetic-rejected-card", { ...scope, playerId: "UNKNOWN-CARD" }),
    { code: "player_not_found" },
  );
  assert.equal(getWrites(), 1);

  const profile = await readProfile(WEST_TOKEN);
  const bank = await readBank(WEST_TOKEN);
  assert.equal(profile.status, 200);
  assert.equal(bank.status, 200);
  const profileBody = await profile.json();
  assert.deepEqual(profileBody.attendance.today, {
    state: "recorded",
    attendanceDate: "2026-12-15",
    timezone: "America/Los_Angeles",
    status: "present",
    clockedInAt: SCAN_AT,
  });
  const bankBody = await bank.json();
  assert.deepEqual(bankBody.ledgerEntries, [{
    entryKey: "ledger_1",
    accountType: "checking",
    amount: 2.75,
    currencyCode: "ECO",
    entryType: "credit",
    sourceDomain: "attendance",
    sourceAction: "staff_scan_reward",
    createdAt: SCAN_AT,
  }]);
  assert.equal(bankBody.currentBalances[0].postedAmount, 12.75);
  assert.doesNotMatch(
    JSON.stringify([profileBody, bankBody]),
    new RegExp(`${WEST}|${PLAYER}|${KEY}`),
  );

  // A separate signed-in class sees its own day and receives no credit.
  const otherProfile = await readProfile(EAST_TOKEN);
  const otherBank = await readBank(EAST_TOKEN);
  assert.equal(otherProfile.status, 200);
  assert.equal(otherBank.status, 200);
  assert.deepEqual((await otherProfile.json()).attendance.today, {
    state: "not_recorded",
    attendanceDate: "2026-12-16",
    timezone: "Asia/Seoul",
  });
  const otherBankBody = await otherBank.json();
  assert.deepEqual(otherBankBody.ledgerEntries, []);
  assert.equal(otherBankBody.currentBalances[0].postedAmount, 10);

  westSession.revoked_at = READ_AT;
  assert.equal((await readProfile(WEST_TOKEN)).status, 401);
  assert.equal((await readBank(WEST_TOKEN)).status, 401);
});
