import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import {
  ADMIN_V2_FIXTURE_ADMIN_ID,
  ADMIN_V2_FIXTURE_CSRF,
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_FIXTURE_PERMISSIONS,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = path.resolve(SCRIPT_DIRECTORY, "..");
const EVIDENCE_DIRECTORY = path.resolve(
  REPOSITORY_ROOT,
  process.env.ADMIN_V2_CONTRACTS_EVIDENCE_DIR || "docs/operations/evidence/admin-ui-v2-contracts",
);
const RESULT_PATH = path.join(EVIDENCE_DIRECTORY, "admin-v2-contracts-browser-results.json");
const DEVICE_ID = "a0000000-0000-4000-8000-00000000000a";
const SESSION_STORAGE_KEY = "econovaria.admin.auth.v1";
const DEVICE_STORAGE_KEY = "econovaria.device.v1";
const CONTRACT_ID = "60000000-0000-4000-8000-000000000006";
const SECOND_CONTRACT_ID = "61000000-0000-4000-8000-000000000007";
const THIRD_CONTRACT_ID = "62000000-0000-4000-8000-000000000008";
const PROGRESS_ID = "63000000-0000-4000-8000-000000000009";
const OTHER_PROGRESS_ID = "66000000-0000-4000-8000-000000000011";
const SAVED_ITEM = { itemKey: `itm_${"a".repeat(32)}`, catalogKey: "calibration-kit", name: "Calibration kit", available: true };
const SEARCH_ITEM = {
  itemKey: `itm_${"b".repeat(32)}`, catalogKey: "estuary-water-quality-sensor",
  name: "하구 수질 측정기 — Long-range estuary water quality sensor with calibration housing",
  available: true,
};
const ARCHIVED_ITEM = { ...SAVED_ITEM, available: false };
const STORE_REWARD = { ...SEARCH_ITEM, itemKey: "sensor-reward-blue", catalogKey: "sensor-reward-blue" };
const RETIRED_REWARD = { itemKey: "retired-calibration-kit", catalogKey: "retired-calibration-kit", name: "Calibration kit", available: false };
const ITEM_WITHOUT_LABEL = `itm_${"c".repeat(32)}`;
const PUBLISHED_ITEM_REQUIREMENTS = [
  { itemKey: SEARCH_ITEM.itemKey, quantity: 2 },
  { itemKey: ARCHIVED_ITEM.itemKey, quantity: 2_147_483_647 },
  { itemKey: ITEM_WITHOUT_LABEL, quantity: 7 },
];
const PUBLISHED_WRITTEN_REQUIREMENTS = "Explain the reading and attach the calibration notes.\n판독 결과와 교정 기록을 설명하세요.";
const REVIEWED_VERSION = "2026-08-07T15:30:00.123456+09:00";
const REVISED_VERSION = "2026-08-07T15:31:00.123457+09:00";
const SUBMITTED_EVIDENCE_LINK = "https://school.example/classroom/evidence/calibration-notes";
const AUDIENCE_COUNTRIES = Object.freeze(Array.from({ length: 25 }, (_, index) => `COUNTRY_${String(index + 1).padStart(2, "0")}`));
const AUDIENCE_PUBLISH_AT = "2026-11-01T06:30:12.345Z";
const AUDIENCE_DUE_AT = "2026-11-01T06:42:23.456Z";
const AUDIENCE_EXPIRES_AT = "2026-11-01T06:55:34.567Z";
const PRIVATE_UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const RAW_DIAGNOSTIC = "SELECT * FROM private.player_contract_progress using service_role";
const VIEWPORTS = Object.freeze([
  Object.freeze({ width: 1440, height: 900 }),
  Object.freeze({ width: 390, height: 844 }),
]);
const LONG_REVIEW_EVIDENCE = [
  "공급 감소 이후 가격과 생산량의 변화가 서로 다른 시장에 어떻게 이어지는지 기록했습니다.",
  "The classroom report traces how steady household demand and a delayed production schedule changed available inventory.",
].join("\n").repeat(8);
const LONG_REVIEW_FEEDBACK = "관찰 결과의 출처를 추가해 주세요. Please connect each classroom observation to a dated source. ".repeat(5).trim();
const STORY_REASONING = "공동 감독을 선택했습니다. Shared oversight makes the slower decisions worthwhile when a policy affects several classes.";
const STORY_FEEDBACK = "Explain how you would handle a delay if the participating groups disagree.";
const STORY_LEGACY_CHOICE = "A choice was recorded. The original choice text is unavailable.";
const STORY_TEMPORARILY_UNAVAILABLE = "A choice was recorded. The original choice text is temporarily unavailable.";
const STORY_PRESENTATION = {
  presentationVersion: `stp_${"a".repeat(64)}`,
  decisionKey: "meridian_financing_governance",
  sceneTitle: "Council at the old harbor",
  speakerRole: "Trade commissioner",
  question: "How should the council share oversight of emergency funding?",
  options: [{ optionKey: "multilateral", label: "Share oversight through the council", detail: "Invite a second delegate.",
    characterReaction: "The commissioner nods.", rationalePrompt: "Explain the trade-off." },
  { optionKey: "finance_first", label: "Move ahead without the council", detail: "Start with one delegate.",
    characterReaction: "The commissioner asks who will review it.", rationalePrompt: "Explain the trade-off." }],
};
const RECORDED_CHOICE = STORY_PRESENTATION.options[0].label;
const UNSELECTED_CHOICE = STORY_PRESENTATION.options[1].label;
const CURRENT_AUTHOR_LABEL = "New wording replaces the earlier choice";
const CHOICE_PROMPT = "공급이 줄었을 때 어떤 증거를 먼저 검토하겠습니까? Which source should your group check before explaining the classroom supply change?";
const CHOICE_ONE = "Review the warehouse logs from the previous lesson";
const CHOICE_TWO = "교실별 수량 기록을 비교해 관측 차이를 확인합니다 — Compare each classroom’s recorded inventory.";
const CHOICE_CONTEXT = "한 곳만 비교하면 표본이 작아집니다. Comparing the classroom records gives a larger sample.";

mkdirSync(EVIDENCE_DIRECTORY, { recursive: true });

const checks = [];
const screenshots = [];
const requestEvidence = [];

function contractRecord(overrides = {}) {
  return {
    id: CONTRACT_ID,
    contractId: CONTRACT_ID,
    contractKey: "supply-chain-resilience",
    title: "Regional Supply Chain Resilience Briefing",
    description: "Prepare an evidence-backed response to a multi-market logistics disruption.",
    instructions: "Use current classroom evidence to explain how the disruption affects production, prices, and household choices. Cite at least two linked observations and explain the mechanism clearly.",
    category: "World Economy",
    sourceType: "teacher",
    status: "active",
    visibility: "public",
    completionMode: "manual_review",
    targetingPayload: { allPlayers: true },
    requirementsPayload: { manualText: "Submit a written response with evidence." },
    rewardPayload: { cash: { amount: 150, currencyCode: "ECO" }, items: [{ itemId: "64000000-0000-4000-8000-000000000010", quantity: 2 }] },
    metadata: { difficulty: "Intermediate", materials: ["Market bulletin", "Production report"] },
    deadlineAt: "2026-08-14T15:00:00.000Z",
    expiresAt: "2026-08-15T15:00:00.000Z",
    progressCount: 2,
    submittedCount: 1,
    completedCount: 1,
    rewardIssuedCount: 0,
    ...overrides,
  };
}

function contractsFor(mode) {
  if (mode === "empty") return [];
  if (mode === "choice-draft" || mode === "choice-disabled" || mode === "saved-auto-mode") {
    return [contractRecord({ status: "draft", deadlineAt: null, expiresAt: null, choiceQuestions: [],
      ...(mode === "saved-auto-mode" ? { completionMode: "purchase_check" } : {}),
    })];
  }
  if (mode === "published-item-review") return [contractRecord({
    sourceType: undefined, publishedAt: "2026-08-04T03:00:00.000Z",
    itemRequirements: PUBLISHED_ITEM_REQUIREMENTS, requirementsPayload: { manualText: PUBLISHED_WRITTEN_REQUIREMENTS },
  })];
  if (mode === "story-review") return [contractRecord({
    title: "A Question of Priorities", contractKey: "contract.meridian.compare-financing-governance.v1",
    sourceType: "story_event", progressCount: 1, completedCount: 0,
    metadata: { storyPresentation: { options: [{ optionKey: "multilateral", label: CURRENT_AUTHOR_LABEL }] } },
  })];
  if (mode === "draft" || mode === "item-draft") return [contractRecord({
    status: "draft", publishedAt: null, deadlineAt: null, expiresAt: null,
    ...(mode === "item-draft" ? { itemRequirements: [{ itemKey: SAVED_ITEM.itemKey, quantity: 4 }] } : {}),
  })];
  if (mode === "reward-draft") return [contractRecord({ status: "draft", deadlineAt: null, expiresAt: null,
    itemRequirements: [{ itemKey: SAVED_ITEM.itemKey, quantity: 1 }],
    rewardItems: [{ itemKey: RETIRED_REWARD.itemKey, quantity: 4 }],
  })];
  if (mode === "audience-draft" || mode === "audience-scheduled") {
    const scheduled = mode === "audience-scheduled";
    return [contractRecord({
      status: scheduled ? "scheduled" : "draft",
      publishedAt: scheduled ? AUDIENCE_PUBLISH_AT : null,
      deadlineAt: scheduled ? AUDIENCE_DUE_AT : null,
      expiresAt: scheduled ? AUDIENCE_EXPIRES_AT : null,
      visibility: "targeted",
      targetingPayload: {
        allPlayers: false,
        countryCodes: scheduled ? [AUDIENCE_COUNTRIES[0], ...AUDIENCE_COUNTRIES] : AUDIENCE_COUNTRIES,
      },
    })];
  }
  if (mode === "one") return [contractRecord()];
  return [
    contractRecord(),
    contractRecord({
      id: SECOND_CONTRACT_ID,
      contractId: SECOND_CONTRACT_ID,
      contractKey: "hanul-community-production",
      title: "한울 지역 공동체의 초소형 정밀 부품 생산·분배 분석 과제",
      description: "긴 한국어 설명과 비ASCII 문자가 모바일에서도 잘 줄바꿈되는지 검증합니다.",
      instructions: "생산량, 가격 신호, 가계 선택의 연결 관계를 설명하고 증거를 제출하세요.",
      category: "생산과 무역",
      status: "scheduled",
      visibility: "targeted",
      targetingPayload: { allPlayers: false, countryCodes: ["HANUL"] },
      deadlineAt: "2026-08-21T15:00:00.000Z",
      progressCount: 0,
      submittedCount: 0,
      completedCount: 0,
    }),
    contractRecord({
      id: THIRD_CONTRACT_ID,
      contractId: THIRD_CONTRACT_ID,
      contractKey: "completed-policy-review",
      title: "Completed Monetary Policy Reflection",
      category: "Macroeconomics",
      status: "completed",
      completionMode: "auto_check",
      deadlineAt: "2026-08-01T15:00:00.000Z",
      expiresAt: "",
      progressCount: 18,
      submittedCount: 0,
      completedCount: 18,
      rewardIssuedCount: 18,
    }),
  ];
}

function progressResponse() {
  return {
    ok: true,
    contract: contractRecord(),
    progress: [
      {
        id: PROGRESS_ID,
        progressId: PROGRESS_ID,
        contractId: CONTRACT_ID,
        playerId: "65000000-0000-4000-8000-000000000011",
        status: "submitted",
        evidencePayload: { writtenResponse: "Demand shifted because the supply interruption reduced available output while household demand remained strong." },
        resultPayload: {},
        submittedAt: "2026-08-07T05:00:00.000Z",
        rewardIssuedAt: null,
      },
    ],
  };
}

function submissionsResponse() {
  return {
    data: {
      contractId: CONTRACT_ID,
      submissions: [
        {
          id: PROGRESS_ID,
          progressId: PROGRESS_ID,
          displayName: "김서연 — International Markets Research Fellowship",
          rosterLabel: "Research cohort A",
          country: "HANUL",
          status: "submitted",
          evidence: "가격과 생산량 변화를 근거로 공급 충격의 전달 경로를 설명했습니다.",
          submittedAt: "2026-08-07T05:00:00.000Z",
          resultPayload: {},
        },
      ],
    },
  };
}

function responseForMutation(pathname, body) {
  if (pathname.endsWith("/publish")) return { ok: true, contract: contractRecord({ status: "active" }) };
  if (pathname.endsWith("/archive")) return { data: { contract: contractRecord({ status: "archived" }) } };
  if (pathname.endsWith("/duplicate")) return { data: { contract: contractRecord({ id: SECOND_CONTRACT_ID, contractId: SECOND_CONTRACT_ID, status: "draft" }) } };
  if (pathname.endsWith("/review")) {
    return { ok: true, contract: contractRecord(), progress: { ...progressResponse().progress[0], status: body?.action === "approve" ? "completed" : "in_progress" } };
  }
  if (pathname.endsWith("/rewards/issue")) {
    return { ok: true, rewardIssued: true, alreadyIssued: false, contract: contractRecord(), progress: { ...progressResponse().progress[0], status: "completed", rewardIssuedAt: "2026-08-07T06:00:00.000Z" }, rewardResult: { cash: { amount: 150, currencyCode: "ECO" } } };
  }
  return { ok: true, contract: contractRecord({ title: body?.title || "Created Contract", status: body?.status || "draft", rewardItems: body?.rewardItems }) };
}

function contractPath(pathname) {
  return pathname.includes(`/games/${ADMIN_V2_FIXTURE_GAME_ID}/contracts`);
}

async function installContractRoutes(page, { mode = "many", failReads = false, permissionDenied = false, settingsDenied = false, detailMode = "default", failReview = false, timeZone = "Asia/Seoul", itemLabelGate } = {}) {
  const progress = progressResponse();
  const submissions = submissionsResponse();
  const storyReview = mode === "story-review";
  let choiceDraft = mode === "choice-draft" ? contractsFor(mode)[0] : null;
  let labelReads = 0;
  let rereadAfterConflict = false;
  let failedReload = false;
  if (mode === "published-item-review") {
    progress.contract = { ...contractsFor(mode)[0], sourceType: "teacher" };
    progress.progress[0].updatedAt = REVIEWED_VERSION;
    progress.progress[0].evidencePayload = {
      note: "I recorded five readings. 측정값 다섯 개와 교정 오차를 기록했습니다.", submissionUrl: SUBMITTED_EVIDENCE_LINK,
    };
    submissions.data.submissions[0].updatedAt = "2026-08-07T15:30:00.123455+09:00";
    submissions.data.submissions[0].evidence = "Earlier worksheet from a different submission version.";
  }
  if (storyReview) {
    progress.contract = contractsFor(mode)[0];
    progress.progress[0].evidencePayload = { storyDecision: { optionKey: "multilateral", rationale: STORY_REASONING } };
    if (detailMode === "story-snapshot-unavailable") progress.progress[0].recordedStoryPresentationStatus = "temporarily_unavailable";
    else progress.progress[0].recordedStoryPresentation = STORY_PRESENTATION;
    submissions.data.submissions[0].evidence = "";
  } else if (detailMode === "long-review" || detailMode === "no-evidence") {
    const hasEvidence = detailMode === "long-review";
    progress.progress[0].evidencePayload = {};
    const submission = submissions.data.submissions[0];
    submission.evidence = hasEvidence ? LONG_REVIEW_EVIDENCE : "";
    submission.resultPayload = hasEvidence ? { feedback: LONG_REVIEW_FEEDBACK } : {};
  } else if (detailMode !== "default") {
    progress.progress = Array.from({ length: detailMode === "empty" ? 0 : 16 }, (_, index) => ({
      ...progressResponse().progress[0], id: `63000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      progressId: `63000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      status: index === 1 || index === 2 ? "completed" : index === 3 ? "in_progress" : "submitted",
      rewardIssuedAt: index === 2 ? "2026-08-07T06:00:00.000Z" : null,
    }));
    submissions.data.submissions = progress.progress.map((row, index) => ({
      ...submissionsResponse().data.submissions[0], id: row.id, progressId: row.id,
      displayName: `<img src=x> Participant ${index + 1} — 긴 제출 이름`,
      evidence: "<script>unsafe()</script> 가격과 생산량 근거. ".repeat(12),
      resultPayload: { feedback: "<b>Review text</b>" },
    }));
  }
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const pathname = url.pathname;

    if ((permissionDenied || settingsDenied) && pathname.endsWith("/functions/v1/web-session-api/proxy/session/bootstrap")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json; charset=utf-8",
        body: JSON.stringify({
          data: {
            admin: { email: "contracts.admin@example.test", displayName: "Contracts Administrator" },
            activeGame: { id: ADMIN_V2_FIXTURE_GAME_ID, name: "Contracts Fixture", status: "active", gameCode: "CTRCT7" },
            games: [{ id: ADMIN_V2_FIXTURE_GAME_ID, name: "Contracts Fixture", status: "active", gameCode: "CTRCT7" }],
            permissions: ADMIN_V2_FIXTURE_PERMISSIONS.filter((permission) => !(permissionDenied && permission === "contracts.manage") && !(settingsDenied && permission === "settings.manage")),
            roles: ["game_admin"],
            adminRole: "game_admin",
          },
          error: null,
          meta: { requestId: "contracts-permission" },
        }),
      });
    }

    if (request.method() === "GET" && pathname.endsWith(`/games/${ADMIN_V2_FIXTURE_GAME_ID}/settings`)) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { settings: { stockMarketWindow: { timezone: timeZone }, attendanceWindow: { timezone: "Asia/Seoul" } } } }) });
    }
    if (!contractPath(pathname)) return route.continue();

    let body = {};
    if (request.postData()) {
      try { body = JSON.parse(request.postData()); } catch { body = {}; }
    }
    requestEvidence.push({
      method: request.method(),
      pathname,
      authorization: request.headers()["authorization"] || "",
      csrf: request.headers()["x-econovaria-csrf-token"] || "",
      idempotencyKey: request.headers()["idempotency-key"] || "",
      gameId: request.headers()["x-econovaria-game-id"] || "",
      body,
    });

    if (failReads && request.method() === "GET") {
      return route.fulfill({
        status: 503,
        headers: { "x-request-id": "contracts-safe-failure" },
        contentType: "application/json; charset=utf-8",
        body: JSON.stringify({ code: "UPSTREAM_UNAVAILABLE", message: RAW_DIAGNOSTIC, retryable: true }),
      });
    }

    if (request.method() === "GET" && pathname.endsWith("/contracts")) {
      const contracts = choiceDraft ? [choiceDraft] : contractsFor(mode);
      if (storyReview && progress.progress[0].status === "in_progress") contracts[0].submittedCount = 0;
      const authoring = choiceDraft || mode === "saved-auto-mode" ? { choiceQuestions: true } : undefined;
      return route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: JSON.stringify({ data: { contracts, assignments: contracts, authoring } }) });
    }
    if (request.method() === "GET" && pathname.endsWith("/contracts/item-options")) {
      const query = url.searchParams.get("q");
      if (query === "paused read") return route.fulfill({ status: 503, json: { code: "contract_item_options_unavailable" } });
      const keys = url.searchParams.getAll("itemKey");
      if (url.searchParams.get("purpose") === "reward") {
        assert.equal(request.headers()["x-econovaria-game-id"], ADMIN_V2_FIXTURE_GAME_ID);
        assert.equal(request.headers().authorization, undefined);
        const items = keys.length ? [RETIRED_REWARD].filter(({ itemKey }) => keys.includes(itemKey))
          : query === "sensor" ? [STORE_REWARD] : [];
        return route.fulfill({ json: { data: { purpose: "reward", items, nextAfter: null } } });
      }
      if (mode === "published-item-review") {
        labelReads += 1;
        assert.equal(query, null);
        assert.deepEqual(keys, PUBLISHED_ITEM_REQUIREMENTS.map(({ itemKey }) => itemKey));
        if (labelReads === 1 && itemLabelGate) return route.fulfill({ status: 503, json: { code: "contract_item_options_unavailable" } });
        await itemLabelGate;
        return route.fulfill({ json: { data: { items: [ARCHIVED_ITEM, SEARCH_ITEM], nextAfter: null } } });
      }
      const items = keys.length ? [SAVED_ITEM].filter(({ itemKey }) => keys.includes(itemKey))
        : query === "sensor" ? [SEARCH_ITEM] : [];
      return route.fulfill({ json: { data: { items, nextAfter: null } } });
    }
    if (request.method() === "GET" && pathname.endsWith(`/${CONTRACT_ID}/progress`)) {
      if (rereadAfterConflict) {
        if (!failedReload) {
          failedReload = true;
          return route.fulfill({ status: 503, json: { code: "UPSTREAM_UNAVAILABLE", message: RAW_DIAGNOSTIC } });
        }
        if (progress.progress.length === 1) {
          const reviewed = progress.progress[0];
          reviewed.updatedAt = REVISED_VERSION;
          reviewed.evidencePayload = {
            note: "I added the missing calibration result.", submissionUrl: SUBMITTED_EVIDENCE_LINK,
          };
          progress.progress.unshift({ ...reviewed, id: OTHER_PROGRESS_ID, progressId: OTHER_PROGRESS_ID,
            evidencePayload: { note: "Same display name, different submitted work." } });
        }
      }
      return route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: JSON.stringify(progress) });
    }
    if (request.method() === "GET" && pathname.endsWith(`/${CONTRACT_ID}/submissions`)) {
      if (rereadAfterConflict) {
        const reviewed = submissions.data.submissions[0];
        reviewed.updatedAt = REVISED_VERSION;
        reviewed.evidence = SUBMITTED_EVIDENCE_LINK;
        if (submissions.data.submissions.length === 1) {
          submissions.data.submissions.push({ ...reviewed, id: OTHER_PROGRESS_ID, progressId: OTHER_PROGRESS_ID });
        }
      }
      return route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: JSON.stringify(submissions) });
    }

    if (failReview && request.method() === "POST" && pathname.endsWith("/review")) {
      if (mode === "published-item-review") {
        if (rereadAfterConflict && body.expectedUpdatedAt === REVISED_VERSION && pathname.endsWith(`/${PROGRESS_ID}/review`)) {
          const reviewed = progress.progress.find(({ progressId }) => progressId === PROGRESS_ID);
          reviewed.status = "in_progress";
          reviewed.resultPayload = body.resultPayload;
          return route.fulfill({ json: { ok: true, contract: progress.contract, progress: reviewed } });
        }
        rereadAfterConflict = true;
        return route.fulfill({ status: 409, json: { error: { code: "contract_progress_changed" } } });
      }
      return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ code: "CONFLICT", message: RAW_DIAGNOSTIC }) });
    }
    if (mode === "item-draft" && request.method() === "PATCH" && body.title === "Check unavailable item") {
      return route.fulfill({ status: 409, json: {
        code: "contract_item_requirement_unavailable", message: RAW_DIAGNOSTIC,
      } });
    }
    if (mode === "reward-draft" && request.method() === "PATCH" && body.title === "Refresh needed for reward") {
      return route.fulfill({ status: 409, json: { code: "contract_item_reward_unavailable", message: RAW_DIAGNOSTIC } });
    }
    if (choiceDraft && (pathname.endsWith("/contracts") || pathname.endsWith(`/${CONTRACT_ID}`) || pathname.endsWith("/publish"))) {
      if (body.title === "Locked choice draft") {
        return route.fulfill({ status: 409, json: { code: "contract_choice_questions_locked", message: RAW_DIAGNOSTIC } });
      }
      if (pathname.endsWith("/publish")) {
        choiceDraft.status = "active";
        const [question] = choiceDraft.choiceQuestions;
        progress.contract = choiceDraft;
        progress.progress[0].evidencePayload = {
          answers: [{ questionKey: question.questionKey, optionKey: question.options[1].optionKey, prompt: question.prompt, answer: question.options[1].label }],
          note: CHOICE_CONTEXT,
        };
        progress.progress[0].updatedAt = REVIEWED_VERSION;
        submissions.data.submissions[0].evidence = "Older summary should not appear in this review.";
        submissions.data.submissions[0].updatedAt = "2026-08-07T15:30:00.123455+09:00";
      } else {
        choiceDraft = { ...choiceDraft, ...body, rewardPayload: { ...choiceDraft.rewardPayload, ...body.rewardPayload } };
      }
      return route.fulfill({ status: request.method() === "POST" && pathname.endsWith("/contracts") ? 201 : 200, json: { ok: true, contract: choiceDraft } });
    }
    if (storyReview && request.method() === "POST" && pathname.endsWith(`/${PROGRESS_ID}/review`)) {
      assert.deepEqual(body, { action: "request_revision", resultPayload: { feedback: STORY_FEEDBACK } });
      progress.progress[0].status = "in_progress";
      progress.progress[0].resultPayload = { feedback: STORY_FEEDBACK };
      Object.assign(submissions.data.submissions[0], { status: "in_progress", resultPayload: { feedback: STORY_FEEDBACK } });
      return route.fulfill({ json: { ok: true, contract: progress.contract, progress: {
        ...progressResponse().progress[0], status: "in_progress", evidencePayload: progress.progress[0].evidencePayload,
        resultPayload: progress.progress[0].resultPayload,
      } } });
    }

    return route.fulfill({
      status: pathname.endsWith("/contracts") ? 201 : 200,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(responseForMutation(pathname, body)),
    });
  });
}

