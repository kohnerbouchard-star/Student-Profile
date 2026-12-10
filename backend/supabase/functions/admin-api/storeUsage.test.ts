import assert from "node:assert/strict";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2/denonext/supabase-js.mjs";
import { loadStore } from "./gameResourceReadModels.ts";

const GAME_ID = "00000000-0000-4000-8000-000000000001";
const ITEMS = [
  { id: "item-a", item_key: "a", currency_code: "ECO" },
  { id: "item-b", item_key: "b", currency_code: "ECO" },
];
const PURCHASES = [
  { store_item_id: "item-a", quantity: 1, currency_code: "CRD", amount_decimal: "999999999999.99" },
  { store_item_id: "item-a", quantity: 2, currency_code: "ELD", amount_decimal: "0.00" },
  { store_item_id: "item-a", quantity: 1, currency_code: "CRD", amount_decimal: "999999999999.98" },
  { store_item_id: "item-a", quantity: 1, currency_code: null, amount_decimal: "4.50" },
  { store_item_id: "item-a", quantity: 1, currency_code: "SOL", amount_decimal: null },
];

function clientFor(total: number) {
  return createClient("https://fixture.invalid", "fixture-store-usage-key", {
    auth: { persistSession: false },
    global: {
      async fetch(input, init) {
        const request = new Request(input, init);
        const url = new URL(request.url);
        assert.equal(url.searchParams.get("game_session_id"), `eq.${GAME_ID}`);
        assert.equal(request.method, "GET");
        if (url.pathname.endsWith("/store_items")) return Response.json(ITEMS);
        assert.equal(url.pathname, "/rest/v1/store_purchases");
        assert.equal(url.searchParams.get("status"), "eq.COMPLETED");
        assert.equal(url.searchParams.get("select"), "store_item_id,quantity,currency_code,amount_decimal:final_total_price::text");
        assert.match(request.headers.get("prefer") ?? "", /count=exact/u);
        return Response.json(PURCHASES, {
          headers: { "content-range": `0-${PURCHASES.length - 1}/${total}` },
        });
      },
    },
  });
}

Deno.test("Store usage sums only scoped completed System Store receipts by recorded currency", async () => {
  const [used, unused] = await loadStore(clientFor(PURCHASES.length), GAME_ID);
  assert.deepEqual(used.purchaseStats, {
    purchaseCount: 5, unitsSold: 6, revenue: null,
    completedSystemUsage: {
      complete: true,
      currencyTotals: [
        { currencyCode: "CRD", amountDecimal: "1999999999999.97" },
        { currencyCode: "ELD", amountDecimal: "0.00" },
        { currencyCode: "SOL", amountDecimal: null },
      ],
      missingCurrencyCount: 1,
    },
  });
  assert.deepEqual(unused.purchaseStats, {
    purchaseCount: 0, unitsSold: 0, revenue: 0,
    completedSystemUsage: { complete: true, currencyTotals: [], missingCurrencyCount: 0 },
  });
});

Deno.test("A truncated receipt query does not assert zeros or partial sales totals", async () => {
  const rows = await loadStore(clientFor(1_005), GAME_ID);
  for (const row of rows) {
    assert.deepEqual(row.purchaseStats, {
      purchaseCount: null, unitsSold: null, revenue: null,
      completedSystemUsage: { complete: false, currencyTotals: [], missingCurrencyCount: 0 },
    });
  }
});
