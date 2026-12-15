import assert from "node:assert/strict";
import test from "node:test";
import { createAdminApiClient } from "../admin/v2/src/api/admin-api-client.js";
import { isAdminErrorEnvelope, normalizeAdminError } from "../admin/v2/src/core/error-envelope.js";
import { createMarketSnapshotReader } from "../frontend/src/core/market-observation-snapshot.js";

const gameId = "10000000-0000-4000-8000-000000000001";
const resourceId = "20000000-0000-4000-8000-000000000002";
const selection = { gameId, resourceId };
const market = `/api/admin/games/${gameId}/market`;
const asset = `${market}/assets/${resourceId}`;
const chart = `${asset}/chart`;
const privateDetail = "internal checkpoint diagnostic";

function fixture(checkpoint, respond = (attempt) => Response.json({ data: { candles: [{ close: attempt }] } })) {
  const requests = [];
  const signals = [];
  let attempts = 0;
  const client = createAdminApiClient({
    readSnapshot: createMarketSnapshotReader(async ({ signal }) => {
      signals.push(signal);
      const revision = await checkpoint(signals.length);
      return { version: 1, classRef: "smc_" + "a".repeat(64), revision: String(revision) };
    }),
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      if (url === chart) return respond(++attempts);
      const data = url.endsWith("/profile") ? { profile: { ticker: "NRX" } }
        : url.endsWith("/financials") ? { financials: { annualRevenue: 25 } }
        : url.includes("/events?") ? { events: [] }
        : url.includes("/trades/") ? { trades: [] } : { assets: [] };
      return Response.json({ data });
    },
  });
  return { client, requests, signals };
}

function checkChartFailure(result, code) {
  const panel = result.panels.chart;
  assert.equal(panel.status, "rejected");
  assert.equal(isAdminErrorEnvelope(panel.reason), true);
  assert.equal(panel.reason.code, code);
  assert.equal("value" in panel, false);
  assert.equal(JSON.stringify(result).includes(privateDetail), false);
  return panel.reason;
}

test("Admin Market retries only the chart when a checkpoint advances during the detail read", async () => {
  const { client, requests, signals } = fixture((check) => check === 1 ? 7 : 8);
  const overview = await client.readMarket({ gameId });
  assert.equal(signals.length, 0);
  assert.ok(Object.values(overview.panels).every((panel) => panel.status === "fulfilled"));
  const detail = await client.readMarketDetail(selection);
  assert.equal(detail.current, true);
  assert.equal(detail.panels.profile.status, "fulfilled");
  assert.equal(detail.panels.financials.status, "fulfilled");
  assert.deepEqual(detail.panels.chart.value.data.candles, [{ close: 2 }]);
  assert.equal(signals.length, 3);
  const next = await client.readMarketDetail({ ...selection, chartOnly: true });
  assert.deepEqual(Object.keys(next.panels), ["chart"]);
  assert.deepEqual(next.panels.chart.value.data.candles, [{ close: 3 }]);
  assert.equal(signals.length, 5);
  assert.deepEqual(requests.map(({ url }) => url).sort(), [
    `${market}/assets?include=quotes`, `${market}/events?status=active,recent`, `${market}/trades/recent?scope=all-players`,
    `${asset}/profile`, `${asset}/financials`, chart, chart, chart,
  ].sort());
  for (const { init } of requests) {
    assert.equal(init.method, "GET");
    assert.equal(init.cache, "no-store");
    assert.equal(init.credentials, "include");
    assert.equal(new Headers(init.headers).has("authorization"), false);
    assert.equal("body" in init, false);
  }
});

test("two overlapping commits defer the chart to the next cadence without stopping refresh", async () => {
  const { client, requests, signals } = fixture((check) => Math.min(check, 3));
  const stale = await client.readMarketDetail({ ...selection, chartOnly: true });
  assert.equal(checkChartFailure(stale, "REQUEST_FAILED").retryable, true);
  assert.equal(requests.length, 2);
  assert.equal(signals.length, 3);
  const next = await client.readMarketDetail({ ...selection, chartOnly: true });
  assert.deepEqual(next.panels.chart.value.data.candles, [{ close: 3 }]);
});

