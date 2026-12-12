import {
  jsonError,
  jsonResponse,
} from "../../../platform/supabase/edgeResponse.ts";
import {
  type EdgeSupabaseClient,
  readSupabaseEnv,
  type SupabaseEnv,
} from "../../../platform/supabase/edgeStaffSession.ts";
import { sha256Hex } from "../../../platform/supabase/edgeCrypto.ts";
import { readBalanceNumber } from "../../../platform/supabase/edgeParsing.ts";
import { readPlayerAttendanceToday } from "../../attendance/index.ts";
import {
  invalidPlayerSessionResponse,
  readPlayerSessionTokenFromRequest,
} from "./playerSessionHttpHelpers.ts";
import {
  isBrowserSafePlayerIdentifier,
  type PlayerSessionBootstrapBody,
  type PlayerSessionCountry,
} from "../contracts/playerBrowserSessionContracts.ts";

interface PlayerSessionBootstrapDependencies {
  readonly createServiceClient: (env: SupabaseEnv) => EdgeSupabaseClient;
  readonly readEnvironment?: typeof readSupabaseEnv;
  readonly hashSessionToken?: typeof sha256Hex;
  readonly now?: () => number;
}

interface AccountBalanceRow {
  readonly account_type: string;
  readonly balance: number | string;
  readonly currency_code: string;
}

function normalizedCurrencyCode(value: unknown): string {
  const code = String(value ?? "").trim().toUpperCase();
  return /^[A-Z]{3,8}$/.test(code) ? code : "";
}

interface AssignedCountryRead {
  readonly currencyCode: string;
  readonly assignment?: PlayerSessionCountry | null;
}

async function readAssignedCountry(
  client: EdgeSupabaseClient,
  gameSessionId: string,
  playerId: string,
): Promise<AssignedCountryRead> {
  try {
    const assignment = await client.from("player_country_assignments")
      .select("country_profile_id")
      .eq("game_session_id", gameSessionId)
      .eq("player_id", playerId)
      .eq("status", "active")
      .maybeSingle();
    if (assignment.error) return { currencyCode: "" };
    const countryId = (assignment.data as { country_profile_id: string } | null)
      ?.country_profile_id;
    if (!countryId) return { currencyCode: "", assignment: null };

    const country = await client.from("country_profiles")
      .select("country_code,country_name,capital_name,currency_code")
      .eq("id", countryId)
      .eq("status", "active")
      .maybeSingle();
    if (country.error) return { currencyCode: "" };
    const row = country.data as {
      country_code: string;
      country_name: string;
      capital_name: string;
      currency_code: string;
    } | null;
    const currencyCode = normalizedCurrencyCode(row?.currency_code);
    if (
      !row || !isBrowserSafePlayerIdentifier(row.country_code) ||
      !isBrowserSafePlayerIdentifier(row.country_name) ||
      !isBrowserSafePlayerIdentifier(row.capital_name)
    ) {
      return { currencyCode };
    }
    return {
      currencyCode,
      assignment: {
        code: row.country_code,
        name: row.country_name,
        capital: row.capital_name,
      },
    };
  } catch {
    return { currencyCode: "" };
  }
}

