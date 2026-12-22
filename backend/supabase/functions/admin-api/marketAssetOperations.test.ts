import { handleMarketAssetReadOperation } from "./marketAssetOperations.ts";

Deno.test("Admin Market profile returns the stored listing currency for the scoped asset", async () => {
  const gameId = "00000000-0000-4000-8000-000000000001";
  const assetId = "00000000-0000-4000-8000-000000000002";
  const predicates = new Map<string, unknown>();
  let selected = "";
  const query = {
    select(columns: string) {
      selected = columns;
      return query;
    },
    eq(column: string, value: unknown) {
      predicates.set(column, value);
      return query;
    },
    maybeSingle() {
      return Promise.resolve({
        data: {
          id: assetId,
          ticker: "NRCX",
          listing_currency_code: "NRC_CLASSROOM_27",
        },
        error: null,
      });
    },
  };
  const result = await handleMarketAssetReadOperation({
    from(table) {
      if (table !== "game_session_stock_assets") {
        throw new Error("Wrong source");
      }
      return query;
    },
    rpc() {
      throw new Error("Unexpected RPC");
    },
  }, {
    request: new Request("https://example.invalid"),
    gameId,
    suffix: `/market/assets/${assetId}/profile`,
  });
  const body = result.body as {
    data?: { asset?: { listingCurrencyCode?: string } };
  };
  if (
    result.status !== 200 ||
    body.data?.asset?.listingCurrencyCode !== "NRC_CLASSROOM_27" ||
    !selected.split(",").includes("listing_currency_code") ||
    predicates.get("game_session_id") !== gameId ||
    predicates.get("id") !== assetId
  ) {
    throw new Error("Expected the scoped profile’s stored listing currency");
  }
});
