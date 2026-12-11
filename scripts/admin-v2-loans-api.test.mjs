import assert from "node:assert/strict";
import { readBrowserSource as readFile } from "./lib/browser-module-source.mjs";
import test from "node:test";
import { createLoansController } from "../admin/v2/src/routes/loans/LoansController.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Loan notifications open the review queue for the selected class and refresh only after a committed review", async () => {
  const applicationId = `lna_${"a".repeat(32)}`;
  const gameId = "synthetic-review-class";
  const reads = [];
  const mutations = [];
  let refreshes = 0;
  let allowed = false;
  let resolveReview;
  const api = {
    async readLoans(input) { reads.push(input); throw { status: 503 }; },
    async reviewApplication(input) {
      mutations.push(input);
      if (mutations.length > 1) throw { status: 409 };
      return new Promise(resolve => { resolveReview = resolve; });
    },
    upsertProduct() {},
    restructureLoan() {},
    serviceLoans() {},
  };
  const controller = createLoansController({
    api,
    selectedGameId: gameId,
    hasPermission: () => allowed,
    onReviewCompleted: () => { refreshes += 1; },
  });
  try {
    assert.equal(controller.openApplicationReviewQueue(applicationId), false);
    allowed = true;
    assert.equal(controller.openApplicationReviewQueue([applicationId]), false);
    assert.equal(controller.openApplicationReviewQueue("/external"), false);
    assert.equal(controller.openApplicationReviewQueue(applicationId), true);
    assert.deepEqual(reads, [{ gameId }]);
    assert.deepEqual(mutations, []);

    const review = controller.reviewApplication({ id: applicationId }, "approve", "Synthetic review");
    assert.equal(refreshes, 0);
    resolveReview({ status: "approved" });
    assert.equal((await review).ok, true);
    assert.equal(refreshes, 1);
    assert.equal(mutations[0].gameId, gameId);
    assert.equal(mutations[0].applicationId, applicationId);

    const rejection = await controller.reviewApplication({ id: applicationId }, "decline", "Stale review");
    assert.equal(rejection.ok, false);
    assert.equal(rejection.error.code, "CONFLICT");
    assert.equal(rejection.unconfirmed, undefined);
    assert.equal(refreshes, 1);
  } finally {
    controller.destroy();
  }
});

test("Pending applications and reads started before an unconfirmed decision can’t clear the requirement to check", async () => {
  const application = {
    id: `lna_${"a".repeat(32)}`, status: "pending_review", amount: 12, creditScore: 700, projectedPayment: 3,
    affordabilityRatio: 0.25, createdAt: "2026-12-10T00:00:00Z",
  };
  const portfolio = { data: {
    applications: [application], loans: [], payments: [], products: [], currencyTotals: [],
    summary: { loanCount: 0, openLoanCount: 0, delinquentCount: 0, defaultedCount: 0, paidCount: 0, pendingApplicationCount: 1, paymentCount: 0 },
  } };
  const recorded = { data: { ...portfolio.data, applications: [{ ...application, status: "approved" }] } };
  const olderRead = Promise.withResolvers();
  const decisions = [];
  let reads = 0;
  const controller = createLoansController({
    selectedGameId: "synthetic-review-class", hasPermission: () => true,
    api: {
      readLoans() {
        reads += 1;
        if (reads === 1) return olderRead.promise;
        return Promise.resolve(reads === 2 ? portfolio : recorded);
      },
      async reviewApplication(input) {
        decisions.push(input);
        throw { status: 504, code: "VALIDATION_FAILED" };
      },
      upsertProduct() {}, restructureLoan() {}, serviceLoans() {},
    },
  });
  try {
    const beforeDecision = controller.load();
    assert.equal((await controller.reviewApplication(application, "approve", "Reviewed terms")).unconfirmed, true);
    olderRead.resolve(recorded);
    assert.equal((await beforeDecision).status, "ready");
    assert.equal((await controller.reviewApplication(application, "approve", "Reviewed terms")).unconfirmed, true);
    assert.equal(decisions.length, 1);
    assert.equal((await controller.load()).status, "ready");
    assert.equal(controller.getState().data.applications[0].status, "pending_review");
    assert.equal((await controller.reviewApplication(application, "approve", "Reviewed terms")).unconfirmed, true);
    assert.equal(decisions.length, 1);
    assert.equal((await controller.load()).data.applications[0].status, "approved");
  } finally {
    controller.destroy();
  }
});

