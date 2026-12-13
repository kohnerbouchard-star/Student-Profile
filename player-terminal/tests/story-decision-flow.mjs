import assert from "node:assert/strict";

import { resolvePlayerBackendRequest } from "../src/api/backend-routes.js";
import { normalizeWritePayload } from "../src/api/payload-normalizer.js";
import { normalizePlayerContracts } from "../src/features/contracts/contract-read-model.js";
import { confirmsStoryDecision, readRecordedStoryDecision, storyDecisionRejection } from "../src/features/contracts/story-decision-result.js";
import { resolveContractInteraction } from "../src/features/contracts/contract-interaction-v2.js";
import { renderContractsPage } from "../src/pages/contracts-page.js";
import { previewData } from "../src/data/preview-data.js";
import { storyContractKey as CONTRACT_KEY, originalStoryPresentation, changedStoryPresentation } from "./fixtures/story-presentation.mjs";

const GAME_SESSION_ID = "00000000-0000-4000-8000-000000000001";
const INTERNAL_CONTRACT_ID = "00000000-0000-4000-8000-000000000101";
const PLAYER_ID = "00000000-0000-4000-8000-000000000021";
const rationale = "Shared governance is slower, but it gives every participating institution a documented correction path when incentives diverge.";

const contract = {
  contractId: INTERNAL_CONTRACT_ID,
  gameSessionId: GAME_SESSION_ID,
  contractKey: CONTRACT_KEY,
  sourceType: "story",
  title: "Compare Meridian Financing and Governance",
  description: "Compare the four competing Meridian models.",
  instructions: "Choose a recommendation and defend the tradeoff.",
  category: "policy_analysis",
  status: "active",
  visibility: "public",
  targetingPayload: { allPlayers: true },
  requirementsPayload: { manualText: "Compare the four models and defend a recommendation." },
  rewardPayload: { cash: { amount: 300 } },
  completionMode: "manual_review",
  publishedAt: "2026-08-17T00:00:00.000Z",
  deadlineAt: null,
  expiresAt: null,
  metadata: { issuer: "Meridian Forum" },
  storyPresentation: originalStoryPresentation,
};

const interaction = resolveContractInteraction(contract);
assert.equal(interaction.type, "story_decision");
assert.deepEqual(interaction.presentation, originalStoryPresentation);
const { presentationVersion } = originalStoryPresentation;
for (const storyPresentation of [
  null, {},
  { ...originalStoryPresentation, decisionKey: "Invalid Decision Key" },
  { ...originalStoryPresentation, presentationVersion: presentationVersion.toUpperCase() },
  { ...originalStoryPresentation, options: [originalStoryPresentation.options[0], originalStoryPresentation.options[0]] },
  { ...originalStoryPresentation, options: originalStoryPresentation.options.map(option => ({ ...option, detail: "" })) },
  { ...originalStoryPresentation, question: `Internal contract ${INTERNAL_CONTRACT_ID}` },
]) {
  assert.deepEqual(resolveContractInteraction({ ...contract, storyPresentation }), { type: "story_decision", presentation: null });
}
assert.equal(resolveContractInteraction({ ...contract, contractKey: "other-contract" }).type, "written");

const normalized = normalizeWritePayload("contractSubmit", {
  storyOption: "multilateral",
  storyRationale: rationale,
  storyPresentationVersion: presentationVersion,
  gameSessionId: GAME_SESSION_ID,
  playerId: PLAYER_ID,
  contractId: INTERNAL_CONTRACT_ID
});
assert.deepEqual(normalized, {
  evidencePayload: {
    storyDecision: {
      optionKey: "multilateral",
      rationale,
      presentationVersion,
    }
  }
});
assert.throws(
  () => normalizeWritePayload("contractSubmit", { storyOption: "multilateral", storyRationale: "Too short" }),
  /storyRationale/i
);
for (const invalid of [null, "", " " + presentationVersion, presentationVersion + "\n", presentationVersion.toUpperCase()]) {
  assert.throws(() => normalizeWritePayload("contractSubmit", {
    storyOption: "multilateral", storyRationale: rationale, storyPresentationVersion: invalid,
  }), /storyPresentationVersion/i);
}

const resolved = resolvePlayerBackendRequest({
  endpointKey: "contractSubmit",
  method: "POST",
  path: `/contracts/${CONTRACT_KEY}/submissions`,
  params: { contractId: CONTRACT_KEY },
  payload: normalized,
  session: { playerSessionToken: "token", gameSessionId: GAME_SESSION_ID }
});
assert.equal(resolved.path, `/players/me/contracts/${CONTRACT_KEY}/submit`);
assert.deepEqual(resolved.payload, normalized, "Story evidence must not be double-wrapped by the Player backend adapter.");

