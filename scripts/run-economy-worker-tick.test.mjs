import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import test from "node:test";
import scheduler from "../ops/worker-schedulers/economy-workers-v1.json" with { type: "json" };
import { runEconomyWorkerTick } from "./run-economy-worker-tick.mjs";
import { createInternalRunnerHeaders } from "./trigger-stock-market-tick.mjs";
import { authorizeInternalRunnerRequest } from "../backend/src/security/internalRunnerAuth.ts";
import {
  BUSINESS_OPERATIONS_WORKER_INTERNAL_HEADER,
  businessOperationsWorkerSignatureUrl,
  handleBusinessOperationsWorkerRequest,
} from "../backend/src/domains/business/api/businessOperationsWorkerHttpHandler.ts";
import {
  BANKING_FX_SCHEDULER_NAME,
  handleBankingFxOrchestratorRequest,
} from "../backend/src/domains/banking-fx/api/bankingFxOrchestratorHttpHandler.ts";

const origin = "http://127.0.0.1:55321";
const timestamp = new Date("2026-12-08T00:10:00Z");
const timestampMs = timestamp.getTime();
const nonce = "00000000-0000-4000-8000-000000000011";
const environment = {
  SUPABASE_URL: origin,
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_disposable_fixture",
  STOCK_MARKET_RUNNER_SECRET: "disposable-business-test-signing-input",
  ECONOVARIA_FX_SCHEDULER_TOKEN: "a".repeat(64),
};

test("Business tick signs the exact empty request and authenticates through the real handler", async () => {
  let requests = 0;
  let closed = 0;
  const claimed = new Set();
  const claim = {
    claimKey: `bocl_${"a".repeat(32)}`,
    businessKey: `biz_${"a".repeat(32)}`,
    payrollPeriodKey: "payroll:1",
    periodNumber: "1",
    dueAt: "2026-12-08T00:00:00Z",
    leaseToken: "00000000-0000-4000-8000-000000000012",
    leaseExpiresAt: "2026-12-08T00:12:00Z",
  };
  async function worker(url, options) {
    requests += 1;
    assert.equal(url, `${origin}/functions/v1/business-operations-worker`);
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    const request = new Request(url, options);
    assert.equal(request.headers.get("apikey"), environment.SUPABASE_PUBLISHABLE_KEY);
    assert.equal(request.headers.has("authorization"), false);
    assert.equal(request.headers.has(BUSINESS_OPERATIONS_WORKER_INTERNAL_HEADER), false);
    assert.equal(await request.clone().text(), "");
    const authorized = await authorizeInternalRunnerRequest(request, {
      runnerName: "business-operations-worker",
      internalSecretHeader: BUSINESS_OPERATIONS_WORKER_INTERNAL_HEADER,
      dependencies: {
        readSecret: () => environment.STOCK_MARKET_RUNNER_SECRET,
        now: () => timestamp,
        claimNonce: (request) => {
          const unused = !claimed.has(request.nonceHash);
          claimed.add(request.nonceHash);
          return Promise.resolve(unused);
        },
      },
    });
    if (!authorized.ok) return authorized.response;
    return handleBusinessOperationsWorkerRequest(authorized.request, {
      readRunnerSecret: () => environment.STOCK_MARKET_RUNNER_SECRET,
      createRepository: () => ({
        recoverPayrollLiabilities: () => Promise.resolve([]),
        recoverTaxLiabilities: () => Promise.resolve([]),
        claimDueOperatingPeriods: ({ batchLimit }) => {
          assert.equal(batchLimit, 25);
          return Promise.resolve(closed === 0 ? [claim] : []);
        },
        closeClaimedOperatingPeriod: ({ idempotencyKey }) => {
          assert.equal(idempotencyKey, `business-period-close:${claim.claimKey}`);
          closed += 1;
          return Promise.resolve({
            closeReceiptKey: `bopr_${"a".repeat(32)}`,
            businessKey: claim.businessKey,
            payrollPeriodKey: claim.payrollPeriodKey,
            replayed: false,
          });
        },
      }),
    });
  }
  const invoke = (id) => runEconomyWorkerTick({
    job: "business-operating-periods", target: "disposable", environment,
    fetchImpl: worker, now: () => timestampMs, nonceFactory: () => id,
  });
  const first = await invoke(nonce);
  assert.equal(first.ok, true);
  assert.equal(first.counts.closedCount, 1);
  const replay = await invoke(nonce);
  assert.equal(replay.ok, false);
  assert.equal(replay.status, 409);
  const next = await invoke("00000000-0000-4000-8000-000000000099");
  assert.equal(next.ok, true);
  assert.equal(next.counts.closedCount, 0);
  assert.equal(requests, 3);
  assert.equal(closed, 1);
  assert.equal(JSON.stringify(first).includes(environment.STOCK_MARKET_RUNNER_SECRET), false);
});

