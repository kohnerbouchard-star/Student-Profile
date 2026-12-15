import { createResourceFreshnessCoordinator } from "../../src/api/resource-freshness-coordinator.js";
import { createStore } from "../../src/core/store.js";
import { installMarketHistoryFlow } from "../../src/features/market/market-history-flow.js";
import { renderSelectedMarketHistory } from "../../src/pages/market-page.js";

const start = Date.parse("2026-07-18T00:00:00.000Z");
function point(tickIndex, price) {
  return { tickIndex, price, priceDecimal: price.toFixed(4), createdAt: new Date(start + tickIndex * 60_000).toISOString() };
}

export const flushHistory = () => new Promise((resolve) => setImmediate(resolve));

export function marketHistoryFixture(t, readSnapshot) {
  let now = start;
  t.mock.method(Date, "now", () => now);
  const asset = { id: "ARC", symbol: "ARC", listingCurrencyCode: "ECO",
    name: "Arc Materials", history: [point(1, 8)], historyStatus: "loaded" };
  const terminal = createStore({ status: "ready", route: "market", ui: {},
    data: { session: {}, market: { assets: [asset], tickIndex: 1 },
      capabilities: { routes: { market: true }, endpointKeys: { marketAsset: true } } } });
  terminal.freshness = createResourceFreshnessCoordinator();
  const requests = [];
  const config = {
    apiCall({ endpointKey, method, params }) {
      requests.push([endpointKey, method, params.projection]);
      const tickIndex = requests.length + 1;
      const latest = point(tickIndex, tickIndex + 10);
      return { asset: { assetId: "ARC", ticker: "ARC", listingCurrencyCode: "ECO",
        currentPrice: latest.price, currentPriceDecimal: latest.priceDecimal, changePct: 2 }, history: [latest], tickIndex };
    },
  };
  const mount = Object.assign(new EventTarget(), { querySelector: () => null });
  const flow = installMarketHistoryFlow({ mount, terminal, config, readSnapshot });
  t.after(() => flow.destroy());
  return { terminal, requests, history: () => terminal.getState().data.marketHistory,
    html: () => renderSelectedMarketHistory(terminal.getState().data, asset, config),
    async advance(ms) { now += ms; flow.refreshWhenDue(); await flushHistory(); } };
}
