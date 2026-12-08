import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { runEconomyWorkerTick } from "./run-economy-worker-tick.mjs";
import { authorizeInternalRunnerRequest } from "../backend/src/security/internalRunnerAuth.ts";
import {
  BUSINESS_OPERATIONS_WORKER_INTERNAL_HEADER,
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
