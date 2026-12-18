import assert from "node:assert/strict";

import { renderContractsPage } from "../src/pages/contracts-page.js";
import { normalizePlayerContracts } from "../src/features/contracts/contract-read-model.js";

const response = {
  ok: true,
  contracts: [{
    contractKey: "intro.trade-1",
    sourceType: "staff",
    title: "Introductory trade mission",
    description: "Review the current trade environment.",
    instructions: "Submit a short response.",
    category: "Trade",
    status: "active",
    visibility: "targeted",
    targetingPayload: { countryCodes: ["ELD"], rosterLabels: ["A-1"] },
    requirementsPayload: { items: [{ label: "Attach evidence" }] },
    rewardPayload: { cashAmount: 50, currencyCode: "ECO", xp: 10 },
    completionMode: "manual_review",
    publishedAt: "2026-07-18T09:00:00.000Z",
    deadlineAt: "2026-07-20T12:00:00.000Z",
    expiresAt: "2026-07-21T12:00:00.000Z",
    metadata: { issuer: "Trade Ministry" },
    createdAt: "2026-07-18T09:00:00.000Z",
    updatedAt: "2026-07-18T09:00:00.000Z"
  }],
  progress: [{
    contractKey: "intro.trade-1",
    status: "in_progress",
    evidencePayload: {},
    resultPayload: {},
    submittedAt: null,
    completedAt: null,
    rewardIssuedAt: null,
    createdAt: "2026-07-18T10:00:00.000Z",
    updatedAt: "2026-07-18T10:00:00.000Z"
  }]
};

const model = normalizePlayerContracts(response, {
  now: Date.parse("2026-07-18T12:00:00.000Z")
});

assert.equal(model.items.length, 1);
assert.equal(model.items[0].id, "intro.trade-1");
assert.equal(model.items[0].status, "Active");
assert.equal(model.items[0].issuer, "Trade Ministry");
assert.equal(model.items[0].location, "ELD");
assert.equal(model.items[0].rewardCash, 50);
assert.equal(model.items[0].rewardXp, 10);
assert.equal(model.items[0].timeline[1].complete, true);
assert.ok(!JSON.stringify(model).match(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i));

// The public list admits a scheduled contract only after the server opens it.
const publishedOnSchedule = normalizePlayerContracts({
  ...response,
  contracts: [{ ...response.contracts[0], status: "scheduled" }],
  progress: [],
}, { now: Date.parse("2026-07-18T08:59:59.000Z") });
assert.equal(publishedOnSchedule.items[0].status, "Available");
const scheduledHtml = renderContractsPage({
  contracts: publishedOnSchedule,
  session: { currencyCode: "ECO" },
}, { contractTab: "Available" });
assert.match(scheduledHtml, /data-player-contract-accept="intro\.trade-1"/);

const quizContract = {
  ...response.contracts[0],
  metadata: { materials: [{ type: "quiz", questions: [
    { questionKey: "q1", prompt: "Which is a liability?", options: [
      { optionKey: "a1", label: "A loan" }, { optionKey: "a2", label: "An asset" },
    ] },
    { questionKey: "q2", prompt: "Which term can you compare?", options: [
      { optionKey: "a1", label: "Interest rate" }, { optionKey: "a2", label: "Branch address" },
    ] },
  ] }] },
};
const revision = normalizePlayerContracts({
  contracts: [quizContract],
  progress: [{ contractKey: quizContract.contractKey, status: "in_progress",
    submittedAt: "2026-07-18T09:45:00.000Z",
    evidencePayload: { answers: [{ questionKey: "q1", optionKey: "a1" }, { questionKey: "q2", optionKey: "a2" }] },
  }],
}, { now: Date.parse("2026-07-18T12:00:00.000Z") });
const quizHtml = renderContractsPage({ contracts: revision, session: { currencyCode: "ECO" } }, { contractTab: "Revision Required" });
assert.match(quizHtml, /name="contractChoice-q1" value="a1"[^>]*checked/);
assert.match(quizHtml, /name="contractChoice-q2" value="a2"[^>]*checked/);

const linkContract = { ...response.contracts[0], metadata: { interactionType: "evidence" } };
const link = "https://example.test/revised-evidence";
const submittedLink = normalizePlayerContracts({
  contracts: [linkContract],
  progress: [{ contractKey: linkContract.contractKey, status: "submitted",
    evidencePayload: { submissionUrl: link, note: "See the revised table." },
  }],
}, { now: Date.parse("2026-07-18T12:00:00.000Z") });
const submittedLinkHtml = renderContractsPage({
  contracts: submittedLink, session: { currencyCode: "ECO" },
}, { contractTab: "Submitted" });
assert.match(submittedLinkHtml, /Submitted link/);
const renderedLink = submittedLinkHtml.match(/<strong>Submitted link<\/strong>\s*([^<]+)<\/p>/u)?.[1].trim();
assert.equal(renderedLink, new URL(link).href, "The exact link stays visible while the teacher reviews it.");

const materialsContract = {
  ...response.contracts[0],
  metadata: { materials: [
    { type: "link", title: "Trade primer", url: "https://example.test/primer" },
    { type: "link", title: "Unsupported scheme", url: "ftp://example.test/primer" },
  ] },
};
const materialsModel = normalizePlayerContracts({ contracts: [materialsContract], progress: [] }, {
  now: Date.parse("2026-07-18T12:00:00.000Z"),
});
const materialsHtml = renderContractsPage({
  contracts: materialsModel, session: { currencyCode: "ECO" },
}, { contractTab: "Available" });
assert.match(materialsHtml, /href="https:\/\/example\.test\/primer" target="_blank" rel="noopener noreferrer">Trade primer/);
assert.doesNotMatch(materialsHtml, /Unsupported scheme|ftp:/);

console.log("Public Player Contract list normalization passed.");
