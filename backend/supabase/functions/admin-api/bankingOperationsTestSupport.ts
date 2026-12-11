export function assertEquals(actual: unknown, expected: unknown): void {
  const left = JSON.stringify(actual);
  const right = JSON.stringify(expected);
  if (left !== right) throw new Error(`Expected ${right}, received ${left}`);
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export const GAME_ID = "00000000-0000-4000-8000-000000000001";
export const STAFF_ID = "00000000-0000-4000-8000-000000000002";
export const PLAYER_ID = "00000000-0000-4000-8000-000000000003";
const COUNTRY_ID = "00000000-0000-4000-8000-000000000004";
export const OTHER_GAME_ID = "00000000-0000-4000-8000-000000000005";
export const OTHER_PLAYER_ID = "00000000-0000-4000-8000-000000000006";
export const EXACT_BALANCE = "999999999999999.012345678901234568";

class Query {
  rows: Record<string, any>[];
  columns = "";
  filters: [string, unknown][] = [];
  limitCount: number | null = null;

  constructor(rows: Record<string, any>[]) {
    this.rows = rows.map((row) => ({ ...row }));
  }

  select(columns: string): Query {
    this.columns = columns;
    if (columns.split(",").includes("posted_balance_decimal:balance::text")) {
      this.rows = this.rows.map((row) => ({
        ...row,
        balance: row.balance === null ? null : Number(row.balance),
        posted_balance_decimal: row.balance === null ? null : String(row.balance),
      }));
    }
    if (columns.split(",").includes("amount_decimal:amount::text")) {
      this.rows = this.rows.map((row) => ({
        ...row,
        amount: row.amount === null ? null : Number(row.amount),
        amount_decimal: Object.hasOwn(row, "amount_decimal")
          ? row.amount_decimal
          : row.amount === null ? null : String(row.amount),
      }));
    }
    return this;
  }

  eq(column: string, value: unknown): Query {
    this.filters.push([column, value]);
    this.rows = this.rows.filter((row) => row[column] === value);
    return this;
  }

  order(column: string, options: { ascending?: boolean } = {}): Query {
    const direction = options.ascending === false ? -1 : 1;
    this.rows.sort((left, right) =>
      String(left[column] ?? "").localeCompare(String(right[column] ?? "")) *
      direction
    );
    return this;
  }

  limit(count: number): Query {
    this.limitCount = count;
    this.rows = this.rows.slice(0, count);
    return this;
  }

  maybeSingle(): Promise<{ data: Record<string, any> | null; error: null }> {
    return Promise.resolve({ data: this.rows[0] || null, error: null });
  }

  then(resolve: (value: { data: Record<string, any>[]; error: null }) => unknown) {
    return Promise.resolve({ data: this.rows, error: null }).then(resolve);
  }
}

export function request(method: string, path: string, body?: unknown): Request {
  return new Request(`https://example.test${path}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function service(
  ledgerEntries?: Record<string, unknown>[],
  mutationKeys: Record<string, unknown>[] = [],
) {
  const rpcCalls: Array<{ functionName: string; args: Record<string, unknown> }> = [];
  const queries: Array<{ table: string; query: Query }> = [];
  const tables: Record<string, Record<string, any>[]> = {
    players: [{
      id: PLAYER_ID,
      game_session_id: GAME_ID,
      display_name: "Banking Player",
      roster_label: "Y10-A-01",
      status: "active",
      created_at: "2026-08-08T00:00:00.000Z",
    }],
    account_balances: [
      {
        game_session_id: GAME_ID,
        player_id: PLAYER_ID,
        account_type: "checking",
        balance: EXACT_BALANCE,
        currency_code: "HWC",
        updated_at: "2026-08-08T01:00:00.000Z",
      },
      {
        game_session_id: GAME_ID,
        player_id: PLAYER_ID,
        account_type: "savings",
        balance: "0.000000000000000000",
        currency_code: "HWC",
        updated_at: "2026-08-08T01:00:00.000Z",
      },
      {
        game_session_id: GAME_ID,
        player_id: PLAYER_ID,
        account_type: "savings",
        balance: "NaN",
        currency_code: "ECO",
      },
      {
        game_session_id: GAME_ID,
        player_id: PLAYER_ID,
        account_type: "cash",
        balance: 999,
        currency_code: "HWC",
      },
      {
        game_session_id: GAME_ID,
        player_id: PLAYER_ID,
        account_type: "credit",
        balance: 5000,
        currency_code: "ECO",
      },
      {
        game_session_id: OTHER_GAME_ID,
        player_id: PLAYER_ID,
        account_type: "checking",
        balance: "42",
        currency_code: "ECO",
      },
    ],
    player_country_assignments: [{
      game_session_id: GAME_ID,
      player_id: PLAYER_ID,
      country_profile_id: COUNTRY_ID,
      status: "active",
      assigned_at: "2026-08-08T00:00:00.000Z",
    }],
    country_profiles: [{
      id: COUNTRY_ID,
      country_name: "Hanmin",
      currency_code: "HWC",
      status: "active",
    }],
    mutation_idempotency_keys: mutationKeys,
    ledger_entries: ledgerEntries ?? [
      {
        id: "00000000-0000-4000-8000-000000000010",
        game_session_id: GAME_ID,
        player_id: PLAYER_ID,
        account_type: "checking",
        amount: "-10.000000000000000000",
        currency_code: "HWC",
        entry_type: "debit",
        source_domain: "banking",
        source_action: "savings_transfer",
        source_id: "00000000-0000-4000-8000-000000000011",
        created_at: "2026-08-08T02:00:00.000Z",
      },
      {
        id: "00000000-0000-4000-8000-000000000012",
        game_session_id: GAME_ID,
        player_id: PLAYER_ID,
        account_type: "cash",
        amount: 99,
        currency_code: "HWC",
        entry_type: "credit",
        source_domain: "legacy",
        source_action: "cash_credit",
        created_at: "2026-08-08T01:00:00.000Z",
      },
    ],
  };

  return {
    rpcCalls,
    queries,
    from(table: string) {
      const query = new Query(tables[table] || []);
      queries.push({ table, query });
      return query;
    },
    rpc(functionName: string, args: Record<string, unknown>) {
      rpcCalls.push({ functionName, args });
      return Promise.resolve({
        data: [{
          outcome: "applied",
          ledger_entry_id: "00000000-0000-4000-8000-000000000020",
          account_balance_id: "00000000-0000-4000-8000-000000000021",
          account_type: args.p_account_type,
          balance: 55,
          currency_code: args.p_currency_code,
          created_at: "2026-08-08T03:00:00.000Z",
        }],
        error: null,
      });
    },
  };
}
