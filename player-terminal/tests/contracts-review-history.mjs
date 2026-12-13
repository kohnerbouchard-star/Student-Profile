import assert from "node:assert/strict";
import { renderContractsPage } from "../src/pages/contracts-page.js";
import { normalizePlayerContracts, readExpiredReceiptPage } from "../src/features/contracts/contract-read-model.js";
import { mergeTerminalRead } from "../src/api/read-model.js";
import { PlayerApi } from "../src/api/player-api.js";
import { createStudentProfileApiCall } from "../src/integrations/student-profile-api-call.js";

const render = (status, evidencePayload, metadata = {}, extra = {}, contractKey = "review-example", rewardPayload) => {
  const contracts = normalizePlayerContracts({
    contracts: [{ contractKey, title: "Reviewed mission", metadata, rewardPayload }],
    progress: [{ contractKey, status, evidencePayload,
      submittedAt: "2026-11-17T12:00:00Z", resultPayload: { feedback: "Review guidance" }, ...extra }]
  });
  return renderContractsPage({ contracts, session: { currencyCode: "ECO" } }, {});
};
for (const status of ["approved", "rejected", "failed", "completed"]) {
  const html = render(status, { note: "Recorded explanation", submissionUrl: "https://example.test/evidence" });
  assert.match(html, /RECORDED SUBMISSION/);
  assert.match(html, /Recorded explanation/);
  assert.match(html, /https:\/\/example.test\/evidence/);
  assert.match(html, /latest recorded response, not a history of every revision/);
  assert.match(html, /Review guidance/);
  assert.doesNotMatch(html, /data-player-form="contract-submit"|data-player-contract-accept=/);
  assert.equal(html, render(status, { note: "Recorded explanation", submissionUrl: "https://example.test/evidence" }), "Repeated reads must not duplicate history or mutate the read model");
}
const quiz = { materials: [{ type: "quiz", questions: [{ questionKey: "q1", prompt: "Which policy?", options: [{ optionKey: "a", label: "Chosen policy" }, { optionKey: "b", label: "Other policy" }] }] }] };
for (const status of ["approved", "rejected", "completed"]) {
  const html = render(status, { answers: [{ questionKey: "q1", optionKey: "a" }] }, quiz);
  assert.match(html, /SUBMITTED ANSWERS/); assert.match(html, /Chosen policy/);
}
const escaped = render("completed", { note: '<img src=x onerror="bad()">', submissionUrl: 'javascript:alert("bad")' });
assert.doesNotMatch(escaped, /<img src=x|href="javascript:/);
assert.match(escaped, /&lt;img/);
assert.match(render("approved", {}, {}, { submittedAt: null }), /No submission content is available/);
assert.doesNotMatch(render("active", {}), /RECORDED SUBMISSION/);
assert.doesNotMatch(render("revision_requested", {}), /RECORDED SUBMISSION/);
assert.match(render("revision_requested", {}), /data-player-form="contract-submit"/);
assert.match(render("approved", {}, {}, {}, "review-example", { cash: { amount: 50 } }), /Awaiting confirmation/);
assert.match(render("approved", {}), /Reward status is not available/);

for (const status of ["approved", "rejected", "completed"]) {
  const html = render(status, { storyDecision: { optionKey: "multilateral", rationale: "My recorded Story rationale" } }, {}, {}, "contract.meridian.compare-financing-governance.v1");
  assert.match(html, /COMMITTED STORY DECISION/);
  assert.match(html, /Original choice wording unavailable/);
  assert.doesNotMatch(html, /Multilateral governance/);
  assert.match(html, /My recorded Story rationale/);
  assert.doesNotMatch(html, /name="storyOption"|Commit decision|Resubmit explanation/);
}
// A different server response replaces the current record; no stale prior response is retained.
assert.match(render("rejected", { note: "First response" }), /First response/);
const refreshed = render("completed", { note: "Revised response" });
assert.match(refreshed, /Revised response/); assert.doesNotMatch(refreshed, /First response/);

const frozenContracts = normalizePlayerContracts({ contracts: [{ contractKey: "immutable", title: "Recorded" }], progress: [{ contractKey: "immutable", status: "completed", evidencePayload: { note: "Do not change" } }] });
const freeze = (value) => { if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
const frozenData = freeze({ contracts: frozenContracts, session: { currencyCode: "ECO" } });
const before = JSON.stringify(frozenData);
const firstRender = renderContractsPage(frozenData, {});
assert.equal(renderContractsPage(frozenData, {}), firstRender);
assert.equal(JSON.stringify(frozenData), before);

const expired = {
  contractKey: "completed-workshop",
  title: "Completed workshop",
  status: "completed",
  expiresAt: "2026-12-12T01:10:00.000001+09:00",
  submittedAt: "2026-12-12T01:00:00.000002+09:00",
  completedAt: "2026-12-12T01:11:00.000003+09:00",
  evidencePayload: { note: "Class observations\n<first sample>", submissionUrl: "https://example.test/worksheet" },
  resultPayload: { feedback: "정확한 관찰 · Approved after review." },
};
const available = { availability: "available", receipts: [expired] };
const renderCompleted = (contracts) => renderContractsPage({ contracts, session: { currencyCode: "ECO" } }, {
  contractId: expired.contractKey, contractTab: "Completed"
});
const historical = normalizePlayerContracts({ contracts: [], progress: [], expiredWrittenReceipts: available });
assert.equal(historical.items[0].status, "Completed");
assert.equal(historical.items[0].eligible, false);
assert.equal(historical.itemReferenceCoverage, true);
const historicalHtml = renderCompleted(historical);
for (const instant of [expired.submittedAt, expired.completedAt, expired.expiresAt]) {
  assert.ok(historicalHtml.includes(`datetime="${instant}"`));
}
assert.match(historicalHtml, /Class observations<br>&lt;first sample&gt;/);
assert.match(historicalHtml, /Approved after review\./);
assert.match(historicalHtml, /https:\/\/example\.test\/worksheet/);
assert.doesNotMatch(historicalHtml, /data-player-contract-accept|data-player-form="contract-submit"|LISTED CASH REWARD/);
assert.deepEqual(mergeTerminalRead({}, "contracts", { expiredWrittenReceipts: available }).contracts.items, historical.items);

const current = normalizePlayerContracts({
  contracts: [{ contractKey: expired.contractKey, title: "Current copy" }],
  expiredWrittenReceipts: available,
});
assert.equal(current.items.length, 1);
assert.equal(current.items[0].title, "Current copy");
assert.equal(current.items[0].receiptOnly, undefined);

const completedWith = (expiredWrittenReceipts) => renderCompleted(normalizePlayerContracts({
  contracts: [], progress: [], expiredWrittenReceipts
}));
assert.match(completedWith({ availability: "available", receipts: [] }), /No completed contracts yet/);
const incomplete = completedWith({ availability: "available", receipts: [], moreAvailable: true });
assert.match(incomplete, /Some older completed receipts may be missing/);
assert.doesNotMatch(incomplete, /No completed contracts yet|0 records/);
for (const payload of [
  { availability: "unavailable", receipts: [] },
  { availability: "available", receipts: [{ ...expired, status: "in_progress" }] },
  { availability: "available", receipts: [expired, expired] },
]) {
  const unavailable = completedWith(payload);
  assert.match(unavailable, /Couldn’t load completed receipts from expired Contracts/);
  assert.match(unavailable, /data-player-action="retry-route"/);
  assert.doesNotMatch(unavailable, /No completed contracts yet|0 records|Completed workshop/);
}

const cursor = `pcr_${"A".repeat(170)}`;
const archivedChoice = {
  ...expired,
  contractKey: "completed-choice",
  title: "Completed choice",
  evidencePayload: { answers: [{ questionKey: "local-market", optionKey: "a", prompt: "어느 시장?\nWhich <market>?", answer: "지역 시장 · Local supply" }] },
};
const pageBody = { ok: true, expiredWrittenReceipts: { availability: "available", receipts: [archivedChoice], nextCursor: null } };
const choicePage = readExpiredReceiptPage(pageBody);
assert.equal(choicePage.nextCursor, null);
assert.equal(choicePage.items[0].submission.answers[0].prompt, archivedChoice.evidencePayload.answers[0].prompt);
const headPage = normalizePlayerContracts({ expiredWrittenReceipts: { ...available, nextCursor: cursor } });
assert.equal(headPage.expiredReceiptNextCursor, cursor);
assert.equal(headPage.moreExpiredReceipts, true);
const choiceHtml = renderContractsPage({ contracts: headPage, session: { currencyCode: "ECO" } }, {
  contractId: archivedChoice.contractKey,
  contractTab: "Completed",
  manualContractView: { receiptPages: { items: choicePage.items, cursor: null, phase: "exhausted" }, attemptFor() {} },
});
assert.match(choiceHtml, /어느 시장\?<br>Which &lt;market&gt;\?/);
assert.match(choiceHtml, /지역 시장 · Local supply/);
assert.match(choiceHtml, /All available completed receipts are shown/);
assert.doesNotMatch(choiceHtml, /data-player-contract-receipts-older|data-player-form="contract-submit"|data-player-contract-accept=|LISTED CASH REWARD/);
assert.equal(readExpiredReceiptPage({ expiredWrittenReceipts: { ...available, nextCursor: "private-id" } }).availability, "unavailable");
assert.equal(readExpiredReceiptPage({ expiredWrittenReceipts: {
  availability: "available", receipts: [{ ...archivedChoice, evidencePayload: { answers: [{ questionKey: "local-market", optionKey: "a" }] } }],
} }).availability, "unavailable");
const calls = [];
const api = new PlayerApi({ authenticated: true, deviceId: "0ca1fe36-658d-4eba-a4e3-2abcef356ac9", apiCall: createStudentProfileApiCall({ request: (read) => {
  calls.push({ endpoint: read.endpointKey, path: read.path, method: read.method });
  return read.endpointKey === "contracts" ? { expiredWrittenReceipts: available } : pageBody;
} }) });
assert.equal((await api.request("contracts")).items[0].id, expired.contractKey);
assert.equal(readExpiredReceiptPage(await api.request("contractReceipts", { params: { receiptCursor: cursor } })).items[0].id, archivedChoice.contractKey);
assert.equal((await api.request("contracts", { force: true })).items[0].id, expired.contractKey);
assert.deepEqual(calls[1], { endpoint: "contractReceipts", path: `/players/me/contracts?receiptCursor=${cursor}`, method: "GET" });
console.log("Contracts reviewed-submission history checks passed.");