for (const phase of ["opening", "closing"]) {
  test(`Admin Market abort during the ${phase} checkpoint cannot publish or retry a chart`, async () => {
    const entered = Promise.withResolvers();
    const release = Promise.withResolvers();
    const { client, requests, signals } = fixture((check) => {
      if (check === (phase === "opening" ? 1 : 2)) {
        entered.resolve();
        return release.promise;
      }
      return 10;
    });
    const caller = new AbortController();
    const pending = client.readMarketDetail({ ...selection, chartOnly: true, signal: caller.signal });
    await entered.promise;
    if (phase === "opening") caller.abort();
    else assert.equal(client.cancelMarketDetailRequest(), true);
    assert.equal(signals.at(-1).aborted, true);
    release.resolve(11);
    const result = await pending;
    checkChartFailure(result, "REQUEST_ABORTED");
    if (phase === "closing") assert.equal(result.current, false);
    assert.deepEqual(requests.map(({ url }) => url), phase === "opening" ? [] : [chart]);
    assert.equal(client.cancelMarketDetailRequest(), false);
  });
}

test("Admin Market preserves a checkpoint rate limit and makes no chart request while limited", async () => {
  const { client, requests } = fixture(() => {
    throw normalizeAdminError({ status: 429, retryAfterSeconds: 14, message: privateDetail });
  });
  const result = await client.readMarketDetail(selection);
  const reason = checkChartFailure(result, "RATE_LIMITED");
  assert.equal(reason.retryAfterSeconds, 14);
  assert.equal(reason.retryable, true);
  assert.deepEqual(requests.map(({ url }) => url), [`${asset}/profile`, `${asset}/financials`]);
  assert.equal(result.panels.profile.status, "fulfilled");
  assert.equal(result.panels.financials.status, "fulfilled");
});

test("Admin Market removes unverified checkpoint messages while retaining the retry interval", async () => {
  const { client, requests } = fixture(() => {
    throw { status: 429, code: "RATE_LIMITED", retryAfterSeconds: 12, userMessage: privateDetail };
  });
  const result = await client.readMarketDetail({ ...selection, chartOnly: true });
  assert.equal(JSON.stringify(result).includes(privateDetail), false);
  const reason = checkChartFailure(result, "RATE_LIMITED");
  assert.equal(reason.retryAfterSeconds, 12);
  assert.equal(reason.retryable, true);
  assert.equal(requests.length, 0);
});

test("Admin Market discards the chart if its closing checkpoint fails", async () => {
  const { client, requests } = fixture((check) => {
    if (check === 2) throw new Error(privateDetail);
    return 5;
  });
  const result = await client.readMarketDetail({ ...selection, chartOnly: true });
  checkChartFailure(result, "REQUEST_FAILED");
  assert.deepEqual(requests.map(({ url }) => url), [chart]);
});

test("Admin Market rejects an invalid listing before invoking the checkpoint reader", async () => {
  const { client, requests, signals } = fixture(() => 7);
  const result = await client.readMarketDetail({ gameId, resourceId: "NRX", chartOnly: true });
  checkChartFailure(result, "INVALID_REQUEST");
  assert.equal(signals.length, 0);
  assert.equal(requests.length, 0);
});

for (const [status, code] of [[429, "RATE_LIMITED"], [503, "SERVICE_UNAVAILABLE"], [200, "INVALID_RESPONSE"]]) {
  test(`Admin Market chart ${code} ends the read without another checkpoint or HTTP retry`, async () => {
    const { client, requests, signals } = fixture(() => 3, () => Response.json(
      { error: { code: "upstream_failure", message: privateDetail } },
      { status, headers: { "retry-after": "9" } },
    ));
    const result = await client.readMarketDetail({ ...selection, chartOnly: true });
    const reason = checkChartFailure(result, code);
    if (status === 429) assert.equal(reason.retryAfterSeconds, 9);
    assert.equal(signals.length, 1);
    assert.deepEqual(requests.map(({ url }) => url), [chart]);
  });
}