test("hosted Business signing accepts the fixed project route across the Edge proxy and rejects tampering", async () => {
  const project = "https://hyagywlfurjjscsfxhkr.supabase.co";
  const otherProject = "https://aaaaaaaaaaaaaaaaaaaa.supabase.co";
  const edge = "https://edge-runtime.supabase.com";
  const proxy = "http://forwarded-runtime.invalid";
  const route = "/business-operations-worker";
  const publicUrl = `${project}/functions/v1${route}`;
  const claims = new Set();
  let nonceAttempts = 0;
  const invoke = (incoming, { configuredProject = project, body, normalize = true, signedUrl } = {}) => runEconomyWorkerTick({
    job: "business-operating-periods",
    target: "staging",
    environment,
    now: () => timestampMs,
    nonceFactory: () => nonce,
    fetchImpl: async (url, { method, headers }) => {
      assert.equal(url, publicUrl);
      const signature = signedUrl ? createInternalRunnerHeaders({
        runnerName: "business-operations-worker",
        url: signedUrl,
        bodyText: "",
        publishableKey: environment.SUPABASE_PUBLISHABLE_KEY,
        runnerSecret: environment.STOCK_MARKET_RUNNER_SECRET,
        timestampSeconds: timestampMs / 1000,
        nonce,
      }) : headers;
      const request = new Request(incoming, {
        method, body, headers: { ...signature, "x-forwarded-host": "spoofed.invalid" },
      });
      const canonicalSignatureUrl = normalize
        ? businessOperationsWorkerSignatureUrl(request.url, configuredProject)
        : undefined;
      if (canonicalSignatureUrl === null) return Response.json({ ok: false }, { status: 401 });

      const authorization = await authorizeInternalRunnerRequest(request, {
        runnerName: "business-operations-worker",
        internalSecretHeader: BUSINESS_OPERATIONS_WORKER_INTERNAL_HEADER,
        canonicalSignatureUrl,
        dependencies: {
          readSecret: () => environment.STOCK_MARKET_RUNNER_SECRET,
          now: () => timestamp,
          claimNonce: async ({ nonceHash }) => {
            nonceAttempts += 1;
            if (claims.has(nonceHash)) return false;
            claims.add(nonceHash);
            return true;
          },
        },
      });
      if (!authorization.ok) return authorization.response;
      assert.equal(authorization.request.url, incoming);
      const counts = Object.fromEntries(scheduler.jobs["business-operating-periods"].receiptCounts.map((field) => [field, 0]));
      return Response.json({ ok: true, ...counts });
    },
  });

  assert.equal(businessOperationsWorkerSignatureUrl(publicUrl, project), publicUrl);
  assert.equal(businessOperationsWorkerSignatureUrl(`${proxy}${route}`, project), publicUrl);
  assert.equal(businessOperationsWorkerSignatureUrl(`${origin}/functions/v1${route}`, origin),
    `${origin}/functions/v1${route}`);
  for (const [incoming, options] of [
    [`${edge}${route}`, { normalize: false }],
    [`${edge}${route}`, { configuredProject: otherProject }],
    [`${edge}${route}`, { configuredProject: "https://hyagywlfurjjscsfxhkr.supabase.co.example.com" }],
    [`${edge}${route}/other`, {}],
    [`${edge}${route}?scope=other`, {}],
    [`${edge}${route}`, { body: "{}" }],
    [`${proxy}${route}`, { signedUrl: `${proxy}${route}` }],
    [`${proxy}${route}`, { signedUrl: `${otherProject}/functions/v1${route}` }],
  ]) assert.equal((await invoke(incoming, options)).status, 401);
  assert.equal(nonceAttempts, 0);

  assert.equal((await invoke(`${proxy}${route}`)).status, 200);
  assert.equal((await invoke(`${edge}/functions/v1${route}`)).status, 409);
  assert.equal(claims.size, 1);
  assert.equal(nonceAttempts, 2);
});

