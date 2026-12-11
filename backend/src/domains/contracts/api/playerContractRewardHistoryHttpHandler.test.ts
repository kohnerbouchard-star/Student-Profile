import {
  assertEquals,
  assertRejects,
} from "../infrastructure/supabaseContractRepository.test.fixtures.support.ts";
import { handlePlayerContractRewardHistoryRequest } from "./playerContractRewardHistoryHttpHandler.ts";
import { readPlayerContractRewardHistoryRoutePath } from "./playerContractRewardHistoryRoutePaths.ts";
import {
  type PlayerContractRewardHistoryReadClient,
  readPlayerContractRewardHistory,
} from "../infrastructure/supabasePlayerContractRewardHistory.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const uuid = (id: number) =>
  `93010000-0000-4000-8000-${String(id).padStart(12, "0")}`;
const gameId = uuid(1),
  playerUuid = uuid(2),
  storeId = uuid(3),
  itemId = uuid(4);
const scope = { gameId, playerUuid, storeItemKey: "trade-permit" };
const now = new Date("2026-12-11T12:00:00Z");
const issuedAt = "2026-12-09T00:01:00.123456+00:00";
const unconfirmed = { ok: true, coverage: "unavailable", receipts: [] };
const store = {
  id: storeId,
  game_session_id: gameId,
  item_key: scope.storeItemKey,
  game_item_id: itemId,
  visibility: "visible",
};
const holding = {
  player_id: playerUuid,
  game_session_id: gameId,
  store_item_id: storeId,
  game_item_id: itemId,
  quantity_owned: "0.5000",
};
const itemAward = {
  rewardType: "item",
  storeItemId: storeId,
  quantity: 2,
  quantityOwned: 999,
};

function receipt(id: number, archived = false) {
  const contractId = uuid(100 + id), progressId = uuid(200 + id);
  return {
    id: uuid(300 + id),
    game_session_id: gameId,
    player_id: playerUuid,
    contract_id: contractId,
    progress_id: progressId,
    reward_result: { status: "applied", appliedRewards: [itemAward] },
    issued_at: issuedAt,
    contract: {
      id: contractId,
      game_session_id: gameId,
      contract_key: `briefing-${id}`,
      title: archived ? "Hidden archived title" : "Trade briefing",
      status: archived ? "archived" : "active",
      visibility: archived ? "hidden" : "public",
      published_at: "2026-12-08T00:00:00Z",
      expires_at: null,
    },
    progress: {
      id: progressId,
      game_session_id: gameId,
      player_id: playerUuid,
      contract_id: contractId,
    },
  };
}

function client(
  rows: readonly unknown[],
  { stores = [store], holdings = [holding], failure = false } = {},
) {
  const calls: unknown[][] = [];
  const db: PlayerContractRewardHistoryReadClient = {
    from(table) {
      return {
        select(columns) {
          calls.push([table, columns]);
          const response = {
            data: table === "store_items"
              ? stores
              : table === "inventory_holdings"
              ? holdings
              : rows,
            error: failure ? { message: "private read error" } : null,
          };
          const query = {
            eq(column: string, value: string) {
              calls.push([column, value]);
              return query;
            },
            gt(column: string, value: number) {
              calls.push([column, value]);
              return query;
            },
            contains(column: string, value: object) {
              calls.push([column, value]);
              return query;
            },
            order(column: string, options: object) {
              calls.push([column, options]);
              return query;
            },
            limit(count: number) {
              calls.push(["limit", count]);
              return query;
            },
            then: Promise.resolve(response).then.bind(
              Promise.resolve(response),
            ),
          };
          return query;
        },
      };
    },
  };
  return { db, calls };
}

Deno.test("Contract reward history accepts only its protected GET with one public Store selector", async () => {
  const path = "/players/me/contracts/item-rewards";
  assertEquals(readPlayerContractRewardHistoryRoutePath(path), {
    kind: "contractRewardHistory",
  });
  assertEquals(
    readPlayerContractRewardHistoryRoutePath(`/functions/v1/player-api${path}`),
    { kind: "contractRewardHistory" },
  );
  assertEquals(readPlayerContractRewardHistoryRoutePath(`${path}/extra`), null);
  assertEquals(
    readPlayerContractRewardHistoryRoutePath("/players/me/contracts"),
    null,
  );
  const dependencies = {
    readSupabaseEnv: () => ({ ok: true as const, value: {} as never }),
    createServiceClient: () => ({} as never),
  };
  for (
    const query of [
      "",
      `?storeItemKey=${storeId}`,
      "?storeItemKey=trade-permit&storeItemKey=other",
      "?storeItemKey=trade-permit&playerId=other",
    ]
  ) {
    const result = await handlePlayerContractRewardHistoryRequest(
      new Request("https://terminal.invalid" + path + query),
      dependencies,
    );
    assertEquals(result.status, 400);
    assertEquals(result.headers.get("cache-control"), "private, no-store");
  }
  const url = `https://terminal.invalid${path}?storeItemKey=trade-permit`;
  const unauthorized = await handlePlayerContractRewardHistoryRequest(
    new Request(url),
    dependencies,
  );
  assertEquals(unauthorized.status, 401);
  assertEquals(
    unauthorized.headers.get("vary"),
    "authorization, x-player-session-token",
  );
  assertEquals(
    (await handlePlayerContractRewardHistoryRequest(
      new Request(url, { method: "POST" }),
      dependencies,
    )).status,
    405,
  );
  for (
    const header of [
      "x-game-session-id",
      "x-econovaria-game-session-id",
      "x-player-id",
    ]
  ) {
    assertEquals(
      (await handlePlayerContractRewardHistoryRequest(
        new Request(url, { headers: { [header]: gameId } }),
        dependencies,
      )).status,
      400,
    );
  }
});

