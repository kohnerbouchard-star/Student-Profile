import { loadMarket } from "./gameResourceReadModels.ts";
import { handleMarketAssetReadOperation } from "./marketAssetOperations.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const gameId = "00000000-0000-4000-8000-000000000001";
const assetId = "00000000-0000-4000-8000-000000000002";
const price = "9876543210.1234";

for (
  const [sourceCap, expectedCap] of [[null, null], ["0", 0], [
    price,
    Number(price),
  ]] as const
) {
  Deno.test(`Admin Market catalog, profile and aggregate preserve capitalization ${String(sourceCap)}`, async () => {
    const rows = [{
      id: assetId,
      ticker: "ARC",
      is_active: true,
      market_cap: sourceCap,
      current_price: price,
      previous_close: price,
    }];
    const scopes: string[] = [];
    const service = {
      from(table: string) {
        const result = {
          data: table === "game_session_stock_assets" ? rows : [],
          error: null,
        };
        const query = {
          select() {
            return query;
          },
          eq(column: string, value: string) {
            if (column === "game_session_id") scopes.push(value);
            return query;
          },
          order() {
            return query;
          },
          limit() {
            return Promise.resolve(result);
          },
          maybeSingle() {
            return Promise.resolve({ data: result.data[0], error: null });
          },
          then(resolve: (value: typeof result) => void) {
            return Promise.resolve(result).then(resolve);
          },
        };
        return query;
      },
      rpc() {
        throw new Error("Market value reads should not invoke a command");
      },
    };
    const request = new Request("https://fixture.invalid");
    const directory = await handleMarketAssetReadOperation(service, {
      request,
      gameId,
      suffix: "/market/assets",
    });
    const detail = await handleMarketAssetReadOperation(service, {
      request,
      gameId,
      suffix: `/market/assets/${assetId}/profile`,
    });
    const aggregate = await loadMarket(service, gameId);
    if (directory.status !== 200 || detail.status !== 200) {
      throw new Error("Expected ready Admin Market reads");
    }
    const directoryBody = directory.body as {
      data: { assets: Record<string, unknown>[] };
    };
    const detailBody = detail.body as {
      data: { asset: Record<string, unknown> };
    };
    for (
      const value of [
        directoryBody.data.assets[0],
        detailBody.data.asset,
        aggregate.assets[0],
      ]
    ) {
      if (
        value.marketCap !== expectedCap ||
        value.currentPrice !== Number(price) || value.change !== 0
      ) {
        throw new Error(
          `Incorrect observed capitalization, price or movement: ${
            JSON.stringify(value)
          }`,
        );
      }
    }
    if (scopes.length !== 5 || scopes.some((scope) => scope !== gameId)) {
      throw new Error("A fixture query lost the selected class scope");
    }
  });
}
