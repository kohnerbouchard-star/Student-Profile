import assert from "node:assert/strict";
import test from "node:test";

import { createContractsApiClient } from "../admin/v2/src/api/contracts-api-client.js";
import {
  createContractsController,
  normalizeContractDetail,
  normalizeContractsReadModel,
} from "../admin/v2/src/routes/contracts/ContractsController.js";
import { ContractForm } from "../admin/v2/src/routes/contracts/ContractForm.js";
import { formatContractDateTime, normalizeContractTimeZone, resolveContractLocalDateTime } from "../admin/v2/src/core/contract-time-zone.js";
import { createAccountDocument } from "./admin-account-controls-dom-fixture.mjs";
import { normalizeContractCreate } from "../backend/supabase/functions/admin-api/mutationAdapters.ts";
import { ADMIN_DATA_STATES } from "../admin/v2/src/core/data-state.js";
import { getAdminNavigationRoute, isMigratedAdminRoute } from "../admin/v2/src/core/navigation-registry.js";

const GAME_ID = "10000000-0000-4000-8000-000000000001";
const CONTRACT_ID = "20000000-0000-4000-8000-000000000002";
const PROGRESS_ID = "30000000-0000-4000-8000-000000000003";
const PLAYER_ID = "40000000-0000-4000-8000-000000000004";
const IDEMPOTENCY = "admin.contracts.test.50000000-0000-4000-8000-000000000005.1";
const CHOICE_QUESTIONS = [{
  questionKey: "q1", prompt: "어떤 선택이 관측값으로 뒷받침됩니까?",
  options: [{ optionKey: "o1", label: "Review the readings" }, { optionKey: "o2", label: "측정값을 비교하세요" }],
}];