const response = {
  ok: true,
  contracts: [{ ...contract, storyPresentation: changedStoryPresentation }],
  progress: [{
    progressId: "00000000-0000-4000-8000-000000000201",
    gameSessionId: GAME_SESSION_ID,
    contractId: INTERNAL_CONTRACT_ID,
    playerId: PLAYER_ID,
    contractKey: CONTRACT_KEY,
    status: "submitted",
    evidencePayload: normalized.evidencePayload,
    recordedStoryPresentation: originalStoryPresentation,
    resultPayload: {},
    submittedAt: "2026-08-17T01:00:00.000Z",
    completedAt: null,
    rewardIssuedAt: null,
    createdAt: "2026-08-17T00:30:00.000Z",
    updatedAt: "2026-08-17T01:00:00.000Z"
  }]
};
const model = normalizePlayerContracts(response, { now: Date.parse("2026-08-17T02:00:00.000Z") });
const item = model.items[0];
assert.equal(item.status, "Submitted");
assert.deepEqual(item.submission.storyDecision, { optionKey: "multilateral", rationale });
assert.deepEqual(item.submission.recordedStoryPresentation, originalStoryPresentation);
assert.equal(item.submission.versionlessStoryDecision, false);
const currentResponse = normalized.evidencePayload.storyDecision;
const recordedAt = response.progress[0].submittedAt;
const freshModel = (updates) => normalizePlayerContracts({
  ...response, progress: [{ ...response.progress[0], ...updates }],
}, { now: Date.parse("2026-08-17T02:00:00.000Z") });
assert.equal(item.submission.recordedAt, recordedAt);
assert.equal(confirmsStoryDecision({ ok: true, progress: response.progress[0] }, CONTRACT_KEY, currentResponse), true);
for (const progress of [
  {},
  { ...response.progress[0], contractKey: "another-contract" },
  { ...response.progress[0], submittedAt: "not-an-instant" },
  { ...response.progress[0], status: "accepted" },
  { ...response.progress[0], recordedStoryPresentation: undefined },
  { ...response.progress[0], recordedStoryPresentation: changedStoryPresentation },
  { ...response.progress[0], evidencePayload: { storyDecision: { ...currentResponse, rationale: "Another explanation" } } },
]) {
  assert.equal(confirmsStoryDecision({ ok: true, progress }, CONTRACT_KEY, currentResponse), false);
}
const initial = { contractId: CONTRACT_KEY, response: currentResponse, revision: false };
const revision = { ...initial, previousRecordedAt: recordedAt, revision: true };
assert.equal(readRecordedStoryDecision(model, initial), "confirmed");
const storyContractRef = `scl_${"a".repeat(64)}`;
const exactChoice = normalizeWritePayload("contractSubmit", {
  storyOption: "multilateral", storyRationale: rationale, storyPresentationVersion: presentationVersion, storyContractRef,
});
assert.deepEqual(exactChoice, { ...normalized, storyContractRef });
assert.deepEqual(resolvePlayerBackendRequest({
  endpointKey: "contractSubmit", method: "POST", path: `/contracts/${CONTRACT_KEY}/submissions`,
  params: { contractId: CONTRACT_KEY }, payload: exactChoice,
  session: { playerSessionToken: "token", gameSessionId: GAME_SESSION_ID },
}).payload, exactChoice);
for (const invalid of [null, "", INTERNAL_CONTRACT_ID, storyContractRef + "\n", storyContractRef.toUpperCase()]) {
  assert.throws(() => normalizeWritePayload("contractSubmit", {
    storyOption: "multilateral", storyRationale: rationale, storyContractRef: invalid,
  }), /storyContractRef/i);
}
const exactReceipt = { ok: true, progress: response.progress[0], contract: { storyContractRef } };
assert.equal(confirmsStoryDecision(exactReceipt, CONTRACT_KEY, currentResponse, storyContractRef), true);
assert.equal(confirmsStoryDecision(exactReceipt, CONTRACT_KEY, currentResponse, `scl_${"b".repeat(64)}`), false);
assert.equal(confirmsStoryDecision({ ...exactReceipt, contract: {} }, CONTRACT_KEY, currentResponse, storyContractRef), false);
const exactModel = { ...model, items: [{ ...item, storyContractRef }] };
assert.equal(readRecordedStoryDecision(exactModel, { ...initial, storyContractRef }), "confirmed");
assert.equal(readRecordedStoryDecision(exactModel, { ...initial, storyContractRef: `scl_${"b".repeat(64)}` }), "");
assert.equal(readRecordedStoryDecision({ ...exactModel, items: [exactModel.items[0], exactModel.items[0]] }, {
  ...initial, storyContractRef,
}), "");
assert.equal(readRecordedStoryDecision(freshModel({ recordedStoryPresentation: undefined }), initial), "");
assert.equal(readRecordedStoryDecision(freshModel({ recordedStoryPresentation: changedStoryPresentation }), initial), "different");
assert.equal(readRecordedStoryDecision(model, revision), "", "An old record with the same wording is not revision confirmation.");
assert.equal(readRecordedStoryDecision(model, { ...revision, previousRecordedAt: null }), "");
assert.equal(readRecordedStoryDecision(freshModel({ submittedAt: "2026-08-17T01:00:01.000Z" }), revision), "confirmed");
assert.equal(readRecordedStoryDecision(freshModel({
  submittedAt: "2026-08-17T01:00:01.000Z",
  evidencePayload: { storyDecision: { optionKey: "multilateral", rationale: "This authoritatively recorded explanation is different." } },
}), revision), "different");
assert.match(storyDecisionRejection({ status: 409, code: "contract_progress_locked" }), /no longer be changed/);
assert.equal(storyDecisionRejection({ status: 504, code: "contract_progress_locked" }), "");
assert.equal(storyDecisionRejection({ status: 400, code: "unrecognized_error" }), "");
assert.ok(!JSON.stringify(item).includes(GAME_SESSION_ID));
assert.ok(!JSON.stringify(item).includes(INTERNAL_CONTRACT_ID));
assert.ok(!JSON.stringify(item).includes(PLAYER_ID));