Deno.test("Retained reward read carries exact awarded units and the issued instant without revealing hidden titles or IDs", async () => {
  const row = receipt(1);
  row.reward_result.appliedRewards = [
    itemAward,
    { ...itemAward, quantity: 3 },
    { ...itemAward, storeItemId: uuid(99) },
  ];
  const { db, calls } = client([row, receipt(2, true)]);
  const result = await readPlayerContractRewardHistory(db, scope, now);
  assertEquals(result.coverage, "retained");
  assertEquals(
    result.receipts.map((
      { contractKey, contractTitle, quantity, issuedAt },
    ) => [contractKey, contractTitle, quantity, issuedAt]),
    [
      ["briefing-1", "Trade briefing", 5, issuedAt],
      ["briefing-2", undefined, 2, issuedAt],
    ],
  );
  assertEquals(
    result.receipts.every(({ receiptRef }) =>
      /^cir_[0-9a-f]{32}$/u.test(receiptRef)
    ),
    true,
  );
  assertEquals(
    result.receipts[0].receiptRef === result.receipts[1].receiptRef,
    false,
  );
  assertEquals(
    /93010000|999|Hidden archived title/u.test(JSON.stringify(result)),
    false,
  );
  assertEquals(
    await readPlayerContractRewardHistory(db, scope, now),
    result,
  );
  assertEquals(
    calls.some(([key, value]) =>
      key === "reward_result" && JSON.stringify(value) ===
        JSON.stringify({
          appliedRewards: [{ rewardType: "item", storeItemId: storeId }],
        })
    ),
    true,
  );
  assertEquals(calls.slice(-3), [["issued_at", { ascending: false }], [
    "id",
    { ascending: false },
  ], ["limit", 26]]);
});

Deno.test("Unproven current ownership and malformed or out-of-scope issuances cannot produce history", async () => {
  const row = receipt(1);
  for (
    const options of [
      { stores: [] },
      { holdings: [] },
      { holdings: [{ ...holding, player_id: uuid(9) }] },
      { holdings: [{ ...holding, game_item_id: uuid(8) }] },
      { stores: [{ ...store, visibility: "hidden" }] },
    ]
  ) {
    const setup = client([row], options);
    assertEquals(
      await readPlayerContractRewardHistory(setup.db, scope, now),
      unconfirmed,
    );
    assertEquals(
      setup.calls.some(([key]) => key === "contract_reward_issuances"),
      false,
    );
  }
  for (
    const invalid of [
      { ...row, progress: { ...row.progress, contract_id: uuid(8) } },
      { ...row, contract: { ...row.contract, game_session_id: uuid(9) } },
      { ...row, player_id: uuid(9) },
      { ...row, issued_at: "no timestamp" },
      {
        ...row,
        reward_result: {
          status: "applied",
          appliedRewards: [{ ...itemAward, quantity: 0 }],
        },
      },
      {
        ...row,
        reward_result: { status: "unrecognized", appliedRewards: [itemAward] },
      },
    ]
  ) {
    assertEquals(
      await readPlayerContractRewardHistory(client([invalid]).db, scope, now),
      unconfirmed,
    );
  }
  const failure = await assertRejects(
    () =>
      readPlayerContractRewardHistory(
        client([row], { failure: true }).db,
        scope,
        now,
      ),
    Error,
  );
  assertEquals(failure.message, "Contract reward history read failed.");
});

Deno.test("Retained history distinguishes confirmed empty from a bounded list", async () => {
  assertEquals(
    await readPlayerContractRewardHistory(client([]).db, scope, now),
    { ok: true, coverage: "retained", receipts: [] },
  );
  const rows = Array.from(
    { length: 26 },
    (_, index) => receipt(26 - index, true),
  );
  const page = await readPlayerContractRewardHistory(
    client(rows).db,
    scope,
    now,
  );
  assertEquals(page.coverage, "bounded");
  assertEquals(page.receipts.length, 25);
  assertEquals(page.receipts[0].contractKey, "briefing-26");
  assertEquals(page.receipts.at(-1)?.contractKey, "briefing-2");
});