function response(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function contract(overrides = {}) {
  return {
    id: CONTRACT_ID,
    contractId: CONTRACT_ID,
    contractKey: "market-evidence",
    title: "시장 증거 분석",
    description: `Explain interconnected effects without exposing ${PLAYER_ID} in presentation copy.`,
    instructions: "Write a concise evidence-based response.",
    category: "economics",
    status: "active",
    visibility: "targeted",
    sourceType: "teacher",
    targetingPayload: { countryCodes: ["NORTHREACH", "YRETHIA"], playerIds: [PLAYER_ID] },
    requirementsPayload: { manualText: "Submit written evidence." },
    rewardPayload: { cash: { amount: 75, currencyCode: "NRC" }, items: [{ storeItemId: PLAYER_ID, quantity: 2 }] },
    completionMode: "manual_review",
    deadlineAt: "2027-01-20T08:00:00.000Z",
    progressCount: 3,
    submittedCount: 1,
    completedCount: 1,
    rewardIssuedCount: 1,
    metadata: { difficulty: "Advanced", materials: [{ type: "link", title: "Guide" }], reviewNote: "Use the rubric." },
    createdAt: "2026-08-07T01:00:00.000Z",
    updatedAt: "2026-08-07T02:00:00.000Z",
    ...overrides,
  };
}

function displayProjection(model) {
  return model.contracts.map(({ resourceId: _resourceId, ...row }) => row);
}

test("Contracts navigation is source-owned V2 and permission-bound without a legacy handoff", () => {
  const route = getAdminNavigationRoute("contracts");
  assert.equal(route.migration, "v2");
  assert.equal(route.migrated, true);
  assert.equal(route.legacyDestination, null);
  assert.deepEqual(route.permission.allOf, ["contracts.manage"]);
  assert.equal(isMigratedAdminRoute("contracts"), true);
  assert.equal(getAdminNavigationRoute("overview").migration, "v2");
  assert.equal(getAdminNavigationRoute("store").migration, "v2");
  assert.equal(getAdminNavigationRoute("market").migration, "v2");
});

test("Contracts read model covers zero, one, many, Korean, long content, lifecycle summaries, and no display UUID leakage", () => {
  const empty = normalizeContractsReadModel({ data: { contracts: [] } });
  assert.equal(empty.isEmpty, true);
  assert.equal(empty.summary.totalCount, 0);

  const one = normalizeContractsReadModel({ data: { contracts: [contract()] } });
  assert.equal(one.isEmpty, false);
  assert.equal(one.contracts[0].title, "시장 증거 분석");
  assert.equal(one.contracts[0].description.includes(PLAYER_ID), false);
  assert.equal(one.contracts[0].targeting, "NORTHREACH, YRETHIA · 1 specifically targeted player");
  assert.equal(one.contracts[0].reward.label, "75 NRC + 2 items");
  assert.equal(one.contracts[0].submittedCount, 1);
  assert.equal(one.contracts[0].completedCount, 1);
  assert.doesNotMatch(JSON.stringify(displayProjection(one)), /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);

  const long = "긴 설명 ".repeat(2_000);
  const many = normalizeContractsReadModel({
    data: {
      contracts: [
        contract(),
        contract({ id: "21000000-0000-4000-8000-000000000002", contractId: "21000000-0000-4000-8000-000000000002", contractKey: "draft-one", title: "Draft", status: "draft", description: long }),
        contract({ id: "22000000-0000-4000-8000-000000000002", contractId: "22000000-0000-4000-8000-000000000002", contractKey: "archived-one", title: "Archived", status: "archived", submittedCount: 0, completedCount: 2 }),
      ],
    },
  });
  assert.equal(many.contracts.length, 3);
  assert.equal(many.contracts[1].description.length <= 8_000, true);
  assert.deepEqual(many.statuses, ["active", "archived", "draft"]);
  assert.equal(many.summary.totalCount, 3);
  assert.equal(many.summary.activeCount, 1);
  assert.equal(many.summary.completedCount, 4);
});

test("Contract detail joins player-safe submissions to authoritative progress and exposes review/reward lifecycle only", () => {
  const list = normalizeContractsReadModel({ data: { contracts: [contract()] } });
  const detail = normalizeContractDetail({
    progress: {
      ok: true,
      contract: { contractId: CONTRACT_ID, title: "시장 증거 분석", status: "active" },
      progress: [
        {
          progressId: PROGRESS_ID,
          contractId: CONTRACT_ID,
          playerId: PLAYER_ID,
          status: "submitted",
          evidencePayload: { writtenResponse: "수요가 증가했습니다." },
          resultPayload: {},
          submittedAt: "2026-08-07T02:00:00.000Z",
          updatedAt: "2026-08-07T11:00:00.123456+09:00",
          completedAt: null,
          rewardIssuedAt: null,
        },
        {
          progressId: "31000000-0000-4000-8000-000000000003",
          contractId: CONTRACT_ID,
          playerId: PLAYER_ID,
          status: "completed",
          evidencePayload: {},
          resultPayload: { feedback: "Approved" },
          submittedAt: "2026-08-07T02:00:00.000Z",
          completedAt: "2026-08-07T03:00:00.000Z",
          rewardIssuedAt: null,
        },
      ],
    },
    submissions: {
      data: {
        submissions: [
          {
            progressId: PROGRESS_ID,
            playerId: PLAYER_ID,
            displayName: "김하늘",
            rosterLabel: "Y10-07",
            country: "NORTHREACH",
            status: "submitted",
            evidence: "수요가 증가했습니다.",
          },
        ],
      },
    },
  }, list.contracts[0]);

  assert.equal(detail.summary.participantCount, 2);
  assert.equal(detail.participants[0].playerName, "김하늘");
  assert.equal(detail.participants[0].canReview, true);
  assert.equal(detail.participants[0].canIssueReward, false);
  assert.equal(detail.participants[0].updatedAt, "2026-08-07T11:00:00.123456+09:00");
  assert.equal(detail.participants[1].playerName, "Player");
  assert.equal(detail.participants[1].updatedAt, "");
  assert.equal(detail.participants[1].canReview, false);
  assert.equal(detail.participants[1].canIssueReward, true);
  for (const participant of detail.participants) {
    const visible = { ...participant, resourceId: undefined };
    assert.doesNotMatch(JSON.stringify(visible), /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
  }
});

test("Contract detail takes its source from the matching Staff summary only", () => {
  const [assignment] = normalizeContractsReadModel([contract({ sourceType: undefined })]).contracts;
  const read = (contractId) => normalizeContractDetail({
    progress: { contract: { contractId, sourceType: "story_event" }, progress: [] },
  }, assignment);
  assert.equal(read(CONTRACT_ID).sourceType, "story_event");
  assert.equal(read(PLAYER_ID).sourceType, "teacher");
});

test("Staff review evidence belongs to the exact version it will send for review", () => {
  const [assignment] = normalizeContractsReadModel([contract()]).contracts;
  const updatedAt = "2026-08-07T11:00:00.123456+09:00";
  const older = "2026-08-07T11:00:00.123455+09:00";
  const read = (evidencePayload, submissionVersion) => normalizeContractDetail({
    progress: { progress: [{ progressId: PROGRESS_ID, status: "submitted", evidencePayload, updatedAt }] },
    submissions: { data: { submissions: [{
      progressId: PROGRESS_ID,
      displayName: "김하늘",
      evidence: "Formatted evidence",
      resultPayload: { feedback: "Review from the roster projection" },
      updatedAt: submissionVersion,
    }] } },
  }, assignment).participants[0];
  const current = read({ writtenResponse: "Current written evidence" }, older);
  assert.equal(current.updatedAt, updatedAt);
  assert.equal(current.playerName, "김하늘");
  assert.equal(current.evidence, "Current written evidence");
  assert.equal(current.feedback, "");
  assert.equal(current.canReview, true);
  const files = { files: [{ label: "Worksheet.pdf" }] };
  const inconsistent = read(files, older);
  assert.match(inconsistent.evidence, /Submitted evidence couldn’t be displayed/);
  assert.equal(inconsistent.canReview, false);
  const consistent = read(files, updatedAt);
  assert.equal(consistent.evidence, "Formatted evidence");
  assert.equal(consistent.canReview, true);
});

test("Staff written evidence preserves the recorded note and optional link in either read snapshot", () => {
  const [assignment] = normalizeContractsReadModel([contract({ completionMode: "manual_review" })]).contracts;
  const updatedAt = "2026-08-07T11:00:00.123456+09:00";
  const link = "https://school.example/assignments/calibration?copy=original";
  const read = (evidencePayload, submissionVersion = updatedAt) => normalizeContractDetail({
    progress: { progress: [{ progressId: PROGRESS_ID, status: "submitted", evidencePayload, updatedAt }] },
    submissions: { data: { submissions: [{ progressId: PROGRESS_ID, evidence: link, updatedAt: submissionVersion }] } },
  }, assignment).participants[0];
  for (const version of [updatedAt, "2026-08-07T11:00:00.123455+09:00"]) {
    const note = "교정 결과. The second reading is more precise.";
    assert.equal(read({ note, submissionUrl: link }, version).evidence, `${note}\n${link}`);
    assert.equal(read({ note }, version).evidence, note);
    assert.equal(read({ submissionUrl: link }, version).evidence, link);
    assert.equal(read({ note, submissionUrl: "javascript:invalid()" }, version).evidence, note);
    const malformed = read({ note: { text: "fake" }, submissionUrl: "not a URL" }, version);
    assert.match(malformed.evidence, /Submitted evidence couldn’t be displayed/);
    assert.equal(malformed.canReview, false);
  }
  const answers = { note: "Optional explanation", answers: [{ prompt: "First question", answer: "First answer" }] };
  assert.equal(read(answers, "2026-08-07T11:00:00.123455+09:00").evidence, "First question: First answer");
});

test("Contracts API stays on the cookie-bound Admin BFF and uses existing authoritative endpoints", async () => {
  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    requests.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    if (url.endsWith(`/games/${GAME_ID}/contracts`) && init.method === "GET") {
      return response({ data: { contracts: [contract()] } });
    }
    if (url.endsWith(`/games/${GAME_ID}/contracts/${CONTRACT_ID}/progress`)) {
      return response({ ok: true, contract: { contractId: CONTRACT_ID }, progress: [] });
    }
    if (url.endsWith(`/games/${GAME_ID}/contracts/${CONTRACT_ID}/submissions`)) {
      return response({ data: { submissions: [] } });
    }
    if (url.endsWith(`/games/${GAME_ID}/contracts`) && init.method === "POST") {
      return response({ ok: true, contract: contract({ status: "draft" }) });
    }
    if (url.endsWith(`/games/${GAME_ID}/contracts/${CONTRACT_ID}`) && init.method === "PATCH") {
      return response({ ok: true, contract: contract({ status: "draft", ...(requests.at(-1)?.body || {}) }) });
    }
    if (url.endsWith(`/games/${GAME_ID}/contracts/${CONTRACT_ID}/publish`)) {
      return response({ ok: true, contract: contract({ status: "active" }) });
    }
    if (url.endsWith(`/games/${GAME_ID}/contracts/${CONTRACT_ID}/archive`)) {
      return response({ data: { archived: true, contract: contract({ status: "archived" }) } });
    }
    if (url.endsWith(`/games/${GAME_ID}/contracts/${CONTRACT_ID}/duplicate`)) {
      return response({ data: { duplicated: true, contract: contract({ status: "draft" }) } });
    }
    if (url.endsWith(`/games/${GAME_ID}/contracts/${CONTRACT_ID}/progress/${PROGRESS_ID}/review`)) {
      return response({ ok: true, contract: { contractId: CONTRACT_ID }, progress: { progressId: PROGRESS_ID, status: "completed" } });
    }
    if (url.endsWith(`/games/${GAME_ID}/contracts/${CONTRACT_ID}/progress/${PROGRESS_ID}/rewards/issue`)) {
      return response({ ok: true, rewardIssued: true, alreadyIssued: false, contract: { contractId: CONTRACT_ID }, progress: { progressId: PROGRESS_ID, status: "completed" }, rewardResult: {} });
    }
    return response({ code: "not_found" }, 404);
  };
  const api = createContractsApiClient({ fetchImpl });

  await api.readContracts({ gameId: GAME_ID });
  await api.readContractDetail({ gameId: GAME_ID, contractId: CONTRACT_ID });
  await api.createContract({ gameId: GAME_ID, contract: { title: "Draft", instructions: "Do it." }, idempotencyKey: IDEMPOTENCY });
  await api.updateContract({ gameId: GAME_ID, contractId: CONTRACT_ID, contract: { title: "Edited draft" }, idempotencyKey: `${IDEMPOTENCY}.update` });
  await api.publishContract({ gameId: GAME_ID, contractId: CONTRACT_ID, idempotencyKey: `${IDEMPOTENCY}.publish` });
  await api.archiveContract({ gameId: GAME_ID, contractId: CONTRACT_ID, idempotencyKey: `${IDEMPOTENCY}.archive` });
  await api.duplicateContract({ gameId: GAME_ID, contractId: CONTRACT_ID, idempotencyKey: `${IDEMPOTENCY}.duplicate` });
  await api.reviewProgress({ gameId: GAME_ID, contractId: CONTRACT_ID, progressId: PROGRESS_ID, action: "request_revision", feedback: "Add evidence.", idempotencyKey: `${IDEMPOTENCY}.review` });
  await api.issueRewards({ gameId: GAME_ID, contractId: CONTRACT_ID, progressId: PROGRESS_ID, idempotencyKey: `${IDEMPOTENCY}.rewards` });

  assert.ok(requests.every(({ url }) => url.startsWith("/api/admin/games/")));
  assert.ok(requests.every(({ init }) => init.credentials === "include"));
  assert.ok(requests.every(({ init }) => !("Authorization" in (init.headers || {}))));
  const update = requests.find(({ url, init }) => url.endsWith(`/contracts/${CONTRACT_ID}`) && init.method === "PATCH");
  assert.deepEqual(update.body, { title: "Edited draft" });
  const review = requests.find(({ url }) => url.endsWith(`/progress/${PROGRESS_ID}/review`));
  assert.deepEqual(review.body, { action: "request_revision", resultPayload: { feedback: "Add evidence." } });
  await api.reviewProgress({
    gameId: GAME_ID, contractId: CONTRACT_ID, progressId: PROGRESS_ID, action: "approve",
    expectedUpdatedAt: "2026-08-07T11:00:00.123456+09:00", idempotencyKey: `${IDEMPOTENCY}.observed`,
  });
  assert.deepEqual(requests.at(-1).body, {
    action: "approve", resultPayload: {}, expectedUpdatedAt: "2026-08-07T11:00:00.123456+09:00",
  });
  assert.equal(review.body.playerId, undefined);
  assert.equal(review.body.staffId, undefined);
  const writes = requests.filter(({ init }) => ["POST", "PATCH"].includes(init.method));
  assert.ok(writes.every(({ init }) => /^admin\.contracts\./.test(init.headers["Idempotency-Key"])));
});

test("Contracts API normalizes validation and backend failures without exposing raw details", async () => {
  const api = createContractsApiClient({
    fetchImpl: async () => response({
      code: "postgres_query_failed",
      message: "SELECT * FROM private.player_contract_progress using service_role",
      fieldErrors: { title: "private unique constraint", internalUuid: PLAYER_ID },
      requestId: "req-contracts-safe",
    }, 500),
  });
  await assert.rejects(
    api.readContracts({ gameId: GAME_ID }),
    (error) => {
      assert.equal(error.code, "SERVICE_UNAVAILABLE");
      assert.equal(error.userMessage.includes("SELECT"), false);
      assert.equal(JSON.stringify(error).includes("service_role"), false);
      assert.equal(JSON.stringify(error).includes(PLAYER_ID), false);
      return true;
    },
  );

  const invalid = createContractsApiClient({ fetchImpl: async () => response({ ok: true }) });
  await assert.rejects(invalid.readContracts({ gameId: GAME_ID }), (error) => error.code === "INVALID_RESPONSE");
  await assert.rejects(
    invalid.reviewProgress({ gameId: GAME_ID, contractId: CONTRACT_ID, progressId: PROGRESS_ID, action: "invented", idempotencyKey: IDEMPOTENCY }),
    (error) => error.code === "VALIDATION_FAILED",
  );
});

test("Contracts controller denies reads and writes without contracts.manage and preserves six-state loading semantics", async () => {
  let reads = 0;
  const api = {
    readContracts: async () => { reads += 1; return { data: { contracts: [] } }; },
    readContractDetail: async () => ({ progress: { ok: true, contract: {}, progress: [] }, submissions: { data: { submissions: [] } } }),
    createContract: async () => ({ ok: true, contract: {} }),
    updateContract: async () => ({ ok: true, contract: {} }),
    publishContract: async () => ({ ok: true, contract: {} }),
    archiveContract: async () => ({ data: { contract: {} } }),
    duplicateContract: async () => ({ data: { contract: {} } }),
    reviewProgress: async () => ({ ok: true, progress: {} }),
    issueRewards: async () => ({ ok: true, progress: {}, rewardResult: {} }),
    cancelContractsRequest: () => false,
    cancelContractDetailRequest: () => false,
  };
  const denied = createContractsController({ api, selectedGameId: GAME_ID, hasPermission: () => false });
  assert.equal(denied.getState().status, ADMIN_DATA_STATES.INITIAL_LOADING);
  await denied.load();
  assert.equal(reads, 0);
  const mutation = await denied.createContract({ title: "Denied" });
  assert.equal(mutation.ok, false);
  assert.equal(mutation.error.code, "PERMISSION_DENIED");
  denied.destroy();

  const allowed = createContractsController({ api, selectedGameId: GAME_ID, hasPermission: (permission) => permission === "contracts.manage" });
  await allowed.load();
  assert.equal(reads, 1);
  assert.equal(allowed.getState().status, ADMIN_DATA_STATES.EMPTY);
  allowed.destroy();
});


const formGlobalSnapshots = new WeakMap();

function editForm(t, original, changes = {}, mode = "edit", timeZone = "Asia/Seoul", choiceAuthoring = false) {
  if (!formGlobalSnapshots.has(t)) {
    const saved = Object.fromEntries(["document", "Node", "HTMLElement"].map((key) => [key, globalThis[key]]));
    formGlobalSnapshots.set(t, saved);
    t.after(() => {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete globalThis[key];
        else globalThis[key] = value;
      }
      formGlobalSnapshots.delete(t);
    });
  }
  const { document, Element } = createAccountDocument();
  document.createElementNS = (_namespace, tag) => document.createElement(tag);
  Object.assign(globalThis, { document, Node: Element, HTMLElement: Element });
  const model = normalizeContractsReadModel({ contracts: [original] }).contracts[0];
  const form = ContractForm({ mode, contract: model, timeZone, choiceAuthoring });
  const initialDates = Object.fromEntries(["scheduledAt", "deadlineAt", "expiresAt"].map((key) => [key, form.fields[key].control.getAttribute("value") || ""]));
  // This minimal DOM is not a native input implementation. Seed actual control
  // values explicitly; production validation and payload construction stay real.
  const values = {
    title: model.title, description: model.description, instructions: model.instructions,
    category: model.category, status: model.status, visibility: model.visibility,
    countryCodes: model.targetCountryCodes.join(", "), submissionFormat: model.choiceQuestions?.length ? "multiple_choice" : "written",
    requirementsText: model.requirementsText, rewardAmount: String(model.reward.cashAmount ?? ""),
    difficulty: model.metadata.difficulty, reviewNote: model.metadata.reviewNote,
    scheduledAt: "", deadlineAt: "", expiresAt: "", ...changes,
  };
  for (const [key, value] of Object.entries(values)) form.fields[key].setValue(value);
  if (choiceAuthoring) form.fields.submissionFormat.control.dispatchEvent({ type: "change" });
  return { model, form, initialDates };
}