test("standard FX tick uses database scheduler authentication and the real standard settlement handler", async () => {
  let applied = 0;
  const claim = {
    gameSessionId: "00000000-0000-4000-8000-000000000051",
    orderKey: `fxo_${"a".repeat(32)}`,
    leaseToken: "00000000-0000-4000-8000-000000000052",
    settlesAt: "2026-12-08T00:00:00Z",
  };
  const invoke = (vars = environment) => runEconomyWorkerTick({
    job: "standard-fx-settlement",
    target: "disposable",
    environment: vars,
    fetchImpl: async (url, options) => {
      assert.equal(url, `${origin}/functions/v1/banking-fx-orchestrator`);
      const request = new Request(url, options);
      assert.equal(request.headers.has("apikey"), false);
      assert.equal(request.headers.has("authorization"), false);
      assert.equal(await request.clone().text(), "");
      return handleBankingFxOrchestratorRequest(request, {
        now: () => timestamp,
        randomUuid: () => nonce,
        createRepository: () => ({
          verifySchedulerToken: ({ schedulerName, tokenSha256 }) => {
            assert.equal(schedulerName, BANKING_FX_SCHEDULER_NAME);
            return Promise.resolve(tokenSha256 === createHash("sha256").update(environment.ECONOVARIA_FX_SCHEDULER_TOKEN).digest("hex"));
          },
          claimDueOrders: ({ limit, leaseSeconds }) => {
            assert.equal(limit, 25);
            assert.equal(leaseSeconds, 300);
            return Promise.resolve(applied === 0 ? [claim] : []);
          },
          settleOrder: ({ claim }) => {
            applied += 1;
            return Promise.resolve({ outcome: "applied", orderKey: claim.orderKey, status: "settled" });
          },
        }),
      });
    },
  });
  assert.equal((await invoke({ ...environment, ECONOVARIA_FX_SCHEDULER_TOKEN: "b".repeat(64) })).status, 401);
  assert.equal(applied, 0);
  assert.equal((await invoke()).counts.appliedCount, 1);
  assert.equal((await invoke()).counts.appliedCount, 0);
  assert.equal(applied, 1);
});

test("operator ticks pin known environments and reject untrusted response text", async () => {
  let sends = 0;
  const run = (target, vars) => runEconomyWorkerTick({
    job: "standard-fx-settlement",
    target,
    environment: vars,
    fetchImpl: (url) => {
      sends += 1;
      assert.equal(url, "https://hyagywlfurjjscsfxhkr.supabase.co/functions/v1/banking-fx-orchestrator");
      return Promise.resolve(Response.json({
        ok: false,
        error: { message: "unexpected value must stay private" },
        summary: { appliedCount: 1, failedCount: 1, inappropriate: "private value" },
      }, { status: 500 }));
    },
  });
  const bad = { ...environment, SUPABASE_URL: "https://example.test/" };
  await assert.rejects(run("disposable", bad), /loopback/);
  await assert.rejects(run("staging", { ...bad, ECONOVARIA_FX_SCHEDULER_TOKEN: "malformed" }), /requires ECONOVARIA_FX_SCHEDULER_TOKEN/);
  assert.equal(sends, 0);
  const receipt = await run("staging", bad);
  assert.deepEqual(receipt, {
    job: "standard-fx-settlement", target: "staging", ok: false, status: 500,
    counts: { appliedCount: 1, failedCount: 1 },
  });
  assert.equal(sends, 1);
});

test("a malformed 2xx or fetch failure does not report worker success", async () => {
  const options = { job: "standard-fx-settlement", target: "disposable", environment };
  await assert.rejects(runEconomyWorkerTick({
    ...options, fetchImpl: () => Promise.resolve(Response.json({ ok: true })),
  }), /success receipt was invalid/);
  await assert.rejects(runEconomyWorkerTick({
    ...options, fetchImpl: () => Promise.resolve(Response.json({ ok: true, padding: "x".repeat(4096) })),
  }), /success receipt was invalid/);
  await assert.rejects(runEconomyWorkerTick({
    ...options, fetchImpl: () => Promise.reject(new Error(environment.ECONOVARIA_FX_SCHEDULER_TOKEN)),
  }), /^Error: Worker request failed\.$/);
});

