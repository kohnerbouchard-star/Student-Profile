import { contractRewardTimeline, readContractRewardState } from "./contract-reward-state.js";
import { publicSubmittedAnswers, publicSubmittedStoryDecision, resolveContractInteraction, usesWrittenContractReview } from "./contract-interaction-v2.js";
import { contractInstant, formatContractInstant, readContractTiming } from "./contract-timing.js";
import { findRecordedStoryOption, readStoryContractRef, readStoryPresentation } from "./story-presentation.js";

const PUBLIC_CONTRACT_KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const PRIVATE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const CANONICAL_ITEM_KEY = /^[a-z0-9][a-z0-9._-]{0,159}$/u;
const STORE_ITEM_KEY = /^[a-z0-9_-]{1,64}$/u;
const RECEIPT_CURSOR = /^pcr_[A-Za-z0-9_-]{150,230}$/u;

function list(value) {
  return Array.isArray(value) ? value : [];
}

function object(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function text(value, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function publicContractKey(contract) {
  const value = text(contract.contractKey || contract.publicKey || contract.key);
  return PUBLIC_CONTRACT_KEY.test(value) ? value : "";
}

function readContractItemReferences(contract, id) {
  if (contract.contractKey !== id || PRIVATE_ID.test(id)
    || !Array.isArray(contract.itemReferences) || contract.itemReferences.length > 120) return undefined;
  const unique = new Map();
  const requirements = [];
  const requirementKeys = new Set();
  for (const item of contract.itemReferences) {
    const { relationship, canonicalItemKey, storeItemKey } = object(item);
    if (relationship === "listed_requirement") {
      const requirement = readContractItemRequirement(item);
      if (!requirement || requirements.length >= 20
        || (canonicalItemKey !== null && requirementKeys.has(canonicalItemKey))) return undefined;
      requirementKeys.add(canonicalItemKey);
      requirements.push(requirement);
      continue;
    }
    if (relationship !== "listed_reward" || typeof canonicalItemKey !== "string" || typeof storeItemKey !== "string"
      || canonicalItemKey !== canonicalItemKey.trim() || storeItemKey !== storeItemKey.trim()
      || !CANONICAL_ITEM_KEY.test(canonicalItemKey) || !STORE_ITEM_KEY.test(storeItemKey)
      || PRIVATE_ID.test(canonicalItemKey) || PRIVATE_ID.test(storeItemKey)) return undefined;
    unique.set(`${canonicalItemKey}:${storeItemKey}`, { relationship, canonicalItemKey, storeItemKey });
    if (unique.size > 100) return undefined;
  }
  return [...unique.values(), ...requirements];
}

function readContractItemRequirement(item) {
  const { relationship, canonicalItemKey, itemName, quantity, availability } = item;
  const validKey = typeof canonicalItemKey === "string" && CANONICAL_ITEM_KEY.test(canonicalItemKey) && !PRIVATE_ID.test(canonicalItemKey);
  const validName = typeof itemName === "string" && itemName.trim() === itemName && itemName.length > 0 && Array.from(itemName).length <= 160;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 2_147_483_647 || !["active", "unavailable"].includes(availability)) return null;
  if (availability === "active" && !(validKey && validName)) return null;
  if ((!validKey && canonicalItemKey !== null) || (!validName && itemName !== null)) return null;
  return { relationship, canonicalItemKey, itemName, quantity, availability };
}

function internalContractId(contract) {
  return text(contract.contractId || contract.id);
}

function readableRequirement(value) {
  if (typeof value === "string") return value.trim();
  const item = object(value);
  return text(item.label || item.title || item.description || item.requirement || item.name);
}

function requirementList(value) {
  if (Array.isArray(value)) return value.map(readableRequirement).filter(Boolean);
  const body = object(value);
  const structured = [body.items, body.requirements, body.submissionRequirements, body.steps].find(Array.isArray);
  const requirements = (structured ?? [body]).map(readableRequirement).filter(Boolean);
  const manualText = text(body.manualText);
  if (manualText && !requirements.includes(manualText)) requirements.unshift(manualText);
  return requirements;
}

function statusFrom(contract, progress, now, revisionRecorded) {
  const status = text(progress.status).toLowerCase();
  if (["rewarded", "completed"].includes(status) || progress.rewardIssuedAt) return "Completed";
  if (["approved"].includes(status)) return progress.rewardIssuedAt ? "Completed" : "Approved";
  if (["rejected", "denied", "failed"].includes(status)) return "Rejected";
  if (["revision_requested", "request_revision", "needs_revision"].includes(status)) return "Revision Required";
  if (status === "in_progress" && revisionRecorded) return "Revision Required";
  if (["submitted", "under_review", "pending_review"].includes(status)) return "Submitted";
  if (["active", "accepted", "in_progress"].includes(status)) return "Active";

  if (contractInstant(contract.expiresAt) <= now) return "Expired";
  if (text(contract.status).toLowerCase() === "scheduled" && contract.publicationAvailable !== true) return "Scheduled";
  return "Available";
}

function urgency(contract, now) {
  const deadline = contractInstant(contract.deadlineAt);
  if (!Number.isFinite(deadline) || deadline <= now) return "low";
  const remaining = deadline - now;
  if (remaining <= 24 * 60 * 60 * 1000) return "high";
  if (remaining <= 72 * 60 * 60 * 1000) return "medium";
  return "low";
}

function reviewFeedback(progress) {
  const result = object(progress.resultPayload);
  return text(
    result.feedback ||
    result.reviewNote ||
    result.note ||
    result.message ||
    result.reason
  );
}

function locationLabel(targeting) {
  const target = object(targeting);
  const countries = list(target.countryCodes || target.locations || target.countries)
    .map((value) => text(value))
    .filter(Boolean);
  return countries.length ? countries.join(", ") : "All Nations";
}

function rewardFields(rewardPayload) {
  const reward = object(rewardPayload);
  const cash = object(reward.cash);
  const items = list(reward.items || reward.itemRewards);
  return {
    rewardCash: number(reward.cashAmount ?? reward.amount ?? cash.amount),
    rewardCurrencyCode: text(reward.currencyCode || cash.currencyCode),
    rewardXp: number(reward.xp ?? reward.experience),
    rewardItems: items.map((item) => ({
      id: text(object(item).itemKey || object(item).key),
      name: text(object(item).name || object(item).itemName, "Item reward"),
      quantity: number(object(item).quantity, 1)
    }))
  };
}

function progressPercent(status) {
  if (["Completed", "Approved"].includes(status)) return 100;
  if (["Submitted", "Revision Required", "Rejected"].includes(status)) return 75;
  if (status === "Active") return 25;
  return 0;
}

function timeline(contract, progress, status, rewardState) {
  const accepted = !["Available", "Scheduled", "Expired"].includes(status);
  const submitted = ["Submitted", "Revision Required", "Approved", "Rejected", "Completed"].includes(status);
  const reviewed = ["Revision Required", "Approved", "Rejected", "Completed"].includes(status);
  return [
    { label: "Available", time: formatContractInstant(contract.publishedAt, "Available"), complete: true },
    { label: "Accepted", time: accepted ? formatContractInstant(progress.createdAt, "Recorded") : "Pending", complete: accepted },
    { label: "Submitted for review", time: formatContractInstant(progress.submittedAt, submitted ? "Time not recorded" : "Pending"), complete: submitted },
    { label: "Reviewed", time: reviewed ? "Reviewed" : "Pending", complete: reviewed },
    contractRewardTimeline(rewardState)
  ];
}

export function isAwaitingFirstStoryChoice(contract) {
  return contract?.status === "Active" && contract.backendStatus === "in_progress" &&
    contract.interaction?.type === "story_decision" && !contract.submission;
}

function readExpiredReceiptAnswers(value) {
  if (!Array.isArray(value) || !value.length) return null;
  const keys = new Set();
  const answers = [];
  for (const entry of value) {
    const { questionKey, optionKey, prompt, answer } = object(entry);
    if (![questionKey, optionKey].every((key) => typeof key === "string" && PUBLIC_CONTRACT_KEY.test(key) && !PRIVATE_ID.test(key))
      || keys.has(questionKey) || !text(prompt) || !text(answer)) return null;
    keys.add(questionKey);
    answers.push({ questionKey, optionKey, prompt, label: answer });
  }
  return answers;
}

function readExpiredReceipt(value) {
  const receipt = object(value);
  const id = publicContractKey(receipt);
  const evidence = object(receipt.evidencePayload);
  const choice = Object.hasOwn(evidence, "answers");
  const answers = choice ? readExpiredReceiptAnswers(evidence.answers) : null;
  if (!id || receipt.contractKey !== id || PRIVATE_ID.test(id) || receipt.status !== "completed" || !text(receipt.title)
    || ![receipt.submittedAt, receipt.completedAt, receipt.expiresAt].every((time) => Number.isFinite(contractInstant(time)))
    || (evidence.note !== undefined && typeof evidence.note !== "string")
    || (evidence.submissionUrl !== undefined && typeof evidence.submissionUrl !== "string")
    || (choice ? !answers : typeof evidence.note !== "string" || !(evidence.note.trim() || evidence.submissionUrl?.trim()))) return null;
  const manualEvidence = {
    ...(evidence.note === undefined ? {} : { note: evidence.note }),
    ...(evidence.submissionUrl ? { submissionUrl: evidence.submissionUrl } : {}),
    ...(choice ? { answers: evidence.answers } : {}),
  };
  return {
    id,
    title: text(receipt.title),
    status: "Completed",
    receiptOnly: true,
    eligible: false,
    submittedAt: receipt.submittedAt,
    completedAt: receipt.completedAt,
    expiresAt: receipt.expiresAt,
    completion: formatContractInstant(receipt.completedAt),
    rewardIssuedAt: Number.isFinite(contractInstant(receipt.rewardIssuedAt)) ? receipt.rewardIssuedAt : "",
    reviewFeedback: reviewFeedback(receipt),
    ...(choice ? { interaction: { type: "multiple_choice", questions: [] } } : {}),
    submission: {
      note: evidence.note || "",
      url: evidence.submissionUrl || "",
      recordedAt: receipt.submittedAt,
      ...(choice ? { answers } : {}),
      manualEvidence,
    },
  };
}

export function readExpiredReceiptPage(response) {
  const body = object(response);
  if (!Object.hasOwn(body, "expiredWrittenReceipts")) return null;
  const history = object(body.expiredWrittenReceipts);
  if (history.availability !== "available" || !Array.isArray(history.receipts)) {
    return { items: [], availability: "unavailable" };
  }
  const { nextCursor } = history;
  if (nextCursor !== undefined && nextCursor !== null &&
    (typeof nextCursor !== "string" || !RECEIPT_CURSOR.test(nextCursor))) return { items: [], availability: "unavailable" };
  const items = history.receipts.map(readExpiredReceipt);
  if (items.some((item) => !item) || new Set(items.map(({ id }) => id)).size !== items.length) {
    return { items: [], availability: "unavailable" };
  }
  return { items, availability: "available", nextCursor, moreAvailable: Boolean(nextCursor) || history.moreAvailable === true };
}

export function withExpiredWrittenReceipts(contracts, response) {
  const receipts = readExpiredReceiptPage(response);
  if (!receipts) return contracts;
  const currentKeys = new Set(contracts.items.map(({ id }) => id));
  return {
    ...contracts,
    expiredReceiptAvailability: receipts.availability,
    ...(receipts.nextCursor ? { expiredReceiptNextCursor: receipts.nextCursor } : {}),
    moreExpiredReceipts: receipts.moreAvailable === true,
    items: [...contracts.items, ...receipts.items.filter(({ id }) => !currentKeys.has(id))],
  };
}

export function normalizePlayerContracts(response, { now = Date.now() } = {}) {
  const body = object(response);
  const progressByContract = new Map(list(body.progress).map((entryValue) => {
    const entry = object(entryValue);
    return [text(entry.contractKey || entry.contractId), entry];
  }));
  const items = list(body.contracts).flatMap((contractValue) => {
    const contract = object(contractValue);
    const id = publicContractKey(contract);
    if (!id) return [];
    const itemReferences = readContractItemReferences(contract, id);
    const itemRequirementCoverage = contract.itemRequirementCoverage === "available" && itemReferences ? "available"
      : Object.hasOwn(contract, "itemRequirementCoverage") ? "unavailable" : undefined;
    const progress = progressByContract.get(id) || progressByContract.get(internalContractId(contract)) || {};
    const reward = rewardFields(contract.rewardPayload);
    const rewardState = readContractRewardState(contract.rewardPayload, progress, formatContractInstant);
    const metadata = object(contract.metadata);
    const evidence = object(progress.evidencePayload);
    const storyDecision = publicSubmittedStoryDecision(evidence);
    const answers = publicSubmittedAnswers(evidence);
    const interaction = resolveContractInteraction(contract);
    const storyContractRef = interaction.type === "story_decision" ? readStoryContractRef(contract.storyContractRef) : null;
    const recordedAt = Number.isFinite(contractInstant(progress.submittedAt)) ? text(progress.submittedAt) : "";
    const writtenManual = usesWrittenContractReview(contract.completionMode, interaction)
      && !Object.hasOwn(evidence, "storyDecision");
    const choiceManual = contract.completionMode === "manual_review" && interaction.type === "multiple_choice"
      && answers.length > 0 && answers.length === evidence.answers.length;
    const exactNote = typeof evidence.note === "string" || (choiceManual && evidence.note === undefined);
    const exactUrl = evidence.submissionUrl === undefined || typeof evidence.submissionUrl === "string";
    const manualEvidence = (writtenManual || choiceManual) && exactNote && exactUrl
      ? {
        ...(evidence.note === undefined ? {} : { note: evidence.note }),
        ...(evidence.submissionUrl === undefined ? {} : { submissionUrl: evidence.submissionUrl }),
        ...(choiceManual ? { answers: evidence.answers } : {}),
      }
      : null;
    // Staff reopening an existing submission keeps its exact evidence and submission instant.
    const writtenRevision = writtenManual && (contract.completionMode === "manual_review" || manualEvidence);
    const revisionRecorded = Boolean(recordedAt && (storyDecision && interaction.type === "story_decision" || writtenRevision || choiceManual));
    const status = statusFrom(contract, progress, now, revisionRecorded);
    const recorded = readStoryPresentation(progress.recordedStoryPresentation, id);
    const recordedStoryPresentation = findRecordedStoryOption(recorded, storyDecision) ? recorded : null;
    const storyEvidence = object(evidence.storyDecision);
    const hasEvidenceVersion = Object.hasOwn(storyEvidence, "presentationVersion");
    const versionlessStoryDecision = Boolean(storyDecision
      && !Object.hasOwn(progress, "recordedStoryPresentation")
      && !hasEvidenceVersion);
    const storyDecisionRevisionSupported = versionlessStoryDecision || Boolean(recordedStoryPresentation
      && (!hasEvidenceVersion || storyEvidence.presentationVersion === recordedStoryPresentation.presentationVersion));
    return [{
      id,
      ...(itemReferences ? { itemReferences } : {}),
      ...(itemRequirementCoverage ? { itemRequirementCoverage } : {}),
      ...(storyContractRef ? { storyContractRef } : {}),
      status,
      backendStatus: text(progress.status || contract.status),
      title: text(contract.title, "Untitled contract"),
      issuer: text(metadata.issuer || contract.sourceType, "Econovaria"),
      summary: text(metadata.summary),
      difficulty: text(metadata.difficulty),
      category: text(contract.category, "General"),
      location: locationLabel(contract.targetingPayload),
      eligible: true,
      ...readContractTiming(contract, progress),
      deadlineAt: text(contract.deadlineAt),
      expiresAt: text(contract.expiresAt),
      urgency: urgency(contract, now),
      ...reward,
      ...(contract.cashRewardCurrencyMode === "player_country" ? { cashRewardCurrencyMode: "player_country" } : {}),
      rewardIssued: Boolean(progress.rewardIssuedAt),
      rewardState,
      progress: progressPercent(status),
      objective: text(contract.description, text(contract.instructions)),
      instructions: text(contract.instructions),
      requirements: requirementList(contract.requirementsPayload),
      completionMode: text(contract.completionMode),
      interaction,
      reviewFeedback: reviewFeedback(progress),
      submission: progress.submittedAt || Object.keys(evidence).length ? {
        time: formatContractInstant(progress.submittedAt),
        url: text(evidence.submissionUrl || evidence.url),
        note: text(evidence.note || evidence.response || evidence.text),
        answers,
        storyDecision,
        ...(recordedAt ? { recordedAt } : {}),
        ...(manualEvidence ? { manualEvidence } : {}),
        ...(storyDecision ? { recordedStoryPresentation, versionlessStoryDecision, storyDecisionRevisionSupported } : {})
      } : null,
      timeline: timeline(contract, progress, status, rewardState)
    }];
  });

  const preferredTabs = [
    "Active",
    "Available",
    "Submitted",
    "Revision Required",
    "Approved",
    "Completed",
    "Rejected",
    "Expired",
    "Scheduled"
  ];
  const present = new Set(items.map((item) => item.status));
  const tabs = preferredTabs.filter((status) => present.has(status) || ["Active", "Available", "Submitted", "Completed"].includes(status));

  return withExpiredWrittenReceipts({
    tabs,
    lifecycle: ["Available", "Active", "Submitted", "Reviewed", "Completed"],
    itemReferenceCoverage: Array.isArray(body.contracts) && items.length === body.contracts.length
      && items.every((item) => Array.isArray(item.itemReferences)),
    items
  }, body);
}