test("Staff draft choice authoring preserves saved keys and unknown formats, validating exact configured text", (t) => {
  const draft = contract({ status: "draft", targetingPayload: { allPlayers: true }, visibility: "public", deadlineAt: null });
  const make = (row, changes, enabled = true) => editForm(t, row, changes, "edit", "Asia/Seoul", enabled).form;
  const form = make({ ...draft, choiceQuestions: CHOICE_QUESTIONS });
  assert.equal(form.fields.submissionFormat.element.hidden, false);
  assert.equal(form.validate().choiceQuestions, undefined);
  const option = form.element.querySelectorAll("textarea").filter((input) => input.getAttribute("name") === "contractQuestionOption")[1];
  option.value = PLAYER_ID;
  assert.equal(form.validate(), null);
  assert.match(form.element.textContent, /Remove the private reference/);
  option.value = " Compare verified observations ";
  assert.deepEqual(form.validate().choiceQuestions, [{
    ...CHOICE_QUESTIONS[0], options: [CHOICE_QUESTIONS[0].options[0], { optionKey: "o2", label: "Compare verified observations" }],
  }]);
  form.fields.submissionFormat.setValue("written");
  assert.deepEqual(form.validate().choiceQuestions, []);
  assert.equal(form.validate().completionMode, "manual_review");

  for (const row of [
    { ...draft, metadata: { materials: [{ type: "quiz", questions: [{ question: "Earlier assignment" }] }] } },
    { ...draft, choiceQuestions: [{ ...CHOICE_QUESTIONS[0], questionKey: "bad/key" }] },
    { ...draft, completionMode: "purchase_check", choiceQuestions: [] },
  ]) {
    const retained = make(row, { title: "Retitled without converting its submission" });
    assert.equal(retained.fields.submissionFormat.element.hidden, true);
    assert.equal(retained.validate().completionMode, row.completionMode);
    assert.equal(retained.validate().choiceQuestions, undefined);
  }
  const disabled = make({ ...draft, choiceQuestions: [] }, { submissionFormat: "multiple_choice" }, false);
  assert.equal(disabled.fields.submissionFormat.element.hidden, true);
  assert.equal(disabled.validate().choiceQuestions, undefined);
  assert.equal(normalizeContractsReadModel({ data: { contracts: [], authoring: { choiceQuestions: true } } }).choiceAuthoring, true);
  assert.equal(normalizeContractsReadModel({ data: { contracts: [], authoring: { choiceQuestions: "true" } } }).choiceAuthoring, false);
});

test("Staff choice mutation needs the exact server acknowledgement, even when clearing questions", async () => {
  for (const expected of [CHOICE_QUESTIONS, []]) {
    let echo = expected;
    const api = createContractsApiClient({ fetchImpl: async () => response({ ok: true, contract: contract({ choiceQuestions: echo }) }) });
    const args = { gameId: GAME_ID, contractId: CONTRACT_ID, contract: { choiceQuestions: expected }, idempotencyKey: IDEMPOTENCY };
    await api.updateContract(args);
    echo = undefined;
    await assert.rejects(api.updateContract(args), (error) => error.code === "INVALID_RESPONSE");
    echo = [{ ...CHOICE_QUESTIONS[0], prompt: "Changed in transit" }];
    await assert.rejects(api.createContract(args), (error) => error.code === "INVALID_RESPONSE");
  }
});

test("Staff reviews ordered recorded answer wording from progress before stale auxiliary summaries", () => {
  const [assignment] = normalizeContractsReadModel([contract({ choiceQuestions: CHOICE_QUESTIONS })]).contracts;
  const recorded = { questionKey: "q1", optionKey: "o2", prompt: "Earlier exact  질문?", answer: "The wording the player saw" };
  const updatedAt = "2026-08-07T12:00:00.123456+09:00";
  const make = (answers) => ({
    progress: { progress: [{ id: PROGRESS_ID, status: "submitted", updatedAt, evidencePayload: { answers, note: "Recorded context" } }] },
    submissions: { data: { submissions: [{ id: PROGRESS_ID, evidence: "Other response", updatedAt: "2026-08-07T12:00:00.123455+09:00" }] } },
  });
  const [participant] = normalizeContractDetail(make([recorded]), assignment).participants;
  assert.deepEqual(participant.answers, [{ prompt: recorded.prompt, answer: recorded.answer }]);
  assert.equal(participant.evidence, "Recorded context");
  assert.equal(participant.canReview, true);
  for (const invalid of [[], [{ ...recorded, optionKey: "not-an-option" }], [{ ...recorded, answer: undefined }]]) {
    const [unavailable] = normalizeContractDetail(make(invalid), assignment).participants;
    assert.equal(unavailable.answers, null);
    assert.equal(unavailable.canReview, false);
    assert.match(unavailable.evidence, /couldn’t be displayed/);
  }
});

async function normalizeFormPayload(form, method = "PATCH") {
  const payload = form.validate();
  assert.ok(payload, "the unchanged fixture must be a valid contract form");
  return normalizeContractCreate(new Request("https://example.test/contracts/synthetic", {
    method, body: JSON.stringify(payload),
  }), "contracts-edit-regression");
}