export async function handlePlayerSessionBootstrapRequest(
  request: Request,
  dependencies: PlayerSessionBootstrapDependencies,
): Promise<Response> {
  if (request.method !== "GET") {
    return jsonError(405, {
      code: "method_not_allowed",
      message: "Use GET to load player session data.",
      retryable: false,
    });
  }

  try {
    const envResult = (dependencies.readEnvironment ?? readSupabaseEnv)();

    if (!envResult.ok) {
      return jsonError(500, {
        code: "missing_edge_runtime_config",
        message: "Classroom API runtime configuration is incomplete.",
        retryable: false,
      });
    }

    const sessionToken = readPlayerSessionTokenFromRequest(request);

    if (!sessionToken) {
      return invalidPlayerSessionResponse();
    }

    const sessionTokenHash = await (dependencies.hashSessionToken ?? sha256Hex)(
      sessionToken,
    );
    const serviceClient = dependencies.createServiceClient(envResult.value);

    const sessionResponse = await serviceClient
      .from("player_sessions")
      .select("id,game_session_id,player_id,status,expires_at,revoked_at")
      .eq("session_token_hash", sessionTokenHash)
      .maybeSingle();

    if (sessionResponse.error) {
      return jsonError(500, {
        code: "player_session_bootstrap_failed",
        message: "Player session bootstrap failed.",
        retryable: false,
      });
    }

    const session = sessionResponse.data as {
      readonly id: string;
      readonly game_session_id: string;
      readonly player_id: string;
      readonly status: string;
      readonly expires_at: string;
      readonly revoked_at: string | null;
    } | null;

    const now = (dependencies.now ?? Date.now)();
    const expires = Date.parse(session?.expires_at ?? "");
    if (
      !session?.id ||
      session.status !== "active" ||
      session.revoked_at !== null ||
      !Number.isFinite(expires) || expires <= now
    ) {
      return invalidPlayerSessionResponse();
    }

    const gameResponse = await serviceClient
      .from("game_sessions")
      .select("id,name,status")
      .eq("id", session.game_session_id)
      .eq("status", "active")
      .maybeSingle();

    if (gameResponse.error) {
      return jsonError(500, {
        code: "player_session_bootstrap_failed",
        message: "Player session bootstrap failed.",
        retryable: false,
      });
    }

    const gameSession = gameResponse.data as {
      readonly id: string;
      readonly name: string;
      readonly status: string;
    } | null;

    if (!gameSession?.id) {
      return invalidPlayerSessionResponse();
    }

    const playerResponse = await serviceClient
      .from("players")
      .select("id,display_name,roster_label,player_identifier,status")
      .eq("game_session_id", session.game_session_id)
      .eq("id", session.player_id)
      .maybeSingle();

    if (playerResponse.error) {
      return jsonError(500, {
        code: "player_session_bootstrap_failed",
        message: "Player session bootstrap failed.",
        retryable: false,
      });
    }

    const player = playerResponse.data as {
      readonly id: string;
      readonly display_name: string;
      readonly roster_label: string | null;
      readonly player_identifier: string;
      readonly status: string;
    } | null;

    if (
      !player?.id ||
      !isBrowserSafePlayerIdentifier(player.player_identifier) ||
      player.status !== "active"
    ) {
      return invalidPlayerSessionResponse();
    }

    const [balancesResponse, attendanceToday, country] = await Promise.all([
      serviceClient.from("account_balances")
        .select("account_type,balance,currency_code")
        .eq("game_session_id", session.game_session_id)
        .eq("player_id", session.player_id)
        .order("account_type", { ascending: true }),
      readPlayerAttendanceToday(serviceClient, {
        gameSessionId: session.game_session_id,
        playerId: session.player_id,
        now: new Date(now),
      }),
      readAssignedCountry(
        serviceClient,
        session.game_session_id,
        session.player_id,
      ),
    ]);

    if (balancesResponse.error) {
      return jsonError(500, {
        code: "player_session_bootstrap_failed",
        message: "Player session bootstrap failed.",
        retryable: false,
      });
    }

    const balances = (balancesResponse.data ?? []) as AccountBalanceRow[];
    const checkingCurrencyCodes = [
      ...new Set(
        balances
          .filter((balanceRow) =>
            String(balanceRow.account_type).trim().toLowerCase() === "checking"
          )
          .map((balanceRow) => normalizedCurrencyCode(balanceRow.currency_code))
          .filter(Boolean),
      ),
    ];
    const playerCurrencyCode = checkingCurrencyCodes.length === 1
      ? checkingCurrencyCodes[0]
      : country.currencyCode;

    if (!playerCurrencyCode) {
      return jsonError(500, {
        code: "player_session_bootstrap_failed",
        message: "Player session bootstrap failed.",
        retryable: false,
      });
    }

    return jsonResponse<PlayerSessionBootstrapBody>(200, {
      ok: true,
      gameSession: {
        name: gameSession.name,
        status: gameSession.status,
      },
      player: {
        displayName: player.display_name,
        rosterLabel: player.roster_label ?? null,
        playerIdentifier: player.player_identifier,
        status: player.status,
        currencyCode: playerCurrencyCode,
        ...(country.assignment === undefined
          ? {}
          : { countryAssignment: country.assignment }),
      },
      session: {
        status: "active",
        expiresAt: session.expires_at,
        travelRecoveryScopeRef: `trs_${
          (await sha256Hex(JSON.stringify([
            "player.travel.recovery.v1",
            session.id,
            session.game_session_id,
            session.player_id,
          ]))).slice(0, 32)
        }`,
      },
      balances: balances.map((balanceRow) => ({
        accountType: balanceRow.account_type,
        balance: readBalanceNumber(balanceRow.balance),
        currencyCode: balanceRow.currency_code,
      })),
      attendance: {
        status: "not_configured",
        today: attendanceToday,
      },
      availableActions: [
        "dashboard.view",
        "ledger.view",
        "STORE_PURCHASE",
      ],
    }, {
      "cache-control": "private, no-store, max-age=0",
      "pragma": "no-cache",
      "vary": "authorization, x-player-session-token",
    });
  } catch {
    return jsonError(500, {
      code: "player_session_bootstrap_failed",
      message: "Player session bootstrap failed.",
      retryable: false,
    });
  }
}