async function createRuntime(browser, fixture, {
  mode = "many",
  viewport = VIEWPORTS[0],
  failReads = false,
  permissionDenied = false,
  settingsDenied = false,
  detailMode = "default",
  failReview = false,
  timeZone = "Asia/Seoul",
  browserTimeZone = null,
  itemLabelGate,
  setupPage = null,
} = {}) {
  const context = await browser.newContext({ viewport, colorScheme: "dark", reducedMotion: "reduce", ...(browserTimeZone ? { timezoneId: browserTimeZone } : {}) });
  const session = createAdminV2FixtureSession("ready");
  session.permissions = session.permissions.filter((permission) => !(permissionDenied && permission === "contracts.manage") && !(settingsDenied && permission === "settings.manage"));
  await context.addInitScript(({ sessionKey, deviceKey, seededSession, deviceId }) => {
    try {
      sessionStorage.setItem(sessionKey, JSON.stringify(seededSession));
      localStorage.setItem(deviceKey, deviceId);
    } catch {}
  }, { sessionKey: SESSION_STORAGE_KEY, deviceKey: DEVICE_STORAGE_KEY, seededSession: session, deviceId: DEVICE_ID });
  const page = await context.newPage();
  await installContractRoutes(page, { mode, failReads, permissionDenied, settingsDenied, detailMode, failReview, timeZone, itemLabelGate });
  await setupPage?.(page, session);
  await page.goto(`${fixture.origin}/admin/v2.html?game=${ADMIN_V2_FIXTURE_GAME_ID}#contracts`, { waitUntil: "domcontentloaded", timeout: 15_000 });
  return { context, page, async close() { await context.close(); } };
}

