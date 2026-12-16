import type { EdgeSupabaseClient } from "../../../platform/supabase/edgeStaffSession.ts";
import { readBalanceNumber } from "../../../platform/supabase/edgeParsing.ts";
import {
  type PlayerBankingPublicBalanceDto,
  PlayerBankingPublicError,
  type PlayerBankingPublicPage,
  type PlayerBankingPublicRepository,
} from "../contracts/playerBankingPublicContracts.ts";

type PublicBankingClient = Pick<EdgeSupabaseClient, "rpc">;
type AccountsQuery = ReturnType<PublicBankingClient["rpc"]>;

interface BalanceRow {
  readonly [key: string]: unknown;
}

interface LedgerRow {
  readonly account_type: string;
  readonly amount: number | string;
  readonly currency_code: string;
  readonly entry_type: string;
  readonly source_domain: string;
  readonly source_action: string;
  readonly created_at: string;
}

const BALANCE_SCALE = 10n ** 18n;

export function queryPlayerBankAccounts(
  client: PublicBankingClient,
  args: Readonly<Record<string, string>>,
): AccountsQuery {
  // Cast in PostgreSQL so the SDK's JSON parser never sees a NUMERIC token.
  const query = client.rpc("list_player_bank_accounts_v1", args) as
    & AccountsQuery
    & {
      select(columns: string): AccountsQuery;
    };
  return query.select(
    "account_key,account_kind,currency_code,posted_amount::text,held_amount::text,available_amount::text",
  );
}

export class SupabasePlayerBankingPublicRepository
  implements PlayerBankingPublicRepository {
  constructor(private readonly client: PublicBankingClient) {}

  async readPage(input: {
    readonly gameSessionId: string;
    readonly playerId: string;
    readonly limit: number;
    readonly offset: number;
  }): Promise<PlayerBankingPublicPage> {
    const balancesResponse = await queryPlayerBankAccounts(this.client, {
      p_game_session_id: input.gameSessionId,
      p_player_id: input.playerId,
    });

    if (balancesResponse.error) {
      throw unavailable("Player Banking balances could not be loaded.");
    }

    const ledgerResponse = await this.client.rpc<LedgerRow[]>(
      "list_player_bank_activity_v1",
      {
        p_game_session_id: input.gameSessionId,
        p_player_id: input.playerId,
        p_limit: input.limit,
        p_offset: input.offset,
      },
    );

    if (ledgerResponse.error) {
      throw unavailable("Player Banking activity could not be loaded.");
    }

    const rows = ledgerResponse.data ?? [];
    return {
      balances: parsePlayerBankAccounts(balancesResponse.data),
      entries: rows.slice(0, input.limit).map((row) => ({
        accountType: publicAccountType(row.account_type),
        amount: readBalanceNumber(row.amount),
        currencyCode: String(row.currency_code),
        entryType: String(row.entry_type),
        sourceDomain: String(row.source_domain),
        sourceAction: String(row.source_action),
        createdAt: String(row.created_at),
      })),
      hasMore: rows.length > input.limit,
    };
  }
}