test("UUID-only and mixed player targeting cannot pass the draft/scheduled edit guard", async () => {
  let writes = 0;
  const controller = createContractsController({
    api: Object.fromEntries([
      "readContracts", "readContractDetail", "createContract", "updateContract", "publishContract",
      "archiveContract", "duplicateContract", "reviewProgress", "issueRewards",
    ].map((method) => [method, async () => { writes += 1; return {}; }])),
    selectedGameId: GAME_ID, hasPermission: () => true,
  });
  for (const status of ["draft", "scheduled"]) {
    for (const targetingPayload of [
      { playerIds: [PLAYER_ID] },
      { playerIds: [PLAYER_ID], countryCodes: ["NORTHREACH"] },
      { rosterLabels: [PLAYER_ID] },
      { storyFlagConditions: [{ key: "lesson", value: true }] },
    ]) {
      const model = normalizeContractsReadModel({ contracts: [contract({ status, targetingPayload })] });
      assert.equal(model.contracts[0].targetingEditable, false);
      assert.equal((await controller.updateContract(model.contracts[0], { title: "Unrelated edit" })).ok, false);
      assert.doesNotMatch(JSON.stringify(displayProjection(model)), new RegExp(PLAYER_ID));
    }
  }
  assert.equal(writes, 0);
  controller.destroy();
});

test("an unrelated contract edit preserves cash destination and unrepresented metadata", async (t) => {
  const original = contract({
    status: "draft", targetingPayload: { countryCodes: ["NORTHREACH"] },
    rewardPayload: { cash: { amount: 75, currencyCode: "NRC", accountType: "savings", source: "lesson" }, items: [{ storeItemId: PLAYER_ID, quantity: 2 }] },
    requirementsPayload: { manualText: "Submit written evidence.", rubric: { minSources: 2 } },
    metadata: { difficulty: "Advanced", reviewNote: "Use the rubric.", materials: [{ title: "Guide" }], submissionRequirements: ["diagram"], custom: { version: 1 } },
  });
  const { form } = editForm(t, original, { title: "Edited title" });
  const payload = await normalizeFormPayload(form);
  // Model the existing SQL's shallow JSONB update. Omitted keys must remain
  // omitted at the API boundary; this is not a live database proof.
  assert.deepEqual({ ...original.rewardPayload, ...payload.rewardPayload }, original.rewardPayload);
  assert.deepEqual({ ...original.metadata, ...payload.metadata }, original.metadata);
  assert.deepEqual({ ...original.requirementsPayload, ...payload.requirementsPayload }, original.requirementsPayload);
  assert.deepEqual(payload.targetingPayload.countryCodes, ["NORTHREACH"]);
});

test("an unrelated Contract edit omits saved, empty or unavailable reward-item declarations", (t) => {
  const original = contract({ status: "draft", visibility: "public", targetingPayload: { allPlayers: true } });
  const saved = [{ itemKey: "classroom_sensor-02", quantity: 4 }];
  for (const rewardItems of [saved, [], undefined, [{ itemKey: PLAYER_ID, quantity: 4 }]]) {
    const { model, form } = editForm(t, { ...original, rewardItems }, { title: "Updated classroom title" });
    assert.deepEqual(model.rewardItems, rewardItems === saved || rewardItems?.length === 0 ? rewardItems : null);
    // The minimal DOM fixtures do not reflect native form attributes as live values.
    for (const input of form.element.querySelectorAll("input").filter((field) => field.getAttribute("name") === "contractRewardItemQuantity")) {
      input.value = input.getAttribute("value");
    }
    const payload = form.validate();
    assert.ok(payload);
    assert.equal(Object.hasOwn(payload, "rewardItems"), false);
    assert.deepEqual(payload.rewardPayload, {});
    assert.doesNotMatch(form.element.textContent, new RegExp(PLAYER_ID));
  }
});

test("the reward option read uses scoped Store slugs and preserves inactive exact lookups", async () => {
  const requests = [];
  const saved = { itemKey: "sensor_blue", catalogKey: "sensor_blue", name: "수질 센서", available: false };
  let options = { items: [saved], nextAfter: null };
  let purpose = "reward";
  const api = createContractsApiClient({ fetchImpl: async (path, init) => {
    requests.push({ path, init });
    return response({ data: { ...options, purpose } });
  } });
  assert.deepEqual(await api.readItemOptions({ gameId: GAME_ID, purpose: "reward", itemKeys: [saved.itemKey] }), options);
  assert.deepEqual(await api.readItemOptions({ gameId: GAME_ID, purpose: "reward", query: "수질 센서", after: "previous-1" }), options);
  assert.deepEqual(requests.map(({ path: pathname }) => [...new URL(pathname, "https://example.test").searchParams]), [
    [["purpose", "reward"], ["itemKey", saved.itemKey]],
    [["purpose", "reward"], ["q", "수질 센서"], ["after", "previous-1"]],
  ]);
  assert.ok(requests.every(({ path: pathname, init }) => pathname.startsWith(`/api/admin/games/${GAME_ID}/contracts/item-options`) && init.credentials === "include"));
  for (const itemKey of [PLAYER_ID, "Wrong case", "wrong-scope"]) {
    options = { items: [{ ...saved, itemKey }], nextAfter: null };
    await assert.rejects(api.readItemOptions({ gameId: GAME_ID, purpose: "reward" }), { code: "INVALID_RESPONSE" });
  }
  purpose = undefined;
  options = { items: [saved], nextAfter: null };
  await assert.rejects(api.readItemOptions({ gameId: GAME_ID, purpose: "reward" }), { code: "INVALID_RESPONSE" });
});

test("typed reward writes require the exact saved terms before confirming success", async () => {
  const requested = [{ itemKey: "sensor_blue", quantity: 2 }];
  let rewardItems;
  const api = createContractsApiClient({ fetchImpl: async () => response({ contract: contract({ rewardItems }) }) });
  const create = () => api.createContract({ gameId: GAME_ID, contract: { rewardItems: requested }, idempotencyKey: IDEMPOTENCY });
  await assert.rejects(create, { code: "INVALID_RESPONSE", retryable: true });
  rewardItems = [{ ...requested[0], quantity: 3 }];
  await assert.rejects(create, { code: "INVALID_RESPONSE" });
  rewardItems = requested;
  assert.deepEqual((await create()).contract.rewardItems, requested);
  const clear = () => api.updateContract({ gameId: GAME_ID, contractId: CONTRACT_ID, contract: { rewardItems: [] }, idempotencyKey: IDEMPOTENCY });
  await assert.rejects(clear, { code: "INVALID_RESPONSE" });
  rewardItems = [];
  assert.deepEqual((await clear()).contract.rewardItems, []);
});

test("a changed reward from the server identifies the item reward field without exposing backend detail", async () => {
  const api = createContractsApiClient({ fetchImpl: async () => response({
    code: "contract_item_reward_unavailable", message: "Internal database details must stay private.",
  }, 409) });
  await assert.rejects(api.updateContract({ gameId: GAME_ID, contractId: CONTRACT_ID,
    contract: { rewardItems: [{ itemKey: "sensor_blue", quantity: 2 }] }, idempotencyKey: IDEMPOTENCY,
  }), (error) => {
    assert.equal(error.code, "CONTRACT_ITEM_REWARD_UNAVAILABLE");
    assert.equal(error.userMessage, "An item reward is no longer available to add or change. Remove it or choose another Store item.");
    assert.doesNotMatch(JSON.stringify(error), /Internal database details/);
    return true;
  });
});

test("title-only edits preserve all country targets and exact stored instants in a repeated hour", async (t) => {
  const expectedCodes = Array.from({ length: 25 }, (_, index) => `COUNTRY_${String(index + 1).padStart(2, "0")}`);
  const countryCodes = [expectedCodes[0], expectedCodes[0], ...expectedCodes.slice(1)];
  const instant = "2026-11-01T06:30:12.345Z";
  for (const status of ["draft", "scheduled"]) {
    const original = contract({
      status, publishedAt: status === "scheduled" ? instant : null,
      deadlineAt: instant, expiresAt: instant, targetingPayload: { countryCodes },
    });
    const { model, form, initialDates } = editForm(t, original, { title: "Renamed lesson" }, "edit", "America/New_York");
    assert.equal(model.targetingEditable, true);
    assert.equal(model.targeting, countryCodes.slice(0, 24).map((code) => code.toUpperCase()).join(", "), "display remains capped");
    assert.equal(form.fields.countryCodes.control.getAttribute("value"), model.targetCountryCodes.join(", "));
    for (const [name, value] of Object.entries(initialDates)) form.fields[name].setValue(value);
    assert.equal(initialDates.deadlineAt, "2026-11-01T01:30");
    const payload = await normalizeFormPayload(form);
    assert.equal(payload.title, "Renamed lesson");
    assert.equal(payload.status, status);
    assert.equal(payload.visibility, "targeted");
    assert.deepEqual(payload.targetingPayload.countryCodes, expectedCodes);
    assert.equal(payload.deadlineAt, instant);
    assert.equal(payload.expiresAt, instant);
    assert.equal(payload.publishedAt, status === "scheduled" ? instant : undefined);
    form.fields.countryCodes.setValue(expectedCodes[24]);
    assert.deepEqual((await normalizeFormPayload(form)).targetingPayload.countryCodes, [expectedCodes[24]], "an intentional audience change still works");
  }
});