async function waitForState(page, state) {
  await page.locator(`.admin-contracts-route[data-admin-v2-state="${state}"]`).waitFor({ state: "attached", timeout: 10_000 });
  const gate = page.locator("#adminSessionGate");
  if (await gate.count()) await gate.waitFor({ state: "detached", timeout: 10_000 });
}

async function noUuidLeak(page, label) {
  const exposure = await page.evaluate(() => {
    const attributes = [];
    for (const element of document.body.querySelectorAll("*")) {
      for (const attribute of element.attributes) {
        if (attribute.name === "title" || attribute.name.startsWith("aria-") || attribute.name.startsWith("data-")) {
          attributes.push(`${attribute.name}=${attribute.value}`);
        }
      }
    }
    return { text: document.body.innerText, attributes };
  });
  assert.doesNotMatch(exposure.text, PRIVATE_UUID_PATTERN, `${label} rendered a UUID`);
  assert.doesNotMatch(exposure.attributes.join("\n"), PRIVATE_UUID_PATTERN, `${label} exposed a UUID attribute`);
  assert.equal(exposure.text.includes(RAW_DIAGNOSTIC), false, `${label} rendered backend diagnostics`);
  assert.equal(exposure.text.includes(ADMIN_V2_FIXTURE_ADMIN_ID), false, `${label} rendered admin ownership identity`);
}

async function noOverflow(page, label) {
  const widths = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  assert.ok(widths.document <= widths.viewport + 1, `${label} document overflow ${JSON.stringify(widths)}`);
  assert.ok(widths.body <= widths.viewport + 1, `${label} body overflow ${JSON.stringify(widths)}`);
}

async function assertVisibleReviewFocus(control) {
  assert.ok(await control.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const body = element.closest(".admin-dialog__body").getBoundingClientRect();
    return element === document.activeElement
      && rect.top >= body.top && rect.bottom <= body.bottom
      && rect.left >= body.left && rect.right <= body.right
      && element.contains(document.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2));
  }), "Review focus must be visible within the dialog body");
}

async function capture(page, name, viewport) {
  const destination = path.join(EVIDENCE_DIRECTORY, `contracts-${name}-${viewport.width}x${viewport.height}.png`);
  await page.screenshot({ path: destination, fullPage: false, animations: "disabled" });
  screenshots.push(path.relative(REPOSITORY_ROOT, destination));
}

async function runCheck(name, callback) {
  try {
    const details = await callback();
    checks.push({ name, status: "passed", ...details });
  } catch (error) {
    checks.push({ name, status: "failed", failure: error?.stack || String(error) });
  }
}

async function verifySubmissionClassSwitch(browser, fixture, viewport) {
  const firstGame = ADMIN_V2_FIXTURE_GAME_ID;
  const secondGame = "10000000-0000-4000-8000-000000000002";
  const proxy = "/functions/v1/web-session-api/proxy/";
  const base = (id) => `${proxy}games/${id}/contracts`;
  const submissionPath = (id) => `${base(id)}/${CONTRACT_ID}/submissions`;
  const firstSubmissionPath = submissionPath(firstGame);
  const className = "Regional Contracts Lab";
  const currentParticipant = "지역 학생 — Regional price briefing";
  const currentReasoning = "We kept the original reserve intact because the shipment had not arrived.";
  const reads = [];
  const selections = [];
  const writes = [];
  let releaseSubmission;
  let submissionReleased;
  const readGate = new Promise((resolve) => { releaseSubmission = resolve; });
  const released = new Promise((resolve) => { submissionReleased = resolve; });

  const { page, close } = await createRuntime(browser, fixture, {
    mode: "story-review",
    viewport,
    async setupPage(page, session) {
      const secondClass = { ...session.activeGameSessions[0], id: secondGame, gameSessionId: secondGame,
        name: className, title: className, gameCode: "CONTR2" };
      await page.route(`**${proxy}session/bootstrap`, (route) => {
        selections.push(route.request().headers()["x-econovaria-game-id"]);
        return route.fallback();
      });
      await page.route("**/functions/v1/web-session-api/status", async (route) => {
        const response = await route.fetch();
        const status = await response.json();
        return route.fulfill({ response, json: { ...status, activeGameSessions: [...status.activeGameSessions, secondClass] } });
      });
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (url.origin === fixture.origin && url.pathname.startsWith(proxy) && !["GET", "HEAD"].includes(request.method())) {
          writes.push(request.method());
        }
      });
      await page.route((url) => url.origin === fixture.origin && [firstGame, secondGame].some((id) => url.pathname.startsWith(base(id))), async (route) => {
        const request = route.request();
        const { pathname } = new URL(request.url());
        const gameId = pathname.startsWith(base(secondGame)) ? secondGame : firstGame;
        assert.equal(request.method(), "GET");
        assert.equal(request.headers()["x-econovaria-game-id"], gameId);
        assert.equal(request.headers().authorization, undefined);
        reads.push(pathname);
        if (pathname === firstSubmissionPath) {
          await readGate;
          try {
            return await route.fulfill({ json: submissionsResponse() });
          } catch (error) {
            if (!/abort|cancel|interception|closed/i.test(error.message)) throw error;
            return;
          } finally {
            submissionReleased();
          }
        }
        if (gameId === firstGame) return route.fallback();
        if (pathname === base(secondGame)) {
          return route.fulfill({ json: { data: { contracts: [contractRecord({ title: "Regional price briefing", sourceType: "story_event" })] } } });
        }
        if (pathname === submissionPath(secondGame)) {
          const submissions = submissionsResponse();
          submissions.data.submissions[0].displayName = currentParticipant;
          return route.fulfill({ json: submissions });
        }
        assert.equal(pathname, `${base(secondGame)}/${CONTRACT_ID}/progress`);
        const progress = progressResponse();
        progress.contract.sourceType = "story_event";
        progress.progress[0].evidencePayload = { storyDecision: { optionKey: "preserve_reserve", rationale: currentReasoning } };
        return route.fulfill({ json: progress });
      });
    },
  });
  try {
    await waitForState(page, "ready");
    const opener = page.locator('[data-contracts-action="details"]').first();
    await Promise.all([
      page.waitForRequest((request) => new URL(request.url()).pathname === firstSubmissionPath, { timeout: 10_000 }),
      page.waitForResponse((response) => new URL(response.url()).pathname === `${base(firstGame)}/${CONTRACT_ID}/progress`, { timeout: 10_000 }),
      opener.press("Enter"),
    ]);
    const drawer = page.locator(".admin-contracts-detail-drawer");
    await drawer.waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    const menu = page.getByRole("button", { name: "Open navigation" });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole("button", { name: /Select game,/ }).click();
    const [retired] = await Promise.all([
      page.waitForEvent("requestfailed", { predicate: (request) => new URL(request.url()).pathname === firstSubmissionPath, timeout: 10_000 }),
      page.getByRole("dialog", { name: "Select game" }).getByRole("button", { name: `${className} · active` }).click(),
    ]);
    await page.waitForURL((url) => url.searchParams.get("game") === secondGame && url.hash === "#contracts");
    await waitForState(page, "ready");
    await page.getByText("Regional price briefing", { exact: true }).waitFor();
    await opener.press("Enter");
    const participant = drawer.getByText(currentParticipant, { exact: true });
    await participant.waitFor();
    await drawer.getByText(STORY_LEGACY_CHOICE, { exact: true }).waitFor();
    await drawer.getByText(currentReasoning, { exact: true }).waitFor();
    const cancelled = retired.failure()?.errorText;
    releaseSubmission();
    await released;
    assert.match(cancelled, /abort|cancel/i);
    assert.doesNotMatch(await drawer.innerText(), /김서연|International Markets Research Fellowship/);
    assert.equal(await drawer.getByText(RECORDED_CHOICE, { exact: true }).count(), 0);
    assert.equal(await drawer.getByText(STORY_REASONING, { exact: true }).count(), 0);
    assert.deepEqual(selections, [firstGame, secondGame]);
    assert.deepEqual(reads.sort(), [firstGame, secondGame].flatMap((id) => [base(id), `${base(id)}/${CONTRACT_ID}/progress`, submissionPath(id)]).sort());
    assert.deepEqual(writes, []);
    await noUuidLeak(page, "selected-class submissions");
    await noOverflow(page, "selected-class submissions");
    const drawerWidth = await drawer.locator(".admin-dialog__body").evaluate((node) => ({ client: node.clientWidth, scroll: node.scrollWidth }));
    assert.ok(drawerWidth.scroll <= drawerWidth.client + 1, `Submission drawer overflow ${JSON.stringify(drawerWidth)}`);
    await participant.scrollIntoViewIfNeeded();
    await capture(page, "selected-class-submissions", viewport);
    const review = drawer.getByRole("button", { name: "Request revised explanation", exact: true });
    await review.focus();
    await assertVisibleReviewFocus(review);
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    assert.ok(await opener.evaluate((node) => node === document.activeElement));
    return { selectedClasses: selections.length, scopedReads: reads.length, retiredSubmission: cancelled,
      lateResponseAttempted: true, otherClassSnapshotHidden: true, legacyChoiceFallback: true, writes: writes.length, drawerWidth };
  } finally {
    releaseSubmission();
    await close();
  }
}