export function parsePlayerBankAccounts(
  value: unknown,
): PlayerBankingPublicBalanceDto[] {
  const rows = accountRows(value);
  const accounts = rows.map((row) => {
    const accountKey = requiredText(
      first(row, "account_key", "accountKey", "public_key", "publicKey"),
      "account key",
    ).toLowerCase();
    if (!/^bac_[0-9a-f]{32}$/u.test(accountKey)) {
      throw unavailable(
        "Player Banking returned an invalid public account key.",
      );
    }
    const accountKind = publicAccountType(requiredText(
      first(
        row,
        "account_kind",
        "accountKind",
        "kind",
        "account_type",
        "accountType",
      ),
      "account kind",
    ));
    const currencyCode = requiredText(
      first(row, "currency_code", "currencyCode"),
      "currency code",
    ).toUpperCase();
    if (!/^[A-Z]{3}$/u.test(currencyCode)) {
      throw unavailable("Player Banking returned an invalid currency code.");
    }
    const postedUnits = balanceUnits(
      first(
        row,
        "posted_amount",
        "postedAmount",
        "posted_balance",
        "postedBalance",
        "balance",
      ),
      "posted amount",
    );
    const heldValue = first(
      row,
      "held_amount",
      "heldAmount",
      "active_holds",
      "activeHolds",
    );
    // The canonical RPC reports zero explicitly when an account has no holds.
    const heldUnits = balanceUnits(heldValue, "held amount");
    if (heldUnits < 0n) {
      throw unavailable("Player Banking held amount is invalid.");
    }
    const availableValue = first(
      row,
      "available_amount",
      "availableAmount",
      "available_balance",
      "availableBalance",
    );
    const expectedAvailable = postedUnits - heldUnits;
    if (
      availableValue !== undefined &&
      balanceUnits(availableValue, "available amount") !== expectedAvailable
    ) throw unavailable("Player Banking available amount does not reconcile.");
    const postedAmount = publicAmount(postedUnits);
    const heldAmount = publicAmount(heldUnits);
    const availableAmount = publicAmount(expectedAvailable);
    return {
      accountKey,
      accountKind,
      accountType: accountKind,
      balance: postedAmount,
      currencyCode,
      postedAmount,
      heldAmount,
      availableAmount,
    };
  });
  return accounts.sort((left, right) =>
    left.accountKind.localeCompare(right.accountKind) ||
    left.currencyCode.localeCompare(right.currencyCode) ||
    left.accountKey.localeCompare(right.accountKey)
  );
}

function publicAccountType(value: string): string {
  const normalized = String(value).trim().toLowerCase();
  if (normalized === "checking") return "checking";
  return normalized;
}

function accountRows(value: unknown): BalanceRow[] {
  const candidate = Array.isArray(value)
    ? value
    : value && typeof value === "object"
    ? first(value as BalanceRow, "accounts", "balances", "items", "rows")
    : null;
  if (!Array.isArray(candidate)) {
    throw unavailable("Player Banking accounts returned an invalid result.");
  }
  if (
    candidate.some((row) =>
      !row || typeof row !== "object" || Array.isArray(row)
    )
  ) {
    throw unavailable("Player Banking accounts returned an invalid row.");
  }
  return candidate as BalanceRow[];
}

function first(
  row: BalanceRow,
  ...keys: readonly string[]
): unknown {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(row, key)) return row[key];
  }
  return undefined;
}

function requiredText(value: unknown, label: string): string {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized || normalized.length > 160) {
    throw unavailable(`Player Banking ${label} is invalid.`);
  }
  return normalized;
}

function balanceUnits(value: unknown, label: string): bigint {
  const literal = typeof value === "string" ? value.trim() : "";
  const match = /^(-?)(0|[1-9]\d{0,19})(?:\.(\d{1,18}))?$/u.exec(literal);
  if (!match) throw unavailable(`Player Banking ${label} is invalid.`);
  const [, sign, whole, fraction = ""] = match;
  const units = BigInt(whole) * BALANCE_SCALE +
    BigInt(fraction.padEnd(18, "0"));
  return sign ? -units : units;
}

function publicAmount(units: bigint): number | string {
  const magnitude = units < 0n ? -units : units;
  const whole = magnitude / BALANCE_SCALE;
  const fraction = String(magnitude % BALANCE_SCALE).padStart(18, "0").replace(
    /0+$/u,
    "",
  );
  const decimal = `${units < 0n ? "-" : ""}${whole}${
    fraction ? `.${fraction}` : ""
  }`;
  const numeric = Number(decimal);
  return Math.abs(numeric) <= Number.MAX_SAFE_INTEGER &&
      String(numeric) === decimal
    ? numeric
    : decimal;
}

function unavailable(message: string): PlayerBankingPublicError {
  return new PlayerBankingPublicError(
    "player_banking_read_failed",
    message,
    500,
    false,
  );
}