test("stored country audiences the editor cannot round-trip are read-only", async (t) => {
  let writes = 0;
  const controller = createContractsController({
    api: Object.fromEntries([
      "readContracts", "readContractDetail", "createContract", "updateContract", "publishContract",
      "archiveContract", "duplicateContract", "reviewProgress", "issueRewards",
    ].map((method) => [method, async () => { writes += 1; return {}; }])),
    selectedGameId: GAME_ID, hasPermission: () => true,
  });
  t.after(() => controller.destroy());
  for (const [visibility, countryCodes] of [
    ["targeted", ["NORTHREACH", "northreach"]],
    ["targeted", ["NORTHREACH", "YRETHIA,NRC"]],
    ["targeted", ["NORTHREACH", "NRC\n"]],
    ["targeted", ["NORTHREACH", PLAYER_ID]],
    ["targeted", "NORTHREACH"],
    ["targeted", null],
    ["hidden", ["NORTHREACH"]],
    ["public", ["NORTHREACH"]],
  ]) {
    const { contracts: [model] } = normalizeContractsReadModel([contract({
      status: "draft", visibility, targetingPayload: { countryCodes },
    })]);
    assert.equal(model.targetingEditable, false);
    assert.deepEqual(model.targetCountryCodes, []);
    assert.equal((await controller.updateContract(model, { title: "Unrelated edit" })).ok, false);
  }
  assert.equal(writes, 0);
});

test("changing cash amount retains savings and original currency", async (t) => {
  const { form } = editForm(t, contract({
    status: "draft", targetingPayload: { countryCodes: ["NORTHREACH"] },
    rewardPayload: { cash: { amount: 75, currencyCode: "NRC", accountType: "savings" } },
  }), { rewardAmount: "90.25" });
  const payload = await normalizeFormPayload(form);
  assert.deepEqual(payload.rewardPayload.cash, { amount: 90.25, currencyCode: "NRC", accountType: "savings" });
});

test("explicit cash removal remains distinct from an unchanged reward", async (t) => {
  const { form } = editForm(t, contract({ status: "draft", targetingPayload: { allPlayers: true }, visibility: "public" }), { rewardAmount: "0" });
  const payload = await normalizeFormPayload(form);
  assert.equal(payload.rewardPayload.cash, null);
});

test("metadata updates distinguish omitted arrays, nested arrays and deliberate clearing", async () => {
  for (const method of ["POST", "PATCH"]) {
    const normalize = (body) => normalizeContractCreate(new Request("https://example.test/contracts", {
      method, body: JSON.stringify({ title: "Test", instructions: "Do it", ...body }),
    }), "metadata-test");
    const nested = { materials: [{ title: "Guide" }], submissionRequirements: ["diagram"], custom: "retained" };
    assert.deepEqual((await normalize({ metadata: nested })).metadata, nested);
    assert.deepEqual((await normalize({ metadata: nested, materials: [], submissionRequirements: [] })).metadata,
      { ...nested, materials: [], submissionRequirements: [] });
    const omitted = (await normalize({ metadata: { reviewNote: "Updated" } })).metadata;
    assert.deepEqual(omitted, method === "PATCH" ? { reviewNote: "Updated" }
      : { reviewNote: "Updated", materials: [], submissionRequirements: [] });
  }
});

test("new Contracts keep ECO/checking cash defaults and creation metadata defaults", async (t) => {
  const { form } = editForm(t, contract({ status: "draft", targetingPayload: { allPlayers: true }, visibility: "public" }), { rewardAmount: "12.34" }, "create");
  const payload = await normalizeFormPayload(form, "POST");
  assert.deepEqual(payload.rewardPayload.cash, { amount: 12.34, accountType: "checking", currencyCode: "ECO" });
  assert.deepEqual(payload.metadata.materials, []);
  assert.deepEqual(payload.metadata.submissionRequirements, []);
});

test("Contracts display the country currency policy without changing stored reward terms", () => {
  const raw = contract({ cashRewardCurrencyMode: "player_country", rewardPayload: { cash: { amount: 5.25, currencyCode: "ECO" } } });
  const [scoped, legacy] = normalizeContractsReadModel([raw, { ...raw, cashRewardCurrencyMode: undefined }]).contracts;
  assert.equal(scoped.reward.label, "5.25 in the player’s country currency");
  assert.equal(scoped.reward.currencyCode, "ECO");
  assert.equal(legacy.reward.label, "5.25 ECO");
});

test("Contracts normalization preserves accepted envelopes, rejects malformed responses and freezes bounded projections", () => {
  const row = contract();
  const expected = normalizeContractsReadModel([row]);
  for (const envelope of [
    { contracts: [row] }, { assignments: [row] }, { value: { contracts: [row] } },
    { data: { assignments: [row] } }, { data: { data: { contracts: [row] } } },
    { payload: { assignments: [row] } },
  ]) assert.deepEqual(normalizeContractsReadModel(envelope), expected);
  for (const malformed of [null, {}, { data: { contracts: {} } }, { contracts: "invalid" }]) {
    assert.throws(() => normalizeContractsReadModel(malformed), (error) => error.code === "INVALID_RESPONSE" && error.retryable);
  }
  assert.throws(() => normalizeContractDetail({ progress: [] }, expected.contracts[0]), (error) => error.code === "INVALID_RESPONSE");
  const bounded = normalizeContractsReadModel([...Array(2_001).fill(row), null]);
  assert.equal(bounded.contracts.length, 2_000);
  assert.deepEqual(normalizeContractsReadModel([null, 7, [], row]).contracts, [expected.contracts[0]]);
  for (const value of [expected, expected.contracts, expected.contracts[0], expected.contracts[0].reward,
    expected.contracts[0].targetCountryCodes, expected.statuses, expected.categories, expected.summary]) assert.ok(Object.isFrozen(value));
  assert.throws(() => { expected.contracts[0].title = "Changed"; }, TypeError);
});

test("Contracts display fields retain UUID stripping, identifier normalization and safe defaults", () => {
  const secret = "ABCDEFAB-ABCD-4ABC-8ABC-ABCDEFABCDEF";
  const row = normalizeContractsReadModel([contract({
    id: ` ${secret} `, contractKey: `key ${secret}`, title: secret,
    description: `Before ${secret} after`, instructions: secret, category: secret,
    sourceType: " SYSTEM ", status: " PAUSED ", visibility: " HIDDEN ", completionMode: " AUTO_CHECK ",
    targetingPayload: { countryCodes: [`kr ${secret}`], rosterLabels: [`Class ${secret}`], playerIds: [secret] },
    requirementsPayload: { manualText: `Task ${secret}` },
    rewardPayload: { cash: { amount: "12.5", currencyCode: `krw ${secret}` }, items: [{ quantity: 2 }, { quantity: -1 }, { quantity: 1.2 }] },
    metadata: { difficulty: secret, reviewNote: secret },
    progressCount: -1, submittedCount: 1.5, completedCount: "2", rewardIssuedCount: Infinity,
    deadlineAt: "not a date",
  })]).contracts[0];
  assert.equal(row.resourceId, secret.toLowerCase());
  assert.equal(row.title, "Untitled contract");
  assert.equal(row.description, "Before after");
  assert.equal(row.category, "general");
  assert.equal(row.status, "paused");
  assert.equal(row.sourceType, "system");
  assert.equal(row.visibility, "hidden");
  assert.equal(row.completionMode, "auto_check");
  assert.equal(row.targetingEditable, false);
  assert.equal(row.reward.label, "12.5 KRW + 2 items");
  assert.deepEqual([row.progressCount, row.submittedCount, row.completedCount, row.rewardIssuedCount], [0, 0, 2, 0]);
  assert.equal(row.deadlineAt, "");
  const { resourceId: _resourceId, ...visible } = row;
  assert.doesNotMatch(JSON.stringify(visible), /abcdefab/i);
  const fallback = normalizeContractsReadModel([{ id: "invalid", status: "other", sourceType: "other", visibility: "other", completionMode: "other" }]).contracts[0];
  assert.equal(fallback.resourceId, null);
  assert.deepEqual([fallback.status, fallback.sourceType, fallback.visibility, fallback.completionMode], ["draft", "teacher", "public", "manual_review"]);
});

test("Contracts detail joins only validated matching IDs and retains authoritative progress precedence", () => {
  const row = normalizeContractsReadModel([contract()]).contracts[0];
  const detail = normalizeContractDetail({
    progress: { progress: [
      { progressId: PROGRESS_ID.toUpperCase(), status: "submitted", playerName: "Do not display", evidencePayload: { writtenResponse: "Progress evidence" }, resultPayload: { feedback: "Authoritative feedback" } },
      { progressId: "invalid", status: "submitted" },
      { progressId: "31000000-0000-4000-8000-000000000003", status: "completed" },
      null,
    ] },
    submissions: { data: { contractSubmissions: [
      { submissionId: PROGRESS_ID, displayName: "First" },
      { id: PROGRESS_ID, displayName: `Safe ${PLAYER_ID}`, status: "completed", evidence: `Evidence ${PLAYER_ID}`, resultPayload: { feedback: "Projection feedback" } },
      { progressId: "invalid", displayName: "Must not join", evidence: "Must not join" },
      { progressId: "32000000-0000-4000-8000-000000000003", displayName: "Unrelated" },
    ] } },
  }, row);
  assert.equal(detail.contract, row);
  assert.equal(detail.participants.length, 3);
  const [joined, invalid, unmatched] = detail.participants;
  assert.equal(joined.playerName, "Safe");
  assert.equal(joined.status, "submitted");
  assert.equal(joined.evidence, "Evidence");
  assert.equal(joined.feedback, "Authoritative feedback");
  assert.equal(invalid.playerName, "Player");
  assert.equal(invalid.resourceId, null);
  assert.equal(invalid.canReview, false);
  assert.equal(unmatched.playerName, "Player");
  assert.equal(unmatched.canIssueReward, true);
  assert.deepEqual(detail.summary, { participantCount: 3, submittedCount: 2, completedCount: 1, rewardIssuedCount: 0 });
  assert.ok(Object.isFrozen(detail) && Object.isFrozen(detail.participants) && detail.participants.every(Object.isFrozen));
});