async function verifyRewardItemAuthoring(browser, fixture, viewport) {
  const before = requestEvidence.length;
  const { page, close } = await createRuntime(browser, fixture, { mode: "reward-draft", viewport });
  const mixed = viewport.width > 320;
  const selection = { itemKey: STORE_REWARD.itemKey, quantity: 3 };
  const retained = { itemKey: RETIRED_REWARD.itemKey, quantity: 4 };
  try {
    await waitForState(page, "ready");
    const form = page.locator(".admin-contract-form");
    const rewards = form.getByRole("group", { name: "Item rewards" });
    const search = rewards.getByLabel("Reward item name", { exact: true });
    const searchReward = async (value) => {
      await search.fill(value);
      await search.press("Enter");
    };
    const add = async () => {
      await searchReward("sensor");
      await rewards.getByRole("button", { name: `Add ${STORE_REWARD.name}`, exact: true }).press("Enter");
      const quantity = rewards.getByLabel(`Quantity for ${STORE_REWARD.name}`, { exact: true });
      assert.equal(await quantity.evaluate((node) => node === document.activeElement), true);
      assert.equal(await rewards.getByRole("button", { name: `Added ${STORE_REWARD.name}`, exact: true }).isDisabled(), true);
      return quantity;
    };
    const writes = () => requestEvidence.slice(before).filter(({ method }) => ["POST", "PATCH"].includes(method));
    const save = (name) => page.getByRole("dialog").getByRole("button", { name, exact: true }).press("Enter");
    const finish = async (name) => {
      await save(name);
      await form.waitFor({ state: "detached" });
      await waitForState(page, "ready");
    };

    await page.getByRole("button", { name: "Create Contract", exact: true }).first().press("Enter");
    await form.getByLabel("Title").fill("Sensor reward exercise");
    await form.getByLabel("Objective").fill("Compare two sampled classrooms.");
    await form.getByLabel("Instructions").fill("Write a comparison.");
    await form.getByLabel("Evidence / submission requirements").fill("Submit a brief written report.");
    if (mixed) await form.getByLabel("Cash reward", { exact: true }).fill("5.25");
    await searchReward("paused read");
    await rewards.getByText("We couldn’t load items. Try searching again.", { exact: true }).waitFor();
    await searchReward("absent");
    await rewards.getByText("No items match that name.", { exact: true }).waitFor();
    let quantity = await add();
    await quantity.fill("3");
    await quantity.evaluate((input) => input.closest("li").scrollIntoView({ block: "center" }));
    await quantity.focus();
    await assertVisibleReviewFocus(quantity);
    await noOverflow(page, "item reward editor");
    await noUuidLeak(page, "item reward editor");
    const dialogBody = page.getByRole("dialog").locator(".admin-dialog__body");
    assert.equal(await dialogBody.evaluate((body) => body.scrollWidth <= body.clientWidth + 1), true);
    await capture(page, mixed ? "mixed-reward-picker" : "item-only-reward-picker", viewport);
    await quantity.fill("1.5");
    await save("Create Contract");
    await rewards.getByText("Enter a positive whole number up to 2,147,483,647.", { exact: true }).waitFor();
    assert.equal(writes().length, 0);
    await quantity.fill("3");
    await finish("Create Contract");

    const edit = () => page.locator('[data-contracts-action="edit"]').first().press("Enter");
    const savedQuantity = rewards.getByLabel(`Quantity for ${RETIRED_REWARD.name}`, { exact: true });
    await edit();
    await savedQuantity.waitFor();
    assert.equal(await savedQuantity.inputValue(), "4");
    assert.equal(await savedQuantity.evaluate((node) => node.readOnly), true);
    await rewards.getByText("Unavailable in the class catalog", { exact: true }).waitFor();
    assert.equal(await form.getByRole("group", { name: "Listed items" }).getByLabel("Quantity for Calibration kit", { exact: true }).inputValue(), "1");
    await form.getByLabel("Title").fill("Unrelated title change");
    await finish("Save changes");

    await edit();
    await savedQuantity.waitFor();
    quantity = await add();
    await quantity.fill("3");
    const title = form.getByLabel("Title");
    await title.fill("Refresh needed for reward");
    await save("Save changes");
    await rewards.getByRole("alert").filter({ hasText: /An item reward is no longer available/ }).waitFor();
    assert.equal(await quantity.inputValue(), "3");
    await title.fill("Sensor and retained reward");
    await finish("Save changes");

    await edit();
    await rewards.getByRole("button", { name: `Remove ${RETIRED_REWARD.name}`, exact: true }).press("Enter");
    assert.equal(await search.evaluate((node) => node === document.activeElement), true);
    await finish("Save changes");

    const requests = writes();
    assert.deepEqual(requests.map(({ method, body }) => [method, body.rewardItems]), [
      ["POST", [selection]], ["PATCH", undefined], ["PATCH", [retained, selection]], ["PATCH", [retained, selection]], ["PATCH", []],
    ]);
    assert.deepEqual(requests[0].body.rewardPayload, { cash: mixed ? { amount: 5.25 } : null });
    assert.ok(requests.slice(1).every(({ body }) => Object.keys(body.rewardPayload).length === 0));
    assert.ok(requests.every(({ body, gameId, csrf, authorization, idempotencyKey }) =>
      !Object.hasOwn(body, "itemRequirements") && gameId === ADMIN_V2_FIXTURE_GAME_ID && csrf === ADMIN_V2_FIXTURE_CSRF
      && !authorization && idempotencyKey.startsWith("admin.contracts.")));
    return { viewport, mixed, typedWrites: requests.length, preservedSavedReward: true, quantityAndFocus: true, failedCatalogAndWriteStates: true };
  } finally { await close(); }
}

async function verifyRewardPickerClassSwitch(browser, fixture) {
  const first = ADMIN_V2_FIXTURE_GAME_ID;
  const second = "10000000-0000-4000-8000-000000000002";
  const className = "Reward Catalog Class";
  const base = (id) => `/functions/v1/web-session-api/proxy/games/${id}/contracts`;
  const optionsPath = (id) => `${base(id)}/item-options`;
  const scopedReads = [];
  const held = Promise.withResolvers();
  const settled = Promise.withResolvers();
  const { page, close } = await createRuntime(browser, fixture, {
    mode: "reward-draft", viewport: { width: 320, height: 568 },
    async setupPage(page, session) {
      const next = { ...session.activeGameSessions[0], id: second, gameSessionId: second, name: className, title: className };
      await page.route("**/functions/v1/web-session-api/status", async (route) => {
        const response = await route.fetch();
        const status = await response.json();
        return route.fulfill({ response, json: { ...status, activeGameSessions: [...status.activeGameSessions, next] } });
      });
      await page.route(`**${base(second)}`, (route) => route.fulfill({ json: { data: { contracts: [contractRecord({ title: "Other class record" })] } } }));
      await page.route((url) => url.searchParams.get("purpose") === "reward"
        && [optionsPath(first), optionsPath(second)].includes(url.pathname), async (route) => {
        const request = route.request();
        const scope = new URL(request.url()).pathname === optionsPath(first) ? first : second;
        assert.equal(request.method(), "GET");
        assert.equal(request.headers()["x-econovaria-game-id"], scope);
        scopedReads.push(scope);
        const item = scope === first ? STORE_REWARD : { itemKey: "other-class-reward", catalogKey: "other-class-reward", name: "Other class Store reward", available: true };
        if (scope === first) await held.promise;
        try { await route.fulfill({ json: { data: { purpose: "reward", items: [item], nextAfter: null } } }); }
        catch (error) { if (!/abort|cancel|interception|closed/i.test(error.message)) throw error; }
        finally { if (scope === first) settled.resolve(); }
      });
    },
  });
  try {
    await waitForState(page, "ready");
    const form = page.locator(".admin-contract-form");
    const open = () => page.getByRole("button", { name: "Create Contract", exact: true }).first().press("Enter");
    const find = () => form.getByRole("button", { name: "Find reward items", exact: true }).press("Enter");
    await open();
    await Promise.all([page.waitForRequest((request) => new URL(request.url()).pathname === optionsPath(first)), find()]);
    const cancelled = page.waitForEvent("requestfailed", { predicate: (request) => new URL(request.url()).pathname === optionsPath(first) });
    await page.keyboard.press("Escape");
    await form.waitFor({ state: "detached" });
    assert.match((await cancelled).failure().errorText, /abort|cancel/i);
    const navigation = page.getByRole("button", { name: "Open navigation", exact: true });
    if (await navigation.isVisible()) await navigation.press("Enter");
    await page.getByRole("button", { name: /Select game,/ }).press("Enter");
    await page.getByRole("dialog", { name: "Select game" }).getByRole("button", { name: `${className} · active` }).press("Enter");
    await page.waitForURL((url) => url.searchParams.get("game") === second && url.hash === "#contracts");
    await waitForState(page, "ready");
    await page.getByText("Other class record", { exact: true }).waitFor();
    await open();
    await find();
    await form.getByRole("button", { name: "Add Other class Store reward", exact: true }).waitFor();
    held.resolve();
    await settled.promise;
    assert.equal(await form.getByRole("button", { name: `Add ${STORE_REWARD.name}`, exact: true }).count(), 0);
    assert.deepEqual(scopedReads, [first, second]);
    return { scopedReads: scopedReads.length, cancelledOriginal: true, otherClassOnly: true };
  } finally {
    held.resolve();
    await close();
  }
}

async function verifyChoiceAuthoring(browser, fixture, viewport) {
  const before = requestEvidence.length;
  const { page, close } = await createRuntime(browser, fixture, { mode: "choice-draft", viewport });
  const title = "Classroom supply choices";
  const dialog = page.getByRole("dialog");
  const form = dialog.locator(".admin-contract-form");
  const format = form.getByLabel("Submission format", { exact: true });
  const choices = form.getByRole("group", { name: "Multiple-choice questions" });
  const question = choices.getByRole("group", { name: "Question 1", exact: true });
  const prompt = question.getByLabel("Question 1 text", { exact: true });
  const option = (number) => question.getByLabel(`Option ${number}`, { exact: true });
  const writes = () => requestEvidence.slice(before).filter(({ method }) => method !== "GET");
  const save = (name) => dialog.getByRole("button", { name, exact: true }).press("Enter");
  const finish = async (name) => {
    await save(name);
    await form.waitFor({ state: "detached" });
    await waitForState(page, "ready");
  };
  const edit = () => page.locator('[data-contracts-action="edit"]').first().press("Enter");
  try {
    await waitForState(page, "ready");
    await page.getByRole("button", { name: "Create Contract", exact: true }).first().press("Enter");
    await form.getByLabel("Title").fill(title);
    await form.getByLabel("Objective").fill("Find evidence for the local supply change.");
    await form.getByLabel("Instructions").fill("Use the classroom ledger while choosing an answer.");
    await form.getByLabel("Evidence / submission requirements").fill("Choose one answer per question.");
    await form.getByLabel("Cash reward", { exact: true }).fill("5.25");
    assert.deepEqual(await format.locator("option").allTextContents(), ["Written response", "Multiple choice"]);
    await format.selectOption("multiple_choice");
    await prompt.fill(CHOICE_PROMPT);
    await option(1).fill(CHOICE_ONE);
    await save("Create Contract");
    await question.getByText("Enter 1–160 characters.", { exact: true }).waitFor();
    assert.equal(writes().length, 0);
    await option(2).fill(CHOICE_TWO);
    await question.getByRole("button", { name: "Add option", exact: true }).press("Enter");
    await assertVisibleReviewFocus(option(3));
    await question.getByRole("button", { name: "Remove option 3", exact: true }).press("Enter");
    await assertVisibleReviewFocus(option(2));
    await capture(page, "choice-options", viewport);
    await choices.getByRole("button", { name: "Add question", exact: true }).press("Enter");
    await assertVisibleReviewFocus(choices.getByLabel("Question 2 text", { exact: true }));
    await choices.getByRole("button", { name: "Remove question 2", exact: true }).press("Enter");
    await assertVisibleReviewFocus(prompt);
    await noOverflow(page, "multiple-choice editor");
    await capture(page, "choice-editor", viewport);
    await finish("Create Contract");
    const created = writes()[0].body;
    assert.equal(created.completionMode, "manual_review");
    assert.deepEqual(created.rewardPayload, { cash: { amount: 5.25 } });
    assert.deepEqual(created.choiceQuestions, [{
      questionKey: "q1", prompt: CHOICE_PROMPT, options: [{ optionKey: "o1", label: CHOICE_ONE }, { optionKey: "o2", label: CHOICE_TWO }],
    }]);

    await edit();
    assert.equal(await prompt.inputValue(), CHOICE_PROMPT);
    assert.equal(await option(2).inputValue(), CHOICE_TWO);
    await form.getByLabel("Title").fill("Locked choice draft");
    await option(2).fill("Updated option awaiting save");
    await save("Save changes");
    await dialog.getByRole("alert").filter({ hasText: /can no longer change its questions/ }).waitFor();
    assert.equal(await option(2).inputValue(), "Updated option awaiting save");
    await option(2).fill(CHOICE_TWO);
    await form.getByLabel("Title").fill(`${title} review`);
    await finish("Save changes");
    assert.equal(Object.hasOwn(writes()[2].body, "choiceQuestions"), false);

    await edit();
    await format.selectOption("written");
    assert.equal(await choices.isVisible(), false);
    await finish("Save changes");
    assert.deepEqual(writes()[3].body.choiceQuestions, []);
    await edit();
    await format.selectOption("multiple_choice");
    await prompt.fill(CHOICE_PROMPT);
    await option(1).fill(CHOICE_ONE);
    await option(2).fill(CHOICE_TWO);
    await finish("Save changes");
    assert.deepEqual(writes()[4].body.choiceQuestions, created.choiceQuestions);

    await page.locator('[data-contracts-action="publish"]').first().press("Enter");
    await page.getByRole("alertdialog").getByRole("button", { name: "Publish contract", exact: true }).press("Enter");
    await page.locator('[data-contracts-action="edit"]').first().waitFor({ state: "detached" });
    await waitForState(page, "ready");
    await page.locator(".admin-toast").first().waitFor({ state: "hidden" });
    await page.locator('[data-contracts-action="details"]').first().press("Enter");
    const approve = page.getByRole("button", { name: "Approve", exact: true });
    await approve.press("Enter");
    const answerHeading = dialog.getByRole("heading", { name: "Submitted answers", exact: true });
    await assertVisibleReviewFocus(answerHeading);
    await dialog.getByText(CHOICE_PROMPT, { exact: true }).waitFor();
    await dialog.getByText(CHOICE_TWO, { exact: true }).waitFor();
    assert.equal(await dialog.getByText(CHOICE_ONE, { exact: true }).count(), 0);
    await dialog.getByText(CHOICE_CONTEXT, { exact: true }).waitFor();
    assert.equal(await dialog.getByText(/Older summary/).count(), 0);
    await capture(page, "choice-review", viewport);
    await page.keyboard.press("Tab");
    await assertVisibleReviewFocus(dialog.getByRole("textbox", { name: /^Feedback/ }));
    await page.keyboard.press("Escape");
    assert.equal(await approve.evaluate((node) => node === document.activeElement), true);
    await noOverflow(page, "multiple-choice submission");
    await noUuidLeak(page, "multiple-choice submission");
    assert.equal(writes().length, 6);
    assert.ok(writes().every(({ gameId, csrf, authorization }) =>
      gameId === ADMIN_V2_FIXTURE_GAME_ID && csrf === ADMIN_V2_FIXTURE_CSRF && !authorization));
    return { viewport, create: true, invalidFieldAndServerFailure: true, draftEditAndRemoval: true, reviewedSnapshot: true, keyboardFocus: true };
  } finally { await close(); }
}

