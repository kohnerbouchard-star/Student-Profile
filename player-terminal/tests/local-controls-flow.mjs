import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { renderMarketPage } from "../src/pages/market-page.js";
import { previewData } from "../src/data/preview-data.js";
import {
  bankingTransactionsCsv,
  marketRowMatchesQuery,
} from "../src/features/local-controls/local-controls-flow.js";

assert.equal(marketRowMatchesQuery("FROSTMIN Frostgate Mining Materials", "mining"), true);
assert.equal(marketRowMatchesQuery("FROSTMIN Frostgate Mining Materials", "energy"), false);
assert.equal(marketRowMatchesQuery("Any asset", ""), true);

const csv = bankingTransactionsCsv([
  {
    date: "2026-07-24",
    description: 'Market order, "FROSTMIN"',
    category: "Markets",
    amount: -125.5,
    currencyCode: "ECO",
    status: "Posted",
  },
]);
assert.equal(
  csv,
  'Date,Description,Category,Amount,Currency,Status\r\n2026-07-24,"Market order, ""FROSTMIN""",Markets,-125.5,ECO,Posted\r\n',
);

const [mainSource, capabilitySource, marketSource, bankingSource] = await Promise.all([
  readFile(new URL("../src/main.js", import.meta.url), "utf8"),
  readFile(new URL("../src/api/capabilities.js", import.meta.url), "utf8"),
  readFile(new URL("../src/pages/market-page.js", import.meta.url), "utf8"),
  readFile(new URL("../src/pages/banking-page.js", import.meta.url), "utf8"),
]);

assert.match(mainSource, /installLocalControlsFlow/);
assert.match(mainSource, /localControls\.destroy\(\)/);
for (const capability of ["bankingExport", "chartRange", "marketSearch"]) {
  assert.match(capabilitySource, new RegExp(`"${capability}"`));
}
assert.match(marketSource, /data-player-market-search-panel/);
assert.match(marketSource, /data-player-market-chart-history/);
const chartData = structuredClone(previewData);
const chartAsset = chartData.market.assets[0];
chartAsset.history = Array.from({ length: 25 }, (_, tickIndex) => ({
  tickIndex,
  price: 20 + tickIndex / 10,
  createdAt: new Date(Date.UTC(2026, 0, 1, 0, tickIndex)).toISOString(),
}));
const marketHtml = renderMarketPage(chartData, { marketAssetId: chartAsset.id });
assert.match(marketHtml, /data-player-local-action="chart-range" data-range="all" aria-pressed="true"/);
assert.match(marketHtml, /data-player-local-action="chart-range" data-range="recent" aria-pressed="false"/);
assert.match(bankingSource, /data-player-local-action="download-transactions"/);

console.log("Player local control wiring tests passed.");