const data = structuredClone(previewData);
data.contracts = model;
const html = renderContractsPage(data, { contractTab: "Submitted", contractId: CONTRACT_KEY });
assert.ok(html.includes("Decision committed"));
assert.ok(html.includes("Multilateral governance"));
assert.ok(html.includes(originalStoryPresentation.question));
assert.ok(!html.includes("Independent regional councils"));
assert.ok(html.includes("Shared governance is slower"));
assert.ok(!html.includes(GAME_SESSION_ID));
assert.ok(!html.includes(INTERNAL_CONTRACT_ID));
assert.ok(!html.includes(PLAYER_ID));
const linkedTarget = { contractKey: CONTRACT_KEY, storyContractRef };
const renderLinked = (contracts, storyChoiceTarget = linkedTarget) => renderContractsPage({ ...data, contracts }, {
  contractTab: "Active", storyChoiceTarget,
});
assert.match(renderLinked(exactModel), /data-player-contract-tab="Submitted" aria-pressed="true"/);
assert.match(renderLinked(exactModel), /Decision committed/);
assert.doesNotMatch(renderLinked(exactModel), /Save choice|no longer pending/);
assert.match(renderLinked(model), /This linked Story choice is no longer available/);
assert.doesNotMatch(renderLinked(model), /Decision committed|Save choice/);

const revisionStatus = { status: "in_progress" };
const revisionItem = freshModel(revisionStatus).items[0];
assert.equal(revisionItem.status, "Revision Required");
assert.equal(revisionItem.backendStatus, "in_progress");
assert.equal(freshModel({ ...revisionStatus, submittedAt: null }).items[0].status, "Active");
assert.equal(freshModel({ ...revisionStatus, evidencePayload: {} }).items[0].status, "Active");
assert.equal(normalizePlayerContracts({
  contracts: [{ ...contract, contractKey: "ordinary-contract" }],
  progress: [{ ...response.progress[0], ...revisionStatus, contractKey: "ordinary-contract" }],
}).items[0].status, "Active");
const renderRevision = (progress) => renderContractsPage({ ...data, contracts: freshModel(progress) }, { contractTab: "Revision Required" });
assert.match(renderRevision(revisionStatus), /Multilateral governance/);
assert.doesNotMatch(renderRevision(revisionStatus), /Independent regional councils|Finance &amp; investment/);
const olderRecord = { ...response.progress[0], ...revisionStatus, evidencePayload: { storyDecision: { optionKey: "multilateral", rationale } } };
delete olderRecord.recordedStoryPresentation;
const olderContracts = normalizePlayerContracts({ ...response, progress: [olderRecord] });
const older = renderContractsPage({ ...data, contracts: olderContracts }, { contractTab: "Revision Required" });
assert.match(older, /Original choice wording unavailable/);
assert.match(older, /Send revised explanation/);
assert.doesNotMatch(older, /Multilateral governance|Independent regional councils/);
for (const incomplete of [
  { recordedStoryPresentation: {} },
  { recordedStoryPresentation: null },
  { evidencePayload: { storyDecision: { optionKey: "multilateral", rationale, presentationVersion: "invalid" } } },
]) {
  const progress = { ...revisionStatus, ...incomplete };
  assert.equal(freshModel(progress).items[0].submission.storyDecisionRevisionSupported, false);
  assert.match(renderRevision(progress), /We couldn’t verify the saved choice for this revision/);
}

console.log("Story decision flow passed: semantic choice, rationale, backend payload, confirmed and unconfirmed recovery, revision chronology, and UUID privacy are valid.");