async function verifyChoiceCapabilities(browser, fixture) {
  for (const mode of ["choice-disabled", "saved-auto-mode"]) {
    const before = requestEvidence.length;
    const { page, close } = await createRuntime(browser, fixture, { mode, viewport: { width: 320, height: 568 } });
    try {
      await waitForState(page, "ready");
      await page.locator('[data-contracts-action="edit"]').first().press("Enter");
      const editor = page.locator(".admin-contract-form");
      assert.equal(await editor.getByLabel("Submission format").isVisible(), false);
      if (mode === "saved-auto-mode") await editor.getByText(/Saved completion setting \(Purchase check\)/).waitFor();
      await editor.getByLabel("Title").fill("Retitled through the existing editor");
      await page.getByRole("dialog").getByRole("button", { name: "Save changes", exact: true }).press("Enter");
      await editor.waitFor({ state: "detached" });
      const [write] = requestEvidence.slice(before).filter(({ method }) => method === "PATCH");
      assert.equal(write.body.completionMode, mode === "saved-auto-mode" ? "purchase_check" : "manual_review");
      assert.equal(Object.hasOwn(write.body, "choiceQuestions"), false);
    } finally { await close(); }
  }
  return { missingCapability: true, savedSettingRetained: true };
}

const staticRoot = path.resolve(REPOSITORY_ROOT, process.env.ADMIN_V2_CONTRACTS_STATIC_ROOT || ".");
const fixture = await startAdminV2FixtureServer({ repositoryRoot: staticRoot });
let browser;
try {
  browser = await chromium.launch({ headless: true });

  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    await runCheck(`submission-class-switch-${viewport.width}x${viewport.height}`, () => verifySubmissionClassSwitch(browser, fixture, viewport));
  }

  for (const viewport of VIEWPORTS) {
    await runCheck(`ready-many-${viewport.width}x${viewport.height}`, async () => {
      const runtime = await createRuntime(browser, fixture, { mode: "many", viewport });
      try {
        await waitForState(runtime.page, "ready");
        await runtime.page.getByRole("heading", { level: 1, name: "Contracts Management" }).waitFor({ state: "visible" });
        assert.equal(await runtime.page.locator(".admin-contracts-route__catalog .admin-data-table__row").count(), 3);
        const text = await runtime.page.locator("body").innerText();
        assert.match(text, /한울 지역 공동체/);
        assert.match(text, /Completed Monetary Policy Reflection/);
        await noUuidLeak(runtime.page, `Contracts ${viewport.width}x${viewport.height}`);
        await noOverflow(runtime.page, `Contracts ${viewport.width}x${viewport.height}`);
        await capture(runtime.page, "many", viewport);
        return { viewport: `${viewport.width}x${viewport.height}`, rows: 3 };
      } finally { await runtime.close(); }
    });
  }

  await runCheck("zero-one-search-filter", async () => {
    const empty = await createRuntime(browser, fixture, { mode: "empty" });
    try {
      await waitForState(empty.page, "empty");
      assert.match(await empty.page.locator("body").innerText(), /No contracts yet/i);
      await noUuidLeak(empty.page, "Contracts empty");
    } finally { await empty.close(); }

    const one = await createRuntime(browser, fixture, { mode: "one" });
    try {
      await waitForState(one.page, "ready");
      assert.equal(await one.page.locator(".admin-contracts-route__catalog .admin-data-table__row").count(), 1);
    } finally { await one.close(); }

    const many = await createRuntime(browser, fixture, { mode: "many" });
    try {
      await waitForState(many.page, "ready");
      await many.page.getByLabel("Search contracts").fill("한울");
      assert.equal(await many.page.locator(".admin-contracts-route__catalog .admin-data-table__row").count(), 1);
      await many.page.getByLabel("Search contracts").fill("");
      await many.page.getByLabel("Lifecycle status").selectOption("completed");
      assert.equal(await many.page.locator(".admin-contracts-route__catalog .admin-data-table__row").count(), 1);
      assert.match(await many.page.locator(".admin-contracts-route__catalog").innerText(), /Completed Monetary Policy Reflection/);
    } finally { await many.close(); }
    return { empty: true, one: true, searchFilter: true };
  });

  await runCheck("detail-review-and-mutation-boundary", async () => {
    const runtime = await createRuntime(browser, fixture, { mode: "many" });
    try {
      await waitForState(runtime.page, "ready");
      await runtime.page.locator('.admin-contracts-route__row-actions [data-contracts-action="details"]').first().click();
      const drawer = runtime.page.locator(".admin-contracts-detail-drawer");
      await drawer.getByText("김서연 — International Markets Research Fellowship", { exact: true }).waitFor({ state: "visible" });
      assert.match(await drawer.innerText(), /가격과 생산량 변화를 근거로/);
      await noUuidLeak(runtime.page, "Contracts detail");

      await drawer.getByRole("button", { name: "Approve" }).click();
      const review = runtime.page.getByRole("dialog", { name: "Approve submission", exact: true });
      await assertVisibleReviewFocus(review.getByRole("heading", { name: "Submitted evidence", exact: true }));
      await runtime.page.keyboard.press("Tab");
      await assertVisibleReviewFocus(review.getByRole("textbox", { name: /^Feedback/ }));
      await runtime.page.getByRole("button", { name: "Approve submission" }).click();
      await runtime.page.waitForTimeout(75);

      const write = requestEvidence.find((entry) => entry.pathname.endsWith("/review") && entry.method === "POST");
      assert.ok(write, "Review mutation did not reach the BFF transport");
      assert.equal(write.authorization, "");
      assert.equal(write.csrf, ADMIN_V2_FIXTURE_CSRF);
      assert.equal(write.gameId, ADMIN_V2_FIXTURE_GAME_ID);
      assert.match(write.idempotencyKey, /^admin\.contracts\.review-approve\./);
      assert.deepEqual(Object.keys(write.body).sort(), ["action", "resultPayload"]);
      assert.equal(write.body.action, "approve");
      assert.equal("staffUserId" in write.body, false);
      assert.equal("playerId" in write.body, false);
      await noOverflow(runtime.page, "Contracts detail review");
      return { reviewMutation: true, csrf: true, idempotency: true, noAuthorityFields: true };
    } finally { await runtime.close(); }
  });

  await runCheck("create-validation", async () => {
    const runtime = await createRuntime(browser, fixture, { mode: "many" });
    try {
      await waitForState(runtime.page, "ready");
      await runtime.page.getByRole("button", { name: "Create Contract" }).first().click();
      await runtime.page.getByRole("button", { name: "Create Contract" }).last().click();
      await runtime.page.locator(".admin-field__error").filter({ hasText: "Contract title is required." }).first().waitFor({ state: "visible" });
      assert.equal(requestEvidence.filter((entry) => entry.method === "POST" && entry.pathname.endsWith("/contracts")).length, 0);
      await runtime.page.getByLabel("Title").fill("New Evidence Contract");
      await runtime.page.getByLabel("Objective").fill("Explain the causal mechanism.");
      await runtime.page.getByLabel("Instructions").fill("Submit a concise evidence-based response.");
      await runtime.page.getByLabel("Evidence / submission requirements").fill("Use at least two classroom observations.");
      await runtime.page.getByRole("button", { name: "Create Contract" }).last().click();
      await runtime.page.waitForTimeout(75);
      const create = requestEvidence.find((entry) => entry.method === "POST" && entry.pathname.endsWith("/contracts"));
      assert.ok(create);
      assert.equal(create.csrf, ADMIN_V2_FIXTURE_CSRF);
      assert.match(create.idempotencyKey, /^admin\.contracts\.create\./);
      assert.equal(create.body.title, "New Evidence Contract");
      return { localValidation: true, createMutation: true };
    } finally { await runtime.close(); }
  });

  await runCheck("selected-game-timezone-scheduling", async () => {
    const before = requestEvidence.length;
    const runtime = await createRuntime(browser, fixture, { timeZone: "America/New_York" });
    try {
      await waitForState(runtime.page, "ready");
      await runtime.page.getByRole("button", { name: "Create Contract" }).first().click();
      await runtime.page.getByText("All contract times use America/New_York, the selected game timezone.", { exact: true }).waitFor();
      await runtime.page.getByLabel("Title").fill("New York Scheduled Contract");
      await runtime.page.getByLabel("Objective").fill("Explain the causal mechanism.");
      await runtime.page.getByLabel("Instructions").fill("Use classroom evidence.");
      await runtime.page.getByLabel("Evidence / submission requirements").fill("Submit two observations.");
      await runtime.page.getByLabel("Initial lifecycle state").selectOption("scheduled");
      await runtime.page.getByLabel("Scheduled publish time").fill("2026-11-16T09:00");
      await runtime.page.getByLabel("Due time").fill("2026-11-16T10:00");
      await runtime.page.getByLabel("Expiration time").fill("2026-11-16T11:00");
      await Promise.all([
        runtime.page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.endsWith("/contracts")),
        runtime.page.getByRole("button", { name: "Create Contract" }).last().click(),
      ]);
      const created = requestEvidence.slice(before).find((entry) => entry.method === "POST" && entry.pathname.endsWith("/contracts"));
      assert.ok(created);
      assert.deepEqual([created.body.scheduledAt, created.body.deadlineAt, created.body.expiresAt], ["2026-11-16T14:00:00.000Z", "2026-11-16T15:00:00.000Z", "2026-11-16T16:00:00.000Z"]);
      return { canonicalZone: "America/New_York", noAttendanceFallback: true };
    } finally { await runtime.close(); }
  });

  await runCheck("selected-zone-catalog-and-detail-not-browser-zone", async () => {
    const runtime = await createRuntime(browser, fixture, { timeZone: "America/New_York", browserTimeZone: "Asia/Seoul" });
    try {
      await waitForState(runtime.page, "ready");
      assert.match(await runtime.page.locator(".admin-contracts-route__dates").first().innerText(), /America\/New_York/);
      await runtime.page.locator('[data-contracts-action="details"]').first().click();
      const detail = runtime.page.locator(".admin-contracts-detail-drawer .admin-contracts-detail");
      await detail.waitFor({ state: "visible" });
      assert.match(await detail.locator(".admin-contracts-detail__definitions").innerText(), /America\/New_York/);
      assert.equal((await detail.innerText()).includes("game timezone unavailable"), false);
      return { selectedZone: true, independentBrowserZone: true };
    } finally { await runtime.close(); }
  });

  await runCheck("contracts-only-role-can-create-and-edit-dateless-drafts", async () => {
    const before = requestEvidence.length;
    const runtime = await createRuntime(browser, fixture, { mode: "draft", settingsDenied: true, browserTimeZone: "Asia/Seoul" });
    try {
      await waitForState(runtime.page, "ready");
      await runtime.page.getByRole("button", { name: "Create Contract" }).first().click();
      await runtime.page.getByLabel("Title").fill("Dateless authorized draft");
      await runtime.page.getByLabel("Objective").fill("Explain the mechanism.");
      await runtime.page.getByLabel("Instructions").fill("Use classroom evidence.");
      await runtime.page.getByLabel("Evidence / submission requirements").fill("Submit two observations.");
      assert.equal(await runtime.page.getByLabel("Due time").isDisabled(), true);
      await Promise.all([
        runtime.page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.endsWith("/contracts")),
        runtime.page.getByRole("button", { name: "Create Contract" }).last().click(),
      ]);
      await runtime.page.locator(".admin-contract-form").waitFor({ state: "detached" });
      await runtime.page.locator('[data-contracts-action="edit"]').first().click();
      await runtime.page.getByLabel("Title").fill("Dateless authorized edit");
      await Promise.all([
        runtime.page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname.includes("/contracts/")),
        runtime.page.getByRole("button", { name: "Save changes", exact: true }).click(),
      ]);
      const writes = requestEvidence.slice(before).filter((entry) => ["POST", "PATCH"].includes(entry.method));
      assert.equal(writes.length, 2);
      assert.ok(writes.every(({ body }) => !body.scheduledAt && !body.deadlineAt && !body.expiresAt));
      return { datelessCreate: true, datelessEdit: true, noBroadSettingsGrant: true };
    } finally { await runtime.close(); }
  });

  for (const viewport of [{ width: 1024, height: 540 }, { width: 320, height: 568 }]) {
    await runCheck(`typed-item-requirements-${viewport.width}`, async () => {
      const before = requestEvidence.length;
      const runtime = await createRuntime(browser, fixture, { mode: "item-draft", viewport });
      try {
        const page = runtime.page;
        await waitForState(page, "ready");
        const open = () => page.locator('[data-contracts-action="edit"]').click();
        const form = page.locator(".admin-contract-form");
        const dialog = page.getByRole("dialog", { name: "Edit Regional Supply Chain Resilience Briefing" });
        const save = () => dialog.getByRole("button", { name: "Save changes", exact: true }).click();
        const finish = async () => {
          await Promise.all([
            page.waitForResponse((response) => response.request().method() === "PATCH" && response.url().endsWith(`/contracts/${CONTRACT_ID}`)),
            save(),
          ]);
          await form.waitFor({ state: "detached" });
          await waitForState(page, "ready");
        };
        await open();
        const field = form.getByLabel("Item name", { exact: true });
        const find = async (query) => {
          await field.fill(query);
          await field.press("Enter");
        };
        const original = form.getByLabel("Quantity for Calibration kit");
        await original.waitFor();
        assert.equal(await original.inputValue(), "4");
        await finish();

        await open();
        await find("paused read");
        await form.getByText("We couldn’t load items. Try searching again.", { exact: true }).waitFor();
        await find("absent");
        await form.getByText("No items match that name.", { exact: true }).waitFor();
        await find("sensor");
        await form.getByRole("button", { name: `Add ${SEARCH_ITEM.name}` }).click();
        const quantity = form.getByLabel(`Quantity for ${SEARCH_ITEM.name}`, { exact: true });
        assert.equal(await quantity.evaluate((node) => document.activeElement === node), true);
        await quantity.fill("2.5");
        await save();
        await form.getByText("Enter a positive whole number up to 2,147,483,647.").first().waitFor();
        await quantity.fill("3");
        const title = form.getByLabel("Title");
        await title.fill("Check unavailable item");
        await save();
        await dialog.getByRole("alert").filter({
          hasText: "A listed item is no longer available. Remove it or choose another item for this class.",
        }).last().waitFor();
        assert.equal(await quantity.inputValue(), "3");
        await title.fill("Regional Supply Chain Resilience Briefing");
        await quantity.scrollIntoViewIfNeeded();
        await noOverflow(page, "typed Contract items");
        await noUuidLeak(page, "typed Contract items");
        assert.ok(await dialog.getByRole("heading", { level: 2 }).evaluate((element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        }), "The preceding success notification must leave the new edit dialog title readable");
        await capture(page, "typed-items", viewport);
        await finish();

        await open();
        await original.waitFor();
        await form.getByRole("button", { name: "Remove Calibration kit", exact: true }).click();
        assert.equal(await form.getByLabel("Item name", { exact: true }).evaluate((node) => document.activeElement === node), true);
        await finish();
        const writes = requestEvidence.slice(before).filter(({ method }) => method === "PATCH");
        assert.equal(writes.length, 4);
        assert.equal(Object.hasOwn(writes[0].body, "itemRequirements"), false);
        assert.deepEqual(writes[1].body.itemRequirements, writes[2].body.itemRequirements);
        assert.deepEqual(writes[2].body.itemRequirements, [
          { itemKey: SAVED_ITEM.itemKey, quantity: 4 }, { itemKey: SEARCH_ITEM.itemKey, quantity: 3 },
        ]);
        assert.deepEqual(writes[3].body.itemRequirements, []);
        assert.equal(writes[3].body.completionMode, "manual_review");
        assert.ok(writes.every(({ body }) => body.requirementsPayload.manualText === "Submit a written response with evidence."));
        return { viewport, draftRead: true, validDeclaration: true, explicitClear: true, failedReadRecovery: true, keyboardFocus: true };
      } finally { await runtime.close(); }
    });
  }

  for (const status of ["draft", "scheduled"]) {
    await runCheck(`title-only-edit-preserves-country-audience-${status}`, async () => {
      const before = requestEvidence.length;
      const scheduled = status === "scheduled";
      const runtime = await createRuntime(browser, fixture, {
        mode: `audience-${status}`, timeZone: "America/New_York", browserTimeZone: "Asia/Seoul",
      });
      try {
        const page = runtime.page;
        await waitForState(page, "ready");
        await page.locator('[data-contracts-action="edit"]').click();
        const form = page.locator(".admin-contract-form");
        await form.getByText("All contract times use America/New_York, the selected game timezone.", { exact: true }).first().waitFor();
        const storedCodes = scheduled ? [AUDIENCE_COUNTRIES[0], ...AUDIENCE_COUNTRIES] : AUDIENCE_COUNTRIES;
        assert.equal(await form.getByLabel("Target country codes").inputValue(), storedCodes.join(", "));
        assert.equal(await form.getByLabel("Lifecycle state").inputValue(), status);
        if (scheduled) {
          assert.equal(await form.getByLabel("Scheduled publish time").inputValue(), "2026-11-01T01:30");
          assert.equal(await form.getByLabel("Due time").inputValue(), "2026-11-01T01:42");
          assert.equal(await form.getByLabel("Expiration time").inputValue(), "2026-11-01T01:55");
        }
        const title = `Renamed ${status} country contract`;
        const patchUrl = `${fixture.origin}/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/contracts/${CONTRACT_ID}`;
        await form.getByLabel("Title").fill(title);
        const [response] = await Promise.all([
          page.waitForResponse((candidate) => candidate.request().method() === "PATCH" && candidate.url() === patchUrl),
          page.locator(".admin-contracts-create-dialog").getByRole("button", { name: "Save changes", exact: true }).click(),
        ]);
        assert.equal(response.status(), 200);
        await form.waitFor({ state: "detached" });
        const writes = requestEvidence.slice(before).filter(({ method }) => method !== "GET" && method !== "HEAD");
        assert.equal(writes.length, 1, "title edit must submit one write");
        const [write] = writes;
        assert.equal(write.method, "PATCH");
        assert.equal(write.pathname, new URL(patchUrl).pathname);
        assert.equal(write.gameId, ADMIN_V2_FIXTURE_GAME_ID);
        assert.equal(write.csrf, ADMIN_V2_FIXTURE_CSRF);
        assert.equal(write.authorization, "");
        assert.match(write.idempotencyKey, /^admin\.contracts\.update\./);
        assert.equal(write.body.title, title);
        assert.equal(write.body.status, status);
        assert.equal(write.body.visibility, "targeted");
        assert.deepEqual(write.body.targetingPayload, { allPlayers: false, countryCodes: AUDIENCE_COUNTRIES });
        assert.deepEqual([write.body.scheduledAt, write.body.deadlineAt, write.body.expiresAt],
          scheduled ? [AUDIENCE_PUBLISH_AT, AUDIENCE_DUE_AT, AUDIENCE_EXPIRES_AT] : [undefined, undefined, undefined]);
        return { targetCountryCount: AUDIENCE_COUNTRIES.length, titleOnly: true, storedDatesPreserved: true };
      } finally { await runtime.close(); }
    });
  }

  for (const mode of ["create", "edit"]) {
    await runCheck(`new-overlap-time-blocked-${mode}`, async () => {
      const before = requestEvidence.length;
      const runtime = await createRuntime(browser, fixture, { mode: "draft", timeZone: "America/New_York" });
      try {
        await waitForState(runtime.page, "ready");
        if (mode === "create") {
          await runtime.page.getByRole("button", { name: "Create Contract" }).first().click();
          await runtime.page.getByLabel("Title").fill("Ambiguous schedule");
          await runtime.page.getByLabel("Objective").fill("Explain the mechanism.");
          await runtime.page.getByLabel("Instructions").fill("Use classroom evidence.");
          await runtime.page.getByLabel("Evidence / submission requirements").fill("Submit two observations.");
        } else await runtime.page.locator('[data-contracts-action="edit"]').first().click();
        await runtime.page.getByLabel(mode === "create" ? "Initial lifecycle state" : "Lifecycle state").selectOption("scheduled");
        await runtime.page.getByLabel("Scheduled publish time").fill("2026-11-01T01:30");
        await runtime.page.getByRole("button", { name: mode === "create" ? "Create Contract" : "Save changes", exact: true }).last().click();
        await runtime.page.locator(".admin-field__error").filter({ hasText: "This local time occurs twice" }).first().waitFor({ state: "visible" });
        assert.equal(requestEvidence.slice(before).some((entry) => entry.method !== "GET"), false);
        return { ambiguousTimeRejected: true, mutationAbsent: true };
      } finally { await runtime.close(); }
    });
  }

  for (const timeZone of [null, "invalid/timezone"]) {
    await runCheck(`unconfirmed-timezone-blocks-dated-inputs-${timeZone || "missing"}`, async () => {
      const before = requestEvidence.length;
      const runtime = await createRuntime(browser, fixture, { timeZone });
      try {
        await waitForState(runtime.page, "ready");
        await runtime.page.getByRole("button", { name: "Create Contract" }).first().click();
        const form = runtime.page.locator(".admin-contract-form");
        assert.match(await form.innerText(), /Game timezone could not be confirmed/);
        assert.equal(await runtime.page.getByRole("button", { name: "Create Contract" }).last().isDisabled(), false);
        assert.equal(await runtime.page.getByLabel("Due time").isDisabled(), true);
        assert.equal(await runtime.page.locator('.admin-contract-form option[value="scheduled"]').isDisabled(), true);
        await runtime.page.getByRole("button", { name: "Cancel", exact: true }).click();
        await form.waitFor({ state: "detached" });
        await waitForState(runtime.page, "ready");
        assert.equal(requestEvidence.slice(before).some((entry) => entry.method !== "GET"), false);
        return { readsAvailable: true, datedInputsBlocked: true, datelessSubmissionAvailable: true };
      } finally { await runtime.close(); }
    });
  }

  await runCheck("safe-read-failure", async () => {
    const runtime = await createRuntime(browser, fixture, { failReads: true });
    try {
      await waitForState(runtime.page, "failed");
      const text = await runtime.page.locator("body").innerText();
      assert.match(text, /temporarily unavailable/i);
      assert.equal(text.includes(RAW_DIAGNOSTIC), false);
      await noUuidLeak(runtime.page, "Contracts failed");
      return { safeError: true };
    } finally { await runtime.close(); }
  });

  await runCheck("permission-denial", async () => {
    const requestStart = requestEvidence.length;
    const runtime = await createRuntime(browser, fixture, { permissionDenied: true });
    try {
      const denied = runtime.page.getByText("Contracts access restricted", { exact: true });
      await denied.waitFor({ state: "visible", timeout: 10_000 });
      assert.equal(requestEvidence.slice(requestStart).filter((entry) => entry.pathname.endsWith("/contracts") && entry.method === "GET").length, 0);
      await noUuidLeak(runtime.page, "Contracts permission denial");
      return { deniedBeforeDomainRead: true };
    } finally { await runtime.close(); }
  });
  for (const viewport of VIEWPORTS) {
    for (const detailMode of ["empty", "mixed"]) {
      await runCheck(`submission-detail-${detailMode}-${viewport.width}x${viewport.height}`, async () => {
        const start = requestEvidence.length;
        const runtime = await createRuntime(browser, fixture, { viewport, detailMode, failReview: true });
        try {
          await waitForState(runtime.page, "ready");
          const opener = runtime.page.locator('[data-contracts-action="details"]').first();
          await opener.focus();
          await runtime.page.keyboard.press("Enter");
          const drawer = runtime.page.locator(".admin-contracts-detail-drawer");
          const detail = drawer.locator(".admin-contracts-detail");
          await detail.waitFor({ state: "visible" });
          assert.equal(await drawer.evaluate((node) => node.contains(document.activeElement)), true);
          assert.deepEqual(requestEvidence.slice(start).map(({ method, pathname }) => `${method} ${pathname.split(CONTRACT_ID).at(-1)}`).sort(), [
            `GET /functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/contracts`, "GET /progress", "GET /submissions",
          ].sort());
          const markupSha256 = createHash("sha256").update(await detail.evaluate((node) => node.outerHTML)).digest("hex");
          if (detailMode === "empty") {
            assert.match(await detail.innerText(), /No participant progress yet/);
            assert.equal(await detail.locator("table, button").count(), 0);
          } else {
            const rows = detail.locator(".admin-data-table__row");
            assert.equal(await rows.count(), 16);
            assert.deepEqual(await rows.nth(0).locator("button").allTextContents(), ["Approve", "Revision", "Reject"]);
            assert.deepEqual(await rows.nth(1).locator("button").allTextContents(), ["Issue rewards"]);
            assert.equal(await rows.nth(2).locator("button").count(), 0);
            assert.match(await rows.nth(2).innerText(), /Rewards issued/);
            assert.match(await rows.nth(3).innerText(), /In Progress/);
            assert.equal(await detail.locator("img, script, b").count(), 0);
            assert.match(await rows.first().innerText(), /<img src=x> Participant 1/);
            assert.match(await rows.first().innerText(), /<script>unsafe\(\)<\/script>/);
            assert.match(await rows.first().innerText(), /<b>Review text<\/b>/);
            assert.equal(await detail.locator("caption").textContent(), "Participant progress for Regional Supply Chain Resilience Briefing");
            const revision = rows.first().getByRole("button", { name: "Revision", exact: true });
            await revision.focus();
            await runtime.page.keyboard.press("Enter");
            const dialog = runtime.page.getByRole("dialog", { name: "Request revision", exact: true });
            const feedback = dialog.getByRole("textbox", { name: /^Feedback/ });
            await assertVisibleReviewFocus(dialog.getByRole("heading", { name: "Submitted evidence", exact: true }));
            await runtime.page.keyboard.press("Tab");
            await assertVisibleReviewFocus(feedback);
            const submit = dialog.getByRole("button", { name: "Request revision", exact: true });
            await submit.click();
            await dialog.getByText("Add feedback for this decision.", { exact: true }).waitFor({ state: "visible" });
            assert.equal(requestEvidence.slice(start).filter(({ method }) => method !== "GET").length, 0);
            await feedback.fill("Keep this review after a conflicting response.");
            const response = runtime.page.waitForResponse((r) => r.url().endsWith("/review") && r.status() === 409);
            await submit.evaluate((node) => { node.click(); node.click(); });
            await response;
            await runtime.page.waitForFunction(() => document.querySelector(".admin-contracts-review")?.closest('[role="dialog"]')?.getAttribute("aria-busy") === "false");
            assert.equal(await feedback.inputValue(), "Keep this review after a conflicting response.");
            const writes = requestEvidence.slice(start).filter(({ method }) => method !== "GET");
            assert.equal(writes.length, 1);
            assert.equal(writes[0].body.action, "request_revision");
            assert.equal(writes[0].authorization, "");
            assert.equal(writes[0].csrf, ADMIN_V2_FIXTURE_CSRF);
            assert.equal(writes[0].gameId, ADMIN_V2_FIXTURE_GAME_ID);
            assert.match(writes[0].idempotencyKey, /^admin\.contracts\.review-request_revision\./);
            await runtime.page.keyboard.press("Escape");
            await dialog.waitFor({ state: "detached" });
            assert.equal(await revision.evaluate((node) => node === document.activeElement), true);
          }
          await noUuidLeak(runtime.page, `submission ${detailMode}`);
          await noOverflow(runtime.page, `submission ${detailMode}`);
          assert.equal(requestEvidence.slice(start).filter(({ method }) => method === "GET").length, 3);
          await capture(runtime.page, `detail-${detailMode}`, viewport);
          await runtime.page.keyboard.press("Escape");
          await drawer.waitFor({ state: "hidden" });
          assert.equal(await opener.evaluate((node) => node === document.activeElement), true);
          return { rows: detailMode === "empty" ? 0 : 16, markupSha256, exactReadCount: 3 };
        } finally { await runtime.close(); }
      });
    }
  }

  for (const { width, height, detailMode } of [
    { width: 320, height: 568, detailMode: "long-review" },
    { width: 1024, height: 540, detailMode: "long-review" },
    { width: 320, height: 568, detailMode: "no-evidence" },
  ]) {
    await runCheck(`review-focus-${detailMode}-${width}x${height}`, async () => {
      const start = requestEvidence.length;
      const { page, close } = await createRuntime(browser, fixture, { viewport: { width, height }, detailMode });
      try {
        await waitForState(page, "ready");
        const opener = page.locator('[data-contracts-action="details"]').first();
        await opener.press("Enter");
        const drawer = page.locator(".admin-contracts-detail-drawer");
        const revision = drawer.getByRole("button", { name: "Revision", exact: true }).first();
        const hasEvidence = detailMode === "long-review";
        if (hasEvidence) {
          assert.equal(await drawer.locator(".admin-contracts-detail__evidence small").first().textContent(), `Review: ${LONG_REVIEW_FEEDBACK}`);
        }
        await revision.press("Enter");
        const dialog = page.getByRole("dialog", { name: "Request revision", exact: true });
        const evidence = dialog.getByRole("heading", { name: "Submitted evidence", exact: true });
        await assertVisibleReviewFocus(evidence);
        assert.equal(await dialog.locator(".admin-contracts-review__evidence p").textContent(),
          hasEvidence ? LONG_REVIEW_EVIDENCE : "No submitted evidence");
        await page.keyboard.press("Tab");
        const feedback = dialog.getByRole("textbox", { name: /^Feedback/ });
        await assertVisibleReviewFocus(feedback);
        await page.keyboard.insertText(LONG_REVIEW_FEEDBACK);
        assert.equal(await feedback.inputValue(), LONG_REVIEW_FEEDBACK);
        await noOverflow(page, "Contracts review");
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached" });
        assert.equal(await revision.evaluate((node) => node === document.activeElement), true);
        await page.keyboard.press("Escape");
        await drawer.waitFor({ state: "hidden" });
        assert.equal(await opener.evaluate((node) => node === document.activeElement), true);
        assert.deepEqual(requestEvidence.slice(start).map(({ method }) => method), ["GET", "GET", "GET"]);
        return { viewport: `${width}x${height}`, hasEvidence, keyboardFocus: true, exactReadCount: 3 };
      } finally { await close(); }
    });
  }

  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    await runCheck(`published-item-review-${viewport.width}x${viewport.height}`, async () => {
      const start = requestEvidence.length;
      const names = Promise.withResolvers();
      const { page, close } = await createRuntime(browser, fixture, {
        viewport, mode: "published-item-review", failReview: true, itemLabelGate: names.promise,
      });
      try {
        await waitForState(page, "ready");
        const opener = page.locator('[data-contracts-action="details"]').first();
        await opener.press("Enter");
        const drawer = page.locator(".admin-contracts-detail-drawer");
        await drawer.getByText("Written requirements", { exact: true }).waitFor();
        await drawer.getByText(/attach the calibration notes/).waitFor();
        const inDrawer = drawer.getByRole("region", { name: "Listed items" });
        await inDrawer.getByText("Item names couldn’t be loaded.", { exact: true }).waitFor();
        assert.equal(await inDrawer.getByRole("listitem").count(), 3);
        const revision = drawer.getByRole("button", { name: "Revision", exact: true }).first();
        await revision.press("Enter");
        const dialog = page.getByRole("dialog", { name: "Request revision", exact: true });
        await assertVisibleReviewFocus(dialog.getByRole("heading", { name: "Submitted evidence", exact: true }));
        const submittedEvidence = dialog.locator(".admin-contracts-review__evidence p");
        assert.match(await submittedEvidence.textContent(), /I recorded five readings/);
        assert.ok((await submittedEvidence.textContent()).includes(SUBMITTED_EVIDENCE_LINK));
        assert.equal(await dialog.getByText(/Earlier worksheet/).count(), 0);
        await dialog.getByRole("heading", { name: "Written requirements", exact: true }).waitFor();
        const listed = dialog.getByRole("region", { name: "Listed items" });
        assert.deepEqual(await listed.getByRole("listitem").locator("span").allTextContents(), [
          "Quantity 2", "Quantity 2,147,483,647", "Quantity 7",
        ]);
        const retry = listed.getByRole("button", { name: "Retry item names", exact: true });
        const retried = page.waitForRequest((request) => request.url().includes("/contracts/item-options?"));
        await retry.press("Enter");
        await retried;
        await listed.getByText("Loading item names…", { exact: true }).waitFor();
        const feedback = dialog.getByRole("textbox", { name: /^Feedback/ });
        await feedback.focus();
        await assertVisibleReviewFocus(feedback);
        await feedback.fill("Please clarify how you checked each reading.");
        names.resolve();
        await listed.getByText(SEARCH_ITEM.name, { exact: true }).waitFor();
        await listed.getByText("Unavailable in the class catalog", { exact: true }).waitFor();
        await listed.getByText("Item details unavailable", { exact: true }).waitFor();
        assert.equal(await feedback.inputValue(), "Please clarify how you checked each reading.");
        assert.equal(await feedback.evaluate((node) => node === document.activeElement), true);
        assert.match(await listed.innerText(), /Calibration kit\s+Unavailable in the class catalog\s+Quantity 2,147,483,647/);
        assert.equal(await retry.isVisible(), false);
        assert.doesNotMatch(await dialog.innerText(), /itm_[0-9a-f]{32}|supplied items|reward/i);
        await noUuidLeak(page, "published item review");
        await noOverflow(page, "published item review");
        await listed.getByRole("heading", { name: "Listed items", exact: true }).scrollIntoViewIfNeeded();
        await capture(page, "published-item-review", viewport);
        await listed.getByText("Unavailable in the class catalog", { exact: true }).scrollIntoViewIfNeeded();
        await capture(page, "published-item-unavailable", viewport);
        const submit = dialog.getByRole("button", { name: "Request revision", exact: true });
        await submit.press("Enter");
        const conflict = dialog.getByText("The submission may have changed. Reload it and reread the evidence before recording a decision.", { exact: true });
        await conflict.waitFor();
        assert.equal(await page.locator(".admin-toast").filter({ hasText: "Contract action failed" }).count(), 0);
        assert.equal(await dialog.locator('[data-contracts-action="confirm-request_revision"]').isDisabled(), true);
        assert.equal(await submit.isVisible(), false);
        assert.equal(await feedback.inputValue(), "Please clarify how you checked each reading.");
        const writes = requestEvidence.slice(start).filter(({ method }) => method === "POST");
        assert.equal(writes.length, 1);
        assert.deepEqual(writes[0].body, {
          action: "request_revision",
          resultPayload: { feedback: "Please clarify how you checked each reading." },
          expectedUpdatedAt: REVIEWED_VERSION,
        });
        assert.equal(writes[0].gameId, ADMIN_V2_FIXTURE_GAME_ID);
        const reload = dialog.getByRole("button", { name: "Reload submission", exact: true });
        assert.equal(await reload.evaluate((node) => node === document.activeElement), true);
        for (const control of [conflict, reload]) {
          assert.equal(await control.evaluate((node) => {
            const box = node.getBoundingClientRect();
            return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
          }), true);
        }
        await reload.press("Enter");
        await dialog.getByText("Couldn’t reload the submission. Try again.", { exact: true }).waitFor();
        assert.equal(await feedback.inputValue(), "Please clarify how you checked each reading.");
        assert.equal(await submit.isVisible(), false);
        assert.equal(await reload.evaluate((node) => node === document.activeElement), true);
        await reload.press("Enter");
        await dialog.getByText(/I added the missing calibration result/).waitFor();
        assert.ok((await submittedEvidence.textContent()).includes(SUBMITTED_EVIDENCE_LINK));
        assert.doesNotMatch(await submittedEvidence.textContent(), /I recorded five readings|Same display name/);
        await assertVisibleReviewFocus(dialog.getByRole("heading", { name: "Submitted evidence", exact: true }));
        await page.keyboard.press("Tab");
        await assertVisibleReviewFocus(feedback);
        assert.equal(await feedback.inputValue(), "Please clarify how you checked each reading.");
        assert.equal(requestEvidence.slice(start).filter(({ method }) => method === "POST").length, 1);
        await capture(page, "published-item-reloaded-review", viewport);
        if (viewport.width > 320) {
          await page.keyboard.press("Escape");
          await dialog.waitFor({ state: "detached" });
          const latestRow = drawer.getByRole("row").filter({ hasText: /I added the missing calibration result/ });
          const latestAction = latestRow.getByRole("button", { name: "Revision", exact: true });
          assert.equal(await latestAction.evaluate((node) => node === document.activeElement), true);
          await latestAction.press("Enter");
          await feedback.fill("Please clarify how you checked each reading.");
        }
        const accepted = page.waitForResponse((response) => response.url().endsWith("/review") && response.status() === 200);
        await submit.press("Enter");
        await accepted;
        await dialog.waitFor({ state: "detached" });
        await page.locator(".admin-toast").getByText("Submission reviewed", { exact: true }).waitFor();
        const [initial, confirmed] = requestEvidence.slice(start).filter(({ method }) => method === "POST");
        assert.equal(confirmed.pathname, initial.pathname);
        assert.equal(confirmed.gameId, initial.gameId);
        assert.notEqual(confirmed.idempotencyKey, initial.idempotencyKey);
        assert.deepEqual(confirmed.body, { ...initial.body, expectedUpdatedAt: REVISED_VERSION });
        assert.equal(requestEvidence.slice(start).filter(({ pathname }) => pathname.endsWith("/item-options")).length, 2);
        return { listedItems: 3, scopedLabelReads: 2, activeReviewRetained: true, reloadFailureRetainedFeedback: true,
          exactReviewedVersion: true, staleWriteCount: writes.length, exactNewActionFocus: viewport.width > 320 };
      } finally {
        names.resolve();
        await close();
      }
    });
    await runCheck(`story-explanation-revision-${viewport.width}x${viewport.height}`, async () => {
      const start = requestEvidence.length;
      const { page, close } = await createRuntime(browser, fixture, { viewport, mode: "story-review" });
      try {
        await waitForState(page, "ready");
        const writes = [];
        page.on("request", (request) => {
          if (new URL(request.url()).pathname.startsWith("/functions/v1/web-session-api/proxy/") && request.method() !== "GET") {
            writes.push(request.method());
          }
        });
        const opener = page.locator('[data-contracts-action="details"]').first();
        const drawer = page.getByRole("dialog", { name: "A Question of Priorities", exact: true });
        const revision = drawer.getByRole("button", { name: "Request revised explanation", exact: true });
        await opener.press("Enter");
        await drawer.getByText(STORY_REASONING, { exact: true }).waitFor();
        const recordedChoice = drawer.getByText(RECORDED_CHOICE, { exact: true });
        await recordedChoice.scrollIntoViewIfNeeded();
        await drawer.getByText(STORY_PRESENTATION.question, { exact: true }).waitFor();
        assert.equal(await drawer.getByText(STORY_PRESENTATION.sceneTitle, { exact: true }).isVisible(), true);
        assert.equal(await drawer.getByText("Story outcome is unavailable here.", { exact: true }).isVisible(), true);
        const evidenceWidth = await drawer.locator('.admin-data-table__cell[data-column="evidence"]').evaluate((cell) => ({
          cell: cell.clientWidth, content: cell.querySelector(".admin-contracts-story-choice").clientWidth,
        }));
        if (viewport.width === 320) assert.ok(evidenceWidth.content >= evidenceWidth.cell - 1, "Recorded Story context should use the full evidence width");
        assert.doesNotMatch(await drawer.innerText(), /No submitted evidence|multilateral|Decision recorded|stp_/);
        assert.equal(await drawer.getByText(UNSELECTED_CHOICE, { exact: true }).count(), 0);
        assert.equal(await drawer.getByText(CURRENT_AUTHOR_LABEL, { exact: true }).count(), 0);
        await capture(page, "recorded-story-choice", viewport);
        await revision.press("Enter");
        const dialog = page.getByRole("dialog", { name: "Request revised explanation", exact: true });
        await assertVisibleReviewFocus(dialog.getByRole("heading", { name: "Submitted reasoning", exact: true }));
        assert.equal(await dialog.getByText(RECORDED_CHOICE, { exact: true }).isVisible(), true);
        assert.equal(await dialog.getByText(STORY_REASONING, { exact: true }).isVisible(), true);
        const description = dialog.locator(".admin-dialog__description");
        assert.match(await description.textContent(), /The original choice and any recorded effects stay in place\./);
        assert.equal(await dialog.getAttribute("aria-describedby"), await description.getAttribute("id"));
        assert.equal(await description.evaluate((node) => {
          const { top, bottom } = node.getBoundingClientRect();
          return top >= 0 && bottom <= innerHeight;
        }), true);
        await capture(page, "story-explanation-terms", viewport);
        const feedback = dialog.getByRole("textbox", { name: /^Feedback/ });
        await page.keyboard.press("Tab");
        await assertVisibleReviewFocus(feedback);
        await feedback.fill(STORY_FEEDBACK);
        assert.deepEqual(writes, []);
        await noOverflow(page, "Story explanation review");
        await capture(page, "story-explanation", viewport);
        await dialog.getByRole("button", { name: "Request revised explanation", exact: true }).press("Enter");
        await dialog.waitFor({ state: "detached" });
        await page.locator(".admin-contracts-route__progress").getByText("0 submitted", { exact: true }).waitFor();
        await waitForState(page, "ready");
        await opener.press("Enter");
        await drawer.getByText(`Review: ${STORY_FEEDBACK}`, { exact: true }).waitFor();
        assert.equal(await drawer.getByText(STORY_REASONING, { exact: true }).isVisible(), true);
        assert.equal(await recordedChoice.isVisible(), true);
        assert.equal(await drawer.getByText("In Progress", { exact: true }).first().isVisible(), true);
        assert.equal(await revision.count(), 0);
        assert.equal(await drawer.getByRole("button", { name: "Issue rewards", exact: true }).count(), 0);
        const [command] = requestEvidence.slice(start).filter(({ method }) => method !== "GET");
        assert.ok(command.pathname.endsWith(`/games/${ADMIN_V2_FIXTURE_GAME_ID}/contracts/${CONTRACT_ID}/progress/${PROGRESS_ID}/review`));
        assert.equal(command.gameId, ADMIN_V2_FIXTURE_GAME_ID);
        assert.equal(command.authorization, "");
        assert.equal(command.csrf, ADMIN_V2_FIXTURE_CSRF);
        assert.match(command.idempotencyKey, /^admin\.contracts\.review-request_revision\./);
        assert.deepEqual(writes, ["POST"]);
        await noUuidLeak(page, "Story explanation review");
        return { viewport, writes, scopedReview: true, feedbackReadBack: true, retainedHistoricalChoice: true, retainedReasoning: true, evidenceWidth };
      } finally { await close(); }
    });

    await runCheck(`story-snapshot-unavailable-${viewport.width}x${viewport.height}`, async () => {
      const start = requestEvidence.length;
      const { page, close } = await createRuntime(browser, fixture, { viewport, mode: "story-review", detailMode: "story-snapshot-unavailable" });
      try {
        await waitForState(page, "ready");
        const opener = page.locator('[data-contracts-action="details"]').first();
        await opener.press("Enter");
        const drawer = page.getByRole("dialog", { name: "A Question of Priorities", exact: true });
        const unavailable = drawer.getByText(STORY_TEMPORARILY_UNAVAILABLE, { exact: true });
        await unavailable.scrollIntoViewIfNeeded();
        await drawer.getByText(STORY_REASONING, { exact: true }).waitFor();
        assert.equal(await drawer.getByText(STORY_LEGACY_CHOICE, { exact: true }).count(), 0);
        assert.equal(await drawer.getByText(RECORDED_CHOICE, { exact: true }).count(), 0);
        await capture(page, "story-snapshot-unavailable", viewport);
        await drawer.getByRole("button", { name: "Request revised explanation", exact: true }).press("Enter");
        const dialog = page.getByRole("dialog", { name: "Request revised explanation", exact: true });
        await assertVisibleReviewFocus(dialog.getByRole("heading", { name: "Submitted reasoning", exact: true }));
        await dialog.getByText(STORY_TEMPORARILY_UNAVAILABLE, { exact: true }).waitFor();
        await page.keyboard.press("Tab");
        const feedback = dialog.getByRole("textbox", { name: /^Feedback/ });
        await assertVisibleReviewFocus(feedback);
        await feedback.fill(STORY_FEEDBACK);
        assert.equal(requestEvidence.slice(start).filter(({ method }) => method !== "GET").length, 0);
        await dialog.getByRole("button", { name: "Request revised explanation", exact: true }).press("Enter");
        await dialog.waitFor({ state: "detached" });
        await page.locator(".admin-contracts-route__progress").getByText("0 submitted", { exact: true }).waitFor();
        await waitForState(page, "ready");
        await opener.press("Enter");
        await drawer.getByText(`Review: ${STORY_FEEDBACK}`, { exact: true }).waitFor();
        assert.equal(await unavailable.isVisible(), true);
        assert.equal(await drawer.getByText(STORY_REASONING, { exact: true }).isVisible(), true);
        const writes = requestEvidence.slice(start).filter(({ method }) => method !== "GET");
        assert.equal(writes.length, 1);
        assert.equal(writes[0].gameId, ADMIN_V2_FIXTURE_GAME_ID);
        assert.deepEqual(writes[0].body, { action: "request_revision", resultPayload: { feedback: STORY_FEEDBACK } });
        await noOverflow(page, "Story snapshot unavailable");
        await noUuidLeak(page, "Story snapshot unavailable");
        return { viewport, temporaryUnavailable: true, legacyCopyHidden: true, feedbackReadBack: true, writes: writes.length };
      } finally { await close(); }
    });
  }

  await runCheck("submission-game-remount-rejects-late-detail", async () => {
    const runtime = await createRuntime(browser, fixture);
    try {
      await waitForState(runtime.page, "ready");
      const observed = await runtime.page.evaluate(async ({ firstGame, row, detail }) => {
        const { createContractsController } = await import("/admin/v2/src/routes/contracts/ContractsController.js");
        const secondGame = "10000000-0000-4000-8000-000000000002";
        const requests = [];
        let finishOld;
        let mutations = 0;
        const oldRead = new Promise((resolve) => { finishOld = resolve; });
        const make = (gameId) => {
          const api = Object.fromEntries(["createContract", "updateContract", "publishContract", "archiveContract", "duplicateContract", "reviewProgress", "issueRewards"].map((name) => [name, () => { mutations += 1; throw new Error("Unexpected mutation"); }]));
          api.readContracts = async ({ gameId: selected }) => { requests.push(["list", selected]); return { data: { contracts: [row] } }; };
          api.readContractDetail = async ({ gameId: selected }) => { requests.push(["detail", selected]); return selected === firstGame ? oldRead : detail; };
          return createContractsController({ api, selectedGameId: gameId, hasPermission: () => true });
        };
        const oldController = make(firstGame);
        await oldController.load();
        const oldView = oldController.render();
        document.body.append(oldView.element);
        oldView.element.querySelector('[data-contracts-action="details"]').click();
        oldController.destroy(); oldView.element.remove();
        const current = make(secondGame);
        await current.load();
        const view = current.render(); document.body.append(view.element);
        view.element.querySelector('[data-contracts-action="details"]').click();
        await new Promise((resolve) => setTimeout(resolve, 0));
        const stale = structuredClone(detail);
        stale.submissions.data.submissions[0].displayName = "Obsolete game participant";
        finishOld(stale);
        await new Promise((resolve) => setTimeout(resolve, 0));
        const visible = document.querySelector('.admin-contracts-detail-drawer:not([hidden])').textContent;
        current.destroy(); view.element.remove();
        return { requests, mutations, staleVisible: visible.includes("Obsolete game participant"), currentVisible: visible.includes("김서연"), drawersAfterDestroy: document.querySelectorAll(".admin-contracts-detail-drawer").length, secondGame };
      }, { firstGame: ADMIN_V2_FIXTURE_GAME_ID, row: contractRecord(), detail: { progress: progressResponse(), submissions: submissionsResponse() } });
      assert.deepEqual(observed.requests, [["list", ADMIN_V2_FIXTURE_GAME_ID], ["detail", ADMIN_V2_FIXTURE_GAME_ID], ["list", observed.secondGame], ["detail", observed.secondGame]]);
      assert.equal(observed.mutations, 0);
      assert.equal(observed.staleVisible, false);
      assert.equal(observed.currentVisible, true);
      assert.equal(observed.drawersAfterDestroy, 0);
      return { selectedGameBinding: true, lateDetailIgnored: true, cleanup: true };
    } finally { await runtime.close(); }
  });
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    await runCheck(`typed-item-reward-${viewport.width}x${viewport.height}`, () => verifyRewardItemAuthoring(browser, fixture, viewport));
  }
  await runCheck("typed-item-reward-class-switch", () => verifyRewardPickerClassSwitch(browser, fixture));
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    await runCheck(`choice-authoring-${viewport.width}x${viewport.height}`, () => verifyChoiceAuthoring(browser, fixture, viewport));
  }
  await runCheck("choice-authoring-supported-capability", () => verifyChoiceCapabilities(browser, fixture));
} finally {
  await browser?.close();
  await fixture.close();
}