test("Contracts review and reward eligibility follows status, valid ID and issued state across all states", () => {
  const row = normalizeContractsReadModel([contract()]).contracts[0];
  const issuedAt = "2026-08-07T03:00:00.000Z";
  for (const status of ["available", "in_progress", "submitted", "completed", "failed", "expired", "dismissed", "unknown"]) {
    for (const id of [PROGRESS_ID, "invalid"]) {
      for (const issued of ["", issuedAt]) {
        const detail = normalizeContractDetail({
          progress: { progress: [{ progressId: id, status, rewardIssuedAt: issued }] },
          submissions: { data: { submissions: [{ progressId: id, status: "completed", rewardIssuedAt: issued }] } },
        }, row);
        const item = detail.participants[0];
        assert.equal(item.canReview, id === PROGRESS_ID && status === "submitted" && !issued, `${status}/${id}/${issued}: review`);
        assert.equal(item.canIssueReward, id === PROGRESS_ID && status === "completed" && !issued, `${status}/${id}/${issued}: reward`);
        assert.equal(item.status, status === "unknown" ? "available" : status);
      }
    }
  }
  const projected = normalizeContractDetail({
    progress: { progress: [{ progressId: PROGRESS_ID }] },
    submissions: { data: { submissions: [{ progressId: PROGRESS_ID, status: "completed", rewardIssuedAt: issuedAt }] } },
  }, row).participants[0];
  assert.equal(projected.status, "completed");
  assert.equal(projected.rewardIssuedAt, issuedAt);
  assert.equal(projected.canIssueReward, false);
});

test("Contracts evidence fallback retains answer limits, empty defaults and bounded detail rows", () => {
  const row = normalizeContractsReadModel([contract()]).contracts[0];
  const evidencePayload = { answers: Array.from({ length: 21 }, (_, index) => ({ prompt: `Question ${index} ${PLAYER_ID}`, answer: `Answer ${index}` })) };
  const detail = normalizeContractDetail({ progress: { progress: [
    { id: PROGRESS_ID, evidencePayload }, {},
  ] } }, row);
  assert.equal(detail.participants[0].evidence.split(" · ").length, 20);
  assert.doesNotMatch(detail.participants[0].evidence, /Question 20|40000000/);
  assert.equal(detail.participants[1].evidence, "No submitted evidence");
  assert.equal(normalizeContractDetail({ progress: { progress: [] } }, row).isEmpty, true);
  assert.equal(normalizeContractDetail({ progress: { progress: Array(2_001).fill({}) } }, row).participants.length, 2_000);
});

test("Contracts preserves submitted Story reasoning and uses only the matching recorded choice", () => {
  const [story, assignment] = normalizeContractsReadModel([contract({ sourceType: "story_event" }), contract()]).contracts;
  const rationale = "Shared oversight makes the slower decision worthwhile here.";
  const evidence = { progress: { progress: [{ id: PROGRESS_ID, status: "submitted", evidencePayload: {
    storyDecision: { optionKey: "multilateral", rationale, outcome: "Unverified claim" },
  } }] } };
  const participant = normalizeContractDetail(evidence, story).participants[0];
  assert.equal(participant.storyReasoning, rationale);
  assert.equal(participant.evidence, rationale);
  assert.deepEqual(participant.storyChoice, { label: "" });
  assert.doesNotMatch(JSON.stringify(participant), /multilateral|Unverified claim/);
  assert.equal(normalizeContractDetail(evidence, assignment).participants[0].storyReasoning, "");
  const presentation = {
    presentationVersion: `stp_${"a".repeat(64)}`,
    sceneTitle: `Emergency meeting ${PLAYER_ID}`,
    question: "How should the council share oversight?",
    options: [{ optionKey: "finance_first", label: "Wrong option" }, { optionKey: "multilateral", label: "Share oversight" }],
    secret: "Hidden branch",
  };
  const progress = evidence.progress.progress[0];
  progress.recordedStoryPresentation = presentation;
  const recorded = normalizeContractDetail(evidence, story).participants[0];
  assert.deepEqual(recorded.storyChoice, { label: "Share oversight", sceneTitle: "Emergency meeting", question: presentation.question });
  assert.equal(recorded.storyReasoning, rationale);
  assert.doesNotMatch(JSON.stringify(recorded), /Hidden branch|Wrong option|stp_|multilateral|finance_first/);
  assert.equal(normalizeContractDetail(evidence, assignment).participants[0].storyChoice, null);
  progress.recordedStoryPresentation = { ...presentation, options: [presentation.options[0]] };
  assert.deepEqual(normalizeContractDetail(evidence, story).participants[0].storyChoice, { label: "" });
  delete progress.recordedStoryPresentation;
  progress.recordedStoryPresentationStatus = "temporarily_unavailable";
  const unavailable = normalizeContractDetail(evidence, story).participants[0];
  assert.deepEqual(unavailable.storyChoice, { label: "", temporarilyUnavailable: true });
  assert.equal(unavailable.storyReasoning, rationale);
  assert.equal(unavailable.canReview, true);
  assert.equal(normalizeContractDetail(evidence, assignment).participants[0].storyChoice, null);
});

test("Contracts extracted read model retains controller exports without a controller dependency", async () => {
  const model = await import("../admin/v2/src/routes/contracts/ContractsReadModel.js");
  assert.equal(model.normalizeContractsReadModel, normalizeContractsReadModel);
  assert.equal(model.normalizeContractDetail, normalizeContractDetail);
  assert.equal(model.formatContractText(`Created ${PLAYER_ID}`, 280), "Created");
  assert.equal(model.isContractResourceId(PROGRESS_ID), true);
  assert.equal(model.isContractResourceId("invalid"), false);
  for (const status of ["draft", "scheduled", "active", "paused", "completed", "expired", "archived"]) assert.equal(model.isContractStatus(status), true);
  assert.equal(model.isContractStatus("other"), false);
});

test("Contracts controller preserves scoped mutations, retry identity and duplicate suppression after extraction", async () => {
  const calls = [];
  let resolveFirst;
  const methods = ["createContract", "updateContract", "publishContract", "archiveContract", "duplicateContract", "reviewProgress", "issueRewards"];
  const api = Object.fromEntries(methods.map((method) => [method, async (args) => {
    calls.push({ method, args });
    return { ok: true };
  }]));
  Object.assign(api, {
    readContracts: async () => ({ contracts: [] }),
    readContractDetail: async () => ({ progress: { progress: [] } }),
  });
  api.createContract = (args) => {
    calls.push({ method: "createContract", args });
    if (calls.length === 1) return new Promise((resolve) => { resolveFirst = resolve; });
    if (calls.length === 2) return Promise.reject({ code: "SERVICE_UNAVAILABLE", retryable: true });
    return Promise.resolve({ ok: true });
  };
  const notifications = [];
  const controller = createContractsController({
    api, selectedGameId: GAME_ID, hasPermission: () => true,
    cryptoObject: { randomUUID: () => "50000000-0000-4000-8000-000000000005" },
    notify: (notification) => notifications.push(notification),
  });
  try {
    const input = { title: `Draft ${PLAYER_ID}` };
    const pending = controller.createContract(input);
    assert.equal((await controller.createContract(input)).busy, true);
    assert.equal(calls.length, 1);
    resolveFirst({ ok: true });
    assert.equal((await pending).ok, true);
    assert.equal(notifications[0].message, "Draft was created.");
    assert.equal((await controller.createContract(input)).ok, false);
    const retryKey = calls.at(-1).args.idempotencyKey;
    assert.equal((await controller.createContract(input)).ok, true);
    assert.equal(calls.at(-1).args.idempotencyKey, retryKey);
    assert.notEqual(retryKey, calls[0].args.idempotencyKey);
    const row = normalizeContractsReadModel([contract({ status: "draft", targetingPayload: { allPlayers: true } })]).contracts[0];
    const participant = { resourceId: PROGRESS_ID, playerName: "Player" };
    for (const method of ["updateContract", "publishContract", "archiveContract", "duplicateContract"]) {
      assert.equal((await controller[method](row, input)).ok, true);
      assert.equal(calls.at(-1).args.contractId, CONTRACT_ID);
    }
    assert.equal((await controller.reviewProgress(row, participant, "approve", "Good evidence")).ok, true);
    assert.equal((await controller.issueRewards(row, participant)).ok, true);
    assert.equal(calls.at(-2).args.progressId, PROGRESS_ID);
    assert.equal(calls.at(-1).args.progressId, PROGRESS_ID);
    assert.equal(calls.at(-2).args.feedback, "Good evidence");
    api.reviewProgress = async (args) => {
      calls.push({ method: "reviewProgress", args });
      throw { status: 503, code: "SERVICE_UNAVAILABLE" };
    };
    const reviewedAt = "2026-08-07T11:00:00.123456+09:00";
    const rereadAt = "2026-08-07T11:00:00.123457+09:00";
    for (const updatedAt of [reviewedAt, reviewedAt, rereadAt]) {
      assert.equal((await controller.reviewProgress(row, { ...participant, updatedAt }, "approve", "Good evidence")).ok, false);
    }
    const [firstReview, retryReview, newerReview] = calls.slice(-3).map(({ args }) => args);
    assert.equal(firstReview.expectedUpdatedAt, reviewedAt);
    assert.equal(firstReview.idempotencyKey, retryReview.idempotencyKey);
    assert.equal(newerReview.expectedUpdatedAt, rereadAt);
    assert.notEqual(firstReview.idempotencyKey, newerReview.idempotencyKey);
    assert.ok(calls.every(({ args }) => args.gameId === GAME_ID && args.idempotencyKey.startsWith("admin.contracts.")));
    const writes = calls.length;
    assert.equal((await controller.updateContract({ ...row, status: "active" }, input)).error.code, "CONFLICT");
    assert.equal((await controller.publishContract({})).error.code, "NOT_FOUND");
    assert.equal(calls.length, writes);
  } finally { controller.destroy(); }
});