test("Loans V2 consumes the economy-scoped authoritative supervisory contract", async () => {
  const [navigation, client, controller, route, app] = await Promise.all([
    read("admin/v2/src/core/navigation-registry.js"),
    read("admin/v2/src/routes/loans/LoansApiClient.js"),
    read("admin/v2/src/routes/loans/LoansController.js"),
    read("admin/v2/src/routes/loans/LoansRoute.js"),
    read("admin/v2/src/app.js"),
  ]);

  assert.match(navigation, /id:\s*"loans"[\s\S]*?permission:\s*"economy\.adjust"[\s\S]*?migration:\s*"v2"/);
  assert.match(client, /\/economy\/loans/);
  assert.match(client, /readLoans/);
  assert.match(client, /reviewApplication/);
  assert.match(client, /upsertProduct/);
  assert.match(client, /restructureLoan/);
  assert.match(client, /serviceLoans/);
  assert.match(controller, /normalizeLoansReadModel/);
  assert.match(controller, /beginAdminDataLoad/);
  assert.match(controller, /hasPermission\("economy\.adjust"\)/);
  assert.match(route, /implementationStatus = "configured"/);
  assert.match(route, /Review loan applications, balances, and repayments for this class/);
  assert.doesNotMatch(route, /Internal ownership and ledger identifiers are not exposed/);
  assert.match(app, /createLoansApiClient\(\{ fetchImpl: transport \}\)/);
  assert.match(app, /createLoansController\(\{[\s\S]*?api: loansApi[\s\S]*?selectedGameId[\s\S]*?hasPermission/);
  assert.doesNotMatch(client, /Authorization/);
});

test("Admin Loans backend publishes privacy-safe portfolio, repayment, application and product projections", async () => {
  const [operations, supervision] = await Promise.all([
    read("backend/supabase/functions/admin-api/businessBankingOperations.ts"),
    read("backend/supabase/functions/admin-api/businessBankingLoanSupervision.ts"),
  ]);
  const backend = `${operations}\n${supervision}`;

  assert.match(operations, /input\.suffix === "\/economy\/loans"[\s\S]*?request\.method === "GET"/);
  for (const table of ["player_loans", "loan_payments", "loan_applications", "loan_products", "business_entities", "players"]) {
    assert.match(backend, new RegExp(`from\\("${table}"\\)`, "u"), `missing Loans source ${table}`);
  }
  for (const publicPrefix of ["lon", "pay", "lna", "lop", "biz"]) {
    assert.match(backend, new RegExp(`publicKey\\([^)]*, "${publicPrefix}"\\)`, "u"));
  }
  for (const prohibitedProjection of ["ledger_entry_id", "request_hash", "idempotency_key", "repayment_source"]) {
    assert.doesNotMatch(supervision, new RegExp(`['\"]${prohibitedProjection}['\"]`, "u"));
  }
  assert.match(operations, /projectLoanApplicationRows\(data\)/u);
  assert.doesNotMatch(
    operations,
    /"public_key,player_id,business_id,loan_product_id,[^"]*"/u,
    "legacy loan-application reads must not select internal ownership UUIDs",
  );
  assert.match(supervision, /uniqueInternalIds/);
  assert.match(supervision, /playerReference/);
  assert.match(supervision, /currencyTotals/);
  assert.ok(operations.includes("(?:economy\\/)?loan-applications"));
  assert.ok(operations.includes("(?:economy\\/)?loans"));
  assert.match(operations, /"\/economy\/loan-products"/);
  assert.match(operations, /"\/economy\/loans\/service"/);
});

test("Business Banking row extraction preserves projector, dispatch and scalar source parity", async () => {
  const { createHash } = await import("node:crypto");
  const operations = await read("backend/supabase/functions/admin-api/businessBankingOperations.ts");
  const projection = await read("backend/supabase/functions/admin-api/businessBankingRowProjection.ts");
  const hash = (value) => createHash("sha256").update(value).digest("hex");
  const originalProjection = projection.slice(projection.indexOf("  function projectBusinessRows("), projection.indexOf("\n  return { projectBusinessRows")).split("\n").map(line => line.startsWith("  ") ? line.slice(2) : line).join("\n");
  assert.equal(hash(originalProjection), "e761427ef9f3dd22d956afc2b88f46d95f1e88f96b1ad2af54e93256e355797d");
  assert.equal(hash(operations.slice(operations.indexOf("export async function handleBusinessBankingAdminOperation("), operations.indexOf("async function rpc(")).trim()), "58297726a344ef51de3128b96cf9fa463f922137974b6d1a5607cb35ee5c9fb0");
  assert.equal(hash(operations.slice(operations.indexOf("async function rpc(")).trim()), "75f14bc7624ceaceaf67103d584a5170590e9aca26250209fb32fceb008d0adc");
});

test("Business Banking public rows preserve allowlists, validation and null handling without I/O", async () => {
  const { handleBusinessBankingAdminOperation } = await import("../backend/supabase/functions/admin-api/businessBankingOperations.ts");
  const key = "biz_" + "a".repeat(32);
  const calls = [];
  async function request(rows, suffix = "/businesses") {
    const query = { select() { return this; }, eq(...args) { calls.push(args); return this; },
      order() { return this; }, limit() { return this; }, then(resolve) { return Promise.resolve({ data: rows, error: null }).then(resolve); } };
    return handleBusinessBankingAdminOperation({ from() { return query; }, rpc() { throw Error("Unexpected RPC"); } },
      { request: new Request("https://fixture.invalid" + suffix), gameId: "synthetic-game", staffUserId: "synthetic-staff", suffix });
  }
  const result = await request([null, [], { public_key: key, legal_name: "Synthetic", status: "active", failure_count: 0, private_id: "must-not-leak", capitalization: "123.4500" }]);
  assert.equal(result.status, 200);
  assert.equal(result.body.data.businesses.length, 1);
  assert.equal(result.body.data.businesses[0].operational_readiness, "unknown");
  assert.equal(result.body.data.businesses[0].capitalization, "123.4500");
  assert.equal("private_id" in result.body.data.businesses[0], false);
  assert.deepEqual(calls[0], ["game_session_id", "synthetic-game"]);
  assert.deepEqual((await request(null)).body.data.businesses, []);
  assert.equal((await request({})).status, 400);
  assert.equal((await request([{ public_key: "invalid" }])).body.code, "invalid_public_key");
  const attention = (await request([{ public_key: key, status: "suspended", failure_count: 2 }])).body.data.businesses[0];
  assert.deepEqual(attention.attention_flags, ["status:suspended", "recorded-failures"]);
  assert.equal(attention.operational_readiness, "attention");
  assert.equal((await request([{ public_key: key, status: "closed" }])).body.data.businesses[0].operational_readiness, "closed");
  const application = { public_key: "lna_" + "b".repeat(32), amount: "50.0000", purpose: "Synthetic", private_id: "must-not-leak" };
  const loan = (await request([application], "/loan-applications")).body.data.applications[0];
  assert.equal(loan.amount, "50.0000");
  assert.equal("private_id" in loan, false);
});

test("Loans re-entry restarts an interrupted first read and ignores its late result", async () => {
  const gameId = "10000000-0000-4000-8000-000000000001";
  const reads = [];
  const unexpectedMutation = () => assert.fail("Re-entering Loans must be read-only");
  let cancellations = 0;
  const controller = createLoansController({
    selectedGameId: gameId,
    hasPermission: (permission) => permission === "economy.adjust",
    api: {
      readLoans(scope) {
        assert.deepEqual(scope, { gameId });
        const read = Promise.withResolvers();
        reads.push(read);
        return read.promise;
      },
      cancelLoansRequest() { cancellations += 1; },
      reviewApplication: unexpectedMutation,
      upsertProduct: unexpectedMutation,
      restructureLoan: unexpectedMutation,
      serviceLoans: unexpectedMutation,
    },
  });

  const retiredLoad = controller.load();
  const retiredVersion = controller.getState().requestVersion;
  controller.deactivate();
  assert.equal(cancellations, 2);
  assert.equal(controller.getState().requestVersion, 0, "The shell uses zero to admit its next first load");

  const returnedLoad = controller.load();
  assert.ok(controller.getState().requestVersion > retiredVersion);
  const snapshot = (loanCount) => ({
    data: {
      summary: { loanCount, openLoanCount: 0, delinquentCount: 0, defaultedCount: 0, paidCount: 0, pendingApplicationCount: 0, paymentCount: 0 },
      loans: [], payments: [], applications: [], products: [], currencyTotals: [],
    },
  });
  reads[1].resolve(snapshot(0));
  await returnedLoad;
  reads[0].resolve(snapshot(10));
  await retiredLoad;
  const confirmed = controller.getState();
  assert.equal(confirmed.status, "empty");
  assert.equal(confirmed.data.summary.loanCount, 0);

  const refresh = controller.load();
  assert.equal(controller.getState().status, "refreshing");
  controller.deactivate();
  const retained = controller.getState();
  assert.equal(retained.status, "stale");
  assert.strictEqual(retained.data, confirmed.data);
  assert.equal(retained.updatedAt, confirmed.updatedAt);
  reads[2].resolve(snapshot(20));
  await refresh;
  assert.strictEqual(controller.getState(), retained);
  controller.destroy();
});