const failed = checks.filter((check) => check.status === "failed");
const result = {
  route: "contracts",
  staticRoot: path.relative(REPOSITORY_ROOT, staticRoot) || ".",
  baseSha: "b7827211f0ff15b8a963219a63738180b33a1b3d",
  generatedAt: new Date().toISOString(),
  viewports: VIEWPORTS.map(({ width, height }) => `${width}x${height}`),
  checks,
  screenshots,
  requestEvidence: requestEvidence.map((entry) => ({
    method: entry.method,
    pathname: entry.pathname.replace(PRIVATE_UUID_PATTERN, ":resource"),
    hasAuthorization: Boolean(entry.authorization),
    hasCsrf: Boolean(entry.csrf),
    hasIdempotencyKey: Boolean(entry.idempotencyKey),
    gameScoped: entry.gameId === ADMIN_V2_FIXTURE_GAME_ID,
  })),
  status: failed.length === 0 ? "passed" : "failed",
};
writeFileSync(RESULT_PATH, `${JSON.stringify(result, null, 2)}\n`);

if (failed.length) {
  throw new Error(`Admin v2 Contracts browser smoke failed:\n${failed.map((entry) => `${entry.name}: ${entry.failure}`).join("\n\n")}`);
}

process.stdout.write(`Admin v2 Contracts browser smoke passed: ${checks.length} checks, ${screenshots.length} screenshots.\n`);