test("Only a confirmed Staff review version conflict uses the dialog without a notification", async () => {
  const replies = [
    response({ error: { code: "contract_progress_changed" } }, 409),
    response({ error: { code: "contract_reward_already_issued" } }, 409),
    response({ error: { code: "contract_progress_changed" } }, 503),
    response({ error: { code: "contract_progress_changed" } }, 409),
    response({ ok: true, contract: contract(), progress: { progressId: PROGRESS_ID } }),
  ];
  const notifications = [];
  const api = createContractsApiClient({ fetchImpl: async () => replies.shift() });
  const controller = createContractsController({
    api, selectedGameId: GAME_ID, hasPermission: () => true,
    notify: (notification) => notifications.push(notification),
  });
  const row = normalizeContractsReadModel([contract()]).contracts[0];
  const progress = { resourceId: PROGRESS_ID, playerName: "Player", updatedAt: "2026-08-07T11:00:00.123456+09:00" };
  const review = () => controller.reviewProgress(row, progress, "approve");
  try {
    assert.equal((await review()).error.code, "CONFLICT");
    assert.deepEqual(notifications, []);
    assert.equal((await review()).error.code, "CONFLICT");
    assert.equal((await review()).error.code, "SERVICE_UNAVAILABLE");
    assert.equal((await controller.createContract({ title: "New assignment" })).error.code, "CONFLICT");
    assert.equal((await review()).ok, true);
    assert.deepEqual(notifications.map(({ tone, title }) => [tone, title]), [
      ["error", "Contract action failed"],
      ["error", "Contract action failed"],
      ["error", "Contract action failed"],
      ["success", "Submission reviewed"],
    ]);
  } finally {
    controller.destroy();
  }
});

test("Contracts use scoped stock-market timezone, not attendance, without a permission expansion", async () => {
  const urls = [];
  const api = createContractsApiClient({ fetchImpl: async (url) => {
    urls.push(url);
    return response({ data: url.endsWith('/settings')
      ? { settings: { stockMarketWindow: { timezone: 'America/New_York' }, attendanceWindow: { timezone: 'Asia/Seoul' } } }
      : { contracts: [contract()] } });
  } });
  assert.equal(normalizeContractsReadModel(await api.readContracts({ gameId: GAME_ID })).timeZone, 'America/New_York');
  assert.deepEqual(urls.sort(), [`/api/admin/games/${GAME_ID}/contracts`, `/api/admin/games/${GAME_ID}/settings`]);
  urls.length = 0;
  assert.equal((await api.readContracts({ gameId: GAME_ID, includeTimeZone: false })).data.timeZone, null);
  assert.deepEqual(urls, [`/api/admin/games/${GAME_ID}/contracts`]);
});

test("Intl-supported persisted timezone aliases are accepted, invalid values never default to Seoul", () => {
  for (const value of ['UTC', 'Asia/Seoul', 'America/New_York', 'EST5EDT', 'CST6CDT', 'GMT0', 'Etc/GMT+9']) {
    assert.equal(normalizeContractTimeZone(value), new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone);
  }
  for (const value of [null, '', 'invalid/timezone', {}, 'x'.repeat(81)]) assert.equal(normalizeContractTimeZone(value), null);
});

test("missing, invalid, denied and unavailable settings preserve reads without inventing a timezone", async () => {
  for (const settings of [{}, { stockMarketWindow: { timezone: '' } }, { stockMarketWindow: { timezone: 'invalid/timezone' } }, { attendanceWindow: { timezone: 'Asia/Seoul' } }]) {
    const api = createContractsApiClient({ fetchImpl: async (url) => response({ data: url.endsWith('/settings') ? { settings } : { contracts: [contract()] } }) });
    const result = await api.readContracts({ gameId: GAME_ID });
    assert.equal(result.data.contracts.length, 1);
    assert.equal(normalizeContractsReadModel(result).timeZone, null);
  }
  for (const status of [403, 500]) {
    const api = createContractsApiClient({ fetchImpl: async (url) => url.endsWith('/settings') ? response({ code: 'staff_permission_denied' }, status) : response({ data: { contracts: [contract()] } }) });
    const result = await api.readContracts({ gameId: GAME_ID });
    assert.equal(result.data.contracts.length, 1);
    assert.equal(result.data.timeZone, null);
  }
});

test("timezone lookup preserves session expiry, MFA and cancellation", async () => {
  for (const [status, code, expected] of [[401, 'SESSION_EXPIRED', 'SESSION_REQUIRED'], [403, 'staff_mfa_required', 'MFA_REQUIRED']]) {
    const api = createContractsApiClient({ fetchImpl: async (url) => url.endsWith('/settings') ? response({ code }, status) : response({ data: { contracts: [contract()] } }) });
    await assert.rejects(api.readContracts({ gameId: GAME_ID }), (error) => error.code === expected);
  }
  const signals = [];
  const api = createContractsApiClient({ fetchImpl: (_url, options) => new Promise((_resolve, reject) => {
    signals.push(options.signal);
    options.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
  }) });
  const pending = api.readContracts({ gameId: GAME_ID });
  api.cancelContractsRequest();
  await assert.rejects(pending, (error) => error.code === 'REQUEST_ABORTED');
  assert.equal(signals.length, 2);
  assert.ok(signals.every((signal) => signal.aborted));
});

test("Contracts controller requests settings only with its grant and discards a destroyed game's late result", async () => {
  const methods = ['readContractDetail', 'createContract', 'updateContract', 'publishContract', 'archiveContract', 'duplicateContract', 'reviewProgress', 'issueRewards'];
  for (const allowed of [true, false]) {
    const calls = [];
    const api = Object.fromEntries(methods.map((method) => [method, async () => ({})]));
    api.readContracts = async (args) => { calls.push(args); return { data: { contracts: [], timeZone: allowed ? 'America/New_York' : null } }; };
    const controller = createContractsController({ api, selectedGameId: GAME_ID, hasPermission: (permission) => permission === 'contracts.manage' || allowed });
    const state = await controller.load();
    assert.deepEqual(calls, [{ gameId: GAME_ID, includeTimeZone: allowed }]);
    assert.equal(state.data.timeZone, allowed ? 'America/New_York' : null);
    controller.destroy();
  }
  let finish;
  const api = Object.fromEntries(methods.map((method) => [method, async () => ({})]));
  api.readContracts = () => new Promise((resolve) => { finish = resolve; });
  const changes = [];
  const controller = createContractsController({ api, selectedGameId: GAME_ID, hasPermission: () => true, onChange: (state) => changes.push(state) });
  const pending = controller.load(); controller.destroy();
  finish({ data: { contracts: [], timeZone: 'Asia/Seoul' } });
  await pending;
  assert.equal(changes.length, 1);
});