test("default worker transport sends empty non-browser POSTs and never follows a redirect", { timeout: 5000 }, async (t) => {
  const requests = [];
  const server = createServer((request, response) => {
    let bodyBytes = 0;
    request.on("data", (chunk) => { bodyBytes += chunk.length; });
    request.on("end", () => {
      requests.push({ method: request.method, url: request.url, headers: request.headers, bodyBytes });
      if (request.url === "/functions/v1/business-operations-worker") {
        const counts = Object.fromEntries(
          scheduler.jobs["business-operating-periods"].receiptCounts.map((field) => [field, 0]),
        );
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ ok: true, ...counts }));
        return;
      }
      response.writeHead(307, { location: "/unexpected-redirect" });
      response.end("Private upstream diagnostic");
    });
  });
  const listening = once(server, "listening");
  server.listen(0, "127.0.0.1");
  try {
    await listening;
  } catch (error) {
    if (error.code !== "EPERM" && error.code !== "EACCES") throw error;
    t.skip(`Loopback listen denied by the test environment (${error.code})`);
    return;
  }
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));

  const options = {
    target: "disposable",
    environment: { ...environment, SUPABASE_URL: `http://127.0.0.1:${server.address().port}` },
    now: () => timestampMs,
    nonceFactory: () => nonce,
  };
  const receipt = await runEconomyWorkerTick({ job: "business-operating-periods", ...options });
  assert.equal(receipt.ok, true);
  assert.equal(receipt.counts.closedCount, 0);
  await assert.rejects(runEconomyWorkerTick({ job: "standard-fx-settlement", ...options }), /^Error: Worker request failed\.$/);

  assert.deepEqual(requests.map(({ method, url, bodyBytes }) => [method, url, bodyBytes]), [
    ["POST", "/functions/v1/business-operations-worker", 0],
    ["POST", "/functions/v1/banking-fx-orchestrator", 0],
  ]);
  for (const { headers } of requests) {
    assert.deepEqual(Object.keys(headers).filter((header) => header.startsWith("sec-fetch-")), []);
    for (const header of ["authorization", "cookie", "origin", "referer"]) {
      assert.equal(headers[header], undefined);
    }
  }
  const [business, fx] = requests;
  assert.equal(business.headers["content-length"], "0");
  assert.equal(business.headers.apikey, environment.SUPABASE_PUBLISHABLE_KEY);
  assert.equal(business.headers["x-econovaria-runner-timestamp"], String(timestampMs / 1000));
  assert.equal(business.headers["x-econovaria-runner-nonce"], nonce);
  assert.match(business.headers["x-econovaria-runner-signature"], /^v1=[A-Za-z0-9_-]{43}$/u);
  assert.equal(business.headers[BUSINESS_OPERATIONS_WORKER_INTERNAL_HEADER], undefined);
  assert.equal(fx.headers["x-econovaria-scheduler-token"], environment.ECONOVARIA_FX_SCHEDULER_TOKEN);
  assert.equal(fx.headers.apikey, undefined);
});

const unitDirectory = new URL("../ops/worker-schedulers/systemd/", import.meta.url);
const readUnit = (suffix) => readFileSync(
  new URL(`econovaria-staging-worker@.${suffix}`, unitDirectory),
  "utf8",
);
const unitSetting = (unit, key) => unit.match(new RegExp(`^${key}=(.*)$`, "mu"))?.[1];

test("staging timer follows both declared UTC minute jobs without scheduling backlog ticks", () => {
  const timer = readUnit("timer");
  assert.deepEqual(Object.keys(scheduler.jobs), [
    "business-operating-periods",
    "standard-fx-settlement",
  ]);
  assert.equal(scheduler.timezone, "UTC");
  for (const job of Object.values(scheduler.jobs)) assert.equal(job.cron, "* * * * *");
  assert.equal(unitSetting(timer, "OnCalendar"), "*-*-* *:*:00 UTC");
  assert.equal(unitSetting(timer, "Persistent"), "false");
  assert.equal(unitSetting(timer, "Unit"), undefined, "systemd must start the corresponding service instance");
});

test("staging instances execute one bounded tick with per-job configuration and a fixed target", () => {
  const service = readUnit("service");
  assert.equal(unitSetting(service, "Type"), "oneshot");
  assert.equal(unitSetting(service, "DynamicUser"), "yes");
  assert.equal(unitSetting(service, "LoadCredential"), "worker-env:/etc/econovaria/worker-schedulers/staging/%i.env");
  assert.equal(
    unitSetting(service, "ExecStart"),
    "/opt/econovaria/worker-schedulers/staging/node/bin/node --env-file=${CREDENTIALS_DIRECTORY}/worker-env /opt/econovaria/worker-schedulers/staging/release/scripts/run-economy-worker-tick.mjs %i staging",
  );
  const timeoutMs = Number(unitSetting(service, "TimeoutStartSec")?.replace(/s$/u, "")) * 1000;
  assert.ok(timeoutMs > scheduler.timeoutMs && timeoutMs < 60_000);
  assert.equal(unitSetting(service, "TimeoutStartFailureMode"), "kill");
  assert.equal(unitSetting(service, "RemainAfterExit"), undefined);
  assert.equal(unitSetting(service, "Restart"), undefined, "retry on the next scheduled tick");
});