for (const settlement of ["success", "failure"]) {
  test(`Contracts ignores the retired first read's late ${settlement} after route re-entry`, async (t) => {
    const reads = [];
    const publications = [];
    const api = createContractsApiClient({
      fetchImpl(url, { signal }) {
        const pending = Promise.withResolvers();
        reads.push({ url, signal, ...pending });
        return pending.promise;
      },
    });
    const controller = createContractsController({
      api,
      selectedGameId: GAME_ID,
      hasPermission: (permission) => permission === "contracts.manage",
      onChange: (state) => publications.push(state),
    });
    t.after(() => controller.destroy());

    const first = controller.load();
    controller.deactivate();
    assert.equal(reads[0].signal.aborted, true);
    assert.equal(controller.getState().status, ADMIN_DATA_STATES.INITIAL_LOADING);
    assert.equal(controller.getState().requestVersion, 0, "route re-entry remains eligible to start its first read");

    const second = controller.load();
    assert.deepEqual(reads.map(({ url }) => url), Array(2).fill(`/api/admin/games/${GAME_ID}/contracts`));
    reads[1].resolve(response({ data: { contracts: [contract({ title: "Replacement snapshot" })] } }));
    const current = await second;
    assert.equal(current.status, ADMIN_DATA_STATES.READY);
    assert.equal(current.data.contracts[0].title, "Replacement snapshot");

    const publicationCount = publications.length;
    if (settlement === "success") {
      reads[0].resolve(response({ data: { contracts: [contract({ title: "Retired snapshot" })] } }));
    } else {
      reads[0].reject(new DOMException("Request aborted", "AbortError"));
    }
    await first;
    assert.equal(controller.getState(), current);
    assert.equal(publications.length, publicationCount);
  });
}

test("Contract create/edit conversion and prefilling use UTC, Seoul, New York, Los Angeles and London", (t) => {
  for (const [timeZone, expected] of [['UTC', '2026-11-16T09:00:00.000Z'], ['Asia/Seoul', '2026-11-16T00:00:00.000Z'], ['America/New_York', '2026-11-16T14:00:00.000Z'], ['America/Los_Angeles', '2026-11-16T17:00:00.000Z'], ['Europe/London', '2026-11-16T09:00:00.000Z']]) {
    for (const mode of ['create', 'edit']) {
      const { form } = editForm(t, contract({ status: 'scheduled', targetingPayload: { allPlayers: true }, visibility: 'public' }), { scheduledAt: '2026-11-16T09:00', deadlineAt: '2026-11-16T09:00', expiresAt: '2026-11-16T09:00' }, mode, timeZone);
      const value = form.validate(); assert.ok(value, `${mode}/${timeZone}`);
      assert.deepEqual([value.scheduledAt, value.deadlineAt, value.expiresAt], Array(3).fill(expected));
      assert.ok(form.element.textContent.includes(timeZone));
    }
    const { form, initialDates } = editForm(t, contract({ status: 'scheduled', targetingPayload: { allPlayers: true }, visibility: 'public', publishedAt: expected, deadlineAt: expected, expiresAt: expected }), {}, 'edit', timeZone);
    assert.deepEqual(Object.values(initialDates), Array(3).fill('2026-11-16T09:00'));
    for (const [key, value] of Object.entries(initialDates)) form.fields[key].setValue(value);
    const value = form.validate(); assert.ok(value, timeZone);
    assert.deepEqual([value.scheduledAt, value.deadlineAt, value.expiresAt], Array(3).fill(expected));
  }
});

test("Contract dates honor DST boundaries, reject skipped times and preserve both repeated-hour instants", (t) => {
  for (const [local, expected] of [['2026-03-07T09:00', '2026-03-07T14:00:00.000Z'], ['2026-03-09T09:00', '2026-03-09T13:00:00.000Z'], ['2026-10-31T09:00', '2026-10-31T13:00:00.000Z'], ['2026-11-02T09:00', '2026-11-02T14:00:00.000Z']]) {
    const { form } = editForm(t, contract({ status: 'scheduled' }), { scheduledAt: local }, 'edit', 'America/New_York');
    assert.equal(form.validate()?.scheduledAt, expected);
  }
  assert.equal(editForm(t, contract({ status: 'scheduled' }), { scheduledAt: '2026-03-08T02:30' }, 'edit', 'America/New_York').form.validate(), null);
  for (const instant of ['2026-11-01T05:30:12.345Z', '2026-11-01T06:30:12.345Z']) {
    const { form, initialDates } = editForm(t, contract({ status: 'scheduled', targetingPayload: { allPlayers: true }, visibility: 'public', publishedAt: instant, deadlineAt: instant, expiresAt: instant }), {}, 'edit', 'America/New_York');
    assert.deepEqual(Object.values(initialDates), Array(3).fill('2026-11-01T01:30'));
    for (const [key, value] of Object.entries(initialDates)) form.fields[key].setValue(value);
    const value = form.validate(); assert.ok(value);
    assert.deepEqual([value.scheduledAt, value.deadlineAt, value.expiresAt], Array(3).fill(instant));
  }
});

test("dated Contract actions fail closed without a confirmed zone in create and edit modes", (t) => {
  for (const timeZone of [null, '', 'invalid/timezone']) {
    for (const mode of ['create', 'edit']) {
      const { form } = editForm(t, contract({ status: 'draft' }), { deadlineAt: '2026-11-16T09:00' }, mode, timeZone);
      assert.equal(form.validate(), null);
      assert.equal(form.footer.children[1].disabled, mode === 'edit', 'existing dated contracts must not have dates silently cleared');
      assert.ok(['scheduledAt', 'deadlineAt', 'expiresAt'].every((key) => form.fields[key].control.disabled));
      assert.match(form.element.textContent, /timezone could not be confirmed/i);
    }
  }
});

test("dateless create, publish-now and draft edit stay available without settings permission", async (t) => {
  const apiCalls = [];
  const methods = ['readContractDetail', 'createContract', 'updateContract', 'publishContract', 'archiveContract', 'duplicateContract', 'reviewProgress', 'issueRewards'];
  const api = Object.fromEntries(methods.map((method) => [method, async (args) => { apiCalls.push({ method, args }); return {}; }]));
  api.readContracts = async (args) => { apiCalls.push({ method: 'readContracts', args }); return { data: { contracts: [], timeZone: null } }; };
  const controller = createContractsController({ api, selectedGameId: GAME_ID, hasPermission: (permission) => permission === 'contracts.manage' });
  t.after(() => controller.destroy());
  await controller.load();
  assert.deepEqual(apiCalls[0], { method: 'readContracts', args: { gameId: GAME_ID, includeTimeZone: false } });
  for (const [mode, status] of [['create', 'draft'], ['create', 'active'], ['edit', 'draft']]) {
    const original = contract({ status: 'draft', publishedAt: null, deadlineAt: null, expiresAt: null, visibility: 'public', targetingPayload: { allPlayers: true } });
    const { form, model } = editForm(t, original, { status }, mode, null);
    const payload = form.validate();
    assert.ok(payload, `${mode}/${status} dateless flow must remain authorized`);
    assert.equal(form.footer.children[1].disabled, false);
    assert.ok(['scheduledAt', 'deadlineAt', 'expiresAt'].every((key) => form.fields[key].control.disabled));
    const result = mode === 'edit' ? await controller.updateContract(model, payload) : await controller.createContract(payload);
    assert.equal(result.ok, true);
    const write = apiCalls.findLast((call) => call.method === (mode === 'edit' ? 'updateContract' : 'createContract'));
    assert.equal(write.args.gameId, GAME_ID);
  }
});

test("new DST-overlap values are rejected for create/edit publication, due and expiry, including half-hour folds", (t) => {
  for (const [zone, local] of [['America/New_York', '2026-11-01T01:30'], ['Europe/London', '2026-10-25T01:30'], ['Australia/Lord_Howe', '2026-04-05T01:45']]) {
    assert.equal(resolveContractLocalDateTime(local, zone).problem, 'ambiguous');
    for (const mode of ['create', 'edit']) {
      for (const field of ['scheduledAt', 'deadlineAt', 'expiresAt']) {
        const original = contract({ status: 'draft', publishedAt: null, deadlineAt: null, expiresAt: null, visibility: 'public', targetingPayload: { allPlayers: true } });
        const { form } = editForm(t, original, { [field]: local, status: field === 'scheduledAt' ? 'scheduled' : 'draft' }, mode, zone);
        assert.equal(form.validate(), null, `${mode}/${field}/${zone} must not choose a repeated instant`);
        assert.match(form.fields[field].element.textContent, /occurs twice.*Choose a different time/);
      }
    }
  }
  assert.equal(resolveContractLocalDateTime('2026-11-01T03:00', 'America/New_York').instant, '2026-11-01T08:00:00.000Z');
  assert.equal(resolveContractLocalDateTime('2026-04-05T02:15', 'Australia/Lord_Howe').instant, '2026-04-04T15:45:00.000Z');
});

test("Contract presentation uses the selected zone regardless of host zone and labels unknown-zone UTC explicitly", () => {
  const saved = process.env.TZ;
  try {
    process.env.TZ = 'UTC';
    const selected = formatContractDateTime('2026-11-16T14:00:00.000Z', 'America/New_York');
    process.env.TZ = 'Asia/Seoul';
    assert.equal(formatContractDateTime('2026-11-16T14:00:00.000Z', 'America/New_York'), selected);
    assert.match(selected, /America\/New_York/);
    assert.match(selected, /09:00/);
    const unavailable = formatContractDateTime('2026-11-16T14:00:00.000Z', null);
    assert.match(unavailable, /UTC.*game timezone unavailable/);
    assert.equal(formatContractDateTime('not-a-date', 'America/New_York'), '—');
  } finally {
    if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved;
  }
});
